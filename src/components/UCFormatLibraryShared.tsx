import React, { useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useFrappePostCall } from 'frappe-react-sdk';
import { FileSpreadsheet, FileText, FileType2, Loader2, Sparkles, Upload, X } from 'lucide-react';
import { fileToBase64, ucFormatLibraryAPI } from '@/services/apiService';
import {
    ACCEPTED_FORMAT_FILES, UC_FORMAT_DOCUMENT_TYPES, UC_FORMAT_PAYMENT_MODES, emptyDetails, fileTitle,
    formatBytes, guessDocumentType, type UCFormat, type UCFormatDetails,
    ghostBtn, iconBtn, primaryBtn,
} from '@/services/ucFormatLibrary';
import { labelCls, inputCls } from '@/components/UCRequestShared';
import { parseFrappeError } from '@/utils/errorUtils';
import { cn } from '@/lib/utils';

/** Pieces shared by the UC Format Library page and the UC Request "Documents to fill" card. */

export const KindIcon = ({ kind, className }: { kind: string; className?: string }) => {
    const Icon = kind === 'Excel' ? FileSpreadsheet : kind === 'PDF' ? FileType2 : FileText;
    const tone = kind === 'Excel' ? 'text-emerald-600' : kind === 'PDF' ? 'text-red-600' : 'text-blue-600';
    return <Icon className={cn('w-4 h-4 shrink-0', tone, className)} />;
};

export const StatusChip = ({ status }: { status: string }) => (
    <span className={cn(
        'px-2 py-0.5 rounded-full text-[10px] font-semibold border whitespace-nowrap',
        status === 'Ready' && 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-900/20 dark:text-emerald-300 dark:border-emerald-800',
        status === 'File only' && 'bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-900/20 dark:text-amber-300 dark:border-amber-800',
        status === 'Retired' && 'bg-zinc-100 text-zinc-500 border-zinc-200 dark:bg-zinc-800 dark:text-zinc-400 dark:border-zinc-700',
    )}>{status}</span>
);

export const Modal = ({ title, onClose, children, wide }: { title: string; onClose: () => void; children: React.ReactNode; wide?: boolean }) =>
    createPortal(
        <div className="fixed inset-0 z-[9999] bg-black/50 flex items-center justify-center p-4" onMouseDown={onClose}>
            <div
                className={cn('bg-white dark:bg-zinc-900 rounded-xl shadow-xl w-full max-h-[90vh] flex flex-col', wide ? 'max-w-4xl' : 'max-w-lg')}
                onMouseDown={(e) => e.stopPropagation()}
            >
                <div className="flex items-center justify-between px-5 py-3 border-b border-zinc-200 dark:border-zinc-800">
                    <h3 className="font-bold text-zinc-900 dark:text-zinc-100">{title}</h3>
                    <button onClick={onClose} className="p-1 rounded hover:bg-zinc-100 dark:hover:bg-zinc-800" aria-label="Close"><X className="w-4 h-4" /></button>
                </div>
                <div className="p-5 overflow-y-auto">{children}</div>
            </div>
        </div>,
        document.body,
    );

/** Title, agency, scheme, type, payment mode, source link and notes of a format. */
export const DetailsFields = ({ value, onChange, agencies, compact }: {
    value: UCFormatDetails;
    onChange: (v: UCFormatDetails) => void;
    agencies: string[];
    compact?: boolean;
}) => {
    const set = (k: keyof UCFormatDetails) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) =>
        onChange({ ...value, [k]: e.target.value });
    return (
        <div className={cn('grid gap-3', compact ? 'grid-cols-1 md:grid-cols-6' : 'grid-cols-1 md:grid-cols-2')}>
            <div className={compact ? 'md:col-span-2' : 'md:col-span-2'}>
                <label className={labelCls}>Title *</label>
                <input className={inputCls} value={value.title} onChange={set('title')} />
            </div>
            <div>
                <label className={labelCls}>Agency *</label>
                <input className={inputCls} value={value.agency} onChange={set('agency')} list="uc-format-agencies" placeholder="e.g. SERB" />
                <datalist id="uc-format-agencies">{agencies.map((a) => <option key={a} value={a} />)}</datalist>
            </div>
            <div>
                <label className={labelCls}>Scheme</label>
                <input className={inputCls} value={value.scheme} onChange={set('scheme')} placeholder="e.g. TARE" />
            </div>
            <div>
                <label className={labelCls}>Document Type</label>
                <select className={inputCls} value={value.document_type} onChange={set('document_type')}>
                    {UC_FORMAT_DOCUMENT_TYPES.map((t) => <option key={t}>{t}</option>)}
                </select>
            </div>
            <div>
                <label className={labelCls}>Payment Mode</label>
                <select className={inputCls} value={value.payment_mode} onChange={set('payment_mode')}>
                    {UC_FORMAT_PAYMENT_MODES.map((t) => <option key={t}>{t}</option>)}
                </select>
            </div>
            {!compact && (
                <>
                    <div className="md:col-span-2">
                        <label className={labelCls}>Source Link</label>
                        <input className={inputCls} value={value.source_link} onChange={set('source_link')} placeholder="Where the agency publishes this form" />
                    </div>
                    <div className="md:col-span-2">
                        <label className={labelCls}>Notes</label>
                        <textarea rows={2} className={cn(inputCls, 'resize-none')} value={value.notes} onChange={set('notes')} />
                    </div>
                </>
            )}
        </div>
    );
};

export type UploadResult = { status: 'success'; format: UCFormat } | { status: 'duplicate'; existing: UCFormat };

interface PendingUpload {
    file: File;
    details: UCFormatDetails;
    state: 'waiting' | 'uploading' | 'added' | 'duplicate' | 'error';
    message?: string;
    /** The library format it became (or already was). */
    format?: UCFormat;
}

/** Upload one or many format files, each with its own details. */
export const UploadFormatsModal = ({ agencies, defaultAgency, onClose, onDone, single, onSetup }: {
    agencies: string[];
    defaultAgency?: string;
    onClose: () => void;
    /** Called once after the uploads with the formats that were added (or already existed). */
    onDone: (formats: UCFormat[]) => void;
    single?: boolean;
    /** Offer "Set up fields" for each uploaded Word format (decide once what fills it). */
    onSetup?: (format: UCFormat) => void;
}) => {
    const [items, setItems] = useState<PendingUpload[]>([]);
    const [busy, setBusy] = useState(false);
    const inputRef = useRef<HTMLInputElement>(null);
    const { call: upload } = useFrappePostCall<{ message: UploadResult }>(ucFormatLibraryAPI.upload);

    const addFiles = (files: FileList | null) => {
        if (!files) return;
        const next = Array.from(files).map((file): PendingUpload => ({
            file,
            details: { ...emptyDetails(fileTitle(file.name), defaultAgency || ''), document_type: guessDocumentType(file.name) },
            state: 'waiting',
        }));
        setItems((cur) => (single ? next.slice(0, 1) : [...cur, ...next]));
        if (inputRef.current) inputRef.current.value = '';
    };

    const patch = (i: number, p: Partial<PendingUpload>) => setItems((cur) => cur.map((it, j) => (j === i ? { ...it, ...p } : it)));
    const pending = items.filter((it) => it.state === 'waiting' || it.state === 'error');
    const invalid = pending.some((it) => !it.details.title.trim() || !it.details.agency.trim());

    const run = async () => {
        setBusy(true);
        const done: UCFormat[] = [];
        for (let i = 0; i < items.length; i++) {
            const it = items[i];
            if (it.state !== 'waiting' && it.state !== 'error') continue;
            patch(i, { state: 'uploading', message: undefined });
            try {
                const { file_name, file_data } = await fileToBase64(it.file);
                const res = (await upload({ file_name, file_data, details: JSON.stringify(it.details) }))?.message;
                if (res?.status === 'duplicate') {
                    patch(i, { state: 'duplicate', format: res.existing, message: `Already in the library as ${res.existing.name} – ${res.existing.title}` });
                    done.push(res.existing);
                } else if (res?.status === 'success') {
                    patch(i, {
                        state: 'added',
                        format: res.format,
                        message: res.format.conversion_note || `Added as ${res.format.name}${res.format.working_file_url ? ' (converted working copy created)' : ''}`,
                    });
                    done.push(res.format);
                }
            } catch (err) {
                patch(i, { state: 'error', message: parseFrappeError(err) });
            }
        }
        setBusy(false);
        if (done.length) onDone(done);
    };

    const allFinished = items.length > 0 && items.every((it) => it.state === 'added' || it.state === 'duplicate');

    return (
        <Modal title={single ? 'Upload a format' : 'Upload formats'} onClose={busy ? () => undefined : onClose} wide>
            <input ref={inputRef} type="file" accept={ACCEPTED_FORMAT_FILES} multiple={!single} className="hidden" onChange={(e) => addFiles(e.target.files)} />
            <div
                className="mb-4 rounded-lg border-2 border-dashed border-zinc-300 dark:border-zinc-700 p-5 text-center text-sm text-zinc-500 cursor-pointer hover:border-[#D97757]"
                onClick={() => !busy && inputRef.current?.click()}
                onDragOver={(e) => e.preventDefault()}
                onDrop={(e) => { e.preventDefault(); if (!busy) addFiles(e.dataTransfer.files); }}
            >
                <Upload className="w-5 h-5 mx-auto mb-1 text-zinc-400" />
                {single ? 'Choose or drop the agency\'s file' : 'Choose or drop one or more files'} — .docx, .doc, .xlsx, .xls or .pdf.
                <div className="text-xs mt-1">Old .doc / .xls files get a converted .docx / .xlsx working copy; the original is kept.</div>
            </div>
            <div className="space-y-3">
                {items.map((it, i) => (
                    <div key={i} className={cn('rounded-lg border p-3', it.state === 'error' ? 'border-red-200 bg-red-50/50 dark:bg-red-900/10' : 'border-zinc-200 dark:border-zinc-800')}>
                        <div className="flex items-center gap-2 mb-2 text-sm">
                            <FileText className="w-4 h-4 text-zinc-400" />
                            <span className="font-medium text-zinc-800 dark:text-zinc-200 truncate">{it.file.name}</span>
                            <span className="text-xs text-zinc-400">{formatBytes(it.file.size)}</span>
                            <span className="ml-auto text-xs">
                                {it.state === 'uploading' && <Loader2 className="w-4 h-4 animate-spin text-[#D97757]" />}
                                {it.state === 'added' && <span className="text-emerald-600 font-semibold">Added</span>}
                                {it.state === 'duplicate' && <span className="text-amber-600 font-semibold">Already in library</span>}
                                {it.state === 'error' && <span className="text-red-600 font-semibold">Failed</span>}
                            </span>
                            {(it.state === 'waiting' || it.state === 'error') && !busy && (
                                <button className={iconBtn} onClick={() => setItems((cur) => cur.filter((_, j) => j !== i))} aria-label="Remove"><X className="w-4 h-4" /></button>
                            )}
                        </div>
                        {it.message && <p className={cn('text-xs mb-2', it.state === 'error' ? 'text-red-600' : 'text-zinc-500')}>{it.message}</p>}
                        {onSetup && it.format && (it.format.format_kind === 'Word' || it.format.format_kind === 'Excel') && (it.format.working_file_url || !/\.(doc|xls)$/i.test(it.format.original_file_name)) && (
                            <button onClick={() => onSetup(it.format!)} className={cn(primaryBtn, 'text-xs py-1.5 mb-1')}>
                                <Sparkles className="w-3.5 h-3.5" /> Set up fields{it.format.status === 'Ready' ? ' (already set up — edit)' : ' — decide what fills each blank'}
                            </button>
                        )}
                        {(it.state === 'waiting' || it.state === 'error') && (
                            <DetailsFields compact agencies={agencies} value={it.details} onChange={(d) => patch(i, { details: d })} />
                        )}
                    </div>
                ))}
            </div>
            <div className="flex justify-end gap-2 mt-5">
                <button className={ghostBtn} onClick={onClose} disabled={busy}>{allFinished ? 'Close' : 'Cancel'}</button>
                {!allFinished && (
                    <button className={primaryBtn} onClick={run} disabled={busy || pending.length === 0 || invalid}>
                        {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <Upload className="w-4 h-4" />}
                        Upload {pending.length > 1 ? `${pending.length} files` : ''}
                    </button>
                )}
            </div>
        </Modal>
    );
};
