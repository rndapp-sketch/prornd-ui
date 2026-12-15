import React, { useState, useEffect, useCallback, memo, useMemo, useRef } from "react";
import { getFileUrl } from "@/utils/fileUtils";
import { useLocation, useNavigate, useParams } from "react-router-dom";
import {
    Sheet,
    SheetContent,
    SheetHeader,
    SheetTitle,
    SheetFooter,
} from "@/components/ui/sheet";
import { CountrySelect } from "@/components/CountrySelect";
import ProjectDetailsView from "./ProjectDetails";

import {
    useFrappePostCall,
    useFrappeAuth,
    useFrappeGetCall,
    useFrappeGetDoc,
    useFrappeGetDocList,
} from "frappe-react-sdk";
import { cn } from "@/lib/utils";
import {
    ArrowLeft,
    ArrowRight,
    CheckCircle2,
    FileText,
    Users,
    IndianRupee,
    Shield,
    FileBadge,
    Landmark,
    Loader2,
    X,
    Pencil,
    ReceiptIndianRupee,
    RefreshCw,
    Send,
    LockOpen,
    Route,
} from "lucide-react";
import {
    EndorsementCertificate,
    getEndorsementHtml,
    getEndorsementDraft,
} from "../components/EndorsementCertificate";
import { commonAPI } from "@/services/apiService";
import { AutocompleteEmail } from "../components/AutocompleteEmail";
import { useUserRoles } from "@/components/UserRole";
import { CharLimitAlert } from "@/components/CharLimitAlert";
import { getFieldMaxLength } from "@/utils/fieldLimits";
import { ErrorModal } from "../components/ErrorModal";
import { parseFrappeError } from "../utils/errorUtils";
import { FormSelect } from "@/components/FormSelect";
import { LocalDraftNotice, LocalDraftChooser, LocalDraftRestoreDialog, LocalDraftsButton } from "@/components/LocalProjectDraftUi";
import { useLocalProjectDraft } from "@/hooks/useLocalProjectDraft";
import { hasMeaningfulInput, listLocalDrafts } from "@/utils/localProjectDrafts";
import "@/pages/dashboards/projectStaffDashboard.css";
import {
    type QuickFundState,
    buildQuickFundPayload,
    emptyQuickFund,
    quickFundFromDocs,
    transactionTotalError,
    validateQuickFund,
} from "@/components/project/quickFund";
import QuickFundSection from "@/components/project/QuickFundSection";

// --- TYPE DEFINITIONS ---
interface Field {
    fieldname: string;
    label: string | null;
    fieldtype: string;
    default?: any;
    mandatory: boolean;
    read_only: boolean;
    hidden: boolean;
    description?: string | null;
    /** Display-only hint shown under the label (frontend text; never read by form logic) */
    helpText?: string;
    options?: string | null;
    depends_on?: string | null;
    mandatory_depends_on?: string | null;
    read_only_depends_on?: string | null;
    depends_on_eval?: string | null;
    mandatory_depends_on_eval?: string | null;
    read_only_depends_on_eval?: string | null;
}
interface LinkOption {
    value: string;
    label: string;
    designation?: string;
}
interface FormData {
    [key: string]: any;
    additional_pi_table?: (any & { id?: string })[];
    co_investigator_table?: (any & { id?: string })[];
    proposed_equipment_details?: (any & { id?: string })[];
    proposed_manpower_details?: (any & { id?: string })[];
    proposed_budget_breakup?: {
        head: string;
        years: (number | string)[];
        id?: string;
    }[];
    sanctioned_budget_breakup?: (any & { id?: string })[];
    sanction_related_files?: (any & { id?: string })[];
    fund_transactions?: (any & { id?: string })[];
    upload_supporting_docs?: (any & { id?: string })[];
}

// --- STYLES & REUSABLE UI COMPONENTS ---
const inputClasses =
    "w-full h-10 px-3 bg-[var(--psd-surface)] border border-[var(--psd-border)] rounded-lg font-medium text-[13.5px] text-[var(--psd-heading)] placeholder:text-[var(--psd-muted)] hover:border-[var(--psd-primary)]/40 focus:outline-none focus:border-[var(--psd-primary)] focus:ring-[3px] focus:ring-[var(--psd-primary)]/15 disabled:opacity-60 disabled:bg-[var(--psd-bg)] disabled:cursor-not-allowed read-only:bg-[var(--psd-bg)] read-only:text-[var(--psd-body)] transition-colors duration-150";
// Dropdowns: same field look, native arrow replaced by a chevron, pointer cursor
const selectClasses =
    inputClasses +
    " appearance-none cursor-pointer pr-10 bg-no-repeat bg-[length:16px_16px] bg-[position:right_0.8rem_center]" +
    " bg-[url('data:image/svg+xml,%3csvg%20xmlns%3d%27http%3a//www.w3.org/2000/svg%27%20viewBox%3d%270%200%2020%2020%27%20fill%3d%27none%27%20stroke%3d%27%2371717A%27%20stroke-width%3d%272%27%20stroke-linecap%3d%27round%27%20stroke-linejoin%3d%27round%27%3e%3cpath%20d%3d%27M5%207.5l5%205%205-5%27/%3e%3c/svg%3e')]" +
    " dark:bg-[url('data:image/svg+xml,%3csvg%20xmlns%3d%27http%3a//www.w3.org/2000/svg%27%20viewBox%3d%270%200%2020%2020%27%20fill%3d%27none%27%20stroke%3d%27%23A1A1AA%27%20stroke-width%3d%272%27%20stroke-linecap%3d%27round%27%20stroke-linejoin%3d%27round%27%3e%3cpath%20d%3d%27M5%207.5l5%205%205-5%27/%3e%3c/svg%3e')]";
const checkboxClasses =
    "size-5 shrink-0 appearance-none bg-white dark:bg-[#27272A] border border-[var(--psd-border)] rounded checked:bg-[var(--psd-primary)] checked:border-[var(--psd-primary)] checked:bg-[url('data:image/svg+xml,%3csvg%20viewBox%3d%270%200%2016%2016%27%20fill%3d%27white%27%20xmlns%3d%27http%3a//www.w3.org/2000/svg%27%3e%3cpath%20d%3d%27M12.207%204.793a1%201%200%20010%201.414l-5%205a1%201%200%2001-1.414%200l-2-2a1%201%200%20011.414-1.414L6.5%209.086l4.293-4.293a1%201%200%20011.414%200z%27/%3e%3c/svg%3e')] bg-center bg-no-repeat cursor-pointer transition-colors";
// Short hints under the labels. Shown only when the server's own field description is empty.
const FIELD_HELP: Record<string, string> = {
    project_title: "Enter the full proposed title, exactly as it should appear on approvals and records.",
    project_type: "Choose Research, Consultancy or Others. The funding and budget sections change with this choice.",
    implementation_department: "Select the department or centre of IIT Guwahati where the project work will be carried out.",
    project_objective: "Briefly state what the project aims to achieve.",
    project_deliverables: "List the outputs expected at the end, such as reports, prototypes, publications or data.",
    executive_summary: "A short overview of the work: scope, approach and expected outcome.",
    upload_proj_prop: "Attach the project proposal or invitation letter (PDF, DOC or DOCX, up to 10MB).",
    project_duration_months: "Total project duration in months (tentative). The start and end dates follow from this.",
    is_additional_pi: "Select Yes if another faculty member shares responsibility for the project as an additional PI.",
    has_co_pi: "Select Yes to add a Co-PI. A collaborator from outside IIT Guwahati needs stakeholder registration first.",
    committees: "Select Yes if the project needs ethics, bio-safety or any other committee clearance. You will then give the details.",
    equipment_checkbox: "Tick to add the equipment you plan to buy: item, quantity and unit cost.",
    manpower_checkbox: "Tick to add the project staff you plan to hire: position, number of posts and salary.",
    involves_international_travel: "Select Yes if project work will need travel outside India.",
};

const ALLOWED_DOCUMENT_EXTENSIONS = [".pdf", ".doc", ".docx"];
const ALLOWED_DOCUMENT_ACCEPT = ".pdf,.doc,.docx";
const MAX_DOCUMENT_SIZE_BYTES = 10 * 1024 * 1024;

const validateDocumentFile = (file: File): string | null => {
    const lowerName = file.name.toLowerCase();
    const isAllowedType = ALLOWED_DOCUMENT_EXTENSIONS.some((ext) =>
        lowerName.endsWith(ext),
    );

    if (!isAllowedType) {
        return "Only PDF, DOC, or DOCX files are supported.";
    }

    if (file.size > MAX_DOCUMENT_SIZE_BYTES) {
        return "Each file should be 10MB or smaller.";
    }

    return null;
};

const FrappeCard = ({
    children,
    className,
}: {
    children: React.ReactNode;
    className?: string;
}) => (
    <div
        className={cn(
            "psd-card",
            className,
        )}
    >
        {children}
    </div>
);
const FrappeButton = ({
    children,
    onClick,
    disabled,
    className,
    variant = "primary",
    type = "button",
}: {
    children: React.ReactNode;
    onClick?: any;
    disabled?: boolean;
    className?: string;
    variant?: "primary" | "secondary" | "danger" | "ghost";
    type?: "button" | "submit";
}) => {
    const variants = {
        primary:
            "bg-[var(--psd-primary)] hover:bg-[var(--psd-primary-hover)] text-white shadow-sm hover:shadow-md hover:shadow-[var(--psd-primary)]/25 border border-[var(--psd-primary)]",
        secondary:
            "bg-[var(--psd-surface)] border border-[var(--psd-border)] text-[var(--psd-heading)] hover:border-[var(--psd-primary)] hover:text-[var(--psd-primary)] shadow-sm",
        danger: "bg-red-50 text-red-700 border border-red-200 hover:bg-red-100 dark:bg-red-950/20 dark:text-red-400 dark:border-red-900/40",
        ghost: "bg-transparent text-[#71717A] dark:text-[#A1A1AA] hover:bg-[#F4F4F5] dark:hover:bg-[#27272A] border border-transparent",
    };
    return (
        <button
            type={type}
            onClick={onClick}
            disabled={disabled}
            className={cn(
                "inline-flex items-center justify-center gap-2 px-4 py-2 rounded-lg font-semibold text-[12px] tracking-normal transition-all duration-150 focus:outline-none focus:ring-2 focus:ring-[var(--psd-primary)]/25 disabled:opacity-50 disabled:cursor-not-allowed",
                variants[variant],
                className,
            )}
        >
            {children}
        </button>
    );
};

const evaluateDependsOn = (
    expression: string | null | undefined,
    doc: any,
): boolean => {
    if (!expression) return true;
    try {
        // Handle "eval:" prefix if present
        const cleanExpression = expression.startsWith("eval:")
            ? expression.substring(5)
            : expression;
        // eslint-disable-next-line no-new-func
        const result = new Function("doc", `return ${cleanExpression}`)(doc);
        // console.log(`Eval '${expression}' -> ${result} (doc.project_type: ${doc.project_type})`);
        return !!result;
    } catch (e) {
        return false; // Default to false (hidden) on error to prevent broken UI
    }
};

// --- MEMOIZED CHILD COMPONENTS ---
const MemoizedFormField = memo(
    ({
        field,
        value,
        options,
        onChange,
        onFileChange,
    }: {
        field: Field;
        value: any;
        options?: LinkOption[];
        onChange: (fieldname: string, value: any, type?: string) => void;
        onFileChange: (fieldname: string, file: File | null) => void;
    }) => {
        if (!field || field.hidden || !field.label) return null;
        const maxLength = getFieldMaxLength(field.fieldtype);
        const commonProps = {
            id: field.fieldname,
            name: field.fieldname,
            className: inputClasses,
            readOnly: field.read_only,
            required: field.mandatory,
            disabled: field.read_only,
            maxLength,
        };
        const renderInput = () => {
            switch (field.fieldtype) {
                case "Link":
                    if (field.fieldname === "pi_webmail") {
                        return (
                            <AutocompleteEmail
                                {...commonProps}
                                value={value || ""}
                                onChange={(val) =>
                                    onChange(field.fieldname, val)
                                }
                                options={options || []}
                                variant="psd"
                            />
                        );
                    }
                    if (field.fieldname === "funding_agen") {
                        return (
                            <AutocompleteEmail
                                {...commonProps}
                                className={selectClasses}
                                value={value || ""}
                                onChange={(val) =>
                                    onChange(field.fieldname, val)
                                }
                                options={options || []}
                                variant="psd"
                                placeholder="Search funding agency..."
                                searchByLabel
                                showAllOnFocus
                                displayOnlyLabel
                                footerMessage="Not in the list? Select Other Funding Agency"
                            />
                        );
                    }
                    return (
                        <FormSelect
                            {...commonProps}
                            className={selectClasses}
                            value={value || ""}
                            onChange={(e) =>
                                onChange(field.fieldname, e.target.value)
                            }
                        >
                            <option value="">Select...</option>
                            {(options || []).map((opt) => (
                                <option key={opt.value} value={opt.value}>
                                    {opt.label}
                                </option>
                            ))}
                        </FormSelect>
                    );
                case "Select":
                    return (
                        <FormSelect
                            {...commonProps}
                            className={selectClasses}
                            value={value || ""}
                            onChange={(e) =>
                                onChange(field.fieldname, e.target.value)
                            }
                        >
                            <option value="">Select...</option>
                            {(
                                field.options?.split("\n").filter((o) => o) ||
                                []
                            ).map((opt) => (
                                <option key={opt} value={opt}>
                                    {opt}
                                </option>
                            ))}
                        </FormSelect>
                    );
                case "Text":
                case "Small Text":
                case "Text Editor":
                    return (
                        <textarea
                            {...commonProps}
                            value={value || ""}
                            onChange={(e) =>
                                onChange(field.fieldname, e.target.value)
                            }
                            rows={5}
                            className={`${inputClasses} h-auto py-3`}
                        />
                    );
                case "Check":
                    return (
                        <label className="flex items-center gap-3 font-semibold text-sm text-zinc-900 dark:text-zinc-100 cursor-pointer">
                            <input
                                type="checkbox"
                                className={checkboxClasses}
                                // Frappe defaults arrive as strings ("0"), which !!value would treat as ticked.
                                checked={!!Number(value)}
                                onChange={(e) =>
                                    onChange(
                                        field.fieldname,
                                        e.target.checked,
                                        "checkbox",
                                    )
                                }
                                disabled={field.read_only}
                            />
                            <span>
                                {field.label}
                                {field.mandatory && (
                                    <span className="text-red-500">*</span>
                                )}
                            </span>
                        </label>
                    );
                case "Date":
                case "date": // Handle lowercase date type
                    return (
                        <input
                            type="date"
                            {...commonProps}
                            value={value || ""}
                            onChange={(e) =>
                                onChange(field.fieldname, e.target.value)
                            }
                        />
                    );
                case "Attach":
                    return (
                        <input
                            type="file"
                            {...commonProps}
                            accept={ALLOWED_DOCUMENT_ACCEPT}
                            className={`${inputClasses} py-0.5 px-2 file:mr-4 file:py-1 file:px-3 file:rounded-md file:border-0 file:text-xs file:font-semibold file:bg-zinc-100 dark:file:bg-zinc-800 file:text-zinc-700 dark:file:text-zinc-300 hover:file:bg-zinc-200 dark:hover:file:bg-zinc-700`}
                            onChange={(e) =>
                                onFileChange(
                                    field.fieldname,
                                    e.target.files?.[0] || null,
                                )
                            }
                        />
                    );
                default:
                    return (
                        <input
                            type="text"
                            inputMode={
                                ["Int"].includes(field.fieldtype)
                                    ? "numeric"
                                    : ["Currency", "Float", "Percent"].includes(field.fieldtype)
                                        ? "decimal"
                                        : "text"
                            }
                            {...commonProps}
                            className={
                                field.fieldname === "project_title"
                                    ? cn(inputClasses, "h-12 text-[15px] font-semibold px-4")
                                    : commonProps.className
                            }
                            value={value || ""}
                            onChange={(e) =>
                                onChange(field.fieldname, e.target.value)
                            }
                            {...(field.fieldname === "funding_agency_schemes" ? { maxLength: 100 } : {})}
                        />
                    );
            }
        };
        if (field.fieldtype === "Check") {
            return (
                <div className="space-y-2">
                    {field.description ? (
                        <div
                            className="prose prose-sm max-w-none text-zinc-900 dark:text-zinc-100 border border-zinc-300 dark:border-zinc-700 rounded-md p-4 bg-zinc-100 dark:bg-zinc-800"
                            dangerouslySetInnerHTML={{
                                __html: field.description,
                            }}
                        />
                    ) : null}
                    {renderInput()}
                    {field.helpText && (
                        <p className="text-[11.5px] leading-relaxed text-[var(--psd-body)]">{field.helpText}</p>
                    )}
                </div>
            );
        }
        return (
            <div className="space-y-1.5">
                <label
                    htmlFor={field.fieldname}
                    className="block text-[12.5px] font-semibold tracking-normal text-[var(--psd-heading)]"
                >
                    {field.label}
                    {field.mandatory && <span className="text-red-500 ml-0.5 normal-case">*</span>}
                </label>
                {renderInput()}
                {!field.read_only && (
                    <CharLimitAlert
                        value={value}
                        maxLength={field.fieldname === "funding_agency_schemes" ? 100 : maxLength}
                    />
                )}
                {field.helpText && (
                    <p className="text-[11.5px] text-[var(--psd-body)] leading-relaxed">{field.helpText}</p>
                )}
                {field.description && field.fieldtype !== "Check" && (
                    <p className="text-[11.5px] text-[var(--psd-body)] mt-1 leading-relaxed">
                        {field.description}
                    </p>
                )}
            </div>
        );
    },
);

const MemoizedGenericTable = memo(
    ({
        tableName,
        columns,
        newRow,
        tableData,
        onRowChange,
        onFileChange,
        onAddRow,
        onDeleteRow,
        onOpenQuickEntry, // EDITED BY MKY | 2026-04-14 14:52 IST: Added Quick Entry hook prop
    }: any) => (
        <div className="overflow-x-auto border border-[var(--psd-border)] rounded-2xl shadow-sm">
            <table className="min-w-full divide-y divide-[var(--psd-border)]">
                <thead className="bg-[#DCE6CD] dark:bg-[#34402B]">
                    <tr>
                        {[
                            ...columns,
                            {
                                key: "actions",
                                label: "Actions",
                                type: "action",
                            },
                        ].map((c: any) => (
                            <th
                                key={c.key}
                                className="px-3.5 py-3 font-bold text-[#33441F] dark:text-[#D5E2C2] text-[11px] text-left tracking-wide border-r border-[#BBC9A4]/70 dark:border-[#4B5A3E] last:border-r-0"
                            >
                                {c.label}
                            </th>
                        ))}
                    </tr>
                </thead>
                <tbody className="bg-[var(--psd-surface)] divide-y divide-[var(--psd-border)]">
                    {(tableData || []).map((row: any, i: number) => (
                        <tr
                            key={row.id}
                            className="even:bg-[var(--psd-bg)]/50 hover:bg-[var(--psd-primary-light)]/40 transition-colors"
                        >
                            {columns.map((col: any) => (
                                <td key={col.key} className="px-3.5 py-2.5 align-top">
                                    {" "}
                                    {col.type === "file" ? (
                                        <div className="space-y-1">
                                            {row[col.key] && typeof row[col.key] === "string" && (
                                                <div className="flex items-center gap-1.5">
                                                    <a
                                                        href={getFileUrl(row[col.key])}
                                                        target="_blank"
                                                        rel="noopener noreferrer"
                                                        className="text-[11.5px] text-[var(--psd-primary)] underline truncate max-w-[170px]"
                                                        title={row[col.key].split("/").pop()}
                                                    >
                                                        {row[col.key].split("/").pop()}
                                                    </a>
                                                    <span className="text-[9px] text-zinc-400">(replace)</span>
                                                </div>
                                            )}
                                            <input
                                                type="file"
                                                accept={ALLOWED_DOCUMENT_ACCEPT}
                                                className={`${inputClasses} !h-9 !py-1.5 text-[12.5px]`}
                                                onChange={(e) =>
                                                    onFileChange(
                                                        tableName,
                                                        i,
                                                        col.key,
                                                        e.target.files?.[0] || null,
                                                    )
                                                }
                                            />
                                        </div>
                                    ) : col.type === "select" ? (
                                        <FormSelect compact
                                            className={`${selectClasses} !h-9 text-[12.5px]`}
                                            value={row[col.key] || ""}
                                            onChange={(e) => {
                                                // ============================================================
                                                // EDITED BY MKY | 2026-04-14 14:52 IST
                                                // START OF EDIT — Intercept "CREATE_NEW" selections
                                                // Launch the quick entry modal instead of writing the placeholder to state.
                                                // ============================================================
                                                if (e.target.value === "CREATE_NEW" && onOpenQuickEntry) {
                                                    onOpenQuickEntry(tableName, i, col.key);
                                                } else {
                                                    onRowChange(
                                                        tableName,
                                                        i,
                                                        col.key,
                                                        e.target.value,
                                                    );
                                                }
                                                // END OF EDIT — MKY | 2026-04-14 14:52 IST
                                                // ============================================================
                                            }}
                                        >
                                            <option value="">Select...</option>
                                            {(col.options || []).map(
                                                (opt: any) => (
                                                    <option
                                                        key={opt.value}
                                                        value={opt.value}
                                                    >
                                                        {opt.label}
                                                    </option>
                                                ),
                                            )}
                                        </FormSelect>
                                    ) : (
                                        <input
                                            type={col.type}
                                            readOnly={!!col.readOnly}
                                            maxLength={col.type === "text" && !col.readOnly ? 140 : undefined}
                                            className={`${inputClasses} !h-9 text-[12.5px] [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none${col.readOnly ? " bg-zinc-50 dark:bg-zinc-800/50 text-zinc-500" : ""}`}
                                            value={row[col.key] || ""}
                                            onChange={(e) => {
                                                if (col.readOnly) return;
                                                const value =
                                                    col.key === "salary"
                                                        ? e.target.value.replace(
                                                            /[^0-9]/g,
                                                            "",
                                                        )
                                                        : e.target.value;
                                                onRowChange(
                                                    tableName,
                                                    i,
                                                    col.key,
                                                    value,
                                                );
                                            }}
                                            onWheel={
                                                col.type === "number"
                                                    ? (e) =>
                                                        (
                                                            e.target as HTMLInputElement
                                                        ).blur()
                                                    : undefined
                                            }
                                        />
                                    )}{" "}
                                    {col.type === "text" && !col.readOnly && (
                                        <CharLimitAlert value={row[col.key]} maxLength={140} className="mt-1 text-[11px]" />
                                    )}
                                </td>
                            ))}
                            <td className="px-3.5 py-2.5 align-top">
                                <FrappeButton
                                    variant="danger"
                                    onClick={() => onDeleteRow(tableName, i)}
                                    className="w-full py-1 h-8"
                                >
                                    Delete
                                </FrappeButton>
                            </td>
                        </tr>
                    ))}
                </tbody>
            </table>
            <div className="p-3 bg-[var(--psd-bg)] border-t border-[var(--psd-border)]">
                <FrappeButton
                    variant="secondary"
                    onClick={() => onAddRow(tableName, newRow)}
                    className="w-full border-dashed !py-2"
                >
                    Add Row
                </FrappeButton>
            </div>
        </div>
    ),
);

const MemoizedCollaboratorTable = memo(
    ({
        tableName,
        title,
        tableData,
        piOptions,
        onCollaboratorChange,
        onRowChange,
        onAddRow,
        onDeleteRow,
    }: any) => {
        const prefix = tableName === "co_investigator_table" ? "copi" : "pi";
        const newRow = {
            [`${prefix}_name`]: "",
            [`${prefix}_email`]: "",
            [`${prefix}_designation`]: "",
            [`${prefix}_department`]: "",
            [`${prefix}_address`]: "",
            [`${prefix}_contact`]: "",
        };
        return (
            <div>
                <h3 className="text-base font-semibold text-zinc-900 dark:text-zinc-100 mb-3">
                    {title}
                </h3>
                <div className="border border-[var(--psd-border)] rounded-xl shadow-sm">
                    <table className="min-w-full divide-y divide-[var(--psd-border)]">
                        <thead className="bg-[#DCE6CD] dark:bg-[#34402B]">
                            <tr>
                                {[
                                    "Name*",
                                    "Email ID*",
                                    "Designation",
                                    "Department",
                                    "Institute / Address",
                                    "Contact",
                                    "Actions",
                                ].map((h) => (
                                    <th
                                        key={h}
                                        className="px-3.5 py-3 font-bold text-[#33441F] dark:text-[#D5E2C2] text-[11px] text-left tracking-wide border-r border-[#BBC9A4]/70 dark:border-[#4B5A3E] last:border-r-0"
                                    >
                                        {h}
                                    </th>
                                ))}
                            </tr>
                        </thead>
                        <tbody className="bg-white dark:bg-[#27272A] divide-y divide-[#F4F4F5] dark:divide-[#27272A]">
                            {(tableData || []).map((row: any, i: number) => (
                                <tr
                                    key={row.id}
                                    className="even:bg-[var(--psd-bg)]/50 hover:bg-[var(--psd-primary-light)]/40 transition-colors"
                                >
                                    <td className="px-3.5 py-2.5 align-top">
                                        <AutocompleteEmail
                                            className={`${inputClasses} !h-9 text-[12.5px]`}
                                            value={row[`${prefix}_name`] || ""}
                                            onChange={(val) =>
                                                onCollaboratorChange(
                                                    tableName,
                                                    i,
                                                    val,
                                                )
                                            }
                                            options={piOptions || []}
                                            searchByLabel
                                            strictMatch
                                            showAllOnFocus
                                            placeholder="Select Name"
                                        />
                                    </td>
                                    <td className="px-3.5 py-2.5 align-top">
                                        <input
                                            type="email"
                                            readOnly
                                            className={`${inputClasses} !h-9 text-[12.5px] font-medium`}
                                            value={row[`${prefix}_email`] || ""}
                                        />
                                    </td>
                                    <td className="px-3.5 py-2.5 align-top">
                                        <input
                                            type="text"
                                            readOnly
                                            className={`${inputClasses} !h-9 text-[12.5px] font-medium`}
                                            value={
                                                row[`${prefix}_designation`] ||
                                                ""
                                            }
                                        />
                                    </td>
                                    <td className="px-3.5 py-2.5 align-top">
                                        <input
                                            type="text"
                                            readOnly
                                            className={`${inputClasses} !h-9 text-[12.5px] font-medium`}
                                            value={
                                                row[`${prefix}_department`] ||
                                                ""
                                            }
                                        />
                                    </td>
                                    <td className="px-3.5 py-2.5 align-top">
                                        <input
                                            type="text"
                                            placeholder="Institute/Address"
                                            maxLength={140}
                                            className={`${inputClasses} !h-9 text-[12.5px]`}
                                            value={
                                                row[`${prefix}_address`] || ""
                                            }
                                            onChange={(e) =>
                                                onRowChange(
                                                    tableName,
                                                    i,
                                                    `${prefix}_address`,
                                                    e.target.value,
                                                )
                                            }
                                        />
                                        <CharLimitAlert value={row[`${prefix}_address`]} maxLength={140} className="mt-1 text-[11px]" />
                                    </td>
                                    <td className="px-3.5 py-2.5 align-top">
                                        <input
                                            type="tel"
                                            placeholder="91XXXXXXXXXX"
                                            maxLength={12}
                                            className={`${inputClasses} !h-9 text-[12.5px]`}
                                            value={
                                                row[`${prefix}_contact`] || ""
                                            }
                                            onChange={(e) =>
                                                onRowChange(
                                                    tableName,
                                                    i,
                                                    `${prefix}_contact`,
                                                    e.target.value.replace(
                                                        /[^0-9]/g,
                                                        "",
                                                    ),
                                                )
                                            }
                                        />
                                    </td>
                                    <td className="px-3.5 py-2.5 align-top">
                                        <FrappeButton
                                            variant="danger"
                                            onClick={() =>
                                                onDeleteRow(tableName, i)
                                            }
                                            className="w-full py-1 h-8"
                                        >
                                            Delete
                                        </FrappeButton>
                                    </td>
                                </tr>
                            ))}
                        </tbody>
                    </table>
                    <div className="p-3 bg-[var(--psd-bg)] border-t border-[var(--psd-border)]">
                        <FrappeButton
                            variant="secondary"
                            onClick={() => onAddRow(tableName, newRow)}
                            className="w-full border-dashed !py-2"
                        >
                            Add Row
                        </FrappeButton>
                    </div>
                </div>
            </div>
        );
    },
);

const MemoizedBudgetTable = memo(
    ({
        tableData,
        budgetYears,
        budgetHeadOptions,
        onRowChange,
        onAddRow,
        onDeleteRow,
        onAddYear,
        onDeleteYear,
        getYearTotal,
        totalBudgetAmount,
        allowYearActions = true,
        readOnly = false,
        headLabels = {},
    }: any) => (
        <div className="space-y-3">
            {/* How to fill this table (display only) */}
            <ol className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                {[
                    ["1", "Select an account head", "Choose the budget head for each row: manpower, equipment, travel and so on."],
                    ["2", "Enter the amount per year", "Type the planned amount in ₹ under each year. Use Add Year for longer projects."],
                    ["3", "Totals update by themselves", "Row totals, yearly totals and the grand total are calculated for you."],
                ].map(([n, title, body]) => (
                    <li key={n} className="flex gap-2.5 rounded-xl border border-[var(--psd-border)] bg-[linear-gradient(135deg,#FFFFFF,#F8F5FF)] px-3 py-2 dark:bg-[linear-gradient(135deg,#27272A,#2A2838)]">
                        <span className="mt-0.5 grid size-5 shrink-0 place-items-center rounded-full bg-[var(--psd-primary)] text-[10.5px] font-extrabold text-white">{n}</span>
                        <span>
                            <span className="block text-[12.5px] font-bold text-[var(--psd-heading)]">{title}</span>
                            <span className="block text-[11.5px] leading-snug text-[var(--psd-body)]">{body}</span>
                        </span>
                    </li>
                ))}
            </ol>
            <div className="overflow-x-auto border border-[var(--psd-border)] rounded-2xl shadow-sm">
                <table className="min-w-full divide-y divide-[var(--psd-border)]">
                    <thead className="bg-[#DCE6CD] dark:bg-[#34402B]">
                        <tr>
                            <th className="px-3 py-2 font-bold text-[#33441F] dark:text-[#D5E2C2] text-[11px] text-left tracking-wide border-r border-[#BBC9A4]/70 dark:border-[#4B5A3E]">
                                Account Head
                                <span className="mt-0.5 block text-[10px] font-medium normal-case tracking-normal opacity-70">Budget head for the row</span>
                            </th>
                            {budgetYears.map((year: number, index: number) => (
                                <th
                                    key={index}
                                    className="px-3 py-2 font-bold text-[#33441F] dark:text-[#D5E2C2] text-[11px] text-left tracking-wide border-r border-[#BBC9A4]/70 dark:border-[#4B5A3E] last:border-r-0"
                                >
                                    {allowYearActions ? `Year ${year} (₹)` : "Budget (₹)"}
                                    <span className="mt-0.5 block text-[10px] font-medium normal-case tracking-normal opacity-70">Planned amount</span>
                                </th>
                            ))}
                            <th className="px-3 py-2 font-bold text-[#33441F] dark:text-[#D5E2C2] text-[11px] text-left tracking-wide border-r border-[#BBC9A4]/70 dark:border-[#4B5A3E]">
                                Total (₹)
                                <span className="mt-0.5 block text-[10px] font-medium normal-case tracking-normal opacity-70">Row total, automatic</span>
                            </th>
                            <th className="px-3 py-2 font-bold text-[#33441F] dark:text-[#D5E2C2] text-[11px] text-left tracking-wide">
                                Actions
                                <span className="mt-0.5 block text-[10px] font-medium normal-case tracking-normal opacity-70">Remove this row</span>
                            </th>
                        </tr>
                    </thead>
                    <tbody className="bg-[var(--psd-surface)] divide-y divide-[var(--psd-border)]">
                        {(tableData || []).map((row: any, rowIndex: number) => {
                            const rowTotal = (row.years || []).reduce(
                                (sum: number, val: any) =>
                                    sum + Number(val || 0),
                                0,
                            );
                            return (
                                <tr
                                    key={row.id}
                                    className="even:bg-[var(--psd-bg)]/50 hover:bg-[var(--psd-primary-light)]/40 transition-colors"
                                >
                                    <td className="px-3 py-1.5 align-top">
                                        <FormSelect compact
                                            className={`${selectClasses} !h-9 text-[12.5px]`}
                                            value={row.head || ""}
                                            disabled={readOnly}
                                            onChange={(e) =>
                                                onRowChange(
                                                    rowIndex,
                                                    "head",
                                                    e.target.value,
                                                )
                                            }
                                        >
                                            <option value="">
                                                Select an account head
                                            </option>
                                            {row.head &&
                                                !budgetHeadOptions.some(
                                                    (o: any) => o.value === row.head,
                                                ) && (
                                                    <option value={row.head}>
                                                        {headLabels[row.head] || row.head}
                                                    </option>
                                                )}
                                            {budgetHeadOptions.map(
                                                (option: any) => (
                                                    <option
                                                        key={option.value}
                                                        value={option.value}
                                                    >
                                                        {headLabels[option.value] || option.label}
                                                    </option>
                                                ),
                                            )}
                                        </FormSelect>
                                    </td>
                                    {budgetYears.map(
                                        (_: any, yearIndex: number) => (
                                            <td
                                                key={yearIndex}
                                                className="px-3 py-1.5 align-top"
                                            >
                                                <input
                                                    type="text"
                                                    inputMode="decimal"
                                                    title="Enter a positive budget amount"
                                                    maxLength={22}
                                                    className={`${inputClasses} !h-9 text-[12.5px]`}
                                                    value={String((row.years || [])[yearIndex] ?? "")}
                                                    readOnly={readOnly}
                                                    disabled={readOnly}
                                                    onChange={(e) => {
                                                        if (readOnly) return;
                                                        const v = e.target.value;
                                                        if (v === "" || /^\d*\.?\d*$/.test(v)) {
                                                            onRowChange(rowIndex, "years", v, yearIndex);
                                                        }
                                                    }}
                                                    onBlur={(e) => {
                                                        if (readOnly) return;
                                                        const v = e.target.value;
                                                        if (v !== "") onRowChange(rowIndex, "years", parseFloat(v) || 0, yearIndex);
                                                    }}
                                                />
                                            </td>
                                        ),
                                    )}
                                    <td className="px-3 py-1.5 font-semibold text-[var(--psd-heading)] text-right pr-5 text-[12.5px]">
                                        {rowTotal.toFixed(2)}
                                    </td>
                                    <td className="px-3 py-1.5 align-top">
                                        <FrappeButton
                                            variant="danger"
                                            type="button"
                                            className="w-full py-1 h-7"
                                            disabled={readOnly}
                                            onClick={() =>
                                                onDeleteRow(
                                                    "proposed_budget_breakup",
                                                    rowIndex,
                                                )
                                            }
                                        >
                                            Delete
                                        </FrappeButton>
                                    </td>
                                </tr>
                            );
                        })}
                    </tbody>
                    <tfoot className="bg-[#EEF3E6] dark:bg-[#2A3125] border-t border-[#BBC9A4] dark:border-[#4B5A3E]">
                        <tr>
                            <th className="px-3 py-2 text-right font-bold text-[var(--psd-heading)] text-[11.5px] tracking-wide">
                                Yearly Total
                                <span className="mt-0.5 block text-[10px] font-medium normal-case tracking-normal text-[var(--psd-body)]">Sum of all rows</span>
                            </th>
                            {budgetYears.map((_: any, yearIndex: number) => (
                                <td
                                    key={yearIndex}
                                    className="px-3 py-2 font-bold text-[var(--psd-heading)] text-right pr-5 text-[12.5px]"
                                >
                                    {Number(getYearTotal(yearIndex)).toFixed(2)}
                                </td>
                            ))}
                            <td className="px-3 py-2 font-extrabold text-[var(--psd-primary)] text-right pr-5 text-[13px]">
                                {totalBudgetAmount.toFixed(2)}
                            </td>
                            <td className="px-3 py-2"></td>
                        </tr>
                    </tfoot>
                </table>
                <div className="p-2.5 bg-[var(--psd-bg)] border-t border-[var(--psd-border)] flex flex-wrap items-center justify-between gap-2">
                    <FrappeButton
                        variant="secondary"
                        disabled={readOnly}
                        onClick={() => {
                            if (readOnly) return;
                            onAddRow("proposed_budget_breakup", {
                                head: "",
                                years: new Array(budgetYears.length).fill(0),
                            })
                        }}
                        className="border-dashed"
                    >
                        + Add Row
                    </FrappeButton>
                    {allowYearActions && (
                        <div className="flex flex-wrap gap-2">
                            {budgetYears.length > 1 && (
                                <FrappeButton
                                    variant="danger"
                                    onClick={onDeleteYear}
                                >
                                    Remove Year
                                </FrappeButton>
                            )}
                            <FrappeButton variant="secondary" onClick={onAddYear}>
                                + Add Year
                            </FrappeButton>
                        </div>
                    )}
                </div>
                <p className="border-t border-[var(--psd-border)] bg-[var(--psd-bg)] px-3 pb-2 pt-1.5 text-[11px] leading-snug text-[var(--psd-body)]">
                    <b className="font-bold text-[var(--psd-heading)]">Add Row</b> adds another account head.{" "}
                    {allowYearActions && (
                        <>
                            <b className="font-bold text-[var(--psd-heading)]">Add Year</b> adds a column for the next year, and{" "}
                            <b className="font-bold text-[var(--psd-heading)]">Remove Year</b> deletes the last one.
                        </>
                    )}
                </p>
            </div>
            <div className="mt-4 flex justify-end">
                <div className="w-full md:w-60 space-y-1 rounded-xl border border-[var(--psd-border)] bg-[linear-gradient(135deg,#FFFFFF,#F1F6EA)] px-3 py-2.5 dark:bg-[linear-gradient(135deg,#27272A,#2A3027)]">
                    <label className="block text-[13px] font-bold text-[var(--psd-heading)]">
                        Grand Total (₹)
                    </label>
                    <p className="text-[10.5px] font-normal leading-snug text-[var(--psd-body)]">
                        Sum of all account heads across all years.
                    </p>
                    <input
                        type="text"
                        className={`${inputClasses} !h-9 text-base font-extrabold !bg-white/70 dark:!bg-zinc-900/60 text-[var(--psd-primary)]`}
                        readOnly
                        value={totalBudgetAmount.toFixed(2)}
                    />
                </div>
            </div>
        </div>
    ),
);

// --- MAIN COMPONENT ---
interface FlowStep {
    icon: React.ElementType;
    label: string;
    who: string;
    tone: string;
    here?: boolean;
}

/** A row of coloured nodes joined by arrows. Arrows are hidden where a row wraps (small: smCols, wide: xlCols). */
const FlowDiagram = ({
    title,
    subtitle,
    icon: HeaderIcon,
    steps,
    smCols,
    xlCols,
    footer,
    className,
}: {
    title: string;
    subtitle: string;
    icon: React.ElementType;
    steps: FlowStep[];
    smCols: number;
    xlCols: number;
    footer?: React.ReactNode;
    className?: string;
}) => (
    <div className={cn("psd-card overflow-hidden", className)}>
        <div className="flex items-center gap-2 border-b border-l-[3px] border-b-[var(--psd-border)] border-l-[var(--psd-accent)] bg-[#FFF8F1] px-2.5 py-1 dark:bg-zinc-800/60">
            <span className="flex h-5 w-5 items-center justify-center rounded-full bg-[var(--psd-accent)] text-white shadow-sm"><HeaderIcon className="h-2.5 w-2.5" /></span>
            <div>
                <p className="text-[11.5px] font-extrabold leading-tight text-[var(--psd-heading)]">{title}</p>
                <p className="text-[9.5px] font-medium text-[var(--psd-body)]">{subtitle}</p>
            </div>
        </div>
        <div className="px-2.5 py-2">
            <ol
                className="grid gap-y-2 grid-cols-[repeat(var(--sm-cols),minmax(0,1fr))] xl:grid-cols-[repeat(var(--xl-cols),minmax(0,1fr))]"
                style={{ ["--sm-cols" as string]: smCols, ["--xl-cols" as string]: xlCols }}
            >
                {steps.map((n, i) => {
                    const last = i === steps.length - 1;
                    const endsSmallRow = (i + 1) % smCols === 0;
                    const endsWideRow = (i + 1) % xlCols === 0;
                    return (
                        <li key={n.label} className="relative flex flex-col items-center px-1 text-center">
                            {/* Arrow from this node to the next */}
                            {!last && (
                                <span
                                    aria-hidden
                                    className={cn(
                                        "pointer-events-none absolute top-[11px] left-[calc(50%+15px)] right-[calc(-50%+15px)] items-center",
                                        endsSmallRow ? "hidden" : "flex",
                                        endsSmallRow && !endsWideRow && "xl:flex",
                                    )}
                                >
                                    <span className="h-[2px] flex-1 rounded-full" style={{ background: n.tone, opacity: 0.45 }} />
                                    <ArrowRight className="-ml-1 size-2.5 shrink-0" style={{ color: n.tone }} strokeWidth={2.5} />
                                </span>
                            )}
                            <span
                                className="relative z-10 grid size-6 place-items-center rounded-full text-white shadow-sm ring-2 ring-[var(--psd-surface)]"
                                style={{ background: n.tone, boxShadow: n.here ? `0 0 0 3px color-mix(in srgb, ${n.tone} 28%, transparent)` : undefined }}
                            >
                                <n.icon className="size-3" />
                            </span>
                            <span className="mt-0.5 text-[10.5px] font-extrabold leading-tight text-[var(--psd-heading)]">{n.label}</span>
                            <span className="text-[9px] font-medium leading-tight text-[var(--psd-body)]">{n.here ? "You are here" : n.who}</span>
                        </li>
                    );
                })}
            </ol>
            {footer && <div className="mt-1.5 border-t border-[var(--psd-border)] pt-1">{footer}</div>}
        </div>
    </div>
);

const ProjectRegistration: React.FC = () => {
    // --- STATE & API HOOKS ---
    const { currentUser } = useFrappeAuth();
    const { roles } = useUserRoles(currentUser ?? null);
    const isStaffRnD = roles.some((r) =>
        ["staff, RnD", "Staff RnD", "RnD Staff", "System Manager"].includes(r),
    );
    const isIndependentResearcher = roles.includes("Independent Researcher");
    const isInspiredFaculty = roles.includes("IF - Inspired Faculty");
    // Mentor field (mentor_user_id) is only relevant for these two roles.
    const isMentorEligible = isIndependentResearcher || isInspiredFaculty;
    // The current user's assigned mentor (User doctype "piheadmentor_user_id"), used to
    // default the Mentor field for new Independent Researcher / Inspired Faculty project
    // registrations. Backend now mirrors this via mentor_user_id's fetch_from
    // (pi_webmail.piheadmentor_user_id); this client-side default keeps the field
    // pre-filled the same way before the doc has a pi_webmail value saved.
    const { data: assignedMentorResp } = useFrappeGetCall<{
        message: { piheadmentor_user_id?: string };
    }>(
        "frappe.client.get_value",
        { doctype: "User", filters: currentUser, fieldname: "piheadmentor_user_id" },
        isMentorEligible && currentUser ? undefined : null,
        { revalidateOnFocus: false },
    );
    const assignedMentor = assignedMentorResp?.message?.piheadmentor_user_id;
    // Eligible mentors: Permanent Employees. Built here rather than via the generic
    // field-metadata renderer, since mentor_user_id is read-only/fetch_from on the
    // backend and needs a manual-override dropdown when the auto-fill has no value.
    const { data: mentorOptionsResp, isLoading: mentorOptionsLoading } = useFrappeGetCall<{
        message: { name: string; full_name?: string }[];
    }>(
        "frappe.client.get_list",
        {
            doctype: "User",
            filters: JSON.stringify([["role_profile", "=", "Permanent Employee"]]),
            fields: JSON.stringify(["name", "full_name"]),
            limit_page_length: 0,
            order_by: "full_name asc",
        },
        isMentorEligible ? undefined : null,
        { revalidateOnFocus: false },
    );
    const mentorOptions = mentorOptionsResp?.message ?? [];
    const [isSavingPfms, setIsSavingPfms] = useState(false);
    const [activeTab, setActiveTab] = useState(0);
    const [fields, setFields] = useState<Field[]>([]);
    const [linkOptions, setLinkOptions] = useState<
        Record<string, LinkOption[]>
    >({});
    const [budgetHeadOptions, setBudgetHeadOptions] = useState<LinkOption[]>(
        [],
    );
    const [formData, setFormData] = useState<FormData>({});
    const [loading, setLoading] = useState(true);
    const [isSubmitting, setIsSubmitting] = useState(false);
    const [isSavingDraft, setIsSavingDraft] = useState(false);
    const [isFetchingPiDetails, setIsFetchingPiDetails] = useState(false);
    const [errorModal, setErrorModal] = useState<{
        open: boolean;
        title: string;
        message: string;
    }>({ open: false, title: "Submission Failed", message: "" });
    const location = useLocation();
    const navigate = useNavigate();
    const { docname: pathDocname, tempId: pathTempId } = useParams<{ docname?: string; tempId?: string }>();
    const [docname, setDocname] = useState<string | null>(() => {
        if (pathDocname) return decodeURIComponent(pathDocname);
        const params = new URLSearchParams(location.search);
        return params.get("docname");
    });
    const [entryStep, setEntryStep] = useState<"instructions" | "form">(() =>
        pathDocname || new URLSearchParams(location.search).get("docname")
            ? "form"
            : "instructions",
    );

    // If landed on bare /project-registration with no existing doc, redirect to /project-registration/new/<tempId>
    useEffect(() => {
        const params = new URLSearchParams(location.search);
        if (!pathDocname && !pathTempId && !params.get("docname")) {
            const newId = `${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
            navigate(`/project-registration/new/${newId}`, { replace: true });
        }
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);

    // Stable IndexedDB key: tempId from URL for new forms, real docname for existing
    const endorsementSessionId = pathTempId || docname || "";

    const isApprovedEndorsement = useMemo(() => {
        const params = new URLSearchParams(location.search);
        return params.get("isApprovedEndorsement") === "true";
    }, [location.search]);
    const [budgetYears, setBudgetYears] = useState([1]);
    const isConsultancyProject =
        formData.project_type?.toLowerCase() === "consultancy";
    const [showEndorsementModal, setShowEndorsementModal] = useState(false);
    const endorsementCertRef = React.useRef<HTMLDivElement>(null);
    const [showSubmitInsteadModal, setShowSubmitInsteadModal] = useState(false);
    const [validationErrors, setValidationErrors] = useState<string[]>([]);
    const [showPreviewModal, setShowPreviewModal] = useState(false);
    const [showPreviewAfterSave, setShowPreviewAfterSave] = useState(false);

    // Comment modal state for final submission
    const [showSubmitCommentModal, setShowSubmitCommentModal] = useState(false);
    const [isFinalSubmitting, setIsFinalSubmitting] = useState(false);

    // ============================================================
    // EDITED BY MKY | 2026-04-14 14:52 IST
    // START OF EDIT — Quick Entry State & API
    // ============================================================
    const [quickEntryState, setQuickEntryState] = useState<{ isOpen: boolean; tableName: string; rowIndex: number; columnKey: string; pendingValue: string; isSubmitting: boolean } | null>(null);
    const { call: createCustomDesignation } = useFrappePostCall(
        "rndopsapp.rndopsapp.doctype.project_registration.project_registration.create_custom_designation"
    );
    // END OF EDIT — MKY | 2026-04-14 14:52 IST
    // ============================================================

    // Edit mode: new forms start editable; existing docs start read-only
    const [isEditMode, setIsEditMode] = useState<boolean>(() => {
        const params = new URLSearchParams(location.search);
        // New doc OR explicitly navigated with edit=true → start editable
        return !params.get("docname") || params.get("edit") === "true";
    });

    // Check if endorsement fields are filled
    const isEndorsementEnabled = useMemo(() => {
        // Project Details
        const hasProjectTitle = !!formData.project_title?.trim();
        const hasProjectType = !!formData.project_type;
        const hasDepartment = !!formData.implementation_department;
        const hasDuration =
            formData.project_type === "Consultancy"
                ? !!formData.project_duration_days
                : !!formData.project_duration_months;

        // PI Details
        const hasPiWebmail = !!formData.pi_webmail;
        const hasPiName = !!formData.principal_investigator_name?.trim();
        const hasPiDesignation = !!formData.designation?.trim();
        const hasPiEmployeeId = !!formData.pi_employee_id?.trim();
        const hasPiDepartment = !!formData.applicant_department;

        const hasFundingAgency = !!formData.funding_agen;

        const hasMentor = !isMentorEligible || !!formData.mentor_user_id;

        return (
            hasProjectTitle &&
            hasProjectType &&
            hasDepartment &&
            hasDuration &&
            hasFundingAgency &&
            hasPiWebmail &&
            hasPiName &&
            hasPiDesignation &&
            hasPiEmployeeId &&
            hasPiDepartment &&
            hasMentor
        );
    }, [formData, isMentorEligible]);

    // Build list of missing endorsement fields for user feedback
    const missingEndorsementFields = useMemo(() => {
        const missing: string[] = [];
        if (!formData.project_title?.trim()) missing.push("Project Title");
        if (!formData.project_type) missing.push("Project Type");
        if (!formData.implementation_department) missing.push("Department/Centre");
        const hasDuration =
            formData.project_type === "Consultancy"
                ? !!formData.project_duration_days
                : !!formData.project_duration_months;
        if (!hasDuration) missing.push("Duration of the Project");
        if (!formData.funding_agen) missing.push("Funding Agency");
        if (!formData.pi_webmail || !formData.principal_investigator_name?.trim())
            missing.push("Principal Investigator (PI)");
        if (isMentorEligible && !formData.mentor_user_id) missing.push("Mentor");
        return missing;
    }, [formData, isMentorEligible]);

    const {
        call: fetchFormData,
        result: formDataResult,
        error: formDataError,
    } = useFrappePostCall(
        "rndopsapp.rndopsapp.doctype.project_registration.project_registration.get_project_form_data",
    );
    const { data: existingDoc } = useFrappeGetDoc(
        "Project Registration",
        docname ?? "",
        docname ? undefined : null,
    );
    const {
        call: submitForm,
        result: submitResult,
        error: submitError,
    } = useFrappePostCall(
        "rndopsapp.rndopsapp.doctype.project_registration.project_registration.submit_project_registration",
    );
    // Same single endpoint: docname + comment only => Final Submit.
    const { call: submitProjectRegistration } = useFrappePostCall(
        "rndopsapp.rndopsapp.doctype.project_registration.project_registration.submit_project_registration"
    );
    const {
        call: saveDraft,
        result: saveResult,
        error: saveError,
    } = useFrappePostCall(
        "rndopsapp.rndopsapp.doctype.project_registration.project_registration.save_project_draft",
    );
    const {
        call: saveEndorsementDraft,
        result: saveEndorsementResult,
        error: saveEndorsementError,
    } = useFrappePostCall(
        "rndopsapp.rndopsapp.doctype.project_registration.project_registration.save_endorsement_draft",
    );
    const { call: fetchPiDetails } = useFrappePostCall(
        commonAPI.getUserDetailsByEmail,
    );
    const { data: allFundingAgencies, mutate: mutateFundingAgencies } = useFrappeGetDocList("fundingagency_", {
        fields: [
            "name",
            "funding_agency_name",
            "funding_agency_initials",
            "funding_agency_type_1",
            "origin_of_funding_agency",
            "ministry_funding_agency",
            "fundingagency_address",
            "fundingagency_state",
            "fundingagency_postalcode",
            "fundingagency_country",
            "funding_agency_email",
            "funding_agency_contact_no",
            "gstin_of_funding_agency",
            "funding_agency_overhead",
            "funding_agency_id",
        ],
        limit: 0,
        revalidateOnFocus: false,
    } as any);

    // Keep a ref to allFundingAgencies so callbacks always see the latest data
    const allFundingAgenciesRef = useRef(allFundingAgencies);
    useEffect(() => {
        allFundingAgenciesRef.current = allFundingAgencies;
    }, [allFundingAgencies]);

    // Funding Agency Sheet state (must be after allFundingAgencies)
    const [showFundingAgencySheet, setShowFundingAgencySheet] = useState(false);
    const [newAgencyData, setNewAgencyData] = useState<Record<string, string>>({ fundingagency_country: "India" });
    const [isSavingAgency, setIsSavingAgency] = useState(false);
    const { call: insertDoc } = useFrappePostCall("frappe.client.insert");

    const duplicateAgency = useMemo(() => {
        const typedName = newAgencyData.funding_agency_name?.trim().toLowerCase();
        const typedInitials = newAgencyData.funding_agency_initials?.trim().toLowerCase();
        if (!allFundingAgencies) return null;
        return allFundingAgencies.find((a: any) => {
            const existingName = a.funding_agency_name?.trim().toLowerCase() ?? "";
            const existingInitials = a.funding_agency_initials?.trim().toLowerCase() ?? "";
            if (!existingName) return false;
            const existingPrefix = existingName.split(" - ")[0].trim();
            if (typedName && typedName.length >= 2) {
                if (existingName === typedName || existingPrefix === typedName || existingInitials === typedName) return true;
                if (typedName.length >= 3 && existingName.includes(typedName)) return true;
            }
            if (typedInitials && typedInitials.length >= 1 && existingInitials && existingInitials === typedInitials) return true;
            return false;
        }) || null;
    }, [newAgencyData.funding_agency_name, newAgencyData.funding_agency_initials, allFundingAgencies]);

    const handleAgencyFieldChange = (key: string, value: string) => {
        setNewAgencyData(prev => {
            const next = { ...prev, [key]: value };
            if (key === "funding_agency_type_1") {
                if (value !== "Others") next.specify_other_funding_agency_type = "";
                if (value !== "Government") { next.ministry_funding_agency = ""; next.specify_other_ministry = ""; }
            }
            if (key === "ministry_funding_agency" && value !== "Others") {
                next.specify_other_ministry = "";
            }
            if (key === "origin_of_funding_agency") {
                if (value === "International") {
                    next.gstin_of_funding_agency = "";
                    next.fundingagency_state = "";
                    next.fundingagency_country = "";
                }
                if (value === "National") {
                    next.fundingagency_country = "India";
                }
            }
            return next;
        });
    };

    const handleSaveFundingAgency = async () => {
        const d = newAgencyData;
        const errors: string[] = [];
        if (!d.funding_agency_name?.trim()) errors.push("Funding Agency Name is required.");
        if (d.origin_of_funding_agency === "National") {
            if (!d.fundingagency_state?.trim()) errors.push("State is required for National agencies.");
        }
        if (d.funding_agency_type_1 === "Others" && !d.specify_other_funding_agency_type?.trim()) {
            errors.push("Please specify the funding agency type.");
        }
        if (d.funding_agency_type_1 === "Government" && d.origin_of_funding_agency === "National" && !d.ministry_funding_agency?.trim()) {
            errors.push("Ministry / Department is required.");
        }
        if (d.ministry_funding_agency === "Others" && !d.specify_other_ministry?.trim()) {
            errors.push("Please specify the ministry.");
        }
        if (errors.length) { alert(errors.join("\n")); return; }
        if (duplicateAgency) return;
        setIsSavingAgency(true);
        try {
            await insertDoc({ doc: { doctype: "fundingagency_", ...newAgencyData } });
            setShowFundingAgencySheet(false);
            setNewAgencyData({ fundingagency_country: "India" });
            mutateFundingAgencies();
        } catch (err: any) {
            setErrorModal({
                open: true,
                title: "Failed to Save Funding Agency",
                message: parseFrappeError(err),
            });
        } finally {
            setIsSavingAgency(false);
        }
    };

    const { call: fetchBudgetHeads, result: budgetHeadsResult } =
        useFrappePostCall(
            "rndopsapp.rndopsapp.doctype.budget_head.budget_head.get_budget_head",
        );
    const { call: fetchDeptHead } = useFrappePostCall(
        "frappe.client.get_value",
    );
    const { call: updatePfmsFields } = useFrappePostCall(
        "rndopsapp.rndopsapp.doctype.project_registration.project_registration.update_project_fields",
    );

    // --- STABILIZED EVENT HANDLERS & RENDER FUNCTIONS ---
    const handleFileChange = useCallback(
        (fieldname: string, file: File | null) => {
            if (file) {
                const validationError = validateDocumentFile(file);
                if (validationError) {
                    alert(validationError);
                    return;
                }
            }
            setFormData((prev) => ({ ...prev, [fieldname]: file }));
        },
        [],
    );

    // --- BUSINESS LOGIC HELPERS ---

    const calculateConsultancy = useCallback((currentData: FormData) => {
        const category = currentData.consultancy_category;
        const gstRate = parseFloat(currentData.consultancy_gst_rate) || 18;
        const updates: Partial<FormData> = {};

        if (!category) return updates;

        // --- LOGIC FOR CATEGORY D (Technology Transfer) ---
        if (category.startsWith("Category D")) {
            // r2: round to 2dp for user-facing decimal fields (net CF, net OE)
            const r2 = (v: number) => Math.round(v * 100) / 100;

            // User inputs — keep as entered (may have decimals)
            const grandTotal = parseFloat(currentData.cat_d_grand_total_input) || 0;
            const cfInput = parseFloat(currentData.cat_d_consultancy_fee_input) || 0;

            // 1. project_cost_excl_gst = round(grand_total / (1 + gst_rate/100))  → integer
            const projectCostExclGst = Math.round(grandTotal / (1 + gstRate / 100));

            // 2. operational_expense = round(project_cost - consultancy_fee)  → integer, >= 0
            const operationalExpense = Math.max(0, Math.round(projectCostExclGst - cfInput));

            // 3. institute_share = round(consultancy_fee × 0.20)  → integer
            const instituteShare = Math.round(cfInput * 0.2);

            // 4. overhead_on_cf = round(consultancy_fee × 0.10)  → integer
            const overheadOnCf = Math.round(cfInput * 0.1);

            // 5. overhead_on_oe = round(operational_expense × 0.10)  → integer
            const overheadOnOe = Math.round(operationalExpense * 0.1);

            // 6. total_overhead = overhead_on_cf + overhead_on_oe  (both already integers)
            const totalOverhead = overheadOnCf + overheadOnOe;

            // 7. net_consultancy_fee = consultancy_fee - institute_share - overhead_on_cf
            //    IS and OH are integers so subtraction is clean; r2 kills any float dust
            const netConsultancyFee = r2(Math.max(0, cfInput - instituteShare - overheadOnCf));

            // 8. net_operational_expense = operational_expense - overhead_on_oe
            //    OE and OH are integers so result is clean
            const netOperationalExpense = Math.max(0, operationalExpense - overheadOnOe);

            // 9. gst_amount = round(grand_total - project_cost_excl_gst)  → integer, >= 0
            const gstAmount = Math.max(0, Math.round(grandTotal - projectCostExclGst));

            updates.cat_d_project_cost_excl_gst = projectCostExclGst;
            updates.operational_expense_input_inc_10_oh = operationalExpense;
            updates.cat_d_institute_share = instituteShare;
            updates.cat_d_total_overhead = totalOverhead;
            updates.cat_d_cf_base = netConsultancyFee;
            updates.cat_d_oe_base = netOperationalExpense;
            updates.cat_d_gst_amt = gstAmount;
            updates.cat_d_grand_total_calc = grandTotal;
        }
        // --- LOGIC FOR CATEGORY T (Routine) & E (Non-Routine) ---
        else {
            const te = parseFloat(currentData.cat_ef_total_amount) || 0; // Total Cost Excluding GST
            let honorariumRatio = 0;
            let instituteRatio = 0;

            if (
                category.includes("Routine") &&
                !category.includes("Non-Routine")
            ) {
                // Category T: 30% Honorarium, 70% Institute
                honorariumRatio = 0.3;
                instituteRatio = 0.7;
            } else if (category.includes("Non-Routine")) {
                // Category E: 70% Honorarium, 30% Institute
                honorariumRatio = 0.7;
                instituteRatio = 0.3;
            }

            const honorarium = Math.round(te * honorariumRatio);
            const instShare = Math.round(te * instituteRatio);

            const gstAmtEf = Math.round(te * (gstRate / 100));
            const grandTotalEf = te + gstAmtEf;

            updates.cat_ef_honorarium = honorarium;
            updates.cat_ef_institute_share = instShare;
            updates.cat_ef_gst = gstAmtEf;
            updates.cat_ef_grand_total = grandTotalEf;
        }
        return updates;
    }, []);

    const buildConsultancyBudgetRows = useCallback(
        (currentData: FormData, numYears: number) => {
            const category = currentData.consultancy_category;
            if (!category) return null;

            const n = Math.max(1, numYears);
            const makeRow = (head: string, amount: number) => ({
                head,
                years: Array.from({ length: n }, (_, i) =>
                    i === 0 ? amount : 0,
                ),
            });

            if (category.startsWith("Category D")) {
                const overhead =
                    (parseFloat(currentData.cat_d_institute_share) || 0) +
                    (parseFloat(currentData.cat_d_total_overhead) || 0);
                return [
                    makeRow("Overhead", overhead),
                    makeRow(
                        "Consultancy Fee",
                        parseFloat(currentData.cat_d_cf_base) || 0,
                    ),
                    makeRow(
                        "Operational",
                        parseFloat(currentData.cat_d_oe_base) || 0,
                    ),
                    makeRow("GST", parseFloat(currentData.cat_d_gst_amt) || 0),
                ];
            } else if (
                category.includes("Routine") &&
                !category.includes("Non-Routine")
            ) {
                return [
                    makeRow(
                        "Overhead",
                        parseFloat(currentData.cat_ef_institute_share) || 0,
                    ),
                    makeRow(
                        "Consultancy Fee",
                        parseFloat(currentData.cat_ef_honorarium) || 0,
                    ),
                    makeRow(
                        "GST",
                        parseFloat(currentData.cat_ef_gst) || 0,
                    ),
                ];
            } else if (category.includes("Non-Routine")) {
                return [
                    makeRow(
                        "Overhead",
                        parseFloat(currentData.cat_ef_institute_share) || 0,
                    ),
                    makeRow(
                        "Consultancy Fee",
                        parseFloat(currentData.cat_ef_honorarium) || 0,
                    ),
                    makeRow(
                        "GST",
                        parseFloat(currentData.cat_ef_gst) || 0,
                    ),
                ];
            }
            return null;
        },
        [],
    );

    const calculateParentTotals = useCallback((currentData: FormData) => {
        let total1st = 0,
            total2nd = 0,
            total3rd = 0,
            total4th = 0,
            total5th = 0;
        let grandTotal = 0;

        (currentData.proposed_budget_breakup || []).forEach((row: any) => {
            const years = row.years || [];
            total1st += parseFloat(years[0] || 0);
            total2nd += parseFloat(years[1] || 0);
            total3rd += parseFloat(years[2] || 0);
            total4th += parseFloat(years[3] || 0);
            total5th += parseFloat(years[4] || 0);
            grandTotal += (years as any[]).reduce(
                (a, b) => a + (parseFloat(b) || 0),
                0,
            );
        });

        return {
            total_first_year_budget: total1st,
            total_second_year_budget: total2nd,
            total_third_year_budget: total3rd,
            total_fourth_year_budget: total4th,
            total_fifth_year_budget: total5th,
            grand_total_proposal: grandTotal,
            total_budget_amount: grandTotal,
        };
    }, []);

    useEffect(() => {
        if (!isConsultancyProject) return;
        if (budgetYears.length !== 1) {
            setBudgetYears([1]);
        }
        setFormData((prev) => {
            const rows = prev.proposed_budget_breakup || [];
            if (!rows.some((row: any) => (row.years || []).length !== 1)) {
                return prev;
            }
            const nextData = {
                ...prev,
                proposed_budget_breakup: rows.map((row: any) => ({
                    ...row,
                    years: [Number((row.years || [])[0] || 0)],
                })),
            };
            return { ...nextData, ...calculateParentTotals(nextData) };
        });
    }, [isConsultancyProject, budgetYears.length, calculateParentTotals]);

    // Consultancy budget heads keep their Budget Head master names (Accounts maps them to ids);
    // only the label shown in the table changes per category.
    const consultancyHeadLabels = useMemo((): Record<string, string> => {
        if (!isConsultancyProject) return {};
        const category = formData.consultancy_category || "";
        if (category.startsWith("Category D")) return { Operational: "Operational Expense" };
        return {};
    }, [isConsultancyProject, formData.consultancy_category]);

    // Consultancy rows saved before GST had its own head used "Others" for the GST amount.
    useEffect(() => {
        if (!isConsultancyProject) return;
        const rows = formData.proposed_budget_breakup || [];
        if (!rows.some((row: any) => row.head === "Others")) return;
        setFormData((prev) => ({
            ...prev,
            proposed_budget_breakup: (prev.proposed_budget_breakup || []).map((row: any) =>
                row.head === "Others" ? { ...row, head: "GST" } : row,
            ),
        }));
    }, [isConsultancyProject, formData.proposed_budget_breakup]);

    const calculateEndDate = useCallback((currentData: FormData) => {
        const startDate = currentData.prj_start_date;
        const durationMonths =
            parseInt(currentData.project_duration_months) || 0;
        const durationDays = parseInt(currentData.project_duration_days) || 0;

        if (!startDate) return null;

        const date = new Date(startDate);
        let valid = false;

        if (durationMonths > 0) {
            date.setMonth(date.getMonth() + durationMonths);
            date.setDate(date.getDate() - 1); // Subtract 1 day
            valid = true;
        }
        if (durationDays > 0) {
            date.setDate(date.getDate() + durationDays);
            valid = true;
        }

        if (!valid) return null;
        return date.toISOString().split("T")[0];
    }, []);

    const controlYearFieldsVisibility = useCallback(
        (durationMonths: number) => {
            const years =
                durationMonths <= 12
                    ? 1
                    : durationMonths <= 24
                        ? 2
                        : durationMonths <= 36
                            ? 3
                            : durationMonths <= 48
                                ? 4
                                : 5;
            // Update fields visibility state
            setFields((prevFields) =>
                prevFields.map((field) => {
                    const totals = [
                        "total_first_year_budget",
                        "total_second_year_budget",
                        "total_third_year_budget",
                        "total_fourth_year_budget",
                        "total_fifth_year_budget",
                    ];
                    if (totals.includes(field.fieldname)) {
                        const yearIndex = totals.indexOf(field.fieldname);
                        return { ...field, hidden: yearIndex + 1 > years };
                    }
                    return field;
                }),
            );
            // Update budget table years
            setBudgetYears(Array.from({ length: years }, (_, i) => i + 1));
            // Resize budget rows if years reduced (optional, or just handle in render)
            // We'll update the rows in formData to ensure data consistency
            setFormData((prev) => {
                const updatedRows = (prev.proposed_budget_breakup || []).map(
                    (row) => {
                        const currentYears = row.years || [];
                        // Resize array
                        const newYears = Array(years)
                            .fill(0)
                            .map((_, i) => currentYears[i] || 0);
                        return { ...row, years: newYears };
                    },
                );
                // Recalculate totals with new years
                // We can call calculateParentTotals here but we need the function reference which is defined above.
                // Ideally we should use a separate effect or just return updates.
                // For simplicity, we just update the structure here.
                return {
                    ...prev,
                    proposed_budget_breakup: updatedRows,
                };
            });
        },
        [],
    );

    const updateApproverAndHead = useCallback(
        async (deptId: string) => {
            if (!deptId) return {};
            try {
                const r = await fetchDeptHead({
                    doctype: "Department_prornd",
                    fieldname: "dept_head",
                    name: deptId,
                });
                if (r?.message?.dept_head) {
                    return {
                        department_head: r.message.dept_head,
                        head_approver: r.message.dept_head,
                    };
                }
            } catch (e) {
            }
            return {};
        },
        [fetchDeptHead],
    );

    const handleFieldChangeWithSideEffects = useCallback(
        async (fieldname: string, value: any) => {
            // 1. Update the specific field first
            let updatedData = { ...formData, [fieldname]: value };

            // 2. Run Side Effects based on fieldname
            if (fieldname === "pi_webmail") {
                if (value) {
                    setIsFetchingPiDetails(true);
                    try {
                        const result = await fetchPiDetails({
                            user_email: value,
                        });
                        if (result?.message) {
                            const details = result.message;
                            let departmentLinkValue = "";
                            // Handle both old and new API response structures
                            const deptName =
                                details.department_name ||
                                details.department ||
                                details.applicant_department;

                            if (deptName) {
                                const normalize = (s: string) => s.trim().toLowerCase();
                                const deptOptions = linkOptions["applicant_department"] || [];
                                const matchedOption = deptOptions.find(
                                    (opt) =>
                                        normalize(opt.label) === normalize(deptName) ||
                                        normalize(opt.value) === normalize(deptName),
                                );
                                if (matchedOption) {
                                    departmentLinkValue = matchedOption.value;
                                } else {
                                    // No exact/case-insensitive match in the preloaded options
                                    // (e.g. PI's department record differs in casing/whitespace
                                    // from the Department list, or that department wasn't in the
                                    // initially loaded options). `deptName` is a display label,
                                    // not necessarily the Department_prornd record's `name`
                                    // (its actual Link value) — using it as-is fails backend
                                    // Link validation on save, so resolve the real record name
                                    // first and only fall back to leaving the field blank.
                                    try {
                                        const deptLookup = await fetchDeptHead({
                                            doctype: "Department_prornd",
                                            fieldname: "name",
                                            filters: { dept_name: ["like", deptName] },
                                        });
                                        const resolvedName = deptLookup?.message?.name;
                                        if (resolvedName) {
                                            departmentLinkValue = resolvedName;
                                            setLinkOptions((prev: any) => ({
                                                ...prev,
                                                applicant_department: [
                                                    ...(prev.applicant_department || []),
                                                    { value: resolvedName, label: deptName },
                                                ],
                                            }));
                                        }
                                    } catch (e) {
                                        // Department truly doesn't exist on record — leave blank
                                        // rather than submit an invalid Link value.
                                    }
                                }
                            }
                            updatedData = {
                                ...updatedData,
                                pi_userid: value,
                                pi_employee_id:
                                    details.employee_id ||
                                    details.pi_employee_id ||
                                    "",
                                principal_investigator_name:
                                    details.full_name ||
                                    details.principal_investigator_name ||
                                    "",
                                designation:
                                    details.designation_name ||
                                    details.designation ||
                                    "",
                                applicant_department: departmentLinkValue,
                            };
                            // Trigger Approver Update for Applicant Dept
                            const approverUpdates =
                                await updateApproverAndHead(
                                    departmentLinkValue,
                                );
                            updatedData = {
                                ...updatedData,
                                ...approverUpdates,
                            };
                        }
                    } catch (err) {
                    } finally {
                        setIsFetchingPiDetails(false);
                    }
                } else {
                    updatedData = {
                        ...updatedData,
                        pi_userid: "",
                        pi_employee_id: "",
                        principal_investigator_name: "",
                        designation: "",
                        applicant_department: "",
                    };
                }
            }

            if (fieldname === "funding_agen") {
                const agencies = allFundingAgenciesRef.current;
                if (value && agencies?.length) {
                    // Auto-fill from the selected Funding Agency immediately
                    const agency = (agencies as any[]).find(
                        (a: any) =>
                            String(a.name) === String(value) ||
                            a.funding_agency_name === value,
                    );
                    if (agency) {
                        updatedData = {
                            ...updatedData,
                            fund_agen_initials: agency.funding_agency_initials || "",
                            funding_agency_type: agency.funding_agency_type_1 || "",
                            origin_of_funding_agency: agency.origin_of_funding_agency || "",
                            funding_agency_ministry: agency.ministry_funding_agency || "",
                            address_country: agency.fundingagency_country || "",
                            address_state: agency.fundingagency_state || "",
                            address_street_village_locality: agency.fundingagency_address || "",
                            address_postal_code: agency.fundingagency_postalcode || "",
                            gstin_number: agency.gstin_of_funding_agency || "",
                            funding_agency_id: agency.funding_agency_id || "",
                        };
                    }
                } else if (!value) {
                    // Funding agency cleared — reset all dependent fields
                    updatedData = {
                        ...updatedData,
                        fund_agen_initials: "",
                        funding_agency_type: "",
                        origin_of_funding_agency: "",
                        funding_agency_ministry: "",
                        funding_agency_schemes: "",
                        address_street_village_locality: "",
                        address_state: "",
                        address_postal_code: "",
                        address_country: "",
                        gstin_number: "",
                        funding_agency_id: "",
                    };
                }
            }

            // Approver Logic for Implementation Dept Change
            if (fieldname === "implementation_department") {
                const approverUpdates = await updateApproverAndHead(value);
                updatedData = { ...updatedData, ...approverUpdates };
            }

            // 3. Consultancy Calculations
            if (
                [
                    "consultancy_category",
                    "consultancy_gst_rate",
                    "cat_d_grand_total_input",
                    "cat_d_consultancy_fee_input",
                    "cat_ef_total_amount",
                ].includes(fieldname)
            ) {
                // Validate CF input does not exceed 29.99% of project cost excl. GST
                if (
                    updatedData.consultancy_category?.startsWith("Category D") &&
                    fieldname === "cat_d_consultancy_fee_input"
                ) {
                    const gstR = parseFloat(updatedData.consultancy_gst_rate) || 18;
                    const gt = parseFloat(updatedData.cat_d_grand_total_input) || 0;
                    const projectCost = Math.round(gt / (1 + gstR / 100));
                    const maxCf = Math.floor(projectCost * 0.2999 * 100) / 100;
                    const enteredCf = parseFloat(updatedData.cat_d_consultancy_fee_input) || 0;
                    if (projectCost > 0 && enteredCf > maxCf) {
                        alert(
                            `Consultancy Fee cannot exceed 29.99% of Total Project Cost.\n\nMax allowed: ${maxCf.toLocaleString()} (29.99% of ${projectCost.toLocaleString()})`,
                        );
                        // Revert to previous valid value
                        updatedData = { ...updatedData, cat_d_consultancy_fee_input: formData.cat_d_consultancy_fee_input ?? "" };
                        setFormData(updatedData);
                        return;
                    }
                }
                const consultancyUpdates = calculateConsultancy(updatedData);
                updatedData = { ...updatedData, ...consultancyUpdates };

                // Auto-fill proposed budget rows from calculated consultancy amounts
                const budgetRows = buildConsultancyBudgetRows(updatedData, 1);
                if (budgetRows) {
                    updatedData = { ...updatedData, proposed_budget_breakup: budgetRows };
                    const totals = calculateParentTotals(updatedData);
                    updatedData = { ...updatedData, ...totals };
                }
            }

            // 4. Project Duration / End Date Logic
            if (
                [
                    "prj_start_date",
                    "project_duration_months",
                    "project_duration_days",
                    "project_type",
                ].includes(fieldname)
            ) {
                const newEndDate = calculateEndDate(updatedData);
                updatedData.prj_end_date = newEndDate || "";

                if (
                    updatedData.project_type === "Research" &&
                    updatedData.project_duration_months
                ) {
                    controlYearFieldsVisibility(
                        parseInt(updatedData.project_duration_months) || 0,
                    );
                } else if (
                    updatedData.project_type === "Consultancy"
                ) {
                    controlYearFieldsVisibility(1);
                    setBudgetYears([1]);
                    updatedData.proposed_budget_breakup = (
                        updatedData.proposed_budget_breakup || []
                    ).map((row: any) => ({
                        ...row,
                        years: [Number((row.years || [])[0] || 0)],
                    }));
                    updatedData = {
                        ...updatedData,
                        ...calculateParentTotals(updatedData),
                    };
                } else if (
                    updatedData.project_type === "Testing" &&
                    updatedData.project_duration_days
                ) {
                    const days =
                        parseInt(updatedData.project_duration_days) || 0;
                    controlYearFieldsVisibility(Math.ceil(days / 30));
                }
            }

            setFormData(updatedData);
        },
        [
            formData,
            fetchPiDetails,
            linkOptions,

            calculateConsultancy,
            buildConsultancyBudgetRows,
            calculateParentTotals,
            budgetYears,
            updateApproverAndHead,
            calculateEndDate,
            controlYearFieldsVisibility,
        ],
    );

    // ============================================================
    // EDITED BY MKY | 2026-04-14 14:52 IST
    // START OF EDIT — Quick Entry Handlers
    // ============================================================
    const handleOpenQuickEntry = useCallback((tableName: string, rowIndex: number, columnKey: string) => {
        setQuickEntryState({ isOpen: true, tableName, rowIndex, columnKey, pendingValue: "", isSubmitting: false });
    }, []);

    const handleQuickEntrySave = async () => {
        if (!quickEntryState || !quickEntryState.pendingValue.trim()) return;

        setQuickEntryState(prev => prev ? { ...prev, isSubmitting: true } : null);

        // ============================================================
        // EDITED BY MKY | 2026-04-14 15:35 IST
        // START OF EDIT — Handle duplicate designation alert + new entry creation
        // Backend now returns status="duplicate" when the designation already exists.
        // We alert the user and keep the modal open so they can change their input.
        // ============================================================
        try {
            const apiRes = await createCustomDesignation({
                designation_name: quickEntryState.pendingValue,
                designation_type: "Project Staff"
            });

            const result = apiRes?.message;

            if (result?.status === "duplicate") {
                // Alert the user and keep the modal open for correction
                alert(`⚠️ Designation already exists: "${result.message || result.designation_name}". Please choose it from the dropdown or enter a different name.`);
                setQuickEntryState(prev => prev ? { ...prev, isSubmitting: false } : null);
                return;
            }

            if (result?.status === "success") {
                const finalDesignation = result.designation_name;

                // Optimistically inject into dropdown options so it's immediately selectable
                setLinkOptions((prev: any) => {
                    const currentOpts = prev["designation_name"] || [];
                    if (!currentOpts.find((o: any) => String(o.value) === String(finalDesignation))) {
                        return {
                            ...prev,
                            "designation_name": [...currentOpts, { value: finalDesignation, label: finalDesignation }]
                        };
                    }
                    return prev;
                });

                // Apply the new designation to the paused table row
                handleTableRowChange(quickEntryState.tableName, quickEntryState.rowIndex, quickEntryState.columnKey, finalDesignation);
                setQuickEntryState(null); // Close modal
            } else {
                setErrorModal({
                    open: true,
                    title: "Failed to Create Designation",
                    message: result?.message
                        ? parseFrappeError({ message: result.message })
                        : "Failed to create custom designation.",
                });
                setQuickEntryState(prev => prev ? { ...prev, isSubmitting: false } : null);
            }
        } catch (e: any) {
            setErrorModal({
                open: true,
                title: "Failed to Create Designation",
                message: parseFrappeError(e),
            });
            setQuickEntryState(prev => prev ? { ...prev, isSubmitting: false } : null);
        }
        // END OF EDIT — MKY | 2026-04-14 15:35 IST
        // ============================================================
    };
    // END OF EDIT — MKY | 2026-04-14 14:52 IST
    // ============================================================


    const handleTableRowChange = useCallback(
        (
            tableName: string,
            rowIndex: number,
            fieldname: string,
            value: any,
        ) => {
            setFormData((prev) => {
                const t = [...(prev[tableName] || [])];
                t[rowIndex] = { ...t[rowIndex], [fieldname]: value };
                return { ...prev, [tableName]: t };
            });
        },
        [],
    );
    const handleEquipmentRowChange = useCallback(
        (
            tableName: string,
            rowIndex: number,
            fieldname: string,
            value: any,
        ) => {
            setFormData((prev) => {
                const t = [...(prev[tableName] || [])];
                t[rowIndex] = { ...t[rowIndex], [fieldname]: value };
                const qty =
                    parseFloat(
                        fieldname === "item_quantity"
                            ? value
                            : t[rowIndex].item_quantity,
                    ) || 0;
                const unitCost =
                    parseFloat(
                        fieldname === "equip_unit_cost"
                            ? value
                            : t[rowIndex].equip_unit_cost,
                    ) || 0;
                t[rowIndex].equip_total_unit_cost = (qty * unitCost).toFixed(2);
                return { ...prev, [tableName]: t };
            });
        },
        [],
    );
    const handleTableFileChange = useCallback(
        (
            tableName: string,
            rowIndex: number,
            fieldname: string,
            file: File | null,
        ) => {
            if (file) {
                const validationError = validateDocumentFile(file);
                if (validationError) {
                    alert(validationError);
                    return;
                }
            }
            setFormData((prev) => {
                const t = [...(prev[tableName] || [])];
                t[rowIndex] = { ...t[rowIndex], [fieldname]: file };
                return { ...prev, [tableName]: t };
            });
        },
        [],
    );
    const addTableRow = useCallback((tableName: string, newRow: object) => {
        const newId =
            Date.now().toString() + Math.random().toString(36).substring(2, 9);
        setFormData((prev) => ({
            ...prev,
            [tableName]: [...(prev[tableName] || []), { ...newRow, id: newId }],
        }));
    }, []);
    const deleteTableRow = useCallback(
        (tableName: string, rowIndex: number) => {
            setFormData((prev) => ({
                ...prev,
                [tableName]: (prev[tableName] || []).filter(
                    (_: any, i: number) => i !== rowIndex,
                ),
            }));
        },
        [],
    );

    const handleCollaboratorChange = useCallback(
        async (
            tableName: string,
            rowIndex: number,
            selectedUserEmail: string,
        ) => {
            const user = (linkOptions["pi_webmail"] || []).find(
                (c) => c.value === selectedUserEmail,
            );
            const prefix =
                tableName === "co_investigator_table" ? "copi" : "pi";
            let designation = user?.designation || "";
            let department = "";
            let address = "";
            let contact = "";
            if (selectedUserEmail) {
                try {
                    const result = await fetchPiDetails({
                        user_email: selectedUserEmail,
                    });
                    const details = result?.message;
                    if (!designation) {
                        designation =
                            details?.designation_name ||
                            details?.designation ||
                            "";
                    }
                    // Resolve to the Department_prornd record's actual name/dept_id (not a
                    // raw/displayed label) the same way the PI's own department is resolved
                    // in handleFieldChangeWithSideEffects — otherwise a value like a bare
                    // hash autoname can end up stored verbatim and never resolve to a
                    // readable name downstream (DepartmentName looks it up by name/dept_id).
                    const deptName =
                        details?.department_name ||
                        details?.department ||
                        details?.applicant_department ||
                        "";
                    if (deptName) {
                        const normalize = (s: string) => s.trim().toLowerCase();
                        const deptOptions = linkOptions["applicant_department"] || [];
                        const matchedOption = deptOptions.find(
                            (opt) =>
                                normalize(opt.label) === normalize(deptName) ||
                                normalize(opt.value) === normalize(deptName),
                        );
                        if (matchedOption) {
                            department = matchedOption.label;
                        } else {
                            try {
                                const deptLookup = await fetchDeptHead({
                                    doctype: "Department_prornd",
                                    fieldname: "dept_name",
                                    filters: { name: deptName },
                                });
                                department = deptLookup?.message?.dept_name || deptName;
                            } catch (e) {
                                department = deptName;
                            }
                        }
                    }
                    address =
                        details?.inst_name_address ||
                        details?.copi_address ||
                        details?.address ||
                        "";
                    contact =
                        details?.mobile_no ||
                        details?.copi_contact ||
                        details?.contact_number ||
                        details?.cell_phone_number ||
                        "";
                } catch (err) {
                }
            }
            setFormData((prev) => {
                const t = [...(prev[tableName] || [])];
                t[rowIndex] = {
                    ...t[rowIndex],
                    [`${prefix}_name`]: user?.label || "",
                    [`${prefix}_email`]: user?.value || "",
                    [`${prefix}_designation`]: designation,
                    [`${prefix}_department`]: department,
                    [`${prefix}_address`]: address,
                    [`${prefix}_contact`]: contact,
                };
                return { ...prev, [tableName]: t };
            });
        },
        [linkOptions, fetchPiDetails, fetchDeptHead],
    );

    const addBudgetRow = useCallback(
        () =>
            addTableRow("proposed_budget_breakup", {
                head: "",
                years: budgetYears.map(() => ""),
            }),
        [addTableRow, budgetYears],
    );
    const addBudgetYear = useCallback(() => {
        if (isConsultancyProject) {
            setBudgetYears([1]);
            return;
        }
        if (budgetYears.length < 5) {
            setBudgetYears((prev) => [...prev, prev.length + 1]);
            setFormData((prev) => ({
                ...prev,
                proposed_budget_breakup: (
                    prev.proposed_budget_breakup || []
                ).map((row) => ({ ...row, years: [...(row.years || []), ""] })),
            }));
        } else {
            alert("Maximum of 5 years allowed.");
        }
    }, [budgetYears, isConsultancyProject]);
    const deleteLastBudgetYear = useCallback(() => {
        if (budgetYears.length > 1) {
            setBudgetYears((prev) => prev.slice(0, -1));
            setFormData((prev) => ({
                ...prev,
                proposed_budget_breakup: (
                    prev.proposed_budget_breakup || []
                ).map((row) => ({
                    ...row,
                    years: (row.years || []).slice(0, -1),
                })),
            }));
        }
    }, [budgetYears]);
    const handleBudgetRowChange = useCallback(
        (
            rowIndex: number,
            fieldname: string,
            value: any,
            yearIndex?: number,
        ) => {
            setFormData((prev) => {
                const table = [...(prev.proposed_budget_breakup || [])];
                const row = { ...table[rowIndex] } as {
                    head: string;
                    years: (number | string)[];
                };

                if (fieldname === "years" && yearIndex !== undefined) {
                    const years = [...(row.years || [])];
                    years[yearIndex] = value;
                    row.years = years;
                } else if (fieldname === "head") {
                    row.head = value;
                }

                table[rowIndex] = row;
                const newData = { ...prev, proposed_budget_breakup: table };
                const totals = calculateParentTotals(newData);
                return { ...newData, ...totals };
            });
        },
        [],
    );

    const ALWAYS_HIDDEN_FIELDS = ["department_head", "head_approver"];

    // "Is money already recieved" — only for Consultancy Category E / T.
    const showMoneyReceived =
        formData.project_type === "Consultancy" &&
        /^Category [ET]\b/.test(formData.consultancy_category || "");

    useEffect(() => {
        if (!showMoneyReceived && Number(formData.money_recieved)) {
            setFormData((prev) => ({ ...prev, money_recieved: 0 }));
        }
    }, [showMoneyReceived, formData.money_recieved]);

    // Ticked: the Fund Sanction and Fund Received forms are filled in the Budget tab and
    // saved as drafts with the registration (backend: project_registration/quick_fund.py).
    const quickFundActive = showMoneyReceived && !!Number(formData.money_recieved);
    const quickFundSupported = fields.some((f) => f.fieldname === "money_recieved");
    const [quickFund, setQuickFund] = useState<QuickFundState>(emptyQuickFund);
    const quickFundLoadedFor = useRef<string | null>(null);
    const { data: quickFundDrafts } = useFrappeGetCall<{ message: any }>(
        "rndopsapp.rndopsapp.doctype.project_registration.quick_fund.get_quick_fund_drafts",
        { docname },
        docname && quickFundSupported ? `quick-fund-${docname}` : null,
    );
    useEffect(() => {
        if (!docname || !quickFundDrafts?.message || quickFundLoadedFor.current === docname) return;
        quickFundLoadedFor.current = docname;
        setQuickFund(quickFundFromDocs(quickFundDrafts.message, budgetYears.length));
    }, [quickFundDrafts, docname, budgetYears.length]);

    /** `quick_fund` argument for the save endpoints; {} removes any drafts when unticked. */
    const getQuickFundArg = async () =>
        quickFundSupported
            ? { quick_fund: JSON.stringify(quickFundActive ? await buildQuickFundPayload(quickFund) : {}) }
            : {};

    const CONSULTANCY_CALCULATED_FIELDS = new Set([
        "cat_d_project_cost_excl_gst",
        "operational_expense_input_inc_10_oh",
        "cat_d_cf_base",
        "cat_d_oe_base",
        "cat_d_total_overhead",
        "cat_d_institute_share",
        "cat_d_gst_amt",
        "cat_d_grand_total_calc",
    ]);

    const renderField = useCallback(
        (fieldname: string, labelOverride?: string) => {
            const field = fields.find((f) => f.fieldname === fieldname);
            if (!field) {
                if (!ALWAYS_HIDDEN_FIELDS.includes(fieldname)) {
                    // console.warn(`⚠️ Warning: Field '${fieldname}' expected for rendering but not found in API response.`);
                }
                return null;
            }

            if (ALWAYS_HIDDEN_FIELDS.includes(fieldname)) return null;

            // Evaluate depends_on for visibility
            let evalExpr = field.depends_on_eval;
            if (!evalExpr && field.depends_on) {
                evalExpr = field.depends_on;
            }

            if (evalExpr) {
                const isVisible = evaluateDependsOn(evalExpr, formData);
                if (!isVisible) return null;
            }

            // Evaluate dynamic mandatory and read_only states
            let isMandatory = field.mandatory;
            let isReadOnly = field.read_only;

            let mandatoryEval = field.mandatory_depends_on_eval;
            if (!mandatoryEval && field.mandatory_depends_on) {
                mandatoryEval = field.mandatory_depends_on;
            }
            if (mandatoryEval) {
                if (evaluateDependsOn(mandatoryEval, formData)) {
                    isMandatory = true;
                }
            }
            if (
                field.fieldname === "consultancy_category" &&
                formData.project_type === "Consultancy"
            ) {
                isMandatory = true;
            }

            let readOnlyEval = field.read_only_depends_on_eval;
            if (!readOnlyEval && field.read_only_depends_on) {
                readOnlyEval = field.read_only_depends_on;
            }
            if (readOnlyEval) {
                if (evaluateDependsOn(readOnlyEval, formData)) {
                    isReadOnly = true;
                }
            }

            // If form is in view mode, all fields are read-only
            if (!isEditMode) isReadOnly = true;

            // Fields auto-filled from selected Funding Agency are always read-only
            if (AGENCY_READONLY_FIELDS.has(fieldname) && formData.funding_agen) {
                isReadOnly = true;
            }

            // Consultancy calculated fields are always read-only
            if (CONSULTANCY_CALCULATED_FIELDS.has(fieldname)) {
                isReadOnly = true;
            }

            const effectiveField = {
                ...field,
                mandatory: isMandatory,
                read_only: isReadOnly,
                ...(labelOverride ? { label: labelOverride } : {}),
                ...(!field.description && FIELD_HELP[fieldname] ? { helpText: FIELD_HELP[fieldname] } : {}),
            };
            const options =
                linkOptions[field.options as string] || linkOptions[fieldname];

            return (
                <MemoizedFormField
                    key={field.fieldname}
                    field={effectiveField}
                    value={formData[fieldname]}
                    options={options}
                    onChange={handleFieldChangeWithSideEffects}
                    onFileChange={handleFileChange}
                />
            );
        },
        [
            fields,
            formData,
            linkOptions,
            handleFieldChangeWithSideEffects,
            handleFileChange,
            isEditMode,
        ],
    );

    const renderFields = (fieldnames: string[]) =>
        fieldnames.map((fn) => renderField(fn));

    // Re-runs the pi_webmail fetch that populates Name, Employee ID, Designation
    // and Department — used when one of those fields didn't get auto-filled.
    const refetchPiDetails = useCallback(() => {
        const webmail = formData.pi_webmail || currentUser;
        if (webmail) {
            handleFieldChangeWithSideEffects("pi_webmail", webmail);
        }
    }, [formData.pi_webmail, currentUser, handleFieldChangeWithSideEffects]);

    // Wraps a PI field with a small refresh icon and, when it has no value yet,
    // a placeholder nudging the user to refetch it.
    const renderPiField = (fieldname: string) => {
        const field = renderField(fieldname);
        if (!field) return null;
        const isEmpty = !formData[fieldname];
        return (
            <div key={fieldname} className="relative">
                {field}
                {isEditMode && (
                    <button
                        type="button"
                        title="Refetch from PI webmail"
                        disabled={isFetchingPiDetails}
                        onClick={refetchPiDetails}
                        className="absolute right-0 top-0 rounded p-0.5 text-[var(--psd-primary)] transition-colors hover:bg-[var(--psd-primary)]/10 disabled:opacity-40 dark:text-[#93C5FD]"
                    >
                        <RefreshCw
                            className={cn(
                                "h-3 w-3",
                                isFetchingPiDetails && "animate-spin",
                            )}
                        />
                    </button>
                )}
                {isEmpty && !isFetchingPiDetails && (
                    <p className="mt-1 text-[11px] italic text-amber-600 dark:text-amber-400">
                        Not filled in — click the refresh icon above to fetch it.
                    </p>
                )}
            </div>
        );
    };

    const fileToBase64 = (
        file: File,
    ): Promise<{ filename: string; content: string }> =>
        new Promise((res, rej) => {
            const r = new FileReader();
            r.readAsDataURL(file);
            r.onload = () =>
                res({ filename: file.name, content: r.result as string });
            r.onerror = (e) => rej(e);
        });

    /**
     * Prepares form data for API submission.
     * Returns { doc_data, files } where files is an array of base64-encoded file objects.
     */
    const prepareDataWithFiles = async (): Promise<{
        doc_data: Record<string, any>;
        files: { filename: string; content: string }[];
    }> => {
        // Re-run consultancy calculations so saved values are always up-to-date
        const recalculated = calculateConsultancy(formData);
        const data: Record<string, any> = JSON.parse(
            JSON.stringify({ ...formData, ...recalculated }),
        );
        const filesArray: { filename: string; content: string }[] = [];

        if (docname) data.name = docname;

        // Remove frappe standard fields that cause "Document modified" conflicts
        delete data.modified;
        delete data.creation;
        delete data.modified_by;
        delete data.owner;
        delete data.docstatus;

        for (const k in formData) {
            const v = formData[k];
            if (v instanceof File) {
                const fileData = await fileToBase64(v);
                filesArray.push(fileData);
                data[k] = v.name; // Store filename in doc_data
            } else if (Array.isArray(v)) {
                for (let i = 0; i < v.length; i++) {
                    for (const rk in v[i]) {
                        if (v[i][rk] instanceof File) {
                            const fileData = await fileToBase64(v[i][rk]);
                            filesArray.push(fileData);
                            data[k][i][rk] = v[i][rk].name; // Store filename
                        }
                    }
                }
            }
        }
        return { doc_data: data, files: filesArray };
    };

    const validateMandatoryFields = (): string[] => {
        const errors: string[] = [];

        // --- Top-level fields ---
        for (const field of fields) {
            if (field.hidden) continue;
            // Mentor is only rendered (and thus only mandatory) for eligible roles
            if (field.fieldname === "mentor_user_id" && !isMentorEligible) continue;
            if (
                field.depends_on_eval &&
                !evaluateDependsOn(field.depends_on_eval, formData)
            )
                continue;
            let isMandatory = field.mandatory;
            if (!isMandatory && field.mandatory_depends_on_eval) {
                isMandatory = evaluateDependsOn(
                    field.mandatory_depends_on_eval,
                    formData,
                );
            }
            if (!isMandatory) continue;
            if (field.fieldtype === "Table") continue;
            const value = formData[field.fieldname];
            const isEmpty =
                value === null || value === undefined || value === "";
            if (isEmpty) errors.push(field.label || field.fieldname);
        }

        if (
            formData.project_type === "Consultancy" &&
            (!formData.consultancy_category ||
                String(formData.consultancy_category).trim() === "")
        ) {
            errors.push("Consultancy Category");
        }

        // --- Consultancy Category D: CF gross must be <= 30% of project cost excl. GST ---
        if (formData.consultancy_category?.startsWith("Category D")) {
            const cfInput = parseFloat(formData.cat_d_consultancy_fee_input) || 0;
            const projectCost = parseFloat(formData.cat_d_project_cost_excl_gst) || 0;
            const limit = Math.round(projectCost * 0.3);
            if (projectCost > 0 && cfInput > limit) {
                errors.push(
                    `Consultancy Fee (₹${cfInput.toLocaleString()}) exceeds 30% of Project Cost Excl. GST — max allowed: ₹${limit.toLocaleString()}`,
                );
            }
        }

        // --- Budget breakup: validate rows only if any rows exist ---
        const budgetRows: any[] = formData.proposed_budget_breakup || [];
        budgetRows.forEach((row, i) => {
            if (!row.head)
                errors.push(
                    `Budget Breakup Row ${i + 1}: Budget Head is required`,
                );
        });

        // --- Additional PI table (only when toggle is "Yes") ---
        if (formData.is_additional_pi === "Yes") {
            const rows: any[] = formData.additional_pi_table || [];
            if (rows.length === 0) {
                errors.push("Additional PI (at least one row required)");
            } else {
                rows.forEach((row, i) => {
                    if (!row.pi_name)
                        errors.push(
                            `Additional PI Row ${i + 1}: Name is required`,
                        );
                });
            }
        }

        // --- Co-Investigator table (only when toggle is "Yes") ---
        if (formData.has_co_pi === "Yes") {
            const rows: any[] = formData.co_investigator_table || [];
            if (rows.length === 0) {
                errors.push("Co-Investigator (at least one row required)");
            } else {
                rows.forEach((row, i) => {
                    if (!row.copi_name)
                        errors.push(`Co-PI Row ${i + 1}: Name is required`);
                });
            }
        }

        // --- Equipment details (only when checkbox is on) ---
        const equipOn =
            formData.equipment_checkbox === true ||
            formData.equipment_checkbox === 1 ||
            formData.equipment_checkbox === "1";
        if (equipOn) {
            const rows: any[] = formData.proposed_equipment_details || [];
            if (rows.length === 0) {
                errors.push("Equipment Details (at least one row required)");
            } else {
                rows.forEach((row, i) => {
                    if (!row.item_name)
                        errors.push(
                            `Equipment Row ${i + 1}: Item Name is required`,
                        );
                });
            }
        }

        // --- Manpower details (only when checkbox is on) ---
        const manpowerOn =
            formData.manpower_checkbox === true ||
            formData.manpower_checkbox === 1 ||
            formData.manpower_checkbox === "1";
        if (manpowerOn) {
            const rows: any[] = formData.proposed_manpower_details || [];
            if (rows.length === 0) {
                errors.push("Manpower Details (at least one row required)");
            } else {
                rows.forEach((row, i) => {
                    if (!row.designation_name)
                        errors.push(
                            `Manpower Row ${i + 1}: Position is required`,
                        );
                });
            }
        }

        // --- Mentor (mandatory for Independent Researchers / Inspired Faculty) ---
        if (isMentorEligible && !formData.mentor_user_id) {
            errors.push("Mentor");
        }

        return errors;
    };

    const handleSubmit = async (e?: React.FormEvent) => {
        if (e) e.preventDefault();
        if (isSubmitting || isSavingDraft) return;
        const errors = [
            ...validateMandatoryFields(),
            ...(quickFundActive ? validateQuickFund(quickFund) : []),
        ];
        if (errors.length > 0) {
            setValidationErrors(errors);
            return;
        }
        setIsSubmitting(true);
        try {
            const { doc_data, files } = await prepareDataWithFiles();
            await submitForm({ docname, doc: doc_data, files, ...(await getQuickFundArg()) });
        } catch (err: any) {
            setErrorModal({
                open: true,
                title: "Submission Failed",
                message: parseFrappeError(err),
            });
            setIsSubmitting(false);
        }
    };

    const savePageHtmlToIndexedDB = (key: string, html: string): Promise<void> => {
        return new Promise((resolve, reject) => {
            const request = indexedDB.open("ProjectDraftDB", 1);
            request.onupgradeneeded = (event) => {
                const db = (event.target as IDBOpenDBRequest).result;
                if (!db.objectStoreNames.contains("pageHtml")) {
                    db.createObjectStore("pageHtml", { keyPath: "docname" });
                }
            };
            request.onsuccess = (event) => {
                const db = (event.target as IDBOpenDBRequest).result;
                const tx = db.transaction("pageHtml", "readwrite");
                const store = tx.objectStore("pageHtml");
                store.put({ docname: key, html, savedAt: new Date().toISOString() });
                tx.oncomplete = () => { db.close(); resolve(); };
                tx.onerror = () => { db.close(); reject(tx.error); };
            };
            request.onerror = () => reject(request.error);
        });
    };

    const handleSaveDraft = async () => {
        if (isSavingDraft || isSubmitting) {
            return;
        }
        const errors = validateMandatoryFields();
        if (errors.length > 0) {
            setValidationErrors(errors);
            return;
        }
        setIsSavingDraft(true);
        try {
            const { doc_data, files } = await prepareDataWithFiles();

            // Generate endorsement HTML content (same as save_endorsement_draft)
            const budgetTotal = (formData.proposed_budget_breakup || []).reduce(
                (acc: number, row: any) =>
                    acc +
                    (row.years || []).reduce(
                        (sum: number, val: any) => sum + Number(val || 0),
                        0,
                    ),
                0,
            );


            const isConsultancy = formData.project_type === "Consultancy";

            const savedBodyHtml = isConsultancy
                ? null
                : await getEndorsementDraft(
                    endorsementSessionId,
                    currentUser || "guest",
                );

            // Endorsement is optional for now — allow saving even if endorsement body is empty

            const endorsementHtml = (isConsultancy || !savedBodyHtml || savedBodyHtml.trim() === "") ? null : getEndorsementHtml({
                proposalId: docname || "IITG-",
                piName: formData.principal_investigator_name,
                piDesignation: formData.designation,
                piDepartment: formData.applicant_department,
                coPiName: formData.co_investigator_table?.[0]?.copi_name || "",
                coPiDesignation:
                    formData.co_investigator_table?.[0]?.copi_designation || "",
                coPiDepartment:
                    formData.co_investigator_table?.[0]?.copi_department || "",
                projectTitle: formData.project_title,
                fundingAgency: formData.funding_agen,
                duration:
                    formData.project_type === "Consultancy"
                        ? `${formData.project_duration_days} days`
                        : `${formData.project_duration_months} months`,
                totalCost: String(budgetTotal),
                bodyHtml: savedBodyHtml || undefined,
            });

            // Debug logging

            const payload = {
                docname,
                doc_data: JSON.stringify(doc_data),
                files: files.length > 0 ? files : null,
                html_content: endorsementHtml,
                ...(await getQuickFundArg()),
            };


            await saveDraft(payload);

            // Save full page HTML to IndexedDB
            await savePageHtmlToIndexedDB(
                docname || "new",
                document.documentElement.outerHTML,
            );
        } catch (err: any) {
            setErrorModal({
                open: true,
                title: "Draft Save Failed",
                message: parseFrappeError(err),
            });
            setIsSavingDraft(false);
        }
    };

    const handleConfirmSubmitInstead = async () => {
        setShowSubmitInsteadModal(false);
        if (isSubmitting || isSavingDraft) return;
        const errors = [
            ...validateMandatoryFields(),
            ...(quickFundActive ? validateQuickFund(quickFund) : []),
        ];
        if (errors.length > 0) {
            setValidationErrors(errors);
            return;
        }
        setIsSubmitting(true);
        try {
            const { doc_data, files } = await prepareDataWithFiles();
            await submitForm({ docname, doc: doc_data, files, ...(await getQuickFundArg()) });
        } catch (err: any) {
            setErrorModal({
                open: true,
                title: "Submission Failed",
                message: parseFrappeError(err),
            });
            setIsSubmitting(false);
        }
    };

    // --- DATA FETCHING & INITIALIZATION ---
    useEffect(() => {
        fetchFormData({ docname: docname || undefined });
        fetchBudgetHeads({});
    }, [fetchFormData, fetchBudgetHeads, docname]);

    useEffect(() => {
        if (budgetHeadsResult) {
            const options = budgetHeadsResult.message.map((item: any) => ({
                value: item.budget_head,
                label: item.budget_head,
            }));
            setBudgetHeadOptions(options);
        }
    }, [budgetHeadsResult]);

    useEffect(() => {
        if (formDataResult?.message?.fields) {
            const {
                fields: apiFields,
                link_options,
                prefill_data,
            } = formDataResult.message;

            const modifiedFields = apiFields.map((field: Field) => {
                if (
                    field.fieldname === "involves_international_travel" ||
                    field.fieldname === "project_duration_months" ||
                    field.fieldname === "project_duration_days"
                ) {
                    return {
                        ...field,
                        mandatory: false,
                        mandatory_depends_on: "",
                        mandatory_depends_on_eval: "",
                        depends_on: "",
                        depends_on_eval: ""
                    };
                }
                if (field.fieldname === "money_recieved") {
                    // Hidden in the DocType; visibility is controlled by showMoneyReceived instead.
                    return { ...field, hidden: false };
                }
                if (field.fieldname === "project_type") {
                    // DPF/PDF projects are minted by the backend for overhead funds only —
                    // never selectable when a user manually registers a new project.
                    return {
                        ...field,
                        options: (field.options || "")
                            .split("\n")
                            .filter((opt) => opt !== "DPF" && opt !== "PDF")
                            .join("\n"),
                    };
                }
                return field;
            });

            setFields(modifiedFields);
            setLinkOptions(link_options || {});

            const initialFormData: Record<string, any> = { ...prefill_data };
            apiFields.forEach((field: Field) => {
                if (initialFormData[field.fieldname] === undefined) {
                    initialFormData[field.fieldname] = field.default ?? "";
                }
            });

            // Make Equipment and Manpower default unselect as requested
            initialFormData.equipment_checkbox = 0;
            initialFormData.manpower_checkbox = 0;

            // Explicitly unset select defaults to prevent auto-expanding sections
            if (!initialFormData.name) {
                initialFormData.needs_committee_clearance = "";
                initialFormData.is_additional_pi = "";
                initialFormData.has_co_pi = "";
            }

            // Merge: prefill_data provides defaults, but any data already set by
            // existingDoc useEffect takes priority (prev wins over initialFormData)
            setFormData((prev) => ({ ...initialFormData, ...prev }));
            setLoading(false);

            // Only auto-fill PI details for new docs — on edit, existingDoc already has all PI fields.
            // Calling handleFieldChangeWithSideEffects when docname is set would overwrite
            // existingDoc data because it captures stale formData={} in its closure.
            if (!docname) {
                if (prefill_data?.pi_webmail) {
                    handleFieldChangeWithSideEffects(
                        "pi_webmail",
                        prefill_data.pi_webmail,
                    );
                } else if (currentUser) {
                    handleFieldChangeWithSideEffects("pi_webmail", currentUser);
                }
            }
        }
        if (formDataError) {
            alert("Error fetching form data.");
            setLoading(false);
        }
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [formDataResult, formDataError, currentUser]);

    // Default the Mentor field to the applicant's assigned mentor on new registrations,
    // unless the applicant has already picked someone else.
    useEffect(() => {
        if (!docname && isMentorEligible && assignedMentor && !formData.mentor_user_id) {
            setFormData((prev) => ({ ...prev, mentor_user_id: assignedMentor }));
        }
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [docname, isMentorEligible, assignedMentor]);

    // Override funding_agen options with the full unbounded list from Frappe
    useEffect(() => {
        if (allFundingAgencies && allFundingAgencies.length > 0) {
            const agencyOptions = allFundingAgencies.map((a: any) => ({
                value: a.name,
                label: a.funding_agency_name || a.name,
            }));
            // Store under both the doctype key ("fundingagency_") and the fieldname key
            // so the renderField lookup (linkOptions[field.options] || linkOptions[fieldname]) finds it
            setLinkOptions((prev) => ({
                ...prev,
                "fundingagency_": agencyOptions,
                funding_agen: agencyOptions,
            }));
        }
    }, [allFundingAgencies]);

    // Fields that are auto-filled from the selected Funding Agency (kept read-only)
    const AGENCY_READONLY_FIELDS = new Set([
        "fund_agen_initials",
        "funding_agency_type",
        "origin_of_funding_agency",
        "address_country",
        "address_state",
        "address_street_village_locality",
        "address_postal_code",
        "gstin_number",
        "funding_agency_id",
    ]);

    // Auto-fill agency fields whenever funding_agen or the agencies list changes
    // (fallback for existing docs that load with a pre-set agency)
    useEffect(() => {
        const agencyId = formData.funding_agen;
        if (!agencyId || !allFundingAgencies?.length) return;

        const agency = (allFundingAgencies as any[]).find(
            (a: any) =>
                String(a.name) === String(agencyId) ||
                a.funding_agency_name === agencyId,
        );

        if (!agency) return;

        setFormData((prev) => ({
            ...prev,
            fund_agen_initials: agency.funding_agency_initials || "",
            funding_agency_type: agency.funding_agency_type_1 || "",
            origin_of_funding_agency: agency.origin_of_funding_agency || "",
            funding_agency_ministry: agency.ministry_funding_agency || "",
            address_country: agency.fundingagency_country || "",
            address_state: agency.fundingagency_state || "",
            address_street_village_locality: agency.fundingagency_address || "",
            address_postal_code: agency.fundingagency_postalcode || "",
            gstin_number: agency.gstin_of_funding_agency || "",
            funding_agency_id: agency.funding_agency_id || "",
        }));
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [formData.funding_agen, allFundingAgencies]);

    // --- SIDE EFFECTS for dependent API calls ---
    useEffect(() => {
        if (existingDoc) {
            const mappedDoc = { ...existingDoc };

            // Map proposed_budget_breakup to include the years array and head
            // Try all known Frappe field name conventions for year values
            const getYearVal = (row: any, idx: number) => {
                const names = [
                    [
                        `first_year_budget`,
                        `first_year`,
                        `year_1`,
                        `amount_1`,
                        `year1`,
                        `yr_1`,
                    ],
                    [
                        `second_year_budget`,
                        `second_year`,
                        `year_2`,
                        `amount_2`,
                        `year2`,
                        `yr_2`,
                    ],
                    [
                        `third_year_budget`,
                        `third_year`,
                        `year_3`,
                        `amount_3`,
                        `year3`,
                        `yr_3`,
                    ],
                    [
                        `fourth_year_budget`,
                        `fourth_year`,
                        `year_4`,
                        `amount_4`,
                        `year4`,
                        `yr_4`,
                    ],
                    [
                        `fifth_year_budget`,
                        `fifth_year`,
                        `year_5`,
                        `amount_5`,
                        `year5`,
                        `yr_5`,
                    ],
                ];
                for (const key of names[idx] || []) {
                    if (
                        row[key] !== undefined &&
                        row[key] !== null &&
                        row[key] !== ""
                    )
                        return row[key];
                }
                return 0;
            };

            if (
                mappedDoc.proposed_budget_breakup &&
                Array.isArray(mappedDoc.proposed_budget_breakup)
            ) {
                mappedDoc.proposed_budget_breakup =
                    mappedDoc.proposed_budget_breakup.map((row: any) => ({
                        ...row,
                        head:
                            row.budget_head ||
                            row.account_head ||
                            row.head ||
                            "",
                        years: [0, 1, 2, 3, 4].map((i) => getYearVal(row, i)),
                    }));
            }

            setFormData((prev) => ({ ...prev, ...mappedDoc }));
            setLoading(false);

            // Determine number of budget year columns
            const pType = existingDoc.project_type;
            let durationMonthsToParse = 0;
            if (pType === "Research") {
                durationMonthsToParse =
                    parseInt(existingDoc.project_duration_months) || 0;
            } else if (pType === "Consultancy") {
                durationMonthsToParse = 1;
                if (mappedDoc.proposed_budget_breakup?.length > 0) {
                    mappedDoc.proposed_budget_breakup =
                        mappedDoc.proposed_budget_breakup.map((row: any) => ({
                            ...row,
                            years: [Number((row.years || [])[0] || 0)],
                        }));
                    setFormData((prev) => ({
                        ...prev,
                        ...mappedDoc,
                        ...calculateParentTotals(mappedDoc),
                    }));
                }
            } else if (pType === "Testing") {
                const days = parseInt(existingDoc.project_duration_days) || 0;
                durationMonthsToParse = Math.ceil(days / 30);
            }

            let yearCount =
                durationMonthsToParse > 0
                    ? durationMonthsToParse <= 12
                        ? 1
                        : durationMonthsToParse <= 24
                            ? 2
                            : durationMonthsToParse <= 36
                                ? 3
                                : durationMonthsToParse <= 48
                                    ? 4
                                    : 5
                    : 0;

            // Fallback: derive from how many year columns have data in the rows
            if (
                yearCount === 0 &&
                mappedDoc.proposed_budget_breakup?.length > 0
            ) {
                const firstRow = mappedDoc.proposed_budget_breakup[0];
                for (let i = 4; i >= 0; i--) {
                    if (Number(firstRow.years?.[i]) > 0) {
                        yearCount = i + 1;
                        break;
                    }
                }
                if (yearCount === 0) yearCount = 1;
            }

            if (yearCount > 0) {
                setBudgetYears(
                    Array.from({ length: yearCount }, (_, i) => i + 1),
                );
                setFields((prevFields) =>
                    prevFields.map((field) => {
                        const totals = [
                            "total_first_year_budget",
                            "total_second_year_budget",
                            "total_third_year_budget",
                            "total_fourth_year_budget",
                            "total_fifth_year_budget",
                        ];
                        if (totals.includes(field.fieldname)) {
                            return {
                                ...field,
                                hidden:
                                    totals.indexOf(field.fieldname) + 1 >
                                    yearCount,
                            };
                        }
                        return field;
                    }),
                );
            }
        }
    }, [existingDoc]);


    useEffect(() => {
        if (submitResult) {
            const savedDocname = submitResult.message.docname;
            setDocname(savedDocname);
            navigate(`/project-details/${savedDocname}`);
        }
        if (submitError) {
            setErrorModal({
                open: true,
                title: "Submission Failed",
                message: parseFrappeError(submitError),
            });
        }
        setIsSubmitting(false);
    }, [submitResult, submitError]);
    useEffect(() => {
        if (saveResult) {
            const savedDocname = saveResult.message.docname;
            setDocname(savedDocname);
            setShowPreviewModal(true);
        }
        if (saveError) {
            setErrorModal({
                open: true,
                title: "Draft Save Failed",
                message: parseFrappeError(saveError),
            });
        }
        setIsSavingDraft(false);
    }, [saveResult, saveError]);
    useEffect(() => {
        if (saveEndorsementResult) {
            alert(`Endorsement Submitted!

Endorsement is optional. You may continue completing Project Registration while the endorsement is under review.`);
            navigate("/projects-view");
        }
        if (saveEndorsementError) {
            setErrorModal({
                open: true,
                title: "Endorsement Save Failed",
                message: parseFrappeError(saveEndorsementError),
            });
        }
    }, [saveEndorsementResult, saveEndorsementError]);

    // Local (this browser) autosave of an unfinished new registration. Read-only on the form; see useLocalProjectDraft.
    const localDraft = useLocalProjectDraft({
        tempId: pathTempId,
        docname,
        user: currentUser,
        resumeRequested: new URLSearchParams(location.search).get("resume") === "1",
        formData,
        setFormData,
        budgetYears,
        setBudgetYears,
        activeTab,
        setActiveTab,
        setEntryStep,
        formReady: !loading && fields.length > 0,
        isEditMode,
        serverSaved: !!(saveResult || submitResult),
        restoreYears: controlYearFieldsVisibility,
    });
    const [showDraftChooser, setShowDraftChooser] = useState(false);
    const startRegistration = async () => {
        const saved = currentUser && !docname ? await listLocalDrafts(currentUser) : [];
        // Skip drafts that are this very form (already open); only offer other unfinished ones
        if (saved.some((d) => d.id !== pathTempId)) setShowDraftChooser(true);
        else setEntryStep("form");
    };
    const restoreDialog = (
        <LocalDraftRestoreDialog
            draft={localDraft.mode === "pending" ? localDraft.found : null}
            onRestore={localDraft.accept}
            onDiscard={localDraft.discard}
        />
    );

    // --- RENDER LOGIC ---
    if (entryStep === "instructions") {
        const pipelineSteps = [
            {
                title: "Optional Endorsement",
                Icon: FileBadge,
                body: "Generate this certificate only when the project or office process needs endorsement. It is not compulsory for every registration.",
            },
            {
                title: "Project Registration",
                Icon: FileText,
                body: "Fill project details, PI/Co-PI details, budget, clearance, and available sanction/fund information.",
            },
            {
                title: "Submit for Approval",
                Icon: CheckCircle2,
                body: "Use Save As Draft while incomplete. Use Submit when the form is ready for workflow approval.",
            },
            {
                title: "Approval Workflow",
                Icon: Users,
                body: "The registration moves through the configured project workflow such as Staff, HoS, Dean, or other approvers.",
            },
            {
                title: "Fund Sanction",
                Icon: Landmark,
                body: "After Project Registration is approved, add sanction letter number, date, sanctioned amount, budget breakup, and files.",
            },
            {
                title: "Fund Received",
                Icon: ReceiptIndianRupee,
                body: "After sanction, record the received amount or installment against the project and sanction reference.",
            },
        ];

        return (
            <div className="psd-root flex-1 w-full min-h-screen">
                {restoreDialog}
                <LocalDraftChooser open={showDraftChooser} onClose={() => setShowDraftChooser(false)} onStartFresh={() => setEntryStep("form")} />
                <div className="w-full px-0 py-0 mx-auto">
                    {/* Page header */}
                    <header className="psd-hero relative mb-3 flex items-center justify-between gap-3 overflow-hidden rounded-lg border-[2.5px] border-transparent [background:linear-gradient(var(--psd-surface),var(--psd-surface))_padding-box,linear-gradient(135deg,#6842D9,#4775E8,#0DA875,#F59E0B,#F47721)_border-box] px-3 py-2">
                        <div className="relative z-10 flex min-w-0 items-center gap-2.5">
                            <button
                                type="button"
                                onClick={() => navigate(-1)}
                                aria-label="Go back"
                                className="psd-focus grid size-8 shrink-0 place-items-center rounded-lg border border-[var(--psd-border)] bg-[var(--psd-surface)] text-[var(--psd-body)] transition-colors hover:border-[var(--psd-primary)] hover:text-[var(--psd-primary)]"
                            >
                                <ArrowLeft className="h-4 w-4" />
                            </button>
                            <div className="min-w-0">
                                <div className="text-[10px] font-bold uppercase leading-none tracking-[0.16em] text-[var(--psd-body)]">New project</div>
                                <h1 className="mt-0.5 text-[17px] font-bold leading-tight tracking-[-0.01em] text-[var(--psd-heading)]">Project Registration Guide</h1>
                            </div>
                        </div>
                        <div className="relative z-10 flex items-center gap-3">
                            <p className="hidden text-xs text-[var(--psd-body)] sm:block">Understand the process before you begin</p>
                            <LocalDraftsButton />
                        </div>
                    </header>

                    <div className="space-y-4">

                        {/* TOP ROW — two columns */}
                        <div className="grid grid-cols-1 lg:grid-cols-3 gap-3 items-start">

                        {/* LEFT COLUMN — fill the form */}
                        <div className="lg:col-span-2 grid grid-cols-1 xl:grid-cols-2 gap-3 items-start">

                            {/* STEP A: Fill the form */}
                            <div className="psd-card overflow-hidden">
                                <div className="border-b border-l-[3px] border-b-[var(--psd-border)] border-l-[var(--psd-accent)] bg-[#FFF8F1] dark:bg-zinc-800/60 px-3.5 py-2 flex items-center gap-2">
                                    <span className="flex h-7 w-7 items-center justify-center rounded-full bg-[var(--psd-primary)] text-white text-[11px] font-extrabold shadow-sm">A</span>
                                    <div>
                                        <p className="text-[12px] font-extrabold text-[var(--psd-heading)] leading-tight">Fill the Registration Form</p>
                                        <p className="text-[11px] font-medium text-[var(--psd-body)] mt-0.5">You are here — complete these 4 sections</p>
                                    </div>
                                </div>
                                <div className="divide-y divide-[var(--psd-border)]">
                                    {[
                                        { icon: FileText, color: "text-[var(--psd-primary)]", bg: "bg-[#EEF2FF] dark:bg-[var(--psd-primary)]/15", step: "1", title: "Project Details", body: <>Choose the <b>project type</b> (Research / Consultancy / Others), enter the title, select the <b>department</b> and <b>funding agency</b>, set the duration, and attach the <b>proposal or invitation letter</b>.</> },
                                        { icon: Users, color: "text-violet-600", bg: "bg-violet-50 dark:bg-violet-900/20", step: "2", title: "Investigators (PI / Co-PI)", body: <>Your <b>PI details auto-fill from webmail</b>. Add a Co-PI or Additional PI only if someone else is also responsible for the project. External collaborators need <b>stakeholder registration</b> first.</> },
                                        { icon: Landmark, color: "text-emerald-600", bg: "bg-emerald-50 dark:bg-emerald-900/20", step: "3", title: "Budget & Clearances", body: <>Enter the <b>proposed budget breakup by head</b> (manpower, equipment, travel, etc.). Fill committee clearance or ethical declaration fields <b>only if applicable</b> to your project.</> },
                                        { icon: CheckCircle2, color: "text-orange-500", bg: "bg-orange-50 dark:bg-orange-900/20", step: "4", title: "Save or Submit", body: <>Use <b>Save As Draft</b> if the form is not yet complete — you can return later. When everything is ready, click <b>Submit</b> to send the project for approval.</> },
                                    ].map((s) => (
                                        <div key={s.step} className="flex gap-3 px-3 py-1.5 transition-colors hover:bg-[var(--psd-primary-light)]/30">
                                            <div className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-lg mt-0.5 ${s.bg}`}>
                                                <s.icon className={`h-3.5 w-3.5 ${s.color}`} />
                                            </div>
                                            <div>
                                                <div className="flex items-center gap-1.5 mb-0.5">
                                                    <span className="rounded-full bg-[var(--psd-bg)] px-2 py-px text-[10px] font-extrabold uppercase tracking-wide text-[var(--psd-body)] ring-1 ring-[var(--psd-border)]">Step {s.step}</span>
                                                    <span className="text-[12px] font-extrabold text-[var(--psd-heading)]">{s.title}</span>
                                                </div>
                                                <p className="text-[11px] font-medium leading-snug text-[var(--psd-body)] [&_b]:font-extrabold [&_b]:text-[var(--psd-heading)]">{s.body}</p>
                                            </div>
                                        </div>
                                    ))}
                                </div>
                            </div>

                            {/* STEP B: What happens after */}
                            <div className="psd-card overflow-hidden">
                                <div className="border-b border-l-[3px] border-b-[var(--psd-border)] border-l-[var(--psd-accent)] bg-[#FFF8F1] dark:bg-zinc-800/60 px-3.5 py-2 flex items-center gap-2">
                                    <span className="flex h-7 w-7 items-center justify-center rounded-full bg-[var(--psd-approved)] text-white text-[11px] font-extrabold shadow-sm">B</span>
                                    <div>
                                        <p className="text-[12px] font-extrabold text-[var(--psd-heading)] leading-tight">What Happens After You Submit</p>
                                        <p className="text-[11px] font-medium text-[var(--psd-body)] mt-0.5">The project goes through this pipeline automatically</p>
                                    </div>
                                </div>
                                <div className="divide-y divide-[var(--psd-border)]">
                                    {[
                                        { num: "1", title: "Approval Workflow", body: <>Your submitted project goes to the configured approvers — typically <b>HoS</b> (Head of Section) followed by <b>Dean R&D</b>. Each approver reviews and approves at their level.</>, tag: "Auto-routed", tagColor: "bg-blue-100 text-blue-700 dark:bg-blue-900/30 dark:text-blue-300" },
                                        { num: "2", title: "Project Approved", body: <>Once all approvers sign off, the project status changes to <b>Approved</b>. You will now be able to <b>add fund sanction details</b>.</>, tag: "Milestone", tagColor: "bg-emerald-100 text-emerald-700 dark:bg-emerald-900/30 dark:text-emerald-300" },
                                        { num: "3", title: "Add Fund Sanction", body: <>Enter the <b>sanction letter details</b> from your funding agency — sanction number, date, total amount, and budget breakup. This also goes through an <b>approval workflow</b>.</>, tag: "Action needed", tagColor: "bg-orange-100 text-orange-700 dark:bg-orange-900/30 dark:text-orange-300" },
                                        { num: "4", title: "Record Fund Received", body: <>After sanction is approved, record each <b>installment of actual funds received</b> from the agency. Once funds are recorded, <b>all application modules</b> (Travel, Reimbursement, etc.) unlock.</>, tag: "Unlocks apps", tagColor: "bg-purple-100 text-purple-700 dark:bg-purple-900/30 dark:text-purple-300" },
                                    ].map((s) => (
                                        <div key={s.num} className="flex gap-3 px-3 py-1.5 transition-colors hover:bg-[var(--psd-approved-bg)]/40">
                                            <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-emerald-50 dark:bg-emerald-900/20 border-2 border-emerald-200 dark:border-emerald-800/50 text-emerald-700 dark:text-emerald-300 text-[11px] font-extrabold mt-0.5">
                                                {s.num}
                                            </div>
                                            <div className="min-w-0">
                                                <div className="flex items-center gap-1.5 flex-wrap mb-1">
                                                    <span className="text-[12px] font-extrabold text-[var(--psd-heading)]">{s.title}</span>
                                                    <span className={`text-[9px] font-extrabold px-1.5 py-0.5 rounded-full ${s.tagColor}`}>{s.tag}</span>
                                                </div>
                                                <p className="text-[11px] font-medium leading-snug text-[var(--psd-body)] [&_b]:font-extrabold [&_b]:text-[var(--psd-heading)]">{s.body}</p>
                                            </div>
                                        </div>
                                    ))}
                                </div>
                            </div>

                            {/* WORKFLOW DIAGRAMS: where this form goes */}
                            <FlowDiagram
                                className="xl:col-span-2"
                                icon={Route}
                                title="Your project's journey"
                                subtitle="Where this form goes, from your desk to unlocked applications"
                                smCols={4}
                                xlCols={8}
                                steps={[
                                    { icon: FileText, label: "Fill the form", who: "You", tone: "#6842D9", here: true },
                                    { icon: Send, label: "Submit", who: "You", tone: "#6842D9" },
                                    { icon: Users, label: "R&D Staff", who: "Review", tone: "#E99A16" },
                                    { icon: Users, label: "HoS, R&D", who: "Approval", tone: "#E99A16" },
                                    { icon: Users, label: "Dean, R&D", who: "Approval", tone: "#E99A16" },
                                    { icon: CheckCircle2, label: "Project approved", who: "Milestone", tone: "#0DA875" },
                                    { icon: Landmark, label: "Fund sanction", who: "You add, then approved", tone: "#F47721" },
                                    { icon: LockOpen, label: "Funds received", who: "Applications unlock", tone: "#0B8F85" },
                                ]}
                                footer={
                                    <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5 text-[10px] font-medium text-[var(--psd-body)]">
                                        {[["#6842D9", "Your action"], ["#E99A16", "Approvers"], ["#0DA875", "Milestone"], ["#F47721", "Action needed"], ["#0B8F85", "Unlocks"]].map(([c, l]) => (
                                            <span key={l} className="inline-flex items-center gap-1"><span className="size-2 rounded-full" style={{ background: c }} />{l}</span>
                                        ))}
                                        <span className="ml-auto text-[var(--psd-muted)]">Save As Draft any time before submitting. Approvers follow your configured workflow.</span>
                                    </div>
                                }
                            />

                            <FlowDiagram
                                className="xl:col-span-2"
                                icon={FileBadge}
                                title="Endorsement process"
                                subtitle="Optional: only when your project or office process needs an endorsement certificate"
                                smCols={3}
                                xlCols={6}
                                steps={[
                                    { icon: FileText, label: "Fill basic data", who: "In this form", tone: "#6842D9" },
                                    { icon: FileBadge, label: "Generate", who: "Click Generate Endorsement", tone: "#6842D9" },
                                    { icon: Send, label: "Submit", who: "Goes to Dean R&D", tone: "#6842D9" },
                                    { icon: Users, label: "Dean approves", who: "Endorsement approved", tone: "#E99A16" },
                                    { icon: RefreshCw, label: "Download", who: "Certificate from Project View", tone: "#0DA875" },
                                    { icon: ArrowRight, label: "Register Project", who: "Continue registration", tone: "#0B8F85" },
                                ]}
                            />
                        </div>

                        {/* RIGHT COLUMN — endorsement + CTA */}
                        <div className="lg:col-span-1 space-y-3">

                            {/* Endorsement guide */}
                            <div className="psd-card overflow-hidden">
                                <div className="border-b border-l-[3px] border-b-[var(--psd-border)] border-l-[var(--psd-accent)] bg-[#FFF8F1] dark:bg-zinc-800/60 px-3.5 py-2 flex items-center gap-2">
                                    <div className="flex h-6 w-6 shrink-0 items-center justify-center rounded-lg bg-orange-100 dark:bg-orange-800/40 ring-1 ring-orange-200 dark:ring-orange-700">
                                        <FileBadge className="h-3 w-3 text-orange-600 dark:text-orange-300" />
                                    </div>
                                    <div>
                                        <p className="text-[13px] font-extrabold text-[var(--psd-heading)]">Endorsement</p>
                                        <p className="text-[11px] font-semibold text-[#C2570C] dark:text-orange-300">Optional — not required for every project</p>
                                    </div>
                                </div>

                                <div className="px-3.5 py-2.5 space-y-2">
                                    <div className="rounded-lg bg-[var(--psd-bg)] border border-[var(--psd-border)] px-3 py-2">
                                        <p className="text-[13px] font-extrabold text-[var(--psd-heading)] mb-0.5">When do I need it?</p>
                                        <p className="text-[12px] font-medium text-[var(--psd-body)] leading-snug">Only when the project or office process <b className="font-extrabold text-slate-800 dark:text-slate-100">specifically requires</b> an endorsement certificate. <b className="font-extrabold text-slate-800 dark:text-slate-100">Most projects can be registered directly</b> without it.</p>
                                    </div>

                                    <div className="rounded-lg bg-[var(--psd-bg)] border border-[var(--psd-border)] px-3 py-2">
                                        <p className="text-[13px] font-extrabold text-[var(--psd-heading)] mb-1">Fields needed</p>
                                        <ul className="space-y-1 text-[12px] font-medium text-[var(--psd-body)]">
                                            <li>• Project Title, Type, Department</li>
                                            <li>• Duration & Funding Agency</li>
                                            <li>• PI Webmail, Name, Designation, Employee ID</li>
                                            <li>• Co-PI details (if applicable)</li>
                                        </ul>
                                    </div>
                                </div>
                            </div>

                            {/* Quick tip */}
                            <div className="psd-card px-3.5 py-2.5">
                                <p className="text-[13px] font-extrabold text-[var(--psd-heading)] mb-2 border-l-[3px] border-[var(--psd-accent)] pl-2.5">Quick Tips</p>
                                <ul className="space-y-1">
                                    {[
                                        <>You can <b>save as draft</b> at any time and return later.</>,
                                        <>Only <b>submit</b> when all required fields are filled.</>,
                                        <><b>Consultancy projects</b> can be registered without endorsement.</>,
                                        <>If a Co-PI is <b>from outside IIT Guwahati</b>, they need stakeholder registration first.</>,
                                    ].map((tip, i) => (
                                        <li key={i} className="flex gap-1.5 items-start text-[12px] font-medium text-[var(--psd-body)] leading-snug [&_b]:font-extrabold [&_b]:text-[var(--psd-heading)]">
                                            <span className="text-[var(--psd-primary)] mt-0.5 shrink-0 font-extrabold">→</span>
                                            {tip}
                                        </li>
                                    ))}
                                </ul>
                            </div>
                        </div>
                    </div>

                    {/* Floating CTA */}
                    <div className="fixed bottom-6 right-8 z-50">
                        <button
                            type="button"
                            onClick={startRegistration}
                            disabled={loading}
                            className="flex items-center gap-2 px-5 py-3 rounded-xl bg-[var(--psd-primary)] hover:bg-[var(--psd-primary-hover)] text-white text-[13px] font-extrabold shadow-lg shadow-[var(--psd-primary)]/35 hover:shadow-[var(--psd-primary)]/50 transition-all disabled:opacity-50"
                        >
                            {loading ? (
                                <>
                                    <Loader2 className="h-4 w-4 animate-spin" />
                                    Loading Form...
                                </>
                            ) : (
                                <>
                                    Start Registration
                                    <ArrowRight className="h-4 w-4" />
                                </>
                            )}
                        </button>
                    </div>
                </div>
            </div>
        </div>
        );
    }

    if (loading)
        return (
            <div className="min-h-screen bg-[#FAFAF9] dark:bg-[#18181B] p-4 sm:p-6">
                {/* Skeleton header bar */}
                <div className="max-w-5xl mx-auto mb-4 flex items-center justify-between">
                    <div className="h-6 w-48 rounded-lg bg-zinc-200 dark:bg-zinc-700 animate-pulse" />
                    <div className="h-8 w-28 rounded-lg bg-zinc-200 dark:bg-zinc-700 animate-pulse" />
                </div>

                {/* Skeleton tab bar */}
                <div className="max-w-5xl mx-auto mb-4 flex gap-2">
                    {[100, 80, 120, 90, 110].map((w, i) => (
                        <div
                            key={i}
                            className="h-7 rounded-lg bg-zinc-200 dark:bg-zinc-700 animate-pulse"
                            style={{ width: w }}
                        />
                    ))}
                </div>

                {/* Skeleton form card */}
                <div className="max-w-5xl mx-auto space-y-4">
                    {[1, 2, 3].map((card) => (
                        <div
                            key={card}
                            className="bg-white dark:bg-zinc-900 rounded-xl border border-zinc-200 dark:border-zinc-800 p-5 space-y-4"
                        >
                            {/* Section title */}
                            <div className="h-4 w-36 rounded bƒg-zinc-200 dark:bg-zinc-700 animate-pulse" />
                            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                                {[1, 2, 3, 4].map((field) => (
                                    <div key={field} className="space-y-1.5">
                                        <div className="h-3 w-24 rounded bg-zinc-200 dark:bg-zinc-700 animate-pulse" />
                                        <div className="h-9 w-full rounded-lg bg-zinc-100 dark:bg-zinc-800 animate-pulse" />
                                    </div>
                                ))}
                            </div>
                        </div>
                    ))}

                    {/* Spinner + label at bottom */}
                    <div className="flex items-center justify-center gap-3 py-4">
                        <div className="animate-spin rounded-full h-5 w-5 border-2 border-[#D97757] border-t-transparent" />
                        <span className="text-sm text-zinc-500 dark:text-zinc-400">
                            Fetching form data…
                        </span>
                    </div>
                </div>
            </div>
        );

    if (docname && !formData.project_title) {
        return (
            <div className="min-h-screen bg-zinc-100 dark:bg-zinc-800 flex items-center justify-center p-6">
                <div className="bg-white dark:bg-[#27272A] border border-[var(--psd-border)] rounded-2xl shadow-sm p-8 max-w-md w-full text-center space-y-4">
                    <div className="text-3xl">⚠️</div>
                    <h2 className="text-[15px] font-bold text-[#3F3F46] dark:text-[#E4E4E7]">
                        Data failed to load
                    </h2>
                    <p className="text-[13px] text-[#71717A] dark:text-[#A1A1AA]">
                        The form data did not load correctly. Please go back and click <span className="font-semibold text-[var(--psd-primary)]">Edit</span> again to reload.
                    </p>
                    <button
                        onClick={() => window.history.back()}
                        className="btn-primary-accent justify-center"
                    >
                        Go Back
                    </button>
                </div>
            </div>
        );
    }

    const budgetTableData = formData.proposed_budget_breakup || [];
    const totalBudgetAmount = budgetTableData.reduce(
        (acc, row) =>
            acc +
            (row.years || []).reduce(
                (sum: number, val) => sum + Number(val || 0),
                0,
            ),
        0,
    );
    const getYearTotal = (yearIndex: number) =>
        budgetTableData.reduce(
            (sum: number, row) =>
                sum + Number((row.years || [])[yearIndex] || 0),
            0,
        );

    // Leaving the Budget tab forwards is blocked while the Fund Received transactions don't add up.
    const BUDGET_TAB = 2;
    const goToTab = (index: number) => {
        if (activeTab === BUDGET_TAB && index > BUDGET_TAB && quickFundActive) {
            const err = transactionTotalError(quickFund);
            if (err) {
                setValidationErrors([err]);
                return;
            }
        }
        setActiveTab(index);
    };

    const TAB_ACTIVE = "bg-[var(--psd-primary)] border-[var(--psd-primary)] text-white shadow-md shadow-[var(--psd-primary)]/30";
    const TAB_IDLE = "border-[var(--psd-border)] bg-[var(--psd-surface)] text-[var(--psd-body)] hover:border-[var(--psd-primary)]/50 hover:text-[var(--psd-primary)]";
    const tabs = [
        { label: "Project Details", icon: FileText, activeClass: TAB_ACTIVE, inactiveClass: TAB_IDLE, iconClass: "text-current" },
        { label: "PI & Collaborators", icon: Users, activeClass: TAB_ACTIVE, inactiveClass: TAB_IDLE, iconClass: "text-current" },
        { label: "Budget", icon: IndianRupee, activeClass: TAB_ACTIVE, inactiveClass: TAB_IDLE, iconClass: "text-current" },
        { label: "Clearance", icon: Shield, activeClass: TAB_ACTIVE, inactiveClass: TAB_IDLE, iconClass: "text-current" },
    ];
    const renderNextPrevButtons = (
        showPrev: boolean,
        showNext: boolean,
        isLast = false,
    ) => (
        <div className="mt-6 flex justify-between items-center psd-card !rounded-xl p-3">
            {/* Previous Button */}
            <FrappeButton
                variant="secondary"
                onClick={() => setActiveTab(activeTab - 1)}
                className={cn("", !showPrev && "invisible")}
            >
                Previous
            </FrappeButton>

            {/* If Last Tab → save draft first; the existing preview modal handles final submit. */}
            {isLast ? (
                <div className="flex flex-col sm:flex-row gap-4">
                    {isEditMode && (
                        <FrappeButton
                            variant="secondary"
                            onClick={handleSaveDraft}
                            disabled={isSubmitting || isSavingDraft}
                        >
                            {isSavingDraft ? "SAVING..." : "Save As Draft"}
                        </FrappeButton>
                    )}
                </div>
            ) : (
                /* Otherwise Show "Next Section" */
                <FrappeButton
                    variant="primary"
                    onClick={() => goToTab(activeTab + 1)}
                    className={cn("", !showNext && "invisible")}
                >
                    Next Section
                </FrappeButton>
            )}
        </div>
    );

    const tabFieldGroups = {
        fundingDetails: [
            "funding_agen",
            "funding_agency_other",
            "funding_agency_schemes",
            "funding_agency_type",
            "funding_agency_type_other",
            "nature_funding_agency_non_govt",
            "select_funding_agency",
            "origin_of_funding_agency",
            "funding_agency_ministry",
            "fund_agen_initials",
        ],
        agencyAddress: [
            "address_street_village_locality",
            "address_state",
            "address_postal_code",
            "address_country",
        ],
        piDetails: [
            "pi_employee_id",
            "principal_investigator_name",
            "designation",
            "applicant_department",
            "pi_userid",
        ],
        mentorDetails: ["mentor_user_id"],
        collaboratorToggles: ["is_additional_pi", "has_co_pi"],
        budgetToggles: ["equipment_checkbox", "manpower_checkbox"],
        sanction: [
            "total_sanctioned_amount",
            "sanctioned_letter_no",
            "sanctioned_letter_date",
        ],
        funds: [
            "is_gst_invoice_issued",
            "invoice_details",
            "amount_received",
            "iitg_bank_account_number",
        ],
    };

    return (
        <div className="psd-root">
            {restoreDialog}
            {/* Mandatory fields validation modal */}
            {validationErrors.length > 0 && (
                <div className="fixed inset-0 z-[9999] flex items-center justify-center bg-black/60 p-4">
                    <div className="psd-card !rounded-2xl shadow-2xl w-full max-w-md overflow-hidden">
                        {/* Modal top accent */}
                        <div className="h-[3px] bg-gradient-to-r from-red-500 to-red-400" />
                        <div className="flex items-center gap-3 px-6 pt-5 pb-4 border-b border-[#F4F4F5] dark:border-[#3F3F46]">
                            <div className="flex-shrink-0 w-9 h-9 rounded-xl bg-red-50 dark:bg-red-950/30 border border-red-100 dark:border-red-900/40 flex items-center justify-center">
                                <X className="w-4 h-4 text-red-600 dark:text-red-400" />
                            </div>
                            <div className="flex-1">
                                <h3 className="text-[13px] font-bold text-[#18181B] dark:text-[#E4E4E7]">
                                    Required Fields Missing
                                </h3>
                                <p className="text-[11px] text-[#71717A] dark:text-[#A1A1AA] mt-0.5">
                                    Please fill in all mandatory fields before proceeding.
                                </p>
                            </div>
                            <button
                                type="button"
                                onClick={() => setValidationErrors([])}
                                className="flex-shrink-0 p-1.5 rounded-lg hover:bg-[#F4F4F5] dark:hover:bg-[#3F3F46] transition-colors"
                            >
                                <X className="w-4 h-4 text-[#71717A] dark:text-[#A1A1AA]" />
                            </button>
                        </div>
                        <ul className="px-6 py-4 space-y-2 max-h-60 overflow-y-auto">
                            {validationErrors.map((err, i) => (
                                <li
                                    key={i}
                                    className="flex items-center gap-2 text-[13px] font-medium text-[#3F3F46] dark:text-[#D4D4D8]"
                                >
                                    <span className="w-1.5 h-1.5 rounded-full bg-red-500 flex-shrink-0" />
                                    {err}
                                </li>
                            ))}
                        </ul>
                        <div className="px-6 pb-6">
                            <button
                                onClick={() => setValidationErrors([])}
                                className="btn-primary-accent w-full justify-center py-2.5 text-[12px]"
                            >
                                OK, I'll fix these
                            </button>
                        </div>
                    </div>
                </div>
            )}
            <main className="w-full overflow-hidden">
                {/* Page header */}
                <header className="psd-hero relative mb-3 flex items-center justify-between gap-3 overflow-hidden rounded-lg border-[2.5px] border-transparent [background:linear-gradient(var(--psd-surface),var(--psd-surface))_padding-box,linear-gradient(135deg,#6842D9,#4775E8,#0DA875,#F59E0B,#F47721)_border-box] px-3 py-2">
                    <div className="relative z-10 flex min-w-0 items-center gap-2.5">
                        <button
                            type="button"
                            onClick={() => (docname ? navigate(-1) : setEntryStep("instructions"))}
                            aria-label={docname ? "Go back" : "Back to the guide and unfinished registrations"}
                            title={docname ? "Go back" : "Back to the guide (your entries stay as they are)"}
                            className="psd-focus grid size-8 shrink-0 place-items-center rounded-lg border border-[var(--psd-border)] bg-[var(--psd-surface)] text-[var(--psd-body)] transition-colors hover:border-[var(--psd-primary)] hover:text-[var(--psd-primary)]"
                        >
                            <ArrowLeft className="h-4 w-4" />
                        </button>
                        <div className="grid size-[30px] shrink-0 place-items-center rounded-lg bg-gradient-to-br from-[#6842D9] to-[#4775E8] text-white shadow-sm">
                            <FileText className="size-4" strokeWidth={1.8} />
                        </div>
                        <div className="min-w-0">
                            <div className="text-[10px] font-bold uppercase leading-none tracking-[0.16em] text-[var(--psd-body)]">Project Registry</div>
                            <h1 className="mt-0.5 text-[17px] font-bold leading-tight tracking-[-0.01em] text-[var(--psd-heading)]">
                                {docname ? "Project Registration" : "New Project Registration"}
                            </h1>
                        </div>
                    </div>
                    <div className="relative z-10 flex items-center gap-3">
                        <p className="hidden text-xs text-[var(--psd-body)] md:block">
                            {isEditMode
                                ? "Fill all sections to register a new project."
                                : "Viewing saved draft — click Edit to make changes."}
                        </p>
                        {!docname && <LocalDraftsButton />}
                    </div>
                    {docname && !isEditMode && (
                        <button
                            type="button"
                            onClick={() => setIsEditMode(true)}
                            className="relative z-10 flex-shrink-0 btn-primary-accent"
                        >
                            <Pencil className="w-3.5 h-3.5" /> Edit
                        </button>
                    )}
                </header>

                {localDraft.active && isEditMode && (
                    <LocalDraftNotice
                        supported={localDraft.supported}
                        status={localDraft.status}
                        lastSavedAt={localDraft.lastSavedAt}
                        hasInput={hasMeaningfulInput(formData)}
                    />
                )}

                {/* Tab navigation card */}
                <div className="psd-card overflow-hidden !rounded-xl">
                    <div className="border-b border-[var(--psd-border)] bg-[var(--psd-surface)]">
                        <nav className="flex items-center gap-1 p-2 overflow-x-auto">
                            {tabs.map((tab, index) => (
                                <button
                                    key={index}
                                    type="button"
                                    onClick={() => goToTab(index)}
                                    className={cn(
                                        "flex-shrink-0 flex h-9 items-center gap-2 px-3.5 font-bold text-[12.5px] tracking-normal rounded-full border transition-all duration-200",
                                        activeTab === index ? tab.activeClass : tab.inactiveClass,
                                    )}
                                >
                                    <tab.icon className={cn("h-3.5 w-3.5", tab.iconClass)} /> {tab.label}
                                </button>
                            ))}
                            {/* Endorsement Button */}
                            {!isApprovedEndorsement && formData.project_type !== "Consultancy" && (
                                <div className="ml-auto flex flex-col items-end gap-1">
                                    <button
                                        type="button"
                                        onClick={() => setShowEndorsementModal(true)}
                                        disabled={!isEndorsementEnabled}
                                        className={cn(
                                            "flex-shrink-0 flex h-8 items-center gap-1.5 px-2.5 font-semibold text-[11px] rounded-lg border transition-all",
                                            isEndorsementEnabled
                                                ? "bg-primary text-primary-foreground shadow-sm hover:bg-primary/90 cursor-pointer"
                                                : "bg-zinc-50 dark:bg-zinc-800 text-zinc-400 dark:text-zinc-600 border-zinc-200 dark:border-zinc-800 cursor-not-allowed",
                                        )}
                                        title={
                                            isEndorsementEnabled
                                                ? "Generate optional endorsement certificate"
                                                : "Fill Project Details and PI Details to enable optional endorsement"
                                        }
                                    >
                                        <FileBadge className="h-4 w-4" />
                                        Endorsement
                                    </button>
                                    {!isEndorsementEnabled && missingEndorsementFields.length > 0 && (
                                        <span className="text-[10px] text-red-500 dark:text-red-400 max-w-[220px] text-right leading-tight">
                                            For endorsement: {missingEndorsementFields.join(", ")}
                                        </span>
                                    )}
                                </div>
                            )}
                        </nav>
                    </div>

                    <div className="bg-[linear-gradient(160deg,#F7F3FF_0%,#F6F8FC_48%,#EFF5E6_100%)] dark:bg-[linear-gradient(160deg,#222030_0%,#1F2024_50%,#222A21_100%)] p-3">
                        {/* Form loading skeleton — shown until fields arrive */}
                        {(loading || fields.length === 0) && (
                            <div className="space-y-4">
                                {[1, 2, 3].map((card) => (
                                    <div
                                        key={card}
                                        className="bg-white dark:bg-zinc-900 rounded-xl border border-zinc-200 dark:border-zinc-800 p-5 space-y-4"
                                    >
                                        <div className="h-4 w-40 rounded bg-zinc-200 dark:bg-zinc-700 animate-pulse" />
                                        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                                            {[1, 2, 3, 4].map((f) => (
                                                <div key={f} className="space-y-1.5">
                                                    <div className="h-3 w-24 rounded bg-zinc-200 dark:bg-zinc-700 animate-pulse" />
                                                    <div className="h-9 w-full rounded-lg bg-zinc-100 dark:bg-zinc-800 animate-pulse" />
                                                </div>
                                            ))}
                                        </div>
                                    </div>
                                ))}
                                <div className="flex items-center justify-center gap-2 py-3">
                                    <div className="animate-spin rounded-full h-4 w-4 border-2 border-[#D97757] border-t-transparent" />
                                    <span className="text-xs text-zinc-500 dark:text-zinc-400">Fetching form fields…</span>
                                </div>
                            </div>
                        )}
                        <form
                            id="project-registration-form"
                            onSubmit={handleSubmit}
                            className={loading || fields.length === 0 ? "hidden" : ""}
                        >
                            {fields.length > 0 && (
                                <>
                                    <div
                                        className={
                                            activeTab === 0 ? "block" : "hidden"
                                        }
                                    >
                                        <FrappeCard className="overflow-hidden p-5 space-y-5">
                                            <h2 className="-mx-5 -mt-5 mb-2 px-5 py-3 bg-[#FFF8F1] dark:bg-zinc-800/60 border-b border-[var(--psd-border)] border-l-[3px] border-l-[var(--psd-accent)] font-sans text-[14px] font-bold tracking-tight text-[var(--psd-heading)] flex items-center gap-3">
                                                <span className="inline-block w-1 h-5 bg-[var(--psd-accent)] rounded-full flex-shrink-0" />
                                                1. Project Description
                                            </h2>
                                            {renderField("project_title")}
                                            {renderField("project_type")}
                                            {formData.project_type ===
                                                "Research" && (
                                                    <div className="space-y-4">
                                                        {renderField("involves_international_travel")}
                                                        <FrappeCard className="overflow-hidden p-5 space-y-5 !shadow-sm border-zinc-300 dark:border-zinc-700">
                                                            <div className="flex items-center justify-between flex-wrap gap-4">
                                                                <h3 className="-mx-5 -mt-5 px-5 py-3 mb-0 bg-[#FFF8F1] dark:bg-zinc-800/60 border-b border-[var(--psd-border)] border-l-[3px] border-l-[var(--psd-accent)] text-[14px] font-bold tracking-tight text-[var(--psd-heading)]">Funding Details</h3>
                                                                <button
                                                                    type="button"
                                                                    onClick={(e) => {
                                                                        e.preventDefault();
                                                                        setShowFundingAgencySheet(true);
                                                                    }}
                                                                    className="text-xs font-medium bg-primary text-primary-foreground hover:bg-primary/90 px-3 py-1.5 rounded-md shadow-sm transition-colors uppercase tracking-wider"
                                                                >
                                                                    Add Funding Agency
                                                                </button>
                                                            </div>
                                                            <div className="grid grid-cols-1 md:grid-cols-2 gap-x-5 gap-y-4">
                                                                {renderFields(
                                                                    tabFieldGroups.fundingDetails,
                                                                )}
                                                            </div>
                                                        </FrappeCard>
                                                        <FrappeCard className="overflow-hidden p-5 space-y-5 !shadow-sm border-zinc-300 dark:border-zinc-700">
                                                            <h3 className="-mx-5 -mt-5 mb-2 px-5 py-3 bg-[#FFF8F1] dark:bg-zinc-800/60 border-b border-[var(--psd-border)] border-l-[3px] border-l-[var(--psd-accent)] text-[14px] font-bold tracking-tight text-[var(--psd-heading)]">
                                                                Agency Address
                                                            </h3>
                                                            <div className="grid grid-cols-1 md:grid-cols-2 gap-x-5 gap-y-4">
                                                                {renderFields(
                                                                    tabFieldGroups.agencyAddress,
                                                                )}
                                                            </div>
                                                        </FrappeCard>
                                                    </div>
                                                )}
                                            {formData.project_type ===
                                                "Consultancy" && (
                                                    <div className="space-y-4">
                                                        <div className="space-y-4">
                                                            {renderField(
                                                                "consultancy_category",
                                                            )}
                                                            {renderField(
                                                                "consultancy_gstin",
                                                            )}
                                                            {renderField(
                                                                "consultancy_gst_rate",
                                                            )}

                                                            {/* Category D Fields */}
                                                            {formData.consultancy_category?.startsWith(
                                                                "Category D",
                                                            ) && (
                                                                    <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 p-4 border border-[var(--psd-border)] rounded-xl bg-[#FAFAF9] dark:bg-[#27272A]/60 min-w-0 overflow-hidden">
                                                                        <div className="space-y-4 min-w-0">
                                                                            <h4 className="text-[12.5px] font-bold tracking-normal text-[var(--psd-heading)]">
                                                                                Category D Details
                                                                            </h4>
                                                                            {renderField("category_d_note")}
                                                                            {renderField("cat_d_grand_total_input")}
                                                                            {renderField("cat_d_project_cost_excl_gst")}
                                                                            <div className="space-y-1">
                                                                                {renderField("cat_d_consultancy_fee_input")}
                                                                                {(() => {
                                                                                    const gt = parseFloat(formData.cat_d_grand_total_input) || 0;
                                                                                    const gstRate = parseFloat(formData.consultancy_gst_rate) || 18;
                                                                                    const pjCost = Math.round(gt / (1 + gstRate / 100));
                                                                                    if (pjCost > 0) {
                                                                                        const maxCf = Math.floor(pjCost * 0.2999 * 100) / 100;
                                                                                        return (
                                                                                            <p className="text-xs text-red-500 font-medium px-1">
                                                                                                * Max allowed limit: ₹{maxCf.toLocaleString('en-IN', {
                                                                                                    minimumFractionDigits: 2,
                                                                                                    maximumFractionDigits: 2
                                                                                                })} (must be less than 30% of the Total Project Cost)
                                                                                            </p>
                                                                                        );
                                                                                    }
                                                                                    return null;
                                                                                })()}
                                                                            </div>
                                                                            {renderField("operational_expense_input_inc_10_oh")}
                                                                            {renderField("cat_d_cf_base")}
                                                                            {renderField("cat_d_oe_base")}
                                                                            {renderField("cat_d_total_overhead")}
                                                                            {renderField("cat_d_institute_share")}
                                                                            {renderField("cat_d_gst_amt")}
                                                                            {renderField("cat_d_grand_total_calc")}
                                                                        </div>
                                                                        <div className="space-y-4 min-w-0 overflow-hidden">
                                                                            <h4 className="text-[12.5px] font-bold tracking-normal text-[var(--psd-heading)]">
                                                                                Calculation Breakdown
                                                                            </h4>
                                                                            {(() => {
                                                                                const gt = parseFloat(formData.cat_d_grand_total_input) || 0;
                                                                                const cf = parseFloat(formData.cat_d_consultancy_fee_input) || 0;
                                                                                const gstRate = parseFloat(formData.consultancy_gst_rate) || 18;

                                                                                const projectCostExclGst = Math.round(gt / (1 + gstRate / 100));
                                                                                const oe = Math.max(0, Math.round(projectCostExclGst - cf));
                                                                                const instShare = Math.round(cf * 0.2);
                                                                                const ohCf = Math.round(cf * 0.1);
                                                                                const ohOe = Math.round(oe * 0.1);
                                                                                const totalOh = ohCf + ohOe;
                                                                                const netCf = Math.round(Math.max(0, cf - instShare - ohCf) * 100) / 100;
                                                                                const netOe = Math.max(0, oe - ohOe);
                                                                                const gstAmt = Math.max(0, Math.round(gt - projectCostExclGst));

                                                                                return (
                                                                                    <div className="w-full max-w-full min-w-0 overflow-hidden rounded-lg border border-[#E4E4E7] dark:border-[#3F3F46]">
                                                                                        <table className="w-full table-fixed divide-y divide-[#E4E4E7] dark:divide-[#3F3F46] text-sm">
                                                                                            <colgroup>
                                                                                                <col className="w-[31%]" />
                                                                                                <col className="w-[46%]" />
                                                                                                <col className="w-[23%]" />
                                                                                            </colgroup>
                                                                                            <thead className="bg-[#DCE6CD] dark:bg-[#34402B]">
                                                                                                <tr>
                                                                                                    <th scope="col" className="px-2 py-2 text-left text-[10px] font-extrabold uppercase tracking-widest text-[#33441F] dark:text-[#D5E2C2] border-r border-[#C7D2FE] dark:border-blue-900/40 last:border-r-0">Step</th>
                                                                                                    <th scope="col" className="px-2 py-2 text-left text-[10px] font-extrabold uppercase tracking-widest text-[#33441F] dark:text-[#D5E2C2] border-r border-[#C7D2FE] dark:border-blue-900/40 last:border-r-0">Formula</th>
                                                                                                    <th scope="col" className="px-2 py-2 text-right text-[10px] font-extrabold uppercase tracking-widest text-[#33441F] dark:text-[#D5E2C2]">Result</th>
                                                                                                </tr>
                                                                                            </thead>
                                                                                            <tbody className="divide-y divide-[#E4E4E7] dark:divide-[#3F3F46] bg-white dark:bg-[#27272A]">
                                                                                                <tr>
                                                                                                    <td className="px-2 py-2 align-top break-words text-[12px] font-bold text-zinc-900 dark:text-zinc-100">Project Cost Excl GST</td>
                                                                                                    <td className="px-2 py-2 align-top break-all text-[11px] text-zinc-500 dark:text-zinc-400">round({gt.toLocaleString('en-IN', { maximumFractionDigits: 2 })} / (1 + {gstRate}/100))</td>
                                                                                                    <td className="px-2 py-2 align-top text-right break-all text-zinc-900 dark:text-zinc-100 [overflow-wrap:anywhere]">{projectCostExclGst.toLocaleString('en-IN')} ✓</td>
                                                                                                </tr>
                                                                                                <tr>
                                                                                                    <td className="px-2 py-2 align-top break-words text-[12px] font-bold text-zinc-900 dark:text-zinc-100">Operational Expense</td>
                                                                                                    <td className="px-2 py-2 align-top break-all text-[11px] text-zinc-500 dark:text-zinc-400">round({projectCostExclGst.toLocaleString('en-IN')} - {cf.toLocaleString('en-IN', { maximumFractionDigits: 2 })})</td>
                                                                                                    <td className="px-2 py-2 align-top text-right break-all text-zinc-900 dark:text-zinc-100 [overflow-wrap:anywhere]">{oe.toLocaleString('en-IN')} ✓</td>
                                                                                                </tr>
                                                                                                <tr>
                                                                                                    <td className="px-2 py-2 align-top break-words text-[12px] font-bold text-zinc-900 dark:text-zinc-100">Institute Share</td>
                                                                                                    <td className="px-2 py-2 align-top break-all text-[11px] text-zinc-500 dark:text-zinc-400">round({cf.toLocaleString('en-IN', { maximumFractionDigits: 2 })} × 0.20)</td>
                                                                                                    <td className="px-2 py-2 align-top text-right break-all text-zinc-900 dark:text-zinc-100 [overflow-wrap:anywhere]">{instShare.toLocaleString('en-IN')} ✓</td>
                                                                                                </tr>
                                                                                                <tr>
                                                                                                    <td className="px-2 py-2 align-top break-words text-[12px] font-bold text-zinc-900 dark:text-zinc-100">Overhead on Consultancy Fee</td>
                                                                                                    <td className="px-2 py-2 align-top break-all text-[11px] text-zinc-500 dark:text-zinc-400">round({cf.toLocaleString('en-IN', { maximumFractionDigits: 2 })} × 0.10)</td>
                                                                                                    <td className="px-2 py-2 align-top text-right break-all text-zinc-900 dark:text-zinc-100 [overflow-wrap:anywhere]">{ohCf.toLocaleString('en-IN')} ✓</td>
                                                                                                </tr>
                                                                                                <tr>
                                                                                                    <td className="px-2 py-2 align-top break-words text-[12px] font-bold text-zinc-900 dark:text-zinc-100">Overhead on Operational Expense</td>
                                                                                                    <td className="px-2 py-2 align-top break-all text-[11px] text-zinc-500 dark:text-zinc-400">round({oe.toLocaleString('en-IN')} × 0.10)</td>
                                                                                                    <td className="px-2 py-2 align-top text-right break-all text-zinc-900 dark:text-zinc-100 [overflow-wrap:anywhere]">{ohOe.toLocaleString('en-IN')} ✓</td>
                                                                                                </tr>
                                                                                                <tr className="bg-zinc-50/50 dark:bg-zinc-800/50">
                                                                                                    <td className="px-2 py-2 align-top break-words text-[12px] font-extrabold text-zinc-900 dark:text-zinc-100">Total Overhead</td>
                                                                                                    <td className="px-2 py-2 align-top break-all text-[11px] text-zinc-500 dark:text-zinc-400">{ohCf.toLocaleString('en-IN')} + {ohOe.toLocaleString('en-IN')}</td>
                                                                                                    <td className="px-2 py-2 align-top text-right break-all font-semibold text-zinc-900 dark:text-zinc-100 [overflow-wrap:anywhere]">{totalOh.toLocaleString('en-IN')} ✓</td>
                                                                                                </tr>
                                                                                                <tr>
                                                                                                    <td className="px-2 py-2 align-top break-words text-[12px] font-bold text-zinc-900 dark:text-zinc-100">Net Consultancy Fee</td>
                                                                                                    <td className="px-2 py-2 align-top break-all text-[11px] text-zinc-500 dark:text-zinc-400">r2({cf.toLocaleString('en-IN', { maximumFractionDigits: 2 })} - {instShare.toLocaleString('en-IN')} - {ohCf.toLocaleString('en-IN')})</td>
                                                                                                    <td className="px-2 py-2 align-top text-right break-all text-zinc-900 dark:text-zinc-100 [overflow-wrap:anywhere]">{netCf.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} ✓</td>
                                                                                                </tr>
                                                                                                <tr>
                                                                                                    <td className="px-2 py-2 align-top break-words text-[12px] font-bold text-zinc-900 dark:text-zinc-100">Net Operational Expense</td>
                                                                                                    <td className="px-2 py-2 align-top break-all text-[11px] text-zinc-500 dark:text-zinc-400">{oe.toLocaleString('en-IN')} - {ohOe.toLocaleString('en-IN')}</td>
                                                                                                    <td className="px-2 py-2 align-top text-right break-all text-zinc-900 dark:text-zinc-100 [overflow-wrap:anywhere]">{netOe.toLocaleString('en-IN')} ✓</td>
                                                                                                </tr>
                                                                                                <tr className="bg-zinc-50/50 dark:bg-zinc-800/50">
                                                                                                    <td className="px-2 py-2 align-top break-words text-[12px] font-extrabold text-zinc-900 dark:text-zinc-100">GST Amount</td>
                                                                                                    <td className="px-2 py-2 align-top break-all text-[11px] text-zinc-500 dark:text-zinc-400">round({gt.toLocaleString('en-IN', { maximumFractionDigits: 2 })} - {projectCostExclGst.toLocaleString('en-IN')}) (@ {gstRate}%)</td>
                                                                                                    <td className="px-2 py-2 align-top text-right break-all font-semibold text-zinc-900 dark:text-zinc-100 [overflow-wrap:anywhere]">{gstAmt.toLocaleString('en-IN')} ✓</td>
                                                                                                </tr>
                                                                                            </tbody>
                                                                                        </table>
                                                                                    </div>
                                                                                );
                                                                            })()}
                                                                        </div>
                                                                    </div>
                                                                )}

                                                            {/* Category T & E Fields */}
                                                            {!formData.consultancy_category?.startsWith(
                                                                "Category D",
                                                            ) &&
                                                                formData.consultancy_category && (
                                                                    <div className="space-y-4 p-4 border border-[var(--psd-border)] rounded-xl bg-[#FAFAF9] dark:bg-[#27272A]/60">
                                                                        <h4 className="font-bold text-base text-zinc-700 dark:text-zinc-300">
                                                                            {formData.consultancy_category?.includes(
                                                                                "Routine",
                                                                            ) &&
                                                                                !formData.consultancy_category?.includes(
                                                                                    "Non-Routine",
                                                                                )
                                                                                ? "Category T Details"
                                                                                : "Category E Details"}
                                                                        </h4>
                                                                        {renderField(
                                                                            "category_e_note",
                                                                        )}
                                                                        {renderField(
                                                                            "category_t_note",
                                                                        )}
                                                                        {renderField(
                                                                            "cat_ef_total_amount",
                                                                        )}
                                                                        {renderField(
                                                                            "cat_ef_honorarium",
                                                                            formData.consultancy_category?.includes("Non-Routine")
                                                                                ? "Honorarium and other expenses (0.7 * TE)"
                                                                                : "Honorarium and other expenses (0.3 * TE)",
                                                                        )}
                                                                        {renderField(
                                                                            "cat_ef_institute_share",
                                                                            formData.consultancy_category?.includes("Non-Routine")
                                                                                ? "Institute Overhead/Share (0.3 * TE)"
                                                                                : "Institute Overhead/Share (0.7 * TE)",
                                                                        )}
                                                                        {renderField(
                                                                            "cat_ef_gst",
                                                                        )}
                                                                        {renderField(
                                                                            "cat_ef_grand_total",
                                                                        )}
                                                                    </div>
                                                                )}
                                                        </div>
                                                        <FrappeCard className="overflow-hidden p-5 space-y-5 !shadow-sm border-zinc-300 dark:border-zinc-700">
                                                            <div className="flex items-center justify-between flex-wrap gap-4">
                                                                <h3 className="-mx-5 -mt-5 px-5 py-3 mb-0 bg-[#FFF8F1] dark:bg-zinc-800/60 border-b border-[var(--psd-border)] border-l-[3px] border-l-[var(--psd-accent)] text-[14px] font-bold tracking-tight text-[var(--psd-heading)]">Funding Details</h3>
                                                                <button
                                                                    type="button"
                                                                    onClick={(e) => {
                                                                        e.preventDefault();
                                                                        setShowFundingAgencySheet(true);
                                                                    }}
                                                                    className="text-xs font-medium bg-primary text-primary-foreground hover:bg-primary/90 px-3 py-1.5 rounded-md shadow-sm transition-colors uppercase tracking-wider"
                                                                >
                                                                    Add Funding Agency
                                                                </button>
                                                            </div>
                                                            <div className="grid grid-cols-1 md:grid-cols-2 gap-x-5 gap-y-4">
                                                                {renderFields(
                                                                    tabFieldGroups.fundingDetails,
                                                                )}
                                                            </div>
                                                        </FrappeCard>
                                                        <FrappeCard className="overflow-hidden p-5 space-y-5 !shadow-sm border-zinc-300 dark:border-zinc-700">
                                                            <h3 className="-mx-5 -mt-5 mb-2 px-5 py-3 bg-[#FFF8F1] dark:bg-zinc-800/60 border-b border-[var(--psd-border)] border-l-[3px] border-l-[var(--psd-accent)] text-[14px] font-bold tracking-tight text-[var(--psd-heading)]">
                                                                Agency Address
                                                            </h3>
                                                            <div className="grid grid-cols-1 md:grid-cols-2 gap-x-5 gap-y-4">
                                                                {renderFields(
                                                                    tabFieldGroups.agencyAddress,
                                                                )}
                                                            </div>
                                                        </FrappeCard>
                                                    </div>
                                                )}
                                            {formData.project_type ===
                                                "Other" &&
                                                renderField(
                                                    "other_project_type_name",
                                                )}
                                            {renderField(
                                                "implementation_department",
                                            )}
                                            {renderField("project_objective")}
                                            {renderField(
                                                "project_deliverables",
                                            )}
                                            {formData.project_type === "Consultancy"
                                                ? renderField("executive_summary", "Executive Summary (If Applicable)")
                                                : renderField("executive_summary")}
                                            {renderField("upload_proj_prop")}
                                            <div className="space-y-3">
                                                <h3 className="text-base font-semibold text-zinc-900 dark:text-zinc-100">
                                                    Upload Supporting Docs ( Project Proposal / Invitation Letter)
                                                </h3>
                                                <p className="text-xs text-[#71717A] dark:text-[#A1A1AA] leading-relaxed">
                                                    Add relevant supporting documents such as project proposal or invitation letter. Only PDF, DOC, or DOCX files are allowed, and each file must be 10MB or smaller.
                                                </p>
                                                <MemoizedGenericTable
                                                    tableName="upload_supporting_docs"
                                                    columns={[
                                                        {
                                                            key: "file_description",
                                                            label: "Document Description",
                                                            type: "text",
                                                        },
                                                        {
                                                            key: "project_file",
                                                            label: "Upload File",
                                                            type: "file",
                                                        },
                                                    ]}
                                                    newRow={{
                                                        file_description: "",
                                                        project_file: null,
                                                    }}
                                                    tableData={formData.upload_supporting_docs}
                                                    onRowChange={
                                                        isEditMode
                                                            ? handleTableRowChange
                                                            : () => { }
                                                    }
                                                    onFileChange={
                                                        isEditMode
                                                            ? handleTableFileChange
                                                            : () => { }
                                                    }
                                                    onAddRow={
                                                        isEditMode
                                                            ? addTableRow
                                                            : () => { }
                                                    }
                                                    onDeleteRow={
                                                        isEditMode
                                                            ? deleteTableRow
                                                            : () => { }
                                                    }
                                                />
                                            </div>
                                            {renderField("my_projects")}
                                            <div className="grid grid-cols-1 md:grid-cols-2 gap-x-5 gap-y-4">
                                                {formData.project_type === "Consultancy" ? (
                                                    <>
                                                        {renderField("project_duration_months")}
                                                        {renderField("project_duration_days")}
                                                    </>
                                                ) : formData.project_type === "Testing" ? (
                                                    renderField("project_duration_days")
                                                ) : (
                                                    renderField("project_duration_months")
                                                )}
                                            </div>
                                            {formData.project_type === "Consultancy" &&
                                                (Number(formData.project_duration_months) > 0 ||
                                                    Number(formData.project_duration_days) > 0) && (
                                                    <p className="text-sm text-zinc-600 dark:text-zinc-400">
                                                        {(() => {
                                                            const months = Number(formData.project_duration_months) || 0;
                                                            const days = Number(formData.project_duration_days) || 0;
                                                            const totalDays = months * 30 + days;
                                                            return `${months}m and ${days}d = ${totalDays} days total`;
                                                        })()}
                                                    </p>
                                                )}
                                            <div className="grid grid-cols-1 md:grid-cols-2 gap-x-5 gap-y-4">
                                                {renderField("prj_start_date")}
                                                {renderField("prj_end_date")}
                                            </div>
                                            {isStaffRnD && (
                                                <div className="space-y-4 pt-6 border-t border-zinc-200 dark:border-zinc-700">
                                                    <h3 className="text-base font-bold uppercase text-zinc-900 dark:text-zinc-100">
                                                        Account Details
                                                    </h3>
                                                    {renderField(
                                                        "is_the_account_type_pfms",
                                                    )}
                                                    {formData.is_the_account_type_pfms ===
                                                        "Yes" && (
                                                            <div className="grid grid-cols-1 md:grid-cols-2 gap-x-5 gap-y-4">
                                                                {renderField(
                                                                    "scheme_name",
                                                                )}
                                                                {renderField(
                                                                    "enter_scheme_number",
                                                                )}
                                                            </div>
                                                        )}
                                                    {formData.is_the_account_type_pfms ===
                                                        "No" && (
                                                            <div className="grid grid-cols-1 md:grid-cols-2 gap-x-5 gap-y-4">
                                                                {renderField(
                                                                    "account_number",
                                                                )}
                                                                {renderField(
                                                                    "bank_name",
                                                                )}
                                                            </div>
                                                        )}
                                                    {docname && (
                                                        <div className="flex justify-end pt-2">
                                                            <FrappeButton
                                                                variant="primary"
                                                                disabled={
                                                                    isSavingPfms
                                                                }
                                                                onClick={async () => {
                                                                    if (
                                                                        !docname
                                                                    )
                                                                        return;
                                                                    setIsSavingPfms(
                                                                        true,
                                                                    );
                                                                    try {
                                                                        await updatePfmsFields(
                                                                            {
                                                                                docname:
                                                                                    docname,
                                                                                is_the_account_type_pfms:
                                                                                    formData.is_the_account_type_pfms ||
                                                                                    "",
                                                                                scheme_name:
                                                                                    formData.scheme_name ||
                                                                                    "",
                                                                                enter_scheme_number:
                                                                                    formData.enter_scheme_number ||
                                                                                    "",
                                                                                account_number:
                                                                                    formData.account_number ||
                                                                                    "",
                                                                                bank_name:
                                                                                    formData.bank_name ||
                                                                                    "",
                                                                            },
                                                                        );
                                                                        alert(
                                                                            "Account details saved successfully.",
                                                                        );
                                                                    } catch (e: any) {
                                                                        setErrorModal({
                                                                            open: true,
                                                                            title: "Failed to Save Account Details",
                                                                            message: parseFrappeError(e),
                                                                        });
                                                                    } finally {
                                                                        setIsSavingPfms(
                                                                            false,
                                                                        );
                                                                    }
                                                                }}
                                                            >
                                                                {isSavingPfms
                                                                    ? "Saving..."
                                                                    : "Save Account Details"}
                                                            </FrappeButton>
                                                        </div>
                                                    )}
                                                </div>
                                            )}
                                        </FrappeCard>
                                        {renderNextPrevButtons(false, true)}
                                    </div>

                                    <div
                                        className={
                                            activeTab === 1 ? "block" : "hidden"
                                        }
                                    >
                                        <FrappeCard className="overflow-hidden p-5 space-y-5">
                                            <h2 className="-mx-5 -mt-5 mb-2 px-5 py-3 bg-[#FFF8F1] dark:bg-zinc-800/60 border-b border-[var(--psd-border)] border-l-[3px] border-l-[var(--psd-accent)] font-sans text-[14px] font-bold tracking-tight text-[var(--psd-heading)] flex items-center gap-3">
                                                <span className="inline-block w-1 h-5 bg-[var(--psd-accent)] rounded-full flex-shrink-0" />
                                                2. Investigators & Collaborators
                                            </h2>
                                            <div className="overflow-hidden border border-zinc-300 dark:border-zinc-700 rounded-xl shadow-sm bg-white dark:bg-zinc-900">
                                                <div className="px-5 py-3 bg-[#FFF8F1] dark:bg-zinc-800/60 border-b border-[var(--psd-border)] border-l-[3px] border-l-[var(--psd-accent)] flex items-center gap-3">
                                                    <h3 className="text-[14px] font-bold tracking-tight text-[var(--psd-heading)]">
                                                        Principal Investigator (PI)
                                                    </h3>
                                                    {isFetchingPiDetails && (
                                                        <span className="inline-flex items-center gap-1.5 text-xs text-primary font-medium animate-pulse">
                                                            <svg className="h-3 w-3 animate-spin" viewBox="0 0 24 24" fill="none"><circle cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="3" className="opacity-25" /><path d="M4 12a8 8 0 018-8" stroke="currentColor" strokeWidth="3" strokeLinecap="round" /></svg>
                                                            Fetching PI details…
                                                        </span>
                                                    )}
                                                </div>
                                                <div className="p-5 space-y-8">
                                                    {renderPiField("pi_webmail")}
                                                    <div className="grid grid-cols-1 md:grid-cols-2 gap-x-8 gap-y-4 pt-4 border-t border-dashed border-zinc-400 dark:border-zinc-600">
                                                        {renderPiField(
                                                            "principal_investigator_name",
                                                        )}
                                                        {renderPiField(
                                                            "pi_employee_id",
                                                        )}
                                                        {renderPiField(
                                                            "designation",
                                                        )}
                                                        {renderPiField(
                                                            "applicant_department",
                                                        )}
                                                        {renderField(
                                                            "pi_userid",
                                                        )}
                                                    </div>
                                                </div>
                                            </div>
                                            {isMentorEligible && (
                                                <div className="overflow-hidden border border-zinc-300 dark:border-zinc-700 rounded-xl shadow-sm bg-white dark:bg-zinc-900">
                                                    <div className="px-5 py-3 bg-[#FFF8F1] dark:bg-zinc-800/60 border-b border-[var(--psd-border)] border-l-[3px] border-l-[var(--psd-accent)] flex items-center gap-3">
                                                        <h3 className="text-[14px] font-bold tracking-tight text-[var(--psd-heading)]">
                                                            Mentor
                                                        </h3>
                                                    </div>
                                                    <div className="p-5 space-y-8">
                                                        <div className="grid grid-cols-1 md:grid-cols-2 gap-x-8 gap-y-4">
                                                            <div className="space-y-1.5">
                                                                <label
                                                                    htmlFor="mentor_user_id"
                                                                    className="block text-[12.5px] font-semibold tracking-normal text-[var(--psd-heading)]"
                                                                >
                                                                    Mentor
                                                                    <span className="text-red-500 ml-0.5 normal-case">*</span>
                                                                </label>
                                                                <FormSelect
                                                                    id="mentor_user_id"
                                                                    name="mentor_user_id"
                                                                    className={selectClasses}
                                                                    required
                                                                    disabled={!isEditMode}
                                                                    value={formData.mentor_user_id || ""}
                                                                    onChange={(e) =>
                                                                        handleFieldChangeWithSideEffects("mentor_user_id", e.target.value)
                                                                    }
                                                                >
                                                                    <option value="">
                                                                        {mentorOptionsLoading ? "Loading…" : "Select mentor..."}
                                                                    </option>
                                                                    {mentorOptions.map((opt) => (
                                                                        <option key={opt.name} value={opt.name}>
                                                                            {opt.full_name || opt.name}
                                                                        </option>
                                                                    ))}
                                                                    {formData.mentor_user_id &&
                                                                        !mentorOptions.some((opt) => opt.name === formData.mentor_user_id) && (
                                                                            <option value={formData.mentor_user_id}>{formData.mentor_user_id}</option>
                                                                        )}
                                                                </FormSelect>
                                                                <p className="text-[11.5px] text-[var(--psd-body)] mt-1 leading-relaxed">
                                                                    Must be a Permanent Employee. Your mentor will review and approve applications on your behalf.
                                                                </p>
                                                            </div>
                                                        </div>
                                                    </div>
                                                </div>
                                            )}
                                            <div className="space-y-8">
                                                <div className="space-y-4">
                                                    {renderField("is_additional_pi")}
                                                    {formData.is_additional_pi ===
                                                        "Yes" && (
                                                            <>
                                                                <div className="flex items-start justify-between gap-4 px-4 py-3 rounded-xl bg-blue-50 border border-blue-200 dark:bg-blue-950/30 dark:border-blue-800">
                                                                    <p className="text-xs text-blue-700 dark:text-blue-300 leading-relaxed">
                                                                        <span className="font-semibold">Note:</span> In-house IIT Guwahati PIs are not required to register. If an <span className="font-semibold">external or other PI</span> is not found in the list, they must first be registered as a stakeholder.
                                                                    </p>
                                                                    <button
                                                                        type="button"
                                                                        onClick={() => window.open(`${window.location.origin}/universal-registration`, "_blank")}
                                                                        className="shrink-0 inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg bg-blue-600 hover:bg-blue-700 text-white transition-colors shadow-sm"
                                                                    >
                                                                        <svg xmlns="http://www.w3.org/2000/svg" className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}><path strokeLinecap="round" strokeLinejoin="round" d="M18 9v3m0 0v3m0-3h3m-3 0h-3m-2-5a4 4 0 11-8 0 4 4 0 018 0zM3 20a6 6 0 0112 0v1H3v-1z" /></svg>
                                                                        Register New User
                                                                    </button>
                                                                </div>
                                                                <MemoizedCollaboratorTable
                                                                    tableName="additional_pi_table"
                                                                    title="Details of Additional PI(s)"
                                                                    tableData={
                                                                        formData.additional_pi_table
                                                                    }
                                                                    piOptions={
                                                                        linkOptions[
                                                                        "pi_webmail"
                                                                        ]
                                                                    }
                                                                    onCollaboratorChange={
                                                                        isEditMode
                                                                            ? handleCollaboratorChange
                                                                            : () => { }
                                                                    }
                                                                    onRowChange={
                                                                        isEditMode
                                                                            ? handleTableRowChange
                                                                            : () => { }
                                                                    }
                                                                    onAddRow={
                                                                        isEditMode
                                                                            ? addTableRow
                                                                            : () => { }
                                                                    }
                                                                    onDeleteRow={
                                                                        isEditMode
                                                                            ? deleteTableRow
                                                                            : () => { }
                                                                    }
                                                                />
                                                            </>
                                                        )}
                                                </div>
                                                <div className="space-y-4">
                                                    {renderField("has_co_pi")}
                                                    {formData.has_co_pi === "Yes" && (
                                                        <>
                                                            <div className="flex items-start justify-between gap-4 px-4 py-3 rounded-xl bg-blue-50 border border-blue-200 dark:bg-blue-950/30 dark:border-blue-800">
                                                                <p className="text-xs text-blue-700 dark:text-blue-300 leading-relaxed">
                                                                    <span className="font-semibold">Note:</span> In-house IIT Guwahati Co-PIs are not required to register. If an <span className="font-semibold">external or other Co-PI</span> is not found in the list, they must first be registered as a stakeholder.
                                                                </p>
                                                                <button
                                                                    type="button"
                                                                    onClick={() => window.open(`${window.location.origin}/universal-registration`, "_blank")}
                                                                    className="shrink-0 inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg bg-blue-600 hover:bg-blue-700 text-white transition-colors shadow-sm"
                                                                >
                                                                    <svg xmlns="http://www.w3.org/2000/svg" className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}><path strokeLinecap="round" strokeLinejoin="round" d="M18 9v3m0 0v3m0-3h3m-3 0h-3m-2-5a4 4 0 11-8 0 4 4 0 018 0zM3 20a6 6 0 0112 0v1H3v-1z" /></svg>
                                                                    Register New User
                                                                </button>
                                                            </div>
                                                            <MemoizedCollaboratorTable
                                                                tableName="co_investigator_table"
                                                                title="Details of Co-PI(s)"
                                                                tableData={
                                                                    formData.co_investigator_table
                                                                }
                                                                piOptions={
                                                                    linkOptions[
                                                                    "pi_webmail"
                                                                    ]
                                                                }
                                                                onCollaboratorChange={
                                                                    isEditMode
                                                                        ? handleCollaboratorChange
                                                                        : () => { }
                                                                }
                                                                onRowChange={
                                                                    isEditMode
                                                                        ? handleTableRowChange
                                                                        : () => { }
                                                                }
                                                                onAddRow={
                                                                    isEditMode
                                                                        ? addTableRow
                                                                        : () => { }
                                                                }
                                                                onDeleteRow={
                                                                    isEditMode
                                                                        ? deleteTableRow
                                                                        : () => { }
                                                                }
                                                            />
                                                        </>
                                                    )}
                                                </div>
                                            </div>
                                        </FrappeCard>
                                        {renderNextPrevButtons(true, true)}
                                    </div>

                                    <div
                                        className={
                                            activeTab === 2 ? "block" : "hidden"
                                        }
                                    >
                                        <FrappeCard className="overflow-hidden p-5 space-y-5">
                                            <h2 className="-mx-5 -mt-5 mb-2 px-5 py-3 bg-[#FFF8F1] dark:bg-zinc-800/60 border-b border-[var(--psd-border)] border-l-[3px] border-l-[var(--psd-accent)] font-sans text-[14px] font-bold tracking-tight text-[var(--psd-heading)] flex items-center gap-3">
                                                <span className="inline-block w-1 h-5 bg-[var(--psd-accent)] rounded-full flex-shrink-0" />
                                                3. Proposed Budget
                                            </h2>
                                            {formData.project_type?.toLowerCase() === "consultancy" && (
                                                <div className="flex items-center gap-2 px-3 py-2 rounded-lg bg-amber-50 border border-amber-200 dark:bg-amber-950/30 dark:border-amber-800 text-amber-700 dark:text-amber-400 text-xs font-medium">
                                                    <span>⚠️</span>
                                                    <span>Consultancy projects use a single read-only budget column calculated from consultancy inputs. Duration months/days do not split this budget into years.</span>
                                                </div>
                                            )}
                                            <p className="font-semibold text-sm text-zinc-700 dark:text-zinc-300">
                                                {isConsultancyProject
                                                    ? "Provide the single proposed budget breakup for this consultancy project."
                                                    : "Provide a detailed year-wise breakup of the proposed budget."}
                                            </p>
                                            <MemoizedBudgetTable
                                                tableData={budgetTableData}
                                                budgetYears={budgetYears}
                                                budgetHeadOptions={
                                                    budgetHeadOptions
                                                }
                                                onRowChange={
                                                    isEditMode
                                                        ? handleBudgetRowChange
                                                        : () => { }
                                                }
                                                onAddRow={
                                                    isEditMode
                                                        ? addBudgetRow
                                                        : () => { }
                                                }
                                                onDeleteRow={
                                                    isEditMode
                                                        ? deleteTableRow
                                                        : () => { }
                                                }
                                                onAddYear={
                                                    isEditMode
                                                        ? addBudgetYear
                                                        : () => { }
                                                }
                                                onDeleteYear={
                                                    isEditMode
                                                        ? deleteLastBudgetYear
                                                        : () => { }
                                                }
                                                getYearTotal={getYearTotal}
                                                totalBudgetAmount={
                                                    totalBudgetAmount
                                                }
                                                allowYearActions={!isConsultancyProject}
                                                readOnly={isConsultancyProject}
                                                headLabels={consultancyHeadLabels}
                                            />
                                            {isConsultancyProject && formData.consultancy_category?.startsWith("Category D") && (
                                                <p className="text-xs text-[var(--psd-body)]">
                                                    Overhead = Institute Share + Overhead on Consultancy Fee + Overhead on Operational Expense.
                                                </p>
                                            )}
                                            {showMoneyReceived && (
                                                <div className="space-y-4 border-t border-zinc-300 dark:border-zinc-700 pt-6">
                                                    {renderField("money_recieved")}
                                                    {quickFundActive && (
                                                        <>
                                                            <p className="text-xs text-[var(--psd-body)]">
                                                                The separate Fund Sanction step is skipped. Fill the sanction and received details below — they are saved with this registration, and both are approved and sent to Accounts automatically when the project is approved — no separate approval is needed.
                                                            </p>
                                                            <QuickFundSection
                                                                value={quickFund}
                                                                onChange={setQuickFund}
                                                                budgetRows={budgetTableData}
                                                                yearCount={budgetYears.length}
                                                                defaultBankAccount={formData.account_number || formData.enter_scheme_number || ""}
                                                                projectRef={docname || ""}
                                                                disabled={!isEditMode}
                                                            />
                                                        </>
                                                    )}
                                                </div>
                                            )}
                                            <div className="space-y-6 border-t border-zinc-300 dark:border-zinc-700 pt-8">
                                                <div>
                                                    <p className="font-semibold text-sm text-zinc-700 dark:text-zinc-300">
                                                        Enter the details of Equipment and Manpower (Optional)
                                                    </p>
                                                    <p className="mt-0.5 text-[11.5px] leading-relaxed text-[var(--psd-body)]">
                                                        Only fill these if the project will buy equipment or hire staff. Leave both unticked otherwise.
                                                    </p>
                                                </div>
                                                {renderField(
                                                    "equipment_checkbox",
                                                )}
                                                {(formData.equipment_checkbox ===
                                                    true ||
                                                    formData.equipment_checkbox ===
                                                    1 ||
                                                    formData.equipment_checkbox ===
                                                    "1") && (
                                                        <MemoizedGenericTable
                                                            tableName={
                                                                "proposed_equipment_details"
                                                            }
                                                            columns={[
                                                                {
                                                                    key: "item_name",
                                                                    label: "Item Name*",
                                                                    type: "text",
                                                                },
                                                                {
                                                                    key: "item_description",
                                                                    label: "Description",
                                                                    type: "text",
                                                                },
                                                                {
                                                                    key: "item_quantity",
                                                                    label: "Quantity",
                                                                    type: "number",
                                                                },
                                                                {
                                                                    key: "equip_unit_cost",
                                                                    label: "Unit Cost (₹)",
                                                                    type: "number",
                                                                },
                                                                {
                                                                    key: "equip_total_unit_cost",
                                                                    label: "Total Cost (₹)",
                                                                    type: "number",
                                                                    readOnly: true,
                                                                },
                                                            ]}
                                                            newRow={{
                                                                item_name: "",
                                                                item_description:
                                                                    "",
                                                                item_quantity: "",
                                                                equip_unit_cost: "",
                                                                equip_total_unit_cost:
                                                                    "",
                                                            }}
                                                            tableData={
                                                                formData.proposed_equipment_details
                                                            }
                                                            onRowChange={
                                                                isEditMode
                                                                    ? handleEquipmentRowChange
                                                                    : () => { }
                                                            }
                                                            onFileChange={
                                                                isEditMode
                                                                    ? handleTableFileChange
                                                                    : () => { }
                                                            }
                                                            onAddRow={
                                                                isEditMode
                                                                    ? addTableRow
                                                                    : () => { }
                                                            }
                                                            onDeleteRow={
                                                                isEditMode
                                                                    ? deleteTableRow
                                                                    : () => { }
                                                            }
                                                        />
                                                    )}
                                                {renderField(
                                                    "manpower_checkbox",
                                                )}
                                                {(formData.manpower_checkbox ===
                                                    true ||
                                                    formData.manpower_checkbox ===
                                                    1 ||
                                                    formData.manpower_checkbox ===
                                                    "1") && (
                                                        <MemoizedGenericTable
                                                            tableName={
                                                                "proposed_manpower_details"
                                                            }
                                                            columns={[
                                                                {
                                                                    key: "designation_name",
                                                                    label: "Position*",
                                                                    type: "select",
                                                                    options:
                                                                        linkOptions[
                                                                        "designation_name"
                                                                        ] || [],
                                                                },
                                                                {
                                                                    key: "vacancies",
                                                                    label: "Number of Posts",
                                                                    type: "number",
                                                                },
                                                                {
                                                                    key: "manpower_salary",
                                                                    label: "Salary (₹)",
                                                                    type: "number",
                                                                },
                                                            ]}
                                                            newRow={{
                                                                designation_name:
                                                                    "",
                                                                vacancies: "",
                                                                manpower_salary: 0,
                                                            }}
                                                            tableData={
                                                                formData.proposed_manpower_details
                                                            }
                                                            onRowChange={
                                                                isEditMode
                                                                    ? handleTableRowChange
                                                                    : () => { }
                                                            }
                                                            onFileChange={
                                                                isEditMode
                                                                    ? handleTableFileChange
                                                                    : () => { }
                                                            }
                                                            onAddRow={
                                                                isEditMode
                                                                    ? addTableRow
                                                                    : () => { }
                                                            }
                                                            onDeleteRow={
                                                                isEditMode
                                                                    ? deleteTableRow
                                                                    : () => { }
                                                            }
                                                            // EDITED BY MKY | 2026-04-14 14:52 IST - START: Wire Quick Entry to manpower table
                                                            onOpenQuickEntry={
                                                                isEditMode
                                                                    ? handleOpenQuickEntry
                                                                    : undefined
                                                            }
                                                        // EDITED BY MKY | 2026-04-14 14:52 IST - END
                                                        />
                                                    )}
                                            </div>
                                        </FrappeCard>
                                        {renderNextPrevButtons(true, true)}
                                    </div>
                                    <div
                                        className={
                                            activeTab === 3 ? "block" : "hidden"
                                        }
                                    >
                                        <FrappeCard className="overflow-hidden p-5 space-y-5">
                                            <h2 className="-mx-5 -mt-5 mb-2 px-5 py-3 bg-[#FFF8F1] dark:bg-zinc-800/60 border-b border-[var(--psd-border)] border-l-[3px] border-l-[var(--psd-accent)] font-sans text-[14px] font-bold tracking-tight text-[var(--psd-heading)] flex items-center gap-3">
                                                <span className="inline-block w-1 h-5 bg-[var(--psd-accent)] rounded-full flex-shrink-0" />
                                                4. Clearance & Declaration
                                            </h2>
                                            {renderField(
                                                "needs_committee_clearance",
                                            )}
                                            {formData.needs_committee_clearance ===
                                                "Yes" && (
                                                    <div className="space-y-8 pt-8 mt-8 border-t-2 border-dashed border-zinc-400 dark:border-zinc-600">
                                                        {renderField("committees")}
                                                        {formData.committees ===
                                                            "Other" &&
                                                            renderField(
                                                                "other_committee_specify",
                                                            )}
                                                        {formData.committees ===
                                                            "Ethics Committee" && (
                                                                <>
                                                                    {renderField(
                                                                        "ethics_committee_details",
                                                                    )}
                                                                    {renderField(
                                                                        "ethics_other_details",
                                                                    )}
                                                                </>
                                                            )}
                                                        {formData.committees ===
                                                            "Biosafety Committee" && (
                                                                <>
                                                                    {renderField(
                                                                        "biosafety_category",
                                                                    )}
                                                                    {renderField(
                                                                        "declaration_html",
                                                                    )}
                                                                </>
                                                            )}
                                                    </div>
                                                )}
                                        </FrappeCard>
                                        {renderNextPrevButtons(true, true)}
                                    </div>
                                    <div
                                        className={
                                            activeTab === 4 ? "block" : "hidden"
                                        }
                                    >
                                        <FrappeCard className="space-y-10">
                                            <div className="space-y-6">
                                                {renderField(
                                                    "have_sanction_details",
                                                )}

                                                {formData.have_sanction_details ===
                                                    "Yes" && (
                                                        <FrappeCard className="overflow-hidden p-6 space-y-6 !shadow-sm border-zinc-300 dark:border-zinc-700">
                                                            <h3 className="-mx-6 -mt-6 mb-2 px-6 py-4 bg-[#FFF8F1] dark:bg-zinc-800/60 border-b border-[var(--psd-border)] border-l-[3px] border-l-[var(--psd-accent)] text-[14px] font-bold tracking-tight text-[var(--psd-heading)]">
                                                                Sanction Details
                                                            </h3>

                                                            <div className="grid grid-cols-1 md:grid-cols-2 gap-8">
                                                                {renderFields(
                                                                    tabFieldGroups.sanction,
                                                                )}
                                                            </div>

                                                            <div className="space-y-4">
                                                                <MemoizedGenericTable
                                                                    tableName={
                                                                        "sanctioned_budget_breakup"
                                                                    }
                                                                    columns={[
                                                                        {
                                                                            key: "head",
                                                                            label: "Budget Head",
                                                                            type: "text",
                                                                        },
                                                                        {
                                                                            key: "amount",
                                                                            label: "Amount (₹)",
                                                                            type: "number",
                                                                        },
                                                                    ]}
                                                                    newRow={{
                                                                        head: "",
                                                                        amount: 0,
                                                                    }}
                                                                    tableData={
                                                                        formData.sanctioned_budget_breakup
                                                                    }
                                                                    onRowChange={
                                                                        handleTableRowChange
                                                                    }
                                                                    onFileChange={
                                                                        handleTableFileChange
                                                                    }
                                                                    onAddRow={
                                                                        addTableRow
                                                                    }
                                                                    onDeleteRow={
                                                                        deleteTableRow
                                                                    }
                                                                />
                                                            </div>

                                                            <div className="space-y-4">
                                                                <MemoizedGenericTable
                                                                    tableName={
                                                                        "sanction_related_files"
                                                                    }
                                                                    columns={[
                                                                        {
                                                                            key: "file",
                                                                            label: "File",
                                                                            type: "file",
                                                                        },
                                                                    ]}
                                                                    newRow={{
                                                                        file: null,
                                                                    }}
                                                                    tableData={
                                                                        formData.sanction_related_files
                                                                    }
                                                                    onRowChange={
                                                                        handleTableRowChange
                                                                    }
                                                                    onFileChange={
                                                                        handleTableFileChange
                                                                    }
                                                                    onAddRow={
                                                                        addTableRow
                                                                    }
                                                                    onDeleteRow={
                                                                        deleteTableRow
                                                                    }
                                                                />
                                                            </div>
                                                        </FrappeCard>
                                                    )}
                                            </div>

                                            <div className="space-y-6">
                                                {renderField(
                                                    "have_fund_details",
                                                )}

                                                {formData.have_fund_details ===
                                                    "Yes" && (
                                                        <FrappeCard className="overflow-hidden p-6 space-y-6 !shadow-sm border-zinc-300 dark:border-zinc-700">
                                                            <h3 className="-mx-6 -mt-6 mb-2 px-6 py-4 bg-[#FFF8F1] dark:bg-zinc-800/60 border-b border-[var(--psd-border)] border-l-[3px] border-l-[var(--psd-accent)] text-[14px] font-bold tracking-tight text-[var(--psd-heading)]">
                                                                Fund Details
                                                            </h3>

                                                            <div className="grid grid-cols-1 md:grid-cols-2 gap-8">
                                                                {renderFields(
                                                                    tabFieldGroups.funds,
                                                                )}
                                                            </div>

                                                            <div className="space-y-4">
                                                                <MemoizedGenericTable
                                                                    tableName={
                                                                        "fund_transactions"
                                                                    }
                                                                    columns={[
                                                                        {
                                                                            key: "installmentNo",
                                                                            label: "Installment No.",
                                                                            type: "text",
                                                                        },
                                                                        {
                                                                            key: "dateReceived",
                                                                            label: "Date Received",
                                                                            type: "date",
                                                                        },
                                                                        {
                                                                            key: "amount",
                                                                            label: "Amount (₹)",
                                                                            type: "number",
                                                                        },
                                                                    ]}
                                                                    newRow={{
                                                                        installmentNo:
                                                                            "",
                                                                        dateReceived:
                                                                            "",
                                                                        amount: 0,
                                                                    }}
                                                                    tableData={
                                                                        formData.fund_transactions
                                                                    }
                                                                    onRowChange={
                                                                        handleTableRowChange
                                                                    }
                                                                    onFileChange={
                                                                        handleTableFileChange
                                                                    }
                                                                    onAddRow={
                                                                        addTableRow
                                                                    }
                                                                    onDeleteRow={
                                                                        deleteTableRow
                                                                    }
                                                                />
                                                            </div>
                                                        </FrappeCard>
                                                    )}
                                            </div>

                                            {/* 🟢 Instruction after saving */}
                                            <div className="p-4 mt-6 border-l-4 border-green-600 bg-green-50 text-green-900 rounded-md shadow-sm font-bold">
                                                💡 <strong>Next Step:</strong>{" "}
                                                After saving this project draft,
                                                go to the{" "}
                                                <strong>Project View</strong>{" "}
                                                page, open your specific
                                                project, and then click{" "}
                                                <strong>Submit</strong> to
                                                proceed.
                                            </div>
                                        </FrappeCard>

                                        {renderNextPrevButtons(
                                            true,
                                            false,
                                            true,
                                        )}
                                    </div>
                                </>
                            )}
                        </form>
                    </div>
                </div>

                {/* Endorsement Guidance Modal */}
                {showSubmitInsteadModal && (
                    <div className="fixed inset-0 bg-black/50 z-50 flex items-center justify-center">
                        <div className="bg-white dark:bg-zinc-900 rounded-lg shadow-2xl max-w-md w-full mx-4 border border-zinc-300 dark:border-zinc-700">
                            <div className="px-6 py-5 border-b border-zinc-200 dark:border-zinc-700 flex items-center gap-3">
                                <h2 className="text-lg font-bold text-zinc-900 dark:text-zinc-100">
                                    Endorsement Certificate
                                </h2>
                            </div>
                            <div className="px-6 py-5">
                                <p className="text-sm text-zinc-700 dark:text-zinc-300">
                                    Endorsement is optional. Generate it only if this project needs an endorsement certificate; otherwise continue with Project Registration.
                                </p>
                            </div>
                            <div className="px-6 py-4 border-t border-[#E4E4E7] dark:border-[#3F3F46] flex items-center justify-end gap-3">
                                <button
                                    type="button"
                                    onClick={() => setShowSubmitInsteadModal(false)}
                                    className="btn-neutral"
                                >
                                    Close
                                </button>
                                <button
                                    type="button"
                                    onClick={() => {
                                        setShowSubmitInsteadModal(false);
                                        endorsementCertRef.current?.scrollIntoView({ behavior: "smooth", block: "center" });
                                    }}
                                    className="btn-primary-accent"
                                >
                                    Open Endorsement
                                </button>
                            </div>
                        </div>
                    </div>
                )}

                {/* Endorsement Certificate Modal */}
                {showEndorsementModal && (
                    <div className="fixed inset-0 bg-black/60 z-50 flex items-start justify-center overflow-y-auto py-8">
                        <div className="relative bg-white dark:bg-[#27272A] rounded-2xl shadow-2xl max-w-[240mm] w-full mx-4 border border-[var(--psd-border)] overflow-hidden">
                            {/* Modal Header */}
                            <div className="h-[3px] bg-gradient-to-r from-[var(--psd-primary)] via-[#2563EB] to-transparent" />
                            <div className="bg-[#FAFAF9] dark:bg-[#27272A] border-b border-[#E4E4E7] dark:border-[#3F3F46] px-6 py-4 flex items-center justify-between">
                                <h2 className="text-[15px] font-bold text-[#3F3F46] dark:text-[#E4E4E7]">
                                    Endorsement Certificate
                                </h2>
                                <button
                                    onClick={() =>
                                        setShowEndorsementModal(false)
                                    }
                                    className="p-2 hover:bg-[#F4F4F5] dark:hover:bg-[#3F3F46] rounded-lg transition-colors"
                                    title="Close"
                                >
                                    <X className="h-5 w-5 text-[#71717A] dark:text-[#A1A1AA]" />
                                </button>
                            </div>
                            {/* Guidance message */}
                            <div className="flex gap-3 px-6 py-3 bg-amber-50 border-b border-amber-200 text-amber-800 text-xs leading-relaxed">
                                <div className="space-y-1">
                                    <p><span className="font-semibold">Endorsement is optional.</span> Use this certificate only when the project requires it.</p>
                                    <p><span className="font-semibold">For project registration:</span> close this panel and use the main <span className="font-semibold">Submit</span> button on the final step.</p>
                                </div>
                            </div>
                            {/* Modal Body */}
                            <div className="p-0" ref={endorsementCertRef}>
                                <EndorsementCertificate
                                    proposalId={docname || "IITG-"}
                                    sessionId={endorsementSessionId}
                                    piName={
                                        formData.principal_investigator_name
                                    }
                                    piDesignation={formData.designation}
                                    piDepartment={formData.applicant_department}
                                    coPiName={
                                        formData.co_investigator_table?.[0]
                                            ?.copi_name || ""
                                    }
                                    coPiDesignation={
                                        formData.co_investigator_table?.[0]
                                            ?.copi_designation || ""
                                    }
                                    coPiDepartment={
                                        formData.co_investigator_table?.[0]
                                            ?.copi_department || ""
                                    }
                                    projectTitle={formData.project_title}
                                    fundingAgency={formData.funding_agen}
                                    duration={
                                        formData.project_type === "Consultancy"
                                            ? `${formData.project_duration_days} days`
                                            : `${formData.project_duration_months} months`
                                    }
                                    totalCost={String(
                                        budgetTableData.reduce(
                                            (acc: number, row: any) =>
                                                acc +
                                                (row.years || []).reduce(
                                                    (sum: number, val: any) =>
                                                        sum + Number(val || 0),
                                                    0,
                                                ),
                                            0,
                                        ),
                                    )}
                                />
                            </div>
                            {/* Modal Footer */}
                            <div className="bg-white dark:bg-zinc-900 border-t border-zinc-300 dark:border-zinc-700 px-6 py-4 rounded-b-lg">
                                <div className="flex items-center justify-end">
                                    <button
                                        type="button"
                                        disabled={isSubmitting}
                                        onClick={async () => {
                                            setIsSubmitting(true);
                                            try {
                                                const { doc_data, files } =
                                                    await prepareDataWithFiles();

                                                const savedBodyHtml = await getEndorsementDraft(
                                                    endorsementSessionId,
                                                    currentUser || "guest",
                                                );

                                                const budgetTotal = (formData.proposed_budget_breakup || []).reduce(
                                                    (acc: number, row: any) =>
                                                        acc + (row.years || []).reduce(
                                                            (sum: number, val: any) => sum + Number(val || 0), 0,
                                                        ),
                                                    0,
                                                );

                                                const html_content = getEndorsementHtml({
                                                    proposalId: docname || "IITG-",
                                                    piName: formData.principal_investigator_name,
                                                    piDesignation: formData.designation,
                                                    piDepartment: formData.applicant_department,
                                                    coPiName: formData.co_investigator_table?.[0]?.copi_name || "",
                                                    coPiDesignation: formData.co_investigator_table?.[0]?.copi_designation || "",
                                                    coPiDepartment: formData.co_investigator_table?.[0]?.copi_department || "",
                                                    projectTitle: formData.project_title,
                                                    fundingAgency: formData.funding_agen,
                                                    duration:
                                                        formData.project_type === "Consultancy"
                                                            ? `${formData.project_duration_days} days`
                                                            : `${formData.project_duration_months} months`,
                                                    totalCost: String(budgetTotal),
                                                    bodyHtml: savedBodyHtml || undefined,
                                                });

                                                await saveEndorsementDraft({
                                                    doc_data: JSON.stringify(doc_data),
                                                    html_content,
                                                    files: files.length > 0 ? files : null,
                                                    endorsement: 1,
                                                });
                                                setShowEndorsementModal(false);
                                            } catch (err: any) {
                                                setErrorModal({
                                                    open: true,
                                                    title: "Endorsement Failed",
                                                    message: parseFrappeError(err),
                                                });
                                            } finally {
                                                setIsSubmitting(false);
                                            }
                                        }}
                                        className="px-6 py-3 rounded-md font-bold text-sm bg-primary text-primary-foreground hover:bg-primary/90 transition-all shadow-sm disabled:opacity-50 disabled:cursor-not-allowed"
                                    >
                                        {isSubmitting ? "Submitting..." : "Submit"}
                                    </button>
                                </div>
                            </div>
                        </div>
                    </div>
                )}

                {/* Preview Modal */}
                {showPreviewModal && docname && (
                    <div className="fixed inset-0 z-[99999] flex items-center justify-center bg-black/60 p-4 sm:p-6 overflow-hidden">
                        <div className="bg-white dark:bg-[#27272A] rounded-2xl shadow-2xl flex flex-col w-full max-w-7xl h-full max-h-screen border border-[var(--psd-border)] overflow-hidden">
                            {/* Header accent */}
                            <div className="h-[3px] bg-gradient-to-r from-[var(--psd-primary)] via-[#2563EB] to-transparent shrink-0" />
                            {/* Header */}
                            <div className="flex justify-between items-center px-6 py-4 border-b border-[#E4E4E7] dark:border-[#3F3F46] bg-[#FAFAF9] dark:bg-[#27272A] z-10 shrink-0">
                                <div>
                                    <h2 className="text-[15px] font-bold text-[#3F3F46] dark:text-[#E4E4E7]">
                                        Project Preview
                                    </h2>
                                    <p className="text-[11px] text-[#71717A] dark:text-[#A1A1AA] mt-0.5">Review your draft. Click Submit when ready to finalize Registration.</p>
                                </div>
                                <button
                                    onClick={() => setShowPreviewModal(false)}
                                    className="p-2 text-[#71717A] hover:text-[#3F3F46] dark:hover:text-[#E4E4E7] hover:bg-[#F4F4F5] dark:hover:bg-[#3F3F46] rounded-lg transition-colors"
                                >
                                    <X className="w-5 h-5" />
                                </button>
                            </div>

                            {/* Body */}
                            <div className="flex-1 overflow-y-auto w-full relative bg-[#FAFAF9] dark:bg-[#18181B] project-preview-wrapper">
                                <style>
                                    {`
                                    .project-preview-wrapper header button {
                                        display: none !important;
                                    }
                                    `}
                                </style>
                                <div className="w-full min-h-full">
                                    <ProjectDetailsView projectName={docname} backUrl="" backLabel="" />
                                </div>
                            </div>

                            {/* Footer */}
                            <div className="form-action-bar shrink-0 justify-end gap-3">
                                <button
                                    onClick={() => setShowPreviewModal(false)}
                                    className="btn-neutral"
                                >
                                    Continue Editing
                                </button>
                                <button
                                    onClick={() => {
                                        setShowSubmitCommentModal(true);
                                    }}
                                    disabled={isSubmitting || isFinalSubmitting}
                                    className="btn-primary-accent disabled:opacity-50 disabled:cursor-not-allowed"
                                >
                                    {isFinalSubmitting ? "Submitting..." : "Submit Project"}
                                </button>
                            </div>
                        </div>
                    </div>
                )}

                {/* ============================================================ */}
                {/* EDITED BY MKY | 2026-04-14 14:52 IST                           */}
                {/* START OF EDIT — Quick Entry Modal                            */}
                {/* ============================================================ */}
                {quickEntryState?.isOpen && (
                    <div className="fixed inset-0 bg-black/60 flex items-center justify-center z-[9999999] p-4">
                        <div className="bg-white dark:bg-[#27272A] border border-[var(--psd-border)] p-6 rounded-2xl shadow-xl w-full max-w-sm overflow-hidden">
                            <div className="h-[2px] -mx-6 -mt-6 mb-5 bg-gradient-to-r from-[var(--psd-primary)] to-transparent" />
                            <h3 className="text-[13px] font-bold mb-4 text-[#3F3F46] dark:text-[#E4E4E7]">
                                Create New Designation
                            </h3>
                            <input
                                type="text"
                                autoFocus
                                placeholder="Enter designation name..."
                                maxLength={140}
                                value={quickEntryState.pendingValue}
                                onChange={(e) => setQuickEntryState(prev => prev ? { ...prev, pendingValue: e.target.value } : null)}
                                className={`${inputClasses} w-full mb-4`}
                            />
                            <CharLimitAlert value={quickEntryState.pendingValue} maxLength={140} className="-mt-3 mb-3" />
                            <div className="flex justify-end gap-2">
                                <button
                                    onClick={() => setQuickEntryState(null)}
                                    disabled={quickEntryState.isSubmitting}
                                    className="btn-neutral"
                                >
                                    Cancel
                                </button>
                                <button
                                    onClick={handleQuickEntrySave}
                                    disabled={quickEntryState.isSubmitting || !quickEntryState.pendingValue.trim()}
                                    className="btn-primary-accent disabled:opacity-50"
                                >
                                    {quickEntryState.isSubmitting ? "Saving..." : "Save"}
                                </button>
                            </div>
                        </div>
                    </div>
                )}
                {/* END OF EDIT — MKY | 2026-04-14 14:52 IST */}
                {/* ============================================================ */}

                {/* Final Submission Comment Modal */}
                {showSubmitCommentModal && (
                    <div className="fixed inset-0 bg-black/60 flex items-center justify-center z-[9999999] p-4">
                        <div className="bg-white dark:bg-[#27272A] border border-[var(--psd-border)] p-6 rounded-2xl shadow-xl w-full max-w-md overflow-hidden">
                            <div className="h-[2px] -mx-6 -mt-6 mb-5 bg-gradient-to-r from-[var(--psd-primary)] to-transparent" />
                            <h3 className="text-[13px] font-bold mb-1.5 text-[#3F3F46] dark:text-[#E4E4E7]">
                                Confirm Submit
                            </h3>
                            <p className="mb-4 text-[12px] text-[#71717A] dark:text-[#A1A1AA]">
                                Please provide a comment for this submission.
                            </p>
                            <textarea
                                id="finalSubmitComment"
                                placeholder="Enter your comment here..."
                                maxLength={65535}
                                className="w-full mb-4 min-h-[100px] border border-[var(--psd-border)] bg-white dark:bg-[#27272A] text-[#18181B] dark:text-[#E4E4E7] focus:outline-none focus:border-[var(--psd-primary)] focus:ring-[3px] focus:ring-[var(--psd-primary)]/12 p-3 rounded-lg text-[13px] font-medium resize-none"
                            />
                            <div className="flex justify-end gap-3">
                                <button
                                    className="btn-neutral"
                                    onClick={() => setShowSubmitCommentModal(false)}
                                    disabled={isFinalSubmitting}
                                >
                                    Cancel
                                </button>
                                <button
                                    className="btn-primary-accent disabled:opacity-50 cursor-pointer"
                                    onClick={async () => {
                                        const commentEl = document.getElementById("finalSubmitComment") as HTMLTextAreaElement;
                                        const comment = commentEl ? commentEl.value : "";
                                        if (!comment.trim()) return;

                                        setIsFinalSubmitting(true);
                                        try {
                                            await submitProjectRegistration({ docname: docname, comment: comment });
                                            setShowSubmitCommentModal(false);
                                            setShowPreviewModal(false);
                                            navigate(`/project-details/${docname}`);
                                        } catch (err: any) {
                                            setErrorModal({
                                                open: true,
                                                title: "Submission Failed",
                                                message: parseFrappeError(err),
                                            });
                                        } finally {
                                            setIsFinalSubmitting(false);
                                        }
                                    }}
                                    disabled={isFinalSubmitting}
                                >
                                    {isFinalSubmitting ? "Submitting..." : "Submit"}
                                </button>
                            </div>
                        </div>
                    </div>
                )}
            </main>

            {/* Add Funding Agency Sheet */}
            <Sheet open={showFundingAgencySheet} onOpenChange={setShowFundingAgencySheet}>
                <SheetContent side="right" className="w-full sm:max-w-lg overflow-y-auto">
                    <SheetHeader className="pb-4 border-b border-zinc-200 dark:border-zinc-800">
                        <SheetTitle>Register Funding Agency</SheetTitle>
                    </SheetHeader>
                    <div className="flex flex-col gap-4 p-6">
                        {/* Funding Agency Name */}
                        {(() => {
                            const typedName = newAgencyData.funding_agency_name?.trim().toLowerCase() ?? "";
                            const existingName = duplicateAgency?.funding_agency_name?.trim().toLowerCase() ?? "";
                            const existingPrefix = existingName.split(" - ")[0].trim();
                            const existingInitials = duplicateAgency?.funding_agency_initials?.trim().toLowerCase() ?? "";
                            const hasDupe = !!duplicateAgency && (existingName === typedName || existingPrefix === typedName || existingInitials === typedName || (typedName.length >= 3 && existingName.includes(typedName)));
                            return (
                                <div className="flex flex-col gap-1.5">
                                    <label className="text-xs font-semibold uppercase tracking-wider text-zinc-600 dark:text-zinc-400">Funding Agency Name <span className="text-red-500">*</span></label>
                                    <input type="text" value={newAgencyData.funding_agency_name || ""} onChange={(e) => handleAgencyFieldChange("funding_agency_name", e.target.value)}
                                        maxLength={140}
                                        className={`w-full border rounded-md px-3 py-2 text-sm focus:outline-none focus:ring-2 bg-white dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100 transition-colors ${hasDupe ? "border-red-400 dark:border-red-500 focus:ring-red-300" : "border-zinc-300 dark:border-zinc-700 focus:ring-primary/30"}`} />
                                    <CharLimitAlert value={newAgencyData.funding_agency_name} maxLength={140} />
                                    {hasDupe && <p className="text-xs text-red-500 font-medium">Duplicate: "{duplicateAgency!.funding_agency_name}" already exists.</p>}
                                </div>
                            );
                        })()}

                        {/* Initials */}
                        {(() => {
                            const typedInitials = newAgencyData.funding_agency_initials?.trim().toLowerCase() ?? "";
                            const existingInitials = duplicateAgency?.funding_agency_initials?.trim().toLowerCase() ?? "";
                            const hasDupe = !!duplicateAgency && typedInitials.length >= 1 && existingInitials === typedInitials;
                            return (
                                <div className="flex flex-col gap-1.5">
                                    <label className="text-xs font-semibold uppercase tracking-wider text-zinc-600 dark:text-zinc-400">Initials / Abbreviation</label>
                                    <input type="text" value={newAgencyData.funding_agency_initials || ""} onChange={(e) => handleAgencyFieldChange("funding_agency_initials", e.target.value)}
                                        maxLength={140}
                                        className={`w-full border rounded-md px-3 py-2 text-sm focus:outline-none focus:ring-2 bg-white dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100 transition-colors ${hasDupe ? "border-red-400 dark:border-red-500 focus:ring-red-300" : "border-zinc-300 dark:border-zinc-700 focus:ring-primary/30"}`} />
                                    <CharLimitAlert value={newAgencyData.funding_agency_initials} maxLength={140} />
                                    {hasDupe && <p className="text-xs text-red-500 font-medium">Duplicate: "{duplicateAgency!.funding_agency_name}" already exists.</p>}
                                </div>
                            );
                        })()}

                        {/* Origin */}
                        <div className="flex flex-col gap-1.5">
                            <label className="text-xs font-semibold uppercase tracking-wider text-zinc-600 dark:text-zinc-400">Origin of Funding Agency</label>
                            <select value={newAgencyData.origin_of_funding_agency || ""} onChange={(e) => handleAgencyFieldChange("origin_of_funding_agency", e.target.value)}
                                className="w-full border border-zinc-300 dark:border-zinc-700 rounded-md px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-primary/30 bg-white dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100">
                                <option value="">— Select —</option>
                                <option value="National">National</option>
                                <option value="International">International</option>
                            </select>
                        </div>

                        {/* Funding Agency Type */}
                        <div className="flex flex-col gap-1.5">
                            <label className="text-xs font-semibold uppercase tracking-wider text-zinc-600 dark:text-zinc-400">Funding Agency Type</label>
                            <select value={newAgencyData.funding_agency_type_1 || ""} onChange={(e) => handleAgencyFieldChange("funding_agency_type_1", e.target.value)}
                                className="w-full border border-zinc-300 dark:border-zinc-700 rounded-md px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-primary/30 bg-white dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100">
                                <option value="">— Select —</option>
                                <option value="Government">Government</option>
                                <option value="Industry">Industry</option>
                                <option value="International">International</option>
                                <option value="Others">Others</option>
                            </select>
                        </div>

                        {/* Specify other type */}
                        {newAgencyData.funding_agency_type_1 === "Others" && (
                            <div className="flex flex-col gap-1.5">
                                <label className="text-xs font-semibold uppercase tracking-wider text-zinc-600 dark:text-zinc-400">Specify Type <span className="text-red-500">*</span></label>
                                <input type="text" value={newAgencyData.specify_other_funding_agency_type || ""} onChange={(e) => handleAgencyFieldChange("specify_other_funding_agency_type", e.target.value)}
                                    maxLength={140}
                                    className="w-full border border-zinc-300 dark:border-zinc-700 rounded-md px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-primary/30 bg-white dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100" />
                                <CharLimitAlert value={newAgencyData.specify_other_funding_agency_type} maxLength={140} />
                            </div>
                        )}

                        {/* Ministry — only when Government + National */}
                        {newAgencyData.funding_agency_type_1 === "Government" && newAgencyData.origin_of_funding_agency === "National" && (
                            <div className="flex flex-col gap-1.5">
                                <label className="text-xs font-semibold uppercase tracking-wider text-zinc-600 dark:text-zinc-400">Ministry / Department <span className="text-red-500">*</span></label>
                                <select value={newAgencyData.ministry_funding_agency || ""} onChange={(e) => handleAgencyFieldChange("ministry_funding_agency", e.target.value)}
                                    className="w-full border border-zinc-300 dark:border-zinc-700 rounded-md px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-primary/30 bg-white dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100">
                                    <option value="">— Select —</option>
                                    <option value="Defence">Defence</option>
                                    <option value="Education">Education</option>
                                    <option value="Water">Water</option>
                                    <option value="Health">Health</option>
                                    <option value="Others">Others</option>
                                </select>
                            </div>
                        )}

                        {/* Specify other ministry */}
                        {newAgencyData.ministry_funding_agency === "Others" && newAgencyData.funding_agency_type_1 === "Government" && newAgencyData.origin_of_funding_agency === "National" && (
                            <div className="flex flex-col gap-1.5">
                                <label className="text-xs font-semibold uppercase tracking-wider text-zinc-600 dark:text-zinc-400">Specify Ministry <span className="text-red-500">*</span></label>
                                <input type="text" value={newAgencyData.specify_other_ministry || ""} onChange={(e) => handleAgencyFieldChange("specify_other_ministry", e.target.value)}
                                    maxLength={140}
                                    className="w-full border border-zinc-300 dark:border-zinc-700 rounded-md px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-primary/30 bg-white dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100" />
                                <CharLimitAlert value={newAgencyData.specify_other_ministry} maxLength={140} />
                            </div>
                        )}

                        {/* GSTIN — only when National */}
                        {newAgencyData.origin_of_funding_agency === "National" && (
                            <div className="flex flex-col gap-1.5">
                                <label className="text-xs font-semibold uppercase tracking-wider text-zinc-600 dark:text-zinc-400">GSTIN</label>
                                <input type="text" value={newAgencyData.gstin_of_funding_agency || ""} onChange={(e) => handleAgencyFieldChange("gstin_of_funding_agency", e.target.value)}
                                    maxLength={140}
                                    className="w-full border border-zinc-300 dark:border-zinc-700 rounded-md px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-primary/30 bg-white dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100" />
                                <CharLimitAlert value={newAgencyData.gstin_of_funding_agency} maxLength={140} />
                            </div>
                        )}

                        {/* Address */}
                        <div className="flex flex-col gap-1.5">
                            <label className="text-xs font-semibold uppercase tracking-wider text-zinc-600 dark:text-zinc-400">Address</label>
                            <textarea rows={2} value={newAgencyData.fundingagency_address || ""} onChange={(e) => handleAgencyFieldChange("fundingagency_address", e.target.value)}
                                maxLength={65535}
                                className="w-full border border-zinc-300 dark:border-zinc-700 rounded-md px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-primary/30 bg-white dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100 resize-none" />
                            <CharLimitAlert value={newAgencyData.fundingagency_address} maxLength={65535} />
                        </div>

                        {/* Country */}
                        <div className="flex flex-col gap-1.5">
                            <label className="text-xs font-semibold uppercase tracking-wider text-zinc-600 dark:text-zinc-400">Country</label>
                            <CountrySelect value={newAgencyData.fundingagency_country || ""} onChange={(val) => handleAgencyFieldChange("fundingagency_country", val)} />
                        </div>

                        {/* State — only when National */}
                        {newAgencyData.origin_of_funding_agency === "National" && (
                            <div className="flex flex-col gap-1.5">
                                <label className="text-xs font-semibold uppercase tracking-wider text-zinc-600 dark:text-zinc-400">State <span className="text-red-500">*</span></label>
                                <select value={newAgencyData.fundingagency_state || ""} onChange={(e) => handleAgencyFieldChange("fundingagency_state", e.target.value)}
                                    className="w-full border border-zinc-300 dark:border-zinc-700 rounded-md px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-primary/30 bg-white dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100">
                                    <option value="">— Select State —</option>
                                    {["Andhra Pradesh", "Arunachal Pradesh", "Assam", "Bihar", "Chhattisgarh", "Goa", "Gujarat", "Haryana", "Himachal Pradesh", "Jharkhand", "Karnataka", "Kerala", "Madhya Pradesh", "Maharashtra", "Manipur", "Meghalaya", "Mizoram", "Nagaland", "Odisha", "Punjab", "Rajasthan", "Sikkim", "Tamil Nadu", "Telangana", "Tripura", "Uttar Pradesh", "Uttarakhand", "West Bengal", "Andaman and Nicobar Islands", "Chandigarh", "Dadra and Nagar Haveli and Daman and Diu", "Delhi", "Jammu and Kashmir", "Ladakh", "Lakshadweep", "Puducherry"].map(s => (
                                        <option key={s} value={s}>{s}</option>
                                    ))}
                                </select>
                            </div>
                        )}

                        {/* Postal Code */}
                        <div className="flex flex-col gap-1.5">
                            <label className="text-xs font-semibold uppercase tracking-wider text-zinc-600 dark:text-zinc-400">Postal Code</label>
                            <input type="text" value={newAgencyData.fundingagency_postalcode || ""} onChange={(e) => handleAgencyFieldChange("fundingagency_postalcode", e.target.value)}
                                maxLength={140}
                                className="w-full border border-zinc-300 dark:border-zinc-700 rounded-md px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-primary/30 bg-white dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100" />
                            <CharLimitAlert value={newAgencyData.fundingagency_postalcode} maxLength={140} />
                        </div>

                        {/* Email */}
                        <div className="flex flex-col gap-1.5">
                            <label className="text-xs font-semibold uppercase tracking-wider text-zinc-600 dark:text-zinc-400">Email</label>
                            <input type="email" value={newAgencyData.funding_agency_email || ""} onChange={(e) => handleAgencyFieldChange("funding_agency_email", e.target.value)}
                                maxLength={140}
                                className="w-full border border-zinc-300 dark:border-zinc-700 rounded-md px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-primary/30 bg-white dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100" />
                            <CharLimitAlert value={newAgencyData.funding_agency_email} maxLength={140} />
                        </div>

                        {/* Contact */}
                        <div className="flex flex-col gap-1.5">
                            <label className="text-xs font-semibold uppercase tracking-wider text-zinc-600 dark:text-zinc-400">Contact No.</label>
                            <input type="text" value={newAgencyData.funding_agency_contact_no || ""} onChange={(e) => handleAgencyFieldChange("funding_agency_contact_no", e.target.value)}
                                maxLength={140}
                                className="w-full border border-zinc-300 dark:border-zinc-700 rounded-md px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-primary/30 bg-white dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100" />
                            <CharLimitAlert value={newAgencyData.funding_agency_contact_no} maxLength={140} />
                        </div>

                    </div>
                    <SheetFooter>
                        <button
                            type="button"
                            onClick={() => { setShowFundingAgencySheet(false); setNewAgencyData({ fundingagency_country: "India" }); }}
                            className="px-4 py-2 border border-zinc-300 dark:border-zinc-700 rounded-md text-sm font-medium text-zinc-700 dark:text-zinc-300 hover:bg-zinc-50 dark:hover:bg-zinc-800 transition-colors"
                            disabled={isSavingAgency}
                        >
                            Cancel
                        </button>
                        <button
                            type="button"
                            onClick={handleSaveFundingAgency}
                            className="px-4 py-2 bg-primary text-primary-foreground rounded-md text-sm font-bold hover:bg-primary/90 disabled:opacity-50 transition-colors"
                            disabled={isSavingAgency || !!duplicateAgency}
                        >
                            {isSavingAgency ? "Saving..." : "Save"}
                        </button>
                    </SheetFooter>
                </SheetContent>
            </Sheet>

            <ErrorModal
                open={errorModal.open}
                title={errorModal.title}
                message={errorModal.message}
                onClose={() => setErrorModal((prev) => ({ ...prev, open: false }))}
            />
        </div>
    );
};

export default ProjectRegistration;
