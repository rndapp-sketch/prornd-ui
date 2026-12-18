import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useFrappeGetCall, useFrappePostCall } from 'frappe-react-sdk';
import { CheckCircle2, Eye, FileSearch, FileStack, Library, Loader2, PenLine, Plus, Search, Trash2, Upload, UserRound } from 'lucide-react';
import { PrepareUCModal } from '@/components/ucPrepare/PrepareUCModal';
import { ViewFileButton } from '@/components/FilePreviewModal';
import { GroupCard, inputCls, labelCls } from '@/components/UCRequestShared';
import { KindIcon, Modal, UploadFormatsModal } from '@/components/UCFormatLibraryShared';
import { ucFormatLibraryAPI } from '@/services/apiService';
import {
    CA_REQUEST_DOCUMENT_TYPE, agencyMatches, ghostBtn, iconBtn, primaryBtn, type UCFilledDocumentRow, type UCFormat, type VerifiedCopy,
    type UCRequestDocLike,
} from '@/services/ucFormatLibrary';
import { parseFrappeError } from '@/utils/errorUtils';
import { parseJson } from '@/utils/ucFill/types';
import { cn } from '@/lib/utils';

type Tab = 'pi' | 'library' | 'upload';

interface PiFile { label: string; url: string }

/** The format files the PI attached to the request ("UC Format" rows, plus the legacy field). */
const piFormatFiles = (doc: UCRequestDocLike): PiFile[] => {
    const rows: PiFile[] = (doc.uc_attachments || [])
        .filter((r) => r.attachment && (r.document_type === 'UC Format' || r.document_type === 'Other'))
        .map((r) => ({ label: r.description || r.document_type || 'File', url: r.attachment as string }));
    if (doc.uc_format) rows.push({ label: 'UC Format', url: doc.uc_format });
    return rows;
};

const fileName = (url: string) => decodeURIComponent(url.split('?')[0].split('/').pop() || url);

const ChooseFormatModal = ({ doc, onClose, onAdded }: {
    doc: UCRequestDocLike;
    onClose: () => void;
    onAdded: (rows: UCFilledDocumentRow[]) => void;
}) => {
    const piFiles = useMemo(() => piFormatFiles(doc), [doc]);
    const [tab, setTab] = useState<Tab>(piFiles.length ? 'pi' : 'library');
    const [title, setTitle] = useState('');
    const [search, setSearch] = useState('');
    const [selected, setSelected] = useState<UCFormat | null>(null);
    const [piChoice, setPiChoice] = useState<{ file: PiFile; match: UCFormat | null; checking: boolean } | null>(null);
    const [showUpload, setShowUpload] = useState(false);
    const [error, setError] = useState('');

    const { data } = useFrappeGetCall<{ message: { data: UCFormat[] } }>(ucFormatLibraryAPI.list, { include_retired: 0 });
    const { call: findByFile } = useFrappePostCall<{ message: { match: UCFormat | null } }>(ucFormatLibraryAPI.findByFile);
    const { call: addDocument, loading: adding } = useFrappePostCall<{ message: { uc_documents: UCFilledDocumentRow[] } }>(ucFormatLibraryAPI.addUcDocument);

    const projectAgency: string = doc.funding_agency_name || '';
    const formats = useMemo(() => {
        const q = search.trim().toLowerCase();
        // The letter to the CA is prepared on its own card, after the Dean's approval
        const rows = (data?.message?.data ?? []).filter((f) => f.document_type !== CA_REQUEST_DOCUMENT_TYPE).filter((f) => !q || [f.title, f.agency, f.scheme, f.document_type, f.original_file_name]
            .some((v) => (v || '').toLowerCase().includes(q)));
        const recommended = rows.filter((f) => agencyMatches(f.agency, projectAgency));
        const others = rows.filter((f) => !agencyMatches(f.agency, projectAgency));
        return { recommended, others };
    }, [data, search, projectAgency]);

    const pick = (f: UCFormat) => {
        setSelected(f);
        setTitle((t) => t || f.document_type);
    };

    const checkPiFile = async (file: PiFile) => {
        setPiChoice({ file, match: null, checking: true });
        setError('');
        try {
            const res = await findByFile({ file_url: file.url });
            const match = res?.message?.match ?? null;
            setPiChoice({ file, match, checking: false });
            if (match) setTitle((t) => t || match.document_type);
            else setTitle((t) => t || file.label || 'UC');
        } catch (err) {
            setPiChoice({ file, match: null, checking: false });
            setError(parseFrappeError(err));
        }
    };

    // What "Add" will add, from the current tab
    const payload = (() => {
        if ((tab === 'library' || tab === 'upload') && selected) return { uc_format_template: selected.name };
        if (tab === 'pi' && piChoice && !piChoice.checking) {
            return piChoice.match
                ? { uc_format_template: piChoice.match.name }
                : { source: 'PI Upload', file_url: piChoice.file.url };
        }
        return null;
    })();

    const add = async () => {
        if (!payload) return;
        setError('');
        try {
            const res = await addDocument({ docname: doc.name, document_title: title.trim(), ...payload });
            onAdded(res?.message?.uc_documents ?? []);
        } catch (err) {
            setError(parseFrappeError(err));
        }
    };

    const FormatRow = ({ f }: { f: UCFormat }) => (
        <button
            onClick={() => pick(f)}
            className={cn(
                'w-full text-left flex items-start gap-2 px-3 py-2 rounded-lg border text-sm',
                selected?.name === f.name ? 'border-[#D97757] bg-[#D97757]/5' : 'border-transparent hover:bg-zinc-50 dark:hover:bg-zinc-800',
            )}
        >
            <KindIcon kind={f.format_kind} className="mt-0.5" />
            <span className="min-w-0 flex-1">
                <span className="block font-medium text-zinc-900 dark:text-zinc-100">{f.title}</span>
                <span className="block text-xs text-zinc-500">
                    {f.document_type} · {f.agency}{f.scheme ? ` · ${f.scheme}` : ''}{f.payment_mode !== 'Any' ? ` · ${f.payment_mode}` : ''} · v{f.version} · used {f.used_count || 0}×
                </span>
            </span>
            <span className={cn('text-[10px] font-semibold px-2 py-0.5 rounded-full border',
                f.status === 'Ready' ? 'bg-emerald-50 text-emerald-700 border-emerald-200' : 'bg-amber-50 text-amber-700 border-amber-200')}>
                {f.status === 'Ready' ? 'Fills automatically' : 'Needs mapping'}
            </span>
        </button>
    );

    const tabs: { id: Tab; label: string; icon: React.ElementType; hidden?: boolean }[] = [
        { id: 'pi', label: "PI's upload", icon: UserRound, hidden: piFiles.length === 0 },
        { id: 'library', label: 'From library', icon: Library },
        { id: 'upload', label: 'Upload new', icon: Upload },
    ];

    return (
        <Modal title="Choose format" onClose={onClose} wide>
            <div className="flex gap-1 mb-4 border-b border-zinc-200 dark:border-zinc-800">
                {tabs.filter((t) => !t.hidden).map((t) => (
                    <button key={t.id} onClick={() => { setTab(t.id); setError(''); }}
                        className={cn('inline-flex items-center gap-2 px-3 py-2 text-sm font-semibold border-b-2 -mb-px',
                            tab === t.id ? 'border-[#D97757] text-[#D97757]' : 'border-transparent text-zinc-500 hover:text-zinc-800')}>
                        <t.icon className="w-4 h-4" /> {t.label}
                    </button>
                ))}
            </div>

            {tab === 'pi' && (
                <div className="space-y-2">
                    <p className="text-xs text-zinc-500">The format files the PI attached. Each is checked against the library: if the exact file is already there, its library format is used.</p>
                    {piFiles.map((f) => (
                        <div key={f.url} className="flex items-center gap-1">
                            <button onClick={() => checkPiFile(f)}
                                className={cn('flex-1 min-w-0 text-left flex items-center gap-2 px-3 py-2 rounded-lg border text-sm',
                                    piChoice?.file.url === f.url ? 'border-[#D97757] bg-[#D97757]/5' : 'border-zinc-200 dark:border-zinc-800 hover:bg-zinc-50 dark:hover:bg-zinc-800')}>
                                <KindIcon kind={/\.xlsx?$/i.test(fileName(f.url)) ? 'Excel' : /\.pdf$/i.test(fileName(f.url)) ? 'PDF' : 'Word'} />
                                <span className="flex-1 min-w-0 truncate">{fileName(f.url)}</span>
                                <span className="text-xs text-zinc-400">{f.label}</span>
                            </button>
                            <ViewFileButton url={f.url} title={`PI's upload — ${f.label}`} className={iconBtn}>
                                <Eye className="w-4 h-4" />
                            </ViewFileButton>
                        </div>
                    ))}
                    {piChoice && (
                        <div className="mt-3 p-3 rounded-lg bg-zinc-50 dark:bg-zinc-800/50 text-sm">
                            {piChoice.checking ? (
                                <span className="inline-flex items-center gap-2 text-zinc-500"><Loader2 className="w-4 h-4 animate-spin" /> Checking the library…</span>
                            ) : piChoice.match ? (
                                <span className="inline-flex items-start gap-2 text-emerald-700 dark:text-emerald-400">
                                    <CheckCircle2 className="w-4 h-4 mt-0.5" />
                                    <span>This file is in the library as <b>{piChoice.match.name} – {piChoice.match.title}</b> (v{piChoice.match.version}). The library format will be used.</span>
                                </span>
                            ) : (
                                <span className="text-zinc-600 dark:text-zinc-300">
                                    This file is not in the library. It will be used as it is. To reuse it for other UCs, also add it on the <b>Upload new</b> tab.
                                </span>
                            )}
                        </div>
                    )}
                </div>
            )}

            {tab === 'library' && (
                <div>
                    <div className="relative mb-3">
                        <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-zinc-400" />
                        <input className={cn(inputCls, 'pl-9')} placeholder="Search formats…" value={search} onChange={(e) => setSearch(e.target.value)} />
                    </div>
                    <div className="max-h-[45vh] overflow-y-auto space-y-3 pr-1">
                        {formats.recommended.length > 0 && (
                            <div>
                                <p className="text-[10px] font-bold uppercase tracking-wider text-[#D97757] mb-1">For this project&apos;s agency ({projectAgency})</p>
                                {formats.recommended.map((f) => <FormatRow key={f.name} f={f} />)}
                            </div>
                        )}
                        {formats.others.length > 0 && (
                            <div>
                                <p className="text-[10px] font-bold uppercase tracking-wider text-zinc-500 mb-1">{formats.recommended.length ? 'Other agencies' : 'All formats'}</p>
                                {formats.others.map((f) => <FormatRow key={f.name} f={f} />)}
                            </div>
                        )}
                        {!data && <p className="text-sm text-zinc-500 flex items-center gap-2"><Loader2 className="w-4 h-4 animate-spin" /> Loading the library…</p>}
                        {data && formats.recommended.length + formats.others.length === 0 && <p className="text-sm text-zinc-500">No format matches.</p>}
                    </div>
                </div>
            )}

            {tab === 'upload' && (
                <div className="text-sm text-zinc-600 dark:text-zinc-300 space-y-3">
                    <p>Upload the agency&apos;s file. It is added to the format library first (unless the exact file is already there), so the next UC can pick it without uploading again.</p>
                    <button className={primaryBtn} onClick={() => setShowUpload(true)}><Upload className="w-4 h-4" /> Upload a format</button>
                    {selected && (
                        <p className="inline-flex items-center gap-2 text-emerald-700 dark:text-emerald-400">
                            <CheckCircle2 className="w-4 h-4" /> Ready to add: <b>{selected.name} – {selected.title}</b>
                        </p>
                    )}
                </div>
            )}

            <div className="mt-5 pt-4 border-t border-zinc-200 dark:border-zinc-800 grid grid-cols-1 md:grid-cols-[1fr_auto] gap-3 items-end">
                <div>
                    <label className={labelCls}>Document name on this request</label>
                    <input className={inputCls} value={title} onChange={(e) => setTitle(e.target.value)} placeholder="e.g. UC - Recurring, Statement of Expenditure" />
                </div>
                <div className="flex gap-2 justify-end">
                    <button className={ghostBtn} onClick={onClose}>Cancel</button>
                    <button className={primaryBtn} onClick={add}
                        disabled={adding || !title.trim() || !payload}>
                        {adding ? <Loader2 className="w-4 h-4 animate-spin" /> : <Plus className="w-4 h-4" />} Add document
                    </button>
                </div>
            </div>
            {error && <p className="text-xs text-red-600 mt-2">{error}</p>}

            {showUpload && (
                <UploadFormatsModal
                    single
                    agencies={Array.from(new Set((data?.message?.data ?? []).map((f) => f.agency))).sort()}
                    defaultAgency={(data?.message?.data ?? []).find((f) => agencyMatches(f.agency, projectAgency))?.agency || ''}
                    onClose={() => setShowUpload(false)}
                    onDone={(added) => {
                        if (added[0]) { pick(added[0]); }
                        setShowUpload(false);
                    }}
                />
            )}
        </Modal>
    );
};

const SourceLabel = ({ row }: { row: UCFilledDocumentRow }) => (
    <span className="text-xs text-zinc-500">
        {row.source === 'Library' ? `Library format ${row.uc_format_template} (v${row.format_version})` : row.source === 'PI Upload' ? "PI's upload (not in library)" : 'Uploaded by Staff'}
    </span>
);

/**
 * The format documents (UC, Statement of Expenditure, …) R&D Staff chooses for a UC
 * Request. Filling them comes in M2; this card chooses and lists them.
 */
export const UCDocumentsCard = ({ doc, requestDoc, deptName, editable, badge, onChanged }: {
    doc: UCRequestDocLike;
    /** The whole UC Request (project, sanction, period) — what Prepare UC fills from. */
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    requestDoc: Record<string, any> & { name: string };
    deptName?: string;
    editable: boolean;
    badge: string;
    onChanged: () => void;
}) => {
    const [rows, setRows] = useState<UCFilledDocumentRow[] | null>(null);
    const [choosing, setChoosing] = useState(false);
    const [preparing, setPreparing] = useState<UCFilledDocumentRow | null>(null);
    const [error, setError] = useState('');
    const { call: removeDocument, loading: removing } = useFrappePostCall<{ message: { uc_documents: UCFilledDocumentRow[] } }>(ucFormatLibraryAPI.removeUcDocument);

    const list: UCFilledDocumentRow[] = (rows ?? doc.uc_documents ?? []).filter((r) => r.purpose !== 'CA Request');
    if (!editable && list.length === 0) return null;

    const remove = async (row: UCFilledDocumentRow) => {
        if (!window.confirm(`Remove "${row.document_title}" from this request?`)) return;
        setError('');
        try {
            const res = await removeDocument({ docname: doc.name, row_name: row.name });
            setRows(res?.message?.uc_documents ?? []);
            onChanged();
        } catch (err) {
            setError(parseFrappeError(err));
        }
    };

    return (
        <GroupCard icon={FileStack} label="Documents to Fill" badge={badge}>
            {list.length === 0 ? (
                <p className="text-sm text-zinc-500">
                    No documents chosen yet. Add each format this UC needs, for example the UC and the Statement of Expenditure,
                    from the PI&apos;s upload, the format library, or a new upload.
                </p>
            ) : (
                <ul className="divide-y divide-zinc-100 dark:divide-zinc-800 -my-2">
                    {list.map((row) => (
                        <li key={row.name} className="flex items-center gap-3 py-2.5">
                            <KindIcon kind={row.format_kind || 'Word'} />
                            <div className="min-w-0 flex-1">
                                <p className="text-sm font-medium text-zinc-900 dark:text-zinc-100">{row.document_title}</p>
                                <SourceLabel row={row} />
                                {(() => {
                                    const copies = parseJson<VerifiedCopy[]>(row.verified_copies, []);
                                    const last = copies[copies.length - 1];
                                    return last ? (
                                        <span className="block text-[11px] text-zinc-400">
                                            Copy {last.copy} · verified by {last.by} on {new Date(last.on).toLocaleString('en-IN')}
                                            {row.fill_status !== 'Verified' && ' · being corrected'}
                                        </span>
                                    ) : null;
                                })()}
                            </div>
                            <span className={cn('text-[10px] font-semibold px-2 py-0.5 rounded-full border whitespace-nowrap',
                                row.fill_status === 'Verified' ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                                    : row.fill_status === 'In progress' ? 'bg-blue-50 text-blue-700 border-blue-200'
                                        : 'bg-zinc-100 text-zinc-500 border-zinc-200')}>
                                {row.fill_status}
                            </span>
                            {(row.format_kind === 'Word' || row.format_kind === 'Excel') && (
                                <button onClick={() => setPreparing(row)}
                                    className={cn('inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-xs font-semibold',
                                        editable ? 'bg-[#D97757] text-white hover:bg-[#c66a4e]' : 'border border-zinc-200 text-zinc-700 hover:border-[#D97757]')}>
                                    {editable ? <><PenLine className="w-3.5 h-3.5" /> Prepare</> : <><Eye className="w-3.5 h-3.5" /> View</>}
                                </button>
                            )}
                            {row.filled_pdf && (
                                <ViewFileButton url={row.filled_pdf} title={`${row.document_title} (filled PDF — print and sign this)`}
                                    className="inline-flex items-center gap-1 px-2 py-1 rounded-md text-xs font-semibold border border-emerald-300 text-emerald-700 hover:bg-emerald-50">
                                    <Eye className="w-3.5 h-3.5" /> PDF
                                </ViewFileButton>
                            )}
                            {row.filled_file && (
                                <ViewFileButton url={row.filled_file} title={`${row.document_title} (filled agency file)`}
                                    className="inline-flex items-center gap-1 px-2 py-1 rounded-md text-xs font-semibold border border-zinc-200 text-zinc-700 hover:border-[#D97757]">
                                    <Eye className="w-3.5 h-3.5" /> .docx
                                </ViewFileButton>
                            )}
                            {row.source_file && (
                                <ViewFileButton url={row.source_file} title={`${row.document_title} (blank format)`} className={iconBtn}>
                                    <FileSearch className="w-4 h-4" />
                                </ViewFileButton>
                            )}
                            {editable && (
                                <button className={cn(iconBtn, 'hover:text-red-600 hover:bg-red-50')} onClick={() => remove(row)} disabled={removing} title="Remove from this request">
                                    <Trash2 className="w-4 h-4" />
                                </button>
                            )}
                        </li>
                    ))}
                </ul>
            )}
            {error && <p className="text-xs text-red-600 mt-3">{error}</p>}
            {editable && list.length > 0 && list.some((r) => r.fill_status !== 'Verified' || !r.filled_pdf) && (
                <p className="mt-3 text-xs text-amber-700 dark:text-amber-400">
                    {requestDoc.uc_type === 'Audited UC'
                        ? 'Optional for an Audited UC, since the CA prepares the UC. Only documents with their PDF created go to the CA.'
                        : 'Forward to PI is available once every document is verified and its files are created.'}
                </p>
            )}
            {editable && (
                <div className="mt-4 flex items-center gap-3">
                    <button className={primaryBtn} onClick={() => setChoosing(true)}><Plus className="w-4 h-4" /> Add document</button>
                    <Link to="/uc-format-library" target="_blank" rel="noreferrer" className="text-xs text-zinc-500 hover:text-[#D97757] inline-flex items-center gap-1">
                        <Library className="w-3.5 h-3.5" /> Open the format library
                    </Link>
                </div>
            )}
            {preparing && (
                <PrepareUCModal
                    doc={requestDoc}
                    deptName={deptName}
                    row={preparing}
                    allRows={list}
                    editable={editable}
                    onClose={() => { setPreparing(null); onChanged(); }}
                    onSaved={(r) => setRows((cur) => (cur ?? list).map((x) => (x.name === r.name ? r : x)))}
                />
            )}
            {choosing && (
                <ChooseFormatModal
                    doc={doc}
                    onClose={() => setChoosing(false)}
                    onAdded={(r) => { setRows(r); setChoosing(false); onChanged(); }}
                />
            )}
        </GroupCard>
    );
};
