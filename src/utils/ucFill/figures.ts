/**
 * Period figures for a UC, per budget head and in total, worked out in Pragati from the
 * Accounts UC ledger rows (services/ucLedger).
 *
 * Rows are read one financial year at a time, from the project's first FY up to the FY
 * the period ends in. That works the same for PFMS projects (whose default ledger view is
 * only the current FY) and lets any from–to range be calculated until Accounts adds the
 * period endpoints (design Appendix A.1–A.3). Rejected / cancelled rows are left out.
 */
import { fetchUCLedger, financialYearOf, financialYearsSince, isVoidRow, type UCLedgerRow } from '@/services/ucLedger';
import type { GroupMetric } from './types';

export interface HeadRef {
    id: number;
    name: string;
}

export type Metrics = Record<GroupMetric, number> & { cumulative_received: number; cumulative_paid: number; cumulative_committed: number };

export interface HeadFigures extends HeadRef {
    metrics: Metrics;
    /** Rows inside the period, oldest first. */
    rows: UCLedgerRow[];
    /** Every row up to the period end, oldest first (for the receipts list). */
    allRows: UCLedgerRow[];
    error?: string;
}

export interface UCFigures {
    from: string | null;
    to: string;
    heads: HeadFigures[];
    totals: Metrics;
    loadedAt: string;
}

const zero = (): Metrics => ({
    opening: 0, received: 0, transfers_in: 0, transfers_out: 0, available: 0, committed: 0, paid: 0, closing: 0,
    available_commit: 0, cumulative_received: 0, cumulative_paid: 0, cumulative_committed: 0,
});

const n = (v: number | null | undefined) => (typeof v === 'number' && isFinite(v) ? v : 0);
const day = (row: UCLedgerRow) => (row.transactionDate || '').slice(0, 10);
const round2 = (v: number) => Math.round(v * 100) / 100;

export function computeMetrics(rows: UCLedgerRow[], from: string | null, to: string): Metrics {
    const m = zero();
    let cumulativeTransfers = 0;
    for (const row of rows) {
        const d = day(row);
        if (!d || d > to || isVoidRow(row) || row.transactionType === 'OPENING_BALANCE') continue;
        const received = row.transactionType === 'FUND_RECEIVED' ? n(row.fundReceivedAmount) : 0;
        const transfer = row.transactionType === 'FUND_TRANSFER' ? n(row.fundReceivedAmount) : 0;
        const committed = row.transactionType === 'COMMIT' ? n(row.commitAmount) : 0;
        const paid = row.transactionType === 'PAYMENT' ? n(row.paymentAmount) : 0;
        m.cumulative_received += received;
        m.cumulative_paid += paid;
        m.cumulative_committed += committed;
        cumulativeTransfers += transfer;
        if (from && d < from) {
            m.opening += received + transfer - paid;
        } else {
            m.received += received;
            if (transfer > 0) m.transfers_in += transfer; else m.transfers_out += -transfer;
            m.committed += committed;
            m.paid += paid;
        }
    }
    m.available = m.opening + m.received + m.transfers_in - m.transfers_out;
    // As on the period end: "Available for Payment" (closing) and "Available to Commit"
    m.closing = m.available - m.paid;
    m.available_commit = m.cumulative_received + cumulativeTransfers - m.cumulative_committed;
    (Object.keys(m) as (keyof Metrics)[]).forEach((k) => { m[k] = round2(m[k]); });
    return m;
}

export const sumMetrics = (list: Metrics[]): Metrics => {
    const t = zero();
    list.forEach((m) => (Object.keys(t) as (keyof Metrics)[]).forEach((k) => { t[k] += m[k]; }));
    (Object.keys(t) as (keyof Metrics)[]).forEach((k) => { t[k] = round2(t[k]); });
    return t;
};

/** The financial years ("2026-2027") whose rows are needed for a period ending on `to`. */
export const yearsUpTo = (projectStart: string | null | undefined, to: string, from?: string | null) => {
    const last = Number(financialYearOf(new Date(`${to}T00:00:00`)).slice(0, 4));
    // A period can start before the project start date, or before the last five years read without one
    const years = new Set([...financialYearsSince(projectStart), ...(from ? financialYearsSince(from) : [])]);
    return [...years].filter((y) => Number(y.slice(0, 4)) <= last).sort();
};

export async function loadUcFigures(opts: {
    projectNumber: string;
    projectStart?: string | null;
    heads: HeadRef[];
    from: string | null;
    to: string;
}): Promise<UCFigures> {
    const years = yearsUpTo(opts.projectStart, opts.to, opts.from);
    const heads = await Promise.all(opts.heads.map(async (head): Promise<HeadFigures> => {
        const results = await Promise.allSettled(years.map((fy) => fetchUCLedger(opts.projectNumber, head.id, fy)));
        const failed = results.find((r): r is PromiseRejectedResult => r.status === 'rejected');
        const seen = new Set<string>();
        const rows = results
            .flatMap((r) => (r.status === 'fulfilled' ? r.value : []))
            .filter((row) => row.transactionType !== 'OPENING_BALANCE')
            // The same transaction must not count twice if two FY views both return it
            .filter((row) => {
                const key = `${row.transactionType}|${row.transactionId ?? ''}|${day(row)}|${row.fundReceivedAmount}|${row.commitAmount}|${row.paymentAmount}`;
                if (seen.has(key)) return false;
                seen.add(key);
                return true;
            })
            .sort((a, b) => day(a).localeCompare(day(b)));
        return {
            ...head,
            metrics: computeMetrics(rows, opts.from, opts.to),
            rows: rows.filter((r) => { const d = day(r); return d <= opts.to && (!opts.from || d >= opts.from); }),
            allRows: rows.filter((r) => day(r) <= opts.to),
            error: failed ? String((failed.reason as Error)?.message || failed.reason) : undefined,
        };
    }));
    const withActivity = heads.filter((h) => h.error || h.rows.length || Object.values(h.metrics).some((v) => v !== 0));
    return {
        from: opts.from,
        to: opts.to,
        heads: withActivity,
        totals: sumMetrics(withActivity.map((h) => h.metrics)),
        loadedAt: new Date().toISOString(),
    };
}

// ---------------------------------------------------------------- sanction and receipts

export interface SanctionInfo {
    letterNo: string | null;
    letterDate: string | null;
    total: number;
    /** Sanctioned amount per head, as the sanction names the head. */
    heads: { name: string; amount: number }[];
}

const YEAR_FIELDS = ['first_year_budget', 'second_year_budget', 'third_year_budget', 'fourth_year_budget', 'fifth_year_budget', 'sixth_year_budget'];

/** A Fund Sanction document (frappe.client.get) → letter, total and head-wise sanctioned amounts. */
export function sanctionFromDoc(doc: Record<string, unknown> | null | undefined, fallback?: { letterNo?: unknown; letterDate?: unknown; total?: unknown }): SanctionInfo | null {
    const rows = (doc?.sanctioned_budget_breakup as Record<string, unknown>[] | undefined) || [];
    const heads = rows
        .filter((r) => !Number(r.is_total_row) && String(r.account_head || '').trim())
        .map((r) => {
            const years = YEAR_FIELDS.reduce((s, f) => s + (Number(r[f]) || 0), 0);
            return { name: String(r.account_head).trim(), amount: round2(Number(r.total_proposal_of_heads) || years) };
        });
    const letterNo = (doc?.sanctioned_letter_no ?? fallback?.letterNo ?? null) as string | null;
    const letterDate = (doc?.sanctioned_letter_date ?? fallback?.letterDate ?? null) as string | null;
    const total = Number(doc?.total_sanctioned_amount ?? fallback?.total ?? 0) || heads.reduce((s, h) => s + h.amount, 0);
    if (!letterNo && !total && !heads.length) return null;
    return { letterNo, letterDate, total: round2(total), heads };
}

/** The sanctioned amount of a head (matched by name, ignoring case); null when the sanction doesn't list it. */
export const sanctionedFor = (sanction: SanctionInfo | null | undefined, headName: string) => {
    const hit = sanction?.heads.find((h) => h.name.toLowerCase() === headName.trim().toLowerCase());
    return hit ? hit.amount : null;
};

export interface FundReceipt {
    date: string;
    ref: string;
    amount: number;
    inPeriod: boolean;
    byHead: { name: string; amount: number }[];
}

/** Every fund receipt up to the period end, across heads (one receipt is split over heads in the ledger). */
export function fundReceipts(figures: UCFigures | null): FundReceipt[] {
    if (!figures) return [];
    const map = new Map<string, FundReceipt>();
    for (const head of figures.heads) {
        for (const row of head.allRows) {
            if (row.transactionType !== 'FUND_RECEIVED' || isVoidRow(row)) continue;
            const d = day(row);
            if (!d || d > figures.to) continue;
            const ref = (row.refDetails || row.particulars || '').trim();
            const key = `${d}|${ref}`;
            const r = map.get(key) || { date: d, ref, amount: 0, inPeriod: !figures.from || d >= figures.from, byHead: [] };
            const amt = n(row.fundReceivedAmount);
            r.amount = round2(r.amount + amt);
            r.byHead.push({ name: head.name, amount: amt });
            map.set(key, r);
        }
    }
    return [...map.values()].sort((a, b) => a.date.localeCompare(b.date));
}
