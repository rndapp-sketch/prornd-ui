import React, { useEffect, useState } from "react";
import { Plus, Trash2, Landmark, Wallet } from "lucide-react";
import { getFileUrl } from "@/utils/fileUtils";
import {
    type QuickFundState,
    type QuickFundTransaction,
    fmt,
    num,
    rowTotal,
    receivedBreakupFromSanction,
    sanctionRowsFromBudget,
    transactionTotalError,
} from "./quickFund";

/**
 * Fund Sanction + Fund Received, filled inside Project Registration when a Consultancy
 * Category E / T project ticks "Is money already recieved". The backend keeps them as
 * draft documents and processes them once the project is approved (see quick_fund.py).
 */

const inputCls =
    "w-full rounded-lg border border-[var(--psd-border)] bg-white dark:bg-zinc-900 px-3 py-2 text-sm text-[var(--psd-heading)] focus:outline-none focus:ring-2 focus:ring-[var(--psd-primary)]/30 disabled:bg-zinc-50 disabled:text-zinc-500 dark:disabled:bg-zinc-800";
const labelCls = "block text-xs font-semibold text-zinc-700 dark:text-zinc-300 mb-1";
const thCls = "px-2 py-2 text-left text-[11px] font-semibold uppercase tracking-wide text-zinc-600 dark:text-zinc-400";
const btnCls =
    "inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-[var(--psd-border)] text-xs font-semibold text-[var(--psd-body)] hover:border-[var(--psd-primary)] hover:text-[var(--psd-primary)] disabled:opacity-50";

const Req = () => <span className="text-red-500 ml-0.5">*</span>;

interface Props {
    value: QuickFundState;
    onChange: (next: QuickFundState) => void;
    budgetRows: any[];
    yearCount: number;
    defaultBankAccount?: string;
    /** Project Registration name, appended to auto-generated letter numbers. */
    projectRef?: string;
    disabled?: boolean;
}

// Same shape as the Fund Sanction form's auto number: "SL-" + 5 random characters (+ "-" + project).
const AUTO_LETTER_NO = /^SL-[A-Z0-9]{5}(-|$)/;

const QuickFundSection: React.FC<Props> = ({ value, onChange, budgetRows, yearCount, defaultBankAccount, projectRef, disabled }) => {
    const { sanction, received } = value;
    const years = Math.max(yearCount, 1);

    const setSanction = (patch: Partial<QuickFundState["sanction"]>) =>
        onChange({ ...value, sanction: { ...sanction, ...patch } });
    const [letterNoMode, setLetterNoMode] = useState<"manual" | "auto">(() =>
        AUTO_LETTER_NO.test(sanction.sanctioned_letter_no) ? "auto" : "manual",
    );
    // Saved drafts load after the first render: pick up their mode once a number arrives.
    useEffect(() => {
        if (AUTO_LETTER_NO.test(sanction.sanctioned_letter_no)) setLetterNoMode("auto");
    }, [value.sanction_name]); // eslint-disable-line react-hooks/exhaustive-deps

    const changeLetterNoMode = (mode: "manual" | "auto") => {
        if (mode === letterNoMode) return;
        setLetterNoMode(mode);
        if (mode === "auto") {
            const rand = Math.random().toString(36).slice(2, 7).toUpperCase().padEnd(5, "0");
            setSanction({ sanctioned_letter_no: `SL-${rand}${projectRef ? `-${projectRef}` : ""}`.slice(0, 140) });
        } else {
            setSanction({ sanctioned_letter_no: "" });
        }
    };

    const setReceived = (patch: Partial<QuickFundState["received"]>) =>
        onChange({ ...value, received: { ...received, ...patch } });

    // Both budget tables are read-only copies of the proposed budget breakup, kept in step with it.
    // The Fund Received Amount follows the breakup total, since the two must match.
    const budgetCopy = sanctionRowsFromBudget(budgetRows, years);
    const budgetSig = JSON.stringify(budgetCopy);

    useEffect(() => {
        if (disabled) return;
        let next = value;
        // Skip the empty budget seen before an existing project finishes loading.
        if (budgetCopy.length > 0) {
            const breakup = receivedBreakupFromSanction(budgetCopy);
            const total = breakup.reduce((s, b) => s + num(b.amount_received), 0);
            if (JSON.stringify(next.sanction.rows) !== budgetSig) {
                next = { ...next, sanction: { ...next.sanction, rows: budgetCopy } };
            }
            if (
                JSON.stringify(next.received.received_amt_breakup) !== JSON.stringify(breakup) ||
                num(next.received.fund_received_amt) !== total
            ) {
                next = { ...next, received: { ...next.received, received_amt_breakup: breakup, fund_received_amt: total } };
            }
        }
        if (!next.received.bank_account && defaultBankAccount) {
            next = { ...next, received: { ...next.received, bank_account: defaultBankAccount } };
        }
        if (next !== value) onChange(next);
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [budgetSig, defaultBankAccount, disabled, value.sanction_name, value.received_name]);

    const sanctionedTotal = sanction.rows.reduce((s, r) => s + rowTotal(r), 0);
    const trxTotal = received.fund_transactions.reduce((s, t) => s + num(t.amount), 0);
    const breakupTotal = received.received_amt_breakup.reduce((s, b) => s + num(b.amount_received), 0);
    const receivedAmt = num(received.fund_received_amt);

    const updateTrx = (i: number, patch: Partial<QuickFundTransaction>) =>
        setReceived({ fund_transactions: received.fund_transactions.map((t, idx) => (idx === i ? { ...t, ...patch } : t)) });

    const mismatch = (a: number, b: number) => Math.abs(a - b) >= 0.01;
    const trxError = transactionTotalError(value);

    return (
        <div className="space-y-5">
            {/* ---------------- Fund Sanction ---------------- */}
            <div className="rounded-xl border border-[var(--psd-border)] overflow-hidden">
                <div className="flex items-center justify-between gap-3 px-4 py-2.5 bg-[#FFF8F1] dark:bg-zinc-800/60 border-b border-[var(--psd-border)]">
                    <h3 className="flex items-center gap-2 text-sm font-bold text-[var(--psd-heading)]">
                        <Landmark className="w-4 h-4 text-[var(--psd-accent)]" />
                        Fund Sanction
                        {value.sanction_name && <span className="text-xs font-normal text-zinc-500">({value.sanction_name})</span>}
                    </h3>
                </div>
                <div className="p-4 space-y-4">
                    <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                        <div>
                            <div className="mb-1 flex items-center justify-between gap-2">
                                <label className={`${labelCls} !mb-0`}>Sanctioned Letter No<Req /></label>
                                <div className="inline-flex shrink-0 overflow-hidden rounded-md border border-[var(--psd-border)]">
                                    {(["manual", "auto"] as const).map((m) => (
                                        <button
                                            key={m}
                                            type="button"
                                            disabled={disabled}
                                            onClick={() => changeLetterNoMode(m)}
                                            className={`px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider disabled:opacity-60 ${
                                                letterNoMode === m ? "bg-[#1E3A8A] text-white" : "bg-transparent text-zinc-500"
                                            }`}
                                        >
                                            {m}
                                        </button>
                                    ))}
                                </div>
                            </div>
                            <input
                                className={inputCls}
                                maxLength={140}
                                value={sanction.sanctioned_letter_no}
                                readOnly={letterNoMode === "auto"}
                                placeholder={letterNoMode === "auto" ? "Auto-generated" : ""}
                                disabled={disabled}
                                onChange={(e) => setSanction({ sanctioned_letter_no: e.target.value.trimStart() })}
                            />
                            <p className="mt-1 text-[11px] text-zinc-500">
                                Must be unique. Enter the letter number if you have one; otherwise choose Auto for a system-generated number.
                            </p>
                        </div>
                        <div>
                            <label className={labelCls}>Sanctioned Letter Date<Req /></label>
                            <input
                                type="date"
                                className={inputCls}
                                value={sanction.sanctioned_letter_date}
                                disabled={disabled}
                                onChange={(e) => setSanction({ sanctioned_letter_date: e.target.value })}
                            />
                        </div>
                        <div>
                            <label className={labelCls}>Total Sanctioned Amount</label>
                            <input className={inputCls} value={fmt(sanctionedTotal)} disabled />
                        </div>
                    </div>

                    <div className="overflow-x-auto rounded-lg border border-[var(--psd-border)]">
                        <table className="w-full text-sm">
                            <thead className="bg-zinc-50 dark:bg-zinc-800/60">
                                <tr>
                                    <th className={thCls}>Budget Head</th>
                                    {Array.from({ length: years }, (_, i) => (
                                        <th key={i} className={thCls}>{years === 1 ? "Amount (₹)" : `Year ${i + 1} (₹)`}</th>
                                    ))}
                                    <th className={thCls}>Total (₹)</th>
                                </tr>
                            </thead>
                            <tbody>
                                {sanction.rows.length === 0 && (
                                    <tr>
                                        <td colSpan={years + 2} className="px-3 py-4 text-center text-xs text-zinc-500">
                                            Fill the proposed budget breakup above — it is copied here as the sanctioned amount.
                                        </td>
                                    </tr>
                                )}
                                {sanction.rows.map((row, i) => (
                                    <tr key={i} className="border-t border-[var(--psd-border)]">
                                        <td className="px-2 py-1.5 font-medium text-[var(--psd-heading)]">{row.account_head}</td>
                                        {Array.from({ length: years }, (_, y) => (
                                            <td key={y} className="px-2 py-1.5">{fmt(num(row.years[y]))}</td>
                                        ))}
                                        <td className="px-2 py-1.5 font-semibold">{fmt(rowTotal(row))}</td>
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    </div>
                </div>
            </div>

            {/* ---------------- Fund Received ---------------- */}
            <div className="rounded-xl border border-[var(--psd-border)] overflow-hidden">
                <div className="flex items-center justify-between gap-3 px-4 py-2.5 bg-[#F0FDF4] dark:bg-zinc-800/60 border-b border-[var(--psd-border)]">
                    <h3 className="flex items-center gap-2 text-sm font-bold text-[var(--psd-heading)]">
                        <Wallet className="w-4 h-4 text-emerald-600" />
                        Fund Received
                        {value.received_name && <span className="text-xs font-normal text-zinc-500">({value.received_name})</span>}
                    </h3>
                </div>
                <div className="p-4 space-y-4">
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                        <div>
                            <label className={labelCls}>Fund Received Amount (₹)<Req /></label>
                            <input className={inputCls} value={fmt(receivedAmt)} disabled />
                            {receivedAmt - sanctionedTotal > 0.01 && (
                                <p className="mt-1 text-xs text-red-600">More than the sanctioned amount ({fmt(sanctionedTotal)}).</p>
                            )}
                        </div>
                        <div>
                            <label className={labelCls}>Bank Account Number / Scheme<Req /></label>
                            <input
                                className={inputCls}
                                value={received.bank_account}
                                disabled={disabled}
                                onChange={(e) => setReceived({ bank_account: e.target.value })}
                            />
                        </div>
                        <div>
                            <label className={labelCls}>GST Invoice Issued</label>
                            <select
                                className={inputCls}
                                value={received.gst_invoice_issued}
                                disabled={disabled}
                                onChange={(e) => setReceived({ gst_invoice_issued: e.target.value })}
                            >
                                <option value="">Select</option>
                                <option value="Yes">Yes</option>
                                <option value="No">No</option>
                            </select>
                        </div>
                        {received.gst_invoice_issued === "Yes" && (
                            <div>
                                <label className={labelCls}>Invoice No<Req /></label>
                                <input
                                    className={inputCls}
                                    value={received.invoice_no}
                                    disabled={disabled}
                                    onChange={(e) => setReceived({ invoice_no: e.target.value })}
                                />
                            </div>
                        )}
                        <div className="md:col-span-2">
                            <label className={labelCls}>Supporting Document</label>
                            {received.document_upload && !received.document_file && (
                                <a
                                    href={getFileUrl(received.document_upload)}
                                    target="_blank"
                                    rel="noreferrer"
                                    className="mb-1 block text-xs text-[var(--psd-primary)] underline"
                                >
                                    View uploaded document
                                </a>
                            )}
                            {!disabled && (
                                <input
                                    type="file"
                                    className="block text-xs"
                                    onChange={(e) => setReceived({ document_file: e.target.files?.[0] || null })}
                                />
                            )}
                        </div>
                    </div>

                    {/* Transaction details */}
                    <div className="space-y-2">
                        <div className="flex items-center justify-between">
                            <p className="text-xs font-bold uppercase tracking-wide text-zinc-600 dark:text-zinc-400">Transaction Details</p>
                            {!disabled && (
                                <button
                                    type="button"
                                    className={btnCls}
                                    onClick={() =>
                                        setReceived({
                                            fund_transactions: [
                                                ...received.fund_transactions,
                                                { transaction_number: "", transaction_date: "", amount: "" },
                                            ],
                                        })
                                    }
                                >
                                    <Plus className="w-3.5 h-3.5" /> Add Transaction
                                </button>
                            )}
                        </div>
                        <div className="overflow-x-auto rounded-lg border border-[var(--psd-border)]">
                            <table className="w-full text-sm">
                                <thead className="bg-zinc-50 dark:bg-zinc-800/60">
                                    <tr>
                                        <th className={thCls}>Transaction No (UTR)<Req /></th>
                                        <th className={thCls}>Date<Req /></th>
                                        <th className={thCls}>Amount (₹)<Req /></th>
                                        <th className={thCls}>Attachment</th>
                                        {!disabled && <th className={thCls} />}
                                    </tr>
                                </thead>
                                <tbody>
                                    {received.fund_transactions.length === 0 && (
                                        <tr>
                                            <td colSpan={5} className="px-3 py-4 text-center text-xs text-zinc-500">No transactions added.</td>
                                        </tr>
                                    )}
                                    {received.fund_transactions.map((t, i) => (
                                        <tr key={i} className="border-t border-[var(--psd-border)]">
                                            <td className="px-2 py-1.5">
                                                <input className={inputCls} value={t.transaction_number} disabled={disabled}
                                                    onChange={(e) => updateTrx(i, { transaction_number: e.target.value })} />
                                            </td>
                                            <td className="px-2 py-1.5">
                                                <input type="date" className={inputCls} value={t.transaction_date} disabled={disabled}
                                                    onChange={(e) => updateTrx(i, { transaction_date: e.target.value })} />
                                            </td>
                                            <td className="px-2 py-1.5">
                                                <input type="number" min={0} className={inputCls} value={t.amount} disabled={disabled}
                                                    onChange={(e) => updateTrx(i, { amount: e.target.value === "" ? "" : Number(e.target.value) })} />
                                            </td>
                                            <td className="px-2 py-1.5">
                                                {t.attachment && !t.file && (
                                                    <a href={getFileUrl(t.attachment)} target="_blank" rel="noreferrer"
                                                        className="block text-xs text-[var(--psd-primary)] underline">View</a>
                                                )}
                                                {!disabled && (
                                                    <input type="file" className="block text-xs"
                                                        onChange={(e) => updateTrx(i, { file: e.target.files?.[0] || null })} />
                                                )}
                                            </td>
                                            {!disabled && (
                                                <td className="px-2 py-1.5">
                                                    <button type="button" className="text-red-500 hover:text-red-700"
                                                        onClick={() => setReceived({ fund_transactions: received.fund_transactions.filter((_, idx) => idx !== i) })}>
                                                        <Trash2 className="w-4 h-4" />
                                                    </button>
                                                </td>
                                            )}
                                        </tr>
                                    ))}
                                </tbody>
                                <tfoot>
                                    <tr className="border-t border-[var(--psd-border)] bg-zinc-50 dark:bg-zinc-800/60">
                                        <td colSpan={2} className="px-2 py-2 text-xs font-semibold">Total</td>
                                        <td className={`px-2 py-2 text-xs font-semibold ${mismatch(trxTotal, receivedAmt) ? "text-red-600" : ""}`}>
                                            {fmt(trxTotal)}
                                        </td>
                                        <td colSpan={disabled ? 1 : 2} />
                                    </tr>
                                </tfoot>
                            </table>
                        </div>
                        {trxError && (
                            <p role="alert" className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs font-medium text-red-700 dark:border-red-900/40 dark:bg-red-950/30 dark:text-red-300">
                                {trxError}
                            </p>
                        )}
                    </div>

                    {/* Received budget breakup */}
                    <div className="space-y-2">
                        <div className="flex items-center justify-between">
                            <p className="text-xs font-bold uppercase tracking-wide text-zinc-600 dark:text-zinc-400">Budget Breakup of the Received Amount</p>
                        </div>
                        <div className="overflow-x-auto rounded-lg border border-[var(--psd-border)]">
                            <table className="w-full text-sm">
                                <thead className="bg-zinc-50 dark:bg-zinc-800/60">
                                    <tr>
                                        <th className={thCls}>Budget Head</th>
                                        <th className={thCls}>Amount Received (₹)</th>
                                    </tr>
                                </thead>
                                <tbody>
                                    {received.received_amt_breakup.map((b, i) => (
                                        <tr key={i} className="border-t border-[var(--psd-border)]">
                                            <td className="px-2 py-1.5 font-medium text-[var(--psd-heading)]">{b.account_head}</td>
                                            <td className="px-2 py-1.5">{fmt(num(b.amount_received))}</td>
                                        </tr>
                                    ))}
                                </tbody>
                                <tfoot>
                                    <tr className="border-t border-[var(--psd-border)] bg-zinc-50 dark:bg-zinc-800/60">
                                        <td className="px-2 py-2 text-xs font-semibold">Total</td>
                                        <td className={`px-2 py-2 text-xs font-semibold ${mismatch(breakupTotal, receivedAmt) ? "text-red-600" : ""}`}>
                                            {fmt(breakupTotal)}
                                        </td>
                                    </tr>
                                </tfoot>
                            </table>
                        </div>
                        {mismatch(breakupTotal, receivedAmt) && (
                            <p className="text-xs text-red-600">The breakup must add up to the Fund Received Amount ({fmt(receivedAmt)}).</p>
                        )}
                    </div>
                </div>
            </div>
        </div>
    );
};

export default QuickFundSection;
