import React, { useMemo, useState } from 'react';
import { useFrappeGetCall, useFrappePostCall } from 'frappe-react-sdk';
import {
    Archive, ArchiveRestore, Download, Eye, FileText, Sparkles, History, Library, Loader2, Pencil, Plus, RefreshCw, Search, Trash2,
} from 'lucide-react';
import { PageHeader } from '@/components/common/PageHeader';
import { ViewFileButton } from '@/components/FilePreviewModal';
import { PrepareUCModal } from '@/components/ucPrepare/PrepareUCModal';
import { ErrorModal } from '@/components/ErrorModal';
import { fileToBase64, ucFormatLibraryAPI } from '@/services/apiService';
import {
    ACCEPTED_FORMAT_FILES, detailsOf, downloadUrl, formatBytes, ghostBtn, iconBtn, primaryBtn, type UCFormat,
} from '@/services/ucFormatLibrary';
import {
    DetailsFields, KindIcon, Modal, StatusChip, UploadFormatsModal, type UploadResult,
} from '@/components/UCFormatLibraryShared';
import { inputCls } from '@/components/UCRequestShared';
import { parseFrappeError } from '@/utils/errorUtils';
import { cn } from '@/lib/utils';

const EditDetailsModal = ({ format, agencies, onClose, onSaved }: {
    format: UCFormat; agencies: string[]; onClose: () => void; onSaved: () => void;
}) => {
    const [value, setValue] = useState(detailsOf(format));
    const [error, setError] = useState('');
    const { call, loading } = useFrappePostCall(ucFormatLibraryAPI.updateDetails);
    const save = async () => {
        try {
            await call({ name: format.name, details: JSON.stringify(value) });
            onSaved();
        } catch (err) {
            setError(parseFrappeError(err));
        }
    };
    return (
        <Modal title={`Edit ${format.name}`} onClose={onClose}>
            <p className="text-xs text-zinc-500 mb-3">Renaming changes only these details. The stored file and every UC that used it stay as they are.</p>
            <DetailsFields agencies={agencies} value={value} onChange={setValue} />
            {error && <p className="text-xs text-red-600 mt-3">{error}</p>}
            <div className="flex justify-end gap-2 mt-5">
                <button className={ghostBtn} onClick={onClose}>Cancel</button>
                <button className={primaryBtn} onClick={save} disabled={loading || !value.title.trim() || !value.agency.trim()}>
                    {loading && <Loader2 className="w-4 h-4 animate-spin" />} Save
                </button>
            </div>
        </Modal>
    );
};

const ReplaceFileModal = ({ format, onClose, onDone }: { format: UCFormat; onClose: () => void; onDone: () => void }) => {
    const [file, setFile] = useState<File | null>(null);
    const [message, setMessage] = useState<{ tone: 'error' | 'info'; text: string } | null>(null);
    const { call, loading } = useFrappePostCall<{ message: UploadResult }>(ucFormatLibraryAPI.replaceFile);
    const run = async () => {
        if (!file) return;
        try {
            const { file_name, file_data } = await fileToBase64(file);
            const res = (await call({ name: format.name, file_name, file_data }))?.message;
            if (res?.status === 'duplicate') {
                setMessage({ tone: 'error', text: `This exact file is already in the library as ${res.existing.name} – ${res.existing.title}.` });
            } else {
                onDone();
            }
        } catch (err) {
            setMessage({ tone: 'error', text: parseFrappeError(err) });
        }
    };
    return (
        <Modal title={`Replace file — ${format.title}`} onClose={onClose}>
            <p className="text-xs text-zinc-500 mb-3">
                For a newer version of the agency&apos;s form. It is saved as version {format.version + 1} with the same details,
                and version {format.version} is retired. UCs already made from version {format.version} keep it.
            </p>
            <input type="file" accept={ACCEPTED_FORMAT_FILES} onChange={(e) => setFile(e.target.files?.[0] || null)} className="text-sm" />
            {message && <p className={cn('text-xs mt-3', message.tone === 'error' ? 'text-red-600' : 'text-zinc-500')}>{message.text}</p>}
            <div className="flex justify-end gap-2 mt-5">
                <button className={ghostBtn} onClick={onClose}>Cancel</button>
                <button className={primaryBtn} onClick={run} disabled={loading || !file}>
                    {loading && <Loader2 className="w-4 h-4 animate-spin" />} Replace
                </button>
            </div>
        </Modal>
    );
};

const UCFormatLibrary: React.FC = () => {
    const [search, setSearch] = useState('');
    const [showRetired, setShowRetired] = useState(false);
    const [kind, setKind] = useState('');
    const [modal, setModal] = useState<{ type: 'upload' } | { type: 'edit' | 'replace'; format: UCFormat } | { type: 'setup'; format: UCFormat; layout: string | null } | null>(null);
    const [busyName, setBusyName] = useState('');
    const [errorModal, setErrorModal] = useState({ open: false, title: '', message: '' });

    const { data, isLoading, mutate } = useFrappeGetCall<{ message: { data: UCFormat[]; prefix: string } }>(
        ucFormatLibraryAPI.list, { include_retired: 1 },
    );
    const { call: setStatus } = useFrappePostCall(ucFormatLibraryAPI.setStatus);
    const { call: getLayout } = useFrappePostCall<{ message: { format: { field_mapping: string | null } } }>(ucFormatLibraryAPI.getFormatLayout);

    /** Decide once what fills each blank of a Word format; every UC that picks it then fills automatically. */
    const openSetup = async (f: UCFormat) => {
        try {
            const res = await getLayout({ name: f.name });
            setModal({ type: 'setup', format: f, layout: res?.message?.format?.field_mapping ?? null });
        } catch (err) {
            setErrorModal({ open: true, title: 'Could not open the format', message: parseFrappeError(err) });
        }
    };
    // Word and Excel formats; an old .doc / .xls needs its converted working copy
    const canSetUp = (f: UCFormat) => (f.format_kind === 'Word' || f.format_kind === 'Excel') && f.status !== 'Retired' && (!!f.working_file_url || !/\.(doc|xls)$/i.test(f.original_file_name));
    const { call: removeFormat } = useFrappePostCall(ucFormatLibraryAPI.remove);

    const all = useMemo(() => data?.message?.data ?? [], [data]);
    const agencies = useMemo(() => Array.from(new Set(all.map((f) => f.agency))).sort(), [all]);

    const groups = useMemo(() => {
        const q = search.trim().toLowerCase();
        const rows = all.filter((f) =>
            (showRetired || f.status !== 'Retired')
            && (!kind || f.format_kind === kind)
            && (!q || [f.title, f.agency, f.scheme, f.document_type, f.original_file_name, f.name]
                .some((v) => (v || '').toLowerCase().includes(q))));
        const byAgency = new Map<string, UCFormat[]>();
        rows.forEach((f) => byAgency.set(f.agency, [...(byAgency.get(f.agency) || []), f]));
        return Array.from(byAgency.entries()).sort(([a], [b]) => a.localeCompare(b));
    }, [all, search, showRetired, kind]);

    const counts = useMemo(() => ({
        active: all.filter((f) => f.status !== 'Retired').length,
        ready: all.filter((f) => f.status === 'Ready').length,
        retired: all.filter((f) => f.status === 'Retired').length,
    }), [all]);

    const act = async (f: UCFormat, action: 'retire' | 'restore' | 'delete') => {
        const question = {
            retire: `Retire "${f.title}"? It will no longer be offered when choosing a format. UCs that used it keep it.`,
            restore: `Restore "${f.title}"?`,
            delete: `Delete "${f.title}" and its file permanently? This cannot be undone.`,
        }[action];
        if (!window.confirm(question)) return;
        setBusyName(f.name);
        try {
            if (action === 'delete') await removeFormat({ name: f.name });
            else await setStatus({ name: f.name, status: action === 'retire' ? 'Retired' : 'Active' });
            await mutate();
        } catch (err) {
            setErrorModal({ open: true, title: 'Action failed', message: parseFrappeError(err) });
        } finally {
            setBusyName('');
        }
    };

    return (
        <div className="bg-claude-bg dark:bg-zinc-900 min-h-screen">
            <PageHeader title="UC Format Library" />
            <div className="p-4 md:p-6 space-y-4">
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    {[
                        { label: 'Formats in use', value: counts.active, tone: 'text-[#D97757] bg-[#D97757]/10' },
                        { label: 'Ready to auto-fill', value: counts.ready, tone: 'text-emerald-600 bg-emerald-50 dark:bg-emerald-900/20' },
                        { label: 'Retired', value: counts.retired, tone: 'text-zinc-500 bg-zinc-100 dark:bg-zinc-800' },
                    ].map((c) => (
                        <div key={c.label} className="flex items-center gap-3 bg-white dark:bg-zinc-900 rounded-xl border border-zinc-200 dark:border-zinc-800 px-4 py-3">
                            <span className={cn('flex h-9 w-9 items-center justify-center rounded-lg', c.tone)}><Library className="w-4 h-4" /></span>
                            <div>
                                <p className="text-[10px] font-bold uppercase tracking-wider text-zinc-500">{c.label}</p>
                                <p className="text-lg font-extrabold text-zinc-900 dark:text-zinc-100">{c.value}</p>
                            </div>
                        </div>
                    ))}
                </div>

                <div className="flex flex-wrap items-center gap-3 bg-white dark:bg-zinc-900 rounded-xl border border-zinc-200 dark:border-zinc-800 px-4 py-3">
                    <div className="relative">
                        <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-zinc-400" />
                        <input
                            className={cn(inputCls, 'pl-9 w-64')}
                            placeholder="Search title, agency, scheme, file…"
                            value={search}
                            onChange={(e) => setSearch(e.target.value)}
                        />
                    </div>
                    <select className={cn(inputCls, 'w-auto')} value={kind} onChange={(e) => setKind(e.target.value)}>
                        <option value="">Word, Excel and PDF</option>
                        <option>Word</option><option>Excel</option><option>PDF</option>
                    </select>
                    <label className="flex items-center gap-2 text-sm text-zinc-600 dark:text-zinc-400">
                        <input type="checkbox" checked={showRetired} onChange={(e) => setShowRetired(e.target.checked)} /> Show retired
                    </label>
                    <div className="ml-auto flex gap-2">
                        <button className={ghostBtn} onClick={() => mutate()} title="Reload"><RefreshCw className={cn('w-4 h-4', isLoading && 'animate-spin')} /></button>
                        <button className={primaryBtn} onClick={() => setModal({ type: 'upload' })}><Plus className="w-4 h-4" /> Upload formats</button>
                    </div>
                </div>
                {data?.message?.prefix && (
                    <p className="text-xs text-zinc-500 px-1">Stored in MinIO under <code>{data.message.prefix}</code>. Renaming a format never moves its file.</p>
                )}

                {isLoading ? (
                    <div className="flex items-center justify-center gap-2 py-16 text-sm text-zinc-500"><Loader2 className="w-4 h-4 animate-spin" /> Loading formats…</div>
                ) : groups.length === 0 ? (
                    <div className="py-16 text-center text-sm text-zinc-500 bg-white dark:bg-zinc-900 rounded-xl border border-zinc-200 dark:border-zinc-800">
                        {all.length ? 'No format matches.' : 'The library is empty. Upload the agencies\' formats to start.'}
                    </div>
                ) : groups.map(([agency, rows]) => (
                    <div key={agency} className="bg-white dark:bg-zinc-900 rounded-xl border border-zinc-200 dark:border-zinc-800 overflow-hidden">
                        <div className="px-4 py-2.5 border-b border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-800/50 flex items-center gap-2">
                            <h3 className="text-sm font-bold text-zinc-800 dark:text-zinc-200">{agency}</h3>
                            <span className="text-xs text-zinc-500">{rows.length} format{rows.length === 1 ? '' : 's'}</span>
                        </div>
                        <div className="overflow-x-auto">
                            <table className="w-full text-sm">
                                <thead>
                                    <tr className="text-left text-[10px] uppercase tracking-wider text-zinc-500">
                                        <th className="px-4 py-2 font-bold">Format</th>
                                        <th className="px-3 py-2 font-bold">Type</th>
                                        <th className="px-3 py-2 font-bold">Status</th>
                                        <th className="px-3 py-2 font-bold">Version</th>
                                        <th className="px-3 py-2 font-bold">Used</th>
                                        <th className="px-4 py-2 font-bold text-right">Actions</th>
                                    </tr>
                                </thead>
                                <tbody className="divide-y divide-zinc-100 dark:divide-zinc-800">
                                    {rows.map((f) => (
                                        <tr key={f.name} className={cn('hover:bg-zinc-50 dark:hover:bg-zinc-800/40', f.status === 'Retired' && 'opacity-60')}>
                                            <td className="px-4 py-2.5">
                                                <div className="flex items-start gap-2">
                                                    <KindIcon kind={f.format_kind} className="mt-0.5" />
                                                    <div className="min-w-0">
                                                        <p className="font-medium text-zinc-900 dark:text-zinc-100">{f.title}</p>
                                                        <p className="text-xs text-zinc-500 truncate max-w-[440px]">
                                                            {f.name} · {f.original_file_name} · {formatBytes(f.file_size)}
                                                            {f.scheme && <> · {f.scheme}</>}
                                                            {f.payment_mode !== 'Any' && <> · {f.payment_mode}</>}
                                                        </p>
                                                        {f.conversion_note && <p className="text-xs text-red-600 mt-0.5">{f.conversion_note}</p>}
                                                        {f.superseded_by && <p className="text-xs text-zinc-500 mt-0.5">Replaced by {f.superseded_by}</p>}
                                                    </div>
                                                </div>
                                            </td>
                                            <td className="px-3 py-2.5 text-xs text-zinc-600 dark:text-zinc-400 whitespace-nowrap">{f.document_type}</td>
                                            <td className="px-3 py-2.5"><StatusChip status={f.status} /></td>
                                            <td className="px-3 py-2.5 text-xs text-zinc-600 dark:text-zinc-400 whitespace-nowrap">
                                                v{f.version}{f.previous_version && <span className="text-zinc-400"> (after {f.previous_version})</span>}
                                            </td>
                                            <td className="px-3 py-2.5 text-xs text-zinc-600 dark:text-zinc-400 whitespace-nowrap">
                                                {f.used_count || 0}×{f.last_used_on && <span className="text-zinc-400"> · {new Date(f.last_used_on).toLocaleDateString('en-IN')}</span>}
                                            </td>
                                            <td className="px-4 py-2.5">
                                                <div className="flex justify-end gap-0.5">
                                                    <ViewFileButton url={f.file_url} title={f.title} className={iconBtn}><Eye className="w-4 h-4" /></ViewFileButton>
                                                    <a className={iconBtn} href={downloadUrl(f.file_url)} title="Download the agency's file"><Download className="w-4 h-4" /></a>
                                                    {f.working_file_url && (
                                                        <a className={iconBtn} href={downloadUrl(f.working_file_url)} title="Download the converted working copy"><FileText className="w-4 h-4" /></a>
                                                    )}
                                                    {canSetUp(f) && (
                                                        <button className={cn(iconBtn, f.status !== 'Ready' && 'text-[#D97757]')} onClick={() => openSetup(f)}
                                                            title={f.status === 'Ready' ? 'Edit the fields (what fills each blank)' : 'Set up fields — decide once what fills each blank'}>
                                                            <Sparkles className="w-4 h-4" />
                                                        </button>
                                                    )}
                                                    <button className={iconBtn} onClick={() => setModal({ type: 'edit', format: f })} title="Rename / edit details"><Pencil className="w-4 h-4" /></button>
                                                    <button className={iconBtn} disabled={!!f.superseded_by} onClick={() => setModal({ type: 'replace', format: f })} title="Replace with a newer version"><History className="w-4 h-4" /></button>
                                                    {f.status === 'Retired' ? (
                                                        <button className={iconBtn} disabled={!!f.superseded_by || busyName === f.name} onClick={() => act(f, 'restore')} title="Restore"><ArchiveRestore className="w-4 h-4" /></button>
                                                    ) : (
                                                        <button className={iconBtn} disabled={busyName === f.name} onClick={() => act(f, 'retire')} title="Retire"><Archive className="w-4 h-4" /></button>
                                                    )}
                                                    <button className={cn(iconBtn, 'hover:text-red-600 hover:bg-red-50')} disabled={(f.used_count || 0) > 0 || busyName === f.name} onClick={() => act(f, 'delete')}
                                                        title={(f.used_count || 0) > 0 ? 'Used by a UC Request — retire it instead' : 'Delete'}>
                                                        <Trash2 className="w-4 h-4" />
                                                    </button>
                                                </div>
                                            </td>
                                        </tr>
                                    ))}
                                </tbody>
                            </table>
                        </div>
                    </div>
                ))}
            </div>

            {modal?.type === 'upload' && (
                <UploadFormatsModal agencies={agencies} onClose={() => setModal(null)} onDone={() => mutate()} onSetup={(f) => openSetup(f)} />
            )}
            {modal?.type === 'setup' && (
                <PrepareUCModal
                    template={{ name: modal.format.name, title: modal.format.title, version: modal.format.version }}
                    doc={{ name: '' }}
                    row={{
                        name: 'template', document_title: modal.format.title, source: 'Library',
                        uc_format_template: modal.format.name, format_version: modal.format.version, format_kind: modal.format.format_kind,
                        source_file: modal.format.working_file_url || modal.format.file_url, fill_status: 'Not started',
                        field_mapping: modal.layout,
                    }}
                    allRows={[]}
                    editable
                    onClose={() => { setModal(null); mutate(); }}
                    onSaved={() => undefined}
                    onLayoutSaved={() => mutate()}
                />
            )}
            {modal?.type === 'edit' && (
                <EditDetailsModal format={modal.format} agencies={agencies} onClose={() => setModal(null)} onSaved={() => { setModal(null); mutate(); }} />
            )}
            {modal?.type === 'replace' && (
                <ReplaceFileModal format={modal.format} onClose={() => setModal(null)} onDone={() => { setModal(null); mutate(); }} />
            )}
            <ErrorModal open={errorModal.open} title={errorModal.title} message={errorModal.message} onClose={() => setErrorModal((e) => ({ ...e, open: false }))} />
        </div>
    );
};

export default UCFormatLibrary;
