import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { ChevronDown, RotateCcw, Eye, Loader2, Lock, Save, X } from "lucide-react";
import { cn } from "@/lib/utils";

export type SalaryEditableField =
    | "basic" | "arrear" | "hraDeduction" | "medicalDeduction" | "pTax" | "ta"
    | "idCardCharge" | "electricityBill" | "otherDeduction" | "comment" | "remarks";

interface Props {
    /** The employee's full salary row, as sent when saving */
    row: Record<string, any>;
    inputs: Record<string, any>;
    /** Which inputs have been changed by hand (outlined in amber, as in the table) */
    isEdited: Record<string, boolean>;
    /** The "Gap Period" column */
    gapPeriod: string;
    onCancel: () => void;
    isProcessed: boolean;
    /** Shows the details inside this element, as a side panel, instead of as a popup */
    dockTarget?: HTMLElement | null;
    /** View only: values are shown as processed, with no editing, Reset, Slip or Save */
    readOnly?: boolean;
    /** Header badge when processed */
    statusLabel?: string;
    onViewSlip?: () => void;
    onChange?: (field: SalaryEditableField, value: string | number) => void;
    onSave?: () => void;
    /** Drops this employee's manual edits */
    onReset?: () => void;
    canReset?: boolean;
    saving?: boolean;
}

const inr = (n: number) => `₹${Math.round(Number(n) || 0).toLocaleString("en-IN")}`;
const date = (d?: string) => (d ? new Date(d).toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" }) : "—");

const fieldCls = "h-7 w-full rounded border px-2 text-xs";
const inputCls = `${fieldCls} bg-white font-bold text-zinc-950 focus:border-[#2563EB] focus:outline-none focus:ring-2 focus:ring-[#2563EB]/15 dark:bg-zinc-900 dark:text-zinc-100`;
const editedCls = "border-amber-500 !bg-amber-50 dark:!bg-amber-900/20";
const plainCls = "border-zinc-500 dark:border-zinc-400";
const labelCls = "[&_.field-label]:!mb-0.5 [&_.field-label]:!block [&_.field-label]:!text-[10px] [&_.field-label]:!font-bold [&_.field-label]:!uppercase [&_.field-label]:!leading-tight [&_.field-label]:!tracking-wide [&_.field-label]:!text-[#1D4ED8] dark:[&_.field-label]:!text-[#93C5FD]";

/** A column that cannot be edited: plain text, so that only the boxes look editable */
function Field({ label, value, align, strong, className }: { label: string; value: React.ReactNode; align?: "right"; strong?: boolean; className?: string }) {
    return (
        <div className={cn("min-w-0", className)}>
            <span className="field-label">{label}</span>
            <div className={cn("flex min-h-7 items-center break-all text-[13px] font-bold leading-tight text-zinc-950 dark:text-white", align === "right" && "justify-end tabular-nums", strong && "!text-[15px] !font-extrabold")}>
                {value || "—"}
            </div>
        </div>
    );
}

function Section({ title, hint, cols = "md:grid-cols-8", collapsible, children }: { title: string; hint?: string; cols?: string; /** Starts closed; the header opens it */ collapsible?: boolean; children: React.ReactNode }) {
    const [open, setOpen] = useState(!collapsible);
    const Header = collapsible ? "button" : "div";
    return (
        <section className="shrink-0 overflow-hidden rounded-md border border-zinc-400 bg-white dark:border-zinc-500 dark:bg-[#27272A]">
            <Header
                {...(collapsible ? { type: "button" as const, onClick: () => setOpen(o => !o), "aria-expanded": open } : {})}
                className={cn("flex w-full items-center gap-2 bg-zinc-100 px-3 py-1.5 text-left dark:bg-zinc-800", open && "border-b border-zinc-400 dark:border-zinc-500", collapsible && "cursor-pointer hover:bg-zinc-100 dark:hover:bg-zinc-800")}
            >
                <h4 className="text-xs font-bold text-zinc-900 dark:text-zinc-100">{title}</h4>
                {hint && <span className="ml-auto text-[10.5px] text-zinc-600 dark:text-zinc-400">{hint}</span>}
                {collapsible && <ChevronDown className={cn("ml-auto h-4 w-4 text-zinc-400 transition-transform", open && "rotate-180")} />}
            </Header>
            {open && <div className={cn("salary-grid grid grid-cols-2 content-start gap-x-3 gap-y-2 px-3 py-2 sm:grid-cols-4", cols, labelCls)}>{children}</div>}
        </section>
    );
}

export default function SalaryRowModal({ row, inputs, isEdited, gapPeriod, onViewSlip, onChange, onReset, canReset, onSave, onCancel, saving, isProcessed, readOnly, statusLabel = "Paid", dockTarget }: Props) {
    useEffect(() => {
        const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") onCancel(); };
        window.addEventListener("keydown", onKey);
        return () => window.removeEventListener("keydown", onKey);
    }, [onCancel]);

    /** An editable amount column */
    const amount = (field: SalaryEditableField, label: string) => readOnly ? (
        <Field label={label} value={inr(inputs[field])} align="right" />
    ) : (
        <div>
            <label className="field-label" htmlFor={`salary-${field}`}>{label}</label>
            <input
                id={`salary-${field}`}
                type="number"
                min="0"
                // P-Tax: an empty box means "use the slab amount", and 0 is a valid manual value
                value={field === "pTax" ? inputs.pTax ?? row.p_tax : inputs[field] || ""}
                placeholder="0"
                onChange={(e) => onChange?.(field, field === "pTax"
                    ? (e.target.value === "" ? "" : parseInt(e.target.value, 10))
                    : parseInt(e.target.value, 10) || 0)}
                onWheel={(e) => e.currentTarget.blur()}
                className={cn(inputCls, "text-right tabular-nums", isEdited[field] ? editedCls : plainCls)}
            />
        </div>
    );

    const note = (field: "comment" | "remarks", label: string) => readOnly ? (
        <Field label={label} value={inputs[field]} className="col-span-2" />
    ) : (
        <div className="col-span-2">
            <label className="field-label" htmlFor={`salary-${field}`}>{label}</label>
            <textarea
                id={`salary-${field}`}
                rows={3}
                maxLength={120}
                placeholder={`${label}...`}
                value={inputs[field] || ""}
                onChange={(e) => onChange?.(field, e.target.value)}
                className={cn(inputCls, "h-20 resize-y py-1.5", isEdited[field] ? editedCls : plainCls)}
            />
        </div>
    );

    const total = (label: string, value: number, tone: string, strong?: boolean) => (
        <div className="px-3 first:pl-0">
            <span className="block text-[10.5px] font-semibold text-[#4B5A45] dark:text-[#C5D1BC]">{label}</span>
            <span className={cn("block leading-tight tabular-nums", tone, strong ? "text-base font-bold" : "text-sm font-semibold")}>{inr(value)}</span>
        </div>
    );

    const content = (
            <div role="dialog" aria-modal={!dockTarget} aria-label={`Salary of ${row.first_name}`} className={cn("flex w-full flex-col overflow-hidden bg-[#FAFAF9] dark:bg-[#18181B]",
                // The side panel is narrow, whatever the screen width, so it always uses four columns
                dockTarget ? "h-full animate-in fade-in duration-300 [&_.salary-grid]:!grid-cols-4" : "max-h-[94vh] max-w-5xl rounded-xl border border-zinc-200 shadow-2xl dark:border-zinc-800")}>
                <div className="flex items-center justify-between gap-3 border-b border-[#2F4A35] bg-[#3F5E45] px-3 py-2 dark:border-[#1F3325] dark:bg-[#2C4332]">
                    <div className="flex min-w-0 items-center gap-3">
                        <div className="min-w-0">
                            <h3 className="truncate text-sm font-semibold leading-tight text-[#FBF8EF]">{row.first_name}</h3>
                            <p className="truncate text-[11px] leading-tight text-[#D9E4CF]">
                                <span className="font-mono">{row.employee_id}</span> · {row.designation} · {row.department}
                            </p>
                        </div>
                    </div>
                    <div className="flex shrink-0 items-center gap-2">
                        {isProcessed && <span className="rounded border border-emerald-300 bg-emerald-50 px-2 py-0.5 text-[11px] font-semibold text-emerald-700">{statusLabel}</span>}
                        <button type="button" onClick={onCancel} aria-label="Close" className="grid h-7 w-7 place-items-center rounded text-[#D9E4CF] hover:bg-white/15 hover:text-white">
                            <X className="h-4 w-4" />
                        </button>
                    </div>
                </div>

                <div className={cn("flex min-h-0 flex-col gap-2 overflow-y-auto p-2", dockTarget && "order-last flex-1")}>
                    {isProcessed && (
                        <p className="flex items-center gap-2 rounded-md border border-amber-200 bg-amber-50 px-2.5 py-1 text-[11px] font-semibold text-amber-800">
                            <Lock className="h-3.5 w-3.5" /> {readOnly ? "This salary has already been processed. View only." : "This salary has already been processed. Changes here do not alter the staged payment."}
                        </p>
                    )}

                    <Section title="Employee" collapsible>
                        <Field label="Emp ID" value={row.employee_id} />
                        <Field label="Full Name" value={row.first_name} />
                        <Field label="Email ID" value={row.email_id} className="col-span-2" />
                        <Field label="Department" value={row.department} className="col-span-2" />
                        <Field label="Role" value={row.designation} className="col-span-2" />
                    </Section>

                    <Section title="Tenure, project and bank">
                        <Field label="Joining" value={date(row.joining_date)} />
                        <Field label="Exit Date" value={date(row.term_completion_date)} />
                        <Field label="Gap Period" value={gapPeriod} />
                        <Field label="Hostel" value={row.hostel} />
                        <Field label="Project No" value={row.project_no} className="col-span-2" />
                        <Field label="Scheme" value={row.scheme} className="col-span-2" />
                        <Field label="Bank A/C No" value={row.bank_account_number} className="col-span-2" />
                        <Field label="IFSC Code" value={row.ifsc_code} className="col-span-2" />
                    </Section>

                    <Section cols="md:grid-cols-9" title="Earnings (₹)" hint={readOnly ? undefined : "Boxed fields are editable"}>
                        {amount("basic", "Basic")}
                        <Field label="HRA" value={inr(row.hra)} align="right" />
                        <Field label="HRA (%)" value={`${row.hra_percent}%`} align="right" />
                        <Field label="Days" value={`${row.working_days} / ${row.days_in_month}`} align="right" />
                        <Field label="Amt (Days)" value={inr(row.pro_rata_basic)} align="right" />
                        <Field label="HRA (Days)" value={inr(row.pro_rata_hra)} align="right" />
                        <Field label="MA (Days)" value={inr(row.pro_rata_medical)} align="right" />
                        {amount("arrear", "Arrear")}
                        <Field label="Gross" value={inr(row.gross_pay)} align="right" strong />
                    </Section>

                    <Section title="Deductions (₹)">
                        {amount("hraDeduction", "HRA Ded")}
                        {amount("medicalDeduction", "Medical")}
                        {amount("pTax", "P-Tax")}
                        {amount("ta", "TA")}
                        {amount("idCardCharge", "ID Card")}
                        {amount("electricityBill", "Electr.")}
                        {amount("otherDeduction", "Other")}
                        <Field label="Total Ded" value={inr(row.total_deduction)} align="right" strong />
                    </Section>

                    <Section cols="md:grid-cols-4" title="Notes">
                        {note("comment", "Comment")}
                        {note("remarks", "Remarks")}
                    </Section>
                </div>

                {/* Totals and buttons: at the bottom of the popup, but kept above the details in the side panel */}
                <div className={cn("flex shrink-0 flex-wrap items-center justify-between gap-2 border-[#C9D3B8] bg-[#EEF1E3] px-3 py-1.5 dark:border-[#3C4A36] dark:bg-[#273024]", dockTarget ? "border-b" : "border-t")}>
                    <div className="flex flex-wrap divide-x divide-[#A9B795] dark:divide-[#56684D]">
                        {total("Gross", row.gross_pay, "text-[#3F6B3A] dark:text-[#A9CB9C]")}
                        {total("Total deduction", row.total_deduction, "text-[#A4502F] dark:text-[#E3A084]")}
                        {total("Net pay", row.net_pay, "text-[#24401F] dark:text-white", true)}
                    </div>
                    <div className="ml-auto flex gap-2">
                        {!readOnly && (<>
                            <button type="button" onClick={onReset} disabled={!canReset} title="Reset this employee's edits to the calculated values" className="inline-flex h-7 items-center gap-1.5 rounded px-3 text-xs font-semibold disabled:cursor-not-allowed disabled:opacity-40 text-[#A4502F] hover:bg-[#A4502F]/10 dark:text-[#E3A084]">
                                <RotateCcw className="h-3.5 w-3.5" /> Reset
                            </button>
                            <button type="button" onClick={onViewSlip} className="inline-flex h-7 items-center gap-1.5 rounded px-3 text-xs font-semibold disabled:cursor-not-allowed disabled:opacity-40 border border-[#9CAA85] bg-[#FBF8EF] text-[#3F4F2F] hover:bg-[#E3E8D3] dark:border-[#56684D] dark:bg-transparent dark:text-[#DCE5D2] dark:hover:bg-white/10">
                                <Eye className="h-3.5 w-3.5" /> Slip
                            </button>
                        </>)}
                        <button type="button" onClick={onCancel} className="inline-flex h-7 items-center gap-1.5 rounded px-3 text-xs font-semibold disabled:cursor-not-allowed disabled:opacity-40 border border-[#9CAA85] bg-[#FBF8EF] text-[#3F4F2F] hover:bg-[#E3E8D3] dark:border-[#56684D] dark:bg-transparent dark:text-[#DCE5D2] dark:hover:bg-white/10">
                            {readOnly ? "Close" : "Cancel"}
                        </button>
                        {!readOnly && (
                        <button type="button" onClick={onSave} disabled={saving} className="inline-flex h-7 items-center gap-1.5 rounded px-3 text-xs font-semibold disabled:cursor-not-allowed disabled:opacity-40 bg-[#4F7A45] px-5 text-white hover:bg-[#3F6337]">
                            {saving ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Save className="h-3.5 w-3.5" />} Save
                        </button>
                        )}
                    </div>
                </div>
            </div>
    );

    return dockTarget
        ? createPortal(content, dockTarget)
        : createPortal(
            <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/60 p-3 backdrop-blur-sm">{content}</div>,
            document.body,
        );
}
