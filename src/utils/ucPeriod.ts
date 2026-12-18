/**
 * The period a UC Request covers: a financial year, since the project started (counted
 * from the sanction letter date), or a custom date range. Stored as uc_period_kind / uc_period_from / uc_period_to (ISO dates);
 * the server re-checks the same rules (UCRequest._validate_period).
 */

import { todayIso } from '@/utils/auditedUc';

export const UC_PERIOD_KINDS = ['Financial year', 'Since inception', 'Custom'] as const;
export type UCPeriodKind = (typeof UC_PERIOD_KINDS)[number];

export const UC_PERIOD_KIND_LABELS: Record<UCPeriodKind, string> = {
    'Financial year': 'Financial year (1 April – 31 March)',
    'Since inception': 'Since the project started',
    Custom: 'Custom date range',
};

/** "2026-2027" → 1 April 2026 – 31 March 2027. */
export const fyRange = (fy: string) => {
    const start = Number(fy.slice(0, 4));
    return { from: `${start}-04-01`, to: `${start + 1}-03-31` };
};

/** The "2026-2027" year a from/to pair spans exactly, or "" if it isn't a whole FY. */
export const fyOf = (from?: string | null, to?: string | null) => {
    if (!from || !to || !/^\d{4}-04-01$/.test(from)) return '';
    const fy = `${from.slice(0, 4)}-${Number(from.slice(0, 4)) + 1}`;
    return fyRange(fy).to === to ? fy : '';
};

/** Dates a ledger report covers, both included; "" leaves that end open. */
export interface DateRange { from: string; to: string }

const fmt = (iso?: string | null) =>
    iso ? new Date(`${iso}T00:00:00`).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' }) : '';

/** e.g. "01 Apr 2026 – 31 Mar 2027" */
export const rangeLabel = ({ from, to }: DateRange) => `${from ? fmt(from) : 'Start'} – ${to ? fmt(to) : 'Today'}`;

/** e.g. "FY 2026-2027 (01 Apr 2026 – 31 Mar 2027)", or "" when no period is set. */
export const ucPeriodLabel = (doc: { uc_period_kind?: string | null; uc_period_from?: string | null; uc_period_to?: string | null }) => {
    const { uc_period_kind: kind, uc_period_from: from, uc_period_to: to } = doc;
    if (!kind || !to) return '';
    const range = `${from ? fmt(from) : '…'} – ${fmt(to)}`;
    if (kind === 'Financial year') {
        const fy = fyOf(from, to);
        return fy ? `FY ${fy} (${range})` : range;
    }
    if (kind === 'Since inception') return `Since inception (${range})`;
    return range;
};

/** Where "Since the project started" counts from: the sanction letter date, else the project start date. */
export const inceptionDate = (doc: { sanctioned_letter_date?: string | null; prj_start_date?: string | null }) =>
    doc.sanctioned_letter_date || doc.prj_start_date || null;

/** Keeps a "Since the project started" period on the sanction letter date when that date changes. */
export const withInceptionStart = <T extends { uc_period_kind?: string | null; sanctioned_letter_date?: string | null; prj_start_date?: string | null }>(doc: T): T =>
    doc.uc_period_kind === 'Since inception' && inceptionDate(doc) ? { ...doc, uc_period_from: inceptionDate(doc) } : doc;

/** Notice for a chosen period (not a financial year) that has not ended yet, else "". */
export const ucFuturePeriodNote = (doc: { uc_period_kind?: string | null; uc_period_to?: string | null }) =>
    doc.uc_period_kind && doc.uc_period_kind !== 'Financial year' && doc.uc_period_to && doc.uc_period_to > todayIso()
        ? `The period ends on a future date. The UC will be prepared only after ${fmt(doc.uc_period_to)}.`
        : '';

/** Problems that block saving / submitting, and notes that only warn. */
export const checkUcPeriod = (
    doc: { uc_period_kind?: string | null; uc_period_from?: string | null; uc_period_to?: string | null },
    project: { prj_start_date?: string | null; prj_end_date?: string | null },
) => {
    const errors: string[] = [];
    const warnings: string[] = [];
    const { uc_period_kind: kind, uc_period_from: from, uc_period_to: to } = doc;
    if (!kind) errors.push('Select the UC period.');
    else {
        if (!from) errors.push('Enter the period start date.');
        if (!to) errors.push('Enter the period end date.');
    }
    if (from && to && from > to) errors.push('The period cannot end before it starts.');
    if (project.prj_start_date && to && to < project.prj_start_date) errors.push('The period ends before the project started.');
    if (project.prj_start_date && from && from < project.prj_start_date && kind !== 'Since inception') {
        warnings.push(`The period starts before the project start date (${fmt(project.prj_start_date)}).`);
    }
    if (project.prj_end_date && to && to > project.prj_end_date) {
        warnings.push(`The period ends after the project end date (${fmt(project.prj_end_date)}).`);
    }
    return { errors, warnings };
};
