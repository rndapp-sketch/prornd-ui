import { BookOpenText, Loader2, RefreshCw } from 'lucide-react';
import { cn } from '@/lib/utils';
import type { UCFigures, Metrics } from '@/utils/ucFill/figures';
import type { GroupMetric } from '@/utils/ucFill/types';
import { formatValue } from '@/utils/ucFill/variables';

const ROWS: { key: keyof Metrics; label: string; vars: string[] }[] = [
    { key: 'opening', label: 'Opening (unspent brought forward)', vars: ['opening_balance'] },
    { key: 'received', label: 'Received in period', vars: ['fund_received'] },
    { key: 'transfers_in', label: 'Transfers in', vars: [] },
    { key: 'transfers_out', label: 'Transfers out', vars: [] },
    { key: 'available', label: 'Total available', vars: ['total_available'] },
    { key: 'committed', label: 'Committed in period', vars: ['committed'] },
    { key: 'paid', label: 'Expenditure (paid) in period', vars: ['expenditure'] },
    { key: 'closing', label: 'Closing balance', vars: ['closing_balance'] },
    { key: 'cumulative_received', label: 'Received up to period end', vars: ['cumulative_received'] },
    { key: 'cumulative_paid', label: 'Paid up to period end', vars: ['cumulative_expenditure'] },
];

const HEAD_COLS: { key: GroupMetric; label: string }[] = [
    { key: 'opening', label: 'Opening' },
    { key: 'received', label: 'Received' },
    { key: 'paid', label: 'Paid' },
    { key: 'closing', label: 'Closing' },
];

const amt = (v: number) => formatValue(v, 'amount');

/** What the selected field draws on, to highlight it in the ledger figures. */
export interface LedgerHighlight {
    vars: string[];
    metric?: GroupMetric;
    headIds?: Set<string>;
}

/** Left pane of Prepare UC: the figures the fields are filled from, for checking. */
export const LedgerFiguresPane = ({ figures, loading, error, periodLabel, highlight, onRefresh, onOpenLedger }: {
    figures: UCFigures | null;
    loading: boolean;
    error: string | null;
    periodLabel: string;
    highlight: LedgerHighlight | null;
    onRefresh: () => void;
    onOpenLedger: () => void;
}) => (
    <div className="h-full flex flex-col bg-white dark:bg-zinc-900">
        <div className="flex items-center gap-2 px-4 py-2.5 border-b border-zinc-200 dark:border-zinc-800">
            <BookOpenText className="w-4 h-4 text-[#D97757]" />
            <div className="min-w-0 flex-1">
                <p className="text-sm font-bold text-zinc-900 dark:text-zinc-100">UC Ledger figures</p>
                <p className="text-[11px] text-zinc-500 truncate">{periodLabel || 'No UC period set'}</p>
            </div>
            <button onClick={onRefresh} disabled={loading} title="Re-read the ledger" className="p-1.5 rounded-md text-zinc-500 hover:text-[#D97757] hover:bg-[#D97757]/10 disabled:opacity-40">
                <RefreshCw className={cn('w-4 h-4', loading && 'animate-spin')} />
            </button>
            <button onClick={onOpenLedger} className="text-xs font-semibold text-[#D97757] hover:underline whitespace-nowrap">Full ledger</button>
        </div>
        <div className="flex-1 overflow-y-auto p-4 space-y-4 text-sm">
            {loading && !figures && <p className="flex items-center gap-2 text-zinc-500"><Loader2 className="w-4 h-4 animate-spin" /> Reading the UC ledger from Accounts…</p>}
            {error && <p className="p-2 rounded bg-red-50 border border-red-200 text-xs text-red-700">{error}</p>}
            {figures && (
                <>
                    <table className="w-full text-xs">
                        <tbody>
                            {ROWS.map((r) => {
                                const on = !!highlight && (r.vars.some((v) => highlight.vars.includes(v)) || (!highlight.headIds && highlight.metric === r.key));
                                return (
                                    <tr key={r.key} className={cn('border-b border-zinc-100 dark:border-zinc-800', on && 'bg-[#D97757]/10')}>
                                        <td className={cn('py-1.5 pr-2 text-zinc-600 dark:text-zinc-400', on && 'font-semibold text-zinc-900 dark:text-zinc-100')}>{r.label}</td>
                                        <td className={cn('py-1.5 text-right tabular-nums font-medium text-zinc-900 dark:text-zinc-100', on && 'text-[#D97757]')}>{amt(figures.totals[r.key])}</td>
                                    </tr>
                                );
                            })}
                        </tbody>
                    </table>

                    <div>
                        <p className="text-[10px] font-bold uppercase tracking-wider text-zinc-500 mb-1">By budget head</p>
                        {figures.heads.length === 0 ? (
                            <p className="text-xs text-zinc-500">No ledger activity up to the period end.</p>
                        ) : (
                            <div className="overflow-x-auto">
                                <table className="w-full text-xs">
                                    <thead>
                                        <tr className="text-[10px] uppercase text-zinc-500">
                                            <th className="text-left py-1 pr-2 font-bold">Head</th>
                                            {HEAD_COLS.map((c) => <th key={c.key} className="text-right py-1 px-1 font-bold">{c.label}</th>)}
                                        </tr>
                                    </thead>
                                    <tbody>
                                        {figures.heads.map((h) => {
                                            const on = !!highlight?.headIds?.has(String(h.id));
                                            return (
                                                <tr key={h.id} className={cn('border-t border-zinc-100 dark:border-zinc-800', on && 'bg-[#D97757]/10')}>
                                                    <td className="py-1.5 pr-2 text-zinc-700 dark:text-zinc-300">
                                                        {h.name}
                                                        {h.error && <span className="block text-[10px] text-red-600">Could not read: {h.error}</span>}
                                                    </td>
                                                    {HEAD_COLS.map((c) => (
                                                        <td key={c.key} className={cn('py-1.5 px-1 text-right tabular-nums', on && highlight?.metric === c.key && 'font-bold text-[#D97757]')}>
                                                            {amt(h.metrics[c.key])}
                                                        </td>
                                                    ))}
                                                </tr>
                                            );
                                        })}
                                    </tbody>
                                </table>
                            </div>
                        )}
                    </div>
                    <p className="text-[10px] text-zinc-400">
                        Worked out from the Accounts UC ledger rows of each head (rejected / cancelled rows left out), read {new Date(figures.loadedAt).toLocaleTimeString('en-IN')}.
                    </p>
                </>
            )}
        </div>
    </div>
);
