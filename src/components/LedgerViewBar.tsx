import { useState, type ReactNode } from "react";
import { ArrowDown, ArrowDownUp, ArrowUp, ChevronDown, ListFilter, Plus, RotateCcw, X } from "lucide-react";
import type { UCLedgerRow } from "@/services/ucLedger";
import {
    DEFAULT_VIEW, ENTRY_GROUPS, NO_STATUS, SORT_FIELDS, directionLabel, inGroups, isDefaultView, statusLabel,
    type EntryGroup, type LedgerView, type SortKey, type SortLevel,
} from "@/utils/ledgerView";

const chip = (on: boolean) => `px-3 py-1.5 rounded-full text-xs font-semibold border transition-colors ${on
    ? "bg-[#D97757] border-[#D97757] text-white"
    : "bg-white dark:bg-zinc-900 border-zinc-300 dark:border-zinc-600 text-zinc-700 dark:text-zinc-300 hover:border-[#D97757] hover:text-[#D97757]"}`;

const Menu = ({ label, icon, active, children }: { label: string; icon: ReactNode; active: boolean; children: ReactNode }) => {
    const [open, setOpen] = useState(false);
    // Opens leftwards near the right edge of the screen
    const [toLeft, setToLeft] = useState(false);
    return (
        <div className="relative" onKeyDown={(e) => { if (e.key === "Escape") setOpen(false); }}>
            <button
                type="button"
                aria-expanded={open}
                onClick={(e) => { setToLeft(e.currentTarget.getBoundingClientRect().left + 430 > window.innerWidth); setOpen((o) => !o); }}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold border bg-white dark:bg-zinc-900 ${active
                    ? "border-[#D97757] text-[#D97757]"
                    : "border-zinc-300 dark:border-zinc-600 text-zinc-700 dark:text-zinc-300 hover:border-[#D97757]"}`}
            >
                {icon} {label} <ChevronDown className="w-3.5 h-3.5" />
            </button>
            {open && (
                <>
                    {/* Covers the report's iframe too, whose clicks never reach this page */}
                    <div className="fixed inset-0 z-30" onClick={() => setOpen(false)} />
                    <div className={`absolute ${toLeft ? "right-0" : "left-0"} top-full mt-1 z-40 rounded-xl border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 shadow-xl p-3`}>
                        {children}
                    </div>
                </>
            )}
        </div>
    );
};

/** Entry type, status, sorting and grouping of the ledger report below it. */
export const LedgerViewBar = ({ view, onChange, rows, hasLoans, hiddenSorts = [] }: {
    view: LedgerView;
    onChange: (view: LedgerView) => void;
    /** Every row of the open report, for the statuses on offer */
    rows: UCLedgerRow[];
    hasLoans: boolean;
    /** Columns the open report does not have */
    hiddenSorts?: SortKey[];
}) => {
    const groups = ENTRY_GROUPS.filter((g) => hasLoans || g.key !== "loan");
    // A status ticked on another tab stays listed, so it can be unticked
    const counts = new Map<string, number>(view.statuses.map((s) => [s, 0]));
    rows.filter((r) => r.transactionType !== "OPENING_BALANCE" && inGroups(r, view.groups))
        .forEach((r) => counts.set(r.status || NO_STATUS, (counts.get(r.status || NO_STATUS) || 0) + 1));
    const statuses = [...counts].sort(([a], [b]) => Number(a === NO_STATUS) - Number(b === NO_STATUS) || a.localeCompare(b));

    const toggleGroup = (key: EntryGroup) => onChange({
        ...view,
        groups: view.groups.includes(key) ? view.groups.filter((g) => g !== key) : [...view.groups, key],
        // Commitments and payments have different statuses
        statuses: [],
    });
    const toggleStatus = (s: string) => onChange({
        ...view, statuses: view.statuses.includes(s) ? view.statuses.filter((x) => x !== s) : [...view.statuses, s],
    });

    // Within one head's table every row has the same head
    const fields = SORT_FIELDS.filter((f) => (f.key !== "head" || !view.byHead) && !hiddenSorts.includes(f.key));
    const unused = fields.filter((f) => !view.sort.some((l) => l.key === f.key));
    const setLevel = (i: number, level: SortLevel) => onChange({ ...view, sort: view.sort.map((l, j) => (j === i ? level : l)) });
    const addLevel = () => unused[0] && onChange({ ...view, sort: [...view.sort, { key: unused[0].key, desc: false }] });

    return (
        <div className="flex items-center gap-x-4 gap-y-2 flex-wrap px-6 py-2 bg-zinc-50 dark:bg-zinc-950 border-b border-zinc-200 dark:border-zinc-800 shrink-0">
            <div className="flex items-center gap-1.5 flex-wrap" role="group" aria-label="Entries to show">
                <span className="text-xs font-semibold text-zinc-500 mr-1">Show</span>
                <button type="button" aria-pressed={!view.groups.length} className={chip(!view.groups.length)} onClick={() => onChange({ ...view, groups: [], statuses: [] })}>
                    All entries
                </button>
                {groups.map((g) => (
                    <button key={g.key} type="button" aria-pressed={view.groups.includes(g.key)} className={chip(view.groups.includes(g.key))} onClick={() => toggleGroup(g.key)}>
                        {g.label}
                    </button>
                ))}
            </div>

            <Menu
                label={view.statuses.length ? `Status: ${view.statuses.length === 1 ? statusLabel(view.statuses[0]) : `${view.statuses.length} selected`}` : "Status: all"}
                icon={<ListFilter className="w-3.5 h-3.5" />}
                active={view.statuses.length > 0}
            >
                <div className="w-52 space-y-0.5">
                    {statuses.map(([s, count]) => (
                        <label key={s} className="flex items-center gap-2 px-2 py-1.5 rounded-md text-sm cursor-pointer hover:bg-zinc-100 dark:hover:bg-zinc-800 text-zinc-800 dark:text-zinc-200">
                            <input type="checkbox" className="accent-[#D97757]" checked={view.statuses.includes(s)} onChange={() => toggleStatus(s)} />
                            <span className="flex-1">{statusLabel(s)}</span>
                            <span className="text-xs text-zinc-500">{count}</span>
                        </label>
                    ))}
                    {!statuses.length && <p className="px-2 py-1 text-sm text-zinc-500">No entries</p>}
                </div>
            </Menu>

            <Menu
                label={view.sort.length ? `Sort: ${view.sort.map((l) => SORT_FIELDS.find((f) => f.key === l.key)!.label).join(", ")}` : "Sort"}
                icon={<ArrowDownUp className="w-3.5 h-3.5" />}
                active={view.sort.length > 0}
            >
                <div className="w-[25rem] max-w-[85vw] space-y-2">
                    {!view.sort.length && <p className="text-sm text-zinc-500">{view.byHead ? "In the ledger's own order." : "By date, oldest first."}</p>}
                    {view.sort.map((level, i) => (
                        <div key={level.key} className="flex items-center gap-2">
                            <span className="w-14 text-xs font-semibold text-zinc-500 shrink-0">{i ? "then by" : "Sort by"}</span>
                            <select
                                value={level.key}
                                onChange={(e) => setLevel(i, { ...level, key: e.target.value as SortKey })}
                                className="flex-1 min-w-0 px-2 py-1.5 text-sm border border-zinc-300 dark:border-zinc-600 rounded-lg bg-white dark:bg-zinc-900 text-zinc-800 dark:text-zinc-200"
                                aria-label={`Sort level ${i + 1}`}
                            >
                                {SORT_FIELDS.filter((f) => f.key === level.key || unused.includes(f)).map((f) => <option key={f.key} value={f.key}>{f.label}</option>)}
                            </select>
                            <button
                                type="button"
                                onClick={() => setLevel(i, { ...level, desc: !level.desc })}
                                title="Change direction"
                                className="w-32 inline-flex items-center gap-1.5 px-2 py-1.5 text-xs font-medium border border-zinc-300 dark:border-zinc-600 rounded-lg text-zinc-700 dark:text-zinc-300 hover:border-[#D97757]"
                            >
                                {level.desc ? <ArrowDown className="w-3.5 h-3.5" /> : <ArrowUp className="w-3.5 h-3.5" />} {directionLabel(level)}
                            </button>
                            <button type="button" aria-label={`Remove sort level ${i + 1}`} onClick={() => onChange({ ...view, sort: view.sort.filter((_, j) => j !== i) })} className="p-1 text-zinc-400 hover:text-red-600">
                                <X className="w-4 h-4" />
                            </button>
                        </div>
                    ))}
                    {unused.length > 0 && (
                        <button type="button" onClick={addLevel} className="inline-flex items-center gap-1 text-sm font-semibold text-[#D97757] hover:underline">
                            <Plus className="w-4 h-4" /> {view.sort.length ? "Add another level" : "Add a sort"}
                        </button>
                    )}
                </div>
            </Menu>

            <label className="inline-flex items-center gap-2 text-xs font-semibold text-zinc-700 dark:text-zinc-300 cursor-pointer" title="Untick for one list of all account heads">
                <input
                    type="checkbox"
                    className="accent-[#D97757]"
                    checked={view.byHead}
                    onChange={(e) => onChange({ ...view, byHead: e.target.checked, sort: e.target.checked ? view.sort.filter((l) => l.key !== "head") : view.sort })}
                />
                Separate table for each account head
            </label>

            {!isDefaultView(view) && (
                <button type="button" onClick={() => onChange(DEFAULT_VIEW)} className="inline-flex items-center gap-1 text-xs font-semibold text-zinc-500 hover:text-[#D97757]">
                    <RotateCcw className="w-3.5 h-3.5" /> Reset
                </button>
            )}
        </div>
    );
};
