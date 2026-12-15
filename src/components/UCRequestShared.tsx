import React from 'react';
import { cn } from '@/lib/utils';
import { CalendarClock, PlusIcon, Trash2Icon } from 'lucide-react';
import { DepartmentName } from '@/components/DepartmentName';
import { FileViewLink } from '@/components/FilePreviewModal';
import { DateInputDMY } from '@/components/ui/date-input-dmy';
import { financialYearsSince, financialYearOf } from '@/services/ucLedger';
import { UC_PERIOD_KINDS, UC_PERIOD_KIND_LABELS, checkUcPeriod, fyOf, fyRange, inceptionDate, ucFuturePeriodNote, type UCPeriodKind } from '@/utils/ucPeriod';

// Agency formats come as Word / Excel files, so those are accepted alongside PDF and images.
// "Print Form + Documents" merges only PDFs and images; other files are listed on its last page.
export const UC_UPLOAD_ACCEPT = '.pdf,.png,.jpg,.jpeg,.doc,.docx,.xls,.xlsx';

export const UC_TYPES = ['Revised UC', 'Intermediate UC', 'Final UC', 'Audited UC'];

// --- UI COMPONENTS ---
export const GroupCard = ({
    icon: Icon, label, badge, children, className,
}: {
    icon: React.ElementType;
    label: string;
    badge: string;
    children: React.ReactNode;
    className?: string;
}) => (
    <div className={cn(
        "bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-xl shadow-sm overflow-hidden",
        className,
    )}>
        <div className="flex items-center gap-3 px-6 py-4 border-b border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-800/50">
            <span className="flex items-center justify-center w-7 h-7 rounded-full bg-[#D97757]/10 text-[#D97757] font-bold text-xs">
                {badge}
            </span>
            <Icon className="w-4 h-4 text-zinc-500 dark:text-zinc-400" />
            <h3 className="text-sm font-semibold text-zinc-700 dark:text-zinc-300 uppercase tracking-wider">
                {label}
            </h3>
        </div>
        <div className="p-6">{children}</div>
    </div>
);

export const labelCls = "block text-xs font-semibold text-zinc-600 dark:text-zinc-400 uppercase tracking-wider mb-1";
export const inputCls = "w-full px-3 py-2 text-sm border border-zinc-300 dark:border-zinc-600 rounded-lg bg-white dark:bg-zinc-900 focus:outline-none focus:ring-2 focus:ring-[#D97757]/25 focus:border-[#D97757]";

// File input that also shows (and keeps) an already-uploaded file
export const FileField = ({
    label, value, onChange,
}: {
    label: string;
    value: any;
    onChange: (file: File | null) => void;
}) => (
    <div className="space-y-1">
        <label className={labelCls}>{label}</label>
        {typeof value === 'string' && value && <FileViewLink url={value} title={label} className="mb-2" />}
        <input
            type="file"
            accept={UC_UPLOAD_ACCEPT}
            className="w-full text-sm border border-zinc-300 dark:border-zinc-600 rounded-lg px-2 py-1.5 bg-white dark:bg-zinc-900"
            onChange={(e) => onChange(e.target.files?.[0] || null)}
        />
        <p className="text-[11px] text-zinc-400">PDF, image, Word (.doc, .docx) or Excel (.xls, .xlsx). PDFs and images are included when R&amp;D prints the request.</p>
    </div>
);

const fmtDate = (v: any) =>
    v ? new Date(v).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' }) : '';

const InfoRow = ({ label, value, className }: { label: string; value: React.ReactNode; className?: string }) => (
    <div className={cn("space-y-1", className)}>
        <p className="text-xs font-medium text-zinc-500 dark:text-zinc-400 uppercase tracking-wider">{label}</p>
        <div className="text-sm font-medium text-zinc-900 dark:text-zinc-100 min-h-[1.5rem]">
            {value || <span className="text-zinc-400">—</span>}
        </div>
    </div>
);

/** Read-only project block of a UC Request (filled from the project by the backend). */
export const UCProjectDetails = ({ data }: { data: Record<string, any> }) => (
    <div className="grid grid-cols-2 md:grid-cols-4 gap-4 p-4 bg-zinc-50 dark:bg-zinc-800/50 rounded-lg border border-zinc-200 dark:border-zinc-700">
        <InfoRow label="Project Title" value={data.project_title} className="col-span-2 md:col-span-4" />
        <InfoRow label="Project No." value={data.project_no} />
        <InfoRow label="Principal Investigator" value={data.principal_investigator_name} />
        <InfoRow label="PI Webmail" value={data.pi_webmail} />
        <InfoRow
            label="Department / Centre"
            value={data.implementation_department ? <DepartmentName name={data.implementation_department} /> : null}
        />
        <InfoRow label="Funding Agency" value={data.funding_agency_name} />
        <InfoRow label="Research Scheme" value={data.funding_agency_scheme} />
        <InfoRow label="Project Start Date" value={fmtDate(data.prj_start_date)} />
        <InfoRow label="Project End Date" value={fmtDate(data.prj_end_date)} />
    </div>
);

export interface FundSanctionOption {
    name: string | null;
    sanctioned_letter_no?: string;
    sanctioned_letter_date?: string;
    total_sanctioned_amount?: number;
}

/** Values a Fund Sanction puts on the UC Request form. */
export const sanctionToForm = (s: FundSanctionOption) => ({
    fund_sanction: s.name,
    sanctioned_letter_no: s.sanctioned_letter_no || '',
    sanctioned_letter_date: s.sanctioned_letter_date || '',
    total_sanction_amount: Number(s.total_sanctioned_amount) || 0,
});

const fmtAmount = (v: any) => `₹ ${(Number(v) || 0).toLocaleString('en-IN')}`;

/**
 * Sanctioned letter no./date and total sanctioned amount — prefilled from the
 * project's Fund Sanction, editable while `onChange` is given.
 */
type UCPeriodValue = { uc_period_kind?: string | null; uc_period_from?: string | null; uc_period_to?: string | null };

/**
 * The period the UC covers: a financial year, since the project started, or a custom
 * from–to range. A financial year fills both dates; "since inception" fixes the start
 * at the sanction letter date (the project start date if there is none).
 */
export const UCPeriodFields = ({ data, onChange }: {
    data: UCPeriodValue & { sanctioned_letter_date?: string | null; prj_start_date?: string | null; prj_end_date?: string | null };
    onChange: (values: UCPeriodValue) => void;
}) => {
    const kind = (data.uc_period_kind || '') as UCPeriodKind | '';
    const years = financialYearsSince(data.prj_start_date);
    const fy = fyOf(data.uc_period_from, data.uc_period_to);
    const { errors, warnings } = checkUcPeriod(data, data);
    const futureNote = ucFuturePeriodNote(data);
    const fixedStart = kind === 'Since inception' ? inceptionDate(data) : null;
    const shownErrors = kind ? errors.filter((e) => !e.startsWith('Select')) : [];

    const setKind = (next: UCPeriodKind | '') => {
        if (next === 'Financial year') {
            const r = fyRange(fy || financialYearOf(new Date()));
            onChange({ uc_period_kind: next, uc_period_from: r.from, uc_period_to: r.to });
        } else if (next === 'Since inception') {
            onChange({ uc_period_kind: next, uc_period_from: inceptionDate(data) || data.uc_period_from || null, uc_period_to: data.uc_period_to || null });
        } else {
            onChange({ uc_period_kind: next || null, uc_period_from: data.uc_period_from || null, uc_period_to: data.uc_period_to || null });
        }
    };

    return (
        <div className="space-y-3">
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                <div>
                    <label className={labelCls}>UC Period <span className="text-red-500">*</span></label>
                    <select value={kind} onChange={(e) => setKind(e.target.value as UCPeriodKind | '')} className={inputCls}>
                        <option value="">Select…</option>
                        {UC_PERIOD_KINDS.map((k) => <option key={k} value={k}>{UC_PERIOD_KIND_LABELS[k]}</option>)}
                    </select>
                </div>
                {kind === 'Financial year' && (
                    <div>
                        <label className={labelCls}>Financial Year</label>
                        <select
                            value={fy}
                            onChange={(e) => { const r = fyRange(e.target.value); onChange({ uc_period_from: r.from, uc_period_to: r.to }); }}
                            className={inputCls}
                        >
                            {!fy && <option value="">Select…</option>}
                            {years.map((y) => <option key={y} value={y}>FY {y}</option>)}
                        </select>
                    </div>
                )}
                {kind && kind !== 'Financial year' && (
                    <>
                        <div>
                            <label className={labelCls}>From <span className="text-red-500">*</span></label>
                            <DateInputDMY
                                value={data.uc_period_from || ''}
                                onChange={(iso) => onChange({ uc_period_from: iso || null })}
                                disabled={!!fixedStart}
                                className={inputCls}
                            />
                            {fixedStart && fixedStart === data.uc_period_from && (
                                <p className="mt-1 text-[11px] text-zinc-500">
                                    {data.sanctioned_letter_date ? 'The sanctioned letter date.' : 'The project start date (no sanctioned letter date).'}
                                </p>
                            )}
                        </div>
                        <div>
                            <label className={labelCls}>To <span className="text-red-500">*</span></label>
                            <DateInputDMY
                                value={data.uc_period_to || ''}
                                onChange={(iso) => onChange({ uc_period_to: iso || null })}
                                className={inputCls}
                            />
                        </div>
                    </>
                )}
            </div>
            {kind === 'Financial year' && fy && (
                <p className="text-[11px] text-zinc-500">Covers 1 April {fy.slice(0, 4)} – 31 March {fy.slice(5)}.</p>
            )}
            {futureNote && (
                <p role="status" className="flex items-start gap-2 rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-xs font-medium text-amber-800 dark:border-amber-800 dark:bg-amber-900/20 dark:text-amber-300">
                    <CalendarClock className="mt-px h-4 w-4 shrink-0" /> {futureNote}
                </p>
            )}
            {shownErrors.map((e) => <p key={e} className="text-[11px] text-red-600">{e}</p>)}
            {warnings.map((w) => <p key={w} className="text-[11px] text-amber-600 dark:text-amber-400">{w}</p>)}
        </div>
    );
};

export const UCSanctionDetails = ({
    data, sanctions = [], onChange,
}: {
    data: Record<string, any>;
    sanctions?: FundSanctionOption[];
    onChange?: (values: Record<string, any>) => void;
}) => {
    if (!onChange) {
        return (
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                <InfoRow label="Sanctioned Letter No." value={data.sanctioned_letter_no} />
                <InfoRow label="Sanctioned Letter Date" value={fmtDate(data.sanctioned_letter_date)} />
                <InfoRow
                    label="Total Sanctioned Amount"
                    value={<span className="font-bold text-[#D97757]">{fmtAmount(data.total_sanction_amount)}</span>}
                />
            </div>
        );
    }

    return (
        <div className="space-y-4">
            {sanctions.length > 1 && (
                <div className="md:w-1/2">
                    <label className={labelCls}>Fetch from Sanction</label>
                    <select
                        value={data.fund_sanction || ''}
                        onChange={(e) => {
                            const picked = sanctions.find((s) => s.name === e.target.value);
                            if (picked) onChange(sanctionToForm(picked));
                        }}
                        className={inputCls}
                    >
                        {!sanctions.some((s) => s.name === data.fund_sanction) && <option value="">Select…</option>}
                        {sanctions.map((s) => (
                            <option key={s.name ?? ''} value={s.name ?? ''}>
                                {s.sanctioned_letter_no || s.name} — {fmtAmount(s.total_sanctioned_amount)}
                            </option>
                        ))}
                    </select>
                </div>
            )}
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                <div>
                    <label className={labelCls}>Sanctioned Letter No.</label>
                    <input
                        type="text"
                        value={data.sanctioned_letter_no || ''}
                        onChange={(e) => onChange({ sanctioned_letter_no: e.target.value })}
                        className={inputCls}
                    />
                </div>
                <div>
                    <label className={labelCls}>Sanctioned Letter Date</label>
                    <input
                        type="date"
                        value={data.sanctioned_letter_date || ''}
                        onChange={(e) => onChange({ sanctioned_letter_date: e.target.value })}
                        className={inputCls}
                    />
                </div>
                <div>
                    <label className={labelCls}>Total Sanctioned Amount (₹)</label>
                    <input
                        type="number"
                        min={0}
                        step="0.01"
                        value={data.total_sanction_amount ?? ''}
                        onChange={(e) => onChange({ total_sanction_amount: e.target.value === '' ? 0 : Number(e.target.value) })}
                        className={inputCls}
                    />
                </div>
            </div>
            <p className="text-[11px] text-zinc-400">
                {sanctions.length
                    ? "Fetched from the project's Sanction Details — correct them here if needed."
                    : 'No Sanction Details found for this project — please enter them.'}
            </p>
        </div>
    );
};

export const UC_DOCUMENT_TYPES = ['Previous UC', 'UC Format', 'Other'];

export interface UCAttachmentRow {
    name?: string;
    _key?: string;
    document_type?: string;
    description?: string;
    attachment?: string | File | null;
}

const rowKey = (row: UCAttachmentRow, idx: number) => row.name || row._key || String(idx);
const newRow = (): UCAttachmentRow => ({
    _key: Math.random().toString(36).slice(2),
    document_type: 'Previous UC',
    description: '',
    attachment: null,
});

const FileLinkInline = ({ url, title }: { url: string; title?: string }) => <FileViewLink url={url} title={title} compact />;

/** Documents table of a UC Request: add/remove rows while `onChange` is given. */
export const UCAttachmentRows = ({
    rows, onChange,
}: {
    rows: UCAttachmentRow[];
    onChange?: (rows: UCAttachmentRow[]) => void;
}) => {
    const editable = !!onChange;
    const update = (idx: number, patch: Partial<UCAttachmentRow>) =>
        onChange?.(rows.map((r, i) => (i === idx ? { ...r, ...patch } : r)));

    if (!editable && rows.length === 0) {
        return <p className="text-sm text-zinc-400 dark:text-zinc-500 italic">No documents uploaded.</p>;
    }

    const th = "px-3 py-2 text-left text-xs font-semibold text-zinc-600 dark:text-zinc-400 uppercase tracking-wider";
    return (
        <div className="space-y-3">
            <div className="overflow-x-auto border border-zinc-200 dark:border-zinc-700 rounded-lg">
                <table className="w-full text-sm">
                    <thead className="bg-zinc-50 dark:bg-zinc-800/50">
                        <tr>
                            <th className={cn(th, 'w-10')}>#</th>
                            <th className={cn(th, 'w-44')}>Document Type</th>
                            <th className={th}>Description</th>
                            <th className={th}>File</th>
                            {editable && <th className="w-12" />}
                        </tr>
                    </thead>
                    <tbody className="divide-y divide-zinc-200 dark:divide-zinc-700">
                        {rows.length === 0 && (
                            <tr>
                                <td colSpan={5} className="px-3 py-4 text-center text-sm text-zinc-400 italic">
                                    No documents added yet.
                                </td>
                            </tr>
                        )}
                        {rows.map((row, idx) => (
                            <tr key={rowKey(row, idx)}>
                                <td className="px-3 py-2 text-zinc-500">{idx + 1}</td>
                                <td className="px-3 py-2">
                                    {editable ? (
                                        <select
                                            value={row.document_type || 'Other'}
                                            onChange={(e) => update(idx, { document_type: e.target.value })}
                                            className={inputCls}
                                        >
                                            {UC_DOCUMENT_TYPES.map((t) => <option key={t} value={t}>{t}</option>)}
                                        </select>
                                    ) : (row.document_type || 'Other')}
                                </td>
                                <td className="px-3 py-2">
                                    {editable ? (
                                        <input
                                            type="text"
                                            value={row.description || ''}
                                            onChange={(e) => update(idx, { description: e.target.value })}
                                            placeholder="e.g. UC for FY 2025-26"
                                            className={inputCls}
                                        />
                                    ) : (row.description || <span className="text-zinc-400">—</span>)}
                                </td>
                                <td className="px-3 py-2 max-w-[260px]">
                                    {typeof row.attachment === 'string' && row.attachment && (
                                        <FileLinkInline url={row.attachment} title={[row.document_type, row.description].filter(Boolean).join(' — ')} />
                                    )}
                                    {editable && (
                                        <input
                                            type="file"
                                            accept={UC_UPLOAD_ACCEPT}
                                            className="mt-1 w-full text-xs"
                                            onChange={(e) => {
                                                const file = e.target.files?.[0];
                                                if (file) update(idx, { attachment: file });
                                            }}
                                        />
                                    )}
                                </td>
                                {editable && (
                                    <td className="px-2 py-2 text-center">
                                        <button
                                            type="button"
                                            onClick={() => onChange?.(rows.filter((_, i) => i !== idx))}
                                            className="p-1.5 rounded-md text-zinc-400 hover:text-red-600 hover:bg-red-50 dark:hover:bg-red-900/20"
                                            aria-label={`Remove row ${idx + 1}`}
                                        >
                                            <Trash2Icon className="w-4 h-4" />
                                        </button>
                                    </td>
                                )}
                            </tr>
                        ))}
                    </tbody>
                </table>
            </div>
            {editable && (
                <div className="flex items-center justify-between gap-3 flex-wrap">
                    <button
                        type="button"
                        onClick={() => onChange?.([...rows, newRow()])}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-sm font-medium border border-zinc-300 dark:border-zinc-600 text-zinc-700 dark:text-zinc-300 hover:border-[#D97757] hover:text-[#D97757]"
                    >
                        <PlusIcon className="w-4 h-4" /> Add Row
                    </button>
                    <p className="text-[11px] text-zinc-400">
                        PDF, image, Word (.doc, .docx) or Excel (.xls, .xlsx). Upload the agency's UC format as the file the agency publishes. PDFs and images are included when R&amp;D prints the request. Rows without a file are not saved.
                    </p>
                </div>
            )}
        </div>
    );
};
