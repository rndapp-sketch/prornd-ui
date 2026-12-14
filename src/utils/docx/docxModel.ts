/**
 * A .docx read into a simple block model for the Prepare UC editor, keeping a stable
 * number for every paragraph (pid) and every text element (run id = index of its w:t).
 * Field anchors point at those numbers, so a value can later be written back into the
 * agency's own file (design §8.2, §13.1).
 *
 * The same walk is used for reading and (M3) writing, so numbering always agrees:
 * - mc:Fallback is skipped: Word stores text boxes twice (mc:Choice + mc:Fallback) and
 *   only the Choice copy is numbered. `twins` maps each Choice w:t to its Fallback copy.
 * - Text-box content (w:txbxContent) is read where its anchor run sits and shown as
 *   blocks right after the paragraph that holds it.
 */
import JSZip from 'jszip';

export const W = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main';
const MC = 'http://schemas.openxmlformats.org/markup-compatibility/2006';

export type Align = 'left' | 'center' | 'right' | 'justify';

export interface DocxRun {
    /** Index of the w:t element; -1 for tabs / breaks that carry no editable text. */
    id: number;
    text: string;
    bold?: boolean;
    italic?: boolean;
    underline?: boolean;
    /** A line break (w:br / w:cr) instead of text. */
    br?: boolean;
}

export interface DocxPara {
    kind: 'p';
    pid: number;
    align?: Align;
    runs: DocxRun[];
    textbox?: boolean;
}

export interface DocxCell {
    blocks: DocxBlock[];
    colspan: number;
    rowspan: number;
}

export interface DocxTable {
    kind: 'table';
    rows: DocxCell[][];
}

export type DocxBlock = DocxPara | DocxTable;

export interface DocxModel {
    blocks: DocxBlock[];
    /** w:t elements by run id. */
    textNodes: Element[];
    /** w:p elements by pid. */
    paraNodes: Element[];
    /** Run id → the same text in a text box's mc:Fallback copy. */
    twins: Map<number, Element[]>;
    /** Run id → its paragraph's run list and position in it (for blanks spread over runs). */
    runPlace: Map<number, { runs: DocxRun[]; i: number }>;
}

const isW = (n: Node, name: string): n is Element =>
    n.nodeType === 1 && (n as Element).namespaceURI === W && (n as Element).localName === name;
const isMc = (n: Node, name: string): n is Element =>
    n.nodeType === 1 && (n as Element).namespaceURI === MC && (n as Element).localName === name;
const kids = (el: Element) => Array.from(el.childNodes).filter((n): n is Element => n.nodeType === 1);
const wAttr = (el: Element | null | undefined, name: string) => el?.getAttributeNS(W, name) ?? el?.getAttribute(`w:${name}`) ?? null;
const child = (el: Element | null | undefined, name: string) => (el ? kids(el).find((k) => isW(k, name)) ?? null : null);

const onOff = (el: Element | null) => {
    if (!el) return false;
    const v = wAttr(el, 'val');
    return v === null || !['0', 'false', 'off', 'none'].includes(v.toLowerCase());
};

const ALIGN: Record<string, Align> = { left: 'left', start: 'left', center: 'center', right: 'right', end: 'right', both: 'justify', distribute: 'justify' };

/** All w:t below `el` in document order, not entering mc:Fallback. */
const textElementsIn = (el: Element, skipFallback: boolean): Element[] => {
    const out: Element[] = [];
    const walk = (n: Element) => {
        if (skipFallback && isMc(n, 'Fallback')) return;
        if (isW(n, 't')) out.push(n);
        kids(n).forEach(walk);
    };
    walk(el);
    return out;
};

export function parseDocumentXml(xml: string): DocxModel {
    return parseDocumentDom(loadDocumentXml(xml));
}

export function loadDocumentXml(xml: string): Document {
    const xdoc = new DOMParser().parseFromString(xml, 'application/xml');
    if (xdoc.getElementsByTagName('parsererror').length) throw new Error('The Word file could not be read (document.xml is not valid).');
    return xdoc;
}

/** The model of an already-parsed document.xml; its element lists point into `xdoc`. */
export function parseDocumentDom(xdoc: Document): DocxModel {
    const body = xdoc.getElementsByTagNameNS(W, 'body')[0];
    if (!body) throw new Error('The Word file has no document body.');

    const textNodes: Element[] = [];
    const paraNodes: Element[] = [];
    const twins = new Map<number, Element[]>();

    const parseBlocks = (container: Element, textbox = false): DocxBlock[] => {
        const blocks: DocxBlock[] = [];
        for (const el of kids(container)) {
            if (isW(el, 'p')) blocks.push(...parsePara(el, textbox));
            else if (isW(el, 'tbl')) blocks.push(parseTable(el, textbox));
            else if (isW(el, 'sdt')) {
                const content = child(el, 'sdtContent');
                if (content) blocks.push(...parseBlocks(content, textbox));
            } else if (isW(el, 'customXml')) blocks.push(...parseBlocks(el, textbox));
        }
        return blocks;
    };

    /** A paragraph, followed by the blocks of any text boxes anchored in it. */
    const parsePara = (p: Element, textbox: boolean): DocxBlock[] => {
        const pid = paraNodes.length;
        paraNodes.push(p);
        const pPr = child(p, 'pPr');
        const jc = wAttr(child(pPr, 'jc'), 'val');
        const para: DocxPara = { kind: 'p', pid, runs: [], align: jc ? ALIGN[jc] : undefined, textbox: textbox || undefined };
        const boxes: DocxBlock[] = [];

        const readRun = (r: Element) => {
            const rPr = child(r, 'rPr');
            const style = {
                bold: onOff(child(rPr, 'b')) || undefined,
                italic: onOff(child(rPr, 'i')) || undefined,
                underline: (() => { const u = child(rPr, 'u'); return u ? (wAttr(u, 'val') || 'single') !== 'none' : false; })() || undefined,
            };
            for (const k of kids(r)) {
                if (isW(k, 't')) {
                    const id = textNodes.length;
                    textNodes.push(k);
                    para.runs.push({ id, text: k.textContent || '', ...style });
                } else if (isW(k, 'tab') || isW(k, 'ptab')) {
                    para.runs.push({ id: -1, text: ' ', ...style });
                } else if (isW(k, 'br') || isW(k, 'cr')) {
                    para.runs.push({ id: -1, text: '', br: true });
                } else if (isW(k, 'noBreakHyphen')) {
                    para.runs.push({ id: -1, text: '-', ...style });
                } else {
                    readEmbedded(k);
                }
            }
        };

        /** Drawings / VML / AlternateContent inside a run: text boxes become blocks. */
        const readEmbedded = (el: Element) => {
            if (isMc(el, 'AlternateContent')) {
                const choice = kids(el).find((k) => isMc(k, 'Choice'));
                const fallback = kids(el).find((k) => isMc(k, 'Fallback'));
                const first = textNodes.length;
                if (choice) readEmbedded(choice);
                // Pair the Choice text with the Fallback copy, in order
                if (fallback) {
                    const fbTexts = textElementsIn(fallback, false);
                    for (let i = 0; first + i < textNodes.length && i < fbTexts.length; i++) {
                        twins.set(first + i, [...(twins.get(first + i) || []), fbTexts[i]]);
                    }
                }
                return;
            }
            if (isMc(el, 'Fallback')) return;
            if (isW(el, 'txbxContent')) {
                boxes.push(...parseBlocks(el, true));
                return;
            }
            kids(el).forEach(readEmbedded);
        };

        const readInline = (el: Element) => {
            for (const k of kids(el)) {
                if (isW(k, 'r')) readRun(k);
                else if (isW(k, 'pPr') || isW(k, 'del') || isW(k, 'moveFrom')) continue;
                else if (isW(k, 'sdt')) { const c = child(k, 'sdtContent'); if (c) readInline(c); }
                else if (isW(k, 'hyperlink') || isW(k, 'fldSimple') || isW(k, 'ins') || isW(k, 'smartTag')
                    || isW(k, 'customXml') || isW(k, 'moveTo') || isW(k, 'dir') || isW(k, 'bdo')) readInline(k);
                else readEmbedded(k);
            }
        };
        readInline(p);
        return [para, ...boxes];
    };

    const parseTable = (tbl: Element, textbox: boolean): DocxTable => {
        const rows: DocxCell[][] = [];
        // Grid column → the cell a vertical merge continues
        const owners = new Map<number, DocxCell>();
        for (const tr of kids(tbl).filter((k) => isW(k, 'tr'))) {
            const row: DocxCell[] = [];
            let col = Number(wAttr(child(child(tr, 'trPr'), 'gridBefore'), 'val') || 0);
            for (const tc of kids(tr).filter((k) => isW(k, 'tc') || isW(k, 'sdt'))) {
                const cellEl = isW(tc, 'sdt') ? kids(child(tc, 'sdtContent') || tc).find((k) => isW(k, 'tc')) : tc;
                if (!cellEl) continue;
                const tcPr = child(cellEl, 'tcPr');
                const span = Math.max(1, Number(wAttr(child(tcPr, 'gridSpan'), 'val') || 1));
                const vMerge = child(tcPr, 'vMerge');
                const vVal = vMerge ? (wAttr(vMerge, 'val') || 'continue') : null;
                if (vVal === 'continue' && owners.get(col)) {
                    owners.get(col)!.rowspan += 1;
                    // Text in a continued cell is rare but numbered so ids stay in step
                    parseBlocks(cellEl, textbox);
                } else {
                    const cell: DocxCell = { blocks: parseBlocks(cellEl, textbox), colspan: span, rowspan: 1 };
                    if (!cell.blocks.length) cell.blocks.push({ kind: 'p', pid: -1, runs: [] });
                    row.push(cell);
                    for (let c = col; c < col + span; c++) {
                        if (vVal === 'restart') owners.set(c, cell); else owners.delete(c);
                    }
                }
                col += span;
            }
            if (row.length) rows.push(row);
        }
        return { kind: 'table', rows };
    };

    const blocks = parseBlocks(body);
    const runPlace = new Map<number, { runs: DocxRun[]; i: number }>();
    const index = (list: DocxBlock[]) => list.forEach((b) => {
        if (b.kind === 'p') b.runs.forEach((r, i) => { if (r.id >= 0) runPlace.set(r.id, { runs: b.runs, i }); });
        else b.rows.forEach((row) => row.forEach((c) => index(c.blocks)));
    });
    index(blocks);
    return { blocks, textNodes, paraNodes, twins, runPlace };
}

/** Load a .docx (bytes) and read its main document. */
export async function readDocx(bytes: ArrayBuffer): Promise<{ zip: JSZip; xml: string; model: DocxModel }> {
    let zip: JSZip;
    try {
        zip = await JSZip.loadAsync(bytes);
    } catch {
        throw new Error('This is not a .docx file (it could not be opened as one).');
    }
    const entry = zip.file('word/document.xml');
    if (!entry) throw new Error('This .docx has no word/document.xml.');
    const xml = await entry.async('string');
    return { zip, xml, model: parseDocumentXml(xml) };
}
