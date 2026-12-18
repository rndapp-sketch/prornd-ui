import { withFrappeBase } from "@/utils/frappeUrl";
import { isVoidRow, type UCLedgerRow, type UCLedgerTotals } from "@/services/ucLedger";
import { DEFAULT_VIEW, describeView, isDefaultView, isFiltered, rowTotals, viewTables, type LedgerView, type ShownTable } from "@/utils/ledgerView";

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
    /** Balances brought into the period, when the report covers dates. */
    opening?: { commit: number; payment: number };
    /** Printed period, e.g. "01 Apr 2026 – 31 Mar 2027"; else from financialYear. */
    periodLabel?: string;
    /** Entry types, statuses and order to show; everything in ledger order when not given. */
    view?: LedgerView;
}

export const esc = (v: unknown) =>
    String(v ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);

export const num = (v: unknown) => Number(v) || 0;
export const inr = (v: unknown) =>
    // Rounded first, so a sum a hair below zero is not printed as -0.00
    `₹ ${(Math.round(num(v) * 100) / 100 || 0).toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
export const amountCell = (v: unknown) => (v == null || num(v) === 0 ? "-" : inr(v));
export const fmtDate = (v: unknown) =>
    v ? new Date(String(v)).toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" }) : "-";

export const UC_TXN_LABELS: Record<string, string> = {
    FUND_RECEIVED: "Fund Received",
    FUND_TRANSFER: "Fund Transfer",
    COMMIT: "Commit",
    PAYMENT: "Payment",
    OPENING_BALANCE: "Opening Balance",
    LOAN: "Loan Received",
    LOAN_SETTLEMENT: "Loan Settlement",
};

export const txnLabel = (row: UCLedgerRow) => {
    const label = UC_TXN_LABELS[row.transactionType] || row.transactionType;
    if (row.transactionType === "FUND_TRANSFER") return `${label} (${num(row.fundReceivedAmount) < 0 ? "Out" : "In"})`;
    return label;
};

/** Per-head sums of the rows that move the balance, plus the closing balances. */
export const headSummary = (rows: UCLedgerRow[]) => {
    const live = rows.filter((r) => !isVoidRow(r));
    const last = live[live.length - 1];
    return {
        received: live.filter((r) => r.transactionType !== "OPENING_BALANCE").reduce((s, r) => s + num(r.fundReceivedAmount), 0),
        committed: live.reduce((s, r) => s + num(r.commitAmount), 0),
        paid: live.reduce((s, r) => s + num(r.paymentAmount), 0),
        closing: last ? num(last.paymentBalance ?? last.balance) : 0,
        /** null when Accounts gave none (overhead funds) */
        closingCommit: last?.commitableBalance ?? null,
    };
};

export const ucLedgerYearLabel = (financialYear: string) =>
    financialYear ? `FY ${financialYear}` : "Default view (PFMS: current FY · non-PFMS: all years)";

/** Start of a table's total row: which rows it adds up. */
export const totalLabel = (t: { name: string; rows: unknown[] }, view: LedgerView) =>
    `Total — ${esc(t.name)}${isFiltered(view) ? ` (${t.rows.length} shown)` : ""}`;

/** The account head over the particulars, when all heads are in one list. */
export const headLine = (r: { headName?: string }) => (r.headName ? `<div class="sub"><b>${esc(r.headName)}</b></div>` : "");

/** What a filtered or sorted report shows; nothing for the plain ledger. */
export function viewBlock(view: LedgerView, rows: UCLedgerRow[], withAmounts = true): string {
    if (isDefaultView(view)) return "";
    const d = describeView(view);
    const t = rowTotals(rows.map((r) => ({ ...r, isSettlement: r.transactionType === "LOAN_SETTLEMENT" })));
    const amounts = ([["Received", t.received], ["Committed", t.committed], ["Paid", t.paid], ["Loan settled", t.settled]] as [string, number][])
        .filter(([, v]) => Math.abs(v) >= 0.005).map(([label, v]) => `${label} ${inr(v)}`).join(" · ");
    return `
    <table class="meta">
        <tr><td class="label">Showing</td><td><b>${esc(d.showing)}</b></td><td class="label">Entries</td><td>${rows.length}</td></tr>
        <tr><td class="label">Sorted by</td><td${withAmounts ? "" : ` colspan="3"`}>${esc(d.sortedBy)}</td>${withAmounts ? `<td class="label">Total of these entries</td><td><b>${amounts || "-"}</b></td>` : ""}</tr>
    </table>
    <p class="note">The balance columns show the account head's balance just after each entry${isFiltered(view) ? ", counting the entries not shown here too" : ""}.</p>
    ${isFiltered(view) && !rows.length ? `<p class="note"><b>No entries match this selection.</b></p>` : ""}`;
}

/** Says that the totals strip below it is not limited to the entries shown. */
export const allEntriesNote = (view: LedgerView, what = "Project totals") =>
    isFiltered(view) ? `<p class="note">${what}, all entries:</p>` : "";

export const viewCsvLines = (view: LedgerView): unknown[][] => {
    if (isDefaultView(view)) return [];
    const d = describeView(view);
    return [["Showing", d.showing], ["Sorted by", d.sortedBy]];
};

function headTable(table: ShownTable<UCLedgerHead, UCLedgerRow>, view: LedgerView): string {
    if (table.error) {
        return `<p class="note error">Could not load this head: ${esc(table.error)}</p>`;
    }
    const s = headSummary(table.rows);
    // The balances are the head's own, whichever of its rows are listed
    const closing = table.head && headSummary(table.head.rows);
    const rows = table.rows.map((r) => {
        const isOpening = r.transactionType === "OPENING_BALANCE";
        return `
        <tr class="${isVoidRow(r) ? "void" : ""}">
            <td class="nowrap">${fmtDate(r.transactionDate)}</td>
            <td class="nowrap">${esc(txnLabel(r))}</td>
            <td>${headLine(r)}${esc(r.particulars || "")}${r.frapAppId ? `<div class="sub">${esc(r.frapAppId)}</div>` : ""}</td>
            <td>${esc(r.refDetails || "")}${r.bmr ? `<div class="sub">BMR: ${esc(r.bmr)}</div>` : ""}</td>
            <td class="num">${isOpening ? "-" : amountCell(r.fundReceivedAmount)}</td>
            <td class="num">${amountCell(r.commitAmount)}</td>
            <td class="num">${r.commitableBalance == null ? "-" : inr(r.commitableBalance)}</td>
            <td class="num">${amountCell(r.paymentAmount)}</td>
            <td class="num strong">${inr(r.paymentBalance ?? r.balance)}</td>
            <td class="status">${esc(r.status || "")}</td>
        </tr>`;
    }).join("");

    return `
    <table class="ledger">
        <thead>
            <tr>
                <th style="width:7%">Date</th>
                <th style="width:8%">Type</th>
                <th>Particulars</th>
                <th style="width:12.5%">Ref. / BMR</th>
                <th class="num" style="width:8%">Received</th>
                <th class="num" style="width:8%">Committed</th>
                <th class="num" style="width:8%">Commitable Balance</th>
                <th class="num" style="width:8%">Paid</th>
                <th class="num" style="width:8%">Payment Balance</th>
                <th style="width:7%">Status</th>
            </tr>
        </thead>
        <tbody>
            ${rows || `<tr><td colspan="10" class="empty">No transactions.</td></tr>`}
        </tbody>
        <tfoot>
            <tr>
                <td colspan="4" class="num">${totalLabel(table, view)}</td>
                <td class="num">${inr(s.received)}</td>
                <td class="num">${inr(s.committed)}</td>
                <td class="num">${closing?.closingCommit == null ? "-" : inr(closing.closingCommit)}</td>
                <td class="num">${inr(s.paid)}</td>
                <td class="num">${closing ? inr(closing.closing) : "-"}</td>
                <td></td>
            </tr>
        </tfoot>
    </table>`;
}

/** The totals strip under the project block. */
export const totalsStrip = (cells: [string, number][]) =>
    `<table class="totals"><tr>
                ${cells.map(([label, v]) => `<td style="width:${100 / cells.length}%"><span>${label}</span>${inr(v)}</td>`).join("\n                ")}
           </tr></table>`;

/** The balances a dated report starts from, above its totals. */
export const openingNote = (opening?: { commit: number; payment: number } | null) =>
    opening ? `<p class="note">Opening balance: <b>${inr(opening.commit)}</b> to commit, <b>${inr(opening.payment)}</b> for payment. The totals are for the entries in this period; the balances are as on its last day.</p>` : "";

/** The A4-landscape page every ledger report shares: header, project block, then `body`. */
export function ledgerPage({ doc, deptName, title, period, body, source }: {
    doc: Record<string, any>;
    deptName?: string;
    title: string;
    period: string;
    body: string;
    source: string;
}): string {
    const now = new Date().toLocaleString("en-IN", {
        day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit", hour12: true,
    });
    return withFrappeBase(`<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8" />
<title>${esc(title.charAt(0) + title.slice(1).toLowerCase())} — ${esc(doc.project_no)}</title>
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
    .ledger { font-size: 8.5pt; }
    .ledger th { background: #f7f7f7; text-align: left; font-size: 7.5pt; text-transform: uppercase; }
    /* Headings wrap and long IDs break, so the columns stay inside the page */
    .ledger th.num { white-space: normal; text-align: right; }
    .ledger td { overflow-wrap: anywhere; }
    .ledger td.num, .ledger td.nowrap { overflow-wrap: normal; }
    .ledger thead { display: table-header-group; }
    .ledger tr { page-break-inside: avoid; }
    .ledger tfoot td { font-weight: bold; background: #fafafa; }
    .num { text-align: right; white-space: nowrap; }
    .nowrap { white-space: nowrap; }
    .ledger td.status { font-size: 7.5pt; overflow-wrap: normal; }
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
    <h1>${esc(title)}</h1>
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
            <td class="label">Department / Centre</td><td>${esc(deptName || doc.implementation_department || "-")}</td>
        </tr>
        <tr>
            <td class="label">Funding Agency</td><td>${esc(doc.funding_agency_name || "-")}</td>
            <td class="label">Period</td><td>${esc(period)}</td>
        </tr>
    </table>
    ${body}
    <div class="footer">
        <span>Source: ${esc(source)}</span>
        <span>Printed on: ${now}</span>
    </div>
</div>
</body>
</html>`);
}

export const toCsv = (lines: unknown[][]) => {
    const cell = (v: unknown) => {
        // Accounts' sums carry float noise (-1473867.5999999996)
        const s = String(typeof v === "number" ? Math.round(v * 100) / 100 : v ?? "");
        return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
    };
    return lines.map((l) => l.map(cell).join(",")).join("\n");
};

export const VOID_NOTE = `<p class="note">Struck-through rows are rejected or cancelled — listed for reference, they don't change the balances.</p>`;

/** Printable A4-landscape UC Ledger report. */
export function generateUCLedgerHtml(report: UCLedgerReport): string {
    const { doc, totals, view = DEFAULT_VIEW } = report;
    const tables = viewTables(report.heads, view);
    const anyVoid = tables.some((t) => t.rows.some(isVoidRow));

    const totalsHtml = totals
        ? totalsStrip([
            ["Total Fund Received", totals.totalFundReceived],
            ["Total Committed", totals.totalCommitted],
            ["Total Paid", totals.totalPaid],
            [report.opening ? "Commitable Balance" : "Available to Commit", totals.availableCommitAmount],
            [report.opening ? "Payment Balance" : "Available for Payment", totals.availablePaymentAmount],
        ])
        : `<p class="note error">Project totals could not be loaded${report.totalsError ? `: ${esc(report.totalsError)}` : ""}.</p>`;

    const headsHtml = report.heads.length
        ? tables.map((t) => `<div class="head"><div class="head-title">${esc(t.name)}</div>${headTable(t, view)}</div>`).join("")
        : `<p class="note">No account heads with UC transactions for this project.</p>`;

    return ledgerPage({
        doc,
        deptName: report.deptName,
        title: report.title || "UC LEDGER",
        period: report.periodLabel || ucLedgerYearLabel(report.financialYear),
        body: `${viewBlock(view, tables.flatMap((t) => t.rows))}${openingNote(report.opening)}${allEntriesNote(view)}${totalsHtml}
    ${headsHtml}
    ${anyVoid ? VOID_NOTE : ""}`,
        source: "Accounts Section (UC transactions)",
    });
}

/** The report as CSV (one row per transaction, head in the first column). */
export function generateUCLedgerCsv(report: UCLedgerReport): string {
    const { view = DEFAULT_VIEW } = report;
    const lines: unknown[][] = [
        ["UC Ledger", report.doc.project_no, report.doc.project_title],
        ["Period", report.periodLabel || ucLedgerYearLabel(report.financialYear)],
        ...viewCsvLines(view),
        [],
        ["Account Head", "Date", "Type", "Particulars", "Ref. Details", "BMR", "App ID", "Received", "Committed", "Commitable Balance", "Paid", "Payment Balance", "Status"],
    ];
    for (const table of viewTables(report.heads, view)) {
        for (const r of table.rows) {
            lines.push([
                r.headName ?? table.name, r.transactionDate, txnLabel(r), r.particulars, r.refDetails, r.bmr, r.frapAppId,
                r.transactionType === "OPENING_BALANCE" ? "" : r.fundReceivedAmount, r.commitAmount, r.commitableBalance, r.paymentAmount,
                r.paymentBalance ?? r.balance, r.status,
            ]);
        }
    }
    if (report.totals) {
        const t = report.totals;
        lines.push([], [isFiltered(view) ? "Project totals, all entries" : "Project totals"],
            ["Total Fund Received", t.totalFundReceived], ["Total Committed", t.totalCommitted], ["Total Paid", t.totalPaid],
            ["Available to Commit", t.availableCommitAmount], ["Available for Payment", t.availablePaymentAmount]);
        if (report.opening) lines.push(["Opening Balance to Commit", report.opening.commit], ["Opening Balance for Payment", report.opening.payment]);
    }
    return toCsv(lines);
}
