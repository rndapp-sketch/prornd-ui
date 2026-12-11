/**
 * A field takes the whole blank it sits in. Agency formats mark blanks with ____, ……,
 * ......, ----- and often split one blank over several runs; a field placed at the cursor
 * or on part of a blank must still replace all of it, or "_____" ends up next to the value.
 *
 * Applied wherever a field's spans are used (editor, filled .docx, browser PDF), so saved
 * layouts made before this rule get it too, and every output agrees.
 */
import type { DocxModel } from './docxModel';

type Span = { r: number; s: number; e: number };

const LEADER = /[_….\-–—]/;
const ONLY_LEADERS = /^[_….\-–—]+$/;
const WORDCHAR = /[A-Za-z0-9]/;

/** "Rs.____" / "No.____": the single dot or dash right after a word stays with the word. */
const keepAbbreviation = (t: string, a: number, end: number) =>
    a > 0 && WORDCHAR.test(t[a - 1]) && /^[.\-–—][_…]/.test(t.slice(a, end)) ? a + 1 : a;
/** "____." : a single full stop after the blank stays as the sentence's full stop. */
const keepFullStop = (t: string, start: number, b: number) =>
    /[_…]\.$/.test(t.slice(start, b)) && (b === t.length || /\s/.test(t[b])) ? b - 1 : b;

/** Blank characters only, and either an underscore / ellipsis or 2+ long ("Rs." keeps its dot, "2025-26" its dash). */
const isBlank = (chars: string) => ONLY_LEADERS.test(chars) && (/[_…]/.test(chars) || chars.length >= 2);

export function effectiveSpans(model: DocxModel, spans: Span[]): Span[] {
    if (!spans.length) return spans;
    const text = (r: number) => model.textNodes[r]?.textContent || '';
    const sorted = [...spans].sort((x, y) => x.r - y.r || x.s - y.s);
    const covered = sorted.map((sp) => text(sp.r).slice(sp.s, sp.e)).join('');
    // A field on real text (an old value, a label) is left exactly as placed
    if (covered && !ONLY_LEADERS.test(covered)) return sorted;

    const first = { ...sorted[0] };
    const last = sorted.length > 1 ? { ...sorted[sorted.length - 1] } : first;
    const middle = sorted.slice(1, -1);
    const before: Span[] = [];
    const after: Span[] = [];
    let leftChars = '';
    let rightChars = '';

    // Left: inside the first run, then earlier runs of the paragraph while they end in blank
    {
        const t = text(first.r);
        let a = first.s;
        while (a > 0 && LEADER.test(t[a - 1])) a--;
        a = keepAbbreviation(t, a, first.s);
        leftChars = t.slice(a, first.s);
        first.s = a;
        const place = model.runPlace.get(first.r);
        for (let i = (place?.i ?? 0) - 1; place && a === 0 && i >= 0; i--) {
            const run = place.runs[i];
            if (run.id < 0) break;
            const rt = text(run.id);
            let k = rt.length;
            while (k > 0 && LEADER.test(rt[k - 1])) k--;
            // "Rs." in its own run before the blank: the dot stays with the word
            if (k > 0 && WORDCHAR.test(rt[k - 1]) && /^[.\-–—]$/.test(rt.slice(k))) k += 1;
            if (k === rt.length) break;
            before.unshift({ r: run.id, s: k, e: rt.length });
            leftChars = rt.slice(k) + leftChars;
            a = k;
        }
    }
    // Right: inside the last run, then later runs while they start with blank
    {
        const t = text(last.r);
        let b = last.e;
        while (b < t.length && LEADER.test(t[b])) b++;
        b = Math.max(last.e, keepFullStop(t, last.s, b));
        rightChars = t.slice(last.e, b);
        last.e = b;
        const place = model.runPlace.get(last.r);
        for (let i = (place?.i ?? 0) + 1; place && b === t.length && i < place.runs.length; i++) {
            const run = place.runs[i];
            if (run.id < 0) break;
            const rt = text(run.id);
            let k = 0;
            while (k < rt.length && LEADER.test(rt[k])) k++;
            if (k === 0) break;
            after.push({ r: run.id, s: 0, e: k });
            rightChars += rt.slice(0, k);
            if (k < rt.length) break;
        }
    }

    if (!isBlank(leftChars + covered + rightChars)) return sorted;
    // Earlier runs first, so the value still lands where the blank starts
    return [...before, first, ...middle, ...(last === first ? [] : [last]), ...after];
}

/**
 * A hand-entered field with an empty value on real text deletes that text (Staff deleted
 * it in the editor). An empty value on a blank, or on an insert point, leaves the agency's
 * blank as it was.
 */
export const isDeletionField = (f: { source: { kind: string }; original: string }) =>
    (f.source.kind === 'manual' || f.source.kind === 'fixed') && !!f.original && !/^[\s_….\-–—]*$/.test(f.original);
