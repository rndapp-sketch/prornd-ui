import { FRAPPE_BASE_URL } from "@/utils/frappeUrl";
import { useCancellationFrozen } from "@/components/CancellationLock";
import React, { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import { getFileUrl } from "@/utils/fileUtils";
import { useParams, useNavigate } from 'react-router-dom';

import { useFrappePostCall, useFrappeGetCall, useFrappeAuth } from 'frappe-react-sdk';
import { cn } from '@/lib/utils';
import { ArrowLeft, Plane, CalendarIcon, FileSpreadsheetIcon as LedgerIcon, EditIcon, Send, ReceiptText, AlertTriangle, CheckCircle2, XCircle, Clock, ChevronRight } from 'lucide-react';
import { GlobalLoader } from '@/components/ui/global-loader';
import { DynamicFormRenderer, type FormField, type LinkOption } from '@/components/forms/DynamicFormRenderer';
import { hideForProjectStaff } from '@/utils/travelProjectStaff';
import { withTravelHints } from '@/utils/travelFieldHints';
import '@/pages/dashboards/projectStaffDashboard.css';
import { travelAPI } from '@/services/apiService';
import TravelActionButtons from '@/components/TravelActionButtons';
import { useProjectBudget } from '@/hooks/useProjectBudget';
import { usePfmsProjectNames } from '@/hooks/useIsPfmsProject';
import { useUserRoles } from '@/components/UserRole';
import { ProjectLedgerModal } from '@/components/ProjectLedgerModal';
import { CommitPayment } from '@/components/CommitPayment';
import { clearActivityLogCache } from '@/components/ActivityLog';
import { FloatingActivityLogButton } from '@/components/FloatingActivityLogButton';
import ViewProjectButton from '@/components/ViewProjectButton';
import TravelApplicantSummary from '@/components/TravelApplicantSummary';
import { generateTravelDirectorReviewHtml, buildSclBalanceRow, type SclBalanceData } from '@/utils/travelDirectorPrint';
import { resolveDepartmentLabel } from '@/utils/resolveDepartmentLabel';
import { fetchDeclarationFields } from '@/utils/fetchDeclarationHtml';
import { fetchActivityLogHtml } from '@/utils/fetchActivityLogHtml';
import { Printer, Download, UploadCloud } from 'lucide-react';
import { ErrorModal } from "../../components/ErrorModal";
import { parseFrappeError } from "../../utils/errorUtils";
import { CancellationStatusBanner } from "../../components/CancellationStatusBanner";
import {
    travelRequestedAdvance,
    travelSettleBlockedByAssistance,
    FA_YES,
    FA_NO,
    FA_SUBJECT_TO_AVAILABILITY,
} from "@/services/travelSettlement";

// --- TYPE DEFINITIONS ---
interface FormDataResponse {
    message: {
        fields: FormField[];
        link_options: Record<string, LinkOption[]>;
        prefill_data: Record<string, any>;
        scl_balance?: SclBalanceData;
        /** The travel was raised by project staff (decided by the backend from its owner). */
        applicant_is_project_staff?: boolean;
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
            "psd-card !rounded-xl",
            className,
        )}
    >
        {title && (
            <div className="px-4 py-2 border-b border-[var(--psd-border)]">
                <h3 className="text-sm font-bold text-[var(--psd-heading)] uppercase tracking-wider">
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
            "inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-lg font-bold text-sm transition-all duration-150",
            "focus:outline-none focus:ring-2 focus:ring-zinc-400",
            variant === "primary" &&
                "bg-[var(--psd-primary)] text-white hover:bg-[var(--psd-primary-hover)] shadow-md border border-[#C66A4E]",
            variant === "ghost" &&
                "bg-transparent text-[var(--psd-heading)] hover:bg-zinc-200 dark:hover:bg-zinc-700",
            variant === "outline" &&
                "bg-white border border-zinc-200 text-zinc-700 hover:bg-zinc-50 dark:bg-zinc-900 dark:border-zinc-700 dark:text-zinc-300 dark:hover:bg-zinc-800",
            "disabled:opacity-50 disabled:cursor-not-allowed",
            className,
        )}
    >
        {children}
    </button>
);

// --- WORKFLOW TIMELINE ---
// Core forward path for a Travel application. `Pending PI Approval` /
// `Pending Mentor Approval` only apply to Student/project staff and
// Independent Researcher applicants respectively — Permanent Employee
// (the common case) skips straight from Draft to Pending Head Approval.
const TRAVEL_CORE_STAGES = [
    'Pending Head Approval',
    'Pending Staff Approval',
    'Pending HoS Approval',
    'Pending Dean Approval',
    'Approved',
];

// International travel routes through a real "Pending Director Approval"
// workflow state between Dean approval and final Approved — see
// docs/travel-director-approval-implementation.md
const TRAVEL_DIRECTOR_STAGES = [
    'Pending Head Approval',
    'Pending Staff Approval',
    'Pending HoS Approval',
    'Pending Dean Approval',
    'Pending Director Approval',
    'Approved',
];

type StageStatus = 'completed' | 'in-progress' | 'pending' | 'rejected';

function buildTravelTimelineStages(
    currentState: string,
    isInternational: boolean,
): { label: string; status: StageStatus }[] {
    const isApproved = currentState === 'Approved';
    const isRejected = currentState === 'Rejected';
    const entryStage =
        currentState === 'Pending PI Approval' || currentState === 'Pending Mentor Approval'
            ? currentState
            : null;

    const coreStages =
        isInternational || currentState === 'Pending Director Approval'
            ? TRAVEL_DIRECTOR_STAGES
            : TRAVEL_CORE_STAGES;
    const stages = ['Draft', ...(entryStage ? [entryStage] : []), ...coreStages];
    const stagesForRejected = [...stages.slice(0, -1), 'Rejected'];
    const activeStages = isRejected ? stagesForRejected : stages;

    let currentIdx = activeStages.findIndex((s) => s === currentState);
    if (currentIdx === -1) currentIdx = currentState ? 1 : 0;

    return activeStages.map((stage, idx) => {
        if (isApproved) return { label: stage, status: 'completed' };
        if (isRejected) {
            if (idx === activeStages.length - 1) return { label: stage, status: 'rejected' };
            return { label: stage, status: 'pending' };
        }
        if (idx < currentIdx) return { label: stage, status: 'completed' };
        if (idx === currentIdx) return { label: stage, status: 'in-progress' };
        return { label: stage, status: 'pending' };
    });
}

const WorkflowTimeline: React.FC<{ currentState: string; isInternational?: boolean }> = ({ currentState, isInternational = false }) => {
    const stages = buildTravelTimelineStages(currentState || 'Draft', isInternational);

    const iconForStatus = (status: StageStatus) => {
        if (status === 'completed') return <CheckCircle2 className="w-3 h-3 text-white" />;
        if (status === 'in-progress') return <Clock className="w-3 h-3 text-white" />;
        if (status === 'rejected') return <XCircle className="w-3 h-3 text-white" />;
        return <span className="w-1.5 h-1.5 rounded-full bg-white/60" />;
    };

    const bgForStatus = (status: StageStatus) => {
        if (status === 'completed') return 'bg-emerald-500';
        if (status === 'in-progress') return 'bg-[var(--psd-primary)]';
        if (status === 'rejected') return 'bg-red-500';
        return 'bg-zinc-300 dark:bg-zinc-600';
    };

    const connectorColor = (status: StageStatus) =>
        status === 'completed' ? 'bg-emerald-400' : 'bg-zinc-200 dark:bg-zinc-700';

    return (
        <div className="psd-card !rounded-xl px-3 py-2">
            <h3 className="text-[10px] font-bold text-[var(--psd-body)] uppercase tracking-wider mb-1.5">
                Workflow Progress
            </h3>
            <div className="flex items-start overflow-x-auto pb-0.5">
                {stages.map((stage, idx) => (
                    <React.Fragment key={stage.label}>
                        <div className="flex flex-col items-center min-w-[72px] max-w-[88px]">
                            <div className={cn(
                                'w-5 h-5 rounded-full flex items-center justify-center flex-shrink-0',
                                bgForStatus(stage.status),
                            )}>
                                {iconForStatus(stage.status)}
                            </div>
                            <p className={cn(
                                'mt-1 text-center text-[10px] leading-tight px-0.5',
                                stage.status === 'in-progress' ? 'font-bold text-[var(--psd-primary)]' : '',
                                stage.status === 'completed' ? 'text-emerald-600 dark:text-emerald-400 font-medium' : '',
                                stage.status === 'pending' ? 'text-zinc-400 dark:text-zinc-500' : '',
                                stage.status === 'rejected' ? 'text-red-500 font-bold' : '',
                            )}>
                                {stage.label}
                            </p>
                            {stage.status === 'in-progress' && (
                                <span className="mt-0.5 text-[9px] font-bold text-white bg-[var(--psd-primary)] px-1.5 py-px rounded-full">
                                    Pending Here
                                </span>
                            )}
                        </div>
                        {idx < stages.length - 1 && (
                            <div className="flex-1 flex items-center pt-2 min-w-[12px]">
                                <div className={cn('h-0.5 w-full rounded', connectorColor(stage.status))} />
                                <ChevronRight className="w-2.5 h-2.5 text-zinc-400 flex-shrink-0 -ml-1" />
                            </div>
                        )}
                    </React.Fragment>
                ))}
            </div>
        </div>
    );
};

// --- MAIN COMPONENT ---
const TravelDetails: React.FC = () => {
    const { docName } = useParams<{ docName: string }>();
    const navigate = useNavigate();

    const [fields, setFields] = useState<FormField[]>([]);
    const [formData, setFormData] = useState<Record<string, any>>({});
    const [linkOptions, setLinkOptions] = useState<Record<string, LinkOption[]>>({});
    // Real, per-applicant SCL balance computed server-side (see get_travel_fields),
    // used to print a compact balance row instead of the large styled card shown
    // on the live form.
    const [sclBalanceData, setSclBalanceData] = useState<SclBalanceData | null>(null);

    // Raised by project staff: the faculty-only sections (SCL, additional responsibility,
    // class arrangement) are hidden for every viewer, as they were on the form.
    const [applicantIsProjectStaff, setApplicantIsProjectStaff] = useState(false);

    // Override account_head fieldtype to Link so DynamicFormRenderer uses BudgetHeadName overlay
    const renderedFields = useMemo(() => {
        const withHeadLink = fields.map(f => f.fieldname === 'account_head' ? { ...f, fieldtype: 'Link' } : f);
        return withTravelHints(applicantIsProjectStaff ? hideForProjectStaff(withHeadLink) : withHeadLink);
    }, [fields, applicantIsProjectStaff]);
    const [loading, setLoading] = useState(true);
    const [refreshKey, setRefreshKey] = useState(0);
    const [isSubmitting, setIsSubmitting] = useState(false);
    const [errorModal, setErrorModal] = useState<{ open: boolean; title: string; message: string }>({ open: false, title: "Submission Failed", message: "" });

    const [isLedgerOpen, setIsLedgerOpen] = useState(false);

    const [commitHead, setCommitHead] = useState("");
    const [paymentAmount, setPaymentAmount] = useState("");
    // A pending/approved cancellation freezes the application: no payments either.
    const cancellationFrozen = useCancellationFrozen("Travel", docName);
    // Track Kafka Commit Staging status to gate workflow action buttons for Staff RnD
    const [isCommittedForGate, setIsCommittedForGate] = useState<boolean | null>(null);

    // Budget head list for ledger modal
    const [budgetHeadList, setBudgetHeadList] = useState<{ name: string; id: string }[]>([]);

    // Resolved project number — travel_project_number is a Link field whose value is
    // the Frappe docname of Project Registration (may be an internal ID like "110001").
    // We fetch the actual project_no from that document to use for budget lookups & display.
    const [resolvedProjectNo, setResolvedProjectNo] = useState<string>("");
    // travel_project_title is also a Link to the same Project Registration
    // docname (not free text) — resolve its actual project_title alongside
    // project_no in the same fetch below.
    const [resolvedProjectTitle, setResolvedProjectTitle] = useState<string>("");

    // --- API HOOKS ---
    const { call: fetchFormData, result: formDataResult, error: formDataError } = useFrappePostCall<FormDataResponse>(travelAPI.getFields);
    const { call: fetchDocument } = useFrappePostCall<{ message: any }>('frappe.client.get');
    const { call: submitDocument } = useFrappePostCall<{ message: any }>(travelAPI.submit);
    const { call: performTravelAction, loading: isSendingToDirector } = useFrappePostCall(travelAPI.performAction);
    const { call: attachDirectorPdf, loading: isUploadingDirectorPdf } = useFrappePostCall(travelAPI.attachDirectorPdf);
    const { call: fetchPiProjects } = useFrappePostCall(travelAPI.getPiProjects);
    const { call: fetchProjectHeads } = useFrappePostCall(travelAPI.getProjectAccountHeads);

    // Other-PI approval: the assigned PI charges the travel to one of THEIR
    // projects. The selectors live here (full page width) rather than in the
    // header, which has no room for them.
    const [otherPiProjects, setOtherPiProjects] = useState<any[]>([]);
    const [otherPiHeads, setOtherPiHeads] = useState<any[]>([]);
    const [otherPiProject, setOtherPiProject] = useState("");
    const [otherPiHead, setOtherPiHead] = useState("");

    // Fetch linked TA/DA Settlement status
    const { data: tadaListData } = useFrappeGetCall<{ message: { name: string; workflow_state: string }[] }>(
        'frappe.client.get_list',
        docName ? {
            doctype: 'TA DA Settlement',
            filters: JSON.stringify([['ta_da_travel_application', '=', docName]]),
            fields: JSON.stringify(['name', 'workflow_state']),
            limit: 1,
        } : undefined,
        undefined,
        { revalidateOnFocus: false, isPaused: () => !docName },
    );
    const tadaSettlement = tadaListData?.message?.[0] ?? null;
    // submitCommit moved to CommitPayment component
    const { call: submitPayment, loading: isPaying } = useFrappePostCall(
        'rndopsapp.rndopsapp.commitPayment.submit_payment_data',
    );

    const { currentUser } = useFrappeAuth();
    const { roles } = useUserRoles(currentUser ?? null);

    // --- RESOLVE ACTUAL PROJECT NUMBER ---
    // travel_project_number is a Link field whose stored value is the Frappe docname of
    // Project Registration (may be an internal ID like "110001").
    // Fetch the linked document to get the actual project_no field (e.g. "26RBSBESP0391XXLS0010").
    useEffect(() => {
        const linkedName = formData?.travel_project_number;
        if (!linkedName) return;
        fetchDocument({ doctype: "Project Registration", name: linkedName })
            .then((res) => {
                const projectDoc = res?.message;
                if (projectDoc?.project_no) {
                    setResolvedProjectNo(projectDoc.project_no);
                } else {
                    // Fallback: use the raw link value if project_no not found
                    setResolvedProjectNo(linkedName);
                }
                setResolvedProjectTitle(projectDoc?.project_title || "");
            })
            .catch(() => {
                setResolvedProjectNo(linkedName);
            });
    }, [formData?.travel_project_number]);

    // --- PROJECT BUDGET ---
    // Use the resolved project_no (actual code) for all budget/ledger lookups
    const projectTitle = resolvedProjectNo || formData?.travel_project_title || "";

    const {
        budgetData,
        heads: budgetHeads,
        headBalances,
        actualBalance,
        commitableBalance,
        isLoading: isBudgetLoading,
        error: budgetError,
        failedHeads,
    } = useProjectBudget(projectTitle);

    const defaultCommitBudgetHead = useMemo(() => {
        const rawHead = String(formData.account_head || '').trim();
        if (!rawHead) return '';

        const directMatch = budgetHeads.find(
            (head) => head.trim().toLowerCase() === rawHead.toLowerCase(),
        );
        if (directMatch) return directMatch;

        const optionMatch = (linkOptions.account_head || linkOptions['Budget Head'] || []).find(
            (option) => String(option.value).trim().toLowerCase() === rawHead.toLowerCase(),
        );
        if (optionMatch?.label) {
            return (
                budgetHeads.find(
                    (head) =>
                        head.trim().toLowerCase() ===
                        String(optionMatch.label).trim().toLowerCase(),
                ) || optionMatch.label
            );
        }

        return rawHead;
    }, [budgetHeads, formData.account_head, linkOptions]);

    const linkedCommitment = budgetData.find(
        (e) =>
            (e.ref === (docName || "") || e.frapAppId === (docName || "")) &&
            e.type === "commitment",
    );

    const linkedPayment = budgetData.find(
        (e) =>
            (e.ref === (docName || "") || e.frapAppId === (docName || "")) &&
            e.type === "transaction" &&
            e.payment > 0,
    );

    const isCommitted = !!linkedCommitment;

    const { data: cancellationStatus } = useFrappeGetCall<{
        message: {
            has_pending: boolean;
            has_cancellation: boolean;
            cancellation_requests: any[];
        };
    }>(
        "rndopsapp.rndopsapp.cancellation_api.get_cancellation_status",
        {
            reference_doctype: "Travel",
            reference_name: docName,
        },
        docName ? undefined : null
    );

    // Unified commitment display: prefer ledger data
    const displayCommitment = linkedCommitment
        ? { head: linkedCommitment.head, committed: linkedCommitment.committed }
        : null;

    const isRnDStaff = roles.some(
        (r) =>
            r === "RnD Staff" ||
            r === "R&D Staff" ||
            r === "Research and Development Staff" ||
            r === "System Manager" ||
            r === "staff, RnD",
    );

    const isHoS = roles.some((r) => r === "Hos, RnD (Head of Section, RnD)");

    // Only staff, RnD (not Hos, RnD) actually submit a commitment — HoS is an
    // approver and should only ever see what staff, RnD already committed.
    const canSubmitCommitment = roles.some(
        (r) =>
            r === "RnD Staff" ||
            r === "R&D Staff" ||
            r === "Research and Development Staff" ||
            r === "System Manager" ||
            r === "staff, RnD",
    );

    const isDeanRnd = roles.some((r) => r === "Dean, RnD" || r === "System Manager");

    // Director approval (International travel) — a real Workflow branch, see
    // docs/travel-director-approval-implementation.md. "Pending Director
    // Approval" is a genuine workflow_state (added via
    // rndopsapp.patchs.add_travel_director_approval_workflow), not a flag —
    // the backend only offers "Send for Director Approval" / "Approve" as
    // available actions when their transition conditions are met, so no
    // client-side gating is needed beyond showing/hiding this panel.
    const isInternational = formData.nature_of_travel === "International";
    const directorSignedPdf = formData.director_signed_pdf || "";
    const isPendingDeanApproval = formData.workflow_state === "Pending Dean Approval";
    const isPendingDirectorApproval = formData.workflow_state === "Pending Director Approval";
    const showDirectorPanel =
        isPendingDirectorApproval || (isPendingDeanApproval && isInternational);

    // Other-PI step: only the specifically-assigned PI picks the funding project.
    // A project staff travel reaches its PI at "Pending PI Approval" with no project yet
    // (the staff member leaves it to the PI), so that counts as the same step.
    // Travels submitted before the PI was recorded on them have no travel_other_pi_id; the
    // backend still only lets the applicant's own PI (User.piheadmentor_user_id) act.
    const viewer = (currentUser || "").toLowerCase();
    const recordedPi = String(formData.travel_other_pi_id || "").toLowerCase();
    const isApplicantViewing =
        viewer === String(formData.owner || "").toLowerCase() ||
        viewer === String(formData.webmail_id_travel || "").toLowerCase();
    const isOtherPiStep =
        !!currentUser &&
        ((formData.workflow_state === "Pending Other PI" && recordedPi === viewer) ||
            (formData.workflow_state === "Pending PI Approval" &&
                !formData.travel_project_number &&
                !isApplicantViewing &&
                (!recordedPi || recordedPi === viewer)));

    useEffect(() => {
        if (!isOtherPiStep) return;
        fetchPiProjects({})
            .then((res: any) => setOtherPiProjects(res?.message || []))
            .catch(() => setOtherPiProjects([]));
    }, [isOtherPiStep]);

    // Heads belong to the chosen project (an overhead fund such as PDF has just
    // "Overhead"); a single head is picked for the PI. A reply for a project that is
    // no longer selected is dropped.
    useEffect(() => {
        let stale = false;
        setOtherPiHead("");
        setOtherPiHeads([]);
        if (!otherPiProject) return;
        fetchProjectHeads({ project_name: otherPiProject })
            .then((res: any) => {
                if (stale) return;
                const heads = res?.message || [];
                setOtherPiHeads(heads);
                if (heads.length === 1) setOtherPiHead(heads[0].value);
            })
            .catch(() => { if (!stale) setOtherPiHeads([]); });
        return () => { stale = true; };
    }, [otherPiProject]);

    // Advance / Settle logic
    const needsAdvance = formData.travel_financial_assistance === "Yes";
    // PFMS projects may not fund an advance, so the Other PI cannot charge one to them.
    const pfmsOtherPiProjects = usePfmsProjectNames(
        isOtherPiStep ? otherPiProjects.map((p) => p.value) : [],
    );
    const isApproved = formData.workflow_state === "Approved";
    // Only the applicant who initiated this Travel application should see "Settle Travel" —
    // not the approvers (HoS/Dean/Ado_RnD/etc.) reviewing/approving it.
    const isApplicant =
        !!currentUser &&
        !!formData.webmail_id_travel &&
        currentUser.toLowerCase() === String(formData.webmail_id_travel).toLowerCase();
    // Settle: after Dean approval; if advance needed, only after payment recorded;
    // and only when a TA/DA Settlement hasn't already been raised for this travel.
    // Settle waits for a payment only when an advance was actually asked for ("Do you need
    // Advance?" = Yes) — financial assistance without an advance can be settled straight away.
    const advanceRequested = travelRequestedAdvance(formData);
    // A "No" travel (leave only, created under the financial-assistance rules) is never settled.
    const settleBlockedByAssistance = travelSettleBlockedByAssistance(formData);
    const showSettleButton =
        isApplicant && isApproved && !tadaSettlement && !settleBlockedByAssistance &&
        (advanceRequested ? !!linkedPayment : true);


    // Block "Forward" when R&D Staff hasn't committed yet but advance is required
    const commitRequired =
        formData.workflow_state === "Pending Staff Approval" &&
        isRnDStaff &&
        needsAdvance &&
        isCommittedForGate === false;

    // Show commit section for any in-progress workflow state (not Draft/Rejected/Cancelled)
    const showCommitSection =
        isRnDStaff &&
        formData.workflow_state &&
        !["Draft", "Rejected", "Cancelled"].includes(formData.workflow_state);

    // HoS sees a read-only view of the commitment made by R&D Staff
    const showCommitReadOnly =
        isHoS &&
        isCommitted &&
        formData.workflow_state &&
        !["Draft", "Rejected", "Cancelled"].includes(formData.workflow_state);

    useEffect(() => {
        if (!showCommitSection || isCommitted || !formData.account_head) return;
        setCommitHead(formData.account_head);
    }, [showCommitSection, isCommitted, formData.account_head]);

    useEffect(() => {
        if (budgetHeads.length > 0 && !commitHead) {
            setCommitHead(budgetHeads[0] || "Overhead");
        }
    }, [budgetHeads]);

    useEffect(() => {
        if (linkedCommitment) {
            setCommitHead(linkedCommitment.head || "");
            if (!paymentAmount) setPaymentAmount(String(linkedCommitment.committed));
        }
    }, [linkedCommitment]);

    // Fetch budget head list — also used to resolve account_head docname → label
    useEffect(() => {
        const fetchBudgetHeads = async () => {
            try {
                const response = await fetch(
                    `${FRAPPE_BASE_URL}/api/resource/Budget%20Head?fields=["name","budget_head","id"]&order_by=id%20asc&limit_page_length=0`,
                    { credentials: "include" },
                );
                const result = await response.json();
                if (result?.data) {
                    const mapped = result.data.map((item: any) => ({
                        uid: item.name,          // Frappe docname — stored in account_head
                        label: item.budget_head, // Human-readable label
                        id: item.id,
                    }));
                    setBudgetHeadList(mapped.map((h: any) => ({ name: h.label, id: h.id })));
                    // Inject into linkOptions so DynamicFormRenderer resolves account_head uid → label
                    const budgetHeadOptions = mapped.map((h: any) => ({ value: h.uid, label: h.label }));
                    setLinkOptions(prev => ({
                        ...prev,
                        'Budget Head': budgetHeadOptions,
                        'account_head': budgetHeadOptions,
                    }));
                }
            } catch (err) {
            }
        };
        fetchBudgetHeads();
    }, []);

    // --- DATA FETCHING ---
    useEffect(() => {
        if (docName) {
            fetchFormData({ doc_name: docName });
        }
    }, [docName, refreshKey]);

    useEffect(() => {
        const loadDocument = async () => {
            if (formDataResult?.message && docName) {
                const { fields: apiFields, link_options, scl_balance, applicant_is_project_staff } = formDataResult.message;
                setApplicantIsProjectStaff(!!applicant_is_project_staff);
                setFields(apiFields || []);
                setLinkOptions(link_options || {});
                setSclBalanceData(scl_balance || null);

                try {
                    const doc = await fetchDocument({
                        doctype: 'Travel',
                        name: docName,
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
    }, [formDataResult, formDataError, docName]);

    const handleRefresh = useCallback(() => {
        if (docName) clearActivityLogCache("Travel", docName);
        setRefreshKey((k) => k + 1);
        setLoading(true);
    }, [docName]);

    // --- Financial assistance "Yes": commitment capped at the head's commitable balance ---
    // The head's live balance (floored at 0), or null while unknown (loading, or its ledger
    // couldn't be read) — a 0 from a failed read must never trigger the switch below.
    const travelHeadCommitable = useMemo<number | null>(() => {
        if (!defaultCommitBudgetHead || isBudgetLoading || budgetError) return null;
        if (failedHeads.includes(defaultCommitBudgetHead)) return null;
        const bal = headBalances[defaultCommitBudgetHead];
        return bal ? Math.max(0, Number(bal.commitable) || 0) : null;
    }, [defaultCommitBudgetHead, isBudgetLoading, budgetError, failedHeads, headBalances]);
    const isFaYes = formData.travel_financial_assistance === FA_YES;
    const cappedCommitAmount = useMemo(() => {
        const estimate = Number(formData.total_estimate) || 0;
        if (!isFaYes || travelHeadCommitable === null) return estimate || undefined;
        return Math.min(estimate, travelHeadCommitable) || undefined;
    }, [formData.total_estimate, isFaYes, travelHeadCommitable]);

    // --- Financial assistance summary, shown to everyone who opens the travel ---
    // What is committed (from the ledger, once R&D staff has committed) or will be (the
    // estimate capped at the head's balance), and what is left subject to availability.
    const travelCommittedAmount = useMemo(
        () =>
            budgetData
                .filter((e) => e.type === 'commitment' && e.frapAppId === docName)
                .reduce((sum, e) => sum + (Number(e.committed) || 0), 0),
        [budgetData, docName],
    );
    const faSummary = useMemo<{ answer: string; lines: string[] } | null>(() => {
        const answer = String(formData.travel_financial_assistance || '').trim();
        if (!answer) return null;
        const inr = (n: number) => `₹${n.toLocaleString('en-IN', { maximumFractionDigits: 2 })}`;
        const estimate = Number(formData.total_estimate) || 0;
        const head = defaultCommitBudgetHead ? `"${defaultCommitBudgetHead}"` : 'the Account Head';
        const lines: string[] = [];

        if (answer === FA_NO) {
            lines.push('No financial assistance: leave only.');
            if (settleBlockedByAssistance) lines.push('This travel cannot be settled.');
            return { answer, lines };
        }

        if (answer === FA_SUBJECT_TO_AVAILABILITY) {
            lines.push('Nothing is committed now.');
            lines.push(
                `The full ${estimate > 0 ? `${inr(estimate)} ` : ''}is subject to availability: it is committed at settlement, once ${head} has enough balance.`,
            );
            if (travelHeadCommitable !== null) lines.push(`Available now on ${head}: ${inr(travelHeadCommitable)}.`);
            return { answer, lines };
        }

        if (answer === FA_YES) {
            if (travelCommittedAmount > 0) {
                lines.push(`${inr(travelCommittedAmount)} committed on ${head}.`);
                if (estimate > travelCommittedAmount) {
                    lines.push(
                        `The remaining ${inr(estimate - travelCommittedAmount)} of the ${inr(estimate)} estimate is subject to availability and will be checked at settlement.`,
                    );
                }
            } else if (isBudgetLoading) {
                lines.push(`Checking the balance of ${head}…`);
            } else if (travelHeadCommitable !== null && estimate > 0) {
                if (estimate > travelHeadCommitable) {
                    lines.push(`${head} has ${inr(travelHeadCommitable)} available.`);
                    lines.push(
                        `${inr(travelHeadCommitable)} will be committed by R&D staff; the remaining ${inr(estimate - travelHeadCommitable)} is subject to availability and will be checked at settlement.`,
                    );
                } else {
                    lines.push(`${inr(estimate)} will be committed by R&D staff (${head} has ${inr(travelHeadCommitable)} available).`);
                }
            } else if (estimate > 0) {
                lines.push(`Estimate ${inr(estimate)}, to be committed by R&D staff up to the balance of ${head}.`);
            }
            return { answer, lines };
        }

        return { answer, lines };
    }, [formData.travel_financial_assistance, formData.total_estimate, defaultCommitBudgetHead,
        settleBlockedByAssistance, travelHeadCommitable, travelCommittedAmount, isBudgetLoading]);

    // A "Yes" travel whose head has nothing left to commit can't be committed (0 isn't a
    // commitment), so at the staff step it becomes "Subject to Availability" — approved without
    // a commitment, settled later when funds are available. The server re-reads the balance.
    const { call: switchToSubjectToAvailability } = useFrappePostCall(
        'rndopsapp.rndopsapp.doctype.travel.travel.switch_to_subject_to_availability',
    );
    const faSwitchAttempted = useRef(false);
    useEffect(() => {
        if (
            faSwitchAttempted.current ||
            !docName ||
            !isRnDStaff ||
            !isFaYes ||
            formData.workflow_state !== "Pending Staff Approval" ||
            isCommittedForGate !== false ||
            travelHeadCommitable === null ||
            travelHeadCommitable > 0
        ) return;
        faSwitchAttempted.current = true;
        switchToSubjectToAvailability({ docname: docName })
            .then((res) => {
                if (res?.message?.status === "success") {
                    alert(
                        `"${defaultCommitBudgetHead}" has no commitable balance, so this travel was changed from ` +
                        `financial assistance "Yes" to "Subject to Availability". It can be forwarded without a ` +
                        `commitment and settled later when funds are available.`,
                    );
                    handleRefresh();
                }
            })
            .catch((err) => {
                setErrorModal({ open: true, title: "Could Not Update Financial Assistance", message: parseFrappeError(err) });
            });
    }, [docName, isRnDStaff, isFaYes, formData.workflow_state, isCommittedForGate, travelHeadCommitable,
        defaultCommitBudgetHead, switchToSubjectToAvailability, handleRefresh]);

    // --- SUBMIT DRAFT ---
    const handleSubmitDraft = async () => {
        if (!docName || isSubmitting) return;
        setIsSubmitting(true);
        try {
            const submitRes = await submitDocument({ docname: docName });
            if (submitRes?.message?.status === 'success') {
                alert("Travel application submitted successfully!");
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

    // --- DIRECTOR APPROVAL (International travel) ---
    // See docs/travel-director-approval-implementation.md
    const openDirectorReviewPrintWindow = async (variant: "director" | "general" = "director") => {
        const [resolvedDepartment, declarationFields, activityLogHtml] = await Promise.all([
            resolveDepartmentLabel(formData.department_travel),
            fetchDeclarationFields("Travel"),
            fetchActivityLogHtml(
                "Travel",
                docName || "",
                variant === "general" ? ["comment", "creation"] : undefined,
            ),
        ]);
        // travel_leave_balance_html isn't a declaration — it's the applicant's
        // SCL balance card, which prints as its own compact table row (built
        // from the real, per-applicant scl_balance data — see sclBalanceData)
        // instead of being shown here or as the large styled card.
        const declarationsHtml = Object.entries(declarationFields)
            .filter(([fieldname]) => fieldname !== "travel_leave_balance_html")
            .map(([, html]) => html)
            .join("");
        const sclBalanceRow = buildSclBalanceRow(sclBalanceData);
        const html = generateTravelDirectorReviewHtml(
            formData,
            defaultCommitBudgetHead,
            resolvedDepartment,
            declarationsHtml,
            activityLogHtml,
            sclBalanceRow,
            resolvedProjectTitle,
            variant,
        );
        const printWindow = window.open("", "_blank");
        if (printWindow) {
            printWindow.document.write(html);
            printWindow.document.close();
            setTimeout(() => printWindow.print(), 500);
        }
    };

    // First time: print the review copy AND perform the real "Send for
    // Director Approval" workflow transition, in one click, per the
    // requirement — this moves workflow_state to "Pending Director Approval".
    const handlePrintAndSendToDirector = async () => {
        if (!docName) return;
        openDirectorReviewPrintWindow("director");
        try {
            const res = await performTravelAction({ docname: docName, action: "Send for Director Approval" });
            if (res?.message?.status && res.message.status !== "success") {
                throw new Error(res.message.message || "Action failed");
            }
            handleRefresh();
        } catch (err: any) {
            setErrorModal({ open: true, title: "Submission Failed", message: parseFrappeError(err) });
        }
    };

    // Any time after that: reprint only, no API call — covers a lost/forgotten
    // hard copy without re-triggering the status flip.
    const handleDownloadDirectorReview = () => {
        openDirectorReviewPrintWindow("director");
    };

    const handleDirectorPdfFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
        const file = e.target.files?.[0];
        e.target.value = "";
        if (!file || !docName) return;
        try {
            const fd = new FormData();
            fd.append("file", file, file.name);
            fd.append("doctype", "Travel");
            fd.append("docname", docName);
            fd.append("fieldname", "director_signed_pdf");
            fd.append("is_private", "1");
            const uploadRes = await fetch(`${FRAPPE_BASE_URL}/api/method/upload_file`, {
                method: "POST",
                body: fd,
                credentials: "include",
            });
            const uploadJson = await uploadRes.json();
            const fileUrl = uploadJson?.message?.file_url;
            if (!uploadRes.ok || !fileUrl) {
                throw new Error(uploadJson?.message?.message || "Upload failed");
            }
            await attachDirectorPdf({ docname: docName, file_url: fileUrl });
            handleRefresh();
        } catch (err: any) {
            setErrorModal({ open: true, title: "Submission Failed", message: parseFrappeError(err) });
        }
    };

    // --- COMMIT ---
    // handleCommit moved to CommitPayment component

    // --- PAYMENT ---
    const handlePayment = async () => {
        if (!paymentAmount || !commitHead || !docName) {
            alert("Please select a budget head and enter an amount.");
            return;
        }
        try {
            await submitPayment({
                doctype: "Travel",
                name: docName,
                project_name: projectTitle,
                payment_amount: parseFloat(paymentAmount),
                budget_head: commitHead,
                bmr: "",
            });
            alert("Payment recorded successfully!");
            setPaymentAmount("");
            window.location.reload();
        } catch (error: any) {
            setErrorModal({ open: true, title: "Submission Failed", message: parseFrappeError(error) });
        }
    };

    // No-op handlers for read-only form
    const noOp = () => {};

    // --- RENDER ---
    if (loading) return <GlobalLoader isLoading={true} />;

    return (
        <div className="psd-root min-h-screen">

            <main className="flex-1 p-0 w-full space-y-2.5">
                {/* Header */}
                <header className="psd-hero relative flex flex-wrap items-center justify-between gap-3 overflow-hidden rounded-lg border-[2.5px] border-transparent [background:linear-gradient(var(--psd-surface),var(--psd-surface))_padding-box,linear-gradient(135deg,#6842D9,#4775E8,#0DA875,#F59E0B,#F47721)_border-box] px-3 py-2">
                    <div className="relative z-10 flex min-w-0 items-center gap-2.5">
                        <button
                            type="button"
                            onClick={() => {
                                if ((window.history.state?.idx ?? 0) > 0) navigate(-1);
                                else navigate('/');
                            }}
                            title="Go Back"
                            aria-label="Go Back"
                            className="psd-focus grid size-8 shrink-0 place-items-center rounded-lg border border-[var(--psd-border)] bg-[var(--psd-surface)] text-[var(--psd-body)] transition-colors hover:border-[var(--psd-primary)] hover:text-[var(--psd-primary)]"
                        >
                            <ArrowLeft className="h-4 w-4" />
                        </button>
                        <div className="grid size-[30px] shrink-0 place-items-center rounded-lg bg-gradient-to-br from-[#6842D9] to-[#4775E8] text-white shadow-sm">
                            <Plane className="size-4" strokeWidth={1.8} />
                        </div>
                        <div className="min-w-0">
                            <div className="flex flex-wrap items-center gap-2">
                                <span className="text-[10px] font-bold uppercase leading-none tracking-[0.16em] text-[var(--psd-body)]">Travel</span>
                                <span className="inline-flex items-center rounded-full border border-[var(--psd-review)]/40 bg-[var(--psd-review-bg)] px-2.5 py-0.5 text-[10px] font-bold text-[#B26A00] dark:text-amber-300">
                                    {formData.workflow_state || 'Draft'}
                                </span>
                            </div>
                            <h1 className="mt-0.5 font-mono text-[16px] font-bold leading-tight tracking-[-0.01em] text-[var(--psd-heading)]">{formData.name || docName || 'Travel'}</h1>
                        </div>
                    </div>
                    <div className="relative z-10 flex flex-wrap items-center gap-2">
                        {(resolvedProjectNo || formData.travel_project_number) && (
                            <span className="hidden font-mono text-xs font-semibold text-[var(--psd-body)] md:block" title={resolvedProjectTitle || formData.travel_project_title}>
                                {resolvedProjectNo || formData.travel_project_number}
                            </span>
                        )}
                    <ViewProjectButton doctype="Travel" data={formData} />
                    {!cancellationStatus?.message?.has_pending && docName && formData.workflow_state && formData.workflow_state !== "Draft" && (
                        <TravelActionButtons
                            docName={docName}
                            onActionComplete={handleRefresh}
                            commitRequired={commitRequired}
                            workflowState={formData.workflow_state}
                            otherPiId={formData.travel_other_pi_id}
                            isPiProjectStep={isOtherPiStep}
                            otherPiProject={otherPiProject}
                            otherPiHead={otherPiHead}
                            otherPiProjects={otherPiProjects}
                        />
                    )}
                    {(formData.workflow_state === "Draft" || !formData.workflow_state) && docName && (
                        <>
                            <button
                                onClick={() => navigate(`/travel?edit=${docName}`)}
                                className="inline-flex items-center gap-2 px-4 py-2 rounded-lg font-bold text-sm bg-white border border-zinc-200 text-zinc-700 hover:bg-zinc-50 dark:bg-zinc-900 dark:border-zinc-700 dark:text-zinc-300 dark:hover:bg-zinc-800 shadow-sm transition-all"
                            >
                                <EditIcon className="w-4 h-4" />
                                Edit
                            </button>
                            <button
                                onClick={handleSubmitDraft}
                                disabled={isSubmitting}
                                className="inline-flex items-center gap-2 px-4 py-2 rounded-lg font-bold text-sm bg-[var(--psd-primary)] text-white hover:bg-[var(--psd-primary-hover)] shadow-sm transition-all disabled:opacity-50"
                            >
                                <Send className="w-4 h-4" />
                                {isSubmitting ? "Submitting..." : "Submit Application"}
                            </button>
                        </>
                    )}
                    {docName && (
                        <button
                            onClick={() => openDirectorReviewPrintWindow("general")}
                            className="inline-flex items-center gap-2 px-4 py-2 rounded-lg font-bold text-sm bg-white border border-zinc-200 text-zinc-700 hover:bg-zinc-50 dark:bg-zinc-900 dark:border-zinc-700 dark:text-zinc-300 dark:hover:bg-zinc-800 shadow-sm transition-all"
                            title="Print / PDF"
                        >
                            <Printer className="w-4 h-4" />
                            Print
                        </button>
                    )}
                    {showSettleButton && docName && (
                        <button
                            onClick={() => navigate(`/ta-da-settlement?project=${resolvedProjectNo || formData.travel_project_number}&travel_ref=${docName}`)}
                            className="inline-flex items-center gap-2 px-4 py-2 rounded-lg font-bold text-sm bg-[var(--psd-primary)] text-white hover:bg-[var(--psd-primary-hover)] shadow-sm transition-all"
                        >
                            <ReceiptText className="w-4 h-4" />
                            Settle Travel
                        </button>
                    )}
                    </div>
                </header>

                {/* Workflow Timeline */}
                <div className="mt-0 mb-3">
                    <WorkflowTimeline currentState={formData.workflow_state || 'Draft'} isInternational={isInternational} />
                </div>

                {/* Warning Banner if there's a pending cancellation */}
                {cancellationStatus?.message?.has_cancellation && (
                    <CancellationStatusBanner
                        requests={cancellationStatus?.message?.cancellation_requests}
                        currentUser={currentUser}
                    />
                )}

                {/* Other-PI approval: pick which of your projects funds this travel */}
                {isOtherPiStep && (
                    <div className="mb-3 px-3 py-2 rounded-lg border border-[#D97757]/30 bg-[#FFF7ED] dark:bg-[var(--psd-primary)]/10 shadow-sm">
                        <div className="text-[13px] font-bold text-[var(--psd-heading)] mb-0.5">
                            Approve against one of your projects
                        </div>
                        <p className="text-xs text-[var(--psd-body)] mb-3">
                            This travel is charged to your project. Select the project and account head, then use Actions → Forward.
                        </p>
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 min-w-0">
                            <div>
                                <label className="block text-[11px] font-bold uppercase tracking-wide text-[var(--psd-body)] mb-1">
                                    Project
                                </label>
                                <select
                                    value={otherPiProject}
                                    onChange={(e) => setOtherPiProject(e.target.value)}
                                    className="w-full min-w-0 rounded-lg border border-[var(--psd-border)] bg-[var(--psd-surface)] px-3 py-2 text-sm text-[var(--psd-heading)]"
                                >
                                    <option value="">Select project…</option>
                                    {otherPiProjects.map((p) => {
                                        const blocked = advanceRequested && pfmsOtherPiProjects.has(p.value);
                                        return (
                                            <option key={p.value} value={p.value} disabled={blocked}>
                                                {blocked ? `${p.label} (PFMS – advance not allowed)` : p.label}
                                            </option>
                                        );
                                    })}
                                </select>
                                {advanceRequested && pfmsOtherPiProjects.size > 0 && (
                                    <p className="mt-1 text-[11px] text-[var(--psd-body)]">
                                        This travel requests an advance, so PFMS projects cannot be selected.
                                    </p>
                                )}
                            </div>
                            <div>
                                <label className="block text-[11px] font-bold uppercase tracking-wide text-[var(--psd-body)] mb-1">
                                    Account Head
                                </label>
                                <select
                                    value={otherPiHead}
                                    onChange={(e) => setOtherPiHead(e.target.value)}
                                    disabled={!otherPiProject}
                                    className="w-full min-w-0 rounded-lg border border-[var(--psd-border)] bg-[var(--psd-surface)] px-3 py-2 text-sm text-[var(--psd-heading)] disabled:opacity-50"
                                >
                                    <option value="">Select account head…</option>
                                    {otherPiHeads.map((h) => (
                                        <option key={h.value} value={h.value}>{h.label}</option>
                                    ))}
                                </select>
                            </div>
                        </div>
                    </div>
                )}

                <div className="grid grid-cols-1 lg:grid-cols-4 gap-3">
                    {/* Main Content — read-only form */}
                    <div className="lg:col-span-3">
                        <FrappeCard className="psd-uform space-y-3">
                            <TravelApplicantSummary
                                webmail={formData.webmail_id_travel}
                                fullName={formData.applicant_name_travel}
                                department={formData.department_travel}
                                designation={formData.designation_travel}
                                projectNo={resolvedProjectNo || formData.travel_project_number}
                            />
                            <DynamicFormRenderer
                                fields={renderedFields}
                                formData={formData}
                                linkOptions={linkOptions}
                                onChange={noOp}
                                onFileChange={noOp}
                                onTableRowChange={noOp}
                                onTableFileChange={noOp}
                                onAddTableRow={noOp}
                                onDeleteTableRow={noOp}
                                readOnly={true}
                            />
                        </FrappeCard>
                    </div>

                    {/* Sidebar */}
                    <aside className="lg:col-span-1 space-y-3">
                        {/* Financial assistance: what is committed and what is subject to availability */}
                        {faSummary && (
                            <div className="psd-card !rounded-xl px-4 py-3">
                                <div className="flex items-center justify-between gap-2 mb-1.5">
                                    <span className="text-xs font-semibold text-[var(--psd-body)] uppercase tracking-wider">
                                        Financial Assistance
                                    </span>
                                    <span
                                        className={cn(
                                            "px-2.5 py-0.5 text-xs font-bold rounded-full whitespace-nowrap",
                                            faSummary.answer === FA_YES &&
                                                "bg-green-100 text-green-700 dark:bg-green-900/30 dark:text-green-400",
                                            faSummary.answer === FA_SUBJECT_TO_AVAILABILITY &&
                                                "bg-amber-100 text-amber-700 dark:bg-amber-900/30 dark:text-amber-400",
                                            faSummary.answer === FA_NO &&
                                                "bg-zinc-100 text-zinc-700 dark:bg-zinc-800 dark:text-zinc-300",
                                        )}
                                    >
                                        {faSummary.answer}
                                    </span>
                                </div>
                                {faSummary.lines.map((line) => (
                                    <p key={line} className="text-xs text-[var(--psd-body)] leading-relaxed">
                                        {line}
                                    </p>
                                ))}
                            </div>
                        )}

                        {/* TA/DA settlement status (the travel's own workflow state / last
                            modified are intentionally not shown here) */}
                        {tadaSettlement && (
                            <div className="psd-card !rounded-xl p-3">
                                <div className="flex justify-between items-center text-sm">
                                    <span className="text-[var(--psd-body)]">TA/DA Settlement</span>
                                    <span
                                        className={cn(
                                            "px-3 py-1 text-xs font-bold rounded-full",
                                            tadaSettlement.workflow_state === "Approved" &&
                                                "bg-green-100 text-green-700 dark:bg-green-900/30 dark:text-green-400",
                                            tadaSettlement.workflow_state === "Rejected" &&
                                                "bg-red-100 text-red-700 dark:bg-red-900/30 dark:text-red-400",
                                            !["Approved", "Rejected"].includes(tadaSettlement.workflow_state || "") &&
                                                "bg-blue-100 text-blue-700 dark:bg-blue-900/30 dark:text-blue-400",
                                        )}
                                    >
                                        {tadaSettlement.workflow_state || "Pending"}
                                    </span>
                                </div>
                            </div>
                        )}

                        {/* Director-signed document, once the panel above is no longer shown (e.g. Approved) */}
                        {directorSignedPdf && !showDirectorPanel && (
                            <a
                                href={getFileUrl(directorSignedPdf)}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="flex items-center gap-2 text-sm font-medium text-emerald-700 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-900/20 border border-emerald-200 dark:border-emerald-800 rounded-lg px-3 py-2.5"
                            >
                                <Download className="w-4 h-4" />
                                View Director Approval Document
                            </a>
                        )}

                        {/* Director Approval — International travel only.
                            See docs/travel-director-approval-implementation.md */}
                        {showDirectorPanel && (
                            <div className="psd-card !rounded-xl p-3">
                                <h3 className="text-[12px] font-extrabold text-[var(--psd-heading)] uppercase tracking-wide mb-2">
                                    Director Approval
                                </h3>
                                <p className="text-xs text-[var(--psd-body)] mb-4 leading-relaxed">
                                    This is an International travel application and requires Director
                                    approval before the Dean can give final approval.
                                </p>

                                <div className="space-y-3">
                                    {/* Dean: first-time print & send (real "Send for Director Approval" transition) */}
                                    {isDeanRnd && isPendingDeanApproval && (
                                        <button
                                            onClick={handlePrintAndSendToDirector}
                                            disabled={isSendingToDirector}
                                            className="w-full flex items-center justify-center gap-2 bg-[var(--psd-primary)] hover:bg-[var(--psd-primary-hover)] text-white px-4 py-2.5 rounded-lg text-sm font-semibold transition-colors shadow-sm disabled:opacity-50"
                                        >
                                            <Printer className="w-4 h-4" />
                                            {isSendingToDirector ? "Sending…" : "Print & Send for Director Approval"}
                                        </button>
                                    )}

                                    {/* Dean: reprint any time after the first send, while the signed copy is outstanding */}
                                    {isDeanRnd && isPendingDirectorApproval && !directorSignedPdf && (
                                        <button
                                            onClick={handleDownloadDirectorReview}
                                            className="w-full flex items-center justify-center gap-2 bg-[var(--psd-surface)] border border-[var(--psd-border)] text-[var(--psd-heading)] hover:bg-zinc-50 dark:hover:bg-zinc-700 px-4 py-2.5 rounded-lg text-sm font-semibold transition-colors shadow-sm"
                                        >
                                            <Download className="w-4 h-4" />
                                            Download for Director Approval
                                        </button>
                                    )}

                                    {/* staff, RnD: upload the Director-signed copy once sent */}
                                    {isRnDStaff && isPendingDirectorApproval && !directorSignedPdf && (
                                        <label className="w-full flex items-center justify-center gap-2 bg-[var(--psd-primary)] hover:bg-[var(--psd-primary-hover)] text-white px-4 py-2.5 rounded-lg text-sm font-semibold transition-colors shadow-sm cursor-pointer disabled:opacity-50">
                                            <UploadCloud className="w-4 h-4" />
                                            {isUploadingDirectorPdf ? "Uploading…" : "Upload Director-Signed Copy"}
                                            <input
                                                type="file"
                                                accept="application/pdf,image/*"
                                                className="hidden"
                                                disabled={isUploadingDirectorPdf}
                                                onChange={handleDirectorPdfFileChange}
                                            />
                                        </label>
                                    )}

                                    {isPendingDeanApproval && !isDeanRnd && (
                                        <p className="text-xs text-[var(--psd-body)]">
                                            Awaiting the Dean to send this application for Director approval.
                                        </p>
                                    )}

                                    {isPendingDirectorApproval && !directorSignedPdf && !isRnDStaff && !isDeanRnd && (
                                        <p className="text-xs text-amber-700 dark:text-amber-300">
                                            Sent for Director approval — awaiting the signed copy from staff, RnD.
                                        </p>
                                    )}

                                    {directorSignedPdf && (
                                        <a
                                            href={getFileUrl(directorSignedPdf)}
                                            target="_blank"
                                            rel="noopener noreferrer"
                                            className="flex items-center gap-2 text-sm font-medium text-emerald-700 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-900/20 border border-emerald-200 dark:border-emerald-800 rounded-lg px-3 py-2.5"
                                        >
                                            <Download className="w-4 h-4" />
                                            View Director-Signed Copy
                                        </a>
                                    )}
                                </div>
                            </div>
                        )}

                        {/* Project Budget: hidden when there is no balance to show (₹ 0 and no head with funds) */}
                        {(commitableBalance || 0) !== 0 || budgetHeads.some((h) => headBalances[h] && headBalances[h]?.received !== 0) ? (
                        <div className="psd-card !rounded-xl px-4 py-3">
                            <div className="flex items-center justify-between mb-2">
                                <span className="text-xs font-semibold text-[var(--psd-body)] uppercase tracking-wider">
                                    Commitable Balance
                                </span>
                                <span className={`text-sm font-bold ${commitableBalance < 0 ? "text-red-500" : "text-[var(--psd-primary)]"}`}>
                                    ₹ {(commitableBalance || 0).toLocaleString("en-IN")}
                                </span>
                            </div>

                            {/* Per-head breakdown */}
                            {budgetHeads.filter((h) => headBalances[h]?.received !== 0).length > 0 && (
                                <div className="mb-2 divide-y divide-zinc-100 dark:divide-zinc-800 border border-zinc-100 dark:border-zinc-800 rounded-lg overflow-hidden">
                                    {budgetHeads
                                        .filter((h) => headBalances[h]?.received !== 0)
                                        .map((head) => {
                                            const bal = headBalances[head];
                                            if (!bal) return null;
                                            const isNegative = bal.commitable < 0;
                                            return (
                                                <div key={head} className="flex items-center justify-between px-3 py-1.5 bg-zinc-50 dark:bg-zinc-900/50">
                                                    <span className="text-[11px] text-[var(--psd-body)] truncate max-w-[130px]" title={head}>
                                                        {head}
                                                    </span>
                                                    <span className={`text-[11px] font-bold tabular-nums ${isNegative ? "text-red-500" : "text-emerald-600 dark:text-emerald-400"}`}>
                                                        ₹ {bal.commitable.toLocaleString("en-IN")}
                                                    </span>
                                                </div>
                                            );
                                        })}
                                    <div className="flex items-center justify-between px-3 py-1.5 bg-zinc-100 dark:bg-zinc-800 border-t border-zinc-200 dark:border-zinc-700">
                                        <span className="text-[11px] font-semibold text-zinc-600 dark:text-zinc-300 uppercase tracking-wide">Total</span>
                                        <span className={`text-[11px] font-bold tabular-nums ${commitableBalance < 0 ? "text-red-500" : "text-[var(--psd-primary)]"}`}>
                                            ₹ {(commitableBalance || 0).toLocaleString("en-IN")}
                                        </span>
                                    </div>
                                </div>
                            )}

                            <button
                                onClick={() => setIsLedgerOpen(true)}
                                className="w-full flex items-center justify-center gap-1.5 py-1.5 rounded-lg bg-zinc-50 dark:bg-zinc-800 text-[var(--psd-primary)] font-semibold text-xs hover:bg-[#B2DFDB] transition-colors"
                            >
                                <LedgerIcon className="w-4 h-4" />
                                View Project Ledger
                            </button>
                        </div>
                        ) : null}

                        {/* Commit Payment — right below Project Budget */}
                        {showCommitSection && (
                            <CommitPayment
                                doctype="Travel"
                                docName={docName || ""}
                                projectName={projectTitle}
                                budgetHeads={budgetHeads}
                                defaultBudgetHead={defaultCommitBudgetHead}
                                actualBalance={actualBalance}
                                commitableBalance={commitableBalance}
                                // Yes: pre-filled with the estimate capped at the head's commitable
                                // balance, and blocked above it (headBalances turns that check on).
                                billAmount={cappedCommitAmount}
                                headBalances={isFaYes ? headBalances : undefined}
                                disabled={!canSubmitCommitment}
                                disabledReason="Only staff, RnD can submit a commitment. Hos, RnD can view what staff, RnD already committed here."
                                onCommitSuccess={() => handleRefresh()}
                                onStagingStatusChange={(committed) => setIsCommittedForGate(committed)}
                            />
                        )}

                        {/* HoS read-only commitment view */}
                        {showCommitReadOnly && (
                            <div className="psd-card !rounded-xl p-3">
                                <h3 className="text-sm font-bold text-[var(--psd-body)] uppercase tracking-wider mb-4">
                                    Commitment by R&D Staff
                                </h3>
                                <div className="bg-blue-50 dark:bg-blue-900/20 p-3 rounded-lg border border-blue-100 dark:border-blue-800 flex flex-col gap-1">
                                    <p className="text-xs text-blue-600 dark:text-blue-400 font-semibold uppercase tracking-wide">
                                        Linked Commitment
                                    </p>
                                    <div className="flex justify-between items-end">
                                        <p className="text-sm font-medium text-blue-900 dark:text-blue-200">
                                            {displayCommitment?.head}
                                        </p>
                                        <p className="text-lg font-bold text-blue-700 dark:text-blue-300">
                                            ₹ {Number(displayCommitment?.committed || 0).toLocaleString("en-IN")}
                                        </p>
                                    </div>
                                </div>
                            </div>
                        )}

                        {/* Record Payment */}
                        {!cancellationFrozen && showCommitSection && isCommitted && (
                            <div className="psd-card !rounded-xl p-3">
                                <h3 className="text-sm font-bold text-[var(--psd-body)] uppercase tracking-wider mb-4">
                                    Record Payment
                                </h3>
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
                                                    ₹ {Number(displayCommitment?.committed || 0).toLocaleString("en-IN")}
                                                </p>
                                            </div>
                                        </div>
                                        <div>
                                            <label className="block text-sm font-medium text-[var(--psd-heading)] mb-1">
                                                Payment Amount (₹)
                                            </label>
                                            <input
                                                type="number"
                                                className="w-full px-3 py-2 border border-[var(--psd-border)] rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-[#D97757]/25"
                                                placeholder="e.g., 5000"
                                                value={paymentAmount}
                                                onChange={(e) => setPaymentAmount(e.target.value)}
                                                max={displayCommitment?.committed}
                                            />
                                            <p className="text-xs text-zinc-500 mt-1">
                                                Max: ₹ {Number(displayCommitment?.committed || 0).toLocaleString("en-IN")}
                                            </p>
                                        </div>
                                        <FrappeButton
                                            className="w-full"
                                            variant="outline"
                                            onClick={handlePayment}
                                            disabled={
                                                isPaying ||
                                                !paymentAmount ||
                                                parseFloat(paymentAmount) > (displayCommitment?.committed || 0)
                                            }
                                        >
                                            {isPaying ? "Processing..." : "Submit Payment"}
                                        </FrappeButton>
                                    </div>
                            </div>
                        )}
                    </aside>
                </div>
            </main>

            {docName && <FloatingActivityLogButton doctype="Travel" docname={docName} />}

            {/* Budget Ledger Modal */}
            {isLedgerOpen && (
                <ProjectLedgerModal
                    isOpen={isLedgerOpen}
                    onClose={() => setIsLedgerOpen(false)}
                    projectName={projectTitle}
                    budgetHeadList={budgetHeadList}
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

export default TravelDetails;
