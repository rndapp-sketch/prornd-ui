import React from "react";
import { CheckCircle2, Eye, Maximize2, XCircle } from "lucide-react";
import { cn } from "@/lib/utils";
import { DepartmentName } from "@/components/DepartmentName";

interface Props {
    /** Staged salary payments for the selected month */
    records: any[];
    /** All columns with side scrolling; otherwise a summary that fits the screen */
    expanded: boolean;
    /** Opens the full details popup */
    onView: (rec: any) => void;
    onOpen: (e: React.MouseEvent, rec: any) => void;
    onHistory: (employeeId: string, name: string) => void;
    /** Whether a pay slip can be generated for this employee */
    canSlip: (employeeId: string) => boolean;
    onSlip: (employeeId: string) => void;
    rejections: Record<number, { checking: boolean; errors: any[] }>;
    onCheckRejection: (index: number, rec: any) => void;
}

const inr = (n: unknown) => `₹${Math.round(Number(n) || 0).toLocaleString("en-IN")}`;
const day = (d?: string) => {
    if (!d) return "—";
    const parsed = new Date(d);
    return isNaN(parsed.getTime()) ? d : parsed.toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" });
};

const totalDeductionOf = (u: any): number => u.total_deduction ?? [
    u.hra_deduction, u.medical_deduction, u.p_tax, u.ta, u.id_card_charge, u.electricity_bill, u.other_deduction,
].reduce((s: number, v) => s + (Number(v) || 0), 0);

type Tone = "earn" | "ded";
interface Amount { label: string; tone: Tone; value: (u: any) => unknown; sub?: (u: any) => string; strong?: boolean; plain?: boolean }

const EARNINGS: Amount[] = [
    { label: "Basic", tone: "earn", value: u => u.basic_salary },
    { label: "HRA", tone: "earn", value: u => u.hra, sub: u => (u.hra_percent != null ? `${u.hra_percent}%` : "") },
    { label: "Days", tone: "earn", value: u => u.working_days, plain: true },
    { label: "Basic (Days)", tone: "earn", value: u => u.pro_rata_basic },
    { label: "HRA (Days)", tone: "earn", value: u => u.pro_rata_hra },
    { label: "MA (Days)", tone: "earn", value: u => u.pro_rata_medical },
    { label: "Arrear", tone: "earn", value: u => u.arrear },
    { label: "Gross", tone: "earn", value: u => u.gross_pay, strong: true },
];
const DEDUCTIONS: Amount[] = [
    { label: "HRA", tone: "ded", value: u => u.hra_deduction },
    { label: "Medical", tone: "ded", value: u => u.medical_deduction },
    { label: "P-Tax", tone: "ded", value: u => u.p_tax },
    { label: "TA", tone: "ded", value: u => u.ta },
    { label: "ID Card", tone: "ded", value: u => u.id_card_charge },
    { label: "Electr.", tone: "ded", value: u => u.electricity_bill },
    { label: "Other", tone: "ded", value: u => u.other_deduction },
    { label: "Total", tone: "ded", value: totalDeductionOf, strong: true },
];
const AMOUNTS = [...EARNINGS, ...DEDUCTIONS];
/** Basic and HRA rates are totalled; a total of days means nothing */
const summed = (a: Amount) => !a.plain;

const th = "whitespace-nowrap px-3 py-1.5 text-[10px] font-bold uppercase tracking-wider";
const td = "whitespace-nowrap px-3 py-2 align-middle";
const sub = "mt-0.5 text-[10.5px] text-zinc-500 dark:text-zinc-400";
const groupStart = "border-l border-zinc-200 dark:border-zinc-700";
const headBg = "bg-zinc-50 dark:bg-zinc-900";
const stickyName = "sticky left-[48px] w-[230px] min-w-[230px] shadow-[4px_0_8px_-4px_rgba(0,0,0,0.12)]";

const SalaryProcessedTable: React.FC<Props> = ({ records, expanded, onView, onOpen, onHistory, canSlip, onSlip, rejections, onCheckRejection }) => {
    const sum = (get: (rec: any) => unknown) => records.reduce((s, r) => s + (Number(get(r)) || 0), 0);

    const status = (rec: any, i: number) => {
        const isPaid = (rec?.payment_status ?? "").toLowerCase() === "paid";
        const errors = rejections[i]?.errors ?? [];
        return (
            <>
                <span className={cn("inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-bold", isPaid ? "bg-emerald-100 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-400" : "bg-amber-100 text-amber-800 dark:bg-amber-950/40 dark:text-amber-300")}>
                    {isPaid && <CheckCircle2 className="h-3 w-3" />}
                    {rec?.payment_status ?? "—"}
                </span>
                {rec?.status && <p className={sub}>{rec.status}</p>}
                {errors.length ? (
                    <span title={errors.map((e: any) => e.why || e.error_message).join("\n")} className="mt-1 flex items-center justify-center gap-1 text-[11px] font-bold text-red-600">
                        <XCircle className="h-3 w-3" /> Rejected
                    </span>
                ) : (
                    <button type="button" onClick={() => onCheckRejection(i, rec)} disabled={rejections[i]?.checking} title="Check if the ledger rejected this payment after acceptance" className="mt-0.5 block w-full text-[9.5px] font-semibold text-zinc-400 underline decoration-dotted hover:text-[#D97757] disabled:opacity-50">
                        {rejections[i]?.checking ? "Checking…" : "Check rejection"}
                    </button>
                )}
            </>
        );
    };

    const actions = (rec: any) => {
        const id = rec?.salary_user_details?.employee_id;
        return (
            <div className="flex items-center justify-center gap-1.5">
                <button type="button" onClick={() => onView(rec)} title="View all details" className="inline-flex items-center gap-1 rounded-lg border border-blue-200 bg-blue-50 px-2 py-1.5 text-[11px] font-bold text-blue-700 transition-colors hover:bg-[#4A6CF7] hover:text-white dark:border-blue-900/50 dark:bg-blue-950/20 dark:text-blue-300">
                    <Maximize2 className="h-3 w-3" /> View
                </button>
                <button type="button" onClick={() => onSlip(id)} disabled={!canSlip(id)} title={canSlip(id) ? "Generate Pay Slip" : "Staff record not found for this month"} className="inline-flex items-center gap-1 rounded-lg border border-orange-200 bg-orange-50 px-2 py-1.5 text-[11px] font-bold text-orange-600 transition-colors hover:bg-[#D97757] hover:text-white disabled:cursor-not-allowed disabled:opacity-40 dark:border-orange-900/50 dark:bg-orange-950/20 dark:text-orange-400">
                    <Eye className="h-3 w-3" /> Slip
                </button>
            </div>
        );
    };

    if (!expanded) {
        const head = cn(th, headBg, "!px-2");
        const cell = "px-2 py-2 align-middle";
        return (
            <table className="w-full min-w-[900px] table-fixed border-separate border-spacing-0 text-left text-[12px] leading-tight [&_td]:border-b [&_td]:border-zinc-300 dark:[&_td]:border-zinc-600">
                <colgroup>
                    {["4%", "19%", "15%", "5%", "9%", "9%", "10%", "9%", "9%", "11%"].map((width, i) => <col key={i} style={{ width }} />)}
                </colgroup>
                <thead className="sticky top-0 z-20 text-zinc-500 dark:text-zinc-400 [&_th]:border-b [&_th]:border-zinc-200 dark:[&_th]:border-zinc-700">
                    <tr>
                        <th className={head}>#</th>
                        <th className={head}>Employee</th>
                        <th className={head}>Project</th>
                        <th className={cn(head, "text-center")}>Days</th>
                        <th className={cn(head, "text-right")}>Gross</th>
                        <th className={cn(head, "text-right")}>Deductions</th>
                        <th className={cn(head, "text-right")}>Net Pay</th>
                        <th className={cn(head, "text-right")}>Paid</th>
                        <th className={cn(head, "text-center")}>Status</th>
                        <th className={cn(head, "text-center")}>Actions</th>
                    </tr>
                </thead>
                <tbody className="text-zinc-700 dark:text-zinc-300">
                    {records.map((rec, i) => {
                        const u = rec?.salary_user_details ?? {};
                        const isPaid = (rec?.payment_status ?? "").toLowerCase() === "paid";
                        return (
                            <tr key={i} onClick={e => onOpen(e, rec)} title="Click to view all details" className="cursor-pointer bg-white transition-colors hover:bg-blue-50 dark:bg-[#27272A] dark:hover:bg-zinc-800">
                                <td className={cn(cell, "tabular-nums text-zinc-400", isPaid && "shadow-[inset_3px_0_0_#10b981]")}>{i + 1}</td>
                                <td className={cell}>
                                    <button type="button" disabled={!u.employee_id} onClick={() => onHistory(u.employee_id, u.first_name ?? "")} title="View full salary history" className="block max-w-full truncate text-[12.5px] font-bold text-zinc-900 hover:text-[#2563EB] hover:underline dark:text-white">
                                        {u.first_name ?? "—"}
                                    </button>
                                    <p className={cn(sub, "truncate")}>
                                        <span className="font-mono text-[#4A6CF7] dark:text-[#A5B4FC]">{u.employee_id ?? "—"}</span>
                                        {u.designation && <> · {u.designation}</>}
                                    </p>
                                </td>
                                <td className={cell}>
                                    <div className="truncate font-mono text-[11.5px]">{u.project_no || rec?.project_no || rec?.projectNumber || "—"}</div>
                                    <div className={cn(sub, "truncate")}>{u.department ? <DepartmentName name={u.department} /> : "—"}</div>
                                </td>
                                <td className={cn(cell, "text-center tabular-nums")}>{u.working_days ?? "—"}</td>
                                <td className={cn(cell, "text-right font-bold tabular-nums text-emerald-700 dark:text-emerald-400")}>{inr(u.gross_pay)}</td>
                                <td className={cn(cell, "text-right font-bold tabular-nums text-rose-700 dark:text-rose-400")}>{inr(totalDeductionOf(u))}</td>
                                <td className={cn(cell, "bg-amber-50/60 text-right text-[13px] font-extrabold tabular-nums text-zinc-900 dark:bg-amber-950/30 dark:text-white")}>{inr(u.net_pay)}</td>
                                <td className={cn(cell, "text-right tabular-nums")}>
                                    <div className={cn("font-bold", isPaid && "text-emerald-700 dark:text-emerald-400")}>{inr(rec?.payment_amount)}</div>
                                    <p className={sub}>{rec?.payment_date ? day(rec.payment_date) : "—"}</p>
                                </td>
                                <td className={cn(cell, "text-center")}>{status(rec, i)}</td>
                                <td className={cell}>{actions(rec)}</td>
                            </tr>
                        );
                    })}
                </tbody>
                <tfoot className="sticky bottom-0 z-20 text-[12px] font-extrabold tabular-nums text-zinc-800 dark:text-zinc-100 [&_td]:!border-t-2 [&_td]:!border-t-zinc-200 dark:[&_td]:!border-t-zinc-700">
                    <tr>
                        <td colSpan={4} className={cn(cell, headBg)}>Total · {records.length} {records.length === 1 ? "payment" : "payments"}</td>
                        <td className={cn(cell, headBg, "text-right")}>{inr(sum(r => r?.salary_user_details?.gross_pay))}</td>
                        <td className={cn(cell, headBg, "text-right")}>{inr(sum(r => totalDeductionOf(r?.salary_user_details ?? {})))}</td>
                        <td className={cn(cell, headBg, "text-right")}>{inr(sum(r => r?.salary_user_details?.net_pay))}</td>
                        <td className={cn(cell, headBg, "text-right")}>{inr(sum(r => r?.payment_amount))}</td>
                        <td colSpan={2} className={headBg} />
                    </tr>
                </tfoot>
            </table>
        );
    }

    return (
        <table className="w-max min-w-full border-separate border-spacing-0 text-left text-[12px] leading-tight [&_td]:border-b [&_td]:border-zinc-300 dark:[&_td]:border-zinc-600">
            <thead className="sticky top-0 z-20 text-zinc-500 dark:text-zinc-400 [&_th]:border-b [&_th]:border-zinc-200 dark:[&_th]:border-zinc-700">
                <tr>
                    <th rowSpan={2} className={cn(th, headBg, "sticky left-0 z-30 w-[48px] min-w-[48px]")}>#</th>
                    <th rowSpan={2} className={cn(th, headBg, stickyName, "z-30")}>Employee</th>
                    <th rowSpan={2} className={cn(th, headBg)}>Department</th>
                    <th rowSpan={2} className={cn(th, headBg)}>Project</th>
                    <th rowSpan={2} className={cn(th, headBg)}>Tenure</th>
                    <th rowSpan={2} className={cn(th, headBg)}>Bank</th>
                    <th rowSpan={2} className={cn(th, headBg, "text-center")}>Hostel</th>
                    <th colSpan={EARNINGS.length} className={cn(th, groupStart, "bg-emerald-50 text-center text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300")}>Earnings</th>
                    <th colSpan={DEDUCTIONS.length} className={cn(th, groupStart, "bg-rose-50 text-center text-rose-700 dark:bg-rose-950 dark:text-rose-300")}>Deductions</th>
                    <th rowSpan={2} className={cn(th, groupStart, "bg-amber-50 text-right text-amber-800 dark:bg-amber-950 dark:text-amber-300")}>Net Pay</th>
                    <th colSpan={4} className={cn(th, groupStart, "bg-blue-50 text-center text-blue-700 dark:bg-blue-950 dark:text-blue-300")}>Payment</th>
                    <th rowSpan={2} className={cn(th, groupStart, headBg)}>Notes</th>
                    <th rowSpan={2} className={cn(th, headBg, "text-center")}>Actions</th>
                </tr>
                <tr>
                    {AMOUNTS.map((a, i) => (
                        <th key={`${a.tone}-${a.label}`} className={cn(th, a.plain ? "text-center" : "text-right", (i === 0 || i === EARNINGS.length) && groupStart,
                            a.tone === "earn" ? "bg-emerald-50 dark:bg-emerald-950" : "bg-rose-50 dark:bg-rose-950")}>
                            {a.label}
                        </th>
                    ))}
                    <th className={cn(th, groupStart, "bg-blue-50 text-right dark:bg-blue-950")}>Commit</th>
                    <th className={cn(th, "bg-blue-50 text-right dark:bg-blue-950")}>Paid</th>
                    <th className={cn(th, "bg-blue-50 text-center dark:bg-blue-950")}>Status</th>
                    <th className={cn(th, "bg-blue-50 dark:bg-blue-950")}>BMR</th>
                </tr>
            </thead>

            <tbody className="text-zinc-700 dark:text-zinc-300">
                {records.map((rec, i) => {
                    const u = rec?.salary_user_details ?? {};
                    const isPaid = (rec?.payment_status ?? "").toLowerCase() === "paid";
                    // Sticky cells need their own solid background so scrolled columns do not show through
                    const stickyBg = "bg-white group-hover:bg-blue-50 dark:bg-[#27272A] dark:group-hover:bg-zinc-800";
                    return (
                        <tr key={i} onClick={e => onOpen(e, rec)} title="Click to view all details" className="group cursor-pointer bg-white transition-colors hover:bg-blue-50 dark:bg-[#27272A] dark:hover:bg-zinc-800">
                            <td className={cn(td, stickyBg, "sticky left-0 z-10 w-[48px] min-w-[48px] tabular-nums text-zinc-400", isPaid && "shadow-[inset_3px_0_0_#10b981]")}>{i + 1}</td>
                            <td className={cn(td, stickyBg, stickyName, "z-10")}>
                                <button type="button" disabled={!u.employee_id} onClick={() => onHistory(u.employee_id, u.first_name ?? "")} title="View full salary history" className="block max-w-[200px] truncate text-[12.5px] font-bold text-zinc-900 hover:text-[#2563EB] hover:underline dark:text-white">
                                    {u.first_name ?? "—"}
                                </button>
                                <p className={cn(sub, "max-w-[200px] truncate")}>
                                    <span className="font-mono text-[#4A6CF7] dark:text-[#A5B4FC]">{u.employee_id ?? "—"}</span>
                                    {u.designation && <> · {u.designation}</>}
                                </p>
                            </td>
                            <td className={td}>
                                <div className="max-w-[220px] truncate">{u.department ? <DepartmentName name={u.department} /> : "—"}</div>
                                <p className={cn(sub, "max-w-[220px] truncate")}>{u.email_id || "—"}</p>
                            </td>
                            <td className={td}>
                                <div className="font-mono text-[11.5px]">{u.project_no || rec?.project_no || rec?.projectNumber || "—"}</div>
                                <p className={sub}>{u.scheme || "—"}</p>
                            </td>
                            <td className={td}>
                                <div>{day(u.joining_date)}</div>
                                <p className={sub}>to {day(u.term_completion_date)}</p>
                            </td>
                            <td className={td}>
                                <div className="font-mono text-[11.5px]">{u.bank_account_number || "—"}</div>
                                <p className={cn(sub, "font-mono")}>{u.ifsc_code || "—"}</p>
                            </td>
                            <td className={cn(td, "text-center")}>{u.hostel ?? "—"}</td>

                            {AMOUNTS.map((a, j) => {
                                const value = a.value(u);
                                const isZero = !a.plain && !Number(value);
                                return (
                                    <td key={`${a.tone}-${a.label}`} className={cn(td, "tabular-nums", a.plain ? "text-center" : "text-right", (j === 0 || j === EARNINGS.length) && groupStart,
                                        a.strong && "font-bold",
                                        a.strong && (a.tone === "earn" ? "bg-emerald-50/60 text-emerald-800 dark:bg-emerald-950/30 dark:text-emerald-300" : "bg-rose-50/60 text-rose-800 dark:bg-rose-950/30 dark:text-rose-300"),
                                        isZero && "!font-normal !text-zinc-300 dark:!text-zinc-600")}>
                                        {a.plain ? String(value ?? "—") : isZero ? "–" : inr(value)}
                                        {a.sub?.(u) && <p className={sub}>{a.sub(u)}</p>}
                                    </td>
                                );
                            })}

                            <td className={cn(td, groupStart, "bg-amber-50/60 text-right text-[13px] font-extrabold tabular-nums text-zinc-900 dark:bg-amber-950/30 dark:text-white")}>{inr(u.net_pay)}</td>

                            <td className={cn(td, groupStart, "text-right tabular-nums")}>{inr(rec?.commitAmount)}</td>
                            <td className={cn(td, "text-right tabular-nums")}>
                                <div className={cn("font-bold", isPaid && "text-emerald-700 dark:text-emerald-400")}>{inr(rec?.payment_amount)}</div>
                                <p className={sub}>{rec?.payment_date ? day(rec.payment_date) : "—"}</p>
                                {rec?.payment_particular && <p className={cn(sub, "ml-auto max-w-[180px] truncate")} title={rec.payment_particular}>{rec.payment_particular}</p>}
                            </td>
                            <td className={cn(td, "text-center")}>{status(rec, i)}</td>
                            <td className={td}>
                                <div className="font-semibold">{rec?.bmr || "—"}</div>
                                <p className={cn(sub, "font-mono")}>{rec?.frapAppId || "—"}</p>
                            </td>

                            <td className={cn(td, groupStart)}>
                                <div className="max-w-[200px] truncate" title={u.comment}>{u.comment || <span className="text-zinc-300 dark:text-zinc-600">–</span>}</div>
                                {u.remarks && <p className={cn(sub, "max-w-[200px] truncate")} title={u.remarks}>{u.remarks}</p>}
                            </td>
                            <td className={cn(td, "text-center")}>{actions(rec)}</td>
                        </tr>
                    );
                })}
            </tbody>

            <tfoot className="sticky bottom-0 z-20 text-[12px] font-extrabold tabular-nums text-zinc-800 dark:text-zinc-100 [&_td]:!border-t-2 [&_td]:!border-t-zinc-200 dark:[&_td]:!border-t-zinc-700">
                <tr>
                    <td className={cn(td, headBg, "sticky left-0 z-30")} />
                    <td className={cn(td, headBg, stickyName, "z-30")}>Total · {records.length} {records.length === 1 ? "payment" : "payments"}</td>
                    <td colSpan={5} className={headBg} />
                    {AMOUNTS.map((a, j) => (
                        <td key={`${a.tone}-${a.label}`} className={cn(td, headBg, "text-right", (j === 0 || j === EARNINGS.length) && groupStart)}>
                            {summed(a) ? inr(sum(r => a.value(r?.salary_user_details ?? {}))) : ""}
                        </td>
                    ))}
                    <td className={cn(td, headBg, groupStart, "text-right")}>{inr(sum(r => r?.salary_user_details?.net_pay))}</td>
                    <td className={cn(td, headBg, groupStart, "text-right")}>{inr(sum(r => r?.commitAmount))}</td>
                    <td className={cn(td, headBg, "text-right")}>{inr(sum(r => r?.payment_amount))}</td>
                    <td colSpan={4} className={headBg} />
                </tr>
            </tfoot>
        </table>
    );
};

export default SalaryProcessedTable;
