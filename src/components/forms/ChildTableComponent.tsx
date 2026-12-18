


// ============================================================

import React, { memo, useCallback, useEffect, useState } from 'react';
import { cn } from '@/lib/utils';
import { AutocompleteEmail } from '@/components/AutocompleteEmail';
import { DepartmentName } from '@/components/DepartmentName';
import { evaluateExpression } from '@/utils/evalExpression';
import { getFileUrl } from '@/utils/fileUtils';
import { getFieldMaxLength, getWarnableMaxLength, INT_MAX_LENGTH, CURRENCY_MAX_LENGTH } from '@/utils/fieldLimits';
import { DateInputDMY } from '@/components/ui/date-input-dmy';
import { yearRangeForField } from '@/utils/dateInput';
import { CharLimitAlert } from '@/components/CharLimitAlert';

const MAX_HOURS_PER_MONTH = 50;
const MIN_RATE_PER_HOUR = 100;
const MAX_RATE_PER_HOUR = 1000;

// --- TYPE DEFINITIONS ---
export interface ChildField {
    fieldname: string;
    label: string;
    fieldtype: string;
    options?: string | null;
    mandatory?: boolean | number;
    read_only?: boolean | number;
    hidden?: boolean | number;
    /** Row-scoped visibility condition, e.g. "eval:doc.mode_of_journey == 'Other'" — evaluated against the row */
    depends_on?: string | null;
}

export interface LinkOption {
    value: string;
    label: string;
}

export interface ChildTableProps {
    tableName: string;
    label?: string;
    columns: ChildField[];
    tableData: any[];
    onRowChange: (tableName: string, rowIndex: number, fieldname: string, value: any) => void;
    onFileChange: (tableName: string, rowIndex: number, fieldname: string, file: File | null) => void;
    onAddRow: (tableName: string, newRow: Record<string, any>) => void;
    onDeleteRow: (tableName: string, rowIndex: number) => void;
    readOnly?: boolean;
    /** Maximum number of rows allowed. When reached, the "Add Row" button is hidden. */
    maxRows?: number;
    /** Automatically add the first row if the table is empty. If number, adds that many rows. */
    autoAddFirstRow?: boolean | number;
    /** Disable deleting rows (hides the Actions column) */
    disableDelete?: boolean;
    /** Whether this table field is mandatory */
    mandatory?: boolean;
    // New props for Link field support with auto-fetch
    linkOptions?: Record<string, LinkOption[]>;
    onLinkChange?: (tableName: string, rowIndex: number, fieldname: string, value: string) => void;
    /** Per-field async search functions — when provided for a fieldname, enables real-time backend search */
    asyncSearchFns?: Record<string, (query: string) => Promise<LinkOption[]>>;
    /** Pre-filled data for automatically added rows */
    defaultRows?: Record<string, any>[];
    /** Override the label shown on each row card header */
    rowLabelOverride?: string;
    /** Hide the '#1', '#2' trailing index on row card headers */
    hideRowIndex?: boolean;
}

// --- STYLES ---
const inputClasses = "w-full h-10 px-3 bg-white dark:bg-[#27272A] border-[1.5px] border-[#E4E4E7] dark:border-[#3F3F46] rounded-[0.4375rem] text-[13px] font-semibold text-[#27272A] dark:text-[#F4F4F5] placeholder:text-[#A1A1AA] dark:placeholder:text-[#71717A] focus:outline-none focus:ring-[3px] focus:ring-[#4A6CF7]/12 focus:border-[#4A6CF7] disabled:opacity-100 disabled:bg-[#FAFAF9] dark:disabled:bg-[#27272A]/50 disabled:text-[#27272A] dark:disabled:text-[#F4F4F5] transition-colors duration-150";

const FrappeButton = ({ children, onClick, disabled, className, type = "button" }: {
    children: React.ReactNode;
    onClick?: () => void;
    disabled?: boolean;
    className?: string;
    type?: "button" | "submit";
}) => (
    <button
        type={type}
        onClick={onClick}
        disabled={disabled}
        className={cn(
            "rounded-md px-3 py-1.5 font-semibold text-[11px] uppercase tracking-wide transition-colors duration-150",
            "disabled:opacity-50 disabled:cursor-not-allowed",
            "focus:outline-none focus:ring-2 focus:ring-zinc-200 dark:focus:ring-zinc-700",
            className
        )}
    >
        {children}
    </button>
);

// --- CHILD TABLE COMPONENT ---
export const ChildTableComponent = memo(({
    tableName,
    label,
    columns,
    tableData = [],
    onRowChange,
    onFileChange,
    onAddRow,
    onDeleteRow,
    readOnly = false,
    maxRows,
    autoAddFirstRow,
    disableDelete = false,
    mandatory = false,
    linkOptions = {},
    onLinkChange,
    asyncSearchFns = {},
    defaultRows = [],
    rowLabelOverride,
    hideRowIndex = false,
}: ChildTableProps) => {
    const canAddRow = !maxRows || tableData.length < maxRows;
    const isOfficialIdentification = label && String(label).includes('Official Identification');
    const rowLabel = label?.replace(/\b(details|table|section)\b/gi, '').trim() || 'Row';

    // Filter visible columns - exclude hidden columns AND columns without labels
    const visibleColumns = columns.filter(col =>
        !col.hidden &&
        col.label &&
        col.label.trim() !== '' &&
        col.fieldname !== 'row_total' &&   // Frappe auto-field on submittable child tables
        col.fieldname !== 'idx' &&          // internal row index
        col.fieldname !== 'docstatus' &&    // internal status
        !(isOfficialIdentification && col.label === 'Expiry Date')
    );

    // Per-row visibility — some columns (e.g. "specify other mode") only apply
    // depending on another field's value within the *same* row.
    // "upfa_duration_months" (Duration) is excluded from this: its backend
    // depends_on caps the value (<=11 for Month, <=336 for Days) and hides the
    // column entirely once exceeded instead of just validating it, so it's
    // kept always visible here regardless of the entered value.
    const getRowColumns = useCallback(
        (row: any) => visibleColumns.filter(col =>
            col.fieldname === 'upfa_duration_months' ||
            !col.depends_on ||
            evaluateExpression(col.depends_on, row)
        ),
        [visibleColumns],
    );

    const [collapsedRows, setCollapsedRows] = useState<Record<string, boolean>>({});

    const toggleRow = useCallback((rowKey: string) => {
        setCollapsedRows(prev => ({ ...prev, [rowKey]: !prev[rowKey] }));
    }, []);

    // Create a new row template
    const createNewRow = useCallback(() => {
        const newRow: Record<string, any> = { id: Date.now().toString() + Math.random().toString(36).substring(2, 9) };
        visibleColumns.forEach(col => {
            if (col.fieldtype === 'Int' || col.fieldtype === 'Float' || col.fieldtype === 'Currency') {
                newRow[col.fieldname] = 0;
            } else if (col.fieldtype === 'Check') {
                newRow[col.fieldname] = 0;
            } else {
                newRow[col.fieldname] = '';
            }
        });
        return newRow;
    }, [visibleColumns]);

    const handleAddClick = useCallback(() => {
        const newRow = createNewRow();
        onAddRow(tableName, newRow);
        setCollapsedRows(prev => ({ ...prev, [newRow.id]: false }));
    }, [createNewRow, onAddRow, tableName]);

    // Automatically add rows if the table is empty and autoAddFirstRow or defaultRows is set
    const hasAutoAdded = React.useRef(false);
    useEffect(() => {
        if ((autoAddFirstRow || defaultRows.length > 0) && tableData.length === 0 && !readOnly && !hasAutoAdded.current) {
            hasAutoAdded.current = true;
            if (defaultRows.length > 0) {
                defaultRows.forEach(row => {
                    const newRowData = { ...createNewRow(), ...row };
                    onAddRow(tableName, newRowData);
                    setCollapsedRows(prev => ({ ...prev, [newRowData.id]: false }));
                });
            } else {
                const rowsToAdd = typeof autoAddFirstRow === 'number' ? autoAddFirstRow : 1;
                for (let i = 0; i < rowsToAdd; i++) {
                    const newRowData = createNewRow();
                    onAddRow(tableName, newRowData);
                    setCollapsedRows(prev => ({ ...prev, [newRowData.id]: false }));
                }
            }
        }
    }, [autoAddFirstRow, defaultRows, tableData.length, readOnly, onAddRow, tableName, createNewRow]);

    // Render cell input based on field type
    const renderCellInput = (col: ChildField, row: any, rowIndex: number) => {
        const value = row[col.fieldname];
        const isReadOnly = readOnly || !!col.read_only;

        // Resolve department-linked fields to human-readable names.
        // These fields store a Frappe doc name (e.g. "otg6vdb31q") and are
        // always auto-filled — never hand-typed — so show the resolved label
        // in both edit and read-only modes.
        const isDeptField =
            col.fieldname === 'department_section' ||
            col.fieldname === 'department' ||
            col.fieldname === 'department_for' ||
            col.fieldname === 'upfa_department' ||
            col.fieldname === 'ps_department' ||
            col.fieldname === 'implementation_department' ||
            col.fieldname === 'applicant_department';
        if (isDeptField && value) {
            return <DepartmentName name={value} />;
        }

        // Duration: dropdown of 1-11 when "Month" is selected for this row,
        // free-typed number when "Days" is selected.
        if (col.fieldname === 'upfa_duration_months') {
            if (row.month_days === 'Month') {
                return (
                    <select
                        className={inputClasses}
                        value={String(value ?? '')}
                        onChange={(e) => onRowChange(tableName, rowIndex, col.fieldname, e.target.value ? parseInt(e.target.value, 10) : '')}
                        disabled={isReadOnly}
                    >
                        <option value="">Select...</option>
                        {Array.from({ length: 11 }, (_, i) => i + 1).map((m) => (
                            <option key={m} value={m}>{m}</option>
                        ))}
                    </select>
                );
            }
            return (
                <input
                    type="text"
                    inputMode="numeric"
                    title="Enter a positive whole number"
                    className={inputClasses}
                    maxLength={INT_MAX_LENGTH}
                    value={String(value ?? '')}
                    onChange={(e) => {
                        const v = e.target.value;
                        if (v === '' || /^\d*$/.test(v)) onRowChange(tableName, rowIndex, col.fieldname, v);
                    }}
                    onBlur={(e) => {
                        const v = e.target.value;
                        if (v !== '') onRowChange(tableName, rowIndex, col.fieldname, parseInt(v, 10) || 0);
                    }}
                    disabled={isReadOnly}
                />
            );
        }

        switch (col.fieldtype) {
            case 'Int':
                return (
                    <input
                        type="text"
                        inputMode="numeric"
                        title="Enter a positive whole number"
                        className={inputClasses}
                        maxLength={INT_MAX_LENGTH}
                        value={String(value ?? '')}
                        onChange={(e) => {
                            const v = e.target.value;
                            if ((v === '' || /^\d*$/.test(v)) && !(col.fieldname === 'hours_per_month' && Number(v) > MAX_HOURS_PER_MONTH) && !(col.fieldname === 'rate_per_hour' && Number(v) > MAX_RATE_PER_HOUR)) onRowChange(tableName, rowIndex, col.fieldname, v);
                        }}
                        onBlur={(e) => {
                            const v = e.target.value;
                            if (v !== '') {
                                let n = parseInt(v, 10) || 0;
                                if (col.fieldname === 'rate_per_hour') n = Math.min(MAX_RATE_PER_HOUR, Math.max(MIN_RATE_PER_HOUR, n));
                                onRowChange(tableName, rowIndex, col.fieldname, n);
                            }
                        }}
                        disabled={isReadOnly}
                    />
                );

            case 'Float':
            case 'Currency':
                return (
                    <input
                        type="text"
                        inputMode="decimal"
                        title="Enter a positive amount"
                        className={inputClasses}
                        maxLength={CURRENCY_MAX_LENGTH}
                        value={String(value ?? '')}
                        onChange={(e) => {
                            const v = e.target.value;
                            if (v === '' || /^\d*\.?\d*$/.test(v)) onRowChange(tableName, rowIndex, col.fieldname, v);
                        }}
                        onBlur={(e) => {
                            const v = e.target.value;
                            if (v !== '') onRowChange(tableName, rowIndex, col.fieldname, parseFloat(v) || 0);
                        }}
                        disabled={isReadOnly}
                    />
                );

            case 'Date':
                return (
                    <DateInputDMY
                        className={inputClasses}
                        value={value || ''}
                        minYear={yearRangeForField(col.fieldname).min}
                        maxYear={yearRangeForField(col.fieldname).max}
                        onChange={(iso) => onRowChange(tableName, rowIndex, col.fieldname, iso)}
                        disabled={isReadOnly}
                    />
                );

            case 'Time':
                // Frappe returns Time fields as "HH:MM:SS" or "HH:MM:SS.ffffff", but a
                // step-less <input type="time"> only accepts "HH:MM" as a valid value —
                // anything else is silently rejected and renders blank, which looks like
                // the saved time was lost even though it's still present in the row data.
                return (
                    <input
                        type="time"
                        className={inputClasses}
                        value={typeof value === 'string' ? value.slice(0, 5) : ''}
                        onChange={(e) => onRowChange(tableName, rowIndex, col.fieldname, e.target.value)}
                        disabled={isReadOnly}
                    />
                );

            case 'Check':
                return (
                    <input
                        type="checkbox"
                        className="w-5 h-5 rounded border-zinc-300 dark:border-zinc-700 text-[#4A6CF7] focus:ring-[#4A6CF7]"
                        checked={!!value}
                        onChange={(e) => onRowChange(tableName, rowIndex, col.fieldname, e.target.checked ? 1 : 0)}
                        disabled={isReadOnly}
                    />
                );

            case 'Select':
                const options = col.options?.split('\n').filter(Boolean) || [];
                return (
                    <select
                        className={inputClasses}
                        value={value || ''}
                        onChange={(e) => onRowChange(tableName, rowIndex, col.fieldname, e.target.value)}
                        disabled={isReadOnly}
                    >
                        <option value="">Select...</option>
                        {options.map(opt => (
                            <option key={opt} value={opt}>{opt}</option>
                        ))}
                    </select>
                );

            case 'Attach':
                return (
                    <div className="space-y-1">
                        {value && typeof value === 'string' && (
                            <div className="flex items-center gap-1.5">
                                <a
                                    href={getFileUrl(value)}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="file-link text-[11px] text-[#D97757] underline truncate max-w-[220px]"
                                    title={value.split('/').pop()}
                                >
                                    {value.split('/').pop()}
                                </a>
                                {!isReadOnly && <span className="text-[10px] text-zinc-400">(replace)</span>}
                            </div>
                        )}
                        {!isReadOnly && (
                            <input
                                type="file"
                                className={cn(inputClasses, "py-2 file:mr-3 file:py-1.5 file:px-3 file:rounded-md file:border-0 file:font-medium file:bg-zinc-50 dark:bg-zinc-800 file:text-[#D97757] hover:file:bg-[#D97757] hover:file:text-white file:transition-colors")}
                                onChange={(e) => onFileChange(tableName, rowIndex, col.fieldname, e.target.files?.[0] || null)}
                            />
                        )}
                    </div>
                );

            case 'Small Text':
            case 'Text':
                return (
                    <textarea
                        className={cn(inputClasses, "h-auto py-2")}
                        rows={2}
                        maxLength={getFieldMaxLength(col.fieldtype)}
                        value={value || ''}
                        onChange={(e) => onRowChange(tableName, rowIndex, col.fieldname, e.target.value)}
                        disabled={isReadOnly}
                    />
                );

            case 'Link': {
                // For User-linked fields (webmail/email), prefer autocomplete over select
                const isUserLink =
                    col.options === 'User' ||
                    col.fieldname.includes('webmail') ||
                    col.fieldname.includes('email');

                if (isUserLink) {
                    // Collect user options from all possible keys the backend may use
                    const userOpts =
                        linkOptions[col.fieldname] ||
                        linkOptions['User'] ||
                        linkOptions['webmail_id'] ||
                        linkOptions[col.options as string] ||
                        [];
                    // If an async search function is registered for this field, use it
                    const asyncFn = asyncSearchFns[col.fieldname];
                    return (
                        <AutocompleteEmail
                            options={userOpts}
                            value={value || ''}
                            onChange={(v) => {
                                if (onLinkChange) {
                                    onLinkChange(tableName, rowIndex, col.fieldname, v);
                                } else {
                                    onRowChange(tableName, rowIndex, col.fieldname, v);
                                }
                            }}
                            className={inputClasses}
                            placeholder={`Search ${col.label || 'User'}...`}
                            showAllOnFocus={!asyncFn}
                            disabled={isReadOnly}
                            onAsyncSearch={asyncFn}
                        />
                    );
                }

                const linkOpts = linkOptions[col.fieldname] || linkOptions[col.options as string] || [];
                if (linkOpts.length > 0) {
                    return (
                        <select
                            className={inputClasses}
                            value={value || ''}
                            onChange={(e) => {
                                const selectedValue = e.target.value;
                                if (onLinkChange) {
                                    onLinkChange(tableName, rowIndex, col.fieldname, selectedValue);
                                } else {
                                    onRowChange(tableName, rowIndex, col.fieldname, selectedValue);
                                }
                            }}
                            disabled={isReadOnly}
                        >
                            <option value="">Select...</option>
                            {linkOpts.map(opt => (
                                <option key={opt.value} value={opt.value}>{opt.label}</option>
                            ))}
                        </select>
                    );
                }
                return (
                    <input
                        type="text"
                        className={inputClasses}
                        maxLength={getFieldMaxLength(col.fieldtype)}
                        value={value || ''}
                        onChange={(e) => onRowChange(tableName, rowIndex, col.fieldname, e.target.value)}
                        disabled={isReadOnly}
                    />
                );
            }

            default: { // Data, etc.
                const isEmailField =
                    col.fieldname.includes('webmail') ||
                    col.fieldname.includes('email') ||
                    col.label?.toLowerCase().includes('webmail') ||
                    col.label?.toLowerCase().includes('email');
                const userOpts = linkOptions['User'] || linkOptions['webmail_id'] || linkOptions[col.fieldname] || [];

                if (isEmailField && userOpts.length > 0 && !isReadOnly) {
                    return (
                        <AutocompleteEmail
                            options={userOpts}
                            value={value || ''}
                            onChange={(v) => onRowChange(tableName, rowIndex, col.fieldname, v)}
                            className={inputClasses}
                            placeholder={`Enter ${col.label || 'Email'}`}
                        />
                    );
                }

                return (
                    <input
                        type="text"
                        className={inputClasses}
                        maxLength={getFieldMaxLength(col.fieldtype)}
                        value={value || ''}
                        onChange={(e) => onRowChange(tableName, rowIndex, col.fieldname, e.target.value)}
                        disabled={isReadOnly}
                    />
                );
            }
        }
    };

    // Calculate totals for numeric columns
    const calculateTotals = () => {
        const totals: Record<string, number> = {};
        visibleColumns.forEach(col => {
            if (col.fieldtype === 'Currency' || col.fieldtype === 'Float' || col.fieldtype === 'Int') {
                totals[col.fieldname] = tableData.reduce((sum, row) => {
                    const val = parseFloat(row[col.fieldname]) || 0;
                    return sum + val;
                }, 0);
            }
        });
        return totals;
    };

    calculateTotals();

    return (
        <div className="space-y-4">
            {label && (
                <div className="ct-title flex items-center gap-2 rounded-lg border border-[#C7D2FE] dark:border-[#4A6CF7]/30 bg-[#EEF2FF] dark:bg-[#1E3A8A]/18 px-3 py-2">
                    <span className="h-4 w-1 rounded-full bg-[#4A6CF7] dark:bg-[#818CF8]" />
                    <h3 className="text-[11px] font-extrabold uppercase tracking-[0.14em] text-[#1E3A8A] dark:text-[#C7D2FE]">
                        {label}
                        {mandatory && <span className="text-red-500 ml-1 normal-case font-bold">*</span>}
                    </h3>
                </div>
            )}

            <div className="space-y-4">
                {tableData.map((row, rowIndex) => {
                    const rowKey = row.name || row.id || String(rowIndex);
                    const isExpanded = !collapsedRows[rowKey];

                    return (
                        <div key={rowKey} className="ct-row border border-[#E4E4E7] dark:border-[#3F3F46] rounded-xl overflow-hidden transition-all duration-150 shadow-sm"  >
                            {isExpanded ? (
                                <div className="bg-white dark:bg-[#27272A]">
                                    <div className="ct-row-head flex items-center justify-between px-5 py-3 border-b border-[#C7D2FE] dark:border-[#4A6CF7]/30 bg-[#EEF2FF] dark:bg-[#1E3A8A]/18">
                                        <span className="text-[10px] font-extrabold text-[#1E3A8A] dark:text-[#C7D2FE] uppercase tracking-widest">
                                            {hideRowIndex ? (rowLabelOverride || rowLabel) : `${rowLabelOverride || rowLabel} #${rowIndex + 1}`}
                                        </span>
                                        <div className="flex items-center gap-2">
                                            <FrappeButton
                                                onClick={() => toggleRow(rowKey)}
                                                className="ct-done bg-[#4A6CF7] text-white border-[#4A6CF7] hover:bg-[#3B5CF5]"
                                            >
                                                Done
                                            </FrappeButton>
                                            {!readOnly && !disableDelete && (
                                                <FrappeButton
                                                    onClick={() => onDeleteRow(tableName, rowIndex)}
                                                    className="ct-remove bg-white/70 text-red-600 border border-red-200 hover:bg-red-50 hover:border-red-300 dark:bg-red-950/20 dark:text-red-400 dark:border-red-900/40 dark:hover:bg-red-950/30"
                                                >
                                                    Remove
                                                </FrappeButton>
                                            )}
                                        </div>
                                    </div>

                                    <div className="ct-row-body p-5 grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-x-5 gap-y-5">
                                        {getRowColumns(row).map(col => col.fieldtype === 'Section Break' ? (
                                            <div key={col.fieldname} className="ct-sectionbreak col-span-full border-b border-[#E4E4E7] dark:border-[#3F3F46] pb-1.5 pt-2">
                                                <h4 className="text-xs font-extrabold uppercase tracking-wider text-[#D97757]">{col.label}</h4>
                                            </div>
                                        ) : (
                                            <div key={col.fieldname} className="space-y-1.5 flex flex-col">
                                                <label className="inline-flex w-fit max-w-full items-start rounded-md bg-white px-2 py-1 text-[10px] font-extrabold uppercase tracking-wider text-[#2563EB] ring-1 ring-[#E4E4E7] dark:bg-[#27272A] dark:text-blue-300 dark:ring-[#3F3F46]">
                                                    <span className="whitespace-normal break-words leading-snug">
                                                        {col.label === 'Total Experience' ? 'Total Experience (Months)' : col.label}
                                                    </span>
                                                    {!!col.mandatory && <span className="text-red-500 ml-1 normal-case font-bold">*</span>}
                                                </label>
                                                <div className="flex-1">
                                                    {renderCellInput(col, row, rowIndex)}
                                                    {!(readOnly || !!col.read_only) && (
                                                        <CharLimitAlert
                                                            value={row[col.fieldname]}
                                                            maxLength={getWarnableMaxLength(col.fieldtype)}
                                                            className="mt-1 text-[10px]"
                                                        />
                                                    )}
                                                    {col.fieldname === 'hours_per_month' && (
                                                        <p className="mt-1.5 inline-block rounded-md border border-amber-200 bg-amber-50 px-2 py-1 text-[11px] font-semibold text-amber-700 dark:border-amber-800 dark:bg-amber-900/20 dark:text-amber-300">
                                                            Total hours of engagement per month (maximum {MAX_HOURS_PER_MONTH} hours).
                                                        </p>
                                                    )}
                                                    {col.fieldname === 'period_to' && row.period_from && row.period_to && (() => {
                                                        const a = new Date(row.period_from);
                                                        const b = new Date(row.period_to);
                                                        if (isNaN(a.getTime()) || isNaN(b.getTime())) return null;
                                                        if (b < a) {
                                                            return (
                                                                <p className="mt-1.5 inline-block rounded-md border border-red-200 bg-red-50 px-2 py-1 text-[11px] font-semibold text-red-700 dark:border-red-800 dark:bg-red-900/20 dark:text-red-300">
                                                                    Period To is before Period From.
                                                                </p>
                                                            );
                                                        }
                                                        const utc = (d: Date) => Date.UTC(d.getFullYear(), d.getMonth(), d.getDate());
                                                        const days = Math.round((utc(b) - utc(a)) / 86400000) + 1;
                                                        const months = (b.getFullYear() - a.getFullYear()) * 12 + (b.getMonth() - a.getMonth()) + 1;
                                                        return (
                                                            <p className="mt-1.5 inline-block rounded-md border border-blue-200 bg-blue-50 px-2 py-1 text-[11px] font-semibold text-blue-700 dark:border-blue-800 dark:bg-blue-900/20 dark:text-blue-300">
                                                                Duration: {days} day{days === 1 ? '' : 's'} or {months} month{months === 1 ? '' : 's'}
                                                            </p>
                                                        );
                                                    })()}
                                                    {col.fieldname === 'rate_per_hour' && (
                                                        <p className="mt-1.5 inline-block rounded-md border border-amber-200 bg-amber-50 px-2 py-1 text-[11px] font-semibold text-amber-700 dark:border-amber-800 dark:bg-amber-900/20 dark:text-amber-300">
                                                            Hourly rate in rupees (minimum ₹{MIN_RATE_PER_HOUR}, maximum ₹{MAX_RATE_PER_HOUR}).
                                                        </p>
                                                    )}
                                                    {col.fieldname === 'upfa_duration_months' && (
                                                        <p className="mt-1 text-[10px] text-[#71717A] dark:text-[#A1A1AA]">
                                                            {row.month_days === 'Month'
                                                                ? 'Select duration in months (1–11).'
                                                                : 'Enter duration in days (maximum 336).'}
                                                        </p>
                                                    )}
                                                </div>
                                            </div>
                                        ))}
                                    </div>
                                </div>
                            ) : (
                                <div className="ct-collapsed px-4 py-3.5 flex items-center justify-between gap-4 bg-white dark:bg-[#27272A] border-l-[3px] border-l-[#2563EB]">
                                    <div className="flex items-center gap-4 flex-1 overflow-hidden">
                                        <div className="ct-num shrink-0 w-6 h-6 rounded-full bg-[#4A6CF7]/10 flex items-center justify-center text-[10px] font-bold text-[#4A6CF7] border border-[#4A6CF7]/25">
                                            {rowIndex + 1}
                                        </div>
                                        <div className="flex flex-wrap gap-x-8 gap-y-1 flex-1">
                                            {getRowColumns(row).filter(c => c.fieldtype !== 'Section Break' && c.fieldtype !== 'Column Break').slice(0, 3).map(col => (
                                                <div key={col.fieldname} className="flex flex-col max-w-[200px]">
                                                    <span className="text-[10px] uppercase tracking-widest font-bold text-[#71717A] dark:text-[#A1A1AA]">
                                                        {col.label === 'Total Experience' ? 'Total Exp. (Mo.)' : col.label}
                                                    </span>
                                                    <span className="truncate text-[13px] font-medium text-[#3F3F46] dark:text-[#E4E4E7]" title={String(row[col.fieldname] || '-')}>
                                                        {(row[col.fieldname] !== undefined && row[col.fieldname] !== null && row[col.fieldname] !== '') ? String(row[col.fieldname]) : '—'}
                                                    </span>
                                                </div>
                                            ))}
                                            {getRowColumns(row).length > 3 && (
                                                <div className="flex items-end text-[10px] text-[#A1A1AA] font-semibold uppercase tracking-wider">
                                                    +{getRowColumns(row).length - 3} more
                                                </div>
                                            )}
                                        </div>
                                    </div>
                                    <div className="shrink-0 flex items-center gap-2 border-l border-[#E4E4E7] dark:border-[#3F3F46] pl-4">
                                        <FrappeButton
                                            onClick={() => toggleRow(rowKey)}
                                            className="ct-edit bg-[#4A6CF7]/8 text-[#4A6CF7] border border-[#4A6CF7]/30 hover:bg-[#4A6CF7]/15 hover:border-[#4A6CF7]/50 dark:bg-[#4A6CF7]/10 dark:text-[#60A5FA] dark:border-[#4A6CF7]/30"
                                        >
                                            Edit
                                        </FrappeButton>
                                        {!readOnly && !disableDelete && (
                                            <FrappeButton
                                                onClick={() => onDeleteRow(tableName, rowIndex)}
                                                className="ct-remove bg-transparent text-red-500 border border-red-200 hover:bg-red-50 hover:border-red-300 dark:border-red-800/40 dark:text-red-400 dark:hover:bg-red-900/20"
                                            >
                                                Remove
                                            </FrappeButton>
                                        )}
                                    </div>
                                </div>
                            )}
                        </div>
                    );
                })}

                {tableData.length === 0 && (
                    <div className="ct-empty py-10 text-center rounded-lg border border-dashed border-[#E4E4E7] dark:border-[#3F3F46] bg-[#FAFAF9] dark:bg-[#27272A]/30">
                        <p className="text-[12px] font-bold uppercase tracking-wide text-[#A1A1AA] dark:text-[#71717A]">No {rowLabel.toLowerCase()} records added yet</p>
                        <p className="text-[11px] text-[#D4D4D8] dark:text-[#52525B] mt-1">Click "Add Row" below to get started</p>
                    </div>
                )}
            </div>

            {/* {hasNumericColumns && tableData.length > 0 && (
                <div className="p-5 bg-orange-50/50 dark:bg-orange-950/20 border border-orange-200/60 dark:border-orange-900/40 rounded-xl mt-4">
                    <h4 className="text-sm border-b border-orange-200/60 dark:border-orange-900/40 pb-2 mb-3 font-bold text-orange-800 dark:text-orange-200 uppercase tracking-wide">
                        Grand Total
                    </h4>
                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                        {visibleColumns
                            .filter(col => totals[col.fieldname] !== undefined)
                            .map(col => (
                                <div key={`total-${col.fieldname}`} className="flex flex-col p-3 bg-white dark:bg-zinc-900 rounded-lg border border-orange-100 dark:border-orange-900/50 shadow-sm">
                                    <span className="text-xs font-medium text-zinc-500 dark:text-zinc-100 mb-1">{col.label}</span>
                                    <span className="font-extrabold text-[#D97757] text-lg">
                                        {col.fieldtype === 'Currency'
                                            ? totals[col.fieldname].toLocaleString('en-IN', { style: 'currency', currency: 'INR' })
                                            : totals[col.fieldname].toLocaleString('en-IN')}
                                    </span>
                                </div>
                            ))}
                    </div>
                </div>
            )} */}

            {!readOnly && canAddRow && (
                <div className="pt-1">
                    <button
                        type="button"
                        onClick={handleAddClick}
                        className="ct-add w-full py-2.5 rounded-[0.4375rem] border border-dashed border-[#4A6CF7]/40 text-[11px] font-bold uppercase tracking-widest text-[#4A6CF7] hover:border-[#4A6CF7]/60 hover:bg-[#4A6CF7]/5 dark:text-[#60A5FA] dark:border-[#60A5FA]/30 dark:hover:bg-[#4A6CF7]/8 transition-all duration-150"
                    >
                        + Add Row
                    </button>
                </div>
            )}
        </div>
    );
});

ChildTableComponent.displayName = 'ChildTableComponent';

export default ChildTableComponent;
