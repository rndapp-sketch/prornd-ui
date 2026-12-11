import { getConsultancyBudgetHead } from "@/utils/budgetHead";
import { CancellationLockBanner, useCancellationFrozen } from "@/components/CancellationLock";
import { FRAPPE_BASE_URL } from "@/utils/frappeUrl";
import React, { useState, useEffect, useCallback, useRef } from "react";
import { useNavigate, useParams } from "react-router-dom";
import {
    useFrappePostCall,
    useFrappeGetCall,
    useFrappeAuth,
} from "frappe-react-sdk";
import { disbursalOfConsultancyAPI, commonAPI } from "@/services/apiService";
import { cn } from "@/lib/utils";
import {
    CalendarIcon,
    FileSpreadsheetIcon as LedgerIcon,
    EditIcon,
    Send,
    Printer,
} from "lucide-react";
import { PageHeader } from "@/components/common/PageHeader";
import { GlobalLoader } from "@/components/ui/global-loader";
import {
    DynamicFormRenderer,
    type FormField,
    type LinkOption,
} from "@/components/forms/DynamicFormRenderer";
import DisbursalOfConsultancyActionButtons from "@/components/DisbursalOfConsultancyActionButtons";
import { ledgerService } from "@/services/ledgerService";
import { CommitPayment } from "@/components/CommitPayment";
import { ProcessPaymentButton } from "@/components/ProcessPaymentButton";
import { useProjectBudget } from "@/hooks/useProjectBudget";
import { useUserRoles } from "@/components/UserRole";
import { ProjectLedgerModal } from "@/components/ProjectLedgerModal";
import { ActivityLog } from "@/components/ActivityLog";
import ViewProjectButton from "@/components/ViewProjectButton";
import { P11PrintModal } from "@/components/P11PrintModal";
import { FloatingActivityLogButton } from "@/components/FloatingActivityLogButton";
import { getFileUrl } from "@/utils/fileUtils";
import { generateDisbursalOfConsultancyHtml } from "@/utils/disbursalOfConsultancyPrint";
import type { ActivityItem } from "@/utils/disbursalOfHonorariumPrint";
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
            "bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-xl shadow-sm",
            className,
        )}
    >
        {title && (
            <div className="px-6 py-4 border-b border-zinc-200 dark:border-zinc-800">
                <h3 className="text-sm font-bold text-zinc-900 dark:text-zinc-100 uppercase tracking-wider">
                    {title}
                </h3>
            </div>
        )}
        <div className="p-6">{children}</div>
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
            "inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-lg font-bold text-sm transition-all duration-150",
            "focus:outline-none focus:ring-2 focus:ring-zinc-400",
            variant === "primary" &&
                "bg-[#D97757] text-white hover:bg-[#c66a4e] shadow-md border border-[#C66A4E]",
            variant === "ghost" &&
                "bg-transparent text-zinc-900 dark:text-zinc-100 hover:bg-zinc-200 dark:hover:bg-zinc-700",
            variant === "outline" &&
                "bg-white border border-zinc-200 text-zinc-700 hover:bg-zinc-50 dark:bg-zinc-900 dark:border-zinc-700 dark:text-zinc-300 dark:hover:bg-zinc-800",
            "disabled:opacity-50 disabled:cursor-not-allowed",
            className,
        )}
    >
        {children}
    </button>
);

// --- MAIN COMPONENT ---
const DisbursalOfConsultancyDetails: React.FC = () => {
    const navigate = useNavigate();
    const { id } = useParams<{ id: string }>();

    const [fields, setFields] = useState<FormField[]>([]);
    const [formData, setFormData] = useState<Record<string, any>>({});
    const [linkOptions, setLinkOptions] = useState<Record<string, LinkOption[]>>({});
    const [loading, setLoading] = useState(true);
    const [refreshKey, setRefreshKey] = useState(0);
    const [isSubmitting, setIsSubmitting] = useState(false);
    const [errorModal, setErrorModal] = useState<{ open: boolean; title: string; message: string }>({ open: false, title: "Submission Failed", message: "" });
    const [isPrintModalOpen, setIsPrintModalOpen] = useState(false);
    const [fetchedOwnerName, setFetchedOwnerName] = useState<string>("");
    const activityLogContainerRef = useRef<HTMLDivElement>(null);

    // Sidebar state
    const [isLedgerOpen, setIsLedgerOpen] = useState(false);

    // Commit / Payment state
    const [commitHead, setCommitHead] = useState("");
    // commitAmount moved to CommitPayment component
    const [paymentAmount, setPaymentAmount] = useState("");
    // A pending/approved cancellation freezes the application: no payments either.
    const cancellationFrozen = useCancellationFrozen("Disbursal of Consultancy", id);
    // Staged commit: tracked locally because consultancy commits are staged (ledger not updated until Dean approves)
    const [stagedCommit, setStagedCommit] = useState<{ head: string; amount: number } | null>(null);

    // --- API HOOKS ---
    const {
        call: fetchFormData,
        result: formDataResult,
        error: formDataError,
    } = useFrappePostCall<FormDataResponse>(disbursalOfConsultancyAPI.getFields);
    const { call: fetchDocument } = useFrappePostCall<{ message: any }>(
        "frappe.client.get",
    );
    const { call: fetchUsersList } = useFrappePostCall<{ message: any[] }>(
        "frappe.client.get_list",
    );
    const { call: fetchUserDetails } = useFrappePostCall<{ message: any }>(commonAPI.getUserDetailsByEmail);
    const { data: activityData } = useFrappeGetCall<{ message: ActivityItem[] }>(
        "rndopsapp.rndopsapp.api.get_project_activity",
        { doctype: "Disbursal of Consultancy", docname: id },
        id ? undefined : null,
    );
    const { call: submitDocument } = useFrappePostCall<{ message: any }>(disbursalOfConsultancyAPI.submit);
    const { call: stageCommit } = useFrappePostCall("rndopsapp.rndopsapp.commitPayment.submit_commit_data");
    // submitCommit moved to CommitPayment component
    const { call: submitPayment, loading: isPaying } = useFrappePostCall(
        "rndopsapp.rndopsapp.commitPayment.submit_payment_data",
    );

    const { currentUser } = useFrappeAuth();
    const { roles } = useUserRoles(currentUser ?? null);

    // --- PROJECT BUDGET ---
    // Consultancy uses disbursal_project_number as the project identifier
    const projectTitle =
        formData?.disbursal_project_number ||
        formData?.project_title ||
        "";

    const [budgetHeadList, setBudgetHeadList] = useState<{ name: string; id: string }[]>([]);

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

    const isCommitted = !!linkedCommitment || !!stagedCommit;

    // Payments the ledger already holds against this application.
    const paidEntries = budgetData.filter(
        (e) =>
            e.type === "transaction" &&
            (e.payment || 0) > 0 &&
            (e.frapAppId === (id || "") || e.ref === (id || "")),
    );
    const totalPaid = paidEntries.reduce((sum, e) => sum + (e.payment || 0), 0);
    // A payment has been raised against this application's commit but Accounts hasn't settled it.
    const [hasRaisedPayment, setHasRaisedPayment] = useState(false);
    useEffect(() => {
        if (!id) return;
        let cancelled = false;
        Promise.all([
            Promise.all(["COMMITTED", "PARTIALLY_PAID", "OVERPAYMENT"].map((st) => ledgerService.getCommitsByStatus(st))),
            ledgerService.getAllPayments(),
        ])
            .then(([commits, payments]) => {
                if (cancelled) return;
                const commit = commits.flat().find((c) => c?.frapAppId === id);
                const raised =
                    !!commit &&
                    commit.transactionCommitNumber != null &&
                    (Array.isArray(payments) ? payments : []).some(
                        (p: any) => p.transactionCommitNumber === commit.transactionCommitNumber,
                    );
                setHasRaisedPayment(raised);
            })
            .catch(() => {});
        return () => { cancelled = true; };
    }, [id]);
    const isPendingAccVerification =
        hasRaisedPayment && formData.workflow_state === "Approved";

    // Unified commitment display: prefer ledger data (linkedCommitment), fall back to staged
    const displayCommitment = linkedCommitment
        ? { head: linkedCommitment.head, committed: linkedCommitment.committed }
        : stagedCommit
          ? { head: stagedCommit.head, committed: stagedCommit.amount }
          : null;

    useEffect(() => {
        if (budgetHeads.length > 0 && !commitHead) {
            setCommitHead(budgetHeads[0]);
        }
    }, [budgetHeads]);

    useEffect(() => {
        if (linkedCommitment) {
            setCommitHead(linkedCommitment.head || "");
            if (!paymentAmount)
                setPaymentAmount(String(linkedCommitment.committed));
        } else if (stagedCommit) {
            setCommitHead(stagedCommit.head);
            if (!paymentAmount)
                setPaymentAmount(String(stagedCommit.amount));
        }
    }, [linkedCommitment, stagedCommit]);

    const isRnDStaff = roles.some(
        (r) =>
            r === "RnD Staff" ||
            r === "R&D Staff" ||
            r === "Research and Development Staff" ||
            r === "System Manager" ||
            r === "staff, RnD" ||
            r === "Hos, RnD (Head of Section, RnD)",
    );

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

                // Merge child_fields into Table fields, force web_mail_id as Link
                const enhancedFields = (apiFields || []).map((field: FormField) => {
                    if (
                        field.fieldtype === "Table" &&
                        child_table_fields &&
                        child_table_fields[field.fieldname]
                    ) {
                        const processedChildFields = child_table_fields[
                            field.fieldname
                        ].map((cf: any) => {
                            if (cf.fieldname === "web_mail_id") {
                                return { ...cf, fieldtype: "Link", options: "User" };
                            }
                            return cf;
                        });
                        return { ...field, child_fields: processedChildFields };
                    }
                    return field;
                });

                setFields(enhancedFields);

                let baseLinkOptions = link_options || {};

                // Fetch Budget Heads for link options
                try {
                    const headsRes = await fetchUsersList({
                        doctype: "Budget Head",
                        fields: ["name", "budget_head"],
                        limit_page_length: 0,
                    });
                    if (headsRes?.message) {
                        baseLinkOptions["account_head"] = headsRes.message.map(
                            (h: any) => ({
                                value: h.name,
                                label: h.budget_head || h.name,
                            }),
                        );
                    }
                } catch (_) {}

                // Fetch Users for web_mail_id link options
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
                        baseLinkOptions["User"] = baseLinkOptions["web_mail_id"];
                    }
                } catch (_) {}

                setLinkOptions(baseLinkOptions);

                // Fetch actual document
                try {
                    const doc = await fetchDocument({
                        doctype: "Disbursal of Consultancy",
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

    // Fetch the actual owner's full name directly using the whitelisted API
    useEffect(() => {
        if (formData.owner) {
            fetchUserDetails({ user_email: formData.owner })
                .then(res => {
                    if (res?.message?.full_name) {
                        setFetchedOwnerName(res.message.full_name);
                    }
                })
                .catch(err => console.warn("Could not fetch owner details", err));
        }
    }, [formData.owner, fetchUserDetails]);

    // --- SUBMIT DRAFT ---
    const handleSubmitDraft = async () => {
        if (!id || isSubmitting) return;
        setIsSubmitting(true);
        try {
            const submitRes = await submitDocument({ docname: id });
            const msg = submitRes?.message;
            if (msg?.status === "success" || msg?.status === "info" || msg?.docname) {
                // Stage commit so Kafka fires on Dean approval
                try {
                    await stageCommit({
                        doctype: "Disbursal of Consultancy",
                        frapAppId: id,
                        name: id,
                        project_name: formData.disbursal_project_number || "",
                        commit_amount: formData.total_disbursal_amount ?? 0,
                        budget_head: await getConsultancyBudgetHead(),
                    });
                } catch (commitErr) {
                }
                alert("Disbursal of Consultancy submitted successfully!");
                handleRefresh();
            } else {
                throw new Error(msg?.message || "Submission failed");
            }
        } catch (err: any) {
            setErrorModal({ open: true, title: "Submission Failed", message: parseFrappeError(err) });
        } finally {
            setIsSubmitting(false);
        }
    };

    // handleCommit moved to CommitPayment component

    // --- PAYMENT ---
    const handlePayment = async () => {
        if (!paymentAmount || !commitHead || !id || !formData) {
            alert("Please select a budget head and enter an amount.");
            return;
        }
        try {
            await submitPayment({
                doctype: "Disbursal of Consultancy",
                name: id,
                project_name: projectTitle,
                payment_amount: parseFloat(paymentAmount),
                budget_head: commitHead,
                bmr: "",
            });
            alert("Payment recorded successfully!");
            setPaymentAmount("");
            window.location.reload();
        } catch (error: any) {
            setErrorModal({ open: true, title: "Payment Failed", message: parseFrappeError(error) });
        }
    };

    // --- COMMENT ---
    // No-op handlers for read-only form
    const noOp = () => {};
    const noOpTable = () => {};

    // --- RENDER ---
    if (loading) return <GlobalLoader isLoading={true} />;

    return (
        <div className="bg-claude-bg dark:bg-zinc-900 min-h-screen">
            <main className="flex-1 p-0 w-full overflow-hidden">
                {/* Header */}
                <PageHeader
                    title={formData.name || id || "Disbursal of Consultancy"}
                    status={formData.workflow_state || "Draft"}
                    projectName={formData.project_title}
                    projectNumber={formData.disbursal_project_number}
                >
                    <ViewProjectButton doctype="Disbursal of Consultancy" data={formData} />
                    <div className="flex items-center gap-2">
                        {id && (
                            <button
                                type="button"
                                onClick={() => setIsPrintModalOpen(true)}
                                disabled={(!formData.pi_name && !formData.applicant_name && !formData.owner) || (!!formData.owner && !fetchedOwnerName && formData.owner !== currentUser)}
                                className="inline-flex items-center gap-2 px-4 py-2 rounded-lg font-bold text-sm bg-white border border-zinc-200 text-zinc-700 hover:bg-zinc-50 dark:bg-zinc-900 dark:border-zinc-700 dark:text-zinc-300 dark:hover:bg-zinc-800 shadow-sm transition-all disabled:opacity-50 disabled:cursor-not-allowed"
                            >
                                <Printer className="w-4 h-4" />
                                Print / PDF
                            </button>
                        )}
                        {(formData.workflow_state === "Draft" ||
                            !formData.workflow_state) &&
                            id && (
                                <>
                                    <button
                                        onClick={() =>
                                            navigate(`/disbursal-of-consultancy-form/${id}`)
                                        }
                                        className="inline-flex items-center gap-2 px-4 py-2 rounded-lg font-bold text-sm bg-white border border-zinc-200 text-zinc-700 hover:bg-zinc-50 dark:bg-zinc-900 dark:border-zinc-700 dark:text-zinc-300 dark:hover:bg-zinc-800 shadow-sm transition-all"
                                    >
                                        <EditIcon className="w-4 h-4" />
                                        Edit
                                    </button>
                                    <button
                                        onClick={handleSubmitDraft}
                                        disabled={isSubmitting}
                                        className="inline-flex items-center gap-2 px-4 py-2 rounded-lg font-bold text-sm bg-[#D97757] text-white hover:bg-[#c66a4e] shadow-sm transition-all disabled:opacity-50"
                                    >
                                        <Send className="w-4 h-4" />
                                        {isSubmitting ? "Submitting..." : "Submit Application"}
                                    </button>
                                </>
                            )}
                        {id &&
                            formData.workflow_state &&
                            formData.workflow_state !== "Draft" && (
                                <DisbursalOfConsultancyActionButtons
                                    docname={id}
                                    onActionComplete={handleRefresh}
                                />
                            )}
                    </div>
                </PageHeader>
                <CancellationLockBanner doctype="Disbursal of Consultancy" name={id} />

                <div className="grid grid-cols-1 lg:grid-cols-4 gap-6">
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
                    <aside className="lg:col-span-1 space-y-5">
                        {/* Status */}
                        <div className="bg-white dark:bg-zinc-900 p-5 rounded-xl border border-zinc-200 dark:border-zinc-800 shadow-sm">
                            <h3 className="text-sm font-bold text-zinc-500 dark:text-zinc-400 uppercase tracking-wider mb-3">
                                Status
                            </h3>
                            <div className="space-y-2 text-sm">
                                <div className="flex justify-between items-center">
                                    <span className="text-zinc-600 dark:text-zinc-400">
                                        Workflow State
                                    </span>
                                    <span
                                        className={cn(
                                            "px-3 py-1 text-xs font-bold rounded-full",
                                            formData.workflow_state === "Approved" &&
                                                "bg-green-100 text-green-700 dark:bg-green-900/30 dark:text-green-400",
                                            formData.workflow_state === "Rejected" &&
                                                "bg-red-100 text-red-700 dark:bg-red-900/30 dark:text-red-400",
                                            formData.workflow_state === "Draft" &&
                                                "bg-zinc-100 dark:bg-zinc-800 text-zinc-700 dark:text-zinc-300",
                                            !["Approved", "Rejected", "Draft"].includes(
                                                formData.workflow_state || "",
                                            ) &&
                                                "bg-blue-100 text-blue-700 dark:bg-blue-900/30 dark:text-blue-400",
                                        )}
                                    >
                                        {formData.workflow_state || "Draft"}
                                    </span>
                                </div>
                                {formData.modified && (
                                    <div className="flex justify-between">
                                        <span className="text-zinc-600 dark:text-zinc-400">
                                            Last Modified
                                        </span>
                                        <span className="font-medium text-zinc-900 dark:text-zinc-100 flex items-center gap-1">
                                            <CalendarIcon className="w-3 h-3" />
                                            {new Date(
                                                formData.modified,
                                            ).toLocaleDateString("en-IN")}
                                        </span>
                                    </div>
                                )}
                            </div>
                        </div>

                        {/* Project Budget */}
                        <div className="bg-white dark:bg-zinc-900 p-5 rounded-xl border border-zinc-200 dark:border-zinc-800 shadow-sm">
                            <button
                                onClick={() => setIsLedgerOpen(true)}
                                className="w-full flex items-center justify-center gap-2 py-2.5 rounded-lg bg-zinc-50 dark:bg-zinc-800 text-[#D97757] font-bold text-sm hover:bg-[#B2DFDB] transition-colors"
                            >
                                <LedgerIcon className="w-4 h-4" />
                                View Project Ledger
                            </button>
                        </div>

                        {/* Document Activity Log (kept hidden; used only to build the print/PDF export) */}
                        <div ref={activityLogContainerRef} className="hidden">
                            {id && (
                                <ActivityLog
                                    doctype="Disbursal of Consultancy"
                                    docname={id}
                                    fallbackOwner={formData.owner}
                                    fallbackCreation={formData.creation}
                                    fallbackOwnerName={formData.pi_name || formData.owner}
                                />
                            )}
                        </div>

                        {/* Make a Commitment / Committed Data Display */}
                        {(formData.workflow_state === "Pending Staff Approval" ||
                            formData.workflow_state === "Approved") &&
                            isRnDStaff &&
                            id && (
                                <CommitPayment
                                    doctype="Disbursal of Consultancy"
                                    docName={id}
                                    projectName={projectTitle}
                                    budgetHeads={budgetHeads}
                                    actualBalance={actualBalance}
                                    commitableBalance={commitableBalance}
                                    onCommitSuccess={(head, amount) => {
                                        setStagedCommit({ head, amount });
                                    }}
                                />
                            )}

                        {/* Record Payment */}
                        {!cancellationFrozen && (formData.workflow_state === "Pending Staff Approval" ||
                            formData.workflow_state === "Approved") &&
                            isRnDStaff && (
                                <div className="bg-white dark:bg-zinc-900 p-5 rounded-xl border border-zinc-200 dark:border-zinc-800 shadow-sm">
                                    <h3 className="text-sm font-bold text-zinc-500 dark:text-zinc-400 uppercase tracking-wider mb-4">
                                        Record Payment
                                    </h3>
                                    {isCommitted ? (
                                        <div className="space-y-4">
                                            <div className="bg-blue-50 p-3 rounded-lg border border-blue-100 flex flex-col gap-1">
                                                <p className="text-xs text-blue-600 font-semibold uppercase tracking-wide">
                                                    Linked Commitment
                                                </p>
                                                <div className="flex justify-between items-end">
                                                    <p className="text-sm font-medium text-blue-900">
                                                        {displayCommitment?.head}
                                                    </p>
                                                    <p className="text-lg font-bold text-blue-700">
                                                        ₹{" "}
                                                        {Number(displayCommitment?.committed || 0).toLocaleString(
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
                                            {isPendingAccVerification && (
                                                <span className="inline-block px-2 py-0.5 rounded-md text-[11px] font-bold border bg-amber-100 text-amber-800 border-amber-300">
                                                    Pending Acc. Verification
                                                </span>
                                            )}
                                            {paidEntries.length > 0 && (
                                                <div className="bg-emerald-50 p-3 rounded-lg border border-emerald-100 space-y-1">
                                                    <p className="text-xs text-emerald-700 font-semibold uppercase tracking-wide">
                                                        Paid Details
                                                    </p>
                                                    {paidEntries.map((e, i) => (
                                                        <div key={i} className="flex justify-between text-sm text-emerald-900">
                                                            <span>
                                                                {e.date ? new Date(e.date).toLocaleDateString("en-IN") : "-"}
                                                                {e.bmr ? ` · BMR ${e.bmr}` : ""}
                                                            </span>
                                                            <span className="font-bold">
                                                                ₹ {Number(e.payment).toLocaleString("en-IN")}
                                                            </span>
                                                        </div>
                                                    ))}
                                                    <div className="flex justify-between text-sm font-bold text-emerald-800 border-t border-emerald-200 pt-1">
                                                        <span>Total Paid</span>
                                                        <span>₹ {totalPaid.toLocaleString("en-IN")}</span>
                                                    </div>
                                                </div>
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
                                                Make a commitment above before recording payment.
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
                title="Disbursal of Consultancy Preview"
                isOpen={isPrintModalOpen}
                onClose={() => setIsPrintModalOpen(false)}
                htmlContent={
                    isPrintModalOpen
                        ? generateDisbursalOfConsultancyHtml(
                              {
                                  ...formData,
                                  pi_name: fetchedOwnerName || formData.pi_name || formData.applicant_name || formData.owner
                              }, 
                              [], 
                              [], 
                              activityLogContainerRef.current
                          )
                        : ""
                }
                docName={formData.name || id || ""}
                attachments={[
                    ...(formData.please_attach_a_copy_of_completion_report ? [{ label: "Completion Report", url: getFileUrl(formData.please_attach_a_copy_of_completion_report) }] : []),
                    ...(formData.disbursal_additional_documents ? [{ label: "Additional Documents", url: getFileUrl(formData.disbursal_additional_documents) }] : [])
                ]}
            />
            <ErrorModal
                open={errorModal.open}
                title={errorModal.title}
                message={errorModal.message}
                onClose={() => setErrorModal((prev) => ({ ...prev, open: false }))}
            />
            {id && <FloatingActivityLogButton doctype="Disbursal of Consultancy" docname={id} />}
        </div>
    );
};

export default DisbursalOfConsultancyDetails;
