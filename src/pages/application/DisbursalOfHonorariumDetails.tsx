import { FRAPPE_BASE_URL } from "@/utils/frappeUrl";
import { CancellationLockBanner, useCancellationFrozen } from "@/components/CancellationLock";
import React, { useState, useEffect, useCallback } from "react";
import { useNavigate, useParams } from "react-router-dom";
import {
    useFrappePostCall,
    useFrappeGetCall,
    useFrappeAuth,
} from "frappe-react-sdk";
import { disbursalOfHonorariumAPI } from "@/services/apiService";
import { getFileUrl } from "@/utils/fileUtils";
import "@/pages/dashboards/projectStaffDashboard.css";

// --- FILE SAVE HELPER (mirrors DisbursalOfHonorariumForm) ---
const uploadFileToFrappe = async (file: File): Promise<string> => {
    const fd = new FormData();
    fd.append("file", file, file.name);
    fd.append("is_private", "0");
    const response = await fetch(`${FRAPPE_BASE_URL}/api/method/upload_file`, {
        method: "POST",
        body: fd,
        headers: {
            "X-Frappe-CSRF-Token": (window as any).csrf_token || "",
        },
        credentials: "include",
    });
    const text = await response.text();
    if (!response.ok) {
        throw new Error(`File upload failed (${response.status}): ${text.slice(0, 200)}`);
    }
    const json = JSON.parse(text);
    const fileUrl = json?.message?.file_url;
    if (!fileUrl) {
        throw new Error("File upload did not return a valid file_url");
    }
    return fileUrl;
};

const callSaveApi = async (endpoint: string, formData: Record<string, any>): Promise<any> => {
    const data: Record<string, any> = {};

    for (const key in formData) {
        const value = formData[key];

        if (value instanceof File) {
            const fileUrl = await uploadFileToFrappe(value);
            data[key] = fileUrl;
        } else if (Array.isArray(value)) {
            data[key] = await Promise.all(
                value.map(async (row: any) => {
                    const cleanRow: Record<string, any> = {};
                    for (const rowKey in row) {
                        const rowVal = row[rowKey];
                        if (rowVal instanceof File) {
                            cleanRow[rowKey] = await uploadFileToFrappe(rowVal);
                        } else {
                            cleanRow[rowKey] = rowVal;
                        }
                    }
                    return cleanRow;
                })
            );
        } else {
            data[key] = value;
        }
    }

    const fd = new globalThis.FormData();
    fd.append('data', JSON.stringify(data));

    const response = await fetch(`${FRAPPE_BASE_URL}/api/method/${endpoint}`, {
        method: 'POST',
        body: fd,
        headers: { 'X-Frappe-CSRF-Token': (window as any).csrf_token || '' },
        credentials: 'include',
    });
    const text = await response.text();
    if (!response.ok) throw new Error(`Save failed (${response.status}): ${text.slice(0, 200)}`);
    try { return JSON.parse(text); } catch { throw new Error(`Unexpected response: ${text.slice(0, 200)}`); }
};
import { cn } from "@/lib/utils";
import {
    CalendarIcon,
    FileSpreadsheetIcon as LedgerIcon,
    EditIcon,
    Send,
    Printer,
    UploadIcon,
    ExternalLink,
} from "lucide-react";
import { PageHeader } from "@/components/common/PageHeader";
import { GlobalLoader } from "@/components/ui/global-loader";
import { FloatingActivityLogButton } from "@/components/FloatingActivityLogButton";
import {
    DynamicFormRenderer,
    type FormField,
    type LinkOption,
} from "@/components/forms/DynamicFormRenderer";
import DisbursalOfHonorariumActionButtons from "@/components/DisbursalOfHonorariumActionButtons";
import { CommitPayment } from "@/components/CommitPayment";
import { ProcessPaymentButton } from "@/components/ProcessPaymentButton";
import { useProjectBudget } from "@/hooks/useProjectBudget";
import { useUserRoles } from "@/components/UserRole";
import { ProjectLedgerModal } from "@/components/ProjectLedgerModal";
import { P11PrintModal } from "@/components/P11PrintModal";
import { generateDisbursalOfHonorariumHtml, resolveHonorariumPrintData } from "@/utils/disbursalOfHonorariumPrint";
import { ErrorModal } from "../../components/ErrorModal";
import { parseFrappeError } from "../../utils/errorUtils";

// --- TYPE DEFINITIONS ---
interface FormDataResponse {
    message: {
        fields: FormField[];
        link_options: Record<string, LinkOption[]>;
        prefill_data: Record<string, any>;
        child_table_fields?: Record<string, any[]>;
    };
}

interface ActivityItem {
    owner: string;
    creation: string;
    content: string;
    comment_type: string;
}

// --- UI COMPONENTS ---
const FrappeCard = ({
    title,
    children,
    className = "",
}: {
    title?: string;
    children: React.ReactNode;
    className?: string;
}) => (
    <div
        className={cn(
            "psd-card !rounded-xl",
            className,
        )}
    >
        {title && (
            <div className="px-4 py-2.5 border-b border-[var(--psd-border)] border-l-[3px] border-l-[var(--psd-accent)] bg-[var(--psd-bg)]">
                <h3 className="text-[12px] font-bold text-[var(--psd-heading)] uppercase tracking-wide">
                    {title}
                </h3>
            </div>
        )}
        <div className="p-4">{children}</div>
    </div>
);

const FrappeButton = ({
    children,
    onClick,
    disabled,
    className,
    variant = "ghost",
}: {
    children: React.ReactNode;
    onClick?: () => void;
    disabled?: boolean;
    className?: string;
    variant?: "primary" | "ghost" | "outline";
}) => (
    <button
        onClick={onClick}
        disabled={disabled}
        className={cn(
            "inline-flex items-center justify-center gap-2 px-4 py-2 rounded-lg font-semibold text-[13px] transition-all duration-150",
            "psd-focus",
            variant === "primary" &&
            "bg-[var(--psd-primary)] text-white hover:opacity-90 shadow-sm",
            variant === "ghost" &&
            "bg-transparent text-[var(--psd-heading)] hover:bg-[var(--psd-bg)]",
            variant === "outline" &&
            "bg-[var(--psd-surface)] border border-[var(--psd-border)] text-[var(--psd-heading)] hover:border-[var(--psd-primary)] hover:text-[var(--psd-primary)]",
            "disabled:opacity-50 disabled:cursor-not-allowed",
            className,
        )}
    >
        {children}
    </button>
);

// --- MAIN COMPONENT ---
const DisbursalOfHonorariumDetails: React.FC = () => {
    const navigate = useNavigate();
    const { id } = useParams<{ id: string }>();

    const [fields, setFields] = useState<FormField[]>([]);
    const [formData, setFormData] = useState<Record<string, any>>({});
    const [linkOptions, setLinkOptions] = useState<
        Record<string, LinkOption[]>
    >({});
    const [loading, setLoading] = useState(true);
    const [refreshKey, setRefreshKey] = useState(0);
    const [isSubmitting, setIsSubmitting] = useState(false);
    const [errorModal, setErrorModal] = useState<{ open: boolean; title: string; message: string }>({ open: false, title: "Submission Failed", message: "" });
    const [isPrintModalOpen, setIsPrintModalOpen] = useState(false);
    const [resolvedProjectTitle, setResolvedProjectTitle] = useState<string>("");
    const [applicantFullName, setApplicantFullName] = useState<string>("");

    const [isLedgerOpen, setIsLedgerOpen] = useState(false);

    // A pending/approved cancellation freezes the application: no payments either.
    const cancellationFrozen = useCancellationFrozen("Disbursal of Honorarium", id);
    // Track commitment staging status to gate workflow action buttons for Staff RnD
    const [isCommittedForGate, setIsCommittedForGate] = useState<boolean | null>(null);

    // Director-signed PDF gate (Dean's discretionary escalation + Staff upload)
    const [isUpdatingDirectorFlag, setIsUpdatingDirectorFlag] = useState(false);
    const [isUploadingPdf, setIsUploadingPdf] = useState(false);
    const directorPdfInputRef = React.useRef<HTMLInputElement>(null);

    // --- API HOOKS ---
    const {
        call: fetchFormData,
        result: formDataResult,
        error: formDataError,
    } = useFrappePostCall<FormDataResponse>(disbursalOfHonorariumAPI.getFields);
    const { call: fetchDocument } = useFrappePostCall<{ message: any }>(
        "frappe.client.get",
    );
    const { call: fetchUsersList } = useFrappePostCall<{ message: any[] }>(
        "frappe.client.get_list",
    );
    const { data: activityData } = useFrappeGetCall<{ message: ActivityItem[] }>(
        "rndopsapp.rndopsapp.api.get_project_activity",
        { doctype: "Disbursal of Honorarium", docname: id },
        id ? undefined : null,
    );
    const { data: docActivityData } = useFrappeGetCall<{ message: any[] }>(
        "rndopsapp.rndopsapp.api.get_document_activity",
        { doctype: "Disbursal of Honorarium", docname: id },
        id ? undefined : null,
    );
    // CommitPayment component handles submit_commit_data internally
    const { call: submitForm } = useFrappePostCall(
        disbursalOfHonorariumAPI.submit,
    );
    const { call: updateSendToDirectorCall } = useFrappePostCall(
        disbursalOfHonorariumAPI.updateSendToDirector,
    );

    const { currentUser } = useFrappeAuth();
    const { roles } = useUserRoles(currentUser ?? null);

    // --- RESOLVE PRINT DISPLAY FIELDS via authenticated SDK calls ---
    useEffect(() => {
        if (!formData.name) return;
        const run = async () => {
            // Project title: look up by project_no (frappe.client.get_list — same as form)
            if (formData.project_no) {
                try {
                    const res = await fetchUsersList({
                        doctype: "Project Registration",
                        filters: [["project_no", "=", formData.project_no]],
                        fields: ["name", "project_title"],
                        limit_page_length: 1,
                    });
                    const title = res?.message?.[0]?.project_title;
                    if (title) setResolvedProjectTitle(title);
                } catch (_) { }
            }
            // Fallback: fetch Project Registration doc by stored docname
            if (!resolvedProjectTitle) {
                const prDocName = formData.project_title || formData.project_name;
                if (prDocName && prDocName !== formData.project_no) {
                    try {
                        const res = await fetchDocument({
                            doctype: "Project Registration",
                            name: prDocName,
                        });
                        const title = res?.message?.project_title;
                        if (title) setResolvedProjectTitle(title);
                    } catch (_) { }
                }
            }
            // Applicant full name: look up User by webmail_id
            const userEmail = formData.webmail_id || formData.web_mail_id;
            if (userEmail) {
                try {
                    const res = await fetchDocument({ doctype: "User", name: userEmail });
                    const fullName = res?.message?.full_name;
                    if (fullName) setApplicantFullName(fullName);
                } catch (_) { }
            }
            // (document activity is fetched via useFrappeGetCall hook — docActivityData)
        };
        run();
    }, [formData.name, formData.project_no]);

    // --- PROJECT BUDGET ---
    const projectTitle =
        formData?.project_no ||
        formData?.project_name ||
        formData?.project_title ||
        "";

    const [budgetHeadList, setBudgetHeadList] = useState<
        { name: string; id: string }[]
    >([]);

    useEffect(() => {
        const fetchBudgetHeads = async () => {
            try {
                const response = await fetch(
                    `${FRAPPE_BASE_URL}/api/resource/Budget%20Head?fields=["budget_head","id"]&order_by=id%20asc&limit_page_length=0`,
                    { credentials: "include" },
                );
                const result = await response.json();
                if (result?.data) {
                    setBudgetHeadList(
                        result.data.map((item: any) => ({
                            name: item.budget_head,
                            id: item.id,
                        })),
                    );
                }
            } catch (err) {
            }
        };
        fetchBudgetHeads();
    }, []);

    const {
        budgetData,
        heads: budgetHeads,
        actualBalance,
        commitableBalance,
    } = useProjectBudget(projectTitle);

    const balanceApiParams = React.useMemo(
        () => ({ project_number: projectTitle }),
        [projectTitle],
    );
    const balanceApiOptions = React.useMemo(
        () => ({ revalidateOnFocus: false, isPaused: () => !projectTitle }),
        [projectTitle],
    );
    const { data: projectAmountsData } = useFrappeGetCall<{
        message: {
            status: string;
            data: {
                availableCommitAmount: number;
                availablePaymentAmount: number;
            };
        };
    }>(
        "rndopsapp.rndopsapp.commitPayment.get_project_available_amounts",
        balanceApiParams,
        balanceApiOptions,
    );

    const projectAmountsResult =
        (projectAmountsData as any)?.message?.data ??
        (projectAmountsData as any)?.data ??
        {};
    const totalCommitableBalance =
        projectAmountsResult?.availablePaymentAmount ?? 0;

    const linkedCommitment = budgetData.find(
        (e) =>
            (e.ref === (id || "") || e.frapAppId === (id || "")) &&
            e.type === "commitment",
    );

    const isCommitted = !!linkedCommitment;

    const isRnDStaff = roles.some(
        (r) =>
            r === "RnD Staff" ||
            r === "R&D Staff" ||
            r === "Research and Development Staff" ||
            r === "System Manager" ||
            r === "staff, RnD" ||
            r === "Hos, RnD (Head of Section, RnD)",
    );
    const isDeanRnD = roles.some((r) => r === "Dean, RnD" || r === "System Manager");

    // --- DATA FETCHING ---
    useEffect(() => {
        if (id) {
            fetchFormData({ doc_name: id });
        }
    }, [id, refreshKey]);

    useEffect(() => {
        const loadDocument = async () => {
            if (formDataResult?.message && id) {
                const {
                    fields: apiFields,
                    link_options,
                    child_table_fields,
                } = formDataResult.message;

                // Merge child_fields into Table fields (same as the form)
                const enhancedFields = (apiFields || []).map(
                    (field: FormField) => {
                        if (
                            field.fieldtype === "Table" &&
                            child_table_fields &&
                            child_table_fields[field.fieldname]
                        ) {
                            const processedChildFields = child_table_fields[
                                field.fieldname
                            ].map((cf: any) => {
                                if (cf.fieldname === "web_mail_id") {
                                    return {
                                        ...cf,
                                        fieldtype: "Link",
                                        options: "User",
                                    };
                                }
                                return cf;
                            });
                            return {
                                ...field,
                                child_fields: processedChildFields,
                            };
                        }
                        return field;
                    },
                );

                setFields(enhancedFields);

                // Fetch Users for link options
                let baseLinkOptions = link_options || {};

                try {
                    const headsRes = await fetchUsersList({
                        doctype: "Budget Head",
                        fields: ["name", "budget_head"],
                        limit_page_length: 0,
                    });
                    if (headsRes?.message) {
                        const bhOptions = headsRes.message.map((h: any) => ({
                            value: h.name,
                            label: h.budget_head || h.name,
                        }));
                        // Key by both fieldname and doctype so DynamicFormRenderer's merge picks it up
                        baseLinkOptions["account_head"] = bhOptions;
                        baseLinkOptions["Budget Head"] = bhOptions;
                    }
                } catch (_) { }

                try {
                    const deptRes = await fetchUsersList({
                        doctype: "Department_prornd",
                        fields: ["name", "dept_name"],
                        limit_page_length: 0,
                    });
                    if (deptRes?.message) {
                        const deptOptions = deptRes.message.map((d: any) => ({
                            value: d.name,
                            label: d.dept_name || d.name,
                        }));
                        baseLinkOptions["applicant_department"] = deptOptions;
                        baseLinkOptions["department_for"] = deptOptions;
                        baseLinkOptions["department"] = deptOptions;
                        baseLinkOptions["Department_prornd"] = deptOptions;
                    }
                } catch (_) { }

                try {
                    const usersRes = await fetchUsersList({
                        doctype: "User",
                        fields: ["name", "full_name"],
                        filters: [["enabled", "=", 1]],
                        limit_page_length: 0,
                    });
                    if (usersRes?.message) {
                        baseLinkOptions["web_mail_id"] = usersRes.message.map(
                            (u: any) => ({
                                value: u.name,
                                label: u.full_name
                                    ? `${u.full_name} (${u.name})`
                                    : u.name,
                            }),
                        );
                        baseLinkOptions["User"] =
                            baseLinkOptions["web_mail_id"];
                    }
                } catch (_) { }

                setLinkOptions(baseLinkOptions);

                try {
                    const doc = await fetchDocument({
                        doctype: "Disbursal of Honorarium",
                        name: id,
                    });
                    if (doc?.message) {
                        setFormData(doc.message);
                    }
                } catch (err) {
                }

                setLoading(false);
            }
            if (formDataError) {
                setLoading(false);
            }
        };

        loadDocument();
    }, [formDataResult, formDataError, id]);

    const handleRefresh = useCallback(() => {
        setRefreshKey((k) => k + 1);
        setLoading(true);
    }, []);

    // handleCommit moved to CommitPayment component

    // --- SUBMIT APPLICATION ---
    const handleSubmitApplication = async () => {
        if (!id || isSubmitting) return;
        if (!window.confirm("Are you sure you want to submit this application?")) return;
        setIsSubmitting(true);
        try {
            const payload: Record<string, any> = { ...formData, name: id };
            const saveRes = await callSaveApi(disbursalOfHonorariumAPI.save, payload);
            if (saveRes?.message?.status !== 'success') {
                throw new Error(saveRes?.message?.message || "Save failed during submission");
            }
            const docname = saveRes.message.docname || id;
            const submitRes = await submitForm({ docname });
            if (submitRes?.message?.status === 'success' || submitRes?.message) {
                alert("Disbursal of Honorarium submitted successfully!");
                handleRefresh();
            } else {
                throw new Error(submitRes?.message?.message || "Submission failed");
            }
        } catch (err: any) {
            setErrorModal({ open: true, title: "Submission Failed", message: parseFrappeError(err) });
        } finally {
            setIsSubmitting(false);
        }
    };


    // --- DIRECTOR-SIGNED PDF GATE ---
    const workflowState = formData.workflow_state || "Draft";
    const isAtDeanApproval = workflowState === "Pending Dean Approval";
    const isAtDirectorApproval = workflowState === "Pending Director Approval";
    const sendToDirector = Boolean(Number(formData.send_to_director || 0));
    const directorSignedPdf = String(formData.director_signed_pdf || "").trim();
    // Director approval is required only above ₹2,00,000; the Dean must send
    // such applications to the Director. Smaller amounts don't need it.
    const totalAmount = Number(formData.total_amount || 0);
    const requiresDirector = totalAmount > 200000;
    const directorPdfBlocked = isDeanRnD && isAtDirectorApproval && !directorSignedPdf;

    const handleSendToDirector = async () => {
        if (!id || isUpdatingDirectorFlag) return;
        setIsUpdatingDirectorFlag(true);
        try {
            await updateSendToDirectorCall({ docname: id, send_to_director: 1 });
            setFormData((prev) => ({ ...prev, send_to_director: 1 }));
            handleRefresh();
        } catch (err: any) {
            setErrorModal({ open: true, title: "Failed to Send for Director Approval", message: parseFrappeError(err) });
        } finally {
            setIsUpdatingDirectorFlag(false);
        }
    };

    const handleDirectorPdfUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
        const file = e.target.files?.[0];
        if (!file || !id) return;
        setIsUploadingPdf(true);
        try {
            const fileUrl = await uploadFileToFrappe(file);
            const csrfToken = (window as any).csrf_token;
            const bindRes = await fetch(`${FRAPPE_BASE_URL}/api/method/${disbursalOfHonorariumAPI.attachDirectorPdf}`, {
                method: "POST",
                credentials: "include",
                headers: { "Content-Type": "application/json", ...(csrfToken ? { "X-Frappe-CSRF-Token": csrfToken } : {}) },
                body: JSON.stringify({ docname: id, file_url: fileUrl }),
            });
            if (!bindRes.ok) throw new Error(await bindRes.text());
            setFormData((prev) => ({ ...prev, director_signed_pdf: fileUrl }));
            handleRefresh();
        } catch (err: any) {
            setErrorModal({ open: true, title: "Upload Failed", message: parseFrappeError(err) });
        } finally {
            setIsUploadingPdf(false);
            if (directorPdfInputRef.current) directorPdfInputRef.current.value = "";
        }
    };

    // No-op handlers for read-only form
    const noOp = () => { };
    const noOpTable = () => { };

    // --- RENDER ---
    if (loading) return <GlobalLoader isLoading={true} />;

    return (
        <div className="psd-root psd-uform min-h-screen">
            <main className="flex-1 p-0 w-full overflow-hidden">
                {/* Header */}
                <PageHeader
                    variant="psd"
                    title={formData.name || id || "Disbursal of Honorarium"}
                    status={formData.workflow_state || "Draft"}
                    projectName={
                        resolvedProjectTitle || formData.project_title
                    }
                    projectNumber={formData.project_no}
                >
                    <div className="flex items-center gap-2">
                        {/* Print button — always visible */}
                        <button
                            onClick={() => setIsPrintModalOpen(true)}
                            className="psd-focus inline-flex h-9 items-center gap-2 px-3.5 rounded-lg font-semibold text-[13px] bg-[var(--psd-surface)] border border-[var(--psd-border)] text-[var(--psd-heading)] hover:border-[var(--psd-primary)] hover:text-[var(--psd-primary)] transition-colors"
                        >
                            <Printer className="w-4 h-4" />
                            Print
                        </button>
                        {(formData.workflow_state === "Draft" || !formData.workflow_state) && id && (
                            <>
                                <button
                                    onClick={() => navigate(`/disbursal-of-honorarium-form/${id}`)}
                                    className="psd-focus inline-flex h-9 items-center gap-2 px-3.5 rounded-lg font-semibold text-[13px] bg-[var(--psd-surface)] border border-[var(--psd-border)] text-[var(--psd-heading)] hover:border-[var(--psd-primary)] hover:text-[var(--psd-primary)] transition-colors"
                                >
                                    <EditIcon className="w-4 h-4" />
                                    Edit
                                </button>
                                <button
                                    onClick={handleSubmitApplication}
                                    disabled={isSubmitting}
                                    className="psd-focus inline-flex h-9 items-center gap-2 px-3.5 rounded-lg font-semibold text-[13px] bg-[var(--psd-primary)] text-white hover:opacity-90 shadow-sm transition-opacity disabled:opacity-50 disabled:cursor-not-allowed"
                                >
                                    <Send className="w-4 h-4" />
                                    {isSubmitting ? "Submitting..." : "Submit Application"}
                                </button>
                            </>
                        )}
                        {id && (
                            <DisbursalOfHonorariumActionButtons
                                docname={id}
                                onActionComplete={handleRefresh}
                                commitRequired={
                                    isRnDStaff &&
                                    formData.workflow_state === "Pending Staff Approval" &&
                                    isCommittedForGate === false
                                }
                                directorPdfBlocked={directorPdfBlocked}
                                sendToDirectorRequired={isDeanRnD && isAtDeanApproval && requiresDirector && !sendToDirector}
                            />
                        )}
                    </div>
                </PageHeader>
                <CancellationLockBanner doctype="Disbursal of Honorarium" name={id} />

                <div className="grid grid-cols-1 lg:grid-cols-4 gap-3">
                    {/* Main Content — read-only form */}
                    <div className="lg:col-span-3">
                        <FrappeCard>
                            <DynamicFormRenderer
                                fields={fields}
                                formData={formData}
                                linkOptions={linkOptions}
                                onChange={noOp}
                                onFileChange={noOpTable}
                                onTableRowChange={noOpTable}
                                onTableFileChange={noOpTable}
                                onAddTableRow={noOp}
                                onDeleteTableRow={noOp}
                                readOnly={true}
                            />
                        </FrappeCard>
                    </div>

                    {/* Sidebar */}
                    <aside className="lg:col-span-1 space-y-3">
                        {/* Status + Last Modified */}
                        <div className="psd-card !rounded-xl border-l-[3px] border-l-[var(--psd-primary)] px-3.5 py-2.5">
                            <div className="flex items-center justify-between gap-2 flex-wrap">
                                <span
                                    className={cn(
                                        "px-2 py-0.5 text-[10.5px] font-bold rounded-md border uppercase tracking-wide",
                                        formData.workflow_state === "Approved" &&
                                        "bg-[var(--psd-approved-bg)] text-[var(--psd-approved)] border-[var(--psd-approved)]/35",
                                        formData.workflow_state === "Rejected" &&
                                        "bg-[var(--psd-returned-bg)] text-[var(--psd-returned)] border-[var(--psd-returned)]/35",
                                        formData.workflow_state === "Draft" &&
                                        "bg-[var(--psd-info-bg)] text-[var(--psd-info)] border-[var(--psd-info)]/35",
                                        !["Approved", "Rejected", "Draft"].includes(formData.workflow_state || "") &&
                                        "bg-[var(--psd-review-bg)] text-[var(--psd-review)] border-[var(--psd-review)]/35",
                                    )}
                                >
                                    {formData.workflow_state || "Draft"}
                                </span>
                                {formData.modified && (
                                    <span className="text-xs text-[var(--psd-muted)] flex items-center gap-1">
                                        <CalendarIcon className="w-3 h-3" />
                                        {new Date(formData.modified).toLocaleDateString("en-IN")}
                                    </span>
                                )}
                            </div>
                        </div>

                        {/* Project Budget */}
                        <div className="psd-card !rounded-xl border-l-[3px] border-l-[var(--psd-accent)] px-3.5 py-2.5">
                            <div className="flex items-center justify-between mb-2">
                                <span className="text-[10px] font-bold text-[var(--psd-body)] uppercase tracking-wider">Commitable Balance</span>
                                <span className="text-base font-bold text-[var(--psd-heading)] tabular-nums">₹ {totalCommitableBalance.toLocaleString("en-IN")}</span>
                            </div>
                            <button
                                onClick={() => setIsLedgerOpen(true)}
                                className="w-full flex items-center justify-center gap-1.5 py-1.5 rounded-lg border border-[var(--psd-border)] bg-[var(--psd-bg)] text-[var(--psd-primary)] font-semibold text-xs hover:border-[var(--psd-primary)] transition-colors"
                            >
                                <LedgerIcon className="w-3.5 h-3.5" />
                                View Ledger
                            </button>
                        </div>


                        {/* Director approval note for Dean — button only when required (above ₹2,00,000) */}
                        {isDeanRnD && isAtDeanApproval && !sendToDirector && (
                            <div className={`p-4 rounded-xl border shadow-sm ${requiresDirector
                                ? "bg-amber-50 dark:bg-amber-900/20 border-amber-300 dark:border-amber-700"
                                : "bg-emerald-50 dark:bg-emerald-900/20 border-emerald-300 dark:border-emerald-700"}`}>
                                <h3 className={`text-xs font-bold uppercase tracking-wider mb-2 ${requiresDirector ? "text-amber-800 dark:text-amber-300" : "text-emerald-800 dark:text-emerald-300"}`}>
                                    Director Approval
                                </h3>
                                <p className={`text-xs font-medium mb-3 ${requiresDirector ? "text-amber-700 dark:text-amber-200" : "text-emerald-700 dark:text-emerald-200"}`}>
                                    {requiresDirector
                                        ? "Required: the total amount exceeds ₹2,00,000, so this application must be sent for Director sign-off before approving."
                                        : "Not required: the total amount is ₹2,00,000 or less, so Director approval is not needed."}
                                </p>
                                {requiresDirector && <FrappeButton
                                    className="w-full"
                                    variant="outline"
                                    onClick={handleSendToDirector}
                                    disabled={isUpdatingDirectorFlag}
                                >
                                    {isUpdatingDirectorFlag ? "Saving…" : "Send for Director Approval"}
                                </FrappeButton>}
                            </div>
                        )}

                        {/* Director-Signed PDF — Staff uploads, Dean views/is gated */}
                        {isAtDirectorApproval && (isRnDStaff || isDeanRnD) && (
                            <div className="psd-card !rounded-xl p-3.5">
                                <h3 className="text-[11px] font-bold text-[var(--psd-heading)] uppercase tracking-wide mb-3">
                                    Director-Signed PDF
                                </h3>
                                {directorSignedPdf ? (
                                    <div className="space-y-2">
                                        <div className="flex items-center gap-1.5 rounded-lg bg-emerald-50 dark:bg-emerald-900/20 border border-emerald-200 dark:border-emerald-800 px-3 py-2 text-xs font-semibold text-emerald-700 dark:text-emerald-300">
                                            PDF uploaded
                                        </div>
                                        <FrappeButton
                                            className="w-full"
                                            variant="outline"
                                            onClick={() => window.open(getFileUrl(directorSignedPdf), "_blank", "noopener,noreferrer")}
                                        >
                                            <ExternalLink className="w-3.5 h-3.5" />
                                            View Director PDF
                                        </FrappeButton>
                                        {isRnDStaff && (
                                            <>
                                                <input ref={directorPdfInputRef} type="file" accept="application/pdf" className="hidden" onChange={handleDirectorPdfUpload} />
                                                <FrappeButton
                                                    className="w-full"
                                                    variant="ghost"
                                                    onClick={() => directorPdfInputRef.current?.click()}
                                                    disabled={isUploadingPdf}
                                                >
                                                    <UploadIcon className="w-3.5 h-3.5" />
                                                    {isUploadingPdf ? "Replacing…" : "Replace PDF"}
                                                </FrappeButton>
                                            </>
                                        )}
                                    </div>
                                ) : (
                                    <div className="space-y-2">
                                        <div className="rounded-lg bg-amber-50 dark:bg-amber-900/20 border border-amber-200 dark:border-amber-800 px-3 py-2 text-xs font-semibold text-amber-700 dark:text-amber-300">
                                            {isRnDStaff ? "Upload the Director-signed scan to unblock Dean approval." : "Awaiting Director-signed PDF upload by Staff."}
                                        </div>
                                        {isRnDStaff && (
                                            <>
                                                <input ref={directorPdfInputRef} type="file" accept="application/pdf" className="hidden" onChange={handleDirectorPdfUpload} />
                                                <FrappeButton
                                                    className="w-full"
                                                    variant="primary"
                                                    onClick={() => directorPdfInputRef.current?.click()}
                                                    disabled={isUploadingPdf}
                                                >
                                                    <UploadIcon className="w-3.5 h-3.5" />
                                                    {isUploadingPdf ? "Uploading…" : "Upload Director PDF"}
                                                </FrappeButton>
                                            </>
                                        )}
                                    </div>
                                )}
                            </div>
                        )}

                        {/* Make a Commitment / Committed Data Display */}
                        {(formData.workflow_state === "Pending Staff Approval" ||
                            formData.workflow_state === "Approved") &&
                            isRnDStaff &&
                            id && (
                                <CommitPayment
                                    doctype="Disbursal of Honorarium"
                                    docName={id}
                                    projectName={projectTitle}
                                    budgetHeads={budgetHeads}
                                    defaultBudgetHead={
                                        (linkOptions["account_head"] as LinkOption[] | undefined)?.find(
                                            (o) => o.value === formData.account_head,
                                        )?.label || formData.account_head || undefined
                                    }
                                    actualBalance={actualBalance}
                                    commitableBalance={commitableBalance}
                                    onCommitSuccess={() => handleRefresh()}
                                    onStagingStatusChange={(committed) => setIsCommittedForGate(committed)}
                                />
                            )}


                        {/* Record Payment */}
                        {!cancellationFrozen && isCommitted && (formData.workflow_state ===
                            "Pending Staff Approval" ||
                            formData.workflow_state === "Approved") &&
                            isRnDStaff && (
                                <div className="psd-card !rounded-xl p-3.5">
                                    <h3 className="text-[11px] font-bold text-[var(--psd-heading)] uppercase tracking-wide mb-3">
                                        Record Payment
                                    </h3>
                                    {isCommitted ? (
                                        <div className="space-y-4">
                                            <div className="bg-[var(--psd-info-bg)] p-3 rounded-lg border border-[var(--psd-info)]/30 flex flex-col gap-1">
                                                <p className="text-xs text-[var(--psd-info)] font-semibold uppercase tracking-wide">
                                                    Linked Commitment
                                                </p>
                                                <div className="flex justify-between items-end">
                                                    <p className="text-sm font-medium text-[var(--psd-heading)]">
                                                        {linkedCommitment?.head}
                                                    </p>
                                                    <p className="text-lg font-bold text-[var(--psd-info)]">
                                                        ₹{" "}
                                                        {linkedCommitment?.committed.toLocaleString(
                                                            "en-IN",
                                                        )}
                                                    </p>
                                                </div>
                                            </div>
                                            {formData.workflow_state === "Approved" ? (
                                                <ProcessPaymentButton appId={id || ""} />
                                            ) : (
                                                <p className="text-xs text-zinc-500 dark:text-zinc-400 text-center italic">
                                                    Payment can be processed once the form is Approved.
                                                </p>
                                            )}
                                        </div>
                                    ) : (
                                        <div className="text-center py-6 px-4 bg-zinc-50 dark:bg-zinc-800/50 rounded-lg border border-dashed border-zinc-200 dark:border-zinc-700">
                                            <div className="mx-auto w-10 h-10 bg-zinc-200 dark:bg-zinc-700 rounded-full flex items-center justify-center mb-3">
                                                <LedgerIcon className="w-5 h-5 text-zinc-400" />
                                            </div>
                                            <p className="text-sm font-medium text-zinc-900 dark:text-zinc-100">
                                                Commitment Required
                                            </p>
                                            <p className="text-xs text-zinc-500 mt-1">
                                                Make a commitment above before
                                                recording payment.
                                            </p>
                                        </div>
                                    )}
                                </div>
                            )}
                    </aside>
                </div>
            </main>
            {/* Budget Ledger Modal */}
            {isLedgerOpen && (
                <ProjectLedgerModal
                    isOpen={isLedgerOpen}
                    onClose={() => setIsLedgerOpen(false)}
                    projectName={projectTitle}
                    budgetHeadList={budgetHeadList}
                />
            )}
            <P11PrintModal
                title="Disbursal of Honorarium Preview"
                isOpen={isPrintModalOpen}
                onClose={() => setIsPrintModalOpen(false)}
                htmlContent={
                    isPrintModalOpen
                        ? generateDisbursalOfHonorariumHtml(
                            resolveHonorariumPrintData({
                                ...formData,
                                project_name: resolvedProjectTitle || formData.project_name,
                                name_of_applicant: applicantFullName || formData.name_of_applicant,
                            }, linkOptions),
                            activityData?.message || [],
                            docActivityData?.message,
                        )
                        : ""
                }
                docName={formData.name || id || ""}
                attachments={[
                    ...(formData.attached_approvals ? [{ label: "Merged Approvals", url: getFileUrl(formData.attached_approvals) }] : []),
                    ...(formData.additional_documents ? [{ label: "Additional Documents", url: getFileUrl(formData.additional_documents) }] : [])
                ]}
            />
            {id && (
                <FloatingActivityLogButton
                    doctype="Disbursal of Honorarium"
                    docname={id}
                />
            )}
            <ErrorModal
                open={errorModal.open}
                title={errorModal.title}
                message={errorModal.message}
                onClose={() => setErrorModal((prev) => ({ ...prev, open: false }))}
            />
        </div>
    );
};

export default DisbursalOfHonorariumDetails;
