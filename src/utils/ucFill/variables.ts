/**
 * The named figures a UC format can use (design §6), how a field's value is worked out,
 * and how it is written into the document. Adding a figure = adding one entry here.
 */
import { ToWords } from 'to-words';
import { BASE_FUNCTIONS, FormulaError, evaluateFormula } from './expr';
import { sanctionedFor, type UCFigures, type Metrics, type SanctionInfo } from './figures';
import { HEAD_METRICS, type FieldFormat, type FieldSource, type GroupMetric, type GroupSet, type HeadMapping, type HeadMetric, type UCFieldDef } from './types';

export interface FillContext {
    /** The UC Request (project, sanction and period fields). */
    doc: Record<string, unknown>;
    deptName?: string;
    figures: UCFigures | null;
    headMapping: HeadMapping;
    groupSets: GroupSet[];
    /** The project's sanction (head-wise sanctioned amounts), when known. */
    sanction?: SanctionInfo | null;
}

export type VarValue = number | string | null;

export interface VariableDef {
    key: string;
    label: string;
    group: string;
    format: FieldFormat;
    /** Where the value comes from, shown when Staff checks it. */
    source: string;
    /** How agency formats word this figure, for suggestions. */
    synonyms?: string[];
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
    // The letter to the CA (Audited UC), typed by Staff on the request
    { key: 'ca_address', label: 'CA name and address', group: 'Letter to the CA', format: 'text', source: 'Request to CA', get: (c) => str(c.doc.ca_address) },
    { key: 'ca_ref_no', label: 'Letter reference number', group: 'Letter to the CA', format: 'text', source: 'Request to CA', get: (c) => str(c.doc.ca_ref_no) },
    { key: 'ca_ref_date', label: 'Letter date, e.g. 18.09.2024', group: 'Letter to the CA', format: 'text', source: 'Request to CA', get: (c) => str(c.doc.ca_ref_date)?.slice(0, 10).split('-').reverse().join('.') ?? null },
    { key: 'ca_references', label: 'Other references (one per line)', group: 'Letter to the CA', format: 'text', source: 'Request to CA', get: (c) => str(c.doc.ca_references) },
    // Ledger figures for the period (all heads)
    { key: 'opening_balance', label: 'Opening Balance (unspent, brought forward)', group: 'Ledger (all heads)', format: 'amount', source: LEDGER, get: metric('opening') },
    { key: 'fund_received', label: 'Fund Received in the period', group: 'Ledger (all heads)', format: 'amount', source: LEDGER, get: metric('received') },
    { key: 'total_available', label: 'Total Available (opening + received)', group: 'Ledger (all heads)', format: 'amount', source: LEDGER, get: metric('available') },
    { key: 'committed', label: 'Total Committed in the period', group: 'Ledger (all heads)', format: 'amount', source: LEDGER, get: metric('committed') },
    { key: 'expenditure', label: 'Total Paid (expenditure) in the period', group: 'Ledger (all heads)', format: 'amount', source: LEDGER, get: metric('paid') },
    { key: 'closing_balance', label: 'Available for Payment (closing balance)', group: 'Ledger (all heads)', format: 'amount', source: LEDGER, get: metric('closing') },
    { key: 'available_to_commit', label: 'Available to Commit (as on period end)', group: 'Ledger (all heads)', format: 'amount', source: LEDGER, get: metric('available_commit') },
    { key: 'cumulative_received', label: 'Total Fund Received to the period end', group: 'Ledger (all heads)', format: 'amount', source: LEDGER, get: metric('cumulative_received') },
    { key: 'cumulative_expenditure', label: 'Total Paid to the period end', group: 'Ledger (all heads)', format: 'amount', source: LEDGER, get: metric('cumulative_paid') },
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

/** One budget head's figure: sanctioned from the sanction, the rest from the UC ledger. null while loading. */
export function headValue(ctx: FillContext, head: { id?: number; name: string }, metric: HeadMetric): number | null {
    if (metric === 'sanctioned') return sanctionedFor(ctx.sanction, head.name) ?? (ctx.sanction ? 0 : null);
    if (!ctx.figures) return null;
    const h = ctx.figures.heads.find((x) => (head.id != null && x.id === head.id) || x.name.toLowerCase() === head.name.toLowerCase());
    // A head with no ledger activity up to the period end has nothing in or out
    return h ? h.metrics[metric] : 0;
}

export const headMetricLabel = (m: HeadMetric) => HEAD_METRICS.find((x) => x.key === m)?.label || m;

export interface FieldResult {
    value: VarValue;
    error?: string;
    /** What Staff should compare against, e.g. "UC Ledger: Expenditure (paid) in the period". */
    explain: string;
}

export function evaluateField(field: UCFieldDef, ctx: FillContext): FieldResult {
    const src: FieldSource = field.source;
    if (src.kind === 'manual') return { value: null, explain: 'Entered by hand' };
    if (src.kind === 'fixed') return { value: src.text, explain: 'Fixed text from the format layout' };
    if (src.kind === 'var') {
        const def = VARIABLE_BY_KEY.get(src.key);
        if (!def) return { value: null, error: `Unknown figure "${src.key}"`, explain: '' };
        if (def.source === LEDGER && !ctx.figures) return { value: null, error: 'The ledger is still loading', explain: `${def.source}: ${def.label}` };
        return { value: def.get(ctx), explain: `${def.source}: ${def.label}` };
    }
    if (src.kind === 'head') {
        const v = headValue(ctx, { id: src.headId, name: src.headName }, src.metric);
        if (v === null) return { value: null, error: src.metric === 'sanctioned' ? 'The sanction is still loading' : 'The ledger is still loading', explain: '' };
        return { value: v, explain: `${src.metric === 'sanctioned' ? 'Sanction' : 'UC Ledger'}: ${src.headName} — ${headMetricLabel(src.metric)}` };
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
                head: (name, m) => {
                    const v = headValue(ctx, { name: String(name) }, String(m) as HeadMetric);
                    if (v === null) throw new FormulaError('The ledger is still loading');
                    return v;
                },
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

/** The wording agency formats use for each figure (GFR 12-A, SERB / ANRF, DST, DBT, BRNS, ICMR). */
const SYNONYMS: Record<string, string[]> = {
    project_title: ['title of the project', 'name of the project', 'project title'],
    pi_name: ['name of the pi', 'principal investigator', 'name of pi', 'investigator'],
    funding_agency: ['agency', 'sanctioning authority', 'funding agency', 'name of the agency'],
    scheme: ['scheme', 'name of the scheme', 'programme'],
    project_start: ['date of commencement', 'commencement', 'start date'],
    project_end: ['date of completion', 'completion', 'end date'],
    institute_name: ['institute', 'institution', 'name of institute', 'grantee institution', 'organisation'],
    sanction_letter_no: ['sanction no', 'sanction order no', 'sanction letter', 'letter no', 'order no'],
    sanction_letter_date: ['sanction date', 'dated', 'date of sanction'],
    total_sanction_amount: ['total project cost', 'sanctioned cost', 'total sanctioned', 'sanctioned amount', 'project cost', 'funds allocated'],
    period_to: ['as on', 'up to', 'ending on', 'period ending'],
    period_from: ['from', 'period from'],
    period_fy: ['for the year', 'financial year', 'year'],
    period_fy_long: ['for the year', 'financial year', 'fy'],
    opening_balance: ['unspent balance', 'carried forward', 'brought forward', 'opening balance', 'unspent balance of grants received'],
    fund_received: ['grant received during the year', 'grants received', 'amount received', 'funds released', 'released', 'received during', 'grant received', 'funds assigned', 'releases'],
    total_available: ['total available funds', 'total funds available', 'total amount available', 'total'],
    committed: ['committed', 'commitment', 'committed liabilities'],
    expenditure: ['expenditure incurred', 'actual expenditure', 'expenditure', 'spent', 'amount utilised', 'utilised', 'utilized'],
    available_to_commit: ['available to commit', 'commitable balance', 'balance to commit'],
    closing_balance: ['available for payment', 'closing balance', 'unspent', 'balance', 'unspent balance carried forward', 'amount to be carried forward'],
    cumulative_received: ['total received', 'cumulative receipt', 'funds received till'],
    cumulative_expenditure: ['total expenditure', 'cumulative expenditure'],
    outstanding_commitments: ['outstanding', 'liabilities', 'pending payment'],
    uc_type: ['provisional', 'audited', 'type of uc'],
    today: ['date', 'place and date'],
};
UC_VARIABLES.forEach((v) => { v.synonyms = SYNONYMS[v.key] || []; });

const STOP = new Set(['the', 'of', 'in', 'on', 'to', 'for', 'and', 'a', 'an', 'is', 'by', 'at', 'as', 'rs', 'inr', 'during', 'this', 'that', 'be', 'with', 'from', 'any', 'if']);
// Plural / singular alike ("grants" = "grant", "balances" = "balance")
const stem = (w: string) => (w.length > 3 && w.endsWith('s') && !w.endsWith('ss') ? w.slice(0, -1) : w);
const words = (s: string) => s.toLowerCase().replace(/[^a-z0-9 ]+/g, ' ').split(' ').filter((w) => w.length > 1 && !STOP.has(w)).map(stem);

/** Figures that fit the words around a blank, best first (simple word overlap; Staff picks). */
export function suggestVariables(context: string, limit = 6): VariableDef[] {
    const ctx = context.toLowerCase();
    const ctxWords = new Set(words(context));
    if (!ctxWords.size) return [];
    return UC_VARIABLES
        .map((v) => {
            let score = 0;
            for (const phrase of [...(v.synonyms || []), v.label]) {
                const pw = words(phrase);
                if (!pw.length) continue;
                const hits = pw.filter((w) => ctxWords.has(w)).length;
                // A whole phrase found counts most, the more so the longer it is ("year" alone says little)
                const whole = ctx.includes(phrase.toLowerCase()) || words(context).join(' ').includes(pw.join(' ')) ? 2 * Math.min(1, pw.length / 3) : 0;
                score = Math.max(score, hits / pw.length + whole);
            }
            return { v, score };
        })
        .filter((x) => x.score >= 0.5)
        .sort((a, b) => b.score - a.score)
        .slice(0, limit)
        .map((x) => x.v);
}

// ---------------------------------------------------------------- head-wise figures for search / suggestions

export interface HeadOption {
    key: string;
    label: string;
    group: string;
    source: Extract<FieldSource, { kind: 'head' }>;
}

/** Every head × figure the project has (ledger heads, heads only in the sanction, and `extra`, e.g. all budget heads when setting up a template). */
export function headOptions(ctx: FillContext, extra: { id: number; name: string }[] = []): HeadOption[] {
    const heads = new Map<string, { id: number; name: string }>();
    extra.forEach((h) => heads.set(h.name.toLowerCase(), h));
    ctx.figures?.heads.forEach((h) => heads.set(h.name.toLowerCase(), { id: h.id, name: h.name }));
    ctx.sanction?.heads.forEach((h) => { if (!heads.has(h.name.toLowerCase())) heads.set(h.name.toLowerCase(), { id: -1, name: h.name }); });
    const out: HeadOption[] = [];
    heads.forEach((h) => HEAD_METRICS.forEach((m) => out.push({
        key: `head:${h.name}:${m.key}`,
        label: `${h.name} — ${m.label}`,
        group: `Head: ${h.name}`,
        source: { kind: 'head', headId: h.id, headName: h.name, metric: m.key },
    })));
    return out;
}

const METRIC_WORDS: [HeadMetric, RegExp][] = [
    ['sanctioned', /sanction|allocat|approved|budget/],
    ['opening', /unspent|brought forward|carried forward|opening/],
    ['received', /receiv|releas|assigned|grant/],
    ['paid', /expend|spent|utili[sz]|used|incurred|actual/],
    ['available_commit', /available to commit|commitable/],
    ['committed', /commit/],
    ['closing', /available for payment|balance|closing|remaining|unspent/],
    ['available', /available|total fund/],
];

/** Head figures that fit the words around a blank: the head named there, and the figure its words point at. */
export function suggestHeadOptions(context: string, options: HeadOption[], limit = 4): HeadOption[] {
    const ctx = context.toLowerCase();
    const named = Array.from(new Set(options.map((o) => o.source.headName))).filter((h) => ctx.includes(h.toLowerCase()));
    if (!named.length) return [];
    const metrics = METRIC_WORDS.filter(([, re]) => re.test(ctx)).map(([m]) => m);
    const wanted: HeadMetric[] = metrics.length ? metrics : ['received', 'paid', 'closing'];
    return named.flatMap((h) => wanted.map((m) => options.find((o) => o.source.headName === h && o.source.metric === m)))
        .filter((o): o is HeadOption => !!o)
        .slice(0, limit);
}

/** What fills a field, in a few words (shown on the chips when setting up a template). */
export function describeSource(f: UCFieldDef, groupSets: GroupSet[] = []): string {
    const s = f.source;
    if (s.kind === 'var') return VARIABLE_BY_KEY.get(s.key)?.label || s.key;
    if (s.kind === 'head') return `${s.headName} — ${HEAD_METRICS.find((m) => m.key === s.metric)?.short || s.metric}`;
    if (s.kind === 'group') return `${s.group} (${groupSets.find((g) => g.key === s.set)?.label || s.set}) — ${HEAD_METRICS.find((m) => m.key === s.metric)?.short || s.metric}`;
    if (s.kind === 'formula') return `ƒ ${s.expr}`;
    if (s.kind === 'fixed') return s.text;
    return 'Typed in each UC';
}
