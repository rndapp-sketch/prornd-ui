import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { useFrappePostCall } from 'frappe-react-sdk';
import { Download, ExternalLink, Eye, Loader2, PaperclipIcon, X } from 'lucide-react';
import { cn } from '@/lib/utils';
import { getFileUrl } from '@/utils/fileUtils';
import { downloadUrl } from '@/services/ucFormatLibrary';
import { ucFormatLibraryAPI } from '@/services/apiService';
import { useFloatingWindow } from '@/hooks/useFloatingWindow';
import { ResizeEdges } from '@/components/ResizeEdges';
import { readDocx } from '@/utils/docx/docxModel';
import { renderFilledHtml } from '@/utils/docx/docxPdf';
import { parseFrappeError } from '@/utils/errorUtils';

const fileNameOf = (url: string) => {
    try {
        return decodeURIComponent(url.split('?')[0].split('/').pop() || 'File');
    } catch {
        return url.split('/').pop() || 'File';
    }
};
const extOf = (url: string) => (fileNameOf(url).split('.').pop() || '').toLowerCase();

const IMAGE = ['png', 'jpg', 'jpeg', 'gif', 'webp'];
const OFFICE = ['doc', 'docx', 'xls', 'xlsx', 'odt', 'ods', 'rtf'];

const DOCX_STYLE = `body{margin:0;background:#e4e4e7;font-family:"Times New Roman",serif;font-size:13px;line-height:1.4}
.page{max-width:820px;margin:20px auto;background:#fff;padding:48px;box-shadow:0 2px 8px rgba(0,0,0,.15)}
p{margin:0 0 4px;min-height:1em}table{width:100%;border-collapse:collapse;margin:4px 0 8px}
td{border:1px solid #000;padding:3px 5px;vertical-align:top}td p{margin:0}.tb{border-left:2px solid #999;padding-left:6px}`;

type View =
    | { kind: 'loading' }
    | { kind: 'src'; src: string; frame: 'iframe' | 'img' }
    | { kind: 'html'; html: string; note: string }
    | { kind: 'none'; message: string };

/** View a stored file in a modal, without downloading it, with a Download button. */
export const FilePreviewModal = ({ url, title, onClose }: { url: string; title?: string; onClose: () => void }) => {
    const name = fileNameOf(url);
    const ext = extOf(url);
    const [view, setView] = useState<View>({ kind: 'loading' });
    const { call: preview } = useFrappePostCall<{ message: { status: string; pdf?: string; message?: string } }>(ucFormatLibraryAPI.previewFile);

    useEffect(() => {
        let cancelled = false;
        let blobUrl = '';
        (async () => {
            if (ext === 'pdf') { setView({ kind: 'src', src: getFileUrl(url), frame: 'iframe' }); return; }
            if (IMAGE.includes(ext)) { setView({ kind: 'src', src: getFileUrl(url), frame: 'img' }); return; }
            if (!OFFICE.includes(ext)) { setView({ kind: 'none', message: 'This kind of file cannot be shown here.' }); return; }
            let reason = '';
            let storageDown = false;
            try {
                const res = (await preview({ file_url: url }))?.message;
                if (res?.status === 'success' && res.pdf) {
                    const bytes = Uint8Array.from(atob(res.pdf), (c) => c.charCodeAt(0));
                    blobUrl = URL.createObjectURL(new Blob([bytes], { type: 'application/pdf' }));
                    if (!cancelled) setView({ kind: 'src', src: blobUrl, frame: 'iframe' });
                    return;
                }
                reason = res?.message || '';
            } catch (e) {
                reason = parseFrappeError(e);
                // The file store itself is down: reading the file again here would fail too
                storageDown = (e as { httpStatus?: number })?.httpStatus === 503;
            }
            // No LibreOffice on the server: a .docx can still be shown by reading it here
            if (ext === 'docx' && !storageDown) {
                try {
                    const r = await fetch(getFileUrl(url), { credentials: 'include' });
                    if (!r.ok) {
                        const body = await r.json().catch(() => null);
                        throw new Error(body?._server_messages ? parseFrappeError(body) : `HTTP ${r.status}`);
                    }
                    const { model } = await readDocx(await r.arrayBuffer());
                    if (!cancelled) setView({ kind: 'html', html: renderFilledHtml(model, [], {}), note: 'Simplified view — the downloaded file shows the exact layout.' });
                    return;
                } catch (e) {
                    reason = (e as Error).message;
                }
            }
            if (!cancelled) setView({ kind: 'none', message: storageDown ? reason : `This file can't be shown here${reason ? ` (${reason})` : ''}. Download it to open it.` });
        })();
        return () => { cancelled = true; if (blobUrl) URL.revokeObjectURL(blobUrl); };
    }, [url, ext, preview]);

    useEffect(() => {
        const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
        window.addEventListener('keydown', onKey);
        return () => window.removeEventListener('keydown', onKey);
    }, [onClose]);

    // A floating window like View Project: drag by the title bar, resize from the edges,
    // and the page behind stays usable (e.g. the PI's format open beside the form).
    const { rect, moveHandlers, edgeHandlers } = useFloatingWindow({ isOpen: true, maxWidth: 1100, minWidth: 420, minHeight: 320, persistKey: 'file-preview' });
    const download = () => {
        const a = document.createElement('a');
        a.href = downloadUrl(url);
        a.click();
    };
    const barBtn = 'p-1.5 rounded-lg text-zinc-500 hover:text-[#D97757] hover:bg-zinc-100 dark:hover:bg-zinc-800 transition-colors';

    return createPortal(
        <div className="fixed inset-0 z-[9999] pointer-events-none" role="dialog" aria-modal="false">
            <div
                className="pointer-events-auto absolute flex flex-col bg-claude-bg dark:bg-zinc-900 rounded-2xl shadow-2xl overflow-hidden"
                style={{ left: rect.x, top: rect.y, width: rect.w, height: rect.h, border: '2px solid #A1A1AA' }}
            >
                <div
                    {...moveHandlers}
                    className="flex items-center gap-3 px-4 py-2.5 bg-white dark:bg-zinc-900 border-b border-zinc-300 dark:border-zinc-600 shrink-0 cursor-move select-none touch-none"
                >
                    <Eye className="w-4 h-4 text-[#D97757] shrink-0" />
                    <div className="min-w-0 flex-1">
                        <p className="text-sm font-semibold text-zinc-800 dark:text-zinc-100 truncate">{title || name}</p>
                        {title && <p className="text-[11px] text-zinc-500 truncate">{name}</p>}
                    </div>
                    {view.kind === 'src' && view.frame === 'iframe' && (
                        <button onClick={() => window.open(view.src, '_blank', 'noopener')} title="Open in a new tab" className={barBtn}>
                            <ExternalLink className="w-4 h-4" />
                        </button>
                    )}
                    <button onClick={download} className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-[#D97757] text-white hover:bg-[#c66a4e]">
                        <Download className="w-3.5 h-3.5" /> Download
                    </button>
                    <button onClick={onClose} className={barBtn} aria-label="Close file viewer"><X className="w-5 h-5" /></button>
                </div>
                <div className="flex-1 min-h-0 bg-zinc-300 dark:bg-zinc-950 relative">
                    {view.kind === 'loading' && (
                        <p className="absolute inset-0 flex items-center justify-center gap-2 text-sm text-zinc-700"><Loader2 className="w-4 h-4 animate-spin" /> Opening {name}…</p>
                    )}
                    {view.kind === 'src' && view.frame === 'iframe' && <iframe src={view.src} title={name} className="w-full h-full border-0 bg-white" />}
                    {view.kind === 'src' && view.frame === 'img' && (
                        <div className="w-full h-full overflow-auto flex items-start justify-center p-4"><img src={view.src} alt={name} className="max-w-full shadow-lg bg-white" /></div>
                    )}
                    {view.kind === 'html' && (
                        <div className="w-full h-full flex flex-col">
                            <p className="px-4 py-1.5 text-xs bg-amber-50 text-amber-800 border-b border-amber-200 shrink-0">{view.note}</p>
                            <iframe title={name} className="flex-1 w-full border-0" sandbox=""
                                srcDoc={`<!doctype html><html><head><meta charset="utf-8"><style>${DOCX_STYLE}</style></head><body><div class="page">${view.html}</div></body></html>`} />
                        </div>
                    )}
                    {view.kind === 'none' && (
                        <div className="max-w-md mx-auto mt-12 p-6 rounded-xl bg-white dark:bg-zinc-900 text-sm text-zinc-700 dark:text-zinc-300 text-center">
                            <p className="mb-4">{view.message}</p>
                            <button onClick={download} className="inline-flex items-center gap-2 px-4 py-2 rounded-lg font-semibold bg-[#D97757] text-white"><Download className="w-4 h-4" /> Download</button>
                        </div>
                    )}
                </div>
                <ResizeEdges edgeHandlers={edgeHandlers} />
            </div>
        </div>,
        document.body,
    );
};

/** A stored file: click to view it in a modal; the icon beside it downloads it. */
export const FileViewLink = ({ url, title, className, compact }: { url: string; title?: string; className?: string; compact?: boolean }) => {
    const [open, setOpen] = useState(false);
    return (
        <span className={cn('inline-flex items-center gap-1 max-w-full', className)}>
            <button
                type="button"
                onClick={() => setOpen(true)}
                title="View without downloading"
                className={cn(
                    'inline-flex items-center gap-2 border border-zinc-200 dark:border-zinc-700 hover:bg-zinc-50 dark:hover:bg-zinc-800 text-zinc-700 dark:text-zinc-300 rounded-md font-medium min-w-0 max-w-full',
                    compact ? 'px-2 py-1 text-xs' : 'px-3 py-1.5 text-sm',
                )}
            >
                <PaperclipIcon className="w-3.5 h-3.5 shrink-0" />
                <span className="truncate">{fileNameOf(url)}</span>
                <Eye className="w-3.5 h-3.5 shrink-0 text-[#D97757]" />
            </button>
            <a href={downloadUrl(url)} title="Download" className="p-1.5 rounded-md text-zinc-500 hover:text-[#D97757] hover:bg-[#D97757]/10 shrink-0">
                <Download className="w-4 h-4" />
            </a>
            {open && <FilePreviewModal url={url} title={title} onClose={() => setOpen(false)} />}
        </span>
    );
};

/** Any button-like content that opens a stored file in the viewer. */
export const ViewFileButton = ({ url, title, className, children }: { url: string; title?: string; className?: string; children: React.ReactNode }) => {
    const [open, setOpen] = useState(false);
    return (
        <>
            <button type="button" onClick={() => setOpen(true)} className={className} title={title ? `View: ${title}` : 'View without downloading'}>{children}</button>
            {open && <FilePreviewModal url={url} title={title} onClose={() => setOpen(false)} />}
        </>
    );
};
