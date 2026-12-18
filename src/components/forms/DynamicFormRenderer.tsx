import React, { memo, useCallback } from "react";
import { useFrappeAuth } from "frappe-react-sdk";
import { cn } from "@/lib/utils";
import {
  isFieldVisible,
  isFieldMandatory,
  isFieldReadOnly as checkFieldReadOnly,
  evaluateExpression,
} from "@/utils/evalExpression";
import { DateInputDMY } from "@/components/ui/date-input-dmy";
import { yearRangeForField } from "@/utils/dateInput";
import { ChildTableComponent, type ChildField } from "./ChildTableComponent";
import { Info } from "lucide-react";
import { DepartmentName } from "@/components/DepartmentName";
import { BudgetHeadName } from "@/components/BudgetHeadName";
import { AutocompleteEmail } from "@/components/AutocompleteEmail";
import { getFileUrl } from "@/utils/fileUtils";
import { CountrySelect } from "@/components/CountrySelect";
import { getFieldMaxLength, getWarnableMaxLength, INT_MAX_LENGTH, CURRENCY_MAX_LENGTH, PERCENT_MAX_LENGTH } from "@/utils/fieldLimits";
import { CharLimitAlert } from "@/components/CharLimitAlert";
import {
  budgetHeadFieldnamesOf,
  overheadHeadUpdates,
} from '@/hooks/useIsOverheadProject';

// --- TYPE DEFINITIONS ---
export interface FormField {
  fieldname: string;
  label: string | null;
  fieldtype: string;
  mandatory?: boolean | number;
  read_only?: boolean | number;
  hidden?: boolean | number;
  /** Show `label` exactly as the DocType defines it (no title-casing or renamed overrides). */
  rawLabel?: boolean;
  options?: string | null;
  description?: string | null;
  default?: any;
  depends_on?: string;
  mandatory_depends_on?: string;
  read_only_depends_on?: string;
  child_fields?: ChildField[];
}

export interface LinkOption {
  value: string;
  label: string;
}

export interface FormSection {
  title: string;
  description?: string | null;
  fields: FormField[];
  collapsed?: boolean;
  depends_on?: string;
  hidden?: boolean | number | string;
}

export interface FieldMessage {
  type: "error" | "success" | "warning" | "info" | "loading";
  message: string;
}

export interface DynamicFormRendererProps {
  fields: FormField[];
  formData: Record<string, any>;
  linkOptions: Record<string, LinkOption[]>;
  onChange: (fieldname: string, value: any) => void;
  onFileChange: (fieldname: string, file: File | null) => void;
  onTableRowChange: (
    tableName: string,
    rowIndex: number,
    fieldname: string,
    value: any,
  ) => void;
  onTableFileChange: (
    tableName: string,
    rowIndex: number,
    fieldname: string,
    file: File | null,
  ) => void;
  onAddTableRow: (tableName: string, newRow: Record<string, any>) => void;
  onDeleteTableRow: (tableName: string, rowIndex: number) => void;
  onFieldChangeWithSideEffects?: (fieldname: string, value: any) => void;
  onTableLinkChange?: (tableName: string, rowIndex: number, fieldname: string, value: string) => void;
  readOnly?: boolean;
  /** Fieldnames that should render as searchable autocomplete instead of a plain select dropdown */
  autocompleteFields?: string[];
  /** Per-field async search functions — when provided for a field, enables real-time backend search */
  asyncSearchFields?: Record<string, (query: string) => Promise<LinkOption[]>>;
  /** Per-field async search functions for child table columns — keyed by fieldname */
  asyncSearchFnsForTables?: Record<string, (query: string) => Promise<LinkOption[]>>;
  /** Field-level validation messages to display below specific fields */
  fieldMessages?: Record<string, FieldMessage>;
  /** Hide section-break headers when this renderer is embedded inside an already titled card */
  hideSectionHeaders?: boolean;
  /** Section titles (case-insensitive) to visually emphasise, mapped to the badge text shown beside the title */
  highlightSections?: Record<string, string>;
  /** Hide child table field labels when the surrounding card already provides the title */
  hideTableLabels?: boolean;
  /**
   * The application is being raised against an overhead fund (PDF / DPF / IDF / SWF / STWF).
   *
   * Such a fund is a single pool with no head dimension — every spend books to "Overhead".
   * So every Budget Head selector on the form is set to Overhead and locked, instead of
   * offering heads the fund does not have. The field is found by its *metadata*
   * (`fieldtype: "Link"`, `options: "Budget Head"`), not by name, because the fieldname
   * differs per doctype — `account_head` on Reimbursement, Travel and Direct Purchase,
   * `icss_account_head` on Indent Cum Sanction Sheet, `budget_head` on Miscellaneous Commit.
   *
   * Has no effect unless true, so ordinary projects are untouched.
   */
  overheadFund?: boolean;
}

// --- STYLES ---
const inputClasses =
  "flex h-10 w-full rounded-[0.4375rem] border-[1.5px] border-[#E4E4E7] dark:border-[#3F3F46] bg-white dark:bg-[#27272A] px-3 py-2 text-[13px] font-semibold text-[#27272A] dark:text-[#F4F4F5] ring-offset-white dark:ring-offset-zinc-950 file:border-0 file:bg-transparent file:text-xs file:font-semibold placeholder:text-[#A1A1AA] dark:placeholder:text-[#71717A] focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-[#4A6CF7]/12 focus-visible:border-[#4A6CF7] disabled:cursor-not-allowed disabled:opacity-100 disabled:bg-[#FAFAF9] dark:disabled:bg-[#27272A]/50 disabled:text-[#27272A] dark:disabled:text-[#F4F4F5] transition-colors duration-150";

const FIELD_LABEL_OVERRIDES: Record<string, string> = {
  app_id: "Application ID",
  p11_no: "P-11 Number",
  project_no: "Project Number",
  ss_file_number: "File Number",
  ss_applicant_name: "Applicant Name",
  ss_year_period_of_sanction: "Year / Period Of Sanction",
  ss_department_for_purchase: "Department For Purchase",
  ss_account_head: "Account Head",
  ss_funding_agency: "Funding Agency",
  ss_funds_allocated: "Funds Allocated",
  ss_balance_available: "Balance Available",
  ss_actual_expenditure: "Actual Expenditure",
  ss_name_of_firms: "Name Of Firms",
  ss_pack_forward: "Packing And Forwarding",
  ss_freight: "Freight",
  ss_other_charges: "Other Charges",
  ss_warranty: "Warranty",
  ss_delivery: "Delivery",
  ss_payment: "Payment",
  file_path: "File Path",
  check_the_below_declaration: "Declaration",
  the_purchase_committe_recommends_purchase_of_the_items_from_ms:
    "Purchase Committee Recommendation",
  quotation_recieved_for_purchase_of_the_items_from_ms:
    "Quotation Received From",
  packing_and_forwarding: "Packing And Forwarding",
};

// The P-11 names this field differently from Direct Purchase, so match by meaning, not exact key
const isPurchaseCommitteeRecommendation = (field: Pick<FormField, "fieldname" | "label">) =>
  /committ?ee?_?\s?recommend/i.test(`${field.fieldname} ${field.label ?? ""}`);

const formatFieldLabel = (field: Pick<FormField, "fieldname" | "label" | "rawLabel">) => {
  if (field.rawLabel && field.label) return field.label;
  if (isPurchaseCommitteeRecommendation(field)) return "Purchase Committee Recommendation";
  const raw = FIELD_LABEL_OVERRIDES[field.fieldname] || field.label || field.fieldname;
  if (FIELD_LABEL_OVERRIDES[field.fieldname]) return raw;

  return raw
    .replace(/^ss_/i, "")
    .replace(/^p11_/i, "P-11 ")
    .replace(/_/g, " ")
    .replace(/\b\w/g, (letter) => letter.toUpperCase());
};

const FieldLabel = ({
  field,
  isMandatory,
}: {
  field: Pick<FormField, "fieldname" | "label" | "rawLabel">;
  isMandatory?: boolean;
}) => (
  <label
    htmlFor={field.fieldname}
    className="inline-flex w-fit max-w-full items-start rounded-md bg-white px-2 py-1 text-[10px] font-extrabold uppercase tracking-wider text-[#2563EB] ring-1 ring-[#E4E4E7] dark:bg-[#27272A] dark:text-blue-300 dark:ring-[#3F3F46]"
  >
    <span className="whitespace-normal break-words leading-snug">{formatFieldLabel(field)}</span>
    {isMandatory && (
      <span className="ml-1 font-bold normal-case text-red-500">*</span>
    )}
  </label>
);

const FULL_WIDTH_FIELDNAMES = new Set([
  "travel_declaration_text",
  "travel_declaration_accepted",
  "certify_authorized_firm",
  "certify_current_prices",
  "certify_delivery_time",
]);

const shouldRenderFullWidth = (field: FormField) =>
  FULL_WIDTH_FIELDNAMES.has(field.fieldname) ||
  (field.fieldtype === "HTML" &&
    /declaration/i.test(`${field.fieldname} ${field.label || ""}`));

// --- MEMOIZED FORM FIELD COMPONENT ---
const MemoizedFormField = memo(
  ({
    field,
    value,
    formData,
    options,
    isMandatory,
    isReadOnly,
    onChange,
    onFileChange,
    onFieldChangeWithSideEffects,
    isAutocomplete,
    asyncSearchFn,
  }: {
    field: FormField;
    value: any;
    formData?: Record<string, any>;
    options?: LinkOption[];
    isMandatory: boolean;
    isReadOnly: boolean;
    onChange: (fieldname: string, value: any) => void;
    onFileChange: (fieldname: string, file: File | null) => void;
    onFieldChangeWithSideEffects?: (fieldname: string, value: any) => void;
    isAutocomplete?: boolean;
    asyncSearchFn?: (query: string) => Promise<LinkOption[]>;
  }) => {
    if (
      !field.label &&
      field.fieldtype !== "HTML" &&
      field.fieldtype !== "Section Break"
    )
      return null;

    const handleChange = (fieldname: string, val: any) => {
      if (onFieldChangeWithSideEffects) {
        onFieldChangeWithSideEffects(fieldname, val);
      } else {
        onChange(fieldname, val);
      }
    };

    const displayLabel = formatFieldLabel(field);

    const commonProps = {
      id: field.fieldname,
      name: field.fieldname,
      className: inputClasses,
      readOnly: isReadOnly,
      required: isMandatory,
      disabled: isReadOnly,
      // Enforces the underlying Frappe column's character limit on manual
      // (non-prefilled) typing only — read-only fields render as plain text
      // elsewhere and never reach this input.
      maxLength: getFieldMaxLength(field.fieldtype),
      // Use ?? so numeric 0 is preserved (0 || "" would wrongly render as empty)
      value: value ?? "",
      onChange: (
        e: React.ChangeEvent<
          HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement
        >,
      ) => handleChange(field.fieldname, e.target.value),
    };

    const renderInput = () => {
      switch (field.fieldtype) {
        case "Link":
          // If the field is read-only, render it as plain text finding the label from options
          if (isReadOnly) {
            const resolvedLabel = options?.find((opt) => opt.value === value)?.label;
            const hasResolvedLabel = !!resolvedLabel && resolvedLabel !== value;
            return (
              <div className="flex min-h-10 w-full rounded-md border border-[#E4E4E7] dark:border-[#3F3F46] bg-[#FAFAF9] dark:bg-[#27272A]/60 px-3 py-2 text-[13px] font-semibold text-[#27272A] dark:text-[#F4F4F5] whitespace-normal break-words leading-relaxed">
                {hasResolvedLabel ? (
                  resolvedLabel
                ) : (field.fieldname === "department" ||
                  field.fieldname === "department_for" ||
                  field.fieldname === "upfa_department" ||
                  field.fieldname === "ps_department" ||
                  field.fieldname === "implementation_department" ||
                  field.fieldname === "applicant_department" ||
                  field.fieldname === "reimbursement_for_department" ||
                  field.fieldname === "reimb_applying_for_department" ||
                  field.fieldname === "igf_department_centre_section") &&
                  value ? (
                  <DepartmentName name={value} />
                ) : (field.fieldname === "account_head" || field.fieldname === "igf_account_head") && value ? (
                  <BudgetHeadName id={value} />
                ) : (
                  resolvedLabel || value || "-"
                )}
              </div>
            );
          }

          // Render searchable autocomplete — async (real-time) or static
          if (asyncSearchFn || (isAutocomplete && options && options.length > 0)) {
            return (
              <div className="relative flex flex-col pt-1">
                <AutocompleteEmail
                  className={inputClasses}
                  value={value ?? ""}
                  onChange={(val) => handleChange(field.fieldname, val)}
                  options={options ?? []}
                  searchByLabel
                  showAllOnFocus
                  placeholder={`Search ${displayLabel}...`}
                  disabled={isReadOnly}
                  onAsyncSearch={asyncSearchFn}
                />
              </div>
            );
          }
          // specific check: if options exist, render select. Else render text input (fallback for large link fields like User)
          if (options && options.length > 0) {
            return (
              <div className="relative flex flex-col pt-1">
                <div className="relative">
                  <select
                    {...commonProps}
                    className={cn(
                      commonProps.className || "",
                      ((field.fieldname === "department" ||
                        field.fieldname === "department_for" ||
                        field.fieldname === "upfa_department" ||
                        field.fieldname === "ps_department" ||
                        field.fieldname === "implementation_department" ||
                        field.fieldname === "applicant_department" ||
                        field.fieldname === "reimbursement_for_department" ||
                        field.fieldname === "reimb_applying_for_department" ||
                        field.fieldname === "account_head") &&
                        value)
                        // Keep the native select's own text permanently transparent
                        // (not just on blur) — the overlay div below is the only
                        // thing that should ever be visible, otherwise the two
                        // labels render on top of each other once the select
                        // regains focus (e.g. right after picking a value).
                        ? "text-transparent disabled:text-transparent dark:disabled:text-transparent bg-transparent relative z-10"
                        : "",
                    )}
                  >
                    <option value="">Select...</option>
                    {options.map((opt) => (
                      <option key={opt.value} value={opt.value}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                  {(field.fieldname === "department" ||
                    field.fieldname === "department_for" ||
                    field.fieldname === "upfa_department" ||
                    field.fieldname === "ps_department" ||
                    field.fieldname === "implementation_department" ||
                    field.fieldname === "applicant_department" ||
                    field.fieldname === "reimbursement_for_department" ||
                    field.fieldname === "reimb_applying_for_department") &&
                    value && (
                      <div className="absolute left-3 top-1/2 -translate-y-1/2 flex items-center gap-1.5 text-sm text-zinc-900 dark:text-zinc-100 truncate max-w-[calc(100%-2.5rem)] pointer-events-none z-20">
                        <DepartmentName name={value} />
                      </div>
                    )}
                  {field.fieldname === "account_head" && value && (
                    <div className="absolute left-3 top-1/2 -translate-y-1/2 flex items-center gap-1.5 text-sm text-zinc-900 dark:text-zinc-100 truncate max-w-[calc(100%-2.5rem)] pointer-events-none z-20">
                      <BudgetHeadName id={value} />
                    </div>
                  )}
                </div>
              </div>
            );
          }
          // Fallback to text input for Link fields without loaded options (e.g., User, Project search)
          return (
            <div className="relative flex flex-col pt-1">
              <div className="relative">
                <input
                  type="text"
                  list={`list-${field.fieldname}`}
                  {...commonProps}
                  className={cn(
                    inputClasses,
                    ((field.fieldname === "department" ||
                      field.fieldname === "department_for" ||
                      field.fieldname === "upfa_department" ||
                      field.fieldname === "ps_department" ||
                      field.fieldname === "implementation_department" ||
                      field.fieldname === "applicant_department" ||
                      field.fieldname === "reimbursement_for_department" ||
                      field.fieldname === "reimb_applying_for_department" ||
                      field.fieldname === "account_head") &&
                      value)
                      // Keep text permanently transparent (not just on blur) so it
                      // never renders on top of the resolved-label overlay below.
                      ? "text-transparent placeholder:text-transparent disabled:text-transparent dark:disabled:text-transparent relative z-10"
                      : "",
                    "pr-10",
                  )}
                  placeholder={
                    field.fieldtype === "Link" ? `Enter ${displayLabel}...` : ""
                  }
                />

                {field.fieldname === "account_head" && value ? (
                  <div className="absolute left-3 top-1/2 -translate-y-1/2 flex items-center gap-1.5 text-sm text-zinc-900 dark:text-zinc-100 truncate max-w-[calc(100%-2.5rem)] pointer-events-none z-20">
                    <BudgetHeadName id={value} />
                  </div>
                ) : (field.fieldname === "department" ||
                  field.fieldname === "department_for" ||
                  field.fieldname === "upfa_department" ||
                  field.fieldname === "ps_department" ||
                  field.fieldname === "implementation_department" ||
                  field.fieldname === "applicant_department" ||
                  field.fieldname === "reimbursement_for_department" ||
                  field.fieldname === "reimb_applying_for_department") &&
                  value ? (
                  <>
                    <div className="absolute left-3 top-1/2 -translate-y-1/2 flex items-center gap-1.5 text-sm text-zinc-900 dark:text-zinc-100 truncate max-w-[calc(100%-2.5rem)] pointer-events-none z-20">
                      <DepartmentName name={value} />
                    </div>
                    <div className="absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none text-zinc-400 z-20">
                      <svg
                        className="w-4 h-4"
                        fill="none"
                        stroke="currentColor"
                        viewBox="0 0 24 24"
                      >
                        <path
                          strokeLinecap="round"
                          strokeLinejoin="round"
                          strokeWidth={2}
                          d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z"
                        />
                      </svg>
                    </div>
                  </>
                ) : (
                  /* Optional: Add a subtle icon to indicate it's a link field */
                  <div className="absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none text-zinc-400 z-20">
                    <svg
                      className="w-4 h-4"
                      fill="none"
                      stroke="currentColor"
                      viewBox="0 0 24 24"
                    >
                      <path
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        strokeWidth={2}
                        d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z"
                      />
                    </svg>
                  </div>
                )}
              </div>
            </div>
          );

        case "Select":
          const selectOpts = field.options?.split("\n").filter(Boolean) || [];
          return (
            <select {...commonProps}>
              <option value="">Select...</option>
              {selectOpts.map((opt) => (
                <option key={opt} value={opt}>
                  {opt}
                </option>
              ))}
            </select>
          );

        case "Date":
          return (
            <DateInputDMY
              id={field.fieldname}
              name={field.fieldname}
              className={inputClasses}
              disabled={isReadOnly}
              required={isMandatory}
              value={value ?? ""}
              minYear={yearRangeForField(field.fieldname).min}
              maxYear={yearRangeForField(field.fieldname).max}
              onChange={(iso) => handleChange(field.fieldname, iso)}
            />
          );

        case "Datetime":
          return <input type="datetime-local" {...commonProps} />;

        case "Time":
          return <input type="time" {...commonProps} />;

        case "Int":
          return (
            <input
              type="text"
              inputMode="numeric"
              title="Enter a positive whole number"
              {...commonProps}
              maxLength={INT_MAX_LENGTH}
              value={String(value ?? "")}
              onChange={(e) => {
                const val = e.target.value;
                if (val === "" || /^\d*$/.test(val)) {
                  handleChange(field.fieldname, val);
                }
              }}
              onBlur={(e) => {
                const val = e.target.value;
                if (val !== "") handleChange(field.fieldname, parseInt(val, 10) || 0);
              }}
            />
          );

        case "Float":
          return (
            <input
              type="text"
              inputMode="decimal"
              title="Enter a positive number"
              {...commonProps}
              value={String(value ?? "")}
              onChange={(e) => {
                const val = e.target.value;
                if (val === "" || /^\d*\.?\d*$/.test(val)) {
                  handleChange(field.fieldname, val);
                }
              }}
              onBlur={(e) => {
                const val = e.target.value;
                if (val !== "") handleChange(field.fieldname, parseFloat(val) || 0);
              }}
            />
          );

        case "Currency":
          return (
            <input
              type="text"
              inputMode="decimal"
              title="Enter a positive amount in ₹"
              {...commonProps}
              maxLength={CURRENCY_MAX_LENGTH}
              value={String(value ?? "")}
              onChange={(e) => {
                const val = e.target.value;
                if (val === "" || /^\d*\.?\d{0,2}$/.test(val)) {
                  handleChange(field.fieldname, val);
                }
              }}
              onBlur={(e) => {
                const val = e.target.value;
                if (val !== "") {
                  const numVal = parseFloat(val);
                  handleChange(field.fieldname, isNaN(numVal) ? 0 : Math.round(numVal * 100) / 100);
                }
              }}
            />
          );

        case "Percent":
          return (
            <div className="relative">
              <input
                type="text"
                inputMode="decimal"
                title="Enter a percentage between 0 and 100"
                {...commonProps}
                maxLength={PERCENT_MAX_LENGTH}
                className={cn(commonProps.className, "pr-7")}
                value={String(value ?? "")}
                onChange={(e) => {
                  const val = e.target.value;
                  if (
                    val === "" ||
                    (/^\d{0,3}(\.\d{0,2})?$/.test(val) &&
                      (val === "" || parseFloat(val) <= 100))
                  ) {
                    handleChange(field.fieldname, val);
                  }
                }}
                onBlur={(e) => {
                  const val = e.target.value;
                  if (val !== "") {
                    const numVal = parseFloat(val);
                    handleChange(
                      field.fieldname,
                      isNaN(numVal) ? 0 : Math.min(100, Math.round(numVal * 100) / 100),
                    );
                  }
                }}
              />
              <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-[13px] font-semibold text-zinc-400 dark:text-zinc-500">
                %
              </span>
            </div>
          );

        case "Check":
          // robust check for "1", 1, true, vs "0", 0, false, null
          const isChecked = value === 1 || value === "1" || value === true;
          return (
            <label
              className={cn(
                "flex items-center gap-3 px-3 py-2.5 rounded-md border cursor-pointer transition-colors duration-150",
                isChecked
                  ? "bg-[#4A6CF7]/5 border-[#4A6CF7]/40 dark:bg-[#4A6CF7]/10 dark:border-[#4A6CF7]/40"
                  : "bg-white border-[#E5E7EB] dark:bg-zinc-900 dark:border-[#374151] hover:border-[#4A6CF7]/30 dark:hover:border-[#4A6CF7]/30",
                isReadOnly && "cursor-not-allowed opacity-60",
              )}
            >
              <div className="relative flex items-center shrink-0">
                <input
                  type="checkbox"
                  className="sr-only peer"
                  checked={isChecked}
                  onChange={(e) =>
                    handleChange(field.fieldname, e.target.checked ? 1 : 0)
                  }
                  disabled={isReadOnly}
                />
                <div className={cn(
                  "w-4 h-4 rounded-[3px] border-2 flex items-center justify-center transition-all duration-150",
                  isChecked
                    ? "bg-[#4A6CF7] border-[#4A6CF7]"
                    : "border-zinc-300 dark:border-zinc-600 bg-white dark:bg-zinc-900",
                )}>
                  {isChecked && (
                    <svg className="w-2.5 h-2.5 text-white" viewBox="0 0 10 10" fill="none">
                      <path d="M1.5 5L4 7.5L8.5 2.5" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
                    </svg>
                  )}
                </div>
              </div>
              <span className="text-[13px] font-medium text-zinc-700 dark:text-zinc-300 select-none">
                {displayLabel}
              </span>
            </label>
          );

        case "Small Text":
        case "Text":
          return (
            <textarea
              {...commonProps}
              rows={4}
              className={cn(inputClasses, "h-auto py-3")}
            />
          );

        case "Text Editor":
          return (
            <textarea
              {...commonProps}
              rows={6}
              className={cn(inputClasses, "h-auto py-3")}
            />
          );

        case "Attach":
        case "Attach Image":
          // If there's an existing file URL, show it as a link
          if (value && typeof value === "string") {
            const fileName = value.split("/").pop() || "File";
            return (
              <div className="flex items-center gap-3">
                <a
                  href={getFileUrl(value)}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="file-link inline-flex items-center gap-2 px-3 py-2 border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 hover:bg-zinc-50 dark:hover:bg-zinc-800 text-zinc-600 dark:text-zinc-300 rounded-md text-[12px] font-semibold uppercase tracking-wide transition-colors h-10"
                >
                  <svg
                    className="w-4 h-4"
                    fill="none"
                    stroke="currentColor"
                    viewBox="0 0 24 24"
                  >
                    <path
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      strokeWidth={2}
                      d="M12 10v6m0 0l-3-3m3 3l3-3m2 8H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z"
                    />
                  </svg>
                  {fileName}
                </a>
                {!isReadOnly && (
                  <input
                    type="file"
                    id={field.fieldname}
                    name={field.fieldname}
                    className={cn(
                      inputClasses,
                      "py-2 file:mr-4 file:py-2 file:px-4 file:rounded-full file:border-0 file:font-medium file:bg-zinc-100 dark:bg-zinc-800 file:text-zinc-600 dark:text-zinc-400 hover:file:bg-zinc-200 dark:bg-zinc-700 file:transition-colors",
                    )}
                    onChange={(e) =>
                      onFileChange(field.fieldname, e.target.files?.[0] || null)
                    }
                    accept={
                      field.fieldtype === "Attach Image" ? "image/*" : undefined
                    }
                  />
                )}
              </div>
            );
          }
          // No existing file, show file input (hidden in read-only mode)
          if (isReadOnly) {
            return (
              <div className="text-[12px] text-[#A1A1AA] dark:text-[#71717A] italic tracking-wide">
                No file uploaded
              </div>
            );
          }
          return (
            <input
              type="file"
              id={field.fieldname}
              name={field.fieldname}
              className={inputClasses}
              onChange={(e) =>
                onFileChange(field.fieldname, e.target.files?.[0] || null)
              }
              accept={
                field.fieldtype === "Attach Image" ? "image/*" : undefined
              }
            />
          );

        case "HTML":
          return (
            <div
              className="prose prose-sm max-w-none text-zinc-800 dark:text-zinc-200 p-4 bg-amber-50/60 dark:bg-amber-900/10 border border-amber-200/70 dark:border-amber-800/50 rounded-lg text-[13px] dark:prose-invert"
              dangerouslySetInnerHTML={{ __html: field.options || "" }}
            />
          );

        case "Read Only":
          const readOnlyResolvedLabel = options?.find(opt => opt.value === value)?.label;
          const readOnlyHasResolved = !!readOnlyResolvedLabel && readOnlyResolvedLabel !== value;
          return (
            <div className="flex min-h-10 w-full rounded-md border border-zinc-100 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-800/40 px-3 py-2 text-[13px] font-semibold text-[#27272A] dark:text-[#F4F4F5] whitespace-normal break-words leading-relaxed">
              {readOnlyHasResolved ? (
                readOnlyResolvedLabel
              ) : (field.fieldname === "department" ||
                field.fieldname === "department_for" ||
                field.fieldname === "upfa_department" ||
                field.fieldname === "ps_department" ||
                field.fieldname === "implementation_department" ||
                field.fieldname === "applicant_department" ||
                field.fieldname === "reimbursement_for_department" ||
                field.fieldname === "reimb_applying_for_department") &&
                value ? (
                <DepartmentName name={value} />
              ) : field.fieldname === "account_head" && value ? (
                <BudgetHeadName id={value} />
              ) : (
                readOnlyResolvedLabel || value || "-"
              )}
            </div>
          );

        // ... (previous cases)

        case "Radio":
          const radioOpts = field.options?.split("\n").filter(Boolean) || [];
          return (
            <div className="flex flex-col gap-2 mt-1">
              {radioOpts.map((opt) => {
                const isSelected = value === opt;
                return (
                  <label
                    key={opt}
                    className={cn(
                      "flex items-center gap-3 px-3 py-2.5 rounded-md border cursor-pointer transition-colors duration-150",
                      isSelected
                        ? "border-[#4A6CF7]/50 bg-[#4A6CF7]/5 dark:border-[#4A6CF7]/40 dark:bg-[#4A6CF7]/10"
                        : "border-[#E5E7EB] bg-white dark:border-[#374151] dark:bg-zinc-900 hover:border-[#4A6CF7]/30 dark:hover:border-[#4A6CF7]/30",
                      isReadOnly && "cursor-not-allowed opacity-60",
                    )}
                  >
                    <input
                      type="radio"
                      name={field.fieldname}
                      value={opt}
                      checked={isSelected}
                      onChange={(e) =>
                        handleChange(field.fieldname, e.target.value)
                      }
                      disabled={isReadOnly}
                      className="sr-only"
                    />
                    <div
                      className={cn(
                        "w-4 h-4 rounded-full border-2 flex items-center justify-center transition-all duration-150 shrink-0",
                        isSelected
                          ? "border-[#4A6CF7]"
                          : "border-zinc-300 dark:border-zinc-600",
                      )}
                    >
                      <div
                        className={cn(
                          "w-2 h-2 rounded-full transition-all duration-150",
                          isSelected
                            ? "bg-[#4A6CF7] scale-100"
                            : "bg-transparent scale-0",
                        )}
                      />
                    </div>
                    <span className="text-[13px] font-medium text-zinc-700 dark:text-zinc-300">
                      {opt}
                    </span>
                  </label>
                );
              })}
            </div>
          );

        case "Data":
        default:
          // Special handling for nationality field — render country dropdown
          if (field.fieldname === "nationality_u_r") {
            return (
              <CountrySelect
                value={value ?? ""}
                onChange={(val) => handleChange(field.fieldname, val)}
                disabled={isReadOnly}
              />
            );
          }

          // Department Data fields store the Frappe doc name (ID) — use DepartmentName to resolve in read-only mode
          if (
            isReadOnly &&
            value &&
            (field.fieldname === "department" ||
              field.fieldname === "department_for" ||
              field.fieldname === "upfa_department" ||
              field.fieldname === "ps_department" ||
              field.fieldname === "implementation_department" ||
              field.fieldname === "applicant_department" ||
              field.fieldname === "reimbursement_for_department" ||
              field.fieldname === "reimb_applying_for_department")
          ) {
            return (
              <div className="flex min-h-10 w-full rounded-md border border-[#E4E4E7] dark:border-[#3F3F46] bg-[#FAFAF9] dark:bg-[#27272A]/60 px-3 py-2 text-[13px] font-semibold text-[#27272A] dark:text-[#F4F4F5] whitespace-normal break-words leading-relaxed">
                <DepartmentName name={value} />
              </div>
            );
          }

          // "Account Head from Travel" (TA DA Settlement) is a plain Data field,
          // auto-fetched from the linked Travel doc's account_head, that stores
          // a Budget Head doc id/name — not something a user hand-types. Always
          // show the resolved budget_head label (both read-only and editable
          // views) instead of the raw id, same as the Link-typed account_head fields.
          if (value && field.fieldname === "ta_da_account_head") {
            return (
              <div className="flex min-h-10 w-full rounded-md border border-[#E4E4E7] dark:border-[#3F3F46] bg-[#FAFAF9] dark:bg-[#27272A]/60 px-3 py-2 text-[13px] font-semibold text-[#27272A] dark:text-[#F4F4F5] whitespace-normal break-words leading-relaxed">
                <BudgetHeadName id={value} />
              </div>
            );
          }

          // If linkOptions are available for this Data field (e.g. local_supplier),
          // render as a select dropdown so the user can choose from the list.
          if (options && options.length > 1) {
            if (isReadOnly) {
              const resolvedLabel = options.find((o) => o.value === value || o.label === value)?.label;
              return (
                <div className="flex min-h-10 w-full rounded-md border border-[#E4E4E7] dark:border-[#3F3F46] bg-[#FAFAF9] dark:bg-[#27272A]/60 px-3 py-2 text-[13px] font-semibold text-[#27272A] dark:text-[#F4F4F5] whitespace-normal break-words leading-relaxed">
                  {resolvedLabel || value || "-"}
                </div>
              );
            }
            // formData stores the human-readable name; find the matching option
            // by label so the <select> controlled value reflects the selection.
            const selectedId =
              options.find((o) => o.label === value || o.value === value)?.value ?? "";
            return (
              <div className="relative flex flex-col pt-1">
                <select
                  {...commonProps}
                  value={selectedId}
                  onChange={(e) => handleChange(field.fieldname, e.target.value)}
                >
                  <option value="">Select...</option>
                  {options.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label ?? opt.value}
                    </option>
                  ))}
                </select>
              </div>
            );
          }
          return (
            <div className="relative flex flex-col pt-1">
              <div className="relative">
                <input
                  type="text"
                  {...commonProps}
                  className={cn(
                    commonProps.className || "",
                    (field.fieldname === "department" ||
                      field.fieldname === "department_for" ||
                      field.fieldname === "upfa_department" ||
                      field.fieldname === "ps_department" ||
                      field.fieldname === "implementation_department" ||
                      field.fieldname === "applicant_department" ||
                      field.fieldname === "reimbursement_for_department" ||
                      field.fieldname === "reimb_applying_for_department") &&
                      value
                      ? "text-transparent focus:text-zinc-900 dark:focus:text-zinc-100 placeholder:text-transparent focus:placeholder:text-zinc-400 disabled:text-transparent dark:disabled:text-transparent relative z-10"
                      : "",
                  )}
                />
                {(field.fieldname === "department" ||
                  field.fieldname === "department_for" ||
                  field.fieldname === "upfa_department" ||
                  field.fieldname === "ps_department" ||
                  field.fieldname === "implementation_department" ||
                  field.fieldname === "applicant_department" ||
                  field.fieldname === "reimbursement_for_department" ||
                  field.fieldname === "reimb_applying_for_department") &&
                  value && (
                    <div className="absolute left-3 top-1/2 -translate-y-1/2 flex items-center gap-1.5 text-sm text-zinc-900 dark:text-zinc-100 truncate max-w-[calc(100%-2.5rem)] pointer-events-none z-20">
                      <DepartmentName name={value} />
                    </div>
                  )}
              </div>
            </div>
          );
      }
    };

    // Checkbox has its own label rendering but still needs description
    if (field.fieldtype === "Check") {
      return (
        <div className="min-w-0 space-y-2">
          {renderInput()}
          {field.description && (
            <p className="text-[11px] text-[#A1A1AA] dark:text-[#71717A] ml-7 leading-relaxed">
              {field.description}
            </p>
          )}
        </div>
      );
    }

    // HTML fields don't need a label
    if (field.fieldtype === "HTML") {
      return <div className="col-span-full">{renderInput()}</div>;
    }

    if (field.fieldname === "whatsapp_number_u_r") {
      const isSameAsMobile = formData?.same_as_mobile_number_u_r === 1 || formData?.same_as_mobile_number_u_r === true;
      return (
        <div className="min-w-0 space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <FieldLabel field={field} isMandatory={isMandatory} />
            {!isReadOnly && (
              <label className="inline-flex items-center gap-1.5 cursor-pointer select-none text-[11px] font-semibold text-[#4A6CF7] hover:text-[#2563EB] dark:text-[#60A5FA] bg-[#4A6CF7]/5 dark:bg-[#4A6CF7]/10 px-2 py-0.5 rounded border border-[#4A6CF7]/20">
                <input
                  type="checkbox"
                  checked={isSameAsMobile}
                  onChange={(e) => {
                    const checked = e.target.checked;
                    onChange("same_as_mobile_number_u_r", checked ? 1 : 0);
                    if (checked) {
                      onChange("whatsapp_number_u_r", formData?.mobile_number_u_r || "");
                    }
                  }}
                  className="h-3.5 w-3.5 rounded border-[#D4D4D8] text-[#4A6CF7] focus:ring-[#4A6CF7]"
                />
                <span>Same as Mobile Number</span>
              </label>
            )}
          </div>
          {renderInput()}
          {!isReadOnly && (
            <CharLimitAlert value={value} maxLength={getWarnableMaxLength(field.fieldtype)} />
          )}
          {field.description && (
            <p className="text-[11px] text-[#71717A] dark:text-[#A1A1AA] mt-1 leading-relaxed">
              {field.description}
            </p>
          )}
        </div>
      );
    }

    return (
      <div className="min-w-0 space-y-2">
        <FieldLabel field={field} isMandatory={isMandatory} />
        {renderInput()}
        {!isReadOnly && (
          <CharLimitAlert value={value} maxLength={getWarnableMaxLength(field.fieldtype)} />
        )}
        {field.description && (
          <p className="text-[11px] text-[#71717A] dark:text-[#A1A1AA] mt-1 leading-relaxed">
            {field.description}
          </p>
        )}
      </div>
    );
  },
);

MemoizedFormField.displayName = "MemoizedFormField";

// --- SECTION COMPONENT ---
const FormSection = ({
  title,
  description,
  highlight,
  children,
}: {
  title: string;
  description?: string | null;
  highlight?: string | null;
  children: React.ReactNode;
}) => (
  !title && !description ? (
    <>{children}</>
  ) : (
    <div
      className={cn(
        "form-section-card",
        highlight && "!border-2 !border-[#D97757] bg-orange-50/60 dark:bg-[#D97757]/10 shadow-lg ring-4 ring-[#D97757]/15",
      )}
    >
      <div className="form-section-header">
        <div className={cn("form-section-header-accent", description && "!h-auto self-stretch")} />
        <div className="flex min-w-0 flex-col gap-1">
          <div className="flex flex-wrap items-center gap-2">
            {title && (
              <h2 className={cn("form-section-title", highlight && "!text-[#D97757] !text-base font-extrabold uppercase tracking-wide")}>{title}</h2>
            )}
            {highlight && (
              <span className="px-2 py-0.5 rounded-full bg-[#D97757] text-white text-[10px] font-extrabold uppercase tracking-wider">
                {highlight}
              </span>
            )}
          </div>
          {description && (
            <p className="flex items-start gap-1.5 text-[12.5px] font-normal normal-case leading-relaxed tracking-normal text-[#71717A] dark:text-[#A1A1AA]">
              <Info className="mt-[3px] h-3.5 w-3.5 shrink-0 text-[#D97757]/80" aria-hidden="true" />
              <span>{description}</span>
            </p>
          )}
        </div>
      </div>
      <div className="form-section-body">
        {children}
      </div>
    </div>
  )
);

// --- MAIN DYNAMIC FORM RENDERER ---
export const DynamicFormRenderer: React.FC<DynamicFormRendererProps> = ({
  fields,
  formData: rawFormData,
  linkOptions,
  onChange,
  onFileChange,
  onTableRowChange,
  onTableFileChange,
  onAddTableRow,
  onDeleteTableRow,
  onFieldChangeWithSideEffects,
  onTableLinkChange,
  readOnly = false,
  autocompleteFields,
  asyncSearchFields,
  asyncSearchFnsForTables,
  fieldMessages,
  hideSectionHeaders = false,
  highlightSections,
  hideTableLabels = false,
  overheadFund = false,
}) => {
  // depends_on/hidden expressions from the backend can reference frappe.session.user
  // (evalExpression.ts substitutes it with doc._currentUser) — that key is never set
  // by any caller, so such expressions always resolved against '' instead of the
  // real logged-in user. Stamp it onto formData here, once, for every form.
  const { currentUser } = useFrappeAuth();
  const formData = React.useMemo(
    () => (rawFormData._currentUser ? rawFormData : { ...rawFormData, _currentUser: currentUser || "" }),
    [rawFormData, currentUser],
  );

  // --- OVERHEAD FUNDS: every Budget Head selector is fixed to "Overhead" ---
  // Detection and value both live in @/hooks/useIsOverheadProject, shared with the
  // hand-rolled field loops in TemporaryAdvance and DirectPurchase so the rule is
  // identical in all three renderers.
  const budgetHeadFieldnames = React.useMemo(
    () => (overheadFund ? budgetHeadFieldnamesOf(fields, linkOptions) : []),
    [overheadFund, fields, linkOptions],
  );

  React.useEffect(() => {
    if (!overheadFund) return;
    // Only pending changes come back, so this settles instead of looping.
    const updates = overheadHeadUpdates(fields, linkOptions, formData);
    for (const [fieldname, value] of Object.entries(updates)) onChange(fieldname, value);
  }, [overheadFund, fields, linkOptions, formData, onChange]);

  // Group fields by sections
  const groupFieldsBySection = useCallback((): FormSection[] => {
    const sections: FormSection[] = [];
    let currentSection: FormSection | null = null;
    let sectionIndex = 0;

    for (const field of fields) {
      if (field.fieldtype === "Section Break") {
        if (currentSection && currentSection.fields.length > 0) {
          sections.push(currentSection);
        }
        sectionIndex++;
        // Use unique title or numbered fallback to avoid duplicates
        const sectionTitle = field.label || "";
        currentSection = {
          title: sectionTitle,
          description: field.description, // Extract description
          fields: [],
          depends_on: field.depends_on,
          hidden: field.hidden,
        };
      } else if (field.fieldtype === "Column Break") {
        // Ignore column breaks for now
        continue;
      } else if (currentSection) {
        currentSection.fields.push(field);
      } else {
        // Fields before first section break - create initial section
        currentSection = { title: "", fields: [field] };
      }
    }

    if (currentSection && currentSection.fields.length > 0) {
      sections.push(currentSection);
    }

    // If no sections found, put all fields in one section
    if (sections.length === 0 && fields.length > 0) {
      sections.push({
        title: "",
        fields: fields.filter(
          (f) =>
            f.fieldtype !== "Section Break" && f.fieldtype !== "Column Break",
        ),
      });
    }

    return sections;
  }, [fields]);

  const sections = groupFieldsBySection();

  const renderField = (field: FormField) => {
    // Skip hidden fields
    if (!isFieldVisible(field, formData)) {
      return null;
    }

    const isMandatory = isFieldMandatory(field, formData);
    const fieldIsReadOnly =
      readOnly ||
      checkFieldReadOnly(field, formData) ||
      // Locked, not merely defaulted: an overhead fund has no other head to pick.
      (overheadFund && budgetHeadFieldnames.includes(field.fieldname));

    // Handle JSON fields — render as a read-only display table
    if (field.fieldtype === "JSON") {
      let rows: Record<string, any>[] = [];
      try {
        const val = formData[field.fieldname];
        if (val) rows = Array.isArray(val) ? val : JSON.parse(val);
      } catch { /* invalid JSON — render nothing */ }

      if (!rows.length) return null;

      const hiddenKeys = new Set(["id", "application_id", "recruitment_post_id"]);
      const columns = Object.keys(rows[0]).filter(k => !hiddenKeys.has(k));

      return (
        <div key={field.fieldname} className="col-span-full space-y-3">
          {field.label && (
            <h3 className="text-[11px] font-bold uppercase tracking-widest text-[#3F3F46] dark:text-[#E4E4E7]">{field.label}</h3>
          )}
          <div className="overflow-x-auto border border-[#E2E8F0] dark:border-[#2D3748] rounded-lg shadow-sm">
            <table className="frappe-table w-full text-[12px]">
              <thead>
                <tr>
                  {columns.map(col => (
                    <th key={col} className="px-4 py-2.5 text-left">
                      {col.replace(/_/g, " ")}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {rows.map((row, idx) => (
                  <tr key={idx}>
                    {columns.map(col => (
                      <td key={col} className="px-4 py-2.5 text-[13px] text-zinc-700 dark:text-zinc-300">
                        {String(row[col] ?? "—")}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      );
    }

    // Handle Table fields
    if (field.fieldtype === "Table" && field.child_fields) {
      // Forward optional child-table configuration props that may have been
      // set on the field object by form-specific setup code (e.g.
      // UniversalRegistrationForm). All of these are optional and default to
      // falsy in ChildTableComponent, so forms that don't set them are
      // completely unaffected.
      const tableField = field as any;
      return (
        <div key={field.fieldname} className="col-span-full">
          <ChildTableComponent
            tableName={field.fieldname}
            label={hideTableLabels ? undefined : field.label || undefined}
            columns={field.child_fields}
            tableData={formData[field.fieldname] || []}
            onRowChange={onTableRowChange}
            onFileChange={onTableFileChange}
            onAddRow={onAddTableRow}
            onDeleteRow={onDeleteTableRow}
            readOnly={fieldIsReadOnly}
            linkOptions={linkOptions}
            onLinkChange={onTableLinkChange}
            asyncSearchFns={asyncSearchFnsForTables}
            maxRows={tableField.maxRows}
            autoAddFirstRow={tableField.autoAddFirstRow}
            disableDelete={tableField.disableDelete}
            hideRowIndex={tableField.hideRowIndex}
            rowLabelOverride={tableField.rowLabelOverride}
            defaultRows={tableField.defaultRows}
            mandatory={!!field.mandatory}
          />
        </div>
      );
    }

    const fieldMsg = fieldMessages?.[field.fieldname];

    return (
      <div
        key={field.fieldname}
        className={cn(shouldRenderFullWidth(field) && "col-span-full")}
      >
        <MemoizedFormField
          field={field}
          value={formData[field.fieldname]}
          formData={formData}
          options={(() => {
            const byDoctype = linkOptions[field.options as string] || [];
            const byFieldname = linkOptions[field.fieldname] || [];
            const map = new Map<string, LinkOption>();
            byDoctype.forEach((opt) => map.set(opt.value, opt));
            byFieldname.forEach((opt) => {
              const existing = map.get(opt.value);
              if (
                !existing ||
                (opt.label !== opt.value &&
                  existing.label === existing.value)
              ) {
                map.set(opt.value, opt);
              }
            });
            const rawVal = formData[field.fieldname];
            const frappeDisplayName = formData[`${field.fieldname}_name`];
            if (rawVal && frappeDisplayName) {
              const key = String(rawVal);
              const existing = map.get(key);
              if (!existing || existing.label === existing.value) {
                map.set(key, { value: key, label: String(frappeDisplayName) });
              }
            }
            const merged = Array.from(map.values());
            return merged.length ? merged : undefined;
          })()}
          isMandatory={isMandatory}
          isReadOnly={fieldIsReadOnly}
          onChange={onChange}
          onFileChange={onFileChange}
          onFieldChangeWithSideEffects={onFieldChangeWithSideEffects}
          isAutocomplete={autocompleteFields?.includes(field.fieldname)}
          asyncSearchFn={asyncSearchFields?.[field.fieldname]}
        />
        {fieldMsg && (
          <div
            className={cn(
              "flex items-center gap-1.5 mt-1.5 text-xs font-medium transition-all duration-300",
              fieldMsg.type === "error" && "text-red-600 dark:text-red-400",
              fieldMsg.type === "success" && "text-emerald-600 dark:text-emerald-400",
              fieldMsg.type === "warning" && "text-amber-600 dark:text-amber-400",
              (fieldMsg.type === "info" || fieldMsg.type === "loading") && "text-blue-500 dark:text-blue-400",
            )}
          >
            {fieldMsg.type === "loading" && (
              <svg className="h-3 w-3 animate-spin" viewBox="0 0 24 24" fill="none">
                <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
                <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z" />
              </svg>
            )}
            {fieldMsg.type === "success" && (
              <svg className="h-3 w-3" viewBox="0 0 20 20" fill="currentColor">
                <path fillRule="evenodd" d="M16.707 5.293a1 1 0 010 1.414l-8 8a1 1 0 01-1.414 0l-4-4a1 1 0 011.414-1.414L8 12.586l7.293-7.293a1 1 0 011.414 0z" clipRule="evenodd" />
              </svg>
            )}
            {(fieldMsg.type === "error" || fieldMsg.type === "warning") && (
              <svg className="h-3 w-3" viewBox="0 0 20 20" fill="currentColor">
                <path fillRule="evenodd" d="M18 10a8 8 0 11-16 0 8 8 0 0116 0zm-7 4a1 1 0 11-2 0 1 1 0 012 0zm-1-9a1 1 0 00-1 1v4a1 1 0 102 0V6a1 1 0 00-1-1z" clipRule="evenodd" />
              </svg>
            )}
            <span>{fieldMsg.message}</span>
          </div>
        )}
      </div>
    );
  };

  // Import evaluateExpression for section visibility
  const isSectionVisible = (section: FormSection): boolean => {
    // If explicitly marked as hidden, don't show the section
    if (
      section.hidden === 1 ||
      section.hidden === true ||
      section.hidden === "1"
    ) {
      return false;
    }

    if (!section.depends_on) return true;

    return evaluateExpression(section.depends_on, formData);
  };

  return (
    <div className="space-y-6">
      {sections.map((section, idx) => {
        // Check if section should be visible
        if (!isSectionVisible(section)) {
          return null;
        }

        // Check if there are any visible fields in this section
        const visibleFields = section.fields.filter((f) =>
          isFieldVisible(f, formData),
        );
        if (visibleFields.length === 0 && !section.title) {
          return null;
        }

        return (
          <FormSection
            key={idx}
            title={hideSectionHeaders ? "" : section.title}
            description={hideSectionHeaders ? null : section.description}
            highlight={highlightSections?.[section.title.trim().toLowerCase()] ?? null}
          >
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-x-5 gap-y-5">
              {section.fields.map((field) => renderField(field))}
            </div>
          </FormSection>
        );
      })}
    </div>
  );
};

export default DynamicFormRenderer;