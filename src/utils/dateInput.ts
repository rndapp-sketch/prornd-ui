import { create } from "zustand";

/**
 * Strict date handling for typed dates.
 *
 * Dates are shown and typed as DD/MM/YYYY and sent to the API only as ISO YYYY-MM-DD, built from the
 * parsed numbers. Nothing here uses `new Date(string)`, which guesses: "17/10/216" must never turn
 * into a real date (it ended up stored as 0216-10-17).
 */

export interface YearRange {
  min: number;
  max: number;
}

/** Any date in the app: the payload must never carry a year below 1900. */
export const DEFAULT_YEAR_RANGE: YearRange = { min: 1900, max: 2100 };

/** Employment dates on the Project Staff forms. */
export const PROJECT_STAFF_YEAR_RANGE: YearRange = { min: 2000, max: 2100 };

const PROJECT_STAFF_DATE_FIELDS = new Set([
  "ex_final_new_joining_date",
  "ex_final_new_completion_date",
  "ps_joining_date",
  "ps_term_completion_date",
  "pstd_joining_date",
  "pstd_term_completion_date",
  "pstd_tentative_joining_date",
]);

/** Year range for a Frappe date field. Date of birth and others keep the wide default. */
export const yearRangeForField = (fieldname?: string): YearRange =>
  fieldname && PROJECT_STAFF_DATE_FIELDS.has(fieldname) ? PROJECT_STAFF_YEAR_RANGE : DEFAULT_YEAR_RANGE;

export const SHORT_YEAR_MESSAGE = "Enter the year as 4 digits, e.g. 17/10/2026";
const FORMAT_MESSAGE = "Enter the date as DD/MM/YYYY";
const NOT_A_DATE_MESSAGE = "That date does not exist";
const rangeMessage = (r: YearRange) => `Year must be between ${r.min} and ${r.max}`;

const pad = (n: number) => String(n).padStart(2, "0");

/** Calendar check. Callers range-check the year first (Date.UTC maps years 0-99 to the 1900s). */
const isRealDate = (y: number, m: number, d: number): boolean => {
  if (m < 1 || m > 12 || d < 1) return false;
  return d <= new Date(Date.UTC(y, m, 0)).getUTCDate();
};

export type DateParse =
  | { kind: "empty" }
  | { kind: "ok"; iso: string }
  /** `partial` errors are normal while typing (e.g. a year with 1-2 digits): show them on blur, not per keystroke. */
  | { kind: "error"; message: string; partial: boolean };

/** Parses typed DD/MM/YYYY (or DD-MM-YYYY) strictly. A year must be exactly 4 digits and inside `range`. */
export function parseDmyStrict(text: string, range: YearRange = DEFAULT_YEAR_RANGE): DateParse {
  const t = text.trim();
  if (t === "") return { kind: "empty" };

  const parts = t.split(/[/-]/);
  if (parts.length > 3 || parts.some((p) => !/^\d*$/.test(p))) {
    return { kind: "error", message: FORMAT_MESSAGE, partial: false };
  }
  const [dd = "", mm = "", yyyy = ""] = parts;

  if (parts.length < 3 || dd.length !== 2 || mm.length !== 2 || yyyy.length === 0) {
    return { kind: "error", message: FORMAT_MESSAGE, partial: true };
  }
  if (yyyy.length !== 4) {
    // 3 digits can never become valid by typing more than one char, so flag it straight away; 1-2 digits are mid-typing
    return { kind: "error", message: SHORT_YEAR_MESSAGE, partial: yyyy.length < 3 };
  }

  const [d, m, y] = [Number(dd), Number(mm), Number(yyyy)];
  if (y < range.min || y > range.max) return { kind: "error", message: rangeMessage(range), partial: false };
  if (!isRealDate(y, m, d)) return { kind: "error", message: NOT_A_DATE_MESSAGE, partial: false };
  return { kind: "ok", iso: `${yyyy}-${pad(m)}-${pad(d)}` };
}

/** Error text for an ISO date, or null when it is a real date inside `range`. */
export function validateIsoDate(iso: string, range: YearRange = DEFAULT_YEAR_RANGE): string | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso);
  if (!m) return FORMAT_MESSAGE;
  const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
  if (y < range.min || y > range.max) return rangeMessage(range);
  if (!isRealDate(y, mo, d)) return NOT_A_DATE_MESSAGE;
  return null;
}

/**
 * Last line of defence before a request: lists every ISO-looking date in a payload whose year is
 * outside 1900-2100, wherever it is nested. Returns e.g. ["ex_doj: 0216-10-17"].
 */
export function findInvalidIsoDates(payload: unknown, path = ""): string[] {
  if (typeof payload === "string") {
    const m = /^(\d{4})-\d{2}-\d{2}(?:[ T].*)?$/.exec(payload);
    if (m && (Number(m[1]) < DEFAULT_YEAR_RANGE.min || Number(m[1]) > DEFAULT_YEAR_RANGE.max)) {
      return [`${path || "date"}: ${payload.slice(0, 10)}`];
    }
    return [];
  }
  if (Array.isArray(payload)) return payload.flatMap((v, i) => findInvalidIsoDates(v, `${path}[${i}]`));
  if (payload && typeof payload === "object") {
    return Object.entries(payload as Record<string, unknown>).flatMap(([k, v]) =>
      findInvalidIsoDates(v, path ? `${path}.${k}` : k),
    );
  }
  return [];
}

// ── Which date inputs on screen currently hold something invalid ─────────────────────────────
// Each <DateInputDMY> reports here, so a form can refuse to save without being wired to every field.

interface DateInputErrorsState {
  errors: Record<string, string>;
  setError: (id: string, message: string) => void;
  clearError: (id: string) => void;
}

export const useDateInputErrors = create<DateInputErrorsState>((set) => ({
  errors: {},
  setError: (id, message) =>
    set((s) => (s.errors[id] === message ? s : { errors: { ...s.errors, [id]: message } })),
  clearError: (id) =>
    set((s) => {
      if (!(id in s.errors)) return s;
      const rest = { ...s.errors };
      delete rest[id];
      return { errors: rest };
    }),
}));

/** First error message of any date input currently showing something invalid, or null. */
export const firstDateInputError = (): string | null =>
  Object.values(useDateInputErrors.getState().errors)[0] ?? null;

/**
 * Use at the top of a save/submit handler: returns a message to show if the form must not be sent
 * (an invalid typed date, or a year outside 1900-2100 anywhere in the payload), otherwise null.
 */
export function dateBlockingMessage(payload?: unknown): string | null {
  const typed = firstDateInputError();
  if (typed) return `Fix the date before saving: ${typed}`;
  if (payload !== undefined) {
    const bad = findInvalidIsoDates(payload);
    if (bad.length) return `A date has an invalid year (${bad[0]}). Correct it before saving.`;
  }
  return null;
}
