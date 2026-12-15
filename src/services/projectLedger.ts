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
    /** Balances brought into the year; null when every year is shown. */
    opening: { commit: number; payment: number } | null;
    totals: LedgerTotals;
}

/** The heads for one financial year ("2026-2027"), or for every year with "". */
export function projectLedgerFor(heads: LedgerHead[], financialYear: string): { heads: ProjectLedgerHead[]; totals: LedgerTotals } {
    const start = financialYear ? `${financialYear.slice(0, 4)}-04-01` : '';
    const end = financialYear ? `${financialYear.slice(5)}-03-31` : '9999-12-31';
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
        const rows = head.rows.filter((r) => day(r) >= start && day(r) <= end).map((r) => {
            add(r);
            if (!isVoidRow(r)) {
                if (r.transactionType === 'LOAN') totals.loan += n(r.fundReceivedAmount);
                else if (r.transactionType === 'LOAN_SETTLEMENT') totals.settled -= n(r.fundReceivedAmount);
                else totals.fund += n(r.fundReceivedAmount);
                totals.committed += n(r.commitAmount);
                totals.paid += n(r.paymentAmount);
            }
            // Accounts' own balances for the whole ledger; within a year they run on from the opening
            return start ? { ...r, commitableBalance: commit, paymentBalance: payment } : r;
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
    /** Received from the loan less committed, after this row. */
    commitable: number;
    /** Received from the loan less paid, after this row. */
    loanLeft: number;
    /** A payment against a commitment made before the loan: that commitment's date. */
    earlierCommitDate?: string;
}

export interface LoanHead {
    id: number;
    name: string;
    rows: LoanRow[];
    received: number;
    committed: number;
    paid: number;
    settled: number;
    /**
     * Received less committed. A reduction of a commitment made before the loan is in
     * `committed` but frees no loan money, so it does not raise this.
     */
    commitable: number;
    /** Paid against commitments made before the loan (part of `paid`). */
    paidEarlierCommit: number;
    /** The project's own funds that came in while the loan was open and before its last expense. */
    ownFunds: number;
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
 * Each loan with the commitments and payments made in its heads from the time it was
 * received until it was fully settled (or until now). Accounts does not record which money
 * an entry used, so this is everything spent in those heads while the loan was open.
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
            const head: LoanHead = { id: h.id, name: h.name, rows: [], received: 0, committed: 0, paid: 0, settled: 0, commitable: 0, paidEarlierCommit: 0, ownFunds: 0 };
            let lastExpense = '';
            let loanCommitted = 0;
            for (const r of open) {
                const expense = r.transactionType === 'COMMIT' || r.transactionType === 'PAYMENT';
                if (!expense && !isOwn(r, 'LOAN') && !isOwn(r, 'LOAN_SETTLEMENT')) continue;
                const row: LoanRow = { ...r, commitable: 0, loanLeft: 0 };
                if (!isVoidRow(r)) {
                    if (expense) lastExpense = at(r);
                    if (r.transactionType === 'LOAN') head.received += n(r.fundReceivedAmount);
                    if (r.transactionType === 'LOAN_SETTLEMENT') head.settled -= n(r.fundReceivedAmount);
                    head.committed += n(r.commitAmount);
                    if (r.transactionType === 'COMMIT') {
                        const reduced = n(r.commitAmount) < 0 ? commits.get(String(r.refDetails || '').trim()) : undefined;
                        // Accounts does not always name the commitment reduced; taking off more than
                        // was committed during the loan can only be from an earlier one
                        if (!(reduced && at(reduced) < from)) loanCommitted = Math.max(0, loanCommitted + n(r.commitAmount));
                    }
                    head.paid += n(r.paymentAmount);
                    const commit = r.transactionType === 'PAYMENT' ? commits.get(String(r.refDetails || '').trim()) : undefined;
                    if (commit && at(commit) < from) {
                        head.paidEarlierCommit += n(r.paymentAmount);
                        row.earlierCommitDate = commit.transactionDate || undefined;
                    }
                }
                row.commitable = head.received - loanCommitted;
                row.loanLeft = head.received - head.paid;
                head.rows.push(row);
            }
            head.commitable = head.received - loanCommitted;
            head.ownFunds = open
                .filter((r) => r.transactionType === 'FUND_RECEIVED' && !isVoidRow(r) && at(r) < lastExpense)
                .reduce((s, r) => s + n(r.fundReceivedAmount), 0);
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
