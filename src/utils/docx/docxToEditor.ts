/**
 * DocxModel + field layout → TipTap (ProseMirror) JSON for the Prepare UC editor, and the
 * way back: an editor selection → a field anchor in the original file.
 *
 * Every text node carries an invisible `ucSrc` mark {r, o}: the w:t number it came from
 * and its offset inside that w:t. A field replaces the text its anchor covers with one
 * `ucField` chip (atom), so the editor never holds the replaced text.
 */
import type { JSONContent } from '@tiptap/react';
import type { Node as PMNode } from '@tiptap/pm/model';
import type { EditorState } from '@tiptap/pm/state';
import type { DocxBlock, DocxModel, DocxPara } from './docxModel';
import { effectiveSpans } from './blanks';
import type { FieldAnchor, UCFieldDef } from '@/utils/ucFill/types';

interface Placement {
    field: UCFieldDef;
    s: number;
    e: number;
    /** Only the first span of a field shows the chip; later spans just lose their text. */
    chip: boolean;
}

const spansOf = (a: FieldAnchor) => ('spans' in a ? a.spans : []);

export function buildEditorContent(model: DocxModel, fields: UCFieldDef[]): JSONContent {
    const byRun = new Map<number, Placement[]>();
    const byPara = new Map<number, UCFieldDef[]>();
    for (const field of fields) {
        if ('cell' in field.anchor) continue; // an Excel cell: not part of a Word document
        if ('p' in field.anchor) {
            byPara.set(field.anchor.p, [...(byPara.get(field.anchor.p) || []), field]);
            continue;
        }
        // The whole blank around the field goes, not just the part it was placed on
        const spans = effectiveSpans(model, spansOf(field.anchor));
        spans.forEach((sp, i) => byRun.set(sp.r, [...(byRun.get(sp.r) || []), { field, s: sp.s, e: sp.e, chip: i === 0 }]));
    }
    byRun.forEach((list) => list.sort((a, b) => a.s - b.s));

    const chip = (f: UCFieldDef): JSONContent => ({ type: 'ucField', attrs: { fid: f.id } });

    const paragraph = (p: DocxPara): JSONContent => {
        const content: JSONContent[] = [];
        for (const run of p.runs) {
            if (run.br) { content.push({ type: 'hardBreak' }); continue; }
            const marks: JSONContent['marks'] = [];
            if (run.bold) marks.push({ type: 'bold' });
            if (run.italic) marks.push({ type: 'italic' });
            if (run.underline) marks.push({ type: 'underline' });
            const text = (t: string, o: number) => {
                if (!t) return;
                content.push({
                    type: 'text',
                    text: t,
                    marks: run.id >= 0 ? [...marks, { type: 'ucSrc', attrs: { r: run.id, o } }] : marks,
                });
            };
            const places = run.id >= 0 ? byRun.get(run.id) || [] : [];
            let cursor = 0;
            for (const pl of places) {
                const s = Math.max(cursor, Math.min(pl.s, run.text.length));
                text(run.text.slice(cursor, s), cursor);
                if (pl.chip) content.push(chip(pl.field));
                cursor = Math.max(s, Math.min(pl.e, run.text.length));
            }
            text(run.text.slice(cursor), cursor);
        }
        (byPara.get(p.pid) || []).forEach((f) => content.push(chip(f)));
        return {
            type: 'paragraph',
            attrs: { pid: p.pid, textbox: p.textbox ? true : null, textAlign: p.align && p.align !== 'left' ? p.align : null },
            content: content.length ? content : undefined,
        };
    };

    const blocks = (list: DocxBlock[]): JSONContent[] => list.map((b) => (b.kind === 'p' ? paragraph(b) : {
        type: 'table',
        content: b.rows.map((row) => ({
            type: 'tableRow',
            content: row.map((cell) => ({
                type: 'tableCell',
                attrs: { colspan: cell.colspan, rowspan: cell.rowspan },
                content: blocks(cell.blocks).flatMap((x) => (x.type === 'table' ? [x, { type: 'paragraph' }] : [x])),
            })),
        })),
    }));

    const content = blocks(model.blocks);
    return { type: 'doc', content: content.length ? content : [{ type: 'paragraph' }] };
}

export type AnchorResult =
    | { ok: true; anchor: FieldAnchor; original: string }
    | { ok: false; reason: string };

const srcOf = (node: PMNode) => node.marks.find((m) => m.type.name === 'ucSrc')?.attrs as { r: number; o: number } | undefined;

/** The field anchor for the current selection (text to replace) or cursor (insert point). */
export function anchorFromSelection(state: EditorState): AnchorResult {
    const { from, to, empty, $from } = state.selection;

    if (empty) {
        const parent = $from.parent;
        if (parent.type.name !== 'paragraph') return { ok: false, reason: 'Put the cursor in a line of text or an empty table cell.' };
        let hasText = false;
        parent.forEach((n) => { if (n.isText && srcOf(n)) hasText = true; });
        if (!hasText) {
            const pid = parent.attrs.pid as number | null;
            if (pid === null || pid === undefined || pid < 0) return { ok: false, reason: 'A field cannot be placed here.' };
            return { ok: true, anchor: { p: pid }, original: '' };
        }
        // Insert at the cursor inside a run
        const before = $from.nodeBefore;
        const after = $from.nodeAfter;
        if (before?.isText && srcOf(before)) {
            const src = srcOf(before)!;
            const at = src.o + before.text!.length;
            return { ok: true, anchor: { spans: [{ r: src.r, s: at, e: at }] }, original: '' };
        }
        if (after?.isText && srcOf(after)) {
            const src = srcOf(after)!;
            return { ok: true, anchor: { spans: [{ r: src.r, s: src.o, e: src.o }] }, original: '' };
        }
        return { ok: false, reason: 'Put the cursor next to the text where the value goes.' };
    }

    const spans: { r: number; s: number; e: number }[] = [];
    let original = '';
    let blocked = '';
    state.doc.nodesBetween(from, to, (node, pos) => {
        if (node.type.name === 'ucField') { blocked = 'The selection includes a field already.'; return false; }
        if (!node.isText) return true;
        const src = srcOf(node);
        const start = Math.max(from, pos) - pos;
        const end = Math.min(to, pos + node.nodeSize) - pos;
        if (end <= start) return false;
        original += node.text!.slice(start, end);
        if (!src) return false; // tabs etc.: not stored in a w:t, just dropped from the span
        const last = spans[spans.length - 1];
        if (last && last.r === src.r && last.e === src.o + start) last.e = src.o + end;
        else spans.push({ r: src.r, s: src.o + start, e: src.o + end });
        return false;
    });
    if (blocked) return { ok: false, reason: blocked };
    if (!spans.length) return { ok: false, reason: 'Select the text (or blank) that the value replaces.' };
    // A field must stay inside one paragraph
    const $to = state.doc.resolve(to);
    if ($from.parent !== $to.parent) return { ok: false, reason: 'Keep the selection inside one line or cell.' };
    return { ok: true, anchor: { spans }, original };
}

const LEADER_CH = /[_….\-–—]/;
const LEAF = '\uE000';

/**
 * The blank or word under a double-click: a run of blank characters (____, ……, -----)
 * across text nodes, else the word. null outside text; {from, to} equal in an empty line.
 */
export function wordRangeAt(state: EditorState, pos: number): { from: number; to: number } | null {
    const $pos = state.doc.resolve(pos);
    const parent = $pos.parent;
    if (!parent.isTextblock) return null;
    if (!parent.textContent) return { from: pos, to: pos };
    // One character per position; fields and breaks are a private-use mark and stop the range
    const text = parent.textBetween(0, parent.content.size, undefined, LEAF);
    let i = Math.min($pos.parentOffset, text.length - 1);
    const isLeader = (c: string | undefined) => !!c && LEADER_CH.test(c);
    const isWord = (c: string | undefined) => !!c && /\S/.test(c) && c !== LEAF && !LEADER_CH.test(c);
    if (!isLeader(text[i]) && !isWord(text[i]) && (isLeader(text[i - 1]) || isWord(text[i - 1]))) i -= 1;
    const test = isLeader(text[i]) ? isLeader : isWord(text[i]) ? isWord : null;
    if (!test) return { from: pos, to: pos };
    let a = i;
    let b = i + 1;
    while (a > 0 && test(text[a - 1])) a--;
    while (b < text.length && test(text[b])) b++;
    const start = $pos.start();
    return { from: start + a, to: start + b };
}

/** The words that say what belongs at `pos`: a table cell's column header and row label, or the text before it. */
export function contextLabelAt(state: EditorState, pos: number): string {
    const $pos = state.doc.resolve(pos);
    const clean = (s: string) => s.replace(/[_….\-–—]{2,}/g, ' ').replace(/\s+/g, ' ').trim();
    for (let d = $pos.depth; d > 0; d--) {
        if ($pos.node(d).type.name !== 'tableCell') continue;
        const row = $pos.node(d - 1);
        const table = $pos.node(d - 2);
        const col = $pos.index(d - 1);
        const header = table.firstChild && table.firstChild !== row ? clean(table.firstChild.maybeChild(col)?.textContent || '') : '';
        const rowLabel = col > 0 ? clean(row.firstChild?.textContent || '') : '';
        const here = clean($pos.parent.textBetween(0, $pos.parentOffset, undefined, ' '));
        return [header, rowLabel, here].filter(Boolean).join(' — ');
    }
    const before = clean($pos.parent.textBetween(0, $pos.parentOffset, undefined, ' '));
    return before.length > 90 ? before.slice(-90) : before;
}
