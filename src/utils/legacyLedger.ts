// Totals one workbook of the old Proman / R&D OPS Excel ledgers.
//
// A 1:1 port of ledger_parser.py (version 2.4) and of the within-one-workbook part of
// assign_roles in build_ledger_totals.py. The rules are explained in RULES.md next to those
// scripts; change them there first, never only here. Kept free of React and "@/" imports so it
// can be tested on its own (see scripts/legacyLedger.test.mjs).
//
// Row and column positions are 0-based (Excel row = index + 1).

export const PARSER_VERSION = "2.4";

/** Rupees allowed between a computed balance and the sheet's own balance. */
const TOLERANCE = 1;

export type LedgerCell = string | number | boolean | null | undefined;
export type LedgerRowCells = LedgerCell[];

export type LedgerStatus = "ok" | "empty" | "cant_total";

export type LedgerReason =
    | "committed_unverified"
    | "no_transactions"
    | "balance_mismatch"
    | "no_header"
    | "empty_sheet"
    | "no_sheet_balance"
    | "missing_column"
    | "duplicate_column"
    | "bad_cell"
    | "balance_without_entries"
    | "entries_above_heading"
    | "opening_balance_as_entry"
    | "mixed_projects"
    | "repeated_block"
    | "unlabelled_total_row"
    // Not a parser reason: the server cut the sheet, so it was never seen in full.
    | "truncated";

type ColumnKey =
    | "particulars"
    | "sl_no"
    | "date"
    | "ref"
    | "bmr_no"
    | "pfms"
    | "sanction"
    | "committable_balance"
    | "committed"
    | "received"
    | "payment"
    | "actual_balance";

type Columns = Partial<Record<ColumnKey, number>>;

const FIGURE_KEYS = [
    "received", "committed", "paid", "committed_unpaid", "balance",
    "received_gross", "received_reductions", "paid_gross", "paid_credits",
] as const;

const COUNT_KEYS = [
    "receipt_count", "payment_count", "committed_count", "negative_receipt_count",
    "negative_payment_count", "carry_forward_rows", "total_rows_skipped", "running_balance_breaks",
] as const;

const SUM_KEYS = [
    "received", "received_gross", "received_reductions", "committed",
    "paid", "paid_gross", "paid_credits",
] as const;

type FigureKey = (typeof FIGURE_KEYS)[number];
type CountKey = (typeof COUNT_KEYS)[number];
type SumKey = (typeof SUM_KEYS)[number];

/** One heading block. Every figure is null when the sheet was refused. */
export interface LedgerSection extends Record<SumKey | CountKey, number | null> {
    committed_unpaid: number | null;
    last_balance: number | null;
    last_committable: number | null;
    first_data_row: number | null;
    last_data_row: number | null;
    header_row: number;
    header_rows: number;
    title: string | null;
    columns: Columns;
}

export interface LedgerResult extends Record<FigureKey | CountKey, number | null> {
    parser_version: string;
    status: LedgerStatus;
    reason: LedgerReason | null;
    reason_detail: string | null;
    last_sheet_balance: number | null;
    committed_check: "ok" | "unreadable" | "no_column" | "mismatch" | "not_applicable" | null;
    header_row: number | null;
    header_rows: number | null;
    columns: Columns;
    first_data_row: number | null;
    last_data_row: number | null;
    sections: LedgerSection[];
}

// ============================================================== text / number helpers

// Python's idea of whitespace. JavaScript's \s adds U+FEFF and lacks U+001C-1F and U+0085.
const WS = "[\\t-\\r\\u001c-\\u0020\\u0085\\u00a0\\u1680\\u2000-\\u200a\\u2028\\u2029\\u202f\\u205f\\u3000]";
const WS_RUN = new RegExp(`${WS}+`, "g");
const WS_ENDS = new RegExp(`^${WS}+|${WS}+$`, "g");
const CURRENCY_PREFIX = new RegExp(`^(RS\\.?|INR|₹)${WS}*`, "i");

const strip = (s: string) => s.replace(WS_ENDS, "");

/** Rounds to paise from the exact decimal value, as Python does. "+ 0" turns -0 into 0. */
const round2 = (x: number) => Number(x.toFixed(2)) + 0;

/** Heading/label comparison form: upper-case; '.', ':', '_' become spaces; whitespace collapsed. */
const normText = (v: LedgerCell): string => {
    if (v === null || v === undefined || typeof v === "boolean") return "";
    return strip(String(v).toUpperCase().replace(/[.:_]/g, " ").replace(WS_RUN, " "));
};

const NUM_RE = /^[+-]?(\d+(\.\d*)?|\.\d+)$/;
const EMPTY_TEXT = new Set(["", "-", "--", "---", "–", "—", "NIL"]);

type Amount = { kind: "empty" | "bad"; value: null } | { kind: "num"; value: number };
const EMPTY: Amount = { kind: "empty", value: null };
const BAD: Amount = { kind: "bad", value: null };

const parseAmount = (v: LedgerCell): Amount => {
    if (v === null || v === undefined) return EMPTY;
    if (typeof v === "number") return Number.isFinite(v) ? { kind: "num", value: v } : BAD;
    // Booleans, and anything that is not JSON-like (a Date, say), are never money.
    if (typeof v !== "string") return BAD;
    let s = strip(v);
    if (EMPTY_TEXT.has(s.toUpperCase().replace(/\.+$/, ""))) return EMPTY;
    let negative = false;
    if (s.startsWith("(") && s.endsWith(")")) {
        negative = true;
        s = strip(s.slice(1, -1));
    }
    s = s.replace(CURRENCY_PREFIX, "");
    if (s.endsWith("/-")) s = s.slice(0, -2);
    s = s.replace(/[, \u00a0]/g, "");
    if (!NUM_RE.test(s)) return BAD;
    const value = Number(s);
    return { kind: "num", value: negative ? -Math.abs(value) : value };
};

const isNum = (v: LedgerCell) => parseAmount(v).kind === "num";

// ============================================================== heading classification

const startsWithAny = (s: string, prefixes: string[]) => prefixes.some((p) => s.startsWith(p));

/** Maps a normalized (possibly two-row) heading to a column key, or null. */
const classifyHeading = (h: string): ColumnKey | null => {
    if (!h) return null;
    if (h.includes("PARTICULAR")) return "particulars";
    if (startsWithAny(h, ["SL", "SR NO"]) || ["S NO", "SNO", "SERIAL NO"].includes(h)) return "sl_no";
    if (h === "DATE" || h.startsWith("DATE ")) return "date";
    if (h.startsWith("REF")) return "ref";
    if (h.startsWith("BMR")) return "bmr_no";
    if (h.startsWith("PFMS")) return "pfms";
    if (h.includes("SANCTION")) return "sanction";
    if (startsWithAny(h, ["COMMITABLE", "COMMITTABLE", "COMITABLE", "COMITTABLE"])) return "committable_balance";
    if (startsWithAny(h, ["COMMITTED", "COMMITED", "COMITTED"])) return "committed";
    if (startsWithAny(h, ["RECEIVED", "RECEIPT", "RECIEVED"])) return "received";
    if (startsWithAny(h, ["PAYMENT", "PAID"])) return "payment";
    if (h.startsWith("ACTUAL") || h === "BALANCE" || h.startsWith("BALANCE ")) return "actual_balance";
    return null;
};

// COMMITTED is not required: Received, Paid and Balance are proved by ACTUAL BALANCE without it.
const REQUIRED: ColumnKey[] = ["received", "payment", "actual_balance"];
const CORE = new Set<ColumnKey | null>([
    "particulars", "received", "committed", "payment", "actual_balance", "committable_balance",
]);

const headerKeys = (row: LedgerRowCells) => Array.from(row, (c) => classifyHeading(normText(c)));

/** Index of the right-most cell carrying a core ledger heading (-1 if none). */
const headerSpan = (row: LedgerRowCells) => {
    let last = -1;
    headerKeys(row).forEach((k, j) => {
        if (CORE.has(k)) last = j;
    });
    return last;
};

/**
 * At least 3 different core headings including PAYMENT and RECEIVED or COMMITTED, and no numbers
 * inside the ledger's own column span (side calculations to the right are ignored).
 */
const isHeaderRow = (row: LedgerRowCells) => {
    const keys = new Set(headerKeys(row).filter((k) => CORE.has(k)));
    if (keys.size < 3 || !keys.has("payment") || !(keys.has("received") || keys.has("committed"))) return false;
    return !row.slice(0, headerSpan(row) + 1).some(isNum);
};

/** Second heading row (NO / SANCTION / BALANCE ...): text only, at least one known word. */
const isContinuationRow = (fullRow: LedgerRowCells, span: number) => {
    const row = fullRow.slice(0, span + 1);
    if (row.some((c) => typeof c === "number")) return false;
    const words = row.map(normText).filter(Boolean);
    return (
        words.every((w) => w === "VOUCHER NO" || w.length <= 12) &&
        words.some((w) => w === "NO" || w === "BALANCE" || w === "SANCTION")
    );
};

/** Combines the heading rows column by column. */
const readColumns = (top: LedgerRowCells, bottom: LedgerRowCells | null) => {
    const cols: Columns = {};
    const dupes: ColumnKey[] = [];
    const width = Math.max(top.length, bottom?.length ?? 0);
    for (let j = 0; j < width; j += 1) {
        const key = classifyHeading(strip(`${normText(top[j])} ${normText(bottom?.[j])}`));
        if (key === null) continue;
        if (key in cols) dupes.push(key);
        else cols[key] = j;
    }
    return { cols, dupes };
};

// ============================================================== row classification

// Whole-cell match only: hundreds of real entries start with "TOTAL ..." (such as "TOTAL UNSPENT
// BALANCE RETURNED"), so a prefix match would silently drop money.
const TOTAL_RE = /^(GRAND |SUB |SUB-)?TOTAL[^A-Z0-9]*(AMOUNT|RS)?[^A-Z0-9]*$/;

// A carried-in balance typed as the first receipt: that money was received in an earlier ledger.
const OPENING_RE =
    /^(OPENING BAL|PREVIOUS BAL|(BAL(ANCE)? )?(BROUGHT|CARRIED|CARRY) (FORWARD|DOWN)|(BAL(ANCE)? )?B ?\/ ?[FD]\b|BAL(ANCE)? B ?[FD]\b|B F$)/;
const TITLE_TAG_RE = new RegExp(`\\(${WS}*([A-Z]{2,5})${WS}*-${WS}*0*(\\d{1,3})${WS}*\\)`);

const cellAt = (row: LedgerRowCells, j: number | undefined): LedgerCell => (j === undefined ? null : row[j]);

const isTotalRow = (row: LedgerRowCells, cols: Columns) =>
    [cols.sl_no, cols.date, cols.particulars, cols.ref, 0].some((j) => TOTAL_RE.test(normText(cellAt(row, j))));

/** Block label: nearest text-only row within 3 rows above the heading. */
const blockTitle = (rows: LedgerRowCells[], headerRow: number) => {
    for (let k = headerRow - 1; k >= 0 && k > headerRow - 4; k -= 1) {
        const text = rows[k].filter((c): c is string => typeof c === "string").map(strip).filter(Boolean);
        if (text.length && !rows[k].some((c) => typeof c === "number")) {
            return Array.from(text.join(" ")).slice(0, 120).join("");
        }
    }
    return null;
};

// ============================================================== one section

const COLUMN_NAME: Partial<Record<ColumnKey, string>> = {
    received: "RECEIVED",
    committed: "COMMITTED",
    payment: "PAYMENT",
    actual_balance: "ACTUAL BALANCE",
    committable_balance: "COMMITABLE BALANCE",
};
const AMOUNT_COLUMNS = ["received", "committed", "payment", "actual_balance", "committable_balance"] as const;

interface SectionSums extends Record<SumKey | CountKey, number> {
    last_balance: number | null;
    last_committable: number | null;
    first_data_row: number | null;
    last_data_row: number | null;
}

interface ParsedSection {
    sums: SectionSums;
    /** date, text, received and paid of each entry, used to spot blocks that repeat each other */
    entries: string[];
    committedProblem: string | null;
    error: { reason: LedgerReason; detail: string } | null;
}

const parseSection = (rows: LedgerRowCells[], start: number, end: number, cols: Columns): ParsedSection => {
    const s: SectionSums = {
        received: 0, received_gross: 0, received_reductions: 0,
        committed: 0, paid: 0, paid_gross: 0, paid_credits: 0,
        receipt_count: 0, payment_count: 0, committed_count: 0,
        negative_receipt_count: 0, negative_payment_count: 0,
        carry_forward_rows: 0, total_rows_skipped: 0, running_balance_breaks: 0,
        last_balance: null, last_committable: null, first_data_row: null, last_data_row: null,
    };
    const out: ParsedSection = {
        sums: s,
        entries: [],
        committedProblem: cols.committed === undefined ? "no COMMITTED column" : null,
        error: null,
    };
    const fail = (reason: LedgerReason, detail: string) => {
        out.error = { reason, detail };
        return out;
    };

    let running = 0; // last ACTUAL BALANCE seen in this block (0 before the first)
    let pending = 0; // received - paid since that row
    for (let r = start; r < end; r += 1) {
        const row = rows[r];
        if (isTotalRow(row, cols)) {
            s.total_rows_skipped += 1;
            continue;
        }
        const vals: Partial<Record<(typeof AMOUNT_COLUMNS)[number], number | null>> = {};
        for (const key of AMOUNT_COLUMNS) {
            const j = cols[key];
            if (j === undefined) continue;
            const amount = parseAmount(row[j]);
            if (amount.kind === "bad") {
                const detail = `row ${r}: ${COLUMN_NAME[key]} = ${JSON.stringify(row[j])}`;
                if (key !== "committed" && key !== "committable_balance") return fail("bad_cell", detail);
                // Does not touch received, paid or balance: withhold Committed only.
                out.committedProblem = out.committedProblem || detail;
                continue;
            }
            vals[key] = amount.value;
        }
        const received = vals.received || 0;
        const paid = vals.payment || 0;
        const committed = vals.committed || 0;
        const actual = vals.actual_balance ?? null;
        const text = normText(cellAt(row, cols.particulars));
        const date = normText(cellAt(row, cols.date));

        if ((received || paid) && s.first_data_row === null) {
            if (OPENING_RE.test(text)) {
                return fail("opening_balance_as_entry", `row ${r}: opening balance ${received || paid} entered as a transaction`);
            }
            const carriedIn = actual === null ? !date : Math.abs(actual + paid) <= TOLERANCE;
            if (paid && !received && !text && carriedIn) {
                return fail("opening_balance_as_entry", `row ${r}: unlabelled first payment ${paid}, no receipt before it`);
            }
        }
        if (
            received && paid && !text && s.receipt_count && s.payment_count &&
            Math.abs(received - s.received) <= TOLERANCE && Math.abs(paid - s.paid) <= TOLERANCE
        ) {
            return fail("unlabelled_total_row", `row ${r}: repeats the sums of the rows above`);
        }
        if (received || paid) out.entries.push(JSON.stringify([date, text, received, paid]));
        if (received) {
            s.received += received;
            s.receipt_count += 1;
            if (received > 0) {
                s.received_gross += received;
            } else {
                s.received_reductions += received;
                s.negative_receipt_count += 1;
            }
        }
        if (committed) {
            s.committed += committed;
            s.committed_count += 1;
        }
        if (paid) {
            s.paid += paid;
            s.payment_count += 1;
            if (paid > 0) {
                s.paid_gross += paid;
            } else {
                s.paid_credits += paid;
                s.negative_payment_count += 1;
            }
        }
        const moved = Boolean(received || committed || paid);
        pending += received - paid;
        if (actual !== null) {
            // Each stated balance should equal the previous one plus the entries since.
            if (Math.abs(running + pending - actual) > TOLERANCE) s.running_balance_breaks += 1;
            running = actual;
            pending = 0;
            s.last_balance = actual;
            if (!moved && !text) s.carry_forward_rows += 1;
        }
        if (vals.committable_balance != null) s.last_committable = vals.committable_balance;
        if (moved) {
            s.first_data_row ??= r;
            s.last_data_row = r;
        }
    }
    for (const k of SUM_KEYS) s[k] = round2(s[k]);
    if (s.last_balance !== null) s.last_balance = round2(s.last_balance);
    if (s.last_committable !== null) s.last_committable = round2(s.last_committable);
    return out;
};

// ============================================================== one sheet

const isBlank = (c: LedgerCell) => c === null || c === undefined || (typeof c === "string" && !strip(c));

/** Marks a sheet as refused: every figure and count becomes null, never 0. */
const refuse = (out: LedgerResult, reason: LedgerReason, detail: string): LedgerResult => {
    out.status = "cant_total";
    out.reason = reason;
    out.reason_detail = detail;
    for (const k of [...FIGURE_KEYS, ...COUNT_KEYS]) out[k] = null;
    for (const s of out.sections) {
        for (const k of [...SUM_KEYS, ...COUNT_KEYS]) s[k] = null;
        s.committed_unpaid = null;
    }
    return out;
};

const withholdCommitted = (out: LedgerResult) => {
    for (const x of [out, ...out.sections]) {
        x.committed = null;
        x.committed_unpaid = null;
    }
};

/**
 * Totals one ledger sheet.
 *
 * - "ok": figures are set and agree with the sheet's own ACTUAL BALANCE. With reason
 *   "committed_unverified", only the two committed figures are null.
 * - "empty": a ledger form with no entries; its zeros are real.
 * - "cant_total": every figure is null and `reason` says why. Never show 0 in its place.
 */
export const parseLedger = (input: (LedgerRowCells | null | undefined)[] | null | undefined): LedgerResult => {
    const out: LedgerResult = {
        parser_version: PARSER_VERSION, status: "cant_total", reason: null, reason_detail: null,
        received: null, committed: null, paid: null, committed_unpaid: null, balance: null,
        last_sheet_balance: null,
        received_gross: null, received_reductions: null, paid_gross: null, paid_credits: null,
        committed_check: null,
        receipt_count: 0, payment_count: 0, committed_count: 0,
        negative_receipt_count: 0, negative_payment_count: 0,
        header_row: null, header_rows: null, columns: {}, first_data_row: null, last_data_row: null,
        carry_forward_rows: 0, total_rows_skipped: 0, running_balance_breaks: 0,
        sections: [],
    };
    const rows = (input ?? []).map((r) => r ?? []);
    if (rows.every((r) => r.every(isBlank))) return refuse(out, "empty_sheet", "sheet has no cells");

    // Locate every heading block: a sheet may stack several ledgers vertically.
    const heads: { row: number; count: 1 | 2; cols: Columns; dupes: ColumnKey[] }[] = [];
    for (let i = 0; i < rows.length; i += 1) {
        if (!isHeaderRow(rows[i])) continue;
        const count = isContinuationRow(rows[i + 1] ?? [], headerSpan(rows[i])) ? 2 : 1;
        heads.push({ row: i, count, ...readColumns(rows[i], count === 2 ? rows[i + 1] : null) });
        i += count - 1;
    }
    if (!heads.length) return refuse(out, "no_header", "no ledger heading row");

    const first = heads[0];
    out.header_row = first.row;
    out.header_rows = first.count;
    out.columns = { ...first.cols };

    // A ledger whose own heading is damaged can sit above the first heading we recognise. Its
    // money would be skipped silently while the blocks below still agree, so refuse the sheet.
    for (let r = 0; r < first.row; r += 1) {
        const has = (key: ColumnKey) => isNum(cellAt(rows[r], first.cols[key]));
        if (has("actual_balance") && (has("received") || has("payment"))) {
            return refuse(out, "entries_above_heading", `row ${r}: ledger entry above the first recognised heading`);
        }
    }

    const totals = Object.fromEntries(SUM_KEYS.map((k) => [k, 0])) as Record<SumKey, number>;
    const counts = Object.fromEntries(COUNT_KEYS.map((k) => [k, 0])) as Record<CountKey, number>;
    const blockEntries: string[][] = [];
    let anyMovement = false;
    let committableOk = true;
    let committableMissing = false;
    let committedProblem: string | null = null;
    let lastBalance: number | null = null;
    let balanceSum = 0;
    let committedUnpaid = 0;

    for (const [n, { row: headerRow, count, cols, dupes }] of heads.entries()) {
        const end = heads[n + 1]?.row ?? rows.length;
        const where = heads.length > 1 ? `section at row ${headerRow}: ` : "";
        const names = (keys: ColumnKey[]) => keys.map((k) => COLUMN_NAME[k]).join(", ");
        const missing = REQUIRED.filter((k) => cols[k] === undefined);
        if (missing.length) return refuse(out, "missing_column", `${where}missing ${names(missing)}`);
        const badDupes = AMOUNT_COLUMNS.filter((k) => dupes.includes(k));
        if (badDupes.length) return refuse(out, "duplicate_column", `${where}heading repeated: ${names([...badDupes])}`);

        const { sums: s, entries, committedProblem: problem, error } = parseSection(rows, headerRow + count, end, cols);
        // Worked out per block, so an overpaid head cannot hide another head's open commitments.
        const unpaid = round2(Math.max(s.committed - s.paid, 0));
        out.sections.push({
            ...s,
            committed_unpaid: unpaid,
            header_row: headerRow,
            header_rows: count,
            title: blockTitle(rows, headerRow),
            columns: { ...cols },
        });
        blockEntries.push(entries);
        out.last_sheet_balance = null;
        if (error) return refuse(out, error.reason, where + error.detail);
        // On a failure below, this stays the failing block's own last balance.
        out.last_sheet_balance = s.last_balance;

        const moved = s.first_data_row !== null;
        const balance = round2(s.received - s.paid);
        if (moved) {
            if (s.last_balance === null) {
                return refuse(out, "no_sheet_balance", `${where}ACTUAL BALANCE column has no numbers`);
            }
            if (round2(Math.abs(balance - s.last_balance)) > TOLERANCE) {
                return refuse(out, "balance_mismatch", `${where}received - paid = ${balance} but last ACTUAL BALANCE = ${s.last_balance}`);
            }
            if (s.last_committable === null) committableMissing = true;
            else if (round2(Math.abs(s.received - s.committed - s.last_committable)) > TOLERANCE) committableOk = false;
        } else if (Math.abs(s.last_balance ?? 0) > TOLERANCE) {
            return refuse(out, "balance_without_entries", `${where}no receipts/payments but ACTUAL BALANCE = ${s.last_balance}`);
        }
        committedProblem = committedProblem || (problem && where + problem);
        anyMovement = anyMovement || moved;
        for (const k of SUM_KEYS) totals[k] += s[k];
        for (const k of COUNT_KEYS) counts[k] += s[k];
        committedUnpaid += unpaid;
        balanceSum += s.last_balance ?? 0;
        if (moved) {
            out.first_data_row ??= s.first_data_row;
            out.last_data_row = s.last_data_row;
        }
        if (s.last_balance !== null) lastBalance = s.last_balance;
    }

    if (heads.length > 1) {
        // A balanced sheet can still count money twice, or include another project's block.
        const tags = new Set<string>();
        for (const s of out.sections) {
            const tag = TITLE_TAG_RE.exec((s.title ?? "").toUpperCase());
            if (tag) tags.add(`${tag[1]}-${tag[2]}`);
        }
        if (tags.size > 1) {
            return refuse(out, "mixed_projects", `block titles name different projects: ${[...tags].sort().join(", ")}`);
        }
        for (const [n, entries] of blockEntries.entries()) {
            if (entries.length < 10) continue;
            const elsewhere = new Set(blockEntries.flatMap((other, m) => (m === n ? [] : other)));
            if (2 * entries.filter((e) => elsewhere.has(e)).length >= entries.length) {
                return refuse(out, "repeated_block", `section at row ${heads[n].row}: its entries appear again in other blocks`);
            }
        }
    }

    Object.assign(out, counts);
    out.last_sheet_balance = heads.length > 1 ? round2(balanceSum) : lastBalance;

    if (!anyMovement) {
        out.status = "empty";
        out.reason = "no_transactions";
        out.reason_detail = "ledger heading present but no receipts or payments";
        out.committed_check = "not_applicable";
        for (const k of FIGURE_KEYS) out[k] = 0;
        if (committedProblem || out.sections.some((s) => Math.abs(s.last_committable ?? 0) > TOLERANCE)) {
            withholdCommitted(out);
        }
        return out;
    }

    out.status = "ok";
    for (const k of SUM_KEYS) out[k] = round2(totals[k]);
    out.balance = round2(round2(totals.received) - round2(totals.paid));
    out.committed_unpaid = round2(committedUnpaid);
    // Committed is published only when COMMITABLE BALANCE proves it.
    if (committedProblem) {
        out.committed_check = "unreadable";
        out.reason_detail = committedProblem;
    } else if (committableMissing) {
        out.committed_check = "no_column";
        out.reason_detail = "no COMMITABLE BALANCE to verify COMMITTED against";
    } else if (!committableOk) {
        out.committed_check = "mismatch";
        out.reason_detail = "received - committed differs from the last COMMITABLE BALANCE";
    } else {
        out.committed_check = "ok";
        return out;
    }
    out.reason = "committed_unverified";
    withholdCommitted(out);
    return out;
};

// ============================================================== sheet roles within one workbook

export type SheetRole =
    | "ledger"
    | "stacked ledgers"
    | "compilation (repeats other sheets)"
    | "stacked ledgers (partly repeats other sheets)"
    | "duplicate sheet"
    | "roll-up (sums other sheets)"
    | "empty template"
    | "not a ledger";

export interface ParsedSheet {
    name: string;
    result: LedgerResult;
    role: SheetRole;
    /** Positions in `result.sections` whose money is already on another sheet. */
    repeatedSections: number[];
}

const moneyKey = (s: { received: number | null; paid: number | null }) => `${s.received}|${s.paid}`;

/** Identical fingerprints mean the same figures. */
const fingerprint = (r: LedgerResult) =>
    r.status === "ok" && (r.receipt_count || r.payment_count)
        ? [moneyKey(r), r.last_sheet_balance, r.receipt_count, r.payment_count].join("|")
        : null;

const isRollUp = (sheet: ParsedSheet, ledgers: ParsedSheet[]) => {
    const others = ledgers.filter((o) => o !== sheet).map((o) => o.result);
    const matches = (group: LedgerResult[]) => {
        const off = (key: "received" | "paid") =>
            Math.abs(group.reduce((sum, r) => sum + (r[key] ?? 0), 0) - (sheet.result[key] ?? 0));
        return (
            off("received") <= TOLERANCE &&
            off("paid") <= TOLERANCE &&
            group.filter((r) => r.received || r.paid).length >= 2
        );
    };
    if (others.length >= 2 && matches(others)) return true;
    if (others.length > 12) return false;
    return others.some((a, i) => others.slice(i + 1).some((b) => matches([a, b])));
};

/** Decides which sheets hold their own money and which only repeat another sheet of the workbook. */
export const assignRoles = (sheets: { name: string; result: LedgerResult }[]): ParsedSheet[] => {
    const single = new Map<string, string>(); // money of one-block ledgers -> first sheet with it
    for (const { name, result } of sheets) {
        if (result.status !== "ok" || result.sections.length !== 1) continue;
        const key = moneyKey(result.sections[0]);
        if (!single.has(key)) single.set(key, name);
    }

    const parsed = sheets.map(({ name, result }): ParsedSheet => {
        const { status, reason, sections } = result;
        if (reason === "no_header" || reason === "empty_sheet") {
            return { name, result, role: "not a ledger", repeatedSections: [] };
        }
        if (status === "empty") return { name, result, role: "empty template", repeatedSections: [] };
        if (sections.length < 2) return { name, result, role: "ledger", repeatedSections: [] };

        const withMoney = sections.flatMap((s, i) => (s.first_data_row === null ? [] : [i]));
        const repeated = withMoney.filter((i) => {
            const match = single.get(moneyKey(sections[i]));
            return match !== undefined && match !== name;
        });
        let role: SheetRole = "stacked ledgers";
        if (repeated.length) {
            role =
                2 * repeated.length >= withMoney.length
                    ? "compilation (repeats other sheets)"
                    : "stacked ledgers (partly repeats other sheets)";
        }
        return { name, result, role, repeatedSections: repeated };
    });

    const ledgers = parsed.filter((p) => p.role === "ledger" && fingerprint(p.result) !== null);
    const rollUps = new Set(ledgers.filter((p) => isRollUp(p, ledgers)));
    const seen = new Set<string>();
    for (const p of ledgers) {
        const key = fingerprint(p.result) as string;
        if (rollUps.has(p)) p.role = "roll-up (sums other sheets)";
        else if (seen.has(key)) p.role = "duplicate sheet";
        else seen.add(key);
    }
    return parsed;
};

// ============================================================== what to list for a workbook

/** Net figures of one budget head, with the gross amounts behind them. */
export interface HeadFigures {
    received: number;
    used: number;
    /** null: the sheet's own commitment figures do not agree, so it is not verified. */
    committedUnpaid: number | null;
    balance: number;
    receivedGross: number;
    receivedReductions: number;
    usedGross: number;
    usedCredits: number;
}

export type LedgerHead = { sheetName: string; label: string } & (
    | { kind: "figures"; figures: HeadFigures }
    | { kind: "empty" }
    | { kind: "refused"; reason: LedgerReason }
);

export interface WorkbookHeads {
    heads: LedgerHead[];
    /** Sheets not listed because their money is already listed under another sheet. */
    repeatedSheets: string[];
}

/**
 * One line per budget head of a workbook. There is deliberately no total: transfers between
 * heads would be counted twice.
 */
export const workbookHeads = (
    sheets: { name: string; rows: LedgerRowCells[]; truncated?: boolean }[],
): WorkbookHeads => {
    const parsed = assignRoles(
        sheets.map(({ name, rows, truncated }) => {
            const result = parseLedger(rows);
            return { name, result: truncated ? refuse(result, "truncated", "the server cut this sheet") : result };
        }),
    );
    const out: WorkbookHeads = { heads: [], repeatedSheets: [] };

    for (const { name, result, role, repeatedSections } of parsed) {
        if (role === "not a ledger") continue;
        if (role === "duplicate sheet" || role === "roll-up (sums other sheets)") {
            out.repeatedSheets.push(name);
            continue;
        }
        if (result.status !== "ok") {
            const line = { sheetName: name, label: name };
            out.heads.push(
                result.status === "empty"
                    ? { ...line, kind: "empty" }
                    : { ...line, kind: "refused", reason: result.reason as LedgerReason },
            );
            continue;
        }
        const listed = result.sections.filter((_, i) => !repeatedSections.includes(i));
        if (!listed.some((s) => s.first_data_row !== null)) {
            out.repeatedSheets.push(name);
            continue;
        }
        for (const s of listed) {
            const position = result.sections.indexOf(s) + 1;
            const label = result.sections.length > 1 ? s.title || `Block ${position}` : name;
            if (s.first_data_row === null) {
                out.heads.push({ sheetName: name, label, kind: "empty" });
                continue;
            }
            const received = s.received ?? 0;
            const used = s.paid ?? 0;
            out.heads.push({
                sheetName: name,
                label,
                kind: "figures",
                figures: {
                    received,
                    used,
                    committedUnpaid: s.committed_unpaid,
                    balance: round2(received - used),
                    receivedGross: s.received_gross ?? 0,
                    receivedReductions: s.received_reductions ?? 0,
                    usedGross: s.paid_gross ?? 0,
                    usedCredits: s.paid_credits ?? 0,
                },
            });
        }
    }
    return out;
};
