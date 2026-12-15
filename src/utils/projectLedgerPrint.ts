import { isVoidRow } from "@/services/ucLedger";
import type { LedgerHead, LedgerRow, LoanHead, LoanLedger, projectLedgerFor } from "@/services/projectLedger";
import { VOID_NOTE, amountCell, esc, fmtDate, inr, ledgerPage, num, toCsv, totalsStrip, txnLabel } from "@/utils/ucLedgerPrint";

interface ReportDoc {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    doc: Record<string, any>;
    deptName?: string;
}

const SOURCE = "Accounts Section (commit and payment transactions)";

const fmtDateTime = (v?: string | null) =>
    v ? new Date(v).toLocaleString("en-IN", { day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit", hour12: true }) : "-";

/** Date, type, particulars and reference: the first four cells of every ledger row. */
const leadCells = (r: LedgerRow, extra = "") => `
            <td class="nowrap">${fmtDate(r.transactionDate)}</td>
            <td>${esc(txnLabel(r))}</td>
            <td>${esc(r.particulars || "")}${r.frapAppId ? `<div class="sub">${esc(r.frapAppId)}</div>` : ""}${extra}</td>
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

const periodOf = (financialYear: string) => (financialYear ? `FY ${financialYear}` : "All years");

export function generateProjectLedgerHtml({ doc, deptName, financialYear, ledger }: ReportDoc & { financialYear: string; ledger: ProjectLedger }): string {
    const t = ledger.totals;
    const hasLoan = t.loan !== 0 || t.settled !== 0;
    const heads = ledger.heads.map((h) => headBlock(h, `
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
            ${h.opening ? `<tr><td colspan="6"><b>Opening balance</b></td><td class="num">${inr(h.opening.commit)}</td><td></td><td class="num strong">${inr(h.opening.payment)}</td><td></td></tr>` : ""}
            ${h.rows.map((r) => `<tr class="${isVoidRow(r) ? "void" : ""}">${leadCells(r)}
            <td class="num">${amountCell(r.fundReceivedAmount)}</td>
            <td class="num">${amountCell(r.commitAmount)}</td>
            <td class="num">${inr(r.commitableBalance)}</td>
            <td class="num">${amountCell(r.paymentAmount)}</td>
            <td class="num strong">${inr(r.paymentBalance)}</td>
            <td class="status">${esc(r.status || "")}</td></tr>`).join("")}
        </tbody>
        <tfoot><tr>
            <td colspan="4" class="num">Total — ${esc(h.name)}</td>
            <td class="num">${inr(h.totals.fund + h.totals.loan - h.totals.settled)}</td>
            <td class="num">${inr(h.totals.committed)}</td>
            <td class="num">${inr(h.totals.availableCommit)}</td>
            <td class="num">${inr(h.totals.paid)}</td>
            <td class="num">${inr(h.totals.availablePayment)}</td>
            <td></td>
        </tr></tfoot>
    </table>`)).join("");

    return ledgerPage({
        doc, deptName,
        title: "PROJECT LEDGER",
        period: periodOf(financialYear),
        source: SOURCE,
        body: `${failedHeads(ledger.heads)}
    ${totalsStrip([
        ["Fund Received", t.fund],
        ...(hasLoan ? [["Loan Received", t.loan], ["Loan Settled", t.settled]] as [string, number][] : []),
        ["Committed", t.committed],
        ["Paid", t.paid],
        ["Available to Commit", t.availableCommit],
        ["Available for Payment", t.availablePayment],
    ])}
    ${heads || `<p class="note">No transactions in this period.</p>`}
    ${ledger.heads.some((h) => h.rows.some(isVoidRow)) ? VOID_NOTE : ""}`,
    });
}

export function generateProjectLedgerCsv({ doc, financialYear, ledger }: ReportDoc & { financialYear: string; ledger: ProjectLedger }): string {
    const t = ledger.totals;
    const failed = ledger.heads.filter((h) => h.error);
    const lines: unknown[][] = [
        ["Project Ledger", doc.project_no, doc.project_title],
        ["Period", periodOf(financialYear)],
        ...(failed.length ? [["Heads that could not be read", failed.map((h) => h.name).join(", ")]] : []),
        [],
        ["Account Head", "Date", "Type", "Particulars", "Ref. Details", "BMR", "App ID", "Received", "Committed", "Commitable Balance", "Paid", "Payment Balance", "Status"],
    ];
    ledger.heads.forEach((h) => {
        if (h.opening) lines.push([h.name, "", "Opening Balance", "", "", "", "", "", "", h.opening.commit, "", h.opening.payment, ""]);
        h.rows.forEach((r) => lines.push([
            h.name, r.transactionDate, txnLabel(r), r.particulars, r.refDetails, r.bmr, r.frapAppId,
            r.fundReceivedAmount, r.commitAmount, r.commitableBalance, r.paymentAmount, r.paymentBalance, r.status,
        ]));
    });
    lines.push([], ["Project totals"],
        ["Fund Received", t.fund], ["Loan Received", t.loan], ["Loan Settled", t.settled], ["Committed", t.committed], ["Paid", t.paid],
        ["Available to Commit", t.availableCommit], ["Available for Payment", t.availablePayment]);
    return toCsv(lines);
}

// ---------------------------------------------------------------- loans

const LOAN_STATUS: Record<string, string> = {
    LOAN_APPROVED: "Approved", ACTIVE: "Active", PARTIALLY_SETTLED: "Partially settled", SETTLED: "Settled",
};
const loanStatus = (l: LoanLedger) => LOAN_STATUS[l.status] || l.status || "-";

const loanHeadTable = (h: LoanHead) => `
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
            ${h.opening != null ? `<tr><td colspan="6"><b>Balance before the loan</b></td><td class="num">${inr(h.opening)}</td><td></td><td></td><td></td><td></td></tr>` : ""}
            ${h.rows.map((r) => `<tr class="${isVoidRow(r) ? "void" : ""}">${leadCells(r, r.earlierCommitDate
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
            <td colspan="4" class="num">Total — ${esc(h.name)}</td>
            <td class="num">${inr(h.received + h.otherFunds)}</td>
            <td class="num">${inr(h.committed)}</td>
            <td class="num">${inr(h.commitable)}</td>
            <td class="num">${inr(h.paid)}</td>
            <td class="num">${inr(h.received - h.paid)}</td>
            <td class="num">${inr(h.settled)}</td>
            <td></td>
        </tr></tfoot>
    </table>
    ${h.rows.some((r) => num(r.commitAmount) < 0 && !isVoidRow(r)) ? `<p class="note">A minus amount under Committed is a commitment that was reduced.</p>` : ""}
    ${h.paidEarlierCommit ? `<p class="note">${inr(h.paidEarlierCommit)} of the amount paid was for commitments made before the loan, which are not in the Committed column.</p>` : ""}
    ${h.otherFunds ? `<p class="note">Received includes ${inr(h.otherFunds)} of the project's other funds. Some of these entries may have been met from that, not the loan.</p>` : ""}`;

export function generateLoanLedgerHtml({ doc, deptName, loans, heads }: ReportDoc & { loans: LoanLedger[]; heads: LedgerHead[] }): string {
    const sections = loans.map((l) => `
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
        ${totalsStrip([
            ["Loan Received", l.received],
            ["Committed", l.committed],
            ["Commitable Balance", l.commitable],
            ["Paid", l.paid],
            ["Loan Settled", l.settled],
            ["Loan Outstanding", l.outstanding],
        ])}
        ${l.heads.map((h) => headBlock(h, loanHeadTable(h))).join("")}
    </div>`).join("");
    return ledgerPage({
        doc, deptName,
        title: "LOAN EXPENDITURE",
        period: "From each loan's receipt to its full settlement",
        source: SOURCE,
        body: `${failedHeads(heads)}
    ${loans.length ? `<p class="note">Lists every entry in the loan's heads from the time the loan was entered until its full settlement was entered. Accounts does not record which money an entry used, so entries met from the project's other funds in that time are included too. Commitable Balance is the head's balance in the project ledger, with all its funds and commitments.</p>` : ""}
    ${sections || (heads.some((h) => h.error) ? "" : `<p class="note">This project has no loan in the Accounts ledger.</p>`)}
    ${loans.some((l) => l.heads.some((h) => h.rows.some(isVoidRow))) ? VOID_NOTE : ""}`,
    });
}

export function generateLoanLedgerCsv({ doc, loans, heads }: ReportDoc & { loans: LoanLedger[]; heads: LedgerHead[] }): string {
    const failed = heads.filter((h) => h.error);
    const lines: unknown[][] = [
        ["Loan Expenditure", doc.project_no, doc.project_title],
        ...(failed.length ? [["Heads that could not be read", failed.map((h) => h.name).join(", ")]] : []),
        [],
        ["Loan", "Loan Type", "Loan Status", "Received On", "Fully Settled On", "Loan Received", "Committed", "Commitable Balance", "Paid", "Loan Settled", "Loan Outstanding"],
        ...loans.map((l) => [l.reference, l.loanType, loanStatus(l), fmtDate(l.receivedOn), l.to ? fmtDate(l.settledOn) : "Not yet", l.received, l.committed, l.commitable, l.paid, l.settled, l.outstanding]),
        [],
        ["Loan", "Account Head", "Date", "Type", "Particulars", "Ref. Details", "BMR", "App ID", "Received", "Committed", "Commitable Balance", "Paid", "Loan Less Paid", "Loan Settled", "Status"],
    ];
    loans.forEach((l) => l.heads.forEach((h) => {
        if (h.opening != null) lines.push([l.reference, h.name, "", "Balance before the loan", "", "", "", "", "", "", h.opening]);
        h.rows.forEach((r) => lines.push([
            l.reference, h.name, r.transactionDate, txnLabel(r), r.particulars, r.refDetails, r.bmr, r.frapAppId,
            r.isSettlement ? "" : r.fundReceivedAmount, r.commitAmount, r.commitableBalance, r.paymentAmount, r.loanLeft,
            r.isSettlement ? -num(r.fundReceivedAmount) : "", r.status,
        ]));
    }));
    return toCsv(lines);
}
