/**
 * Field layout ("mapping") and values of one UC format document. Stored as JSON on the
 * UC Filled Document row (field_mapping / filled_values / head_mapping) and, for a Ready
 * library format, the layout on UC Format Template.field_mapping (design §8, §11).
 */

/** Where a field sits in the original .docx. */
export type FieldAnchor =
    /** Text replaced by the field: [s, e) offsets in run (w:t) number r; s === e inserts at s. */
    | { spans: { r: number; s: number; e: number }[] }
    /** Appended to an empty paragraph (an empty table cell). */
    | { p: number }
    /** An Excel format's cell, e.g. { sheet: "2nd Page", cell: "D8" }. */
    | { sheet: string; cell: string };

export const isCellAnchor = (a: FieldAnchor): a is { sheet: string; cell: string } => 'cell' in a;

export type GroupMetric = 'opening' | 'received' | 'transfers_in' | 'transfers_out' | 'available' | 'committed' | 'paid' | 'closing' | 'available_commit';

/** What one budget head can give a field: the GroupMetric figures, plus its sanction and totals to date. */
export type HeadMetric = GroupMetric | 'sanctioned' | 'cumulative_received' | 'cumulative_paid' | 'cumulative_committed';

export type FieldSource =
    | { kind: 'var'; key: string }
    /** One budget head's figure from the UC ledger (or its sanctioned amount). Id is the account head id. */
    | { kind: 'head'; headId: number; headName: string; metric: HeadMetric }
    | { kind: 'formula'; expr: string }
    | { kind: 'group'; set: string; group: string; metric: GroupMetric }
    | { kind: 'manual' }
    /** The same text in every UC (typed into the template when its fields were set up). */
    | { kind: 'fixed'; text: string };

export type FieldFormat = 'amount' | 'number' | 'text' | 'date' | 'words';

export interface UCFieldDef {
    id: string;
    anchor: FieldAnchor;
    /** The text the field replaced (empty for an inserted field). */
    original: string;
    source: FieldSource;
    format: FieldFormat;
    label?: string;
}

/** A way the format groups budget heads, e.g. Recurring / Non-Recurring, or the agency's own rows. */
export interface GroupSet {
    key: string;
    label: string;
    groups: string[];
}

export interface DocMapping {
    version: 1;
    fields: UCFieldDef[];
    groupSets: GroupSet[];
}

export interface FieldValue {
    /** What goes into the document. */
    value: string;
    /** What the ledger / formula gave the last time it was worked out. */
    auto: string | null;
    /** Staff typed over the automatic value. */
    overridden: boolean;
    /** Staff checked this value against the ledger. */
    checked: boolean;
}

export type FilledValues = Record<string, FieldValue>;

/** set key → budget head id → group name */
export type HeadMapping = Record<string, Record<string, string>>;

export const emptyMapping = (): DocMapping => ({ version: 1, fields: [], groupSets: [] });

export const newFieldId = () => `f${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;

export const parseJson = <T,>(text: string | null | undefined, fallback: T): T => {
    if (!text) return fallback;
    try {
        return JSON.parse(text) as T;
    } catch {
        return fallback;
    }
};

export const HEAD_METRICS: { key: HeadMetric; label: string; short: string }[] = [
    { key: 'sanctioned', label: 'Sanctioned', short: 'Sanctioned' },
    { key: 'opening', label: 'Opening Balance (brought forward)', short: 'Opening Balance' },
    { key: 'received', label: 'Fund Received (in period)', short: 'Fund Received' },
    { key: 'transfers_in', label: 'Transfers in (in period)', short: 'Transfers in' },
    { key: 'transfers_out', label: 'Transfers out (in period)', short: 'Transfers out' },
    { key: 'available', label: 'Total Available (opening + received)', short: 'Total Available' },
    { key: 'committed', label: 'Total Committed (in period)', short: 'Total Committed' },
    { key: 'paid', label: 'Total Paid (in period)', short: 'Total Paid' },
    { key: 'available_commit', label: 'Available to Commit (as on period end)', short: 'Available to Commit' },
    { key: 'closing', label: 'Available for Payment (as on period end)', short: 'Available for Payment' },
    { key: 'cumulative_received', label: 'Fund Received to date', short: 'Received to date' },
    { key: 'cumulative_committed', label: 'Total Committed to date', short: 'Committed to date' },
    { key: 'cumulative_paid', label: 'Total Paid to date', short: 'Paid to date' },
];

/** Ready-made group sets (design §11.2). */
export const GROUP_SET_PRESETS: GroupSet[] = [
    { key: 'budget_type', label: 'Recurring / Non-Recurring', groups: ['Recurring', 'Non-Recurring'] },
    { key: 'gia_type', label: 'GFR 12-A grant-in-aid type', groups: ['General', 'Salary', 'Creation of Capital Assets'] },
];

export const GROUP_METRICS: { key: GroupMetric; label: string }[] = [
    { key: 'opening', label: 'Opening Balance' },
    { key: 'received', label: 'Fund Received (in period)' },
    { key: 'transfers_in', label: 'Transfers in' },
    { key: 'transfers_out', label: 'Transfers out' },
    { key: 'available', label: 'Total Available' },
    { key: 'committed', label: 'Total Committed (in period)' },
    { key: 'paid', label: 'Total Paid (in period)' },
    { key: 'available_commit', label: 'Available to Commit' },
    { key: 'closing', label: 'Available for Payment' },
];

/** Exact (case-insensitive) head name = group name, for heads not mapped yet. */
export const suggestHeadMapping = (sets: GroupSet[], heads: { id: number; name: string }[], current: HeadMapping): HeadMapping => {
    const next: HeadMapping = { ...current };
    for (const set of sets) {
        const m = { ...(next[set.key] || {}) };
        for (const h of heads) {
            if (m[String(h.id)]) continue;
            const hit = set.groups.find((g) => g.trim().toLowerCase() === h.name.trim().toLowerCase());
            if (hit) m[String(h.id)] = hit;
        }
        next[set.key] = m;
    }
    return next;
};
