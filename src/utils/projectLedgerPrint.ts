import { isVoidRow } from "@/services/ucLedger";
import type { LedgerHead, LedgerRow, LoanHead, LoanLedger, LoanRow, projectLedgerFor } from "@/services/projectLedger";
import {
    VOID_NOTE, allEntriesNote, amountCell, esc, fmtDate, headLine, inr, ledgerPage, num, openingNote, toCsv, totalLabel, totalsStrip, txnLabel, viewBlock, viewCsvLines,
} from "@/utils/ucLedgerPrint";
import { DEFAULT_VIEW, isFiltered, rowTotals, viewTables, type LedgerView, type Shown, type ShownTable } from "@/utils/ledgerView";

interface ReportDoc {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    doc: Record<string, any>;
    deptName?: string;
    /** Entry types, statuses and order to show; everything in ledger order when not given. */
    view?: LedgerView;
}

const SOURCE = "Accounts Section (commit and payment transactions)";

const fmtDateTime = (v?: string | null) =>
    v ? new Date(v).toLocaleString("en-IN", { day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit", hour12: true }) : "-";

/** Date, type, particulars and reference: the first four cells of every ledger row. */
const leadCells = (r: Shown<LedgerRow>, extra = "") => `
            <td class="nowrap">${fmtDate(r.transactionDate)}</td>
            <td>${esc(txnLabel(r))}</td>
            <td>${headLine(r)}${esc(r.particulars || "")}${r.frapAppId ? `<div class="sub">${esc(r.frapAppId)}</div>` : ""}${extra}</td>
            <td>${esc(r.refDetails || "")}${r.bmr ? `<div class="sub">BMR: ${esc(r.bmr)}</div>` : ""}</td>`;

const headBlock = (head: { name: string; error?: string }, table: string) =>
    `<div class="head"><div class="head-title">${esc(head.name)}</div>${
        head.error ? `<p class="note error">Could not load this head: ${esc(head.error)}</p>` : table}</div>`;

/** Heads that could not be read, for reports whose figures would silently miss them. */
const failedHeads = (heads: LedgerHead[]) => {
    const failed = heads.filter((h) => h.error);
    return failed.length
        ? `<p class="note error">${failed.length} head(s) could not be read from Accounts (${esc(failed.map((h) => h.name).join(", "))}). Their entries and amounts are missing here.</p>`
        : "";
};

// ---------------------------------------------------------------- whole project ledger

type ProjectLedger = ReturnType<typeof projectLedgerFor>;

/** Balances brought into the period by all heads; null when everything is shown. */
const openingOf = (ledger: ProjectLedger) => {
    const heads = ledger.heads.filter((h) => h.opening);
    return heads.length
        ? { commit: heads.reduce((s, h) => s + h.opening!.commit, 0), payment: heads.reduce((s, h) => s + h.opening!.payment, 0) }
        : null;
};

export function generateProjectLedgerHtml({ doc, deptName, view = DEFAULT_VIEW, periodLabel, ledger }: ReportDoc & { periodLabel: string; ledger: ProjectLedger }): string {
    const t = ledger.totals;
    const opening = openingOf(ledger);
    const hasLoan = t.loan !== 0 || t.settled !== 0;
    const tables = viewTables(ledger.heads, view);
    // Opening balances belong to the whole ledger, not to a selection of entries
    const openings = (h: ProjectLedger["heads"][number] | null) => (isFiltered(view) ? [] : h ? [h] : ledger.heads)
        .flatMap((x) => (x.opening ? [{ name: h ? "" : ` — ${esc(x.name)}`, ...x.opening }] : []));
    const heads = tables.map((table) => {
        const h = table.head;
        const s = rowTotals(table.rows);
        return headBlock(table, `
    <table class="ledger">
        <thead><tr>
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
        </tr></thead>
        <tbody>
            ${openings(h).map((o) => `<tr><td colspan="6"><b>Opening balance</b>${o.name}</td><td class="num">${inr(o.commit)}</td><td></td><td class="num strong">${inr(o.payment)}</td><td></td></tr>`).join("")}
            ${table.rows.map((r) => `<tr class="${isVoidRow(r) ? "void" : ""}">${leadCells(r)}
            <td class="num">${amountCell(r.fundReceivedAmount)}</td>
            <td class="num">${amountCell(r.commitAmount)}</td>
            <td class="num">${inr(r.commitableBalance)}</td>
            <td class="num">${amountCell(r.paymentAmount)}</td>
            <td class="num strong">${inr(r.paymentBalance)}</td>
            <td class="status">${esc(r.status || "")}</td></tr>`).join("")}
        </tbody>
        <tfoot><tr>
            <td colspan="4" class="num">${totalLabel(table, view)}</td>
            <td class="num">${inr(s.received)}</td>
            <td class="num">${inr(s.committed)}</td>
            <td class="num">${h ? inr(h.totals.availableCommit) : "-"}</td>
            <td class="num">${inr(s.paid)}</td>
            <td class="num">${h ? inr(h.totals.availablePayment) : "-"}</td>
            <td></td>
        </tr></tfoot>
    </table>`);
    }).join("");

    return ledgerPage({
        doc, deptName,
        title: "PROJECT LEDGER",
        period: periodLabel,
        source: SOURCE,
        body: `${failedHeads(ledger.heads)}
    ${viewBlock(view, tables.flatMap((x) => x.rows))}${openingNote(opening)}${allEntriesNote(view)}${totalsStrip([
        ["Fund Received", t.fund],
        ...(hasLoan ? [["Loan Received", t.loan], ["Loan Settled", t.settled]] as [string, number][] : []),
        ["Committed", t.committed],
        ["Paid", t.paid],
        [opening ? "Commitable Balance" : "Available to Commit", t.availableCommit],
        [opening ? "Payment Balance" : "Available for Payment", t.availablePayment],
    ])}
    ${heads || (isFiltered(view) ? "" : `<p class="note">No transactions in this period.</p>`)}
    ${tables.some((x) => x.rows.some(isVoidRow)) ? VOID_NOTE : ""}`,
    });
}

export function generateProjectLedgerCsv({ doc, view = DEFAULT_VIEW, periodLabel, ledger }: ReportDoc & { periodLabel: string; ledger: ProjectLedger }): string {
    const t = ledger.totals;
    const failed = ledger.heads.filter((h) => h.error);
    const lines: unknown[][] = [
        ["Project Ledger", doc.project_no, doc.project_title],
        ["Period", periodLabel],
        ...viewCsvLines(view),
        ...(failed.length ? [["Heads that could not be read", failed.map((h) => h.name).join(", ")]] : []),
        [],
        ["Account Head", "Date", "Type", "Particulars", "Ref. Details", "BMR", "App ID", "Received", "Committed", "Commitable Balance", "Paid", "Payment Balance", "Status"],
    ];
    viewTables(ledger.heads, view).forEach((table) => {
        (isFiltered(view) ? [] : table.head ? [table.head] : ledger.heads).forEach((h) => {
            if (h.opening) lines.push([h.name, "", "Opening Balance", "", "", "", "", "", "", h.opening.commit, "", h.opening.payment, ""]);
        });
        table.rows.forEach((r) => lines.push([
            r.headName ?? table.name, r.transactionDate, txnLabel(r), r.particulars, r.refDetails, r.bmr, r.frapAppId,
            r.fundReceivedAmount, r.commitAmount, r.commitableBalance, r.paymentAmount, r.paymentBalance, r.status,
        ]));
    });
    lines.push([], [isFiltered(view) ? "Project totals, all entries" : "Project totals"],
        ["Fund Received", t.fund], ["Loan Received", t.loan], ["Loan Settled", t.settled], ["Committed", t.committed], ["Paid", t.paid],
        ["Available to Commit", t.availableCommit], ["Available for Payment", t.availablePayment]);
    const opening = openingOf(ledger);
    if (opening) lines.push(["Opening Balance to Commit", opening.commit], ["Opening Balance for Payment", opening.payment]);
    return toCsv(lines);
}

// ---------------------------------------------------------------- loans

const LOAN_STATUS: Record<string, string> = {
    LOAN_APPROVED: "Approved", ACTIVE: "Active", PARTIALLY_SETTLED: "Partially settled", SETTLED: "Settled",
};
const loanStatus = (l: LoanLedger) => LOAN_STATUS[l.status] || l.status || "-";

const loanHeadTable = (table: ShownTable<LoanHead, LoanRow>, loan: LoanLedger, view: LedgerView) => {
    const h = table.head;
    const s = rowTotals(table.rows);
    const heads = h ? [h] : loan.heads;
    // Both notes are about the whole loan, not a selection of its entries
    const of = (k: "paidEarlierCommit" | "otherFunds") => (isFiltered(view) ? 0 : heads.reduce((t, x) => t + x[k], 0));
    return `
    <table class="ledger">
        <thead><tr>
            <th style="width:7%">Date</th>
            <th style="width:8%">Type</th>
            <th>Particulars</th>
            <th style="width:12.5%">Ref. / BMR</th>
            <th class="num" style="width:8%">Received</th>
            <th class="num" style="width:8%">Committed</th>
            <th class="num" style="width:8%">Commitable Balance</th>
            <th class="num" style="width:8%">Paid</th>
            <th class="num" style="width:8%">Loan Less Paid</th>
            <th class="num" style="width:8%">Loan Settled</th>
            <th style="width:7%">Status</th>
        </tr></thead>
        <tbody>
            ${(isFiltered(view) ? [] : heads).filter((x) => x.opening != null).map((x) => `<tr><td colspan="6"><b>Balance before the loan</b>${h ? "" : ` — ${esc(x.name)}`}</td><td class="num">${inr(x.opening)}</td><td></td><td></td><td></td><td></td></tr>`).join("")}
            ${table.rows.map((r) => `<tr class="${isVoidRow(r) ? "void" : ""}">${leadCells(r, r.earlierCommitDate
                ? `<div class="sub">For a commitment of ${fmtDate(r.earlierCommitDate)}, before the loan</div>` : "")}
            <td class="num">${r.isSettlement ? "-" : amountCell(r.fundReceivedAmount)}</td>
            <td class="num">${amountCell(r.commitAmount)}</td>
            <td class="num">${inr(r.commitableBalance)}</td>
            <td class="num">${amountCell(r.paymentAmount)}</td>
            <td class="num strong">${inr(r.loanLeft)}</td>
            <td class="num">${r.isSettlement ? amountCell(-num(r.fundReceivedAmount)) : "-"}</td>
            <td class="status">${esc(r.status || "")}</td></tr>`).join("")}
        </tbody>
        <tfoot><tr>
            <td colspan="4" class="num">${totalLabel(table, view)}</td>
            <td class="num">${inr(s.received)}</td>
            <td class="num">${inr(s.committed)}</td>
            <td class="num">${h ? inr(h.commitable) : "-"}</td>
            <td class="num">${inr(s.paid)}</td>
            <td class="num">${h ? inr(h.received - h.paid) : "-"}</td>
            <td class="num">${inr(s.settled)}</td>
            <td></td>
        </tr></tfoot>
    </table>
    ${table.rows.some((r) => num(r.commitAmount) < 0 && !isVoidRow(r)) ? `<p class="note">A minus amount under Committed is a commitment that was reduced.</p>` : ""}
    ${of("paidEarlierCommit") ? `<p class="note">${inr(of("paidEarlierCommit"))} of the amount paid was for commitments made before the loan, which are not in the Committed column.</p>` : ""}
    ${of("otherFunds") ? `<p class="note">Received includes ${inr(of("otherFunds"))} of the project's other funds. Some of these entries may have been met from that, not the loan.</p>` : ""}`;
};

export function generateLoanLedgerHtml({ doc, deptName, view = DEFAULT_VIEW, loans, heads }: ReportDoc & { loans: LoanLedger[]; heads: LedgerHead[] }): string {
    const shown = loans.map((l) => ({ l, tables: viewTables(l.heads, view) }));
    const shownRows = shown.flatMap(({ tables }) => tables.flatMap((t) => t.rows));
    const sections = shown.map(({ l, tables }) => `
    <div class="head">
        <table class="meta">
            <tr>
                <td class="label">Loan</td><td><b>${esc(l.reference)}</b>${l.loanType ? ` (${esc(l.loanType)})` : ""}</td>
                <td class="label">Status</td><td>${esc(loanStatus(l))}${l.pendingSettlement ? ` — a settlement of ${inr(l.pendingSettlement)} is waiting to be confirmed by Accounts` : ""}</td>
            </tr>
            <tr>
                <td class="label">Received on</td><td>${fmtDate(l.receivedOn)} (entered ${fmtDateTime(l.from)})${l.bmr ? `, BMR: ${esc(l.bmr)}` : ""}</td>
                <td class="label">Fully settled on</td><td>${l.to ? `${fmtDate(l.settledOn)} (entered ${fmtDateTime(l.to)})` : "Not yet settled — shown up to now"}</td>
            </tr>
        </table>
        ${allEntriesNote(view, "This loan")}${totalsStrip([
            ["Loan Received", l.received],
            ["Committed", l.committed],
            ["Commitable Balance", l.commitable],
            ["Paid", l.paid],
            ["Loan Settled", l.settled],
            ["Loan Outstanding", l.outstanding],
        ])}
        ${tables.map((t) => headBlock(t, loanHeadTable(t, l, view))).join("")}
        ${isFiltered(view) && shownRows.length && !tables.length ? `<p class="note">No entries of this loan match the selection.</p>` : ""}
    </div>`).join("");
    return ledgerPage({
        doc, deptName,
        title: "LOAN EXPENDITURE",
        period: "From each loan's receipt to its full settlement",
        source: SOURCE,
        body: `${failedHeads(heads)}
    ${loans.length ? `<p class="note">Lists every entry in the loan's heads from the time the loan was entered until its full settlement was entered. Accounts does not record which money an entry used, so entries met from the project's other funds in that time are included too. Commitable Balance is the head's balance in the project ledger, with all its funds and commitments.</p>${viewBlock(view, shownRows, loans.length === 1)}` : ""}
    ${sections || (heads.some((h) => h.error) ? "" : `<p class="note">This project has no loan in the Accounts ledger.</p>`)}
    ${shownRows.some(isVoidRow) ? VOID_NOTE : ""}`,
    });
}

export function generateLoanLedgerCsv({ doc, view = DEFAULT_VIEW, loans, heads }: ReportDoc & { loans: LoanLedger[]; heads: LedgerHead[] }): string {
    const failed = heads.filter((h) => h.error);
    const lines: unknown[][] = [
        ["Loan Expenditure", doc.project_no, doc.project_title],
        ...viewCsvLines(view),
        ...(failed.length ? [["Heads that could not be read", failed.map((h) => h.name).join(", ")]] : []),
        [],
        ["Loan", "Loan Type", "Loan Status", "Received On", "Fully Settled On", "Loan Received", "Committed", "Commitable Balance", "Paid", "Loan Settled", "Loan Outstanding"],
        ...loans.map((l) => [l.reference, l.loanType, loanStatus(l), fmtDate(l.receivedOn), l.to ? fmtDate(l.settledOn) : "Not yet", l.received, l.committed, l.commitable, l.paid, l.settled, l.outstanding]),
        [],
        ["Loan", "Account Head", "Date", "Type", "Particulars", "Ref. Details", "BMR", "App ID", "Received", "Committed", "Commitable Balance", "Paid", "Loan Less Paid", "Loan Settled", "Status"],
    ];
    loans.forEach((l) => viewTables(l.heads, view).forEach((table) => {
        (isFiltered(view) ? [] : table.head ? [table.head] : l.heads).forEach((h) => {
            if (h.opening != null) lines.push([l.reference, h.name, "", "Balance before the loan", "", "", "", "", "", "", h.opening]);
        });
        table.rows.forEach((r) => lines.push([
            l.reference, r.headName ?? table.name, r.transactionDate, txnLabel(r), r.particulars, r.refDetails, r.bmr, r.frapAppId,
            r.isSettlement ? "" : r.fundReceivedAmount, r.commitAmount, r.commitableBalance, r.paymentAmount, r.loanLeft,
            r.isSettlement ? -num(r.fundReceivedAmount) : "", r.status,
        ]));
    }));
    return toCsv(lines);
}
