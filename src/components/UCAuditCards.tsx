import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { useFrappeGetCall, useFrappePostCall } from 'frappe-react-sdk';
import { CheckCircle2, Clock, Files, History, Library, Loader2, MailPlus, PenLine, Save, Stamp, Trash2, UploadIcon } from 'lucide-react';
import { GroupCard, inputCls, labelCls } from '@/components/UCRequestShared';
import { FileViewLink } from '@/components/FilePreviewModal';
import { PrepareUCModal } from '@/components/ucPrepare/PrepareUCModal';
import { DateInputDMY } from '@/components/ui/date-input-dmy';
import { fileToBase64, ucFormatLibraryAPI, ucRequestAPI } from '@/services/apiService';
import { CA_REQUEST_DOCUMENT_TYPE, ghostBtn, primaryBtn, type UCFilledDocumentRow, type UCFormat } from '@/services/ucFormatLibrary';
import {
    AUDITED_UC, CA_CHECK, CA_OUT, CA_PI_CHECK, CA_SIGN, DEAN_APPROVAL, DEAN_FINAL, HOS_FINAL, REGISTRAR_OUT, daysSince, fmtDay, todayIso, type CaRound,
} from '@/utils/auditedUc';
import { parseFrappeError } from '@/utils/errorUtils';
import { cn } from '@/lib/utils';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type UCDoc = Record<string, any> & { name: string };

const Note = ({ children }: { children: React.ReactNode }) => (
    <div className="mb-4 p-3 rounded-lg border border-amber-200 bg-amber-50 dark:bg-amber-900/20 dark:border-amber-800 text-xs text-amber-800 dark:text-amber-300">
        {children}
    </div>
);

/** The request's letter to the CA, prepared from the format library. */
const letterRow = (doc: UCDoc): UCFilledDocumentRow | undefined =>
    ((doc.uc_documents || []) as UCFilledDocumentRow[]).find((r) => r.purpose === 'CA Request');

/** The letter's PDF: prepared from the library, else the one Staff uploaded. */
const caLetterUrl = (doc: UCDoc): string | null => {
    const row = letterRow(doc);
    return (row ? (row.fill_status === 'Verified' ? row.filled_pdf : null) : doc.ca_request_letter) || null;
};

/**
 * Staff, after the Dean's approval: the CA's name and address, the letter's references,
 * the letter itself, and the packet (letter, approved form, documents) to print.
 */
export const CaRequestCard = ({ doc, deptName, badge, editable, onChanged, onPrintPacket }: {
    doc: UCDoc;
    deptName?: string;
    badge: string;
    editable: boolean;
    onChanged: () => void;
    onPrintPacket: () => void;
}) => {
    // The project number is filled in; Staff types the rest. Once saved, what Staff left empty stays empty.
    const fresh = !doc.ca_address;
    const initial = {
        ca_address: doc.ca_address || '',
        ca_ref_no: doc.ca_ref_no || (fresh && doc.project_no ? `R&D/07/${doc.project_no}` : ''),
        ca_ref_date: (doc.ca_ref_date || (fresh ? todayIso() : '')).slice(0, 10),
        ca_references: doc.ca_references || (fresh && doc.project_no) || '',
    };
    const [form, setForm] = useState(initial);
    const [saved, setSaved] = useState(!!doc.ca_address);
    const [busy, setBusy] = useState<'' | 'save' | 'letter'>('');
    const [error, setError] = useState('');
    const [format, setFormat] = useState('');
    const [preparing, setPreparing] = useState<UCFilledDocumentRow | null>(null);

    const { data: addresses } = useFrappeGetCall<{ message: string[] }>(ucRequestAPI.getCaAddresses, {}, editable ? undefined : null);
    const { data: library } = useFrappeGetCall<{ message: { data: UCFormat[] } }>(ucFormatLibraryAPI.list, { include_retired: 0 }, editable ? undefined : null);
    const { call: saveRequest } = useFrappePostCall(ucRequestAPI.saveCaRequest);
    const { call: addDocument } = useFrappePostCall<{ message: { uc_documents: UCFilledDocumentRow[] } }>(ucFormatLibraryAPI.addUcDocument);
    const { call: removeDocument } = useFrappePostCall(ucFormatLibraryAPI.removeUcDocument);

    const row = letterRow(doc);
    const letter = caLetterUrl(doc);
    const formats = (library?.message?.data ?? []).filter((f) => f.document_type === CA_REQUEST_DOCUMENT_TYPE);
    const chosen = format || formats[0]?.name || '';

    const set = (k: keyof typeof form, v: string) => { setForm((f) => ({ ...f, [k]: v })); setSaved(false); };

    const run = async (kind: 'save' | 'letter', work: () => Promise<unknown>) => {
        setBusy(kind);
        setError('');
        try {
            await work();
            return true;
        } catch (e) {
            setError(parseFrappeError(e));
            return false;
        } finally {
            setBusy('');
        }
    };

    const save = () => run('save', async () => {
        await saveRequest({ docname: doc.name, data: JSON.stringify(form) });
        setSaved(true);
        onChanged();
    });

    const prepare = () => run('letter', async () => {
        if (row) { setPreparing(row); return; }
        const res = await addDocument({ docname: doc.name, document_title: 'Letter to the CA', uc_format_template: chosen });
        setPreparing((res?.message?.uc_documents ?? []).find((r) => r.purpose === 'CA Request') ?? null);
    });

    const upload = (file?: File) => file && run('letter', async () => {
        await saveRequest({ docname: doc.name, data: JSON.stringify({ ...form, letter: await fileToBase64(file) }) });
        onChanged();
    });

    const remove = () => window.confirm('Remove this letter?') && run('letter', async () => {
        if (row) await removeDocument({ docname: doc.name, row_name: row.name });
        else await saveRequest({ docname: doc.name, data: JSON.stringify({ remove_letter: 1 }) });
        onChanged();
    });

    if (!editable) {
        return (
            <GroupCard icon={MailPlus} label="Request to CA" badge={badge}>
                {doc.ca_address ? (
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-sm text-zinc-900 dark:text-zinc-100">
                        <div><p className={labelCls}>CA</p><p className="whitespace-pre-line">{doc.ca_address}</p></div>
                        <div className="space-y-3">
                            <div><p className={labelCls}>Letter</p><p>{doc.ca_ref_no || '—'} · {fmtDay(doc.ca_ref_date)}</p></div>
                            {letter && <FileViewLink url={letter} title="Letter to the CA" />}
                        </div>
                    </div>
                ) : <p className="text-sm text-zinc-500">R&amp;D Staff is preparing the request letter to the CA.</p>}
            </GroupCard>
        );
    }

    return (
        <GroupCard icon={MailPlus} label="Request to CA" badge={badge}>
            <Note>The Dean has approved the audit. Fill in the CA&apos;s details, make the letter, print the packet, then choose Actions → Send to CA.</Note>

            <p className="text-sm font-semibold text-zinc-800 dark:text-zinc-200 mb-2">1. CA and references</p>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                    <label className={labelCls}>CA name and address <span className="text-red-500">*</span></label>
                    <textarea rows={6} className={cn(inputCls, 'resize-y')} value={form.ca_address} onChange={(e) => set('ca_address', e.target.value)}
                        placeholder={'Name of the firm,\nChartered Accountants,\nAddress'} />
                    {!!addresses?.message?.length && (
                        <select className={cn(inputCls, 'mt-2')} value="" onChange={(e) => e.target.value && set('ca_address', addresses.message[Number(e.target.value)])}>
                            <option value="">Use an earlier CA…</option>
                            {addresses.message.map((a, i) => <option key={a} value={i}>{a.replace(/\s*\n\s*/g, ' ').slice(0, 90)}</option>)}
                        </select>
                    )}
                </div>
                <div className="space-y-3">
                    <div>
                        <label className={labelCls}>Letter Ref. No.</label>
                        <input className={inputCls} value={form.ca_ref_no} onChange={(e) => set('ca_ref_no', e.target.value)} />
                    </div>
                    <div>
                        <label className={labelCls}>Letter date</label>
                        <DateInputDMY className={inputCls} value={form.ca_ref_date} onChange={(v) => set('ca_ref_date', v)} />
                    </div>
                    <div>
                        <label className={labelCls}>Other references (one per line)</label>
                        <textarea rows={3} className={cn(inputCls, 'resize-y')} value={form.ca_references} onChange={(e) => set('ca_references', e.target.value)}
                            placeholder="e.g. Audit/2014-15/2491 dated 09.12.14" />
                    </div>
                </div>
            </div>
            <button className={cn(primaryBtn, 'mt-3')} onClick={save} disabled={!!busy || saved || !form.ca_address.trim()}>
                {busy === 'save' ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />} {saved ? 'Saved' : 'Save details'}
            </button>

            <p className="text-sm font-semibold text-zinc-800 dark:text-zinc-200 mt-6 mb-2">2. Letter</p>
            {letter && <FileViewLink url={letter} title="Letter to the CA" className="mb-3" />}
            {row && !letter && (
                <p className="text-xs text-amber-700 dark:text-amber-400 mb-3">
                    The letter is not finished. Open it, check each field, and choose Mark verified to create its PDF. Changing the details above also means checking it again.
                </p>
            )}
            <div className="flex items-center gap-2 flex-wrap">
                {(row || (formats.length > 0 && !doc.ca_request_letter)) && (
                    <>
                        {!row && formats.length > 1 && (
                            <select className={cn(inputCls, 'w-auto')} value={chosen} onChange={(e) => setFormat(e.target.value)}>
                                {formats.map((f) => <option key={f.name} value={f.name}>{f.title}</option>)}
                            </select>
                        )}
                        <button className={primaryBtn} onClick={prepare} disabled={!!busy || !saved} title={saved ? undefined : 'Save the details first'}>
                            {busy === 'letter' ? <Loader2 className="w-4 h-4 animate-spin" /> : <PenLine className="w-4 h-4" />} {row ? 'Open letter' : 'Prepare letter'}
                        </button>
                    </>
                )}
                {!row && (
                    <label className={cn(ghostBtn, 'cursor-pointer', busy && 'opacity-50 pointer-events-none')}>
                        <UploadIcon className="w-4 h-4" /> {doc.ca_request_letter ? 'Replace PDF' : 'Upload letter (PDF)'}
                        <input type="file" accept="application/pdf" className="hidden" onChange={(e) => { upload(e.target.files?.[0]); e.target.value = ''; }} />
                    </label>
                )}
                {(row || doc.ca_request_letter) && (
                    <button className={ghostBtn} onClick={remove} disabled={!!busy}><Trash2 className="w-4 h-4" /> Remove</button>
                )}
            </div>
            {library && !formats.length && !row && (
                <p className="mt-2 text-xs text-zinc-500">
                    To have Pragati fill the letter, add its Word file to the{' '}
                    <Link to="/uc-format-library" target="_blank" className="text-[#D97757] hover:underline inline-flex items-center gap-1"><Library className="w-3 h-3" />format library</Link>{' '}
                    with the type “{CA_REQUEST_DOCUMENT_TYPE}” and set up its fields once.
                </p>
            )}

            <p className="text-sm font-semibold text-zinc-800 dark:text-zinc-200 mt-6 mb-2">3. Packet</p>
            <button className={ghostBtn} onClick={onPrintPacket} disabled={!letter} title={letter ? undefined : 'Make the letter first'}>
                <Files className="w-4 h-4" /> Print packet for CA
            </button>
            <p className="mt-1 text-xs text-zinc-500">The letter, the approved UC Request form, and the documents, as one PDF.</p>

            {error && <p className="text-xs text-red-600 mt-3">{error}</p>}
            {preparing && (
                <PrepareUCModal
                    doc={{ ...doc, ...form }}
                    deptName={deptName}
                    row={preparing}
                    allRows={[preparing]}
                    editable
                    onClose={() => { setPreparing(null); onChanged(); }}
                    onSaved={() => undefined}
                />
            )}
        </GroupCard>
    );
};

const RESULT_CLS: Record<string, string> = {
    'With CA': 'bg-blue-50 text-blue-700 border-blue-200',
    'Being checked': 'bg-blue-50 text-blue-700 border-blue-200',
    'Returned to Staff': 'bg-amber-50 text-amber-700 border-amber-200',
    'Returned to CA': 'bg-amber-50 text-amber-700 border-amber-200',
    Finalized: 'bg-emerald-50 text-emerald-700 border-emerald-200',
    Signed: 'bg-emerald-50 text-emerald-700 border-emerald-200',
};

/** Every trip to the CA: when, what came back, and what was wrong with it. */
export const CaRoundsCard = ({ doc, badge, isStaff, isPi, onChanged }: {
    doc: UCDoc; badge: string; isStaff: boolean; isPi: boolean; onChanged: () => void;
}) => {
    const [error, setError] = useState('');
    const [busy, setBusy] = useState(false);
    const { call: replaceCopy } = useFrappePostCall(ucRequestAPI.replaceCaCopy);
    const rounds = (doc.ca_rounds || []) as CaRound[];
    if (!rounds.length) return null;
    const last = rounds[rounds.length - 1];
    const state = doc.workflow_state as string;

    const hint = (() => {
        if (state === CA_OUT) return `With the CA since ${fmtDay(last.sent_on)} (${daysSince(last.sent_on)}).${isStaff || isPi ? ' When the audited UC arrives, choose Actions → Received from CA.' : ''}`;
        if (state === CA_CHECK) return isStaff
            ? 'Check the CA’s copy below. If it is correct, choose Actions → Forward to PI; if not, Return to CA.'
            : 'R&D Staff is checking the CA’s copy.';
        if (state === CA_PI_CHECK) return isPi
            ? 'Check the CA’s copy below. If it is correct, choose Actions → Verify & Finalize; if not, return it to Staff or to the CA.'
            : 'The PI is checking the CA’s copy.';
        if (state === CA_SIGN) return `Finalized by the PI and with the CA for signature since ${fmtDay(doc.pi_verified_on)}.${isStaff || isPi ? ' When the signed copy arrives, choose Actions → Signed Copy Received from CA.' : ''}`;
        return '';
    })();

    const replace = async (file?: File) => {
        if (!file) return;
        setBusy(true);
        setError('');
        try {
            await replaceCopy({ docname: doc.name, file: JSON.stringify(await fileToBase64(file)) });
            onChanged();
        } catch (e) {
            setError(parseFrappeError(e));
        } finally {
            setBusy(false);
        }
    };

    return (
        <GroupCard icon={History} label="CA Audit" badge={badge}>
            {hint && <Note>{hint}</Note>}
            <ul className="space-y-3">
                {[...rounds].reverse().map((r) => (
                    <li key={r.name} className={cn('rounded-lg border p-3', r === last ? 'border-[#D97757]/50' : 'border-zinc-200 dark:border-zinc-700')}>
                        <div className="flex items-center gap-3 flex-wrap">
                            <span className="text-sm font-bold text-zinc-900 dark:text-zinc-100">Round {r.round_no}</span>
                            <span className={cn('text-[10px] font-semibold px-2 py-0.5 rounded-full border', RESULT_CLS[r.result || 'With CA'])}>{r.result}</span>
                            <span className="text-xs text-zinc-500">
                                Sent {fmtDay(r.sent_on)}{r.received_on && ` · Received ${fmtDay(r.received_on)}`}{r.signed_on && ` · Signed copy ${fmtDay(r.signed_on)}`}
                            </span>
                        </div>
                        {r.return_reason && (
                            <p className="mt-2 text-sm text-zinc-700 dark:text-zinc-300 whitespace-pre-wrap">
                                <span className="font-semibold">Correction needed:</span> {r.return_reason}
                                <span className="block text-xs text-zinc-400">{r.result_by}{r.result_on && `, ${new Date(r.result_on).toLocaleString('en-IN')}`}</span>
                            </p>
                        )}
                        <div className="mt-2 flex items-center gap-4 flex-wrap">
                            {r.ca_copy && <FileViewLink url={r.ca_copy} title={`Audited UC from the CA, round ${r.round_no}`} />}
                            {r.return_file && <FileViewLink url={r.return_file} title={`Marked-up file, round ${r.round_no}`} />}
                            {r.signed_copy && <FileViewLink url={r.signed_copy} title={`Signed by the CA, round ${r.round_no}`} />}
                            {r === last && isStaff && state === CA_CHECK && (
                                <label className={cn('text-xs font-semibold text-zinc-500 hover:text-[#D97757] cursor-pointer inline-flex items-center gap-1', busy && 'opacity-50 pointer-events-none')}>
                                    <UploadIcon className="w-3.5 h-3.5" /> {busy ? 'Uploading…' : 'Wrong file? Replace it'}
                                    <input type="file" accept=".pdf,.png,.jpg,.jpeg,.doc,.docx,.xls,.xlsx" className="hidden"
                                        onChange={(e) => { replace(e.target.files?.[0]); e.target.value = ''; }} />
                                </label>
                            )}
                        </div>
                    </li>
                ))}
            </ul>
            {error && <p className="text-xs text-red-600 mt-3">{error}</p>}
        </GroupCard>
    );
};

/** HoS, Registrar and Dean on the finished UC, then the signed original. `children` is the final upload. */
export const FinalApprovalCard = ({ doc, badge, children }: { doc: UCDoc; badge: string; children?: React.ReactNode }) => {
    const state = doc.workflow_state as string;
    const audited = doc.uc_type === AUDITED_UC;
    const final = audited ? 'final approval' : 'approval';
    // Requests sent to the Registrar before December 2026 have only the date
    const hosOn = doc.hos_final_on || doc.hos_printed_on;
    const when = (v?: string | null) => (v ? new Date(v).toLocaleString('en-IN', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' }) : '');
    const steps = [
        { label: `HoS ${final}`, done: !!hosOn, here: state === HOS_FINAL, text: hosOn ? [doc.hos_final_by, when(hosOn)].filter(Boolean).join(', ') : '' },
        {
            label: 'Registrar (offline)', done: !!doc.registrar_received_on, here: state === REGISTRAR_OUT,
            text: doc.registrar_received_on
                ? `Sent ${fmtDay(doc.hos_printed_on)}, received ${fmtDay(doc.registrar_received_on)}`
                : state === REGISTRAR_OUT ? `Sent ${fmtDay(doc.hos_printed_on)} (${daysSince(doc.hos_printed_on)}). R&D Staff records when it comes back.` : '',
        },
        { label: `Dean ${final}`, done: !!doc.dean_final_on, here: state === (audited ? DEAN_FINAL : DEAN_APPROVAL), text: doc.dean_final_on ? `${doc.dean_final_by}, ${when(doc.dean_final_on)}` : '' },
    ];
    return (
        <GroupCard icon={Stamp} label={audited ? "Final Approval" : "Registrar & Dean Approval"} badge={badge}>
            <ul className="space-y-2">
                {steps.map((s) => (
                    <li key={s.label} className="flex items-start gap-2 text-sm">
                        {s.done ? <CheckCircle2 className="w-4 h-4 mt-0.5 text-emerald-600" />
                            : <Clock className={cn('w-4 h-4 mt-0.5', s.here ? 'text-[#D97757]' : 'text-zinc-300')} />}
                        <span>
                            <span className={cn('font-semibold', s.done || s.here ? 'text-zinc-900 dark:text-zinc-100' : 'text-zinc-400')}>{s.label}</span>
                            <span className="block text-xs text-zinc-500">{s.text || (s.here ? 'Pending here' : 'Not yet')}</span>
                        </span>
                    </li>
                ))}
            </ul>
            {children && <div className="mt-5 pt-4 border-t border-zinc-100 dark:border-zinc-800">{children}</div>}
        </GroupCard>
    );
};
