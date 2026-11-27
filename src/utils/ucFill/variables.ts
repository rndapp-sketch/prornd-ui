/**
 * The named figures a UC format can use (design §6), how a field's value is worked out,
 * and how it is written into the document. Adding a figure = adding one entry here.
 */
import { ToWords } from 'to-words';
import { BASE_FUNCTIONS, FormulaError, evaluateFormula } from './expr';
import type { UCFigures, Metrics } from './figures';
import type { FieldFormat, FieldSource, GroupMetric, GroupSet, HeadMapping, UCFieldDef } from './types';

export interface FillContext {
    /** The UC Request (project, sanction and period fields). */
    doc: Record<string, unknown>;
    deptName?: string;
    figures: UCFigures | null;
    headMapping: HeadMapping;
    groupSets: GroupSet[];
}

export type VarValue = number | string | null;

export interface VariableDef {
    key: string;
    label: string;
    group: string;
    format: FieldFormat;
    /** Where the value comes from, shown when Staff checks it. */
    source: string;
    get: (ctx: FillContext) => VarValue;
}

const str = (v: unknown) => (v === null || v === undefined || v === '' ? null : String(v));
const totals = (ctx: FillContext): Metrics | null => ctx.figures?.totals ?? null;
const metric = (k: keyof Metrics) => (ctx: FillContext) => totals(ctx)?.[k] ?? null;
const shortFy = (from?: unknown) => {
    const f = str(from);
    return f && /^\d{4}-04-01$/.test(f) ? `${f.slice(0, 4)}-${String(Number(f.slice(0, 4)) + 1).slice(2)}` : null;
};

const LEDGER = 'UC Ledger (Accounts), for the UC period';

export const UC_VARIABLES: VariableDef[] = [
    // Project
    { key: 'project_no', label: 'Project number', group: 'Project', format: 'text', source: 'Project', get: (c) => str(c.doc.project_no) },
    { key: 'project_title', label: 'Project title', group: 'Project', format: 'text', source: 'Project', get: (c) => str(c.doc.project_title) },
    { key: 'pi_name', label: 'Principal Investigator', group: 'Project', format: 'text', source: 'Project', get: (c) => str(c.doc.principal_investigator_name) },
    { key: 'applicant_name', label: 'Applicant name', group: 'Project', format: 'text', source: 'UC Request', get: (c) => str(c.doc.pi_name || c.doc.principal_investigator_name) },
    { key: 'department', label: 'Department', group: 'Project', format: 'text', source: 'Project', get: (c) => str(c.deptName) },
    { key: 'funding_agency', label: 'Funding agency', group: 'Project', format: 'text', source: 'Project', get: (c) => str(c.doc.funding_agency_name) },
    { key: 'scheme', label: 'Scheme', group: 'Project', format: 'text', source: 'Project', get: (c) => str(c.doc.funding_agency_scheme) },
    { key: 'project_start', label: 'Project start date', group: 'Project', format: 'date', source: 'Project', get: (c) => str(c.doc.prj_start_date) },
    { key: 'project_end', label: 'Project end date', group: 'Project', format: 'date', source: 'Project', get: (c) => str(c.doc.prj_end_date) },
    { key: 'institute_name', label: 'Institute name', group: 'Project', format: 'text', source: 'Fixed', get: () => 'Indian Institute of Technology Guwahati' },
    // Sanction
    { key: 'sanction_letter_no', label: 'Sanction letter no.', group: 'Sanction', format: 'text', source: 'UC Request (sanction)', get: (c) => str(c.doc.sanctioned_letter_no) },
    { key: 'sanction_letter_date', label: 'Sanction letter date', group: 'Sanction', format: 'date', source: 'UC Request (sanction)', get: (c) => str(c.doc.sanctioned_letter_date) },
    { key: 'total_sanction_amount', label: 'Total sanctioned amount', group: 'Sanction', format: 'amount', source: 'UC Request (sanction)', get: (c) => (c.doc.total_sanction_amount == null ? null : Number(c.doc.total_sanction_amount)) },
    // Period
    { key: 'period_from', label: 'Period from', group: 'UC period', format: 'date', source: 'UC Request', get: (c) => str(c.doc.uc_period_from) },
    { key: 'period_to', label: 'Period to (as on)', group: 'UC period', format: 'date', source: 'UC Request', get: (c) => str(c.doc.uc_period_to) },
    { key: 'period_fy', label: 'Financial year, e.g. 2026-27', group: 'UC period', format: 'text', source: 'UC Request', get: (c) => shortFy(c.doc.uc_period_from) },
    { key: 'period_fy_long', label: 'Financial year, e.g. 2026-2027', group: 'UC period', format: 'text', source: 'UC Request', get: (c) => { const s = shortFy(c.doc.uc_period_from); return s ? `${s.slice(0, 4)}-${Number(s.slice(0, 4)) + 1}` : null; } },
    { key: 'uc_type', label: 'UC type', group: 'UC period', format: 'text', source: 'UC Request', get: (c) => str(c.doc.uc_type) },
    { key: 'today', label: "Today's date", group: 'UC period', format: 'date', source: 'Fixed', get: () => new Date().toISOString().slice(0, 10) },
    // Ledger figures for the period (all heads)
    { key: 'opening_balance', label: 'Unspent balance brought forward (opening)', group: 'Ledger (all heads)', format: 'amount', source: LEDGER, get: metric('opening') },
    { key: 'fund_received', label: 'Grant received in the period', group: 'Ledger (all heads)', format: 'amount', source: LEDGER, get: metric('received') },
    { key: 'total_available', label: 'Total funds available (opening + received)', group: 'Ledger (all heads)', format: 'amount', source: LEDGER, get: metric('available') },
    { key: 'committed', label: 'Committed in the period', group: 'Ledger (all heads)', format: 'amount', source: LEDGER, get: metric('committed') },
    { key: 'expenditure', label: 'Expenditure (paid) in the period', group: 'Ledger (all heads)', format: 'amount', source: LEDGER, get: metric('paid') },
    { key: 'closing_balance', label: 'Closing (unspent) balance', group: 'Ledger (all heads)', format: 'amount', source: LEDGER, get: metric('closing') },
    { key: 'cumulative_received', label: 'Total received up to the period end', group: 'Ledger (all heads)', format: 'amount', source: LEDGER, get: metric('cumulative_received') },
    { key: 'cumulative_expenditure', label: 'Total expenditure up to the period end', group: 'Ledger (all heads)', format: 'amount', source: LEDGER, get: metric('cumulative_paid') },
    { key: 'outstanding_commitments', label: 'Committed but not yet paid (up to the period end)', group: 'Ledger (all heads)', format: 'amount', source: LEDGER, get: (c) => { const t = totals(c); return t ? Math.max(0, Math.round((t.cumulative_committed - t.cumulative_paid) * 100) / 100) : null; } },
];

export const VARIABLE_BY_KEY = new Map(UC_VARIABLES.map((v) => [v.key, v]));

const numericVar = (ctx: FillContext, key: string): number | undefined => {
    const v = VARIABLE_BY_KEY.get(key)?.get(ctx);
    return typeof v === 'number' ? v : undefined;
};

/** The sum of one metric over the heads mapped to a group. null while any head is unmapped. */
export function groupValue(ctx: FillContext, setKey: string, group: string, m: GroupMetric): number | null {
    const figures = ctx.figures;
    if (!figures) return null;
    const mapping = ctx.headMapping[setKey] || {};
    if (figures.heads.some((h) => !mapping[String(h.id)])) return null;
    const total = figures.heads
        .filter((h) => mapping[String(h.id)] === group)
        .reduce((s, h) => s + h.metrics[m], 0);
    return Math.round(total * 100) / 100;
}

export interface FieldResult {
    value: VarValue;
    error?: string;
    /** What Staff should compare against, e.g. "UC Ledger: Expenditure (paid) in the period". */
    explain: string;
}

export function evaluateField(field: UCFieldDef, ctx: FillContext): FieldResult {
    const src: FieldSource = field.source;
    if (src.kind === 'manual') return { value: null, explain: 'Entered by hand' };
    if (src.kind === 'var') {
        const def = VARIABLE_BY_KEY.get(src.key);
        if (!def) return { value: null, error: `Unknown figure "${src.key}"`, explain: '' };
        if (def.source === LEDGER && !ctx.figures) return { value: null, error: 'The ledger is still loading', explain: `${def.source}: ${def.label}` };
        return { value: def.get(ctx), explain: `${def.source}: ${def.label}` };
    }
    if (src.kind === 'group') {
        const set = ctx.groupSets.find((s) => s.key === src.set);
        const v = groupValue(ctx, src.set, src.group, src.metric);
        if (v === null) return { value: null, error: 'Map every head first (Head groups)', explain: '' };
        return { value: v, explain: `UC Ledger: ${src.metric} of heads in "${src.group}" (${set?.label || src.set})` };
    }
    try {
        const value = evaluateFormula(src.expr, {
            variable: (name) => numericVar(ctx, name),
            functions: {
                ...BASE_FUNCTIONS,
                group: (setKey, group, m) => {
                    const v = groupValue(ctx, String(setKey), String(group), String(m) as GroupMetric);
                    if (v === null) throw new FormulaError('Map every head first (Head groups)');
                    return v;
                },
            },
        });
        return { value: Math.round(value * 100) / 100, explain: `Formula: ${src.expr}` };
    } catch (e) {
        return { value: null, error: (e as Error).message, explain: `Formula: ${src.expr}` };
    }
}

const toWords = new ToWords({ localeCode: 'en-IN', converterOptions: { currency: true, ignoreDecimal: false, ignoreZeroCurrency: false } });

/** A value as it is written into the document. */
export function formatValue(value: VarValue, format: FieldFormat): string {
    if (value === null || value === undefined || value === '') return '';
    if (format === 'text') return String(value);
    if (format === 'date') {
        const s = String(value).slice(0, 10);
        return /^\d{4}-\d{2}-\d{2}$/.test(s) ? `${s.slice(8, 10)}-${s.slice(5, 7)}-${s.slice(0, 4)}` : String(value);
    }
    const num = typeof value === 'number' ? value : Number(String(value).replace(/[₹,\s]/g, ''));
    if (!isFinite(num)) return String(value);
    if (format === 'words') return toWords.convert(num);
    if (format === 'number') return String(num);
    return num.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

export const FORMAT_LABELS: Record<FieldFormat, string> = {
    amount: 'Amount (4,20,000.00)',
    number: 'Plain number',
    words: 'Amount in words',
    date: 'Date (DD-MM-YYYY)',
    text: 'Text',
};
