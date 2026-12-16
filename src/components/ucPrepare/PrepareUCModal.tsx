import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { EditorContent, useEditor } from '@tiptap/react';
import { useFrappePostCall } from 'frappe-react-sdk';
import {
    CalendarRange, CheckCircle2, ChevronRight, Download, FileDown, FileText, Layers, Library, Loader2, MousePointerClick, Save, Sigma, X,
} from 'lucide-react';
import { cn } from '@/lib/utils';
import { getFileUrl } from '@/utils/fileUtils';
import { parseFrappeError } from '@/utils/errorUtils';
import { readDocx, type DocxModel } from '@/utils/docx/docxModel';
import { anchorFromSelection, buildEditorContent, contextLabelAt, wordRangeAt } from '@/utils/docx/docxToEditor';
import { NodeSelection, TextSelection, type EditorState } from '@tiptap/pm/state';
import type { EditorView } from '@tiptap/pm/view';
import { loadUcFigures, sanctionFromDoc, type SanctionInfo, type UCFigures } from '@/utils/ucFill/figures';
import { VARIABLE_BY_KEY, describeSource, evaluateField, formatValue, headOptions, headValue, type FieldResult, type FillContext, type HeadOption, type VariableDef } from '@/utils/ucFill/variables';
import {
    emptyMapping, isCellAnchor, newFieldId, parseJson, suggestHeadMapping,
    type DocMapping, type FieldSource, type FieldValue, type FilledValues, type HeadMapping, type UCFieldDef,
} from '@/utils/ucFill/types';
import { ucPeriodLabel } from '@/utils/ucPeriod';
import { isDeletionField } from '@/utils/docx/blanks';
import { ucFormatLibraryAPI } from '@/services/apiService';
import { changedFieldIds, downloadUrl, ghostBtn, primaryBtn, type UCFilledDocumentRow, type VerifiedCopy } from '@/services/ucFormatLibrary';
import { bytesToBase64, combinePdfs, makeDocumentOutputs, makeXlsxOutputs } from '@/utils/ucFill/outputs';
import { UCPeriodFields } from '@/components/UCRequestShared';
import { ProjectLedgerModal } from '@/components/ProjectLedgerModal';
import { UCLedgerModal } from '@/components/UCLedger';
import { isOverheadProjectNo } from '@/services/overheadLedger';
import { ucEditorExtensions, UC_ALLOW } from './ucEditorExtensions';
import { useUcFillStore, type ChipView } from './ucFillStore';
import { LedgerFiguresPane, type LedgerHighlight } from './LedgerFiguresPane';
import { FieldInspector } from './FieldInspector';
import { HeadGroupsPanel } from './HeadGroupsPanel';
import { QuickFieldPopover } from './QuickFieldPopover';
import { SheetView, type CellRef } from './SheetView';
import { cellContextLabel, parseAddr, readXlsx, type WorkbookModel } from '@/utils/xlsx/xlsxModel';
import { previewFormulas, sheetWrites } from '@/utils/xlsx/xlsxFill';

const BUDGET_HEADS_METHOD = 'rndopsapp.rndopsapp.doctype.budget_head.budget_head.get_budget_heads_by_project';

type Period = { uc_period_kind?: string | null; uc_period_from?: string | null; uc_period_to?: string | null };

/** A blank (____, ……, -----) or a number is most likely an amount; anything else text. */
const guessFormat = (original: string): UCFieldDef['format'] =>
    /^[\s_.…\-–—]*$/.test(original) || /^[\s₹Rs.,\d]+$/i.test(original) ? 'amount' : 'text';

/**
 * Prepare UC (design §11): the agency's Word format filled from the UC ledger, next to
 * the ledger figures, for R&D Staff to set up the fields, check every value and mark the
 * document verified. Read-only for everyone else.
 *
 * With `template`, the same editor sets up a library format's fields once (Set up fields in
 * the UC Format Library): no project or ledger, chips show what fills each field, typed text
 * is fixed text for every UC, and Save layout stores it on the format (it becomes Ready).
 */
const isCaLetter = (r: UCFilledDocumentRow) => r.purpose === 'CA Request';

export const PrepareUCModal = ({ doc, deptName, row: initialRow, allRows, editable, onClose, onSaved, template, onLayoutSaved }: {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    doc: Record<string, any> & { name: string };
    deptName?: string;
    row: UCFilledDocumentRow;
    /** Every document of the request, in order — for the combined PDF. */
    allRows: UCFilledDocumentRow[];
    editable: boolean;
    onClose: () => void;
    onSaved: (row: UCFilledDocumentRow) => void;
    /** Set up a library format's fields instead of preparing a UC. */
    template?: { name: string; title: string; version: number };
    onLayoutSaved?: () => void;
}) => {
    const isTemplate = !!template;
    // The letter asking the CA to audit: filled the same way, but not one of the UC's documents
    const isLetter = isCaLetter(initialRow);
    const [row, setRow] = useState<UCFilledDocumentRow>(initialRow);
    const sourceBytes = useRef<ArrayBuffer | null>(null);
    const [model, setModel] = useState<DocxModel | null>(null);
    const [docError, setDocError] = useState<string | null>(null);
    const [mapping, setMapping] = useState<DocMapping>(() => parseJson(row.field_mapping, emptyMapping()));
    const [values, setValues] = useState<FilledValues>(() => parseJson(row.filled_values, {}));
    const [headMapping, setHeadMapping] = useState<HeadMapping>(() => parseJson(row.head_mapping, {}));
    // Changed since the previous copy: for the PI, against the copy they put back; for
    // Staff correcting after a Put Back, against the last verified copy
    const [changed, setChanged] = useState<Set<string>>(() => {
        const copies = parseJson<VerifiedCopy[]>(initialRow.verified_copies, []);
        const last = copies[copies.length - 1];
        if (!last) return new Set();
        if (!editable) return copies.length >= 2 ? changedFieldIds(last.values, copies[copies.length - 2].values) : new Set();
        return initialRow.fill_status === 'Verified' ? new Set() : changedFieldIds(parseJson(initialRow.filled_values, {}), last.values);
    });
    const [figures, setFigures] = useState<UCFigures | null>(null);
    const [figLoading, setFigLoading] = useState(false);
    const [figError, setFigError] = useState<string | null>(null);
    const [period, setPeriod] = useState<Period>({ uc_period_kind: doc.uc_period_kind, uc_period_from: doc.uc_period_from, uc_period_to: doc.uc_period_to });
    const [editingPeriod, setEditingPeriod] = useState(editable && !template && !isCaLetter(initialRow) && !doc.uc_period_to);
    const [tab, setTab] = useState<'field' | 'heads'>('field');
    const [dirty, setDirty] = useState(false);
    const [busy, setBusy] = useState<'' | 'save' | 'verify' | 'layout' | 'period' | 'outputs'>('');
    const [message, setMessage] = useState<{ tone: 'error' | 'info'; text: string } | null>(null);
    const [confirmed, setConfirmed] = useState(false);
    const [showLedger, setShowLedger] = useState(false);
    const isOverhead = isOverheadProjectNo(doc.project_no);
    // The project's budget heads (for the full ledger window, like View Project's)
    const [ledgerHeads, setLedgerHeads] = useState<{ name: string; id: number }[]>([]);
    // Setting up a template: every budget head, since there is no project yet
    const [templateHeads, setTemplateHeads] = useState<{ id: number; name: string }[]>([]);
    const valuesRef = useRef(values);
    valuesRef.current = values;
    const headsInit = useRef(false);

    const selected = useUcFillStore((s) => s.selected);
    const select = useUcFillStore((s) => s.select);
    const setChips = useUcFillStore((s) => s.setChips);
    const quick = useUcFillStore((s) => s.quick);
    const openQuick = useUcFillStore((s) => s.openQuick);
    const closeQuick = useUcFillStore((s) => s.closeQuick);
    const setQuickEnabled = useUcFillStore((s) => s.setQuickEnabled);
    const dblClick = useRef<(view: EditorView, pos: number, event: MouseEvent) => boolean>(() => false);
    const typeIn = useRef<(view: EditorView, text: string) => boolean>(() => false);
    const keyDown = useRef<(view: EditorView, event: KeyboardEvent) => boolean>(() => false);
    // After the content is rebuilt (a field added / grown), put the cursor back next to it
    const pendingCursor = useRef<{ fid: string; side: 'before' | 'after' } | null>(null);

    const { call: fetchHeads } = useFrappePostCall<{ message: { id: number | null; budget_head: string }[] }>(BUDGET_HEADS_METHOD);
    const { call: fetchDoc } = useFrappePostCall<{ message: Record<string, unknown> }>('frappe.client.get');
    // The sanction (head-wise sanctioned amounts): the Fund Sanction the request names, else its own sanction fields
    const fallbackSanction = useMemo(() => sanctionFromDoc(null, { letterNo: doc.sanctioned_letter_no, letterDate: doc.sanctioned_letter_date, total: doc.total_sanction_amount }),
        [doc.sanctioned_letter_no, doc.sanctioned_letter_date, doc.total_sanction_amount]);
    const [sanction, setSanction] = useState<SanctionInfo | null>(fallbackSanction);
    useEffect(() => {
        if (!doc.fund_sanction) return;
        let cancelled = false;
        fetchDoc({ doctype: 'Fund Sanction', name: doc.fund_sanction })
            .then((res) => {
                if (cancelled) return;
                // The request's own (editable) letter / total win over the sanction document's
                const fromDoc = sanctionFromDoc(res?.message);
                if (!fromDoc) return;
                setSanction({
                    ...fromDoc,
                    ...(doc.sanctioned_letter_no ? { letterNo: doc.sanctioned_letter_no } : {}),
                    ...(doc.sanctioned_letter_date ? { letterDate: doc.sanctioned_letter_date } : {}),
                    ...(Number(doc.total_sanction_amount) ? { total: Number(doc.total_sanction_amount) } : {}),
                });
            })
            .catch(() => { /* keep the request's own sanction fields */ });
        return () => { cancelled = true; };
    }, [doc.fund_sanction, doc.sanctioned_letter_no, doc.sanctioned_letter_date, doc.total_sanction_amount, fetchDoc]);
    const { call: saveFill } = useFrappePostCall<{ message: { row: UCFilledDocumentRow } }>(ucFormatLibraryAPI.saveFill);
    const { call: saveLayout } = useFrappePostCall(ucFormatLibraryAPI.saveLayoutToLibrary);
    const { call: previousHeads } = useFrappePostCall<{ message: { head_mapping: HeadMapping | null } }>(ucFormatLibraryAPI.previousHeadMapping);
    const { call: savePeriod } = useFrappePostCall<{ message: Period }>(ucFormatLibraryAPI.setUcPeriod);
    const { call: storeOutputs } = useFrappePostCall<{ message: { row: UCFilledDocumentRow; copy: number } }>(ucFormatLibraryAPI.storeOutputs);
    const { call: storeCombined } = useFrappePostCall(ucFormatLibraryAPI.storeCombinedPdf);
    const { call: docxToPdf } = useFrappePostCall<{ message: { status: string; pdf?: string } }>(ucFormatLibraryAPI.docxToPdf);
    const { call: getFormatLayout } = useFrappePostCall<{ message: { format: { field_mapping: string | null; name: string } } }>(ucFormatLibraryAPI.getFormatLayout);
    const { call: saveFormatLayout } = useFrappePostCall(ucFormatLibraryAPI.saveFormatLayout);
    const { call: listDocs } = useFrappePostCall<{ message: { id: number | null; budget_head: string }[] }>('frappe.client.get_list');

    useEffect(() => {
        if (!isTemplate) return;
        listDocs({ doctype: 'Budget Head', fields: ['id', 'budget_head'], limit_page_length: 0 })
            .then((res) => setTemplateHeads((res?.message ?? []).filter((h) => h.id != null).map((h) => ({ id: Number(h.id), name: h.budget_head }))))
            .catch(() => { /* the search then has no head figures */ });
    }, [isTemplate, listDocs]);

    // A document added before its library format had a layout: take the layout now
    useEffect(() => {
        if (isTemplate || !editable || !row.uc_format_template || parseJson<DocMapping>(row.field_mapping, emptyMapping()).fields.length) return;
        getFormatLayout({ name: row.uc_format_template })
            .then((res) => {
                const layout = parseJson<DocMapping>(res?.message?.format?.field_mapping, emptyMapping());
                if (!layout.fields.length) return;
                setMapping({ version: 1, fields: layout.fields, groupSets: layout.groupSets || [] });
                setDirty(true);
                setMessage({ tone: 'info', text: `Fields loaded from the library layout of ${row.uc_format_template}. Check the values, then save.` });
            })
            .catch(() => { /* no layout */ });
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);

    const isWord = row.format_kind === 'Word';
    // Excel formats (design §9): a sheet view, fields on cells, the agency's formulas kept
    const isExcel = row.format_kind === 'Excel';
    const canFill = isWord || isExcel;
    const [sheetModel, setSheetModel] = useState<WorkbookModel | null>(null);
    const [sheetIdx, setSheetIdx] = useState(0);
    const [selCell, setSelCell] = useState<CellRef | null>(null);
    const docWithPeriod = useMemo(() => ({ ...doc, ...period }), [doc, period]);

    // ---------------------------------------------------------------- the Word file
    useEffect(() => {
        if (!canFill || !row.source_file) return;
        let cancelled = false;
        (async () => {
            try {
                const res = await fetch(getFileUrl(row.source_file), { credentials: 'include' });
                if (!res.ok) throw new Error(`The format file could not be downloaded (HTTP ${res.status}).`);
                const buf = await res.arrayBuffer();
                sourceBytes.current = buf.slice(0);
                if (isExcel) {
                    const { model: wm } = await readXlsx(buf);
                    if (!cancelled) setSheetModel(wm);
                } else {
                    const { model: m } = await readDocx(buf);
                    if (!cancelled) setModel(m);
                }
            } catch (e) {
                if (!cancelled) setDocError((e as Error).message);
            }
        })();
        return () => { cancelled = true; };
    }, [canFill, isExcel, row.source_file]);

    // ---------------------------------------------------------------- ledger figures
    const loadFigures = useCallback(async () => {
        if (isTemplate) return; // a template has no project or ledger
        if (!period.uc_period_to) { setFigError('Set the UC period to read the ledger figures.'); return; }
        setFigLoading(true);
        setFigError(null);
        try {
            const headsRes = await fetchHeads({ project_no: doc.project_no });
            const heads = (headsRes?.message ?? []).filter((h) => h.id != null).map((h) => ({ id: Number(h.id), name: h.budget_head }));
            setLedgerHeads(heads);
            const f = await loadUcFigures({
                projectNumber: doc.project_no, projectStart: doc.prj_start_date, heads,
                from: period.uc_period_from || null, to: period.uc_period_to,
            });
            setFigures(f);
            const failed = f.heads.filter((h) => h.error);
            if (failed.length) setFigError(`${failed.length} head(s) could not be read from Accounts; their figures are missing.`);
        } catch (e) {
            setFigError(parseFrappeError(e));
        } finally {
            setFigLoading(false);
        }
    }, [isTemplate, doc.project_no, doc.prj_start_date, fetchHeads, period.uc_period_from, period.uc_period_to]);

    useEffect(() => { loadFigures(); }, [loadFigures]);

    // Pre-select heads once: an earlier UC of the project with this format, then exact names
    useEffect(() => {
        if (!figures || headsInit.current || !mapping.groupSets.length) return;
        headsInit.current = true;
        (async () => {
            let base = headMapping;
            const empty = !Object.values(headMapping).some((m) => Object.keys(m || {}).length);
            if (empty && row.uc_format_template) {
                try {
                    const prev = (await previousHeads({ docname: doc.name, uc_format_template: row.uc_format_template }))?.message?.head_mapping;
                    if (prev) base = prev;
                } catch { /* none */ }
            }
            setHeadMapping(suggestHeadMapping(mapping.groupSets, figures.heads, base));
        })();
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [figures, mapping.groupSets]);

    // ---------------------------------------------------------------- values
    const fillCtx = useMemo<FillContext>(
        () => ({ doc: docWithPeriod, deptName, figures, headMapping, groupSets: mapping.groupSets, sanction }),
        [docWithPeriod, deptName, figures, headMapping, mapping.groupSets, sanction],
    );
    const results = useMemo(
        () => Object.fromEntries(mapping.fields.map((f) => [f.id, evaluateField(f, fillCtx)])) as Record<string, FieldResult>,
        [fillCtx, mapping.fields],
    );
    // Every budget head × figure, for the search and the inspector
    const headOpts = useMemo(() => headOptions(fillCtx, isTemplate ? templateHeads : []), [fillCtx, isTemplate, templateHeads]);
    const headChoices = useMemo(() => {
        const seen = new Map<string, { id: number; name: string }>();
        headOpts.forEach((o) => seen.set(o.source.headName, { id: o.source.headId, name: o.source.headName }));
        return [...seen.values()];
    }, [headOpts]);

    // Excel: which field sits on which cell, and the agency's formulas recalculated from the values
    const fieldAt = useMemo(() => {
        const m = new Map<string, string>();
        mapping.fields.forEach((f) => { if (isCellAnchor(f.anchor)) m.set(`${f.anchor.sheet}!${f.anchor.cell}`, f.id); });
        return m;
    }, [mapping.fields]);
    const formulaText = useMemo(() => {
        const m = new Map<string, Map<string, string>>();
        if (!sheetModel || isTemplate) return m;
        sheetModel.sheets.forEach((sh) => m.set(sh.name, previewFormulas(sh, sheetWrites(sh.name, mapping.fields, values))));
        return m;
    }, [sheetModel, isTemplate, mapping.fields, values]);

    // Bring values in line with the worked-out results (only once the ledger is read, so a
    // slow Accounts service never wipes saved values). Checked values that change lose
    // their tick and are highlighted.
    useEffect(() => {
        // The letter needs no ledger figures, so it fills even when the ledger is down
        if (!figures && !isLetter) return;
        const prev = valuesRef.current;
        const next: FilledValues = {};
        const flipped: string[] = [];
        for (const f of mapping.fields) {
            const r = results[f.id];
            const manual = f.source.kind === 'manual';
            // Fixed text comes from the format's layout, not the ledger: nothing to check
            const fixed = f.source.kind === 'fixed';
            const auto = manual || !r || r.error ? null : (formatValue(r.value, fixed ? 'text' : f.format) || null);
            const cur = prev[f.id];
            if (!cur) next[f.id] = { value: manual ? '' : auto ?? '', auto, overridden: false, checked: fixed };
            else if (manual) next[f.id] = { ...cur, auto: null, overridden: false };
            else if (cur.overridden) next[f.id] = { ...cur, auto };
            else {
                const v = auto ?? '';
                if (v !== cur.value) {
                    if (cur.checked && !fixed) flipped.push(f.id);
                    next[f.id] = { ...cur, value: v, auto, checked: fixed };
                } else next[f.id] = { ...cur, auto, checked: fixed || cur.checked };
            }
        }
        const same = JSON.stringify(next) === JSON.stringify(prev);
        if (!same) setValues(next);
        if (flipped.length) setChanged((c) => new Set([...c, ...flipped]));
    }, [results, figures, mapping.fields, isLetter]);

    // Chips shown in the editor
    useEffect(() => {
        const chips: Record<string, ChipView> = {};
        for (const f of mapping.fields) {
            if (isTemplate) {
                // A template has no values: show what fills each field
                const fixedText = f.source.kind === 'fixed' ? f.source.text : '';
                const deleted = f.source.kind === 'fixed' && !fixedText && isDeletionField(f);
                chips[f.id] = {
                    text: deleted ? f.original : describeSource(f, mapping.groupSets),
                    state: f.source.kind === 'fixed' ? (fixedText ? 'manual' : deleted ? 'deleted' : 'empty') : f.source.kind === 'manual' ? 'empty' : 'auto',
                    checked: false,
                    changed: false,
                    title: [f.label, describeSource(f, mapping.groupSets)].filter(Boolean).join(' — '),
                };
                continue;
            }
            const v = values[f.id];
            const r = results[f.id];
            const text = v?.value ?? '';
            const deleted = !text && isDeletionField(f);
            const state: ChipView['state'] = f.source.kind === 'manual' || f.source.kind === 'fixed'
                ? (text ? 'manual' : deleted ? 'deleted' : 'empty')
                : v?.overridden ? 'override'
                    : r?.error && figures ? 'error'
                        : text ? 'auto' : 'empty';
            chips[f.id] = {
                text: deleted ? f.original : text, state, checked: !!v?.checked, changed: changed.has(f.id),
                title: [f.label, r?.error || r?.explain, v?.overridden ? `Typed over: ${v.auto || 'empty'}` : ''].filter(Boolean).join(' — '),
            };
        }
        setChips(chips);
    }, [isTemplate, mapping.fields, mapping.groupSets, values, results, figures, changed, setChips]);

    useEffect(() => {
        setQuickEnabled(editable);
        return () => { select(null); setChips({}); closeQuick(); setQuickEnabled(false); };
    }, [editable, select, setChips, closeQuick, setQuickEnabled]);

    // ---------------------------------------------------------------- editor
    const editor = useEditor({
        extensions: ucEditorExtensions,
        editable,
        content: '',
        editorProps: {
            handleDoubleClick: (view, pos, event) => dblClick.current(view, pos, event),
            handleTextInput: (view, _from, _to, text) => typeIn.current(view, text),
            handleKeyDown: (view, event) => keyDown.current(view, event),
            handlePaste: (view, event) => {
                const text = event.clipboardData?.getData('text/plain')?.replace(/\s*\n\s*/g, ' ') || '';
                return text ? typeIn.current(view, text) : true;
            },
        },
    });
    const structure = useMemo(() => JSON.stringify(mapping.fields.map((f) => [f.id, f.anchor])), [mapping.fields]);
    useEffect(() => {
        if (!editor || !model) return;
        editor.chain().setMeta(UC_ALLOW, true).setContent(buildEditorContent(model, mapping.fields)).run();
        const want = pendingCursor.current;
        if (want) {
            pendingCursor.current = null;
            let at = -1;
            editor.state.doc.descendants((n, pos) => { if (at < 0 && n.type.name === 'ucField' && n.attrs.fid === want.fid) at = pos; });
            if (at >= 0) editor.chain().focus().setTextSelection(want.side === 'after' ? at + 1 : at).run();
        }
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [editor, model, structure]);

    const orderedIds = useCallback(() => {
        if (isExcel) {
            const sheetNo = (name: string) => Math.max(0, sheetModel?.sheets.findIndex((sh) => sh.name === name) ?? 0);
            return mapping.fields
                .filter((f) => isCellAnchor(f.anchor))
                .map((f) => { const a = f.anchor as { sheet: string; cell: string }; const p = parseAddr(a.cell); return { id: f.id, k: [sheetNo(a.sheet), p?.r ?? 0, p?.c ?? 0] }; })
                .sort((x, y) => x.k[0] - y.k[0] || x.k[1] - y.k[1] || x.k[2] - y.k[2])
                .map((x) => x.id);
        }
        const ids: string[] = [];
        editor?.state.doc.descendants((n) => { if (n.type.name === 'ucField') ids.push(n.attrs.fid as string); });
        return ids;
    }, [editor, isExcel, sheetModel, mapping.fields]);

    const focusField = (fid: string) => {
        select(fid);
        setTab('field');
        const f = mapping.fields.find((x) => x.id === fid);
        if (f && isCellAnchor(f.anchor)) {
            const i = sheetModel?.sheets.findIndex((sh) => sh.name === (f.anchor as { sheet: string }).sheet) ?? -1;
            if (i >= 0) setSheetIdx(i);
            setSelCell({ sheet: f.anchor.sheet, addr: f.anchor.cell });
            return;
        }
        document.querySelector(`.uc-doc [data-fid="${fid}"]`)?.scrollIntoView({ block: 'center', behavior: 'smooth' });
    };

    // ---------------------------------------------------------------- changes
    const touch = () => { setDirty(true); setMessage(null); };
    const updateField = (field: UCFieldDef) => {
        touch();
        setMapping((m) => ({ ...m, fields: m.fields.map((f) => (f.id === field.id ? field : f)) }));
        // A different source makes the old check meaningless
        setValues((v) => (v[field.id] ? { ...v, [field.id]: { ...v[field.id], checked: false } } : v));
    };
    const setValue = (fid: string, v: FieldValue) => {
        touch();
        setValues((cur) => ({ ...cur, [fid]: v }));
        if (v.checked) setChanged((c) => { const n = new Set(c); n.delete(fid); return n; });
    };
    const deleteField = (fid: string) => {
        touch();
        setMapping((m) => ({ ...m, fields: m.fields.filter((f) => f.id !== fid) }));
        setValues((v) => { const n = { ...v }; delete n[fid]; return n; });
        select(null);
    };
    /** A new field from a selection / cursor in `state`; its id, or null (message shown). */
    const createField = (state: EditorState, label?: string, source: FieldSource = { kind: 'manual' }): string | null => {
        const res = anchorFromSelection(state);
        if (!res.ok) { setMessage({ tone: 'error', text: res.reason }); return null; }
        const field: UCFieldDef = {
            id: newFieldId(), anchor: res.anchor, original: res.original, source,
            format: guessFormat(res.original), label: label ? label.slice(0, 80) : undefined,
        };
        touch();
        setMapping((m) => ({ ...m, fields: [...m.fields, field] }));
        return field.id;
    };
    /**
     * Make a field where the cursor is (or from the selection) and ask what goes there,
     * right at the cursor. On a selected field, reopen its box. Button, Ctrl/⌘+Enter, F2.
     */
    const makeFieldAtCaret = (view: EditorView) => {
        if (!editable || !model) return;
        const sel = view.state.selection;
        const at = (pos: number) => {
            try {
                const c = view.coordsAtPos(pos);
                return { x: c.left, y: c.bottom };
            } catch {
                return { x: window.innerWidth / 2, y: window.innerHeight / 3 };
            }
        };
        if (sel instanceof NodeSelection && chipAt(sel.node)) {
            const fid = chipAt(sel.node)!;
            openQuick({ fid, ...at(sel.from), context: contextLabelAt(view.state, sel.from) });
            return;
        }
        const context = contextLabelAt(view.state, sel.from);
        const id = createField(view.state, context);
        if (id) {
            const pos = at(sel.from);
            setTimeout(() => openQuick({ fid: id, ...pos, context }), 30);
        }
    };
    const addFieldFromSelection = () => {
        if (isExcel) {
            if (!selCell) { setMessage({ tone: 'info', text: 'Click the cell where the value goes first.' }); return; }
            const r = document.querySelector(`[data-addr="${cellOf(selCell)?.addr ?? selCell.addr}"]`)?.getBoundingClientRect();
            activateCell(selCell, r?.left ?? window.innerWidth / 2, r?.bottom ?? window.innerHeight / 3);
            return;
        }
        if (editor) makeFieldAtCaret(editor.view);
    };
    // Double-click a blank or word: make it a field and ask what goes there, right there
    dblClick.current = (view, pos, event) => {
        if (!editable || !model) return false;
        if ((event.target as HTMLElement | null)?.closest?.('[data-fid]')) return true; // the chip opens its own box
        const range = wordRangeAt(view.state, pos);
        if (!range) return false;
        const state = view.state.apply(view.state.tr.setSelection(TextSelection.create(view.state.doc, range.from, range.to)));
        const context = contextLabelAt(view.state, range.from);
        const id = createField(state, context);
        if (id) setTimeout(() => openQuick({ fid: id, x: event.clientX, y: event.clientY, context }), 30);
        return true;
    };
    // ---------------------------------------------------------------- Excel: fields on cells
    const cellOf = (c: CellRef) => sheetModel?.sheets.find((sh) => sh.name === c.sheet)?.byAddr.get(c.addr);
    const fidAtCell = (c: CellRef) => {
        const cell = cellOf(c);
        return fieldAt.get(`${c.sheet}!${cell?.addr ?? c.addr}`);
    };
    const cellLabel = (c: CellRef) => {
        const sh = sheetModel?.sheets.find((x) => x.name === c.sheet);
        return sh ? cellContextLabel(sh, cellOf(c)?.addr ?? c.addr) : '';
    };
    const selectCell = (c: CellRef) => {
        setSelCell(c);
        const fid = fidAtCell(c);
        select(fid ?? null);
        if (fid) setTab('field');
    };
    /** A field on a cell; refused on the agency's formula cells. */
    const createCellField = (c: CellRef, source: FieldSource, label?: string): string | null => {
        const cell = cellOf(c);
        if (cell?.formula) {
            setMessage({ tone: 'info', text: `${cell.addr} holds the agency's formula (=${cell.formula}); it is recalculated from the filled cells, not filled itself.` });
            return null;
        }
        const original = cell?.text ?? '';
        const field: UCFieldDef = {
            id: newFieldId(), anchor: { sheet: c.sheet, cell: cell?.addr ?? c.addr }, original, source,
            format: guessFormat(original), label: label ? label.slice(0, 80) : undefined,
        };
        touch();
        setMapping((m) => ({ ...m, fields: [...m.fields, field] }));
        return field.id;
    };
    const activateCell = (c: CellRef, x: number, y: number) => {
        if (!editable) return;
        setSelCell(c);
        const context = cellLabel(c);
        const existing = fidAtCell(c);
        if (existing) { openQuick({ fid: existing, x, y, context }); return; }
        const id = createCellField(c, { kind: 'manual' }, context);
        if (id) setTimeout(() => openQuick({ fid: id, x, y, context }), 30);
    };
    const typeCell = (c: CellRef, text: string) => {
        if (!editable) return;
        const existing = fidAtCell(c);
        if (existing) { editValue(existing, (v) => v + text); return; }
        // Typed into a cell: fixed text in a template, a value typed by hand in a UC
        const id = createCellField(c, isTemplate ? { kind: 'fixed', text } : { kind: 'manual' }, cellLabel(c));
        if (!id) return;
        if (!isTemplate) setValues((cur) => ({ ...cur, [id]: { value: text, auto: null, overridden: false, checked: true } }));
        select(id);
    };
    const eraseCell = (c: CellRef) => {
        if (!editable) return;
        const existing = fidAtCell(c);
        if (existing) {
            const f = fieldOf(existing);
            const current = currentText(existing);
            if (!current) return;
            const next = current.slice(0, -1);
            if (!next && isTyped(f) && !isDeletionField(f!)) deleteField(existing); else editValue(existing, () => next);
            return;
        }
        // The agency's text in a cell: removed in the filled copy
        const cell = cellOf(c);
        if (!cell?.text.trim() || cell.formula) return;
        const id = createCellField(c, isTemplate ? { kind: 'fixed', text: '' } : { kind: 'manual' }, cellLabel(c));
        if (id && !isTemplate) setValues((cur) => ({ ...cur, [id]: { value: '', auto: null, overridden: false, checked: true } }));
    };

    // ---------------------------------------------------------------- typing in the document
    // Everything typed or deleted becomes a field, so the filled .docx and the PDF show
    // exactly what is on screen and every change is visible to whoever checks it.
    const fieldOf = (id: string) => mapping.fields.find((f) => f.id === id);
    /** Change a field's value from the keyboard (functional, so fast typing never loses keys). */
    const editValue = (fid: string, change: (value: string) => string) => {
        const field = fieldOf(fid);
        if (!field) return;
        touch();
        if (isTemplate) {
            // In a template only fixed text is typed; a figure field keeps its figure
            if (field.source.kind !== 'fixed') {
                setMessage({ tone: 'info', text: 'This field is filled from a figure. To type text instead, choose “Fixed text” in the Field panel.' });
                return;
            }
            setMapping((m) => ({ ...m, fields: m.fields.map((f) => (f.id === fid && f.source.kind === 'fixed' ? { ...f, source: { kind: 'fixed', text: change(f.source.text) } } : f)) }));
            return;
        }
        setValues((cur) => {
            const v = cur[fid] ?? { value: '', auto: null, overridden: false, checked: false };
            const value = change(v.value);
            return {
                ...cur,
                // Typed by hand: Staff wrote it, so it counts as checked. Over a ledger value: check again.
                [fid]: field.source.kind === 'manual'
                    ? { ...v, value, overridden: false, checked: true }
                    : { ...v, value, overridden: value !== (v.auto ?? ''), checked: false },
            };
        });
    };
    const chipAt = (node: { type: { name: string }; attrs: Record<string, unknown> } | null | undefined) =>
        node?.type.name === 'ucField' ? (node.attrs.fid as string) : null;
    /** The text a field shows for keyboard editing: fixed text in a template, else its value. */
    const currentText = (fid: string) => {
        const f = fieldOf(fid);
        if (isTemplate) return f?.source.kind === 'fixed' ? f.source.text : '';
        return values[fid]?.value ?? '';
    };
    /** Typed (or deleted) by Staff, not filled from a figure. */
    const isTyped = (f: UCFieldDef | undefined) => !!f && (f.source.kind === 'manual' || f.source.kind === 'fixed');
    /** A hand-entered field from `state`'s selection / cursor with `value`, cursor after it. */
    const newTypedField = (state: EditorState, value: string) => {
        // In a template, typed text is the same for every UC
        const id = createField(state, undefined, isTemplate ? { kind: 'fixed', text: value } : { kind: 'manual' });
        if (!id) return;
        if (!isTemplate) setValues((cur) => ({ ...cur, [id]: { value, auto: null, overridden: false, checked: true } }));
        pendingCursor.current = { fid: id, side: 'after' };
        select(id);
    };
    /** Grow a deletion field over one more character to its left / right. */
    const growDeletion = (view: EditorView, fid: string, side: 'left' | 'right') => {
        const field = fieldOf(fid);
        if (!field || !('spans' in field.anchor)) return;
        let chipPos = -1;
        view.state.doc.descendants((n, pos) => { if (chipPos < 0 && n.type.name === 'ucField' && n.attrs.fid === fid) chipPos = pos; });
        if (chipPos < 0) return;
        const $chip = view.state.doc.resolve(side === 'left' ? chipPos : chipPos + 1);
        const next = side === 'left' ? $chip.nodeBefore : $chip.nodeAfter;
        const src = next?.isText ? next.marks.find((m) => m.type.name === 'ucSrc')?.attrs as { r: number; o: number } | undefined : undefined;
        if (!next || !src) return;
        const idx = side === 'left' ? src.o + next.text!.length - 1 : src.o;
        const ch = next.text![side === 'left' ? next.text!.length - 1 : 0];
        const spans = [...field.anchor.spans];
        const hit = spans.find((sp) => sp.r === src.r && (side === 'left' ? sp.s === idx + 1 : sp.e === idx));
        if (hit) { if (side === 'left') hit.s = idx; else hit.e = idx + 1; } else spans.push({ r: src.r, s: idx, e: idx + 1 });
        updateField({
            ...field, anchor: { spans }, original: side === 'left' ? ch + field.original : field.original + ch,
            ...(isTemplate ? { source: { kind: 'fixed', text: '' } as FieldSource } : {}),
        });
        if (!isTemplate) setValues((cur) => ({ ...cur, [fid]: { value: '', auto: null, overridden: false, checked: true } }));
        pendingCursor.current = { fid, side: side === 'left' ? 'before' : 'after' };
    };

    typeIn.current = (view, text) => {
        if (!editable || !model) return true;
        const sel = view.state.selection;
        if (sel instanceof NodeSelection && chipAt(sel.node)) { editValue(chipAt(sel.node)!, () => text); return true; }
        if (sel.empty) {
            const before = chipAt(sel.$from.nodeBefore);
            if (before) { editValue(before, (v) => v + text); return true; }
            const after = chipAt(sel.$from.nodeAfter);
            if (after) { editValue(after, (v) => text + v); return true; }
        }
        newTypedField(view.state, text);
        return true;
    };

    keyDown.current = (view, event) => {
        if (!editable || !model) return false;
        // Shortcut for "Make field from selection"
        if ((event.key === 'Enter' && (event.ctrlKey || event.metaKey)) || event.key === 'F2') {
            makeFieldAtCaret(view);
            return true;
        }
        if (event.key === 'Enter') return true; // the agency's layout stays as it is
        if (event.key !== 'Backspace' && event.key !== 'Delete') return false;
        const back = event.key === 'Backspace';
        const sel = view.state.selection;
        if (sel instanceof NodeSelection && chipAt(sel.node)) {
            const fid = chipAt(sel.node)!;
            const f = fieldOf(fid);
            if (isTyped(f) && !isDeletionField(f!)) deleteField(fid); else editValue(fid, () => '');
            return true;
        }
        if (!sel.empty) { newTypedField(view.state, ''); return true; } // delete the selected agency text
        const near = back ? sel.$from.nodeBefore : sel.$from.nodeAfter;
        const fid = chipAt(near);
        if (fid) {
            const f = fieldOf(fid);
            const current = currentText(fid);
            if (current) {
                const next = back ? current.slice(0, -1) : current.slice(1);
                // A typed field emptied by Backspace gives its blank back
                if (!next && isTyped(f) && !isDeletionField(f!)) deleteField(fid);
                else editValue(fid, () => next);
            } else if (f && isDeletionField(f)) {
                growDeletion(view, fid, back ? 'left' : 'right');
            }
            return true;
        }
        // Delete one character of the agency's text
        const from = back ? sel.from - 1 : sel.from;
        const to = back ? sel.from : sel.from + 1;
        const ch = from < 0 ? '' : view.state.doc.textBetween(Math.max(0, from), to);
        if (!ch) return true;
        // A blank is not text to delete: step over it (typing there fills the blank)
        if (/[_….\-–—]/.test(ch)) {
            view.dispatch(view.state.tr.setSelection(TextSelection.create(view.state.doc, back ? from : to)));
            return true;
        }
        const state = view.state.apply(view.state.tr.setSelection(TextSelection.create(view.state.doc, from, to)));
        newTypedField(state, '');
        if (pendingCursor.current) pendingCursor.current.side = back ? 'before' : 'after';
        return true;
    };

    // A template has no project: no values to preview
    const previewOf = (v: VariableDef) => (isTemplate ? '' : formatValue(v.get(fillCtx), v.format));
    const previewHead = (o: HeadOption) => (isTemplate ? '' : formatValue(headValue(fillCtx, { id: o.source.headId, name: o.source.headName }, o.source.metric), 'amount'));
    const nextUnchecked = () => {
        const ids = orderedIds();
        const start = selected ? ids.indexOf(selected) + 1 : 0;
        const next = [...ids.slice(start), ...ids.slice(0, start)].find((id) => !values[id]?.checked);
        if (next) focusField(next);
        else setMessage({ tone: 'info', text: 'Every field is checked.' });
    };

    const total = mapping.fields.length;
    const checkedCount = mapping.fields.filter((f) => values[f.id]?.checked).length;
    const allChecked = total > 0 && checkedCount === total;

    // ---------------------------------------------------------------- saving
    const save = async (verified: boolean) => {
        setBusy(verified ? 'verify' : 'save');
        setMessage(null);
        try {
            const res = await saveFill({
                docname: doc.name, row_name: row.name, verified: verified ? 1 : 0,
                field_mapping: JSON.stringify(mapping), filled_values: JSON.stringify(values), head_mapping: JSON.stringify(headMapping),
            });
            setDirty(false);
            if (res?.message?.row) { setRow(res.message.row); onSaved(res.message.row); }
            setMessage({ tone: 'info', text: verified ? 'Verified and saved. Creating the files…' : 'Saved.' });
            return true;
        } catch (e) {
            setMessage({ tone: 'error', text: parseFrappeError(e) });
            return false;
        } finally {
            setBusy('');
        }
    };
    /** The filled .docx and PDF of this verified copy, then the request's combined PDF. */
    const createFiles = async () => {
        if (!(isExcel ? sheetModel : model) || !sourceBytes.current) return;
        setBusy('outputs');
        try {
            const serverPdf = async (fileName: string, b64: string) => {
                const r = await docxToPdf({ file_name: fileName, file_data: b64 });
                return r?.message?.status === 'success' && r.message.pdf ? r.message.pdf : null;
            };
            const out = isExcel
                ? await makeXlsxOutputs({ original: sourceBytes.current, model: sheetModel!, fields: mapping.fields, values, title: row.document_title, serverPdf })
                    .then((o) => ({ docx: o.file, pdf: o.pdf, route: o.route }))
                : await makeDocumentOutputs({ original: sourceBytes.current, model: model!, fields: mapping.fields, values, title: row.document_title, serverPdf });
            const stored = await storeOutputs({ docname: doc.name, row_name: row.name, docx_data: bytesToBase64(out.docx), pdf_data: bytesToBase64(out.pdf) });
            const updated = stored?.message?.row;
            if (updated) { setRow(updated); onSaved(updated); }
            // Every verified document, in the request's order (this one from the fresh bytes)
            const sources = isLetter ? [] : allRows
                .filter((r) => !isCaLetter(r))
                .map((r) => (r.name === row.name ? out.pdf : r.fill_status === 'Verified' && r.filled_pdf ? r.filled_pdf : null))
                .filter((x): x is Uint8Array | string => !!x);
            if (sources.length) await storeCombined({ docname: doc.name, pdf_data: bytesToBase64(await combinePdfs(sources)) });
            setChanged(new Set());
            setMessage({
                tone: 'info',
                text: `Verified — Copy ${stored?.message?.copy ?? ''} created (PDF ${out.route === 'libreoffice' ? `by LibreOffice, identical to the ${isExcel ? 'Excel' : 'Word'} file` : 'laid out in the browser'}). ` +
                    (isLetter ? 'It goes first in the packet for the CA.' : 'The combined PDF of all documents is now the "UC Prepared by R&D Office" file.'),
            });
        } catch (e) {
            setMessage({ tone: 'error', text: `The document is verified, but its files could not be created: ${parseFrappeError(e)} Use “Create files” to try again.` });
        } finally {
            setBusy('');
        }
    };
    const verify = async () => { if (await save(true)) await createFiles(); };

    const saveToLibrary = async () => {
        if (!(await save(false))) return;
        setBusy('layout');
        try {
            await saveLayout({ docname: doc.name, row_name: row.name });
            setMessage({ tone: 'info', text: 'Field layout saved to the library. The next UC that picks this format fills automatically.' });
        } catch (e) {
            setMessage({ tone: 'error', text: parseFrappeError(e) });
        } finally {
            setBusy('');
        }
    };
    /** Template: store the layout on the library format (Ready: every UC that picks it fills). */
    const saveTemplateLayout = async () => {
        if (!template) return;
        setBusy('layout');
        setMessage(null);
        try {
            await saveFormatLayout({ name: template.name, field_mapping: JSON.stringify({ version: 1, fields: mapping.fields, groupSets: mapping.groupSets }) });
            setDirty(false);
            setMessage({
                tone: 'info',
                text: mapping.fields.length
                    ? `Layout saved: ${mapping.fields.length} field(s). ${template.title} is Ready — every UC that picks it fills automatically.`
                    : 'Layout cleared. The format is File only again.',
            });
            onLayoutSaved?.();
        } catch (e) {
            setMessage({ tone: 'error', text: parseFrappeError(e) });
        } finally {
            setBusy('');
        }
    };
    const applyPeriod = async () => {
        setBusy('period');
        try {
            const res = await savePeriod({ docname: doc.name, kind: period.uc_period_kind, period_from: period.uc_period_from, period_to: period.uc_period_to });
            if (res?.message) setPeriod({ uc_period_kind: res.message.uc_period_kind, uc_period_from: res.message.uc_period_from, uc_period_to: res.message.uc_period_to });
            setEditingPeriod(false);
        } catch (e) {
            setMessage({ tone: 'error', text: parseFrappeError(e) });
        } finally {
            setBusy('');
        }
    };
    const close = () => {
        if (dirty && !window.confirm('You have unsaved changes. Close without saving?')) return;
        onClose();
    };

    // ---------------------------------------------------------------- what the selection draws on
    const selectedField = mapping.fields.find((f) => f.id === selected) || null;
    const highlight = useMemo<LedgerHighlight | null>(() => {
        if (!selectedField) return null;
        const s = selectedField.source;
        if (s.kind === 'var') return { vars: [s.key] };
        if (s.kind === 'formula') return { vars: Array.from(s.expr.matchAll(/[A-Za-z_][A-Za-z0-9_]*/g)).map((m) => m[0]).filter((k) => VARIABLE_BY_KEY.has(k)) };
        if (s.kind === 'group') {
            const m = headMapping[s.set] || {};
            return { vars: [], metric: s.metric, headIds: new Set(Object.keys(m).filter((id) => m[id] === s.group)) };
        }
        if (s.kind === 'head') return { vars: [], metric: s.metric, headIds: new Set([String(s.headId)]), headNames: new Set([s.headName.toLowerCase()]) };
        return null;
    }, [selectedField, headMapping]);

    const statusChip = isTemplate
        ? (dirty ? 'Unsaved changes' : mapping.fields.length ? 'Ready' : 'No fields yet')
        : row.fill_status === 'Verified' && !dirty ? 'Verified' : dirty ? 'Unsaved changes' : row.fill_status;

    return createPortal(
        <div className="fixed inset-0 z-[9990] bg-black/60 flex flex-col">
            {/* Header */}
            <div className="flex items-center gap-3 flex-wrap px-4 py-2.5 bg-white dark:bg-zinc-900 border-b border-zinc-200 dark:border-zinc-800 shrink-0">
                <FileText className="w-4 h-4 text-[#D97757]" />
                <div className="min-w-0">
                    <p className="font-bold text-zinc-900 dark:text-zinc-100 truncate">
                        {isTemplate ? `Set up fields — ${template!.title}` : `${isLetter ? 'Letter to the CA' : editable ? 'Prepare UC' : 'UC document'} — ${row.document_title}`}
                    </p>
                    <p className="text-[11px] text-zinc-500 truncate">
                        {isTemplate
                            ? `Library format ${template!.name} v${template!.version} · the fields every UC using it gets filled`
                            : `${doc.name} · ${row.source === 'Library' ? `Library format ${row.uc_format_template} v${row.format_version}` : row.source}`}
                    </p>
                </div>
                <span className={cn('text-[10px] font-semibold px-2 py-0.5 rounded-full border',
                    statusChip === 'Verified' || statusChip === 'Ready' ? 'bg-emerald-50 text-emerald-700 border-emerald-200' : dirty ? 'bg-amber-50 text-amber-700 border-amber-200' : 'bg-zinc-100 text-zinc-600 border-zinc-200')}>
                    {statusChip}
                </span>
                <div className="ml-auto flex items-center gap-2 flex-wrap">
                    {isTemplate && editable && (
                        <button className={primaryBtn} onClick={saveTemplateLayout} disabled={!!busy || !dirty}
                            title="Store these fields on the library format; every UC that picks it fills automatically">
                            {busy === 'layout' ? <Loader2 className="w-4 h-4 animate-spin" /> : <Library className="w-4 h-4" />} Save layout
                        </button>
                    )}
                    {!isTemplate && (
                    <button className={ghostBtn} onClick={() => setEditingPeriod((v) => !v)} disabled={isLetter || (!editable && !period.uc_period_to)}>
                        <CalendarRange className="w-4 h-4" /> {ucPeriodLabel(period) || 'Set UC period'}
                    </button>
                    )}
                    {row.filled_pdf && (
                        <a className={ghostBtn} href={downloadUrl(row.filled_pdf)} title="The filled PDF (print and sign this)">
                            <FileDown className="w-4 h-4" /> PDF
                        </a>
                    )}
                    {row.filled_file && (
                        <a className={ghostBtn} href={downloadUrl(row.filled_file)} title="The agency's file with the values filled in">
                            <FileDown className="w-4 h-4" /> Filled {isExcel ? '.xlsx' : '.docx'}
                        </a>
                    )}
                    {row.source_file && <a className={ghostBtn} href={downloadUrl(row.source_file)} title="Download the blank format"><Download className="w-4 h-4" /></a>}
                    {editable && canFill && !isTemplate && (
                        <>
                            <button className={ghostBtn} onClick={() => save(false)} disabled={!!busy}>
                                {busy === 'save' ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />} Save
                            </button>
                            {row.source === 'Library' && (
                                <button className={ghostBtn} onClick={saveToLibrary} disabled={!!busy || !total}
                                    title="Save these fields (not the values) to the library format, so the next UC fills automatically">
                                    {busy === 'layout' ? <Loader2 className="w-4 h-4 animate-spin" /> : <Library className="w-4 h-4" />} Save layout to library
                                </button>
                            )}
                        </>
                    )}
                    <button onClick={close} className="p-2 rounded-lg hover:bg-zinc-100 dark:hover:bg-zinc-800 text-zinc-500" aria-label="Close"><X className="w-5 h-5" /></button>
                </div>
            </div>

            {editingPeriod && (
                <div className="px-4 py-3 bg-amber-50 dark:bg-amber-900/20 border-b border-amber-200 dark:border-amber-800 shrink-0">
                    {editable ? (
                        <div className="flex items-end gap-3 flex-wrap">
                            <div className="flex-1 min-w-[320px]">
                                <UCPeriodFields data={{ ...period, sanctioned_letter_date: doc.sanctioned_letter_date, prj_start_date: doc.prj_start_date, prj_end_date: doc.prj_end_date }} onChange={(v) => setPeriod((p) => ({ ...p, ...v }))} />
                            </div>
                            <button className={primaryBtn} onClick={applyPeriod} disabled={busy === 'period' || !period.uc_period_kind || !period.uc_period_from || !period.uc_period_to}>
                                {busy === 'period' && <Loader2 className="w-4 h-4 animate-spin" />} Use this period
                            </button>
                        </div>
                    ) : <p className="text-sm text-amber-800">{ucPeriodLabel(period) || 'No UC period set.'}</p>}
                </div>
            )}

            {message && (
                <div className={cn('px-4 py-2 text-xs border-b shrink-0', message.tone === 'error' ? 'bg-red-50 text-red-700 border-red-200' : 'bg-emerald-50 text-emerald-800 border-emerald-200')}>
                    {message.text}
                </div>
            )}

            {/* Body */}
            <div className="flex-1 min-h-0 grid grid-cols-1 lg:grid-cols-[minmax(300px,28%)_1fr_340px]">
                <div className="min-h-0 border-r border-zinc-200 dark:border-zinc-800 hidden lg:block">
                    {isTemplate ? (
                        <div className="h-full flex flex-col bg-white dark:bg-zinc-900">
                            <div className="px-4 py-2.5 border-b border-zinc-200 dark:border-zinc-800 shrink-0">
                                <p className="text-sm font-bold text-zinc-900 dark:text-zinc-100">Fields of this format</p>
                                <p className="text-[11px] text-zinc-500">{mapping.fields.length} field(s) · filled in every UC that uses it</p>
                            </div>
                            <div className="flex-1 overflow-y-auto p-3 space-y-1.5">
                                {(() => { const ids = orderedIds().filter((id) => fieldOf(id)); return [...ids, ...mapping.fields.map((f) => f.id).filter((id) => !ids.includes(id))]; })().map((id, i) => {
                                    const f = fieldOf(id)!;
                                    return (
                                        <button key={id} onClick={() => focusField(id)}
                                            className={cn('w-full text-left rounded-md border px-2.5 py-1.5', selected === id ? 'border-[#D97757] bg-[#D97757]/5' : 'border-zinc-200 dark:border-zinc-800 hover:bg-zinc-50 dark:hover:bg-zinc-800')}>
                                            <p className="text-xs font-medium text-zinc-900 dark:text-zinc-100 truncate">{i + 1}. {f.label || f.original || 'Field'}</p>
                                            <p className="text-[11px] text-zinc-500 truncate">{describeSource(f, mapping.groupSets) || (isDeletionField(f) ? 'Removes the format’s text' : '')}</p>
                                        </button>
                                    );
                                })}
                                <div className="text-[11px] text-zinc-500 leading-relaxed pt-2 space-y-1">
                                    <p><b>Double-click</b> a blank, or click where the value goes and press <b>Ctrl+Enter</b>, then pick what fills it: a figure, a budget head’s figure, a formula, or fixed text.</p>
                                    <p>Text you <b>type</b> into the format goes into every UC; text you <b>delete</b> is removed in every UC.</p>
                                    <p>Head groups (Recurring / Non-Recurring, GFR types, agency rows) are named here; each UC maps its own heads.</p>
                                </div>
                            </div>
                        </div>
                    ) : (
                    <LedgerFiguresPane figures={figures} sanction={sanction} loading={figLoading} error={figError} periodLabel={ucPeriodLabel(period)}
                        highlight={highlight} onRefresh={loadFigures} onOpenLedger={() => setShowLedger(true)} />
                    )}
                </div>

                <div className="min-h-0 flex flex-col bg-zinc-200 dark:bg-zinc-950">
                    {editable && canFill && (
                        <div className="flex items-center gap-2 flex-wrap px-4 py-2 bg-white dark:bg-zinc-900 border-b border-zinc-200 dark:border-zinc-800">
                            <button className={primaryBtn} onClick={addFieldFromSelection} disabled={!(model || sheetModel)}
                                onMouseDown={(e) => e.preventDefault() /* keep the cursor where it is in the document */}
                                title="Click where the value goes (or select a blank / old value), then press Ctrl+Enter or F2 — or click here">
                                <MousePointerClick className="w-4 h-4" /> Make field from selection
                                <kbd className="ml-1 px-1.5 py-0.5 rounded bg-white/25 text-[10px] font-mono">Ctrl+Enter</kbd>
                            </button>
                            <span className="text-[11px] text-zinc-500 hidden xl:inline">
                                {isExcel
                                    ? <>Click a cell and press <b>Ctrl+Enter</b> (or F2), <b>double-click</b> it, or just <b>type</b>. Formula cells (ƒx) stay the agency&apos;s.</>
                                    : <>Click where the value goes and press <b>Ctrl+Enter</b> (or F2), <b>double-click</b> a blank, or just <b>type</b> into the form.</>}
                            </span>
                            <span className="ml-auto flex items-center gap-3 text-[10px] text-zinc-500">
                                <span className="inline-flex items-center gap-1"><i className="w-2.5 h-2.5 rounded-sm bg-emerald-200 border border-emerald-400" />{isTemplate ? 'figure' : 'from ledger'}</span>
                                {!isTemplate && <span className="inline-flex items-center gap-1"><i className="w-2.5 h-2.5 rounded-sm bg-amber-200 border border-amber-400" />typed over</span>}
                                <span className="inline-flex items-center gap-1"><i className="w-2.5 h-2.5 rounded-sm bg-sky-200 border border-sky-400" />{isTemplate ? 'fixed text' : 'by hand'}</span>
                            </span>
                        </div>
                    )}
                    {isExcel && !docError ? (
                        <div className="flex-1 min-h-0 p-2">
                            {!sheetModel ? (
                                <p className="flex items-center justify-center gap-2 mt-16 text-sm text-zinc-500"><Loader2 className="w-4 h-4 animate-spin" /> Opening the workbook…</p>
                            ) : (
                                <SheetView
                                    model={sheetModel}
                                    sheetIndex={sheetIdx}
                                    onSheetIndex={setSheetIdx}
                                    fieldAt={fieldAt}
                                    formulaText={formulaText}
                                    selected={selCell}
                                    editable={editable}
                                    onSelect={selectCell}
                                    onActivate={activateCell}
                                    onType={typeCell}
                                    onErase={eraseCell}
                                />
                            )}
                        </div>
                    ) : (
                    <div className="flex-1 overflow-y-auto p-4 md:p-8">
                        {!canFill ? (
                            <div className="max-w-xl mx-auto mt-10 p-6 rounded-xl bg-white dark:bg-zinc-900 text-sm text-zinc-600 dark:text-zinc-300">
                                <p className="font-semibold mb-2">{row.format_kind} formats are not filled here yet.</p>
                                <p>Filling PDF formats comes in Phase 3. Download the format to fill it by hand for now.</p>
                            </div>
                        ) : docError ? (
                            <div className="max-w-xl mx-auto mt-10 p-4 rounded-xl bg-red-50 border border-red-200 text-sm text-red-700">{docError}</div>
                        ) : !model ? (
                            <p className="flex items-center justify-center gap-2 mt-16 text-sm text-zinc-500"><Loader2 className="w-4 h-4 animate-spin" /> Opening the format…</p>
                        ) : (
                            <div className={cn(
                                'uc-doc mx-auto max-w-[860px] bg-white text-zinc-900 shadow-lg rounded-sm px-10 py-10 text-[13px] leading-relaxed',
                                '[&_.ProseMirror]:outline-none [&_p]:my-1 [&_p]:min-h-[1em]',
                                '[&_table]:w-full [&_table]:border-collapse [&_table]:my-2 [&_td]:border [&_td]:border-zinc-400 [&_td]:p-1.5 [&_td]:align-top [&_th]:border [&_th]:border-zinc-400',
                                '[&_td_p]:my-0 [&_.uc-textbox]:border-l-2 [&_.uc-textbox]:border-zinc-300 [&_.uc-textbox]:pl-2',
                            )}>
                                <EditorContent editor={editor} />
                            </div>
                        )}
                    </div>
                    )}
                </div>

                <div className="min-h-0 flex flex-col bg-white dark:bg-zinc-900 border-l border-zinc-200 dark:border-zinc-800">
                    <div className="flex border-b border-zinc-200 dark:border-zinc-800 shrink-0">
                        {([['field', 'Field', Sigma], ['heads', 'Head groups', Layers]] as const).map(([k, label, Icon]) => (
                            <button key={k} onClick={() => setTab(k)}
                                className={cn('flex-1 inline-flex items-center justify-center gap-1.5 py-2.5 text-xs font-semibold border-b-2',
                                    tab === k ? 'border-[#D97757] text-[#D97757]' : 'border-transparent text-zinc-500')}>
                                <Icon className="w-3.5 h-3.5" /> {label}
                            </button>
                        ))}
                    </div>
                    <div className="flex-1 overflow-y-auto p-4">
                        {tab === 'heads' ? (
                            <HeadGroupsPanel
                                editable={editable}
                                groupSets={mapping.groupSets}
                                onGroupSets={(sets) => { touch(); setMapping((m) => ({ ...m, groupSets: sets })); }}
                                heads={isTemplate ? [] : figures?.heads ?? []}
                                headMapping={headMapping}
                                onHeadMapping={(m) => { touch(); setHeadMapping(m); }}
                            />
                        ) : selectedField ? (
                            <FieldInspector
                                key={selectedField.id}
                                field={selectedField}
                                result={results[selectedField.id]}
                                value={values[selectedField.id]}
                                editable={editable}
                                groupSets={mapping.groupSets}
                                heads={headChoices}
                                templateMode={isTemplate}
                                onChange={updateField}
                                onValue={(v) => setValue(selectedField.id, v)}
                                onDelete={() => deleteField(selectedField.id)}
                            />
                        ) : (
                            <div className="text-sm text-zinc-500 space-y-3">
                                <p>{total ? 'Click a field in the document to see where its value comes from and check it.' : editable
                                    ? 'No fields yet. Select a blank or an old value in the document and click “Make field from selection”, then choose what fills it.'
                                    : 'This document has no fields yet.'}</p>
                                {total > 0 && <p className="text-xs">{checkedCount} of {total} values checked.</p>}
                            </div>
                        )}
                    </div>
                </div>
            </div>

            {/* Footer: the check */}
            {canFill && !isTemplate && (
                <div className="flex items-center gap-4 flex-wrap px-4 py-2.5 bg-white dark:bg-zinc-900 border-t border-zinc-200 dark:border-zinc-800 shrink-0">
                    <span className={cn('text-sm font-semibold', allChecked ? 'text-emerald-700' : 'text-zinc-700 dark:text-zinc-300')}>
                        {checkedCount} of {total} values checked
                    </span>
                    {changed.size > 0 && <span className="text-xs text-amber-700">{changed.size} changed since checked</span>}
                    <button className="inline-flex items-center gap-1 text-xs font-semibold text-[#D97757] hover:underline disabled:opacity-40" onClick={nextUnchecked} disabled={!total}>
                        Next unchecked <ChevronRight className="w-3.5 h-3.5" />
                    </button>
                    {editable && (
                        <div className="ml-auto flex items-center gap-3">
                            <label className="flex items-center gap-2 text-xs text-zinc-700 dark:text-zinc-300">
                                <input type="checkbox" checked={confirmed} disabled={!allChecked} onChange={(e) => setConfirmed(e.target.checked)} />
                                I have checked every value against the UC ledger
                            </label>
                            {row.fill_status === 'Verified' && !row.filled_pdf && !dirty && (
                                <button className={ghostBtn} onClick={createFiles} disabled={!!busy || !(model || sheetModel)}>
                                    {busy === 'outputs' ? <Loader2 className="w-4 h-4 animate-spin" /> : <FileDown className="w-4 h-4" />} Create files
                                </button>
                            )}
                            <button className={primaryBtn} onClick={verify} disabled={!allChecked || !confirmed || !!busy}>
                                {busy === 'verify' || busy === 'outputs' ? <Loader2 className="w-4 h-4 animate-spin" /> : <CheckCircle2 className="w-4 h-4" />}
                                {busy === 'outputs' ? 'Creating files…' : 'Mark verified & save'}
                            </button>
                        </div>
                    )}
                    {!editable && row.verified_on && (
                        <span className="ml-auto text-xs text-zinc-500">Verified by {row.verified_by} on {new Date(row.verified_on).toLocaleString('en-IN')}</span>
                    )}
                </div>
            )}

            {quick && editable && (() => {
                const f = mapping.fields.find((x) => x.id === quick.fid);
                if (!f) return null;
                return (
                    <QuickFieldPopover
                        key={f.id}
                        x={quick.x}
                        y={quick.y}
                        field={f}
                        value={values[f.id]}
                        context={quick.context || f.label || ''}
                        previewOf={previewOf}
                        headOptions={headOpts}
                        previewHead={previewHead}
                        onPickHead={(o) => { updateField({ ...f, source: o.source, format: 'amount', label: f.label || o.label }); closeQuick(); }}
                        onPick={(v) => { updateField({ ...f, source: { kind: 'var', key: v.key }, format: v.format, label: f.label || v.label }); closeQuick(); }}
                        onManual={(text) => {
                            if (isTemplate) {
                                updateField({ ...f, source: { kind: 'fixed', text } });
                            } else {
                                updateField({ ...f, source: { kind: 'manual' } });
                                setValue(f.id, { value: text, auto: null, overridden: false, checked: false });
                            }
                            closeQuick();
                        }}
                        onFormat={(fmt) => updateField({ ...f, format: fmt })}
                        onRemove={() => { deleteField(f.id); closeQuick(); }}
                        onMore={() => { closeQuick(); focusField(f.id); }}
                        onClose={closeQuick}
                    />
                );
            })()}

            {/* UC ledger, project ledger and loan expenditure, over the document */}
            {showLedger && !isTemplate && !isOverhead && (
                <UCLedgerModal doc={docWithPeriod} deptName={deptName} floating onClose={() => setShowLedger(false)} />
            )}
            {/* Overhead funds are read only through Pragati's own server, which this window does */}
            <ProjectLedgerModal
                isOpen={showLedger && !isTemplate && isOverhead}
                onClose={() => setShowLedger(false)}
                projectName={doc.project_no}
                budgetHeadList={ledgerHeads}
                manualCommitments={[]}
                persistOnNavigate={false}
                initialDateRange={{ from: period.uc_period_from, to: period.uc_period_to }}
                reportDoc={docWithPeriod}
                reportDeptName={deptName}
                reportTitle="UC LEDGER"
            />
        </div>,
        document.body,
    );
};
