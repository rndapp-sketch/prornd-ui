import { useEffect, useId, useMemo, useRef, useState } from "react";
import { cn } from "@/lib/utils";
import { DEFAULT_YEAR_RANGE, parseDmyStrict, useDateInputErrors } from "@/utils/dateInput";

/** "YYYY-MM-DD" -> "DD/MM/YYYY" ('' if not an ISO-looking date). */
const isoToDmy = (iso?: string | null): string => {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(iso ?? ""));
  return m ? `${m[3]}/${m[2]}/${m[1]}` : "";
};

interface DateInputDMYProps {
  /** ISO date, YYYY-MM-DD (what Frappe stores). */
  value?: string | null;
  /** Called with an ISO date, or '' when cleared or while the typed text is not a valid date. */
  onChange: (iso: string) => void;
  className?: string;
  disabled?: boolean;
  required?: boolean;
  id?: string;
  name?: string;
  /** Accepted year range (default 1900-2100). The year must always be exactly 4 digits. */
  minYear?: number;
  maxYear?: number;
}

/**
 * Date field that always displays dd/mm/yyyy regardless of browser/OS locale
 * (a native <input type="date"> follows the OS locale and can't be overridden).
 * Type the date, or use the calendar button.
 *
 * Input is parsed strictly (see utils/dateInput): a year that is not 4 digits, a year outside the
 * range, or a date that does not exist shows an inline error, the stored value is cleared so the old
 * or half-typed date can't be submitted, and the field reports itself invalid so forms can block saving.
 */
export function DateInputDMY({
  value,
  onChange,
  className,
  disabled,
  required,
  id,
  name,
  minYear = DEFAULT_YEAR_RANGE.min,
  maxYear = DEFAULT_YEAR_RANGE.max,
}: DateInputDMYProps) {
  const [text, setText] = useState(isoToDmy(value));
  const [touched, setTouched] = useState(false);
  const pickerRef = useRef<HTMLInputElement>(null);
  const autoId = useId();
  const fieldId = id ?? autoId;

  const parsed = useMemo(() => parseDmyStrict(text, { min: minYear, max: maxYear }), [text, minYear, maxYear]);
  const error = parsed.kind === "error" ? parsed : null;
  // A partial entry ("17/10/2") is normal while typing: only flag it once the user leaves the field.
  const showError = !!error && (touched || !error.partial);

  const setFieldError = useDateInputErrors((s) => s.setError);
  const clearFieldError = useDateInputErrors((s) => s.clearError);
  const errorMessage = error?.message;
  useEffect(() => {
    if (errorMessage && !disabled) setFieldError(fieldId, errorMessage);
    else clearFieldError(fieldId);
  }, [errorMessage, disabled, fieldId, setFieldError, clearFieldError]);
  useEffect(() => () => clearFieldError(fieldId), [fieldId, clearFieldError]);

  // Keep the text in sync when the value changes from outside (load, reset). Text that is
  // invalid while the value is empty is the user's own in-progress entry: leave it alone.
  useEffect(() => {
    const next = isoToDmy(value);
    setText((prev) => {
      const p = parseDmyStrict(prev, { min: 0, max: 9999 });
      if (p.kind === "ok") return p.iso === (value || "") ? prev : next;
      return !value || prev === next ? prev : next;
    });
  }, [value]);

  /** Takes the (already formatted) text, shows it, and passes only a valid ISO date up. */
  const commit = (out: string) => {
    setText(out);
    const p = parseDmyStrict(out, { min: minYear, max: maxYear });
    if (p.kind === "ok") onChange(p.iso);
    else if (value) onChange("");
  };

  const handleType = (raw: string) => {
    const digits = raw.replace(/\D/g, "").slice(0, 8);
    let out = digits;
    if (digits.length > 4) out = `${digits.slice(0, 2)}/${digits.slice(2, 4)}/${digits.slice(4)}`;
    else if (digits.length > 2) out = `${digits.slice(0, 2)}/${digits.slice(2)}`;
    commit(out);
  };

  return (
    <div>
      <div className="relative">
        <input
          id={fieldId}
          name={name}
          type="text"
          inputMode="numeric"
          placeholder="dd/mm/yyyy"
          maxLength={10}
          autoComplete="off"
          aria-invalid={showError || undefined}
          aria-describedby={showError ? `${fieldId}-error` : undefined}
          className={cn(className, "pr-10", showError && "!border-red-500 focus:!ring-red-500/20")}
          value={text}
          disabled={disabled}
          required={required}
          onChange={(e) => handleType(e.target.value)}
          onBlur={() => {
            setTouched(true);
            // Tidy a valid entry; an invalid one stays on screen with its error.
            if (parsed.kind === "ok") setText(isoToDmy(parsed.iso));
          }}
        />
        <button
          type="button"
          tabIndex={-1}
          disabled={disabled}
          aria-label="Open calendar"
          className="absolute right-2 top-1/2 -translate-y-1/2 text-zinc-400 hover:text-zinc-600 disabled:opacity-40"
          onClick={() => pickerRef.current?.showPicker?.()}
        >
          <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M8 7V3m8 4V3M5 11h14M5 5h14a1 1 0 011 1v13a1 1 0 01-1 1H5a1 1 0 01-1-1V6a1 1 0 011-1z" />
          </svg>
        </button>
        <input
          ref={pickerRef}
          type="date"
          tabIndex={-1}
          aria-hidden="true"
          className="absolute right-2 bottom-0 h-0 w-0 opacity-0 pointer-events-none"
          value={/^\d{4}-\d{2}-\d{2}$/.test(value || "") ? (value as string) : ""}
          // Same strict path as typing, so the picker can't hand over a year outside the range either
          onChange={(e) => {
            setTouched(true);
            commit(isoToDmy(e.target.value));
          }}
        />
      </div>
      {showError && (
        <p id={`${fieldId}-error`} role="alert" className="mt-1 text-[11px] font-medium text-red-600 dark:text-red-400">
          {error?.message}
        </p>
      )}
    </div>
  );
}
