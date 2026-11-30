import { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Check, PencilLine, Search, SlidersHorizontal, Sparkles, Trash2, X } from 'lucide-react';
import { cn } from '@/lib/utils';
import type { FieldFormat, FieldValue, UCFieldDef } from '@/utils/ucFill/types';
import { UC_VARIABLES, suggestVariables, type VariableDef } from '@/utils/ucFill/variables';

const FORMATS: { key: FieldFormat; label: string }[] = [
    { key: 'amount', label: 'Amount' },
    { key: 'words', label: 'In words' },
    { key: 'text', label: 'Text' },
    { key: 'date', label: 'Date' },
];

const W = 360;
const H = 470;

/**
 * Quick field (double-click in the Prepare UC editor): say what goes in the blank right
 * where it is — a suggested figure from the label next to it, any figure by search, or a
 * value typed by hand — and how it is written. "More options" opens the side panel.
 */
export const QuickFieldPopover = ({ x, y, field, value, context, previewOf, onPick, onManual, onFormat, onRemove, onMore, onClose }: {
    x: number;
    y: number;
    field: UCFieldDef;
    value: FieldValue | undefined;
    context: string;
    /** The value a figure gives right now, formatted, for the list. */
    previewOf: (v: VariableDef) => string;
    onPick: (v: VariableDef) => void;
    onManual: (text: string) => void;
    onFormat: (f: FieldFormat) => void;
    onRemove: () => void;
    onMore: () => void;
    onClose: () => void;
}) => {
    const [query, setQuery] = useState('');
    const [manual, setManual] = useState(field.source.kind === 'manual' ? value?.value ?? '' : '');
    const inputRef = useRef<HTMLInputElement>(null);
    useEffect(() => { inputRef.current?.focus(); }, []);
    useEffect(() => {
        const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
        window.addEventListener('keydown', onKey);
        return () => window.removeEventListener('keydown', onKey);
    }, [onClose]);

    const suggested = useMemo(() => suggestVariables(context), [context]);
    const results = useMemo(() => {
        const q = query.trim().toLowerCase();
        if (!q) return suggested;
        return UC_VARIABLES.filter((v) => [v.label, v.key, v.group, ...(v.synonyms || [])].some((t) => t.toLowerCase().includes(q))).slice(0, 8);
    }, [query, suggested]);
    const currentKey = field.source.kind === 'var' ? field.source.key : '';

    // Keep the box on screen
    const left = Math.max(8, Math.min(x + 12, window.innerWidth - W - 8));
    const top = Math.max(8, Math.min(y + 12, window.innerHeight - H - 8));

    return createPortal(
        <div className="fixed inset-0 z-[9995]" onMouseDown={onClose}>
            <div
                className="absolute bg-white dark:bg-zinc-900 rounded-xl shadow-2xl border border-zinc-200 dark:border-zinc-700 flex flex-col text-sm"
                style={{ left, top, width: W, maxHeight: H }}
                onMouseDown={(e) => e.stopPropagation()}
            >
                <div className="flex items-center gap-2 px-3 py-2 border-b border-zinc-100 dark:border-zinc-800">
                    <Sparkles className="w-4 h-4 text-[#D97757]" />
                    <p className="font-bold text-zinc-900 dark:text-zinc-100 flex-1">What goes here?</p>
                    <button onClick={onClose} className="p-1 rounded text-zinc-400 hover:text-zinc-700" aria-label="Close"><X className="w-4 h-4" /></button>
                </div>
                {context && <p className="px-3 pt-2 text-[11px] text-zinc-500 truncate" title={context}>Next to: “{context}”</p>}

                <div className="px-3 pt-2">
                    <div className="relative">
                        <Search className="w-3.5 h-3.5 absolute left-2.5 top-1/2 -translate-y-1/2 text-zinc-400" />
                        <input ref={inputRef} value={query} onChange={(e) => setQuery(e.target.value)}
                            onKeyDown={(e) => { if (e.key === 'Enter' && results[0]) onPick(results[0]); }}
                            placeholder="Search a figure, e.g. expenditure, sanction no…"
                            className="w-full pl-8 pr-2 py-1.5 text-sm border border-zinc-300 dark:border-zinc-600 rounded-lg bg-white dark:bg-zinc-900 focus:outline-none focus:ring-2 focus:ring-[#D97757]/25" />
                    </div>
                </div>

                <div className="px-3 pt-2 overflow-y-auto min-h-0 flex-1">
                    <p className="text-[10px] font-bold uppercase tracking-wider text-zinc-500 mb-1">{query ? 'Figures' : suggested.length ? 'Suggested from the label' : 'Search above, or type the value below'}</p>
                    {results.map((v) => (
                        <button key={v.key} onClick={() => onPick(v)}
                            className={cn('w-full text-left flex items-center gap-2 px-2 py-1.5 rounded-md hover:bg-[#D97757]/10', currentKey === v.key && 'bg-[#D97757]/10')}>
                            <span className="min-w-0 flex-1">
                                <span className="block text-zinc-900 dark:text-zinc-100 truncate">{v.label}</span>
                                <span className="block text-[10px] text-zinc-400 truncate">{v.group}</span>
                            </span>
                            <span className="text-xs tabular-nums text-zinc-600 dark:text-zinc-300 max-w-[120px] truncate">{previewOf(v) || '—'}</span>
                            {currentKey === v.key && <Check className="w-3.5 h-3.5 text-[#D97757]" />}
                        </button>
                    ))}
                </div>

                <div className="px-3 pt-2 border-t border-zinc-100 dark:border-zinc-800 mt-2">
                    <p className="text-[10px] font-bold uppercase tracking-wider text-zinc-500 mb-1">Or type the value by hand</p>
                    <div className="flex gap-2">
                        <input value={manual} onChange={(e) => setManual(e.target.value)}
                            onKeyDown={(e) => { if (e.key === 'Enter' && manual.trim()) onManual(manual.trim()); }}
                            placeholder="e.g. Provisional"
                            className="flex-1 px-2 py-1.5 text-sm border border-zinc-300 dark:border-zinc-600 rounded-lg bg-white dark:bg-zinc-900" />
                        <button onClick={() => manual.trim() && onManual(manual.trim())} disabled={!manual.trim()}
                            className="px-2.5 rounded-lg bg-zinc-800 text-white text-xs font-semibold disabled:opacity-40"><PencilLine className="w-3.5 h-3.5" /></button>
                    </div>
                </div>

                <div className="px-3 pt-2">
                    <p className="text-[10px] font-bold uppercase tracking-wider text-zinc-500 mb-1">Written as</p>
                    <div className="flex gap-1">
                        {FORMATS.map((f) => (
                            <button key={f.key} onClick={() => onFormat(f.key)}
                                className={cn('flex-1 px-2 py-1 rounded-md text-xs font-semibold border',
                                    field.format === f.key ? 'border-[#D97757] bg-[#D97757]/10 text-[#D97757]' : 'border-zinc-200 dark:border-zinc-700 text-zinc-600 dark:text-zinc-300')}>
                                {f.label}
                            </button>
                        ))}
                    </div>
                </div>

                <div className="flex items-center gap-2 px-3 py-2.5 mt-2 border-t border-zinc-100 dark:border-zinc-800">
                    <button onClick={onRemove} className="inline-flex items-center gap-1 text-xs text-red-600 hover:underline"><Trash2 className="w-3.5 h-3.5" /> Remove</button>
                    <button onClick={onMore} className="ml-auto inline-flex items-center gap-1 text-xs text-zinc-600 dark:text-zinc-300 hover:text-[#D97757]"><SlidersHorizontal className="w-3.5 h-3.5" /> More options</button>
                    <button onClick={onClose} className="px-3 py-1.5 rounded-lg bg-[#D97757] text-white text-xs font-semibold">Done</button>
                </div>
            </div>
        </div>,
        document.body,
    );
};
