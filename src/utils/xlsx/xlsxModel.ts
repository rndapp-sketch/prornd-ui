/**
 * An Excel format read into a simple grid model for the Prepare UC sheet view (design §9).
 * The workbook is kept as a spreadsheet: fields sit on cells ({ sheet, cell }), values are
 * written into the agency's own workbook, and its formula cells are never overwritten.
 */
import type ExcelJSType from 'exceljs';

export interface SheetCell {
    addr: string;
    r: number;
    c: number;
    /** What the cell shows (a formula cell: its last calculated result). */
    text: string;
    numeric: boolean;
    /** The raw number (a formula cell: its last result), for formulas. */
    num?: number;
    formula?: string;
    rowspan: number;
    colspan: number;
    bold?: boolean;
    italic?: boolean;
    align?: 'left' | 'center' | 'right';
    wrap?: boolean;
    border?: boolean;
}

export interface SheetModel {
    name: string;
    /** Visible rows; null where a merged cell covers the position. */
    rows: (SheetCell | null)[][];
    rowNumbers: number[];
    colNumbers: number[];
    colWidths: number[];
    /** "D8" → the cell (including cells covered by a merge: the merge's top-left). */
    byAddr: Map<string, SheetCell>;
}

export interface WorkbookModel {
    sheets: SheetModel[];
}

const MAX_ROWS = 300;
const MAX_COLS = 40;

export const colLetter = (c: number) => {
    let s = '';
    for (let n = c; n > 0; n = Math.floor((n - 1) / 26)) s = String.fromCharCode(65 + ((n - 1) % 26)) + s;
    return s;
};

/** "B12" → { r: 12, c: 2 } */
export const parseAddr = (addr: string) => {
    const m = /^\$?([A-Z]{1,3})\$?(\d+)$/.exec(addr.toUpperCase());
    if (!m) return null;
    const c = m[1].split('').reduce((n, ch) => n * 26 + (ch.charCodeAt(0) - 64), 0);
    return { r: Number(m[2]), c };
};

const fmtNumber = (n: number) =>
    Number.isInteger(n) ? n.toLocaleString('en-IN') : n.toLocaleString('en-IN', { maximumFractionDigits: 2 });

type CellValue = ExcelJSType.CellValue;

/** A cell value as shown in the sheet. */
export function cellText(v: CellValue): { text: string; numeric: boolean; num?: number; formula?: string } {
    if (v === null || v === undefined) return { text: '', numeric: false };
    if (typeof v === 'number') return { text: fmtNumber(v), numeric: true, num: v };
    if (typeof v === 'string') return { text: v, numeric: false };
    if (typeof v === 'boolean') return { text: v ? 'TRUE' : 'FALSE', numeric: false };
    if (v instanceof Date) return { text: v.toLocaleDateString('en-IN'), numeric: false };
    const o = v as unknown as Record<string, unknown>;
    if ('richText' in o) return { text: (o.richText as { text: string }[]).map((t) => t.text).join(''), numeric: false };
    if ('formula' in o || 'sharedFormula' in o) {
        const res = o.result as CellValue;
        const inner = res === undefined || res === null || (typeof res === 'object' && 'error' in (res as object)) ? { text: '', numeric: false } : cellText(res);
        return { ...inner, formula: String(o.formula ?? o.sharedFormula ?? '') };
    }
    if ('text' in o) return { text: String(o.text), numeric: false };
    if ('error' in o) return { text: String(o.error), numeric: false };
    return { text: String(v), numeric: false };
}

export async function loadExcelJS() {
    return (await import('exceljs')).default;
}

/** Load an .xlsx (bytes) and build the grid model of its visible sheets. */
export async function readXlsx(bytes: ArrayBuffer): Promise<{ workbook: ExcelJSType.Workbook; model: WorkbookModel }> {
    const ExcelJS = await loadExcelJS();
    const workbook = new ExcelJS.Workbook();
    try {
        await workbook.xlsx.load(bytes);
    } catch {
        throw new Error('This is not an .xlsx file (it could not be opened as one).');
    }
    const sheets: SheetModel[] = [];
    workbook.eachSheet((ws) => {
        if (ws.state && ws.state !== 'visible') return;
        const rowCount = Math.min(ws.rowCount || 0, MAX_ROWS);
        const colCount = Math.min(ws.columnCount || 0, MAX_COLS);
        if (!rowCount || !colCount) return;

        // Merges: "A1:C2" → top-left spans, covered positions
        const covered = new Map<string, string>(); // covered addr → top-left addr
        const spans = new Map<string, { rowspan: number; colspan: number }>();
        for (const range of ((ws.model as unknown as { merges?: string[] }).merges || [])) {
            const [a, b] = range.split(':');
            const p1 = parseAddr(a);
            const p2 = parseAddr(b || a);
            if (!p1 || !p2) continue;
            spans.set(`${colLetter(p1.c)}${p1.r}`, { rowspan: p2.r - p1.r + 1, colspan: p2.c - p1.c + 1 });
            for (let r = p1.r; r <= p2.r; r++) for (let c = p1.c; c <= p2.c; c++) {
                if (r !== p1.r || c !== p1.c) covered.set(`${colLetter(c)}${r}`, `${colLetter(p1.c)}${p1.r}`);
            }
        }

        const colNumbers: number[] = [];
        const colWidths: number[] = [];
        for (let c = 1; c <= colCount; c++) {
            const col = ws.getColumn(c);
            if (col.hidden) continue;
            colNumbers.push(c);
            colWidths.push(Math.round((col.width || 9) * 7 + 5));
        }
        const rowNumbers: number[] = [];
        const rows: (SheetCell | null)[][] = [];
        const byAddr = new Map<string, SheetCell>();
        for (let r = 1; r <= rowCount; r++) {
            const row = ws.getRow(r);
            if (row.hidden) continue;
            rowNumbers.push(r);
            const out: (SheetCell | null)[] = [];
            for (const c of colNumbers) {
                const addr = `${colLetter(c)}${r}`;
                if (covered.has(addr)) { out.push(null); continue; }
                const cell = row.getCell(c);
                const { text, numeric, num, formula } = cellText(cell.value);
                const span = spans.get(addr);
                const h = cell.alignment?.horizontal;
                const sc: SheetCell = {
                    addr, r, c, text, numeric, num, formula,
                    rowspan: span?.rowspan ?? 1,
                    colspan: span?.colspan ?? 1,
                    bold: cell.font?.bold || undefined,
                    italic: cell.font?.italic || undefined,
                    align: h === 'center' || h === 'centerContinuous' ? 'center' : h === 'right' ? 'right' : h === 'left' ? 'left' : numeric ? 'right' : undefined,
                    wrap: cell.alignment?.wrapText || undefined,
                    border: !!cell.border && Object.values(cell.border).some((b) => !!(b as { style?: string } | undefined)?.style),
                };
                out.push(sc);
                byAddr.set(addr, sc);
            }
            rows.push(out);
        }
        // A covered address resolves to its merge's top-left cell
        covered.forEach((top, addr) => { const t = byAddr.get(top); if (t) byAddr.set(addr, t); });
        sheets.push({ name: ws.name, rows, rowNumbers, colNumbers, colWidths, byAddr });
    });
    if (!sheets.length) throw new Error('This workbook has no visible sheet with content.');
    return { workbook, model: { sheets } };
}

/** The words that say what belongs in a cell: the column header above it and the row label to its left. */
export function cellContextLabel(sheet: SheetModel, addr: string): string {
    const p = parseAddr(addr);
    if (!p) return '';
    const isLabel = (cell: SheetCell | undefined) => !!cell && !!cell.text.trim() && !cell.numeric && !cell.formula;
    let rowLabel = '';
    for (let c = p.c - 1; c >= 1 && !rowLabel; c--) {
        const cell = sheet.byAddr.get(`${colLetter(c)}${p.r}`);
        if (isLabel(cell)) rowLabel = cell!.text.trim();
    }
    let header = '';
    for (let r = p.r - 1; r >= Math.max(1, p.r - 15) && !header; r--) {
        const cell = sheet.byAddr.get(`${colLetter(p.c)}${r}`);
        if (isLabel(cell) && cell!.addr !== addr) header = cell!.text.trim();
    }
    return [header, rowLabel].filter(Boolean).join(' — ').replace(/\s+/g, ' ').slice(0, 160);
}
