/**
 * A small, safe formula evaluator for UC fields (design §7). Templates are user content,
 * so nothing here ever reaches eval / Function: formulas are tokenised and evaluated by
 * hand. Allowed: numbers, + - * / and brackets, variable names, "strings", and the
 * functions passed in (sum, min, max, round, abs, group, …).
 *
 *   opening_balance + fund_received - paid
 *   round(closing_balance / total_sanction_amount * 100, 2)
 *   group("budget_type", "Recurring", "paid")
 */

type Token =
    | { t: 'num'; v: number }
    | { t: 'str'; v: string }
    | { t: 'id'; v: string }
    | { t: 'op'; v: '+' | '-' | '*' | '/' | '(' | ')' | ',' };

export class FormulaError extends Error {}

function tokenize(src: string): Token[] {
    const out: Token[] = [];
    let i = 0;
    while (i < src.length) {
        const c = src[i];
        if (/\s/.test(c)) { i++; continue; }
        if (/[0-9.]/.test(c)) {
            const m = /^(\d+(\.\d*)?|\.\d+)/.exec(src.slice(i));
            if (!m) throw new FormulaError(`Unexpected "${c}"`);
            out.push({ t: 'num', v: Number(m[0]) });
            i += m[0].length;
            continue;
        }
        if (/[A-Za-z_]/.test(c)) {
            const m = /^[A-Za-z_][A-Za-z0-9_]*/.exec(src.slice(i))!;
            out.push({ t: 'id', v: m[0] });
            i += m[0].length;
            continue;
        }
        if (c === '"' || c === "'") {
            const end = src.indexOf(c, i + 1);
            if (end < 0) throw new FormulaError('A text in quotes is not closed');
            out.push({ t: 'str', v: src.slice(i + 1, end) });
            i = end + 1;
            continue;
        }
        if ('+-*/(),'.includes(c)) {
            out.push({ t: 'op', v: c as '+' });
            i++;
            continue;
        }
        throw new FormulaError(`"${c}" is not allowed in a formula`);
    }
    return out;
}

type Value = number | string;

export interface FormulaEnv {
    /** A variable's number, or undefined when the name is unknown. */
    variable: (name: string) => number | undefined;
    functions: Record<string, (...args: Value[]) => number>;
}

export function evaluateFormula(src: string, env: FormulaEnv): number {
    const tokens = tokenize(src);
    let pos = 0;
    const peek = () => tokens[pos];
    const isOp = (v: string) => peek()?.t === 'op' && (peek() as { v: string }).v === v;
    const expectOp = (v: string) => {
        if (!isOp(v)) throw new FormulaError(`Expected "${v}"`);
        pos++;
    };
    const num = (v: Value): number => {
        if (typeof v !== 'number') throw new FormulaError(`"${v}" is text, not a number`);
        return v;
    };

    const expr = (): Value => {
        let left = term();
        while (isOp('+') || isOp('-')) {
            const op = (tokens[pos++] as { v: string }).v;
            const right = term();
            left = op === '+' ? num(left) + num(right) : num(left) - num(right);
        }
        return left;
    };
    const term = (): Value => {
        let left = unary();
        while (isOp('*') || isOp('/')) {
            const op = (tokens[pos++] as { v: string }).v;
            const right = num(unary());
            if (op === '/' && right === 0) throw new FormulaError('Division by zero');
            left = op === '*' ? num(left) * right : num(left) / right;
        }
        return left;
    };
    const unary = (): Value => {
        if (isOp('-')) { pos++; return -num(unary()); }
        if (isOp('+')) { pos++; return num(unary()); }
        return primary();
    };
    const primary = (): Value => {
        const tok = peek();
        if (!tok) throw new FormulaError('The formula ends too early');
        if (tok.t === 'num' || tok.t === 'str') { pos++; return tok.v; }
        if (tok.t === 'op' && tok.v === '(') {
            pos++;
            const v = expr();
            expectOp(')');
            return v;
        }
        if (tok.t === 'id') {
            pos++;
            if (isOp('(')) {
                pos++;
                // Own properties only: "constructor", "toString" etc. are not functions here
                const fn = Object.prototype.hasOwnProperty.call(env.functions, tok.v) ? env.functions[tok.v] : undefined;
                if (typeof fn !== 'function') throw new FormulaError(`Unknown function "${tok.v}"`);
                const args: Value[] = [];
                if (!isOp(')')) {
                    args.push(expr());
                    while (isOp(',')) { pos++; args.push(expr()); }
                }
                expectOp(')');
                return fn(...args);
            }
            const v = env.variable(tok.v);
            if (v === undefined) throw new FormulaError(`Unknown name "${tok.v}"`);
            return v;
        }
        throw new FormulaError(`Unexpected "${(tok as { v: string }).v}"`);
    };

    const result = expr();
    if (pos < tokens.length) throw new FormulaError(`Unexpected "${(tokens[pos] as { v: string | number }).v}"`);
    const value = num(result);
    if (!isFinite(value)) throw new FormulaError('The result is not a number');
    return value;
}

export const BASE_FUNCTIONS: FormulaEnv['functions'] = {
    sum: (...a) => a.reduce<number>((s, v) => s + (typeof v === 'number' ? v : 0), 0),
    min: (...a) => Math.min(...a.map(Number)),
    max: (...a) => Math.max(...a.map(Number)),
    abs: (a) => Math.abs(Number(a)),
    round: (a, d = 0) => { const f = 10 ** Number(d); return Math.round(Number(a) * f) / f; },
};
