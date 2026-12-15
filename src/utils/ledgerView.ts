/**
 * What a ledger report shows and in which order: entry types, statuses, sort levels, and
 * head-wise tables or one list. Shared by the UC, project and loan reports.
 */
import { isVoidRow, type UCLedgerRow } from "@/services/ucLedger";

export type EntryGroup = "committed" | "payment" | "received" | "loan";
export const ENTRY_GROUPS: { key: EntryGroup; label: string; types: string[] }[] = [
    { key: "committed", label: "Committed", types: ["COMMIT"] },
    { key: "payment", label: "Payment", types: ["PAYMENT"] },
    { key: "received", label: "Fund Received", types: ["FUND_RECEIVED", "FUND_TRANSFER"] },
    { key: "loan", label: "Loan", types: ["LOAN", "LOAN_SETTLEMENT"] },
];

export type SortKey = "date" | "head" | "type" | "status" | "particulars" | "ref" | "appId"
    | "received" | "committed" | "commitable" | "paid" | "payment";
export interface SortLevel { key: SortKey; desc: boolean }

export interface LedgerView {
    /** Empty shows every type */
    groups: EntryGroup[];
    /** Accounts' statuses; empty shows every status */
    statuses: string[];
    /** First level first; empty keeps the ledger's own order */
    sort: SortLevel[];
    /** A table per account head, or one list of all heads */
    byHead: boolean;
}

export const DEFAULT_VIEW: LedgerView = { groups: [], statuses: [], sort: [], byHead: true };
export const isFiltered = (v: LedgerView) => v.groups.length > 0 || v.statuses.length > 0;
export const isDefaultView = (v: LedgerView) => !isFiltered(v) && !v.sort.length && v.byHead;

/** A row in a report; the name of its head is set when all heads are in one list. */
export type Shown<R> = R & { headName?: string };
type Row = UCLedgerRow & { headName?: string; recordTime?: string | null; isSettlement?: boolean };

type Kind = "date" | "text" | "amount";
/** Amounts that are nil print as "-", so they sort as blanks. */
const amount = (v: number | null | undefined) => Number(v) || null;
export const SORT_FIELDS: { key: SortKey; label: string; kind: Kind; value: (r: Row) => string | number | null | undefined }[] = [
    { key: "date", label: "Date", kind: "date", value: (r) => r.transactionDate?.slice(0, 10) },
    { key: "head", label: "Account Head", kind: "text", value: (r) => r.headName },
    { key: "type", label: "Type", kind: "text", value: (r) => r.transactionType },
    { key: "status", label: "Status", kind: "text", value: (r) => r.status },
    { key: "particulars", label: "Particulars", kind: "text", value: (r) => r.particulars?.trim() },
    { key: "ref", label: "Ref. Details", kind: "text", value: (r) => r.refDetails?.trim() },
    { key: "appId", label: "App ID", kind: "text", value: (r) => r.frapAppId },
    { key: "received", label: "Received", kind: "amount", value: (r) => (r.isSettlement ? null : amount(r.fundReceivedAmount)) },
    { key: "committed", label: "Committed", kind: "amount", value: (r) => amount(r.commitAmount) },
    { key: "commitable", label: "Commitable Balance", kind: "amount", value: (r) => r.commitableBalance },
    { key: "paid", label: "Paid", kind: "amount", value: (r) => amount(r.paymentAmount) },
    { key: "payment", label: "Payment Balance", kind: "amount", value: (r) => r.paymentBalance ?? r.balance },
];
const field = (key: SortKey) => SORT_FIELDS.find((f) => f.key === key)!;
const DIRECTIONS: Record<Kind, [asc: string, desc: string]> = {
    date: ["Oldest first", "Newest first"], text: ["A to Z", "Z to A"], amount: ["Low to high", "High to low"],
};
export const directionLabel = (l: SortLevel) => DIRECTIONS[field(l.key).kind][l.desc ? 1 : 0];

/** Fund receipts carry no status. */
export const NO_STATUS = "";
export const statusLabel = (s: string) =>
    s === NO_STATUS ? "No status" : s.charAt(0).toUpperCase() + s.slice(1).toLowerCase().replace(/_/g, " ");

const isOpening = (r: UCLedgerRow) => r.transactionType === "OPENING_BALANCE";
export const inGroups = (r: UCLedgerRow, groups: EntryGroup[]) =>
    !groups.length || ENTRY_GROUPS.some((g) => groups.includes(g.key) && g.types.includes(r.transactionType));

/** The rows the view asks for, in its order. Opening balances stay on top, and only in an unfiltered report. */
export function viewRows<R extends UCLedgerRow>(rows: R[], view: LedgerView): R[] {
    const shown = isFiltered(view)
        ? rows.filter((r) => !isOpening(r) && inGroups(r, view.groups) && (!view.statuses.length || view.statuses.includes(r.status || NO_STATUS)))
        : rows;
    // One list has no ledger order of its own, so it goes by date
    const sort: SortLevel[] = view.sort.length || view.byHead ? view.sort : [{ key: "date", desc: false }];
    if (!sort.length) return shown;
    const levels = sort.map((l) => ({ ...field(l.key), desc: l.desc }));
    // Entries equal on every level keep the ledger's order, newest first when dates are
    const tie = sort.some((l) => l.key === "date" && l.desc) ? -1 : 1;
    return shown.map((r, i) => ({ r, i })).sort((a, b) => {
        const pinned = Number(isOpening(b.r)) - Number(isOpening(a.r));
        if (pinned) return pinned;
        for (const l of levels) {
            const x = l.value(a.r);
            const y = l.value(b.r);
            const noX = x == null || x === "";
            const noY = y == null || y === "";
            if (noX && noY) continue;
            // Blanks go last whichever way the level runs
            if (noX || noY) return noX ? 1 : -1;
            const c = typeof x === "number" && typeof y === "number" ? x - y : String(x).localeCompare(String(y), "en", { numeric: true, sensitivity: "base" });
            if (c) return l.desc ? -c : c;
        }
        return (a.i - b.i) * tie;
    }).map(({ r }) => r);
}

export interface ShownTable<H, R> {
    name: string;
    error?: string;
    /** The head of this table; null for the list of all heads */
    head: H | null;
    rows: Shown<R>[];
}

/** The report's tables: one per head with something to show, or a single list. */
export function viewTables<H extends { name: string; error?: string; rows: UCLedgerRow[] }>(heads: H[], view: LedgerView): ShownTable<H, H["rows"][number]>[] {
    type R = H["rows"][number];
    const failed = heads.filter((h) => h.error).map((h) => ({ name: h.name, error: h.error, head: h, rows: [] }));
    if (!view.byHead) {
        const rows = viewRows(heads.flatMap((h) => h.rows.map((r): Shown<R> => ({ ...r, headName: h.name }))), view);
        return [...(rows.length ? [{ name: "All account heads", head: null, rows }] : []), ...failed];
    }
    return heads
        .map((h): ShownTable<H, R> => ({ name: h.name, error: h.error, head: h, rows: viewRows(h.rows, view) }))
        .filter((t) => t.error || t.rows.length || !isFiltered(view));
}

const sum = (rows: UCLedgerRow[], k: "fundReceivedAmount" | "commitAmount" | "paymentAmount") =>
    rows.reduce((s, r) => s + (Number(r[k]) || 0), 0);

/** Totals of the rows listed; rejected, cancelled and opening rows don't count. */
export const rowTotals = (rows: UCLedgerRow[]) => {
    const live = rows.filter((r) => !isVoidRow(r) && !isOpening(r));
    const settlements = live.filter((r) => (r as Row).isSettlement);
    const settled = 0 - sum(settlements, "fundReceivedAmount");
    return { received: sum(live, "fundReceivedAmount") + settled, committed: sum(live, "commitAmount"), paid: sum(live, "paymentAmount"), settled };
};

/** The view in words, for the report's heading and the file name. */
export function describeView(view: LedgerView) {
    const groups = ENTRY_GROUPS.filter((g) => view.groups.includes(g.key)).map((g) => g.label);
    const types = groups.length ? groups.join(", ") : "All entries";
    return {
        showing: view.statuses.length ? `${types} — status: ${view.statuses.map(statusLabel).join(", ")}` : types,
        sortedBy: view.sort.length
            ? view.sort.map((l) => `${field(l.key).label} (${directionLabel(l).replace(/^(High|Low|Newest|Oldest)/, (w) => w.toLowerCase())})`).join(", then ")
            : view.byHead ? "Ledger order" : "Date (oldest first)",
        file: [...groups, ...view.statuses.map(statusLabel)].map((s) => `-${s.replace(/\s+/g, "-")}`).join(""),
    };
}
