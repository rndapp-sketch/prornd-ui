/**
 * The filled .docx (design §13.1): every field's value written into the agency's own
 * file at its anchor, so fonts, logos, headers / footers and page setup stay theirs.
 *
 * Reading and writing walk the same document.xml with the same numbering
 * (parseDocumentDom), so run r here is the run r the field was placed on.
 */
import JSZip from 'jszip';
import { W, loadDocumentXml, parseDocumentDom } from './docxModel';
import { effectiveSpans, isDeletionField } from './blanks';
import type { FilledValues, UCFieldDef } from '@/utils/ucFill/types';

const XML_NS = 'http://www.w3.org/XML/1998/namespace';

const setText = (t: Element, text: string) => {
    t.textContent = text;
    // Keep leading / trailing spaces (values next to labels)
    t.setAttributeNS(XML_NS, 'xml:space', 'preserve');
};

/** Set a w:t's text; each further line becomes a line break and its own w:t in the same run. */
const setLines = (t: Element, text: string) => {
    const [first, ...rest] = text.split(/\r?\n/);
    setText(t, first);
    let after: Element = t;
    for (const line of rest) {
        const doc = t.ownerDocument!;
        const br = doc.createElementNS(W, 'w:br');
        const next = doc.createElementNS(W, 'w:t');
        setText(next, line);
        after.parentNode!.insertBefore(br, after.nextSibling);
        br.parentNode!.insertBefore(next, br.nextSibling);
        after = next;
    }
};

/** Edits on one w:t, applied right to left so earlier offsets stay valid. */
interface Edit { s: number; e: number; text: string }

export async function buildFilledDocx(original: ArrayBuffer, fields: UCFieldDef[], values: FilledValues): Promise<Uint8Array> {
    const zip = await JSZip.loadAsync(original);
    const entry = zip.file('word/document.xml');
    if (!entry) throw new Error('This .docx has no word/document.xml.');
    const xdoc = loadDocumentXml(await entry.async('string'));
    const model = parseDocumentDom(xdoc);

    const edits = new Map<number, Edit[]>();
    for (const field of fields) {
        const value = values[field.id]?.value ?? '';
        // An empty value leaves the agency's blank as it was, unless Staff deleted real text
        if (!value && !isDeletionField(field)) continue;
        if ('p' in field.anchor) {
            const p = model.paraNodes[field.anchor.p];
            if (!p) continue;
            const r = xdoc.createElementNS(W, 'w:r');
            // Same look as the paragraph mark (its run properties)
            const pPr = Array.from(p.childNodes).find((n) => (n as Element).localName === 'pPr') as Element | undefined;
            const markProps = Array.from(pPr?.childNodes || []).find((n) => (n as Element).localName === 'rPr') as Element | undefined;
            if (markProps) r.appendChild(markProps.cloneNode(true));
            const t = xdoc.createElementNS(W, 'w:t');
            r.appendChild(t);
            setLines(t, value);
            p.appendChild(r);
            continue;
        }
        if (!('spans' in field.anchor)) continue; // an Excel cell: not part of a Word document
        const spans = effectiveSpans(model, field.anchor.spans);
        spans.forEach((sp, i) => edits.set(sp.r, [...(edits.get(sp.r) || []), { s: sp.s, e: sp.e, text: i === 0 ? value : '' }]));
    }

    edits.forEach((list, r) => {
        const t = model.textNodes[r];
        if (!t) return;
        const before = t.textContent || '';
        let text = before;
        [...list].sort((a, b) => b.s - a.s).forEach((ed) => {
            text = text.slice(0, ed.s) + ed.text + text.slice(Math.max(ed.s, ed.e));
        });
        setLines(t, text);
        // The text box's fallback copy shows the same text in older Word versions
        (model.twins.get(r) || []).forEach((twin) => { if ((twin.textContent || '') === before) setLines(twin, text); });
    });

    zip.file('word/document.xml', new XMLSerializer().serializeToString(xdoc));
    return zip.generateAsync({ type: 'uint8array', compression: 'DEFLATE', mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' });
}
