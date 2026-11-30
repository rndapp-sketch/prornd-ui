/**
 * PDF route B (design §13.2): the filled document laid out on A4 pages in the browser,
 * used when LibreOffice is not available on the server.
 *
 * Unlike htmlToPdfBytes (one tall image sliced every A4 height), the layout is paginated
 * BEFORE rendering: whole paragraphs and table rows only on each page, a split table
 * repeats its first row, and every page gets "Page x of y". Each page is then rendered
 * on its own.
 */
import html2canvas from 'html2canvas';
import jsPDF from 'jspdf';
import type { DocxBlock, DocxModel, DocxPara } from './docxModel';
import { effectiveSpans, isDeletionField } from './blanks';
import type { FilledValues, UCFieldDef } from '@/utils/ucFill/types';

// Private-use characters mark where a value starts / ends until the text is escaped
const OPEN = '\uE000';
const CLOSE = '\uE001';

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

/** The filled document as static HTML (values in place of their anchors). */
export function renderFilledHtml(model: DocxModel, fields: UCFieldDef[], values: FilledValues): string {
    const byRun = new Map<number, { s: number; e: number; text: string }[]>();
    const byPara = new Map<number, string[]>();
    for (const f of fields) {
        const v = values[f.id]?.value ?? '';
        if ('p' in f.anchor) {
            if (v) byPara.set(f.anchor.p, [...(byPara.get(f.anchor.p) || []), v]);
            continue;
        }
        if (!v && !isDeletionField(f)) continue; // empty value: the agency's blank stays (deleted text goes)
        effectiveSpans(model, f.anchor.spans)
            .forEach((sp, i) => byRun.set(sp.r, [...(byRun.get(sp.r) || []), { s: sp.s, e: sp.e, text: i === 0 ? v : '' }]));
    }

    const para = (p: DocxPara) => {
        let html = '';
        for (const run of p.runs) {
            if (run.br) { html += '<br/>'; continue; }
            let text = run.text;
            (run.id >= 0 ? byRun.get(run.id) || [] : []).sort((a, b) => b.s - a.s).forEach((ed) => {
                text = text.slice(0, ed.s) + OPEN + ed.text + CLOSE + text.slice(Math.max(ed.s, ed.e));
            });
            let inner = esc(text).split(OPEN).join('<span class="v">').split(CLOSE).join('</span>');
            if (run.bold) inner = `<b>${inner}</b>`;
            if (run.italic) inner = `<i>${inner}</i>`;
            if (run.underline) inner = `<u>${inner}</u>`;
            html += inner;
        }
        (byPara.get(p.pid) || []).forEach((v) => { html += `<span class="v">${esc(v)}</span>`; });
        const cls = p.textbox ? ' class="tb"' : '';
        return `<p${cls} style="text-align:${p.align || 'left'}">${html || '&nbsp;'}</p>`;
    };
    const blocks = (list: DocxBlock[]): string => list.map((b) => (b.kind === 'p' ? para(b) : `<table>${
        b.rows.map((row) => `<tr>${row.map((c) => `<td colspan="${c.colspan}" rowspan="${c.rowspan}">${blocks(c.blocks)}</td>`).join('')}</tr>`).join('')
    }</table>`)).join('');
    return blocks(model.blocks);
}

const PAGE_W = 794; // A4 at 96 dpi
const PAGE_H = 1123;
const MARGIN = 56;
const FOOTER = 28;
const CONTENT_H = PAGE_H - 2 * MARGIN - FOOTER;

const STYLE = `
* { box-sizing: border-box; }
body { margin: 0; background: #fff; }
.page { width: ${PAGE_W}px; height: ${PAGE_H}px; padding: ${MARGIN}px; position: relative; overflow: hidden; background: #fff;
  font-family: "Times New Roman", Times, serif; font-size: 12.5px; line-height: 1.4; color: #000; }
.page p { margin: 0 0 4px; min-height: 1em; }
.page table { width: 100%; border-collapse: collapse; margin: 4px 0 8px; }
.page td { border: 1px solid #000; padding: 3px 5px; vertical-align: top; }
.page td p { margin: 0; }
.page .tb { border-left: 2px solid #999; padding-left: 6px; }
.page .v { font-weight: bold; }
.foot { position: absolute; left: ${MARGIN}px; right: ${MARGIN}px; bottom: ${MARGIN - 20}px; text-align: center; font-size: 10px; color: #444; }
`;

/** Lay `bodyHtml` out on A4 pages; returns the pages' HTML. */
function paginate(doc: Document, bodyHtml: string): string[] {
    const probe = doc.createElement('div');
    probe.className = 'page';
    probe.style.height = 'auto';
    probe.innerHTML = bodyHtml;
    doc.body.appendChild(probe);

    const outer = (el: Element) => {
        const cs = doc.defaultView!.getComputedStyle(el);
        return (el as HTMLElement).offsetHeight + parseFloat(cs.marginTop || '0') + parseFloat(cs.marginBottom || '0');
    };

    const pages: string[][] = [[]];
    let used = 0;
    const newPage = () => { pages.push([]); used = 0; };
    const put = (html: string, h: number) => {
        if (used > 0 && used + h > CONTENT_H) newPage();
        pages[pages.length - 1].push(html);
        used += h;
    };

    for (const el of Array.from(probe.children)) {
        const h = outer(el);
        if (el.tagName !== 'TABLE' || h <= CONTENT_H - used || h <= 0) {
            put(el.outerHTML, Math.min(h, CONTENT_H));
            continue;
        }
        // A table that doesn't fit: split between rows, repeating the first row
        const rows = Array.from((el as HTMLTableElement).rows);
        const head = rows[0];
        const headH = head.offsetHeight;
        let chunk: string[] = [];
        let chunkH = 0;
        const flush = () => {
            if (!chunk.length) return;
            pages[pages.length - 1].push(`<table>${chunk.join('')}</table>`);
            used += chunkH + 12;
            chunk = [];
            chunkH = 0;
        };
        rows.forEach((row, i) => {
            const rh = row.offsetHeight;
            if (used + chunkH + rh + 12 > CONTENT_H && (chunk.length || used > 0)) {
                flush();
                newPage();
                if (i > 0) { chunk.push(head.outerHTML); chunkH += headH; }
            }
            chunk.push(row.outerHTML);
            chunkH += rh;
        });
        flush();
    }
    probe.remove();
    return pages.map((p) => p.join(''));
}

/** The filled document as an A4 PDF, paginated without cutting lines or rows. */
export async function filledHtmlToPdf(bodyHtml: string, title: string): Promise<ArrayBuffer> {
    const iframe = document.createElement('iframe');
    iframe.style.cssText = `position:fixed;left:-99999px;top:0;width:${PAGE_W + 40}px;height:${PAGE_H}px;border:0;visibility:hidden;`;
    document.body.appendChild(iframe);
    try {
        const idoc = iframe.contentDocument!;
        idoc.open();
        idoc.write(`<!doctype html><html><head><meta charset="utf-8"><title>${esc(title)}</title><style>${STYLE}</style></head><body></body></html>`);
        idoc.close();
        try { await (idoc as Document & { fonts?: FontFaceSet }).fonts?.ready; } catch { /* ignore */ }

        const pages = paginate(idoc, bodyHtml);
        const pdf = new jsPDF('p', 'pt', 'a4');
        const w = pdf.internal.pageSize.getWidth();
        const h = pdf.internal.pageSize.getHeight();
        for (let i = 0; i < pages.length; i++) {
            const page = idoc.createElement('div');
            page.className = 'page';
            page.innerHTML = `${pages[i]}<div class="foot">${esc(title)} — Page ${i + 1} of ${pages.length}</div>`;
            idoc.body.appendChild(page);
            const canvas = await html2canvas(page, { scale: 2, useCORS: true, logging: false, windowWidth: PAGE_W + 40 });
            if (i > 0) pdf.addPage();
            pdf.addImage(canvas.toDataURL('image/jpeg', 0.92), 'JPEG', 0, 0, w, h);
            page.remove();
        }
        return pdf.output('arraybuffer');
    } finally {
        iframe.remove();
    }
}
