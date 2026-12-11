import { useEffect, useRef } from 'react';
import { cn } from '@/lib/utils';
import type { WorkbookModel } from '@/utils/xlsx/xlsxModel';
import { colLetter } from '@/utils/xlsx/xlsxModel';
import { useUcFillStore } from './ucFillStore';

export interface CellRef { sheet: string; addr: string }

/** A field on a cell, shown like the Word editor's chips (value / what fills it, coloured by source). */
const CellChip = ({ fid }: { fid: string }) => {
    const chip = useUcFillStore((s) => s.chips[fid]);
    const selected = useUcFillStore((s) => s.selected === fid);
    const state = chip?.state ?? 'empty';
    return (
        <span
            title={chip?.title}
            className={cn(
                'inline-flex items-center gap-0.5 max-w-full px-1 rounded border align-baseline truncate',
                state === 'auto' && 'bg-emerald-50 border-emerald-300 text-emerald-900',
                state === 'override' && 'bg-amber-50 border-amber-400 text-amber-900',
                state === 'manual' && 'bg-sky-50 border-sky-300 text-sky-900',
                state === 'error' && 'bg-red-50 border-red-400 text-red-700',
                state === 'empty' && 'bg-zinc-100 border-dashed border-zinc-400 text-zinc-500',
                state === 'deleted' && 'bg-red-50 border-red-300 text-red-500 line-through',
                chip?.changed && 'ring-2 ring-amber-400',
                selected && 'ring-2 ring-[#D97757]',
            )}
        >
            {chip?.checked && <span className="text-emerald-600 font-bold">✓</span>}
            <span className="truncate">{chip?.text || (state === 'error' ? 'error' : 'value')}</span>
        </span>
    );
};

/**
 * An Excel format in Prepare UC (design §9.3): one tab per sheet, the grid with merged
 * cells and column widths. Fields sit on cells; the agency's formula cells are locked and
 * show their result. Click a cell to select it; double-click, Ctrl+Enter or F2 to say what
 * goes there; typing fills it; arrows move.
 */
export const SheetView = ({ model, sheetIndex, onSheetIndex, fieldAt, formulaText, selected, editable, onSelect, onActivate, onType, onErase }: {
    model: WorkbookModel;
    sheetIndex: number;
    onSheetIndex: (i: number) => void;
    /** "Sheet!D8" → field id */
    fieldAt: Map<string, string>;
    /** Formula cells' results recalculated from the filled values: sheet → addr → text. */
    formulaText: Map<string, Map<string, string>>;
    selected: CellRef | null;
    editable: boolean;
    onSelect: (cell: CellRef) => void;
    onActivate: (cell: CellRef, x: number, y: number) => void;
    onType: (cell: CellRef, text: string) => void;
    onErase: (cell: CellRef, back: boolean) => void;
}) => {
    const sheet = model.sheets[Math.min(sheetIndex, model.sheets.length - 1)];
    const boxRef = useRef<HTMLDivElement>(null);
    const formulas = formulaText.get(sheet.name);

    // Keep the selected cell in view (also when a field is picked from the list)
    useEffect(() => {
        if (!selected || selected.sheet !== sheet.name) return;
        boxRef.current?.querySelector(`[data-addr="${selected.addr}"]`)?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    }, [selected, sheet.name]);

    const cellBox = (addr: string) => {
        const el = boxRef.current?.querySelector(`[data-addr="${addr}"]`);
        const r = el?.getBoundingClientRect();
        return r ? { x: r.left, y: r.bottom } : { x: window.innerWidth / 2, y: window.innerHeight / 3 };
    };

    const move = (dr: number, dc: number) => {
        if (!selected) return;
        const cell = sheet.byAddr.get(selected.addr);
        if (!cell) return;
        const ri = sheet.rowNumbers.indexOf(cell.r);
        const ci = sheet.colNumbers.indexOf(cell.c);
        const r = sheet.rowNumbers[Math.max(0, Math.min(sheet.rowNumbers.length - 1, ri + (dr > 0 ? cell.rowspan : dr)))];
        const c = sheet.colNumbers[Math.max(0, Math.min(sheet.colNumbers.length - 1, ci + (dc > 0 ? cell.colspan : dc)))];
        const target = sheet.byAddr.get(`${colLetter(c)}${r}`);
        if (target) onSelect({ sheet: sheet.name, addr: target.addr });
    };

    const onKeyDown = (e: React.KeyboardEvent) => {
        if (!selected || selected.sheet !== sheet.name) return;
        const arrows: Record<string, [number, number]> = { ArrowUp: [-1, 0], ArrowDown: [1, 0], ArrowLeft: [0, -1], ArrowRight: [0, 1], Tab: [0, 1] };
        if (arrows[e.key]) { e.preventDefault(); move(...arrows[e.key]); return; }
        if (!editable) return;
        if ((e.key === 'Enter' && (e.ctrlKey || e.metaKey)) || e.key === 'F2') {
            e.preventDefault();
            const b = cellBox(selected.addr);
            onActivate(selected, b.x, b.y);
            return;
        }
        if (e.key === 'Enter') { e.preventDefault(); move(1, 0); return; }
        if (e.key === 'Backspace' || e.key === 'Delete') { e.preventDefault(); onErase(selected, e.key === 'Backspace'); return; }
        if (e.key.length === 1 && !e.ctrlKey && !e.metaKey && !e.altKey) { e.preventDefault(); onType(selected, e.key); }
    };

    return (
        <div className="flex flex-col h-full min-h-0">
            {model.sheets.length > 1 && (
                <div className="flex gap-1 px-2 pt-2 shrink-0">
                    {model.sheets.map((s, i) => (
                        <button key={s.name} onClick={() => onSheetIndex(i)}
                            className={cn('px-3 py-1.5 rounded-t-md text-xs font-semibold border border-b-0',
                                i === sheetIndex ? 'bg-white text-[#D97757] border-zinc-300' : 'bg-zinc-100 text-zinc-500 border-transparent hover:text-zinc-800')}>
                            {s.name}
                        </button>
                    ))}
                </div>
            )}
            <div
                ref={boxRef}
                tabIndex={0}
                onKeyDown={onKeyDown}
                onPaste={(e) => {
                    if (!editable || !selected) return;
                    const text = e.clipboardData.getData('text/plain').replace(/\s*\n\s*/g, ' ').trim();
                    if (text) { e.preventDefault(); onType(selected, text); }
                }}
                className="flex-1 min-h-0 overflow-auto bg-white border border-zinc-300 outline-none focus:ring-2 focus:ring-[#D97757]/30"
            >
                <table className="border-collapse text-[11px] leading-tight" style={{ fontFamily: 'Arial, Helvetica, sans-serif', tableLayout: 'fixed' }}>
                    <colgroup>
                        <col style={{ width: 34 }} />
                        {sheet.colWidths.map((w, i) => <col key={i} style={{ width: w }} />)}
                    </colgroup>
                    <thead>
                        <tr>
                            <th className="sticky top-0 z-10 bg-zinc-100 border border-zinc-200" />
                            {sheet.colNumbers.map((c) => (
                                <th key={c} className="sticky top-0 z-10 bg-zinc-100 border border-zinc-200 text-[10px] font-medium text-zinc-500 py-0.5">{colLetter(c)}</th>
                            ))}
                        </tr>
                    </thead>
                    <tbody>
                        {sheet.rows.map((row, ri) => (
                            <tr key={sheet.rowNumbers[ri]}>
                                <th className="sticky left-0 bg-zinc-100 border border-zinc-200 text-[10px] font-medium text-zinc-500 px-1">{sheet.rowNumbers[ri]}</th>
                                {row.map((cell) => {
                                    if (!cell) return null;
                                    const fid = fieldAt.get(`${sheet.name}!${cell.addr}`);
                                    const isSel = selected?.sheet === sheet.name && selected.addr === cell.addr;
                                    const shown = cell.formula && formulas?.has(cell.addr) ? formulas.get(cell.addr)! : cell.text;
                                    return (
                                        <td
                                            key={cell.addr}
                                            data-addr={cell.addr}
                                            rowSpan={cell.rowspan > 1 ? cell.rowspan : undefined}
                                            colSpan={cell.colspan > 1 ? cell.colspan : undefined}
                                            onMouseDown={() => onSelect({ sheet: sheet.name, addr: cell.addr })}
                                            onDoubleClick={(e) => editable && onActivate({ sheet: sheet.name, addr: cell.addr }, e.clientX, e.clientY)}
                                            title={cell.formula ? `=${cell.formula} (the agency's formula — recalculated, not filled)` : `${cell.addr}`}
                                            className={cn(
                                                'px-1 py-0.5 align-bottom overflow-hidden cursor-cell',
                                                cell.border ? 'border border-zinc-500' : 'border border-zinc-100',
                                                cell.formula && 'bg-zinc-50 text-zinc-700',
                                                isSel && 'outline outline-2 -outline-offset-2 outline-[#D97757]',
                                            )}
                                            style={{
                                                textAlign: cell.align,
                                                fontWeight: cell.bold ? 700 : undefined,
                                                fontStyle: cell.italic ? 'italic' : undefined,
                                                whiteSpace: cell.wrap ? 'pre-wrap' : 'nowrap',
                                            }}
                                        >
                                            {fid ? <CellChip fid={fid} /> : (
                                                <>
                                                    {cell.formula && <span className="mr-1 text-[9px] font-semibold text-zinc-400">ƒx</span>}
                                                    {shown}
                                                </>
                                            )}
                                        </td>
                                    );
                                })}
                            </tr>
                        ))}
                    </tbody>
                </table>
            </div>
        </div>
    );
};
