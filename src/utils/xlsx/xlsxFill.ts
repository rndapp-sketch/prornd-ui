/**
 * Filling an Excel format (design §9): the values in the agency's own workbook, a preview
 * of its formulas from the filled values, and the sheets as HTML for the browser PDF.
 */
import { evaluateFormula, BASE_FUNCTIONS } from '@/utils/ucFill/expr';
import { isDeletionField } from '@/utils/docx/blanks';
import type { FilledValues, UCFieldDef } from '@/utils/ucFill/types';
import { colLetter, loadExcelJS, parseAddr, readXlsx, type SheetModel, type WorkbookModel } from './xlsxModel';

/** "4,20,000.00" / "₹ 420000" → 420000; null when it isn't a number. */
export const toNumber = (v: string): number | null => {
    const t = v.replace(/[₹,\s]/g, '').replace(/^Rs\.?/i, '');
    if (!t || !/^-?\d+(\.\d+)?$/.test(t)) return null;
    return Number(t);
};

const fieldCells = (fields: UCFieldDef[]) =>
    fields.filter((f) => 'cell' in f.anchor) as (UCFieldDef & { anchor: { sheet: string; cell: string } })[];

/** What each field puts in its cell: text, a number, null (empty the cell) or undefined (leave it). */
function cellWrites(fields: UCFieldDef[], values: FilledValues) {
    const out = new Map<string, { sheet: string; cell: string; value: string | number | null }>();
    for (const f of fieldCells(fields)) {
        const v = values[f.id]?.value ?? '';
        if (!v) {
            // Staff deleted the cell's text: empty it; otherwise the agency's cell stays
            if (isDeletionField(f)) out.set(`${f.anchor.sheet}!${f.anchor.cell}`, { ...f.anchor, value: null });
            continue;
        }
        const n = f.format === 'amount' || f.format === 'number' ? toNumber(v) : null;
        out.set(`${f.anchor.sheet}!${f.anchor.cell}`, { ...f.anchor, value: n ?? v });
    }
    return out;
}

/**
 * Formula cells recalculated from the filled values, for the screen and the browser PDF.
 * Supports SUM / MIN / MAX / ROUND / ABS, cell references, ranges and + - * /; anything
 * else (other functions, other sheets) keeps the result saved in the file.
 */
export function previewFormulas(sheet: SheetModel, written: Map<string, string | number | null>): Map<string, string> {
    const out = new Map<string, string>();
    previewFormulaNumbers(sheet, written).forEach((v, addr) => {
        out.set(addr, Number.isInteger(v) ? v.toLocaleString('en-IN') : v.toLocaleString('en-IN', { maximumFractionDigits: 2 }));
    });
    return out;
}

/** previewFormulas as numbers: "D19" → 4000.5. */
export function previewFormulaNumbers(sheet: SheetModel, written: Map<string, string | number | null>): Map<string, number> {
    const out = new Map<string, number>();
    const memo = new Map<string, number | undefined>();
    const visiting = new Set<string>();

    const valueOf = (addr: string): number | undefined => {
        if (memo.has(addr)) return memo.get(addr);
        if (visiting.has(addr)) return undefined;
        const cell = sheet.byAddr.get(addr);
        let v: number | undefined;
        if (written.has(addr)) {
            const w = written.get(addr);
            v = typeof w === 'number' ? w : typeof w === 'string' ? (toNumber(w) ?? undefined) : 0;
        } else if (cell?.formula) {
            visiting.add(addr);
            v = evalCell(cell.formula) ?? cell.num;
            visiting.delete(addr);
        } else {
            v = cell?.num ?? (cell && !cell.text.trim() ? 0 : undefined);
        }
        if (v === undefined && !cell) v = 0; // a cell outside the sheet's content is empty
        memo.set(addr, v);
        return v;
    };

    const evalCell = (formula: string): number | undefined => {
        let f = formula.replace(/^=/, '').replace(/\$/g, '');
        if (f.includes('!')) return undefined; // another sheet
        // A1:B3 → A1,A2,…  (cells listed for sum / min / max)
        f = f.replace(/\b([A-Z]{1,3})(\d+):([A-Z]{1,3})(\d+)\b/gi, (_m, c1, r1, c2, r2) => {
            const a = parseAddr(`${c1}${r1}`)!;
            const b = parseAddr(`${c2}${r2}`)!;
            const list: string[] = [];
            for (let r = Math.min(a.r, b.r); r <= Math.max(a.r, b.r); r++) {
                for (let c = Math.min(a.c, b.c); c <= Math.max(a.c, b.c); c++) list.push(`${colLetter(c)}${r}`);
            }
            return list.join(',');
        });
        f = f.replace(/\b(SUM|MIN|MAX|ROUND|ABS)\s*\(/gi, (_m, fn: string) => `${fn.toLowerCase()}(`);
        try {
            return evaluateFormula(f, {
                variable: (name) => (/^[A-Z]{1,3}\d+$/i.test(name) ? valueOf(name.toUpperCase()) : undefined),
                functions: BASE_FUNCTIONS,
            });
        } catch {
            return undefined;
        }
    };

    sheet.byAddr.forEach((cell, addr) => {
        if (!cell.formula || cell.addr !== addr) return;
        const v = valueOf(addr);
        if (v !== undefined) out.set(addr, Math.round(v * 100) / 100);
    });
    return out;
}

/** The values of each sheet's field cells, keyed "D8", for one sheet. */
export const sheetWrites = (sheetName: string, fields: UCFieldDef[], values: FilledValues) => {
    const m = new Map<string, string | number | null>();
    cellWrites(fields, values).forEach((w) => { if (w.sheet === sheetName) m.set(w.cell, w.value); });
    return m;
};

/** The filled .xlsx: the agency's workbook with the field cells set; formula cells untouched; recalculated on open. */
export async function buildFilledXlsx(original: ArrayBuffer, fields: UCFieldDef[], values: FilledValues): Promise<Uint8Array> {
    const ExcelJS = await loadExcelJS();
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(original);
    // The formulas' new results, stored as each formula cell's saved value: LibreOffice (and
    // other viewers) show saved results without recalculating, so the totals must be right in the file
    const { model } = await readXlsx(original);
    const results = new Map(model.sheets.map((sh) => [sh.name, previewFormulaNumbers(sh, sheetWrites(sh.name, fields, values))]));
    cellWrites(fields, values).forEach(({ sheet, cell, value }) => {
        const ws = wb.getWorksheet(sheet);
        if (!ws) return;
        const c = ws.getCell(cell);
        const v = c.value as unknown as Record<string, unknown> | null;
        if (v && typeof v === 'object' && ('formula' in v || 'sharedFormula' in v)) return; // the agency's formula stays
        c.value = value;
        if (typeof value === 'number' && !c.numFmt) c.numFmt = '#,##0.00';
    });
    results.forEach((byAddr, sheetName) => {
        const ws = wb.getWorksheet(sheetName);
        if (!ws) return;
        byAddr.forEach((num, addr) => {
            const c = ws.getCell(addr);
            const v = c.value as unknown as Record<string, unknown> | null;
            if (v && typeof v === 'object' && ('formula' in v || 'sharedFormula' in v)) {
                c.value = { ...v, result: num } as unknown as typeof c.value;
            }
        });
    });
    wb.calcProperties = { ...(wb.calcProperties || {}), fullCalcOnLoad: true };
    const buf = await wb.xlsx.writeBuffer();
    return new Uint8Array(buf as ArrayBuffer);
}

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

/** The filled sheets as HTML tables (one per sheet, each on its own page) for the browser PDF. */
export function renderSheetsHtml(model: WorkbookModel, fields: UCFieldDef[], values: FilledValues): string {
    return model.sheets.map((sheet, i) => {
        const written = sheetWrites(sheet.name, fields, values);
        const formulas = previewFormulas(sheet, written);
        const total = sheet.colWidths.reduce((a, b) => a + b, 0) || 1;
        const cols = sheet.colWidths.map((w) => `<col style="width:${((w / total) * 100).toFixed(2)}%">`).join('');
        const rows = sheet.rows.map((row) => `<tr>${row.map((cell) => {
            if (!cell) return '';
            let text = cell.text;
            let filled = false;
            if (written.has(cell.addr)) {
                const w = written.get(cell.addr);
                text = w === null ? '' : typeof w === 'number' ? w.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) : String(w);
                filled = true;
            } else if (cell.formula && formulas.has(cell.addr)) {
                text = formulas.get(cell.addr)!;
            }
            const style = [
                cell.align ? `text-align:${cell.align}` : '',
                cell.bold ? 'font-weight:bold' : '',
                cell.italic ? 'font-style:italic' : '',
                cell.wrap ? 'white-space:pre-wrap' : 'white-space:nowrap',
            ].filter(Boolean).join(';');
            return `<td${cell.rowspan > 1 ? ` rowspan="${cell.rowspan}"` : ''}${cell.colspan > 1 ? ` colspan="${cell.colspan}"` : ''}`
                + ` class="${cell.border ? 'b' : ''}${filled ? ' v' : ''}" style="${style}">${esc(text) || '&nbsp;'}</td>`;
        }).join('')}</tr>`).join('');
        return `${i > 0 ? '<div class="page-break"></div>' : ''}<table class="xl"><colgroup>${cols}</colgroup>${rows}</table>`;
    }).join('');
}
