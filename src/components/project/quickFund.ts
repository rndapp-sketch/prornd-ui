/**
 * Helpers for the "money already received" section of Project Registration
 * (QuickFundSection). The backend side lives in project_registration/quick_fund.py.
 */

export const YEAR_KEYS = [
    "first_year_budget",
    "second_year_budget",
    "third_year_budget",
    "fourth_year_budget",
    "fifth_year_budget",
    "sixth_year_budget",
];

export interface QuickFundSanctionRow {
    account_head: string;
    years: number[];
}

export interface QuickFundTransaction {
    transaction_number: string;
    transaction_date: string;
    amount: number | "";
    attachment?: string;
    file?: File | null;
}

export interface QuickFundState {
    sanction_name?: string;
    received_name?: string;
    sanction: {
        sanctioned_letter_no: string;
        sanctioned_letter_date: string;
        rows: QuickFundSanctionRow[];
    };
    received: {
        fund_received_amt: number | "";
        bank_account: string;
        gst_invoice_issued: string;
        invoice_no: string;
        document_upload?: string;
        document_file?: File | null;
        fund_transactions: QuickFundTransaction[];
        received_amt_breakup: { account_head: string; amount_received: number | "" }[];
    };
}

export const emptyQuickFund = (): QuickFundState => ({
    sanction: { sanctioned_letter_no: "", sanctioned_letter_date: "", rows: [] },
    received: {
        fund_received_amt: "",
        bank_account: "",
        gst_invoice_issued: "",
        invoice_no: "",
        fund_transactions: [],
        received_amt_breakup: [],
    },
});

export const num = (v: unknown) => Number(v || 0);
export const rowTotal = (row: QuickFundSanctionRow) => (row.years || []).reduce((s, v) => s + num(v), 0);
export const fmt = (v: number) => `₹${v.toLocaleString("en-IN", { maximumFractionDigits: 2 })}`;

/** Budget-breakup rows of the registration form ({ head, years }) → sanction rows. */
export const sanctionRowsFromBudget = (budgetRows: any[], yearCount: number): QuickFundSanctionRow[] =>
    (budgetRows || [])
        .filter((r) => (r.head || "").trim())
        .map((r) => ({
            account_head: r.head,
            years: Array.from({ length: yearCount }, (_, i) => num((r.years || [])[i])),
        }));

export const receivedBreakupFromSanction = (rows: QuickFundSanctionRow[]) =>
    rows.map((r) => ({ account_head: r.account_head, amount_received: rowTotal(r) as number | "" }));

/** Fund Sanction / Fund Received docs from get_quick_fund_drafts → form state. */
export const quickFundFromDocs = (drafts: any, yearCount: number): QuickFundState => {
    const state = emptyQuickFund();
    const fs = drafts?.sanction;
    if (fs) {
        state.sanction_name = fs.name;
        state.sanction.sanctioned_letter_no = fs.sanctioned_letter_no || "";
        state.sanction.sanctioned_letter_date = fs.sanctioned_letter_date || "";
        state.sanction.rows = (fs.sanctioned_budget_breakup || [])
            .filter((r: any) => !r.is_total_row)
            .map((r: any) => ({
                account_head: r.account_head || "",
                years: YEAR_KEYS.slice(0, Math.max(yearCount, 1)).map((k) => num(r[k])),
            }));
    }
    const fr = drafts?.received;
    if (fr) {
        state.received_name = fr.name;
        state.received.fund_received_amt = fr.fund_received_amt ?? "";
        state.received.bank_account = fr.bank_account || "";
        state.received.gst_invoice_issued = fr.gst_invoice_issued || "";
        state.received.invoice_no = fr.invoice_no || "";
        state.received.document_upload = fr.document_upload || "";
        state.received.fund_transactions = (fr.fund_transactions || []).map((t: any) => ({
            transaction_number: t.transaction_number || "",
            transaction_date: t.transaction_date || "",
            amount: t.amount ?? "",
            attachment: t.attachment || "",
        }));
        state.received.received_amt_breakup = (fr.received_amt_breakup || []).map((b: any) => ({
            account_head: b.account_head || "",
            amount_received: b.amount_received ?? "",
        }));
    }
    return state;
};

const fileToDataUrl = (file: File): Promise<string> =>
    new Promise((res, rej) => {
        const r = new FileReader();
        r.readAsDataURL(file);
        r.onload = () => res(r.result as string);
        r.onerror = rej;
    });

/** Form state → `quick_fund` payload for save_project_draft / submit_project_registration. */
export const buildQuickFundPayload = async (state: QuickFundState) => {
    const sanctionRows = state.sanction.rows.map((r) => {
        const out: Record<string, any> = { account_head: r.account_head };
        YEAR_KEYS.forEach((k, i) => (out[k] = num(r.years[i])));
        return out;
    });
    const transactions = await Promise.all(
        state.received.fund_transactions.map(async (t) => ({
            transaction_number: t.transaction_number,
            transaction_date: t.transaction_date,
            amount: num(t.amount),
            attachment: t.attachment || undefined,
            ...(t.file ? { file_name: t.file.name, file_data: await fileToDataUrl(t.file) } : {}),
        })),
    );
    const doc = state.received.document_file;
    return {
        sanction: {
            sanctioned_letter_no: state.sanction.sanctioned_letter_no,
            sanctioned_letter_date: state.sanction.sanctioned_letter_date,
            sanctioned_budget_breakup: sanctionRows,
        },
        received: {
            fund_received_amt: num(state.received.fund_received_amt),
            bank_account: state.received.bank_account,
            gst_invoice_issued: state.received.gst_invoice_issued,
            invoice_no: state.received.gst_invoice_issued === "Yes" ? state.received.invoice_no : "",
            fund_transactions: transactions,
            received_amt_breakup: state.received.received_amt_breakup.map((b) => ({
                account_head: b.account_head,
                amount_received: num(b.amount_received),
            })),
            ...(doc ? { document_upload_name: doc.name, document_upload_data: await fileToDataUrl(doc) } : {}),
        },
    };
};

/** Live check: transaction amounts must add up to the Fund Received Amount. Null when they do. */
export const transactionTotalError = (state: QuickFundState): string | null => {
    const received = num(state.received.fund_received_amt);
    if (received <= 0) return null;
    const trxTotal = state.received.fund_transactions.reduce((sum, t) => sum + num(t.amount), 0);
    const diff = received - trxTotal;
    if (Math.abs(diff) < 0.01) return null;
    return `Transaction total (${fmt(trxTotal)}) must equal the Fund Received Amount (${fmt(received)}) — ${fmt(Math.abs(diff))} ${diff > 0 ? "still to be added" : "too much"}.`;
};

/** Problems that block Submit (draft saves are allowed while incomplete). */
export const validateQuickFund = (state: QuickFundState): string[] => {
    const errors: string[] = [];
    const s = state.sanction;
    const r = state.received;
    const sanctioned = s.rows.reduce((sum, row) => sum + rowTotal(row), 0);
    const received = num(r.fund_received_amt);
    const trxTotal = r.fund_transactions.reduce((sum, t) => sum + num(t.amount), 0);
    const breakupTotal = r.received_amt_breakup.reduce((sum, b) => sum + num(b.amount_received), 0);

    if (!s.sanctioned_letter_no.trim()) errors.push("Fund Sanction: Sanctioned Letter No is required");
    if (!s.sanctioned_letter_date) errors.push("Fund Sanction: Sanctioned Letter Date is required");
    if (sanctioned <= 0) errors.push("Fund Sanction: sanctioned budget breakup must total more than zero");
    s.rows.forEach((row, i) => {
        if (!row.account_head.trim()) errors.push(`Fund Sanction Row ${i + 1}: Budget Head is required`);
    });

    if (received <= 0) errors.push("Fund Received: Fund Received Amount is required");
    if (!r.bank_account.trim()) errors.push("Fund Received: Bank Account is required");
    if (r.gst_invoice_issued === "Yes" && !r.invoice_no.trim()) errors.push("Fund Received: Invoice No is required");
    if (received - sanctioned > 0.01) errors.push(`Fund Received: amount ${fmt(received)} is more than the sanctioned ${fmt(sanctioned)}`);
    if (r.fund_transactions.length === 0) errors.push("Fund Received: add at least one transaction");
    r.fund_transactions.forEach((t, i) => {
        if (!t.transaction_number.trim() || !t.transaction_date || num(t.amount) <= 0)
            errors.push(`Fund Received Transaction ${i + 1}: number, date and amount are required`);
    });
    if (Math.abs(trxTotal - received) >= 0.01)
        errors.push(`Fund Received: transactions total ${fmt(trxTotal)} but the received amount is ${fmt(received)}`);
    if (Math.abs(breakupTotal - received) >= 0.01)
        errors.push(`Fund Received: budget breakup totals ${fmt(breakupTotal)} but the received amount is ${fmt(received)}`);
    return errors;
};
