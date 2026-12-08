/**
 * UC (Utilization Certificate) ledger — the Accounts service's /api/uc-transactions
 * endpoints, read through the same /ledger-api proxy as the commit-payment ledger.
 *
 * Without a financial year: PFMS projects get the current financial year, non-PFMS
 * projects all years. With one (written "2026-2027"): PFMS balances start from 0,
 * non-PFMS opens with an OPENING_BALANCE row and its totals are cumulative to year end.
 * Loan rows never appear; rejected / cancelled rows are listed but don't move balances.
 */

export interface UCLedgerRow {
    transactionType: 'FUND_RECEIVED' | 'FUND_TRANSFER' | 'COMMIT' | 'PAYMENT' | 'OPENING_BALANCE' | string;
    transactionId: number | null;
    transactionDate: string | null;
    particulars: string | null;
    refDetails: string | null;
    /** For FUND_TRANSFER: positive for money in, negative for money out */
    fundReceivedAmount: number | null;
    commitAmount: number | null;
    paymentAmount: number | null;
    commitableBalance: number | null;
    paymentBalance: number | null;
    balance: number | null;
    status: string | null;
    bmr: string | null;
    frapAppId: string | null;
}

export interface UCLedgerTotals {
    projectNumber: string;
    totalFundReceived: number;
    totalCommitted: number;
    totalPaid: number;
    availableCommitAmount: number;
    availablePaymentAmount: number;
}

const BASE = '/ledger-api/uc-transactions';

async function getJson<T>(url: string): Promise<T> {
    const res = await fetch(url);
    const body = await res.json().catch(() => null);
    if (!res.ok) throw new Error(body?.error || `Accounts service returned ${res.status}`);
    return body as T;
}

const qs = (params: Record<string, string | number>) =>
    new URLSearchParams(Object.entries(params).map(([k, v]) => [k, String(v)])).toString();

/** One account head's UC ledger; `financialYear` narrows it to one year. */
export const fetchUCLedger = (projectNumber: string, accountHeadId: number, financialYear?: string) =>
    getJson<UCLedgerRow[]>(
        financialYear
            ? `${BASE}/financial-year?${qs({ projectNumber, accountHeadId, financialYear })}`
            : `${BASE}?${qs({ projectNumber, accountHeadId })}`,
    ).then((rows) => (Array.isArray(rows) ? rows : []));

/** Project totals across all heads; `financialYear` narrows them to one year. */
export const fetchUCTotals = (projectNumber: string, financialYear?: string) =>
    getJson<UCLedgerTotals>(
        financialYear
            ? `${BASE}/total-available-amounts/financial-year?${qs({ projectNumber, financialYear })}`
            : `${BASE}/total-available-amounts?${qs({ projectNumber })}`,
    );

/** Rows that are listed but don't change the balances. */
export const isVoidRow = (row: UCLedgerRow) => /REJECT|CANCEL/i.test(row.status || '');

/** Indian financial year (April–March) containing `date`, as "2026-2027". */
export const financialYearOf = (date: Date) => {
    const start = date.getMonth() >= 3 ? date.getFullYear() : date.getFullYear() - 1;
    return `${start}-${start + 1}`;
};

/**
 * Financial years from the project's start up to the current one, newest first.
 * Without a usable start date, the last five years.
 */
export const financialYearsSince = (startDate?: string | null) => {
    const current = Number(financialYearOf(new Date()).slice(0, 4));
    const parsed = startDate ? new Date(startDate) : null;
    const first = parsed && !isNaN(parsed.getTime())
        ? Math.max(Number(financialYearOf(parsed).slice(0, 4)), current - 15)
        : current - 4;
    const years: string[] = [];
    for (let y = current; y >= first; y--) years.push(`${y}-${y + 1}`);
    return years;
};
