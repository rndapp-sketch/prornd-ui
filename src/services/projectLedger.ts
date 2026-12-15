/**
 * The project's normal ledger (Accounts' commit-payment-transactions, every head) and, from
 * the same rows, what was spent while each loan was open.
 *
 * Unlike the UC ledger these rows include loans: LOAN is money received from a loan and
 * LOAN_SETTLEMENT is its repayment (a negative fundReceivedAmount). Both carry the loan
 * number as transactionId.
 */
import { FRAPPE_BASE_URL } from '@/utils/frappeUrl';
import { isVoidRow, type UCLedgerRow } from '@/services/ucLedger';
import type { DateRange } from '@/utils/ucPeriod';

export interface LedgerRow extends UCLedgerRow {
    /** When Accounts entered it, e.g. "2026-08-31T14:55:32.8"; the ledger's order. */
    recordTime?: string | null;
}

export interface LedgerHead {
    id: number;
    name: string;
    rows: LedgerRow[];
    error?: string;
}

const n = (v: number | null | undefined) => Number(v) || 0;
const day = (r: LedgerRow) => (r.transactionDate || '').slice(0, 10);
const at = (r: LedgerRow) => r.recordTime || r.transactionDate || '';

async function getJson<T>(url: string): Promise<T> {
    const res = await fetch(url, { credentials: 'include' });
    const body = await res.json().catch(() => null);
    if (!res.ok) throw new Error(body?.error || `The server returned ${res.status}`);
    return body as T;
}

/** Every head's rows in ledger order; heads without any are left out. */
export async function fetchProjectLedger(projectNumber: string): Promise<LedgerHead[]> {
    // Every budget head, as on the project's own ledger page: entries can be on heads that
    // are in no sanction
    const res = await getJson<{ data: { id: number | string | null; budget_head: string }[] }>(
        `${FRAPPE_BASE_URL}/api/resource/Budget%20Head?fields=["budget_head","id"]&order_by=id%20asc&limit_page_length=0`,
    );
    const heads = (res.data || []).filter((h) => Number(h.id));
    const results = await Promise.allSettled(heads.map((h) => getJson<LedgerRow[]>(
        `/ledger-api/commit-payment-transactions?${new URLSearchParams({ projectNumber, accountHeadId: String(h.id) })}`,
    )));
    // Nothing could be read (Accounts is down, or does not know the project): one error, not one per head
    const firstFailure = results.find((r): r is PromiseRejectedResult => r.status === 'rejected');
    if (firstFailure && results.every((r) => r.status === 'rejected')) throw firstFailure.reason;
    return heads
        .map((h, i): LedgerHead => {
            const r = results[i];
            const base = { id: Number(h.id), name: h.budget_head };
            if (r.status === 'rejected') return { ...base, rows: [], error: String((r.reason as Error)?.message || r.reason) };
            return { ...base, rows: (Array.isArray(r.value) ? r.value : []).sort((a, b) => at(a).localeCompare(at(b))) };
        })
        .filter((h) => h.error || h.rows.length > 0);
}

// ---------------------------------------------------------------- whole project ledger

export interface LedgerTotals {
    fund: number;
    loan: number;
    settled: number;
    committed: number;
    paid: number;
    /** As on the end of the period. */
    availableCommit: number;
    availablePayment: number;
}

const zero = (): LedgerTotals => ({ fund: 0, loan: 0, settled: 0, committed: 0, paid: 0, availableCommit: 0, availablePayment: 0 });

export interface ProjectLedgerHead extends LedgerHead {
    /** Balances brought into the period; null when everything is shown. */
    opening: { commit: number; payment: number } | null;
    totals: LedgerTotals;
}

/** The heads' entries between two dates, with the balances brought in and as on the end; everything with null. */
export function projectLedgerFor(heads: LedgerHead[], period: DateRange | null): { heads: ProjectLedgerHead[]; totals: LedgerTotals } {
    const start = period?.from || '';
    const end = period?.to || '9999-12-31';
    const out = heads.map((head): ProjectLedgerHead => {
        const totals = zero();
        let commit = 0;
        let payment = 0;
        const add = (r: LedgerRow) => {
            if (isVoidRow(r)) return;
            commit += n(r.fundReceivedAmount) - n(r.commitAmount);
            payment += n(r.fundReceivedAmount) - n(r.paymentAmount);
        };
        if (start) head.rows.filter((r) => day(r) < start).forEach(add);
        const opening = start ? { commit, payment } : null;
        const inPeriod = head.rows.filter((r) => day(r) >= start && day(r) <= end);
        // Accounts enters some receipts after or before their date; between dates, the date decides
        if (period) inPeriod.sort((a, b) => day(a).localeCompare(day(b)) || at(a).localeCompare(at(b)));
        const rows = inPeriod.map((r) => {
            add(r);
            if (!isVoidRow(r)) {
                if (r.transactionType === 'LOAN') totals.loan += n(r.fundReceivedAmount);
                else if (r.transactionType === 'LOAN_SETTLEMENT') totals.settled -= n(r.fundReceivedAmount);
                else totals.fund += n(r.fundReceivedAmount);
                totals.committed += n(r.commitAmount);
                totals.paid += n(r.paymentAmount);
            }
            // Accounts' own balances for the whole ledger; within a period they run on from the opening
            return period ? { ...r, commitableBalance: commit, paymentBalance: payment } : r;
        });
        totals.availableCommit = commit;
        totals.availablePayment = payment;
        return { ...head, rows, opening, totals };
    }).filter((h) => h.error || h.rows.length || (h.opening && (Math.abs(h.opening.commit) >= 0.01 || Math.abs(h.opening.payment) >= 0.01)));
    const totals = zero();
    out.forEach((h) => (Object.keys(totals) as (keyof LedgerTotals)[]).forEach((k) => { totals[k] += h.totals[k]; }));
    return { heads: out, totals };
}

// ---------------------------------------------------------------- loans

export interface LoanRow extends LedgerRow {
    /** Received from the loan less paid, after this row. */
    loanLeft: number;
    /** This loan's own settlement (another loan can share the head) */
    isSettlement: boolean;
    /** A payment against a commitment made before the loan: that commitment's date. */
    earlierCommitDate?: string;
}

export interface LoanHead {
    id: number;
    name: string;
    rows: LoanRow[];
    /** The head's commitable balance when the loan came in; null when it had no entries before. */
    opening: number | null;
    /** Received from the loan */
    received: number;
    /** The project's other funds that came into the head while the loan was open */
    otherFunds: number;
    committed: number;
    paid: number;
    settled: number;
    /** The head's commitable balance after the last row, as Accounts gives it. */
    commitable: number;
    /** Paid against commitments made before the loan (part of `paid`). */
    paidEarlierCommit: number;
}

export interface LoanLedger {
    loanNumber: number;
    /** The Loan Request in Pragati */
    reference: string;
    loanType?: string;
    bmr?: string | null;
    status: string;
    /** When the loan, and the settlement that cleared it, were entered in the ledger. Entries
     * between the two are the loan's expenditure; `to` is null while the loan is open. */
    from: string;
    to: string | null;
    /** The dates Accounts gave them, which can be earlier than the entry */
    receivedOn: string | null;
    settledOn: string | null;
    heads: LoanHead[];
    received: number;
    committed: number;
    paid: number;
    settled: number;
    commitable: number;
    outstanding: number;
    /** Settlements Accounts has not confirmed yet */
    pendingSettlement: number;
}

/**
 * Each loan with every entry in its heads from the time it was received until it was fully
 * settled (or until now). Accounts does not record which money an entry used, so this is
 * everything in those heads while the loan was open. Rows keep Accounts' own commitable
 * balance, so they read the same as in the project ledger.
 */
export function loanLedgers(heads: LedgerHead[]): LoanLedger[] {
    const loans = new Map<number, LedgerRow[]>();
    heads.forEach((h) => h.rows.forEach((r) => {
        if (r.transactionType === 'LOAN' && r.transactionId != null && !isVoidRow(r)) {
            loans.set(r.transactionId, [...(loans.get(r.transactionId) || []), r]);
        }
    }));

    return [...loans.entries()].map(([loanNumber, entries]): LoanLedger => {
        const received = entries.reduce((s, r) => s + n(r.fundReceivedAmount), 0);
        const from = entries.map(at).sort()[0];
        const isOwn = (r: LedgerRow, type: string) => r.transactionType === type && r.transactionId === loanNumber && !isVoidRow(r);
        const settlements = heads.flatMap((h) => h.rows.filter((r) => isOwn(r, 'LOAN_SETTLEMENT')))
            .sort((a, b) => at(a).localeCompare(at(b)));
        let settled = 0;
        let to: string | null = null;
        let settledOn: string | null = null;
        for (const r of settlements) {
            settled -= n(r.fundReceivedAmount);
            if (!to && settled >= received - 0.01) {
                to = at(r);
                settledOn = r.transactionDate;
            }
        }

        const loanHeads = heads.filter((h) => h.rows.some((r) => isOwn(r, 'LOAN'))).map((h): LoanHead => {
            const open = h.rows.filter((r) => at(r) >= from && (!to || at(r) <= to));
            const commits = new Map(h.rows.filter((r) => r.transactionType === 'COMMIT').map((r) => [String(r.transactionId), r]));
            const before = h.rows.filter((r) => at(r) < from);
            const head: LoanHead = {
                id: h.id, name: h.name, rows: [], received: 0, otherFunds: 0, committed: 0, paid: 0, settled: 0, paidEarlierCommit: 0,
                opening: before.length ? n(before[before.length - 1].commitableBalance) : null,
                commitable: n(open[open.length - 1]?.commitableBalance),
            };
            for (const r of open) {
                const row: LoanRow = { ...r, loanLeft: 0, isSettlement: isOwn(r, 'LOAN_SETTLEMENT') };
                if (!isVoidRow(r)) {
                    if (isOwn(r, 'LOAN')) head.received += n(r.fundReceivedAmount);
                    else if (isOwn(r, 'LOAN_SETTLEMENT')) head.settled -= n(r.fundReceivedAmount);
                    else head.otherFunds += n(r.fundReceivedAmount);
                    head.committed += n(r.commitAmount);
                    head.paid += n(r.paymentAmount);
                    const commit = r.transactionType === 'PAYMENT' ? commits.get(String(r.refDetails || '').trim()) : undefined;
                    if (commit && at(commit) < from) {
                        head.paidEarlierCommit += n(r.paymentAmount);
                        row.earlierCommitDate = commit.transactionDate || undefined;
                    }
                }
                row.loanLeft = head.received - head.paid;
                head.rows.push(row);
            }
            return head;
        });
        const sum = (k: 'committed' | 'paid' | 'commitable') => loanHeads.reduce((s, h) => s + h[k], 0);
        return {
            loanNumber, reference: entries[0].refDetails || `Loan ${loanNumber}`, bmr: entries[0].bmr, status: entries[0].status || '',
            from, to, receivedOn: entries[0].transactionDate, settledOn, heads: loanHeads, received, committed: sum('committed'), paid: sum('paid'), settled, commitable: sum('commitable'),
            outstanding: Math.max(0, received - settled), pendingSettlement: 0,
        };
    }).sort((a, b) => a.from.localeCompare(b.from));
}

/** Adds the loan type and any settlement still waiting at Accounts. Both are extra: a failure leaves them out. */
export async function withLoanDetails(projectNumber: string, loans: LoanLedger[]): Promise<LoanLedger[]> {
    if (!loans.length) return loans;
    const details = await getJson<{ loanNumber: number; loanType?: string }[]>(
        `/ledger-api/loan-details/project/${encodeURIComponent(projectNumber)}`,
    ).catch(() => []);
    return Promise.all(loans.map(async (loan) => {
        const settlements = loan.to ? [] : await getJson<{ settlementAmount?: number; settlementStatus?: string }[]>(
            `/ledger-api/loan-settlement/loan/${loan.loanNumber}`,
        ).catch(() => []);
        return {
            ...loan,
            loanType: (Array.isArray(details) ? details : []).find((d) => d.loanNumber === loan.loanNumber)?.loanType,
            pendingSettlement: (Array.isArray(settlements) ? settlements : [])
                .filter((s) => s.settlementStatus === 'PENDING')
                .reduce((t, s) => t + n(s.settlementAmount), 0),
        };
    }));
}
