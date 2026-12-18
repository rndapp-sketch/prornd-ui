import { CheckCircle2, RotateCcw, Trash2 } from 'lucide-react';
import { cn } from '@/lib/utils';
import { inputCls, labelCls } from '@/components/UCRequestShared';
import { GROUP_METRICS, HEAD_METRICS, type FieldFormat, type FieldSource, type FieldValue, type GroupSet, type HeadMetric, type UCFieldDef } from '@/utils/ucFill/types';
import { FORMAT_LABELS, UC_VARIABLES, type FieldResult } from '@/utils/ucFill/variables';

const groupedVariables = UC_VARIABLES.reduce<Record<string, typeof UC_VARIABLES>>((acc, v) => {
    (acc[v.group] ||= []).push(v);
    return acc;
}, {});

export interface HeadChoice { id: number; name: string }

const defaultSource = (kind: FieldSource['kind'], groupSets: GroupSet[], heads: HeadChoice[] = []): FieldSource => {
    if (kind === 'head') return { kind, headId: heads[0]?.id ?? -1, headName: heads[0]?.name ?? '', metric: 'paid' };
    if (kind === 'var') return { kind, key: 'expenditure' };
    if (kind === 'formula') return { kind, expr: 'opening_balance + fund_received - expenditure' };
    if (kind === 'group') return { kind, set: groupSets[0]?.key || '', group: groupSets[0]?.groups[0] || '', metric: 'paid' };
    if (kind === 'fixed') return { kind, text: '' };
    return { kind: 'manual' };
};

/** The selected field: what fills it, its value, and the check. */
export const FieldInspector = ({ field, result, value, editable, groupSets, heads, templateMode, onChange, onValue, onDelete }: {
    field: UCFieldDef;
    result: FieldResult | undefined;
    value: FieldValue | undefined;
    editable: boolean;
    groupSets: GroupSet[];
    /** The project's budget heads (ledger + sanction), for "a budget head's figure". */
    heads: HeadChoice[];
    /** Setting up a library format's fields: no values or checks, only what fills each field. */
    templateMode?: boolean;
    onChange: (field: UCFieldDef) => void;
    onValue: (value: FieldValue) => void;
    onDelete: () => void;
}) => {
    const src = field.source;
    const v: FieldValue = value ?? { value: '', auto: null, overridden: false, checked: false };
    const setSource = (s: FieldSource) => onChange({ ...field, source: s });
    const set = groupSets.find((g) => src.kind === 'group' && g.key === src.set);

    const valueCls = cn(inputCls, v.overridden && 'border-amber-400 bg-amber-50/50');
    const setText = (text: string) =>
        onValue({ ...v, value: text, overridden: src.kind !== 'manual' && text !== (v.auto ?? ''), checked: false });

    return (
        <div className="space-y-4 text-sm">
            <div>
                <label className={labelCls}>Field name</label>
                <input className={inputCls} disabled={!editable} value={field.label || ''} placeholder={field.original || 'e.g. Expenditure incurred'}
                    onChange={(e) => onChange({ ...field, label: e.target.value })} />
                {field.original && <p className="mt-1 text-[11px] text-zinc-400">Replaces “{field.original.length > 60 ? `${field.original.slice(0, 60)}…` : field.original}” in the format.</p>}
            </div>

            <div>
                <label className={labelCls}>Filled from</label>
                <select className={inputCls} disabled={!editable} value={src.kind}
                    onChange={(e) => setSource(defaultSource(e.target.value as FieldSource['kind'], groupSets, heads))}>
                    <option value="var">A ledger / project figure</option>
                    <option value="head" disabled={!heads.length}>A budget head&apos;s figure (from the ledger / sanction)</option>
                    <option value="formula">A formula</option>
                    <option value="group" disabled={!groupSets.length}>A head group (Recurring, agency head rows, …){groupSets.length ? '' : ' — add one in Head groups'}</option>
                    <option value="fixed">Fixed text (the same in every UC)</option>
                    <option value="manual">{templateMode ? 'Typed in each UC (Staff types it every time)' : 'Typed by hand'}</option>
                </select>
            </div>

            {src.kind === 'var' && (
                <div>
                    <label className={labelCls}>Figure</label>
                    <select className={inputCls} disabled={!editable} value={src.key} onChange={(e) => {
                        const def = UC_VARIABLES.find((x) => x.key === e.target.value);
                        onChange({ ...field, source: { kind: 'var', key: e.target.value }, format: def?.format ?? field.format });
                    }}>
                        {Object.entries(groupedVariables).map(([g, list]) => (
                            <optgroup key={g} label={g}>{list.map((x) => <option key={x.key} value={x.key}>{x.label}</option>)}</optgroup>
                        ))}
                    </select>
                </div>
            )}

            {src.kind === 'fixed' && (
                <div>
                    <label className={labelCls}>Text</label>
                    <input className={inputCls} disabled={!editable} value={src.text} placeholder="Leave empty to remove the format's text here"
                        onChange={(e) => setSource({ kind: 'fixed', text: e.target.value })} />
                    <p className="mt-1 text-[11px] text-zinc-400">Goes into every UC that uses this {templateMode ? 'format' : 'layout'}.</p>
                </div>
            )}

            {src.kind === 'head' && (
                <div className="grid grid-cols-1 gap-2">
                    <div>
                        <label className={labelCls}>Budget head</label>
                        <select className={inputCls} disabled={!editable} value={src.headName}
                            onChange={(e) => { const h = heads.find((x) => x.name === e.target.value); if (h) setSource({ ...src, headId: h.id, headName: h.name }); }}>
                            {!heads.some((h) => h.name === src.headName) && <option value={src.headName}>{src.headName || 'Choose…'}</option>}
                            {heads.map((h) => <option key={`${h.id}|${h.name}`} value={h.name}>{h.name}</option>)}
                        </select>
                    </div>
                    <div>
                        <label className={labelCls}>Figure</label>
                        <select className={inputCls} disabled={!editable} value={src.metric} onChange={(e) => setSource({ ...src, metric: e.target.value as HeadMetric })}>
                            {HEAD_METRICS.map((m) => <option key={m.key} value={m.key}>{m.label}</option>)}
                        </select>
                    </div>
                </div>
            )}

            {src.kind === 'formula' && (
                <div>
                    <label className={labelCls}>Formula</label>
                    <textarea rows={2} className={cn(inputCls, 'font-mono text-xs resize-none')} disabled={!editable} value={src.expr}
                        onChange={(e) => setSource({ kind: 'formula', expr: e.target.value })} />
                    <p className="mt-1 text-[11px] text-zinc-400 leading-snug">
                        Use figure names with + − × ÷ and brackets, e.g. <code>opening_balance + fund_received - expenditure</code>,
                        <code>head("GST", "paid")</code> or <code>group("budget_type", "Recurring", "paid")</code>. Functions: sum, min, max, round, abs.
                    </p>
                    <details className="mt-1 text-[11px] text-zinc-500">
                        <summary className="cursor-pointer">Figure names</summary>
                        <ul className="mt-1 max-h-32 overflow-y-auto font-mono">
                            {UC_VARIABLES.filter((x) => x.format === 'amount').map((x) => <li key={x.key}>{x.key} — <span className="font-sans">{x.label}</span></li>)}
                        </ul>
                    </details>
                </div>
            )}

            {src.kind === 'group' && (
                <div className="grid grid-cols-1 gap-2">
                    <div>
                        <label className={labelCls}>Group set</label>
                        <select className={inputCls} disabled={!editable} value={src.set}
                            onChange={(e) => { const s = groupSets.find((g) => g.key === e.target.value); setSource({ ...src, set: e.target.value, group: s?.groups[0] || '' }); }}>
                            {groupSets.map((g) => <option key={g.key} value={g.key}>{g.label}</option>)}
                        </select>
                    </div>
                    <div>
                        <label className={labelCls}>Group</label>
                        <select className={inputCls} disabled={!editable} value={src.group} onChange={(e) => setSource({ ...src, group: e.target.value })}>
                            {(set?.groups || []).map((g) => <option key={g}>{g}</option>)}
                        </select>
                    </div>
                    <div>
                        <label className={labelCls}>Figure</label>
                        <select className={inputCls} disabled={!editable} value={src.metric} onChange={(e) => setSource({ ...src, metric: e.target.value as typeof src.metric })}>
                            {GROUP_METRICS.map((m) => <option key={m.key} value={m.key}>{m.label}</option>)}
                        </select>
                    </div>
                </div>
            )}

            <div>
                <label className={labelCls}>Written as</label>
                <select className={inputCls} disabled={!editable} value={field.format} onChange={(e) => onChange({ ...field, format: e.target.value as FieldFormat })}>
                    {(Object.keys(FORMAT_LABELS) as FieldFormat[]).map((f) => <option key={f} value={f}>{FORMAT_LABELS[f]}</option>)}
                </select>
            </div>

            {templateMode ? (
                <p className="text-[11px] text-zinc-500 rounded-lg bg-zinc-50 dark:bg-zinc-800/50 p-3">
                    When a UC uses this format, this field is filled from what you chose above; Staff checks the value there.
                </p>
            ) : (
            <div className="rounded-lg border border-zinc-200 dark:border-zinc-700 p-3 space-y-2">
                {src.kind !== 'manual' && (
                    <div>
                        <p className="text-[10px] font-bold uppercase tracking-wider text-zinc-500">Worked out</p>
                        {result?.error
                            ? <p className="text-red-600 text-xs">{result.error}</p>
                            : <p className="font-semibold text-zinc-900 dark:text-zinc-100 tabular-nums">{v.auto || '—'}</p>}
                        {result?.explain && <p className="text-[11px] text-zinc-400">{result.explain}</p>}
                    </div>
                )}
                <div>
                    <label className={labelCls}>{src.kind === 'manual' ? 'Value' : 'Value in the document'}</label>
                    <div className="flex gap-2">
                        {/* Several lines (an address): an <input> would drop the line breaks */}
                        {/\n/.test(`${v.value}${v.auto ?? ''}`)
                            ? <textarea rows={5} className={valueCls} disabled={!editable} value={v.value} onChange={(e) => setText(e.target.value)} />
                            : <input className={valueCls} disabled={!editable} value={v.value} onChange={(e) => setText(e.target.value)} />}
                        {v.overridden && editable && (
                            <button title="Use the worked-out value again" onClick={() => onValue({ ...v, value: v.auto ?? '', overridden: false, checked: false })}
                                className="px-2 rounded-lg border border-zinc-200 text-zinc-500 hover:text-[#D97757]"><RotateCcw className="w-4 h-4" /></button>
                        )}
                    </div>
                    {v.overridden && <p className="mt-1 text-[11px] text-amber-700">Typed over the worked-out value ({v.auto || 'empty'}). The PI and approvers see this.</p>}
                </div>
                <label className={cn('flex items-center gap-2 font-semibold', v.checked ? 'text-emerald-700' : 'text-zinc-700 dark:text-zinc-300')}>
                    <input type="checkbox" disabled={!editable || (!v.value && src.kind !== 'manual')} checked={v.checked} onChange={(e) => onValue({ ...v, checked: e.target.checked })} />
                    <CheckCircle2 className="w-4 h-4" /> Checked against the ledger
                </label>
            </div>
            )}

            {editable && (
                <button onClick={onDelete} className="inline-flex items-center gap-1.5 text-xs text-red-600 hover:underline">
                    <Trash2 className="w-3.5 h-3.5" /> Remove this field (the original text comes back)
                </button>
            )}
        </div>
    );
};
