import { BookOpenText, ChevronDown, Landmark, Layers, Loader2, RefreshCw, Wallet } from 'lucide-react';
import { cn } from '@/lib/utils';
import { fundReceipts, sanctionedFor, type Metrics, type SanctionInfo, type UCFigures } from '@/utils/ucFill/figures';
import type { HeadMetric } from '@/utils/ucFill/types';
import { formatValue } from '@/utils/ucFill/variables';

const amt = (v: number | null | undefined) => (v === null || v === undefined ? '—' : formatValue(v, 'amount'));
const date = (v: string | null | undefined) => (v ? formatValue(v, 'date') : '—');

/** What the selected field draws on, to highlight it in the figures. */
export interface LedgerHighlight {
    /** Project-level figures (variable keys). */
    vars: string[];
    /** A head figure: the heads it covers and which figure. */
    metric?: HeadMetric;
    headIds?: Set<string>;
    headNames?: Set<string>;
}

// Project-level variables → the figure they are in the totals block
const VAR_METRIC: Record<string, HeadMetric> = {
    opening_balance: 'opening', fund_received: 'received', total_available: 'available', committed: 'committed',
    expenditure: 'paid', closing_balance: 'closing', available_to_commit: 'available_commit',
    cumulative_received: 'cumulative_received', cumulative_expenditure: 'cumulative_paid',
};

// The UC Ledger report's own names
const HEAD_CELLS: { key: HeadMetric; label: string }[] = [
    { key: 'sanctioned', label: 'Sanctioned' },
    { key: 'opening', label: 'Opening Balance' },
    { key: 'received', label: 'Fund Received' },
    { key: 'committed', label: 'Total Committed' },
    { key: 'paid', label: 'Total Paid' },
    { key: 'available_commit', label: 'Available to Commit' },
    { key: 'closing', label: 'Available for Payment' },
];

const Section = ({ icon: Icon, title, aside, children }: { icon: React.ElementType; title: string; aside?: React.ReactNode; children: React.ReactNode }) => (
    <details open className="group rounded-lg border border-zinc-200 dark:border-zinc-800 overflow-hidden">
        <summary className="flex items-center gap-2 px-3 py-2 bg-zinc-50 dark:bg-zinc-800/50 cursor-pointer list-none select-none">
            <Icon className="w-3.5 h-3.5 text-[#D97757]" />
            <span className="text-[11px] font-bold uppercase tracking-wider text-zinc-600 dark:text-zinc-300 flex-1">{title}</span>
            {aside}
            <ChevronDown className="w-3.5 h-3.5 text-zinc-400 transition-transform group-open:rotate-180" />
        </summary>
        <div className="p-3">{children}</div>
    </details>
);

const Cell = ({ label, value, on }: { label: string; value: string; on?: boolean }) => (
    <div className={cn('rounded px-1.5 py-1', on && 'bg-[#D97757]/15 ring-1 ring-[#D97757]')}>
        <p className="text-[9px] uppercase tracking-wider text-zinc-400">{label}</p>
        <p className={cn('text-xs tabular-nums font-medium text-zinc-900 dark:text-zinc-100', on && 'text-[#D97757] font-bold')}>{value}</p>
    </div>
);

/**
 * Left pane of Prepare UC, laid out like the project's own pages: the sanction, the funds
 * received, then the ledger head by head — the figures the fields are filled from.
 */
export const LedgerFiguresPane = ({ figures, sanction, loading, error, periodLabel, highlight, onRefresh, onOpenLedger }: {
    figures: UCFigures | null;
    sanction: SanctionInfo | null;
    loading: boolean;
    error: string | null;
    periodLabel: string;
    highlight: LedgerHighlight | null;
    onRefresh: () => void;
    onOpenLedger: () => void;
}) => {
    const receipts = fundReceipts(figures);
    const inPeriod = receipts.filter((r) => r.inPeriod).reduce((s, r) => s + r.amount, 0);
    const toDate = receipts.reduce((s, r) => s + r.amount, 0);
    const totalsOn = (m: HeadMetric) => !!highlight && (highlight.vars.some((v) => VAR_METRIC[v] === m) || (!highlight.headIds?.size && !highlight.headNames?.size && highlight.metric === m));
    const headOn = (h: { id: number; name: string }) =>
        !!highlight && (!!highlight.headIds?.has(String(h.id)) || !!highlight.headNames?.has(h.name.toLowerCase()));

    // Heads in the ledger, plus heads only the sanction lists
    const heads = [
        ...(figures?.heads ?? []).map((h) => ({ id: h.id, name: h.name, metrics: h.metrics as Metrics | null, error: h.error })),
        ...(sanction?.heads ?? [])
            .filter((s) => !figures?.heads.some((h) => h.name.toLowerCase() === s.name.toLowerCase()))
            .map((s) => ({ id: -1, name: s.name, metrics: null, error: undefined })),
    ];

    return (
        <div className="h-full flex flex-col bg-white dark:bg-zinc-900">
            <div className="flex items-center gap-2 px-4 py-2.5 border-b border-zinc-200 dark:border-zinc-800 shrink-0">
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

            <div className="flex-1 overflow-y-auto p-3 space-y-3 text-sm">
                {error && <p className="p-2 rounded bg-red-50 border border-red-200 text-xs text-red-700">{error}</p>}

                {/* 1. Sanction */}
                <Section icon={Landmark} title="Sanction details">
                    {sanction ? (
                        <div className="space-y-2">
                            <div className="grid grid-cols-2 gap-x-3 gap-y-1 text-xs">
                                <span className="text-zinc-500">Letter no.</span><span className="text-zinc-900 dark:text-zinc-100 text-right truncate" title={sanction.letterNo || ''}>{sanction.letterNo || '—'}</span>
                                <span className="text-zinc-500">Date</span><span className="text-zinc-900 dark:text-zinc-100 text-right">{date(sanction.letterDate)}</span>
                                <span className="text-zinc-500 font-semibold">Total sanctioned</span><span className="text-right font-bold tabular-nums">{amt(sanction.total)}</span>
                            </div>
                            {sanction.heads.length > 0 && (
                                <table className="w-full text-xs">
                                    <tbody>
                                        {sanction.heads.map((h) => {
                                            const on = headOn({ id: -2, name: h.name }) && highlight?.metric === 'sanctioned';
                                            return (
                                                <tr key={h.name} className={cn('border-t border-zinc-100 dark:border-zinc-800', on && 'bg-[#D97757]/10')}>
                                                    <td className="py-1 text-zinc-700 dark:text-zinc-300">{h.name}</td>
                                                    <td className={cn('py-1 text-right tabular-nums', on && 'font-bold text-[#D97757]')}>{amt(h.amount)}</td>
                                                </tr>
                                            );
                                        })}
                                    </tbody>
                                </table>
                            )}
                        </div>
                    ) : <p className="text-xs text-zinc-500">No sanction linked to this UC Request.</p>}
                </Section>

                {/* 2. Fund received */}
                <Section icon={Wallet} title="Fund received" aside={figures && <span className="text-[11px] font-semibold tabular-nums text-zinc-700 dark:text-zinc-300">{amt(toDate)}</span>}>
                    {loading && !figures ? (
                        <p className="flex items-center gap-2 text-xs text-zinc-500"><Loader2 className="w-3.5 h-3.5 animate-spin" /> Reading the UC ledger…</p>
                    ) : receipts.length === 0 ? (
                        <p className="text-xs text-zinc-500">No funds received up to the period end.</p>
                    ) : (
                        <div className="space-y-2">
                            <table className="w-full text-xs">
                                <tbody>
                                    {receipts.map((r) => {
                                        const on = !!highlight && (highlight.vars.includes('fund_received') ? r.inPeriod : highlight.vars.includes('cumulative_received'));
                                        return (
                                            <tr key={`${r.date}|${r.ref}`} className={cn('border-t border-zinc-100 dark:border-zinc-800 align-top', !r.inPeriod && 'text-zinc-400', on && 'bg-[#D97757]/10')}
                                                title={r.byHead.map((h) => `${h.name}: ${amt(h.amount)}`).join('\n')}>
                                                <td className="py-1 pr-2 whitespace-nowrap">{date(r.date)}</td>
                                                <td className="py-1 pr-2 truncate max-w-[140px]">
                                                    {r.ref || '—'}
                                                    {r.inPeriod && <span className="ml-1 text-[9px] font-semibold text-emerald-700 bg-emerald-50 px-1 rounded">in period</span>}
                                                </td>
                                                <td className="py-1 text-right tabular-nums font-medium">{amt(r.amount)}</td>
                                            </tr>
                                        );
                                    })}
                                </tbody>
                            </table>
                            <div className="grid grid-cols-2 gap-x-3 text-xs border-t border-zinc-200 dark:border-zinc-700 pt-1.5">
                                <span className="text-zinc-500">Received in period</span><span className={cn('text-right font-bold tabular-nums', totalsOn('received') && 'text-[#D97757]')}>{amt(inPeriod)}</span>
                                <span className="text-zinc-500">Received to date</span><span className={cn('text-right tabular-nums', totalsOn('cumulative_received') && 'text-[#D97757] font-bold')}>{amt(toDate)}</span>
                                {sanction && <><span className="text-zinc-500">Yet to be received</span><span className="text-right tabular-nums">{amt(Math.max(0, sanction.total - toDate))}</span></>}
                            </div>
                        </div>
                    )}
                </Section>

                {/* 3. Head-wise ledger */}
                <Section icon={Layers} title="Head-wise ledger">
                    {figures && (
                        <p className="text-[10px] text-zinc-500 mb-2">
                            Fund Received, Committed and Paid are within the UC period; the two “Available” figures are as on {date(figures.to)}.
                        </p>
                    )}
                    {loading && !figures ? (
                        <p className="flex items-center gap-2 text-xs text-zinc-500"><Loader2 className="w-3.5 h-3.5 animate-spin" /> Reading the UC ledger…</p>
                    ) : (
                        <div className="space-y-2">
                            {heads.map((h) => {
                                const on = headOn(h);
                                const sanctioned = sanctionedFor(sanction, h.name);
                                return (
                                    <div key={`${h.id}|${h.name}`} className={cn('rounded-md border p-2', on ? 'border-[#D97757] bg-[#D97757]/5' : 'border-zinc-200 dark:border-zinc-800')}>
                                        <p className="text-xs font-semibold text-zinc-900 dark:text-zinc-100 mb-1">{h.name}</p>
                                        {h.error && <p className="text-[10px] text-red-600 mb-1">Could not read: {h.error}</p>}
                                        <div className="grid grid-cols-2 gap-1">
                                            {HEAD_CELLS.map((c) => (
                                                <Cell key={c.key} label={c.label} on={on && highlight?.metric === c.key}
                                                    value={c.key === 'sanctioned' ? amt(sanctioned) : amt(h.metrics ? h.metrics[c.key] : 0)} />
                                            ))}
                                        </div>
                                        {h.metrics && (
                                            <p className="mt-1 text-[10px] text-zinc-500">
                                                To date: fund received {amt(h.metrics.cumulative_received)} · paid {amt(h.metrics.cumulative_paid)}
                                                {(h.metrics.transfers_in || h.metrics.transfers_out) ? ` · transfers +${amt(h.metrics.transfers_in)} / −${amt(h.metrics.transfers_out)}` : ''}
                                            </p>
                                        )}
                                    </div>
                                );
                            })}
                            {figures && (
                                <div className="rounded-md border-2 border-zinc-300 dark:border-zinc-700 p-2 bg-zinc-50 dark:bg-zinc-800/40">
                                    <p className="text-xs font-bold text-zinc-900 dark:text-zinc-100 mb-1">Total — all heads</p>
                                    <div className="grid grid-cols-2 gap-1">
                                        <Cell label="Total Sanctioned" value={amt(sanction?.total ?? null)} />
                                        <Cell label="Opening Balance" value={amt(figures.totals.opening)} on={totalsOn('opening')} />
                                        <Cell label="Total Fund Received" value={amt(figures.totals.received)} on={totalsOn('received')} />
                                        <Cell label="Total Committed" value={amt(figures.totals.committed)} on={totalsOn('committed')} />
                                        <Cell label="Total Paid" value={amt(figures.totals.paid)} on={totalsOn('paid')} />
                                        <Cell label="Available to Commit" value={amt(figures.totals.available_commit)} on={totalsOn('available_commit')} />
                                        <Cell label="Available for Payment" value={amt(figures.totals.closing)} on={totalsOn('closing')} />
                                        <Cell label="Total Available" value={amt(figures.totals.available)} on={totalsOn('available')} />
                                    </div>
                                    <p className="mt-1 text-[10px] text-zinc-500">
                                        To date: fund received {amt(figures.totals.cumulative_received)} · committed {amt(figures.totals.cumulative_committed)} · paid {amt(figures.totals.cumulative_paid)}
                                    </p>
                                </div>
                            )}
                            {figures && heads.length === 0 && <p className="text-xs text-zinc-500">No ledger activity up to the period end.</p>}
                        </div>
                    )}
                </Section>

                {figures && (
                    <p className="text-[10px] text-zinc-400">
                        From the Accounts UC ledger rows of each head (rejected / cancelled rows left out), read {new Date(figures.loadedAt).toLocaleTimeString('en-IN')}.
                    </p>
                )}
            </div>
        </div>
    );
};
