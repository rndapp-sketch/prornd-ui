import { useState } from 'react';
import { Plus, Trash2 } from 'lucide-react';
import { cn } from '@/lib/utils';
import { inputCls, labelCls } from '@/components/UCRequestShared';
import { GROUP_SET_PRESETS, type GroupSet, type HeadMapping } from '@/utils/ucFill/types';
import type { HeadFigures } from '@/utils/ucFill/figures';

const slug = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '') || 'set';

/**
 * How the format groups budget heads, and which group each of this project's heads goes
 * to for this UC (design §11.2). Nothing is guessed except an exact name match.
 */
export const HeadGroupsPanel = ({ groupSets, onGroupSets, heads, headMapping, onHeadMapping, editable }: {
    groupSets: GroupSet[];
    onGroupSets: (sets: GroupSet[]) => void;
    heads: HeadFigures[];
    headMapping: HeadMapping;
    onHeadMapping: (m: HeadMapping) => void;
    editable: boolean;
}) => {
    const [label, setLabel] = useState('');
    const [groups, setGroups] = useState('');

    const addSet = (set: GroupSet) => {
        if (groupSets.some((g) => g.key === set.key)) return;
        onGroupSets([...groupSets, set]);
    };
    const addCustom = () => {
        const list = groups.split('\n').map((g) => g.trim()).filter(Boolean);
        if (!label.trim() || list.length < 2) return;
        let key = slug(label);
        while (groupSets.some((g) => g.key === key)) key += '_2';
        addSet({ key, label: label.trim(), groups: Array.from(new Set(list)) });
        setLabel('');
        setGroups('');
    };
    const removeSet = (key: string) => {
        onGroupSets(groupSets.filter((g) => g.key !== key));
        const next = { ...headMapping };
        delete next[key];
        onHeadMapping(next);
    };
    const setHead = (setKey: string, headId: string, group: string) =>
        onHeadMapping({ ...headMapping, [setKey]: { ...(headMapping[setKey] || {}), [headId]: group } });

    return (
        <div className="space-y-5 text-sm">
            <p className="text-xs text-zinc-500 leading-snug">
                Formats often total the heads in their own way: Recurring / Non-Recurring, GFR 12-A grant-in-aid types, or the
                agency&apos;s own head rows. Add those groups here, then put each of this project&apos;s heads into one. Fields can then
                use a group&apos;s figures.
            </p>

            {groupSets.map((set) => {
                const mapping = headMapping[set.key] || {};
                const unmapped = heads.filter((h) => !mapping[String(h.id)]).length;
                return (
                    <div key={set.key} className="rounded-lg border border-zinc-200 dark:border-zinc-700">
                        <div className="flex items-center gap-2 px-3 py-2 border-b border-zinc-100 dark:border-zinc-800">
                            <p className="font-semibold text-zinc-900 dark:text-zinc-100 flex-1">{set.label}</p>
                            <span className={cn('text-[10px] font-semibold px-2 py-0.5 rounded-full', unmapped ? 'bg-amber-50 text-amber-700' : 'bg-emerald-50 text-emerald-700')}>
                                {unmapped ? `${unmapped} head(s) to map` : 'All heads mapped'}
                            </span>
                            {editable && <button onClick={() => removeSet(set.key)} className="p-1 text-zinc-400 hover:text-red-600" title="Remove this group set"><Trash2 className="w-3.5 h-3.5" /></button>}
                        </div>
                        <div className="p-3 space-y-2">
                            <p className="text-[11px] text-zinc-500">Groups: {set.groups.join(' · ')} — formula name <code>{set.key}</code></p>
                            {heads.length === 0 && <p className="text-xs text-zinc-500">No heads with ledger activity in the period.</p>}
                            {heads.map((h) => (
                                <div key={h.id} className="grid grid-cols-[1fr_auto] gap-2 items-center">
                                    <span className="text-xs text-zinc-700 dark:text-zinc-300 truncate">{h.name}</span>
                                    <select disabled={!editable} value={mapping[String(h.id)] || ''} onChange={(e) => setHead(set.key, String(h.id), e.target.value)}
                                        className={cn(inputCls, 'py-1 text-xs w-48', !mapping[String(h.id)] && 'border-amber-400')}>
                                        <option value="">Choose…</option>
                                        {set.groups.map((g) => <option key={g}>{g}</option>)}
                                    </select>
                                </div>
                            ))}
                        </div>
                    </div>
                );
            })}

            {editable && (
                <div className="rounded-lg border border-dashed border-zinc-300 dark:border-zinc-700 p-3 space-y-3">
                    <p className="text-[10px] font-bold uppercase tracking-wider text-zinc-500">Add a group set</p>
                    <div className="flex flex-wrap gap-2">
                        {GROUP_SET_PRESETS.map((p) => (
                            <button key={p.key} disabled={groupSets.some((g) => g.key === p.key)} onClick={() => addSet(p)}
                                className="inline-flex items-center gap-1 px-2 py-1 rounded-md border border-zinc-200 text-xs hover:border-[#D97757] disabled:opacity-40">
                                <Plus className="w-3 h-3" /> {p.label}
                            </button>
                        ))}
                    </div>
                    <div>
                        <label className={labelCls}>Or the format&apos;s own rows</label>
                        <input className={inputCls} placeholder="Name, e.g. BRNS head rows" value={label} onChange={(e) => setLabel(e.target.value)} />
                        <textarea rows={4} className={cn(inputCls, 'mt-2 resize-none text-xs')} placeholder={'One group per line, as the format prints them:\nEquipment\nStaff Salaries\nConsumables\nTravel'}
                            value={groups} onChange={(e) => setGroups(e.target.value)} />
                        <button onClick={addCustom} disabled={!label.trim() || groups.split('\n').filter((g) => g.trim()).length < 2}
                            className="mt-2 inline-flex items-center gap-1 px-3 py-1.5 rounded-md bg-[#D97757] text-white text-xs font-semibold disabled:opacity-40">
                            <Plus className="w-3 h-3" /> Add group set
                        </button>
                    </div>
                </div>
            )}
        </div>
    );
};
