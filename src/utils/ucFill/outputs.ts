/**
 * The files a verified UC document produces (design §13): the filled agency file and its
 * PDF, and one combined PDF of every document of the request.
 *
 * PDF: route A (LibreOffice on the server, identical to the filled file) when the server
 * has it, else route B (paginated in the browser, docx/docxPdf).
 */
import { PDFDocument } from 'pdf-lib';
import { getFileUrl } from '@/utils/fileUtils';
import { buildFilledDocx } from '@/utils/docx/docxWrite';
import { filledHtmlToPdf, renderFilledHtml } from '@/utils/docx/docxPdf';
import type { DocxModel } from '@/utils/docx/docxModel';
import type { FilledValues, UCFieldDef } from './types';
import { buildFilledXlsx, renderSheetsHtml } from '@/utils/xlsx/xlsxFill';
import type { WorkbookModel } from '@/utils/xlsx/xlsxModel';

export const bytesToBase64 = (bytes: Uint8Array | ArrayBuffer) => {
    const u8 = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
    let s = '';
    for (let i = 0; i < u8.length; i += 0x8000) s += String.fromCharCode(...u8.subarray(i, i + 0x8000));
    return btoa(s);
};

const base64ToBytes = (b64: string) => Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));

export interface DocumentOutputs {
    docx: Uint8Array;
    pdf: Uint8Array;
    route: 'libreoffice' | 'browser';
}

/** `serverPdf` asks the server to convert (route A); it returns null when it can't. */
export async function makeDocumentOutputs(opts: {
    original: ArrayBuffer;
    model: DocxModel;
    fields: UCFieldDef[];
    values: FilledValues;
    title: string;
    serverPdf: (fileName: string, docxBase64: string) => Promise<string | null>;
}): Promise<DocumentOutputs> {
    const docx = await buildFilledDocx(opts.original, opts.fields, opts.values);
    let pdfB64: string | null = null;
    try {
        pdfB64 = await opts.serverPdf(`${opts.title}.docx`, bytesToBase64(docx));
    } catch {
        pdfB64 = null; // fall back to the browser
    }
    if (pdfB64) return { docx, pdf: base64ToBytes(pdfB64), route: 'libreoffice' };
    const pdf = new Uint8Array(await filledHtmlToPdf(renderFilledHtml(opts.model, opts.fields, opts.values), opts.title));
    return { docx, pdf, route: 'browser' };
}

/** One PDF of several, in the given order. Sources are stored file URLs or bytes. */
export async function combinePdfs(sources: (string | Uint8Array)[]): Promise<Uint8Array> {
    const out = await PDFDocument.create();
    for (const src of sources) {
        const bytes = typeof src === 'string'
            ? new Uint8Array(await (await fetch(getFileUrl(src), { credentials: 'include' })).arrayBuffer())
            : src;
        const pdf = await PDFDocument.load(bytes, { ignoreEncryption: true });
        (await out.copyPages(pdf, pdf.getPageIndices())).forEach((p) => out.addPage(p));
    }
    return out.save();
}

/** An Excel format's outputs: the filled .xlsx and its PDF (LibreOffice, else the browser in landscape). */
export async function makeXlsxOutputs(opts: {
    original: ArrayBuffer;
    model: WorkbookModel;
    fields: UCFieldDef[];
    values: FilledValues;
    title: string;
    serverPdf: (fileName: string, base64: string) => Promise<string | null>;
}): Promise<{ file: Uint8Array; pdf: Uint8Array; route: 'libreoffice' | 'browser' }> {
    const file = await buildFilledXlsx(opts.original, opts.fields, opts.values);
    let pdfB64: string | null = null;
    try {
        pdfB64 = await opts.serverPdf(`${opts.title}.xlsx`, bytesToBase64(file));
    } catch {
        pdfB64 = null;
    }
    if (pdfB64) return { file, pdf: base64ToBytes(pdfB64), route: 'libreoffice' };
    const pdf = new Uint8Array(await filledHtmlToPdf(renderSheetsHtml(opts.model, opts.fields, opts.values), opts.title, 'landscape'));
    return { file, pdf, route: 'browser' };
}
