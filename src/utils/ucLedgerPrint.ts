import { withFrappeBase } from "@/utils/frappeUrl";
import { isVoidRow, type UCLedgerRow, type UCLedgerTotals } from "@/services/ucLedger";

export interface UCLedgerHead {
    id: number;
    name: string;
    rows: UCLedgerRow[];
    error?: string;
}

export interface UCLedgerReport {
    /** The UC Request (its project block is printed in the header) */
    doc: Record<string, any>;
    deptName?: string;
    /** "2026-2027", or empty for the Accounts service's default view */
    financialYear: string;
    totals: UCLedgerTotals | null;
    totalsError?: string;
    heads: UCLedgerHead[];
    /** Heading of the report; "UC LEDGER" when not given. */
    title?: string;
    /** Printed period, e.g. "01 Apr 2026 – 31 Mar 2027"; else from financialYear. */
    periodLabel?: string;
}

const esc = (v: unknown) =>
    String(v ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);

const num = (v: unknown) => Number(v) || 0;
const inr = (v: unknown) =>
    `₹ ${num(v).toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const amountCell = (v: unknown) => (v == null || num(v) === 0 ? "-" : inr(v));
const fmtDate = (v: unknown) =>
    v ? new Date(String(v)).toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" }) : "-";

export const UC_TXN_LABELS: Record<string, string> = {
    FUND_RECEIVED: "Fund Received",
    FUND_TRANSFER: "Fund Transfer",
    COMMIT: "Commit",
    PAYMENT: "Payment",
    OPENING_BALANCE: "Opening Balance",
};

export const txnLabel = (row: UCLedgerRow) => {
    const label = UC_TXN_LABELS[row.transactionType] || row.transactionType;
    if (row.transactionType === "FUND_TRANSFER") return `${label} (${num(row.fundReceivedAmount) < 0 ? "Out" : "In"})`;
    return label;
};

/** Per-head sums of the rows that move the balance, plus the closing balance. */
export const headSummary = (rows: UCLedgerRow[]) => {
    const live = rows.filter((r) => !isVoidRow(r));
    const last = live[live.length - 1];
    return {
        received: live.filter((r) => r.transactionType !== "OPENING_BALANCE").reduce((s, r) => s + num(r.fundReceivedAmount), 0),
        committed: live.reduce((s, r) => s + num(r.commitAmount), 0),
        paid: live.reduce((s, r) => s + num(r.paymentAmount), 0),
        closing: last ? num(last.paymentBalance ?? last.balance) : 0,
    };
};

export const ucLedgerYearLabel = (financialYear: string) =>
    financialYear ? `FY ${financialYear}` : "Default view (PFMS: current FY · non-PFMS: all years)";

function headTable(head: UCLedgerHead): string {
    if (head.error) {
        return `<p class="note error">Could not load this head: ${esc(head.error)}</p>`;
    }
    const s = headSummary(head.rows);
    const rows = head.rows.map((r) => {
        const isOpening = r.transactionType === "OPENING_BALANCE";
        return `
        <tr class="${isVoidRow(r) ? "void" : ""}">
            <td class="nowrap">${fmtDate(r.transactionDate)}</td>
            <td class="nowrap">${esc(txnLabel(r))}</td>
            <td>${esc(r.particulars || "")}${r.frapAppId ? `<div class="sub">${esc(r.frapAppId)}</div>` : ""}</td>
            <td>${esc(r.refDetails || "")}${r.bmr ? `<div class="sub">BMR: ${esc(r.bmr)}</div>` : ""}</td>
            <td class="num">${isOpening ? "-" : amountCell(r.fundReceivedAmount)}</td>
            <td class="num">${amountCell(r.commitAmount)}</td>
            <td class="num">${amountCell(r.paymentAmount)}</td>
            <td class="num strong">${inr(r.paymentBalance ?? r.balance)}</td>
            <td class="nowrap">${esc(r.status || "")}</td>
        </tr>`;
    }).join("");

    return `
    <table class="ledger">
        <thead>
            <tr>
                <th style="width:9%">Date</th>
                <th style="width:11%">Type</th>
                <th>Particulars</th>
                <th style="width:14%">Ref. / BMR</th>
                <th class="num" style="width:10%">Received</th>
                <th class="num" style="width:10%">Committed</th>
                <th class="num" style="width:10%">Paid</th>
                <th class="num" style="width:11%">Balance</th>
                <th style="width:8%">Status</th>
            </tr>
        </thead>
        <tbody>
            ${rows || `<tr><td colspan="9" class="empty">No transactions.</td></tr>`}
        </tbody>
        <tfoot>
            <tr>
                <td colspan="4" class="num">Total — ${esc(head.name)}</td>
                <td class="num">${inr(s.received)}</td>
                <td class="num">${inr(s.committed)}</td>
                <td class="num">${inr(s.paid)}</td>
                <td class="num">${inr(s.closing)}</td>
                <td></td>
            </tr>
        </tfoot>
    </table>`;
}

/** Printable A4-landscape UC Ledger report. */
export function generateUCLedgerHtml(report: UCLedgerReport): string {
    const { doc, totals } = report;
    const now = new Date().toLocaleString("en-IN", {
        day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit", hour12: true,
    });
    const anyVoid = report.heads.some((h) => h.rows.some(isVoidRow));

    const totalsHtml = totals
        ? `<table class="totals"><tr>
                <td><span>Total Fund Received</span>${inr(totals.totalFundReceived)}</td>
                <td><span>Total Committed</span>${inr(totals.totalCommitted)}</td>
                <td><span>Total Paid</span>${inr(totals.totalPaid)}</td>
                <td><span>Available to Commit</span>${inr(totals.availableCommitAmount)}</td>
                <td><span>Available for Payment</span>${inr(totals.availablePaymentAmount)}</td>
           </tr></table>`
        : `<p class="note error">Project totals could not be loaded${report.totalsError ? `: ${esc(report.totalsError)}` : ""}.</p>`;

    const headsHtml = report.heads.length
        ? report.heads.map((h) => `<div class="head"><div class="head-title">${esc(h.name)}</div>${headTable(h)}</div>`).join("")
        : `<p class="note">No account heads with UC transactions for this project.</p>`;

    return withFrappeBase(`<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8" />
<title>${esc(report.title ? report.title.charAt(0) + report.title.slice(1).toLowerCase() : "UC Ledger")} — ${esc(doc.project_no)}</title>
<style>
    * { box-sizing: border-box; margin: 0; padding: 0; }
    body { font-family: "Times New Roman", Times, serif; font-size: 9.5pt; color: #111; background: #ccc; }
    .page { width: 297mm; min-height: 210mm; margin: 20px auto; padding: 10mm 12mm; background: #fff; box-shadow: 0 0 10px rgba(0,0,0,.2); }
    .header { display: flex; align-items: center; gap: 14px; border-bottom: 2px solid #000; padding-bottom: 6px; margin-bottom: 8px; }
    .header img { height: 58px; }
    .header .hi { font-size: 12pt; font-weight: bold; }
    .header .en { font-size: 14pt; font-weight: bold; }
    .header .sub { font-size: 10pt; }
    h1 { font-size: 13pt; text-align: center; margin: 4px 0 8px; letter-spacing: .5px; }
    .meta { width: 100%; border-collapse: collapse; margin-bottom: 8px; }
    .meta td { border: 1px solid #999; padding: 3px 6px; vertical-align: top; }
    .meta td.label { background: #f2f2f2; font-weight: bold; width: 15%; white-space: nowrap; }
    .totals { width: 100%; border-collapse: collapse; margin: 6px 0 10px; }
    .totals td { border: 1px solid #999; padding: 5px 8px; font-weight: bold; font-size: 10.5pt; width: 20%; }
    .totals td span { display: block; font-weight: normal; font-size: 8.5pt; color: #444; }
    .head { margin-top: 10px; page-break-inside: auto; }
    .head-title { font-weight: bold; font-size: 10.5pt; background: #eee; border: 1px solid #999; border-bottom: 0; padding: 4px 6px; }
    .ledger { width: 100%; border-collapse: collapse; }
    .ledger th, .ledger td { border: 1px solid #999; padding: 3px 5px; vertical-align: top; }
    .ledger th { background: #f7f7f7; text-align: left; font-size: 8.5pt; text-transform: uppercase; }
    .ledger thead { display: table-header-group; }
    .ledger tr { page-break-inside: avoid; }
    .ledger tfoot td { font-weight: bold; background: #fafafa; }
    .num { text-align: right; white-space: nowrap; }
    .nowrap { white-space: nowrap; }
    .strong { font-weight: bold; }
    .sub { font-size: 8pt; color: #555; }
    .void td { color: #888; text-decoration: line-through; }
    .void td:last-child { text-decoration: none; }
    .empty { text-align: center; color: #888; font-style: italic; }
    .note { margin: 6px 0; font-size: 9pt; color: #444; }
    .note.error { color: #b00020; }
    .footer { margin-top: 12px; border-top: 1px solid #999; padding-top: 4px; font-size: 8pt; color: #555; display: flex; justify-content: space-between; }
    @page { size: A4 landscape; margin: 8mm; }
    @media print {
        body { background: #fff; }
        .page { width: auto; min-height: 0; margin: 0; padding: 0; box-shadow: none; }
    }
</style>
</head>
<body>
<div class="page">
    <div class="header">
        <img src="__FRAPPE_BASE_URL__/files/IITG_logo.png" alt="" onerror="this.style.display='none'">
        <div>
            <div class="hi">भारतीय प्रौद्योगिकी संस्थान गुवाहाटी</div>
            <div class="en">Indian Institute of Technology Guwahati</div>
            <div class="sub">Research and Development Section</div>
        </div>
    </div>
    <h1>${esc(report.title || "UC LEDGER")}</h1>
    <table class="meta">
        <tr>
            <td class="label">Project No.</td><td>${esc(doc.project_no || "-")}</td>
            ${doc.uc_type
                ? `<td class="label">UC Request</td><td>${esc(doc.name || "-")} (${esc(doc.uc_type)})</td>`
                : `<td class="label">Report</td><td>Project Ledger (all budget heads)</td>`}
        </tr>
        <tr><td class="label">Project Title</td><td colspan="3">${esc(doc.project_title || "-")}</td></tr>
        <tr>
            <td class="label">Principal Investigator</td><td>${esc(doc.principal_investigator_name || "-")}</td>
            <td class="label">Department / Centre</td><td>${esc(report.deptName || doc.implementation_department || "-")}</td>
        </tr>
        <tr>
            <td class="label">Funding Agency</td><td>${esc(doc.funding_agency_name || "-")}</td>
            <td class="label">Period</td><td>${esc(report.periodLabel || ucLedgerYearLabel(report.financialYear))}</td>
        </tr>
    </table>
    ${totalsHtml}
    ${headsHtml}
    ${anyVoid ? `<p class="note">Struck-through rows are rejected or cancelled — listed for reference, they don't change the balances.</p>` : ""}
    <div class="footer">
        <span>Source: Accounts Section (UC transactions)</span>
        <span>Printed on: ${now}</span>
    </div>
</div>
</body>
</html>`);
}

/** The report as CSV (one row per transaction, head in the first column). */
export function generateUCLedgerCsv(report: UCLedgerReport): string {
    const cell = (v: unknown) => {
        const s = String(v ?? "");
        return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
    };
    const lines = [
        ["UC Ledger", report.doc.project_no, report.doc.project_title],
        ["Period", report.periodLabel || ucLedgerYearLabel(report.financialYear)],
        [],
        ["Account Head", "Date", "Type", "Particulars", "Ref. Details", "BMR", "App ID", "Received", "Committed", "Paid", "Balance", "Status"],
    ];
    for (const head of report.heads) {
        for (const r of head.rows) {
            lines.push([
                head.name, r.transactionDate, txnLabel(r), r.particulars, r.refDetails, r.bmr, r.frapAppId,
                r.transactionType === "OPENING_BALANCE" ? "" : r.fundReceivedAmount, r.commitAmount, r.paymentAmount,
                r.paymentBalance ?? r.balance, r.status,
            ]);
        }
    }
    if (report.totals) {
        const t = report.totals;
        lines.push([], ["Project totals"],
            ["Total Fund Received", t.totalFundReceived], ["Total Committed", t.totalCommitted], ["Total Paid", t.totalPaid],
            ["Available to Commit", t.availableCommitAmount], ["Available for Payment", t.availablePaymentAmount]);
    }
    return lines.map((l) => l.map(cell).join(",")).join("\n");
}
