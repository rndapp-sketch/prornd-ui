import React, { useMemo, useState } from "react";
import { CheckCircle2, ChevronDown, ChevronRight } from "lucide-react";
import { ToWords } from "to-words";
import type { LedgerRow } from "@/utils/decommitCalc";

const inr = (n: number) =>
    `₹${n.toLocaleString("en-IN", { minimumFractionDigits: Number.isInteger(n) ? 0 : 2, maximumFractionDigits: 2 })}`;

const toWords = new ToWords({ localeCode: "en-IN", converterOptions: { currency: true, ignoreDecimal: true } });

const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const monthRe = new RegExp(`\\b(${MONTHS.join("|")})\\s+(\\d{4})\\b`, "i");

/** "Salary payment for NAME (CODE) - July 2026" -> employee + month. Falls back to the payment date / "Other". */
function classify(p: LedgerRow) {
    const text = String(p.particulars || "");
    const emp = text.match(/\bfor\s+(.+?)\s*\(([^)]+)\)/i);
    const employee = emp ? { key: emp[2].trim().toUpperCase(), name: emp[1].trim() } : { key: "OTHER", name: "Other / unnamed" };
    const m = text.match(monthRe);
    let sortKey = "9999-99";
    let label = "Unspecified";
    if (m) {
        const idx = MONTHS.findIndex((x) => x.toLowerCase() === m[1].toLowerCase());
        sortKey = `${m[2]}-${String(idx + 1).padStart(2, "0")}`;
        label = `${MONTHS[idx]} ${m[2]}`;
    } else if (p.transactionDate) {
        const d = new Date(p.transactionDate);
        if (!isNaN(d.getTime())) {
            sortKey = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
            label = `${MONTHS[d.getMonth()]} ${d.getFullYear()}`;
        }
    }
    return { employee, sortKey, label };
}

const titleCase = (s: string) => s.toLowerCase().replace(/\b\w/g, (c) => c.toUpperCase());

/**
 * Month-wise and employee-wise split of the payments made against one commitment, for commitments
 * booked as a single lump sum for several people.
 */
export default function PaymentBreakdown({
    payments,
    heading = "Payments",
    decommitByEmployee,
}: {
    payments: LedgerRow[];
    heading?: string;
    /** Amount that can be decommitted per employee code (upper-case). Only employees listed get the figure. */
    decommitByEmployee?: Record<string, number>;
}) {
    const [open, setOpen] = useState<Set<string>>(new Set());
    const toggle = (k: string) => setOpen((prev) => { const n = new Set(prev); n.has(k) ? n.delete(k) : n.add(k); return n; });
    const data = useMemo(() => {
        const months = new Map<string, { label: string; count: number; total: number; items: LedgerRow[] }>();
        const emps = new Map<string, { code: string; name: string; count: number; total: number; items: LedgerRow[] }>();
        const statuses = new Set<string>();
        let grand = 0;
        for (const p of payments) {
            const amt = Number(p.paymentAmount) || 0;
            const c = classify(p);
            grand += amt;
            statuses.add(String(p.status || "-").toUpperCase());
            const mo = months.get(c.sortKey) ?? { label: c.label, count: 0, total: 0, items: [] };
            mo.count++; mo.total += amt; mo.items.push(p); months.set(c.sortKey, mo);
            const em = emps.get(c.employee.key) ?? { code: c.employee.key, name: titleCase(c.employee.name), count: 0, total: 0, items: [] };
            em.count++; em.total += amt; em.items.push(p); emps.set(c.employee.key, em);
        }
        return {
            grand,
            statuses: [...statuses],
            months: [...months.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([, v]) => v),
            emps: [...emps.values()].sort((a, b) => a.name.localeCompare(b.name)),
        };
    }, [payments]);

    if (payments.length === 0) return null;
    const { grand, statuses, months, emps } = data;
    const statusText = statuses.length === 1 ? `All ${statuses[0]}` : statuses.join(" / ");
    const reconciled = Math.abs(months.reduce((s, m) => s + m.total, 0) - grand) < 0.01 && Math.abs(emps.reduce((s, e) => s + e.total, 0) - grand) < 0.01;
    const fmtDate = (d?: string) => (d ? new Date(d).toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" }) : "-");
    const statusCls = (st?: string) => {
        const v = String(st || "").toUpperCase();
        if (v === "PAID") return "bg-emerald-100 text-emerald-700 dark:bg-emerald-900/30 dark:text-emerald-300";
        if (v === "PENDING") return "bg-amber-100 text-amber-700 dark:bg-amber-900/30 dark:text-amber-300";
        return "bg-zinc-100 text-zinc-600 dark:bg-zinc-800 dark:text-zinc-300";
    };

    const renderGroup = (prefix: string, label: string, g: { count: number; total: number; items: LedgerRow[] }, decommit?: number) => {
        const k = `${prefix}:${label}`;
        const isOpen = open.has(k);
        const pct = grand > 0 ? Math.min(100, (g.total / grand) * 100) : 0;
        return (
            <div key={k} className={`rounded-lg border transition-colors ${isOpen ? "border-[#D97757]/50 bg-[#D97757]/[0.04]" : "border-zinc-200 dark:border-zinc-700 hover:border-zinc-300 dark:hover:border-zinc-600"}`}>
                <button type="button" onClick={() => toggle(k)} className="w-full px-3 py-2 text-left">
                    <div className="flex items-center justify-between gap-3">
                        <span className="flex min-w-0 items-center gap-1.5 text-sm font-semibold text-zinc-900 dark:text-zinc-100">
                            {isOpen ? <ChevronDown className="h-4 w-4 shrink-0 text-[#D97757]" /> : <ChevronRight className="h-4 w-4 shrink-0 text-zinc-400" />}
                            <span className="truncate">{label}</span>
                            <span className="shrink-0 rounded-full bg-zinc-100 dark:bg-zinc-800 px-1.5 py-0.5 text-[10px] font-bold text-zinc-500">{g.count}</span>
                        </span>
                        <span className="shrink-0 text-sm font-extrabold tabular-nums text-zinc-900 dark:text-zinc-100">{inr(g.total)}</span>
                    </div>
                    {decommit !== undefined && (
                        <p className="mt-1 flex items-center justify-between rounded-md bg-emerald-50 dark:bg-emerald-900/20 px-2 py-1 text-[11px] font-semibold text-emerald-700 dark:text-emerald-300">
                            <span>Can decommit</span>
                            <span className="tabular-nums">{inr(decommit)}</span>
                        </p>
                    )}
                    <div className="mt-1.5 flex items-center gap-2">
                        <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-zinc-100 dark:bg-zinc-800">
                            <div className="h-full rounded-full bg-[#D97757]" style={{ width: `${pct}%` }} />
                        </div>
                        <span className="w-10 text-right text-[10px] font-semibold tabular-nums text-zinc-500">{pct.toFixed(0)}%</span>
                    </div>
                </button>
                {isOpen && (
                    <ul className="max-h-60 overflow-y-auto divide-y divide-zinc-200/70 dark:divide-zinc-700/70 border-t border-zinc-200 dark:border-zinc-700 px-3">
                        {g.items.map((p) => (
                            <li key={String(p.transactionId)} className="flex items-start justify-between gap-3 py-2 text-xs">
                                <div className="min-w-0">
                                    <p className="flex flex-wrap items-center gap-1.5">
                                        <span className="rounded bg-zinc-100 dark:bg-zinc-800 px-1.5 py-0.5 font-mono font-bold text-zinc-700 dark:text-zinc-200">TID {String(p.transactionId)}</span>
                                        <span className="text-zinc-500">{fmtDate(p.transactionDate)}</span>
                                        <span className={`rounded-full px-1.5 py-0.5 text-[10px] font-bold ${statusCls(p.status)}`}>{p.status || "-"}</span>
                                    </p>
                                    <p className="mt-0.5 break-words text-zinc-600 dark:text-zinc-300">{p.particulars}</p>
                                </div>
                                <span className="shrink-0 font-bold tabular-nums text-zinc-900 dark:text-zinc-100">{inr(Number(p.paymentAmount) || 0)}</span>
                            </li>
                        ))}
                    </ul>
                )}
            </div>
        );
    };

    let words = "";
    try { words = toWords.convert(Math.round(grand)); } catch { /* ignore */ }

    const sectionTitle = "mb-2 text-[11px] font-bold uppercase tracking-wider text-zinc-500";

    return (
        <div className="space-y-4 rounded-xl border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 p-4 shadow-sm">
            <div className="flex flex-wrap items-end justify-between gap-3 rounded-lg bg-gradient-to-br from-[#D97757]/15 to-[#D97757]/5 px-4 py-3">
                <div>
                    <p className="text-[10px] font-bold uppercase tracking-wider text-[#B85C3C] dark:text-[#E8A48C]">Total {heading}</p>
                    <p className="text-3xl font-extrabold tabular-nums text-zinc-900 dark:text-zinc-100">{inr(grand)}</p>
                    {words && <p className="mt-0.5 text-[11px] text-zinc-600 dark:text-zinc-300">{words}</p>}
                </div>
                <div className="flex gap-2 text-xs">
                    <span className="rounded-full bg-white/80 dark:bg-zinc-800 px-2.5 py-1 font-bold text-zinc-700 dark:text-zinc-200">{payments.length} transactions</span>
                    <span className="rounded-full bg-white/80 dark:bg-zinc-800 px-2.5 py-1 font-bold text-zinc-700 dark:text-zinc-200">{statusText}</span>
                </div>
            </div>

            <div className="grid gap-4 md:grid-cols-2">
                <div>
                    <p className={sectionTitle}>Month-wise summary</p>
                    <div className="max-h-[320px] space-y-2 overflow-y-auto pr-1">{months.map((m) => renderGroup("m", m.label, m))}</div>
                </div>
                <div>
                    <p className={sectionTitle}>Employee-wise summary</p>
                    <div className="max-h-[320px] space-y-2 overflow-y-auto pr-1">{emps.map((e) => renderGroup("e", e.name, e, decommitByEmployee?.[e.code]))}</div>
                </div>
            </div>

            {reconciled && (
                <p className="flex items-center gap-1.5 rounded-lg bg-emerald-50 dark:bg-emerald-900/20 px-3 py-2 text-xs font-medium text-emerald-700 dark:text-emerald-300">
                    <CheckCircle2 className="h-4 w-4" /> Verified · monthly and employee-wise totals reconcile to {inr(grand)}.
                </p>
            )}
        </div>
    );
}
