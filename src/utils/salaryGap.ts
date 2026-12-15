/** Tenure-gap handling for the Salary Module (`salary_gap` from `salary_payment_data`). */

export interface SalaryGapRange {
    from: string;
    to: string;
    days: number;
}

export interface SalaryPayableRange extends SalaryGapRange {
    basic_salary: number;
}

export interface SalaryGap {
    has_gap: true;
    gap_days: number;
    gap_ranges: SalaryGapRange[];
    total_days_in_month: number;
    payable_days: number;
    payable_ranges: SalaryPayableRange[];
    /** Already prorated for payable_days — never prorate it again. */
    prorated_basic_salary: number;
}

const DAY = 86400000;
const toUtc = (iso: string) => Date.parse(`${iso.slice(0, 10)}T00:00:00Z`);

/** `2026-11` — the format salary_payment_data expects for `yyyy_month`. `month` is 0-based. */
export const toYyyyMm = (year: number, month: number) => `${year}-${String(month + 1).padStart(2, "0")}`;

/** True when the tenure rows leave at least one uncovered day, between two tenures, inside the given month. */
export function hasTenureGapIn(tenures: { start: string; end: string }[], year: number, month: number): boolean {
    const monthStart = Date.UTC(year, month, 1);
    const monthEnd = Date.UTC(year, month + 1, 0);
    const rows = tenures
        .filter((t) => t.start && !isNaN(toUtc(t.start)))
        .map((t) => ({ start: toUtc(t.start), end: t.end ? toUtc(t.end) : Infinity }))
        .sort((a, b) => a.start - b.start);
    let coveredTo = rows[0]?.end ?? Infinity;
    for (let i = 1; i < rows.length; i++) {
        const gapFrom = coveredTo + DAY;
        const gapTo = rows[i].start - DAY;
        if (gapFrom <= gapTo && gapFrom <= monthEnd && gapTo >= monthStart) return true;
        coveredTo = Math.max(coveredTo, rows[i].end);
    }
    return false;
}

function clip<T extends SalaryGapRange>(ranges: T[], cap: string): T[] {
    return ranges
        .filter((r) => r.from <= cap)
        .map((r) => (r.to <= cap ? r : { ...r, to: cap, days: Math.round((toUtc(cap) - toUtc(r.from)) / DAY) + 1 }));
}

/**
 * Applies a resignation's last working date to the gap. Returns the backend figures untouched
 * unless the cap actually cuts into a payable range; only then are days and basic re-derived
 * from the (shortened) ranges.
 */
export function capSalaryGap(gap: SalaryGap, lastWorkingDate?: string): SalaryGap {
    const cap = lastWorkingDate?.slice(0, 10);
    if (!cap || !gap.payable_ranges.some((r) => r.to > cap)) return gap;
    const payable = clip(gap.payable_ranges, cap);
    const gaps = clip(gap.gap_ranges, cap);
    return {
        ...gap,
        payable_ranges: payable,
        gap_ranges: gaps,
        gap_days: gaps.reduce((s, r) => s + r.days, 0),
        payable_days: payable.reduce((s, r) => s + r.days, 0),
        prorated_basic_salary: Math.round(
            payable.reduce((s, r) => s + r.basic_salary * r.days, 0) / gap.total_days_in_month,
        ),
    };
}
