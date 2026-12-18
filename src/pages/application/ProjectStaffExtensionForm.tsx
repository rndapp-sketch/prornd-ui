import React, { useState, useEffect, useCallback, useRef, useMemo } from "react";
import { createPortal } from "react-dom";
import { useNavigate, useSearchParams } from "react-router-dom";
import { useFrappeAuth, useFrappeGetCall, useFrappePostCall } from "frappe-react-sdk";

import { CommitPayment } from "@/components/CommitPayment";
import { useUserRoles } from "@/components/UserRole";
import { useProjectBudget } from "@/hooks/useProjectBudget";
import { extensionAPI } from "@/services/apiService";
import { PageHeader } from "@/components/common/PageHeader";
import ViewProjectButton from "@/components/ViewProjectButton";
import { FloatingActivityLogButton } from "@/components/FloatingActivityLogButton";
import { CommentModal } from "@/components/CommentModal";
import { usePutBack } from "@/components/PutBack";
import {
  ArrowLeft, User as UserIcon, IdCard, Building2, Briefcase,
  FolderOpen, CalendarDays, FileText, AlertCircle, CheckCircle2,
  ChevronDown, Loader2, Clock,
  ArrowRightCircle, CheckCircle, XCircle, IndianRupee,
  UserCheck, TrendingUp, Printer, AlertTriangle,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { DateInputDMY } from "@/components/ui/date-input-dmy";
import { PROJECT_STAFF_YEAR_RANGE, dateBlockingMessage } from "@/utils/dateInput";
import { usePutBackNotice } from "@/hooks/usePutBackNotice";
import "@/pages/dashboards/projectStaffDashboard.css";
import { openIssuedOrder } from "@/utils/extensionOrderPrint";
import { CharLimitAlert } from "@/components/CharLimitAlert";
import { INT_MAX_LENGTH, CURRENCY_MAX_LENGTH } from "@/utils/fieldLimits";
import { parseISO, subMonths, isBefore, startOfDay, isValid, format, differenceInCalendarDays } from "date-fns";

// ── Types ─────────────────────────────────────────────────────────────────────

interface BasicDetails {
  erp_mail?: string;
  ps_first_name?: string;
  ps_middle_name?: string;
  ps_last_name?: string;
  ps_emp_id?: string;
  project_no?: string;
  project_name?: string;
  ps_designation?: string;
  ps_department?: string;
  ps_department_name?: string;
  ps_joining_date?: string;
  ps_term_completion_date?: string;
  ex_date_of_expiry?: string;
  ps_basic_salary?: string;
  no_of_months_worked?: number;
  no_of_days_worked?: number;
  ex_last_ex_date?: string;
  tenures?: Tenure[];
}

interface Tenure {
  name?: string; // table_ymed child row name — present when editable
  joining_date?: string | null;
  term_completion_date?: string | null;
  basic_salary?: string | null;
}

interface ExtensionDoc {
  name: string;
  docstatus: number;
  owner?: string;
  workflow_state?: string;
  ex_proj_name?: string;
  ex_proj_no?: string;
  ex_name?: string;
  ex_emp_id?: string;
  ex_designation?: string;
  department?: string;
  ex_doj?: string;
  ex_date_of_expiry?: string;
  ex_last_ex_date?: string;
  ex_no_of_mon_worked?: string;
  ex_no_of_days_worked?: string;
  ex_period?: string;
  ex_current_basic?: string;
  ex_period_pi?: string;
  ex_period_staff?: string;
  increment_by_pi?: string;
  increment_by_staff?: string;
  ex_scr_id?: string;
  ex_computed_new_joining_date?: string | null;
  ex_computed_new_completion_date?: string | null;
  ex_final_new_joining_date?: string | null;
  ex_final_new_completion_date?: string | null;
}

interface PreviewNewTenure {
  total_months_worked: number;
  gap_days: number;
  new_joining_date: string;
  new_completion_date: string;
  prev_basic_salary: number;
  new_basic_salary: number;
}

interface WorkflowActionsResponse {
  message: {
    status: string;
    actions: string[];
    workflow_state: string;
    docstatus: number;
  };
}

// ── Workflow state definitions ────────────────────────────────────────────────
const WORKFLOW_STAGES = [
  "Draft",
  "Pending PI Approval",
  "Pending Staff Approval",
  "Pending HoS Approval",
  "Approved",
  "Completed",
];

const getStageStatus = (stageName: string, currentState: string) => {
  const stageIdx = WORKFLOW_STAGES.indexOf(stageName);
  const currentIdx = WORKFLOW_STAGES.indexOf(currentState);
  if (currentState === "Rejected" || currentState === "Cancelled") {
    return stageName === currentState ? "failed" : stageIdx < currentIdx ? "completed" : "pending";
  }
  if (stageIdx < currentIdx) return "completed";
  // Completed is the end of the workflow — nothing left in progress.
  if (stageIdx === currentIdx) return currentState === "Completed" ? "completed" : "in-progress";
  return "pending";
};

// ── Helpers ───────────────────────────────────────────────────────────────────

/** YYYY-MM-DD -> DD/MM/YYYY for display (anything else is returned unchanged). */
const fmtDmy = (v?: string | null): string => {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(v ?? ""));
  return m ? `${m[3]}/${m[2]}/${m[1]}` : String(v ?? "");
};

const InfoRow = ({
  icon, label, value, wrap = false, className,
}: { icon: React.ReactNode; label: string; value?: React.ReactNode; wrap?: boolean; className?: string }) => (
  <div className={cn("flex items-start gap-3 rounded-lg bg-zinc-50/70 dark:bg-zinc-900/40 border border-[var(--psd-border)] px-3.5 py-3", className)}>
    <div className="mt-0.5 flex-shrink-0 text-[var(--psd-primary)]/70">{icon}</div>
    <div className="min-w-0 flex-1">
      <p className="text-[10px] font-bold uppercase tracking-wider text-[var(--psd-body)]">{label}</p>
      <div className={cn("mt-0.5 text-sm font-semibold text-[var(--psd-heading)]", wrap ? "break-words leading-snug" : "truncate")}>{value || "—"}</div>
    </div>
  </div>
);

// Headline figure shown in the summary strip at the top of the page.
const StatTile = ({
  label, value, hint, tone = "default",
}: { label: string; value: React.ReactNode; hint?: string; tone?: "default" | "success" }) => (
  <div className={cn(
    "rounded-lg border px-2.5 py-1.5 min-w-0",
    tone === "success"
      ? "border-[var(--psd-approved)]/40 bg-[var(--psd-approved-bg)]"
      : "border-[var(--psd-border)] bg-[var(--psd-surface)]",
  )}>
    <p className="text-[9.5px] font-bold uppercase tracking-wider text-[var(--psd-body)]">{label}</p>
    <p className={cn(
      "mt-0.5 text-[12.5px] font-bold leading-tight break-words",
      tone === "success" ? "text-[#0A8A60] dark:text-emerald-300" : "text-[var(--psd-heading)]",
    )}>{value}</p>
    {hint && <p className="mt-0.5 text-[11px] text-[var(--psd-body)] break-words">{hint}</p>}
  </div>
);

const stateBadgeClass = (state: string) => {
  const s = state.toLowerCase();
  if (s === "approved") return "bg-emerald-100 text-emerald-700 dark:bg-emerald-900/30 dark:text-emerald-400";
  if (s === "rejected" || s === "cancelled") return "bg-red-100 text-red-700 dark:bg-red-900/30 dark:text-red-400";
  if (s === "draft") return "bg-zinc-100 text-zinc-600 dark:bg-zinc-800 dark:text-zinc-400";
  return "bg-amber-100 text-amber-700 dark:bg-amber-900/30 dark:text-amber-400";
};

const actionIcon = (action: string) => {
  const a = action.toLowerCase();
  if (a.includes("approve") || a.includes("submit")) return <CheckCircle className="h-4 w-4" />;
  if (a.includes("reject") || a.includes("cancel")) return <XCircle className="h-4 w-4" />;
  return <ArrowRightCircle className="h-4 w-4" />;
};

const getErrorText = (error: unknown, fallback = "") => {
  if (typeof error === "string") return error;
  if (error instanceof Error && error.message) return error.message;
  if (typeof error === "object" && error !== null) {
    const errorLike = error as Partial<Record<"message" | "_server_messages" | "exception", unknown>>;
    const value = errorLike.message || errorLike._server_messages || errorLike.exception;
    if (typeof value === "string" && value) return value;
  }
  return fallback;
};

// ── Workflow Timeline ─────────────────────────────────────────────────────────

const WorkflowTimeline: React.FC<{ currentState: string }> = ({ currentState }) => {
  const stages = WORKFLOW_STAGES.includes(currentState)
    ? WORKFLOW_STAGES
    : [...WORKFLOW_STAGES.slice(0, -2), currentState, "Approved", "Completed"];

  return (
    <div className="overflow-x-auto pb-1">
      <div className="flex items-center min-w-max">
        {stages.map((stage, idx) => {
          const status = getStageStatus(stage, currentState);
          return (
            <React.Fragment key={stage}>
              <div className="flex flex-col items-center gap-1 min-w-[68px]">
                <div className={cn(
                  "w-6 h-6 rounded-full flex items-center justify-center text-white text-[10px] font-bold flex-shrink-0",
                  status === "completed" && "bg-emerald-500",
                  status === "in-progress" && "bg-[var(--psd-primary)]",
                  status === "pending" && "bg-zinc-300 dark:bg-zinc-600",
                  status === "failed" && "bg-red-500",
                )}>
                  {status === "completed" ? "✓" : status === "failed" ? "✗" : idx + 1}
                </div>
                <span className={cn(
                  "text-[9.5px] font-semibold text-center leading-tight",
                  status === "in-progress" && "text-[var(--psd-primary)]",
                  status === "completed" && "text-emerald-600 dark:text-emerald-400",
                  status === "failed" && "text-red-500",
                  status === "pending" && "text-[var(--psd-muted)]",
                )}>
                  {stage}
                </span>
              </div>
              {idx < stages.length - 1 && (
                <div className={cn(
                  "h-0.5 flex-1 mx-1.5 min-w-[16px]",
                  getStageStatus(stages[idx + 1], currentState) !== "pending"
                    ? "bg-emerald-400"
                    : "bg-zinc-200 dark:bg-zinc-700",
                )} />
              )}
            </React.Fragment>
          );
        })}
      </div>
    </div>
  );
};

// ── Main Component ────────────────────────────────────────────────────────────

const ProjectStaffExtensionForm: React.FC = () => {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const editDocName = searchParams.get("edit");
  const projectParam = searchParams.get("project") || "";
  const { currentUser } = useFrappeAuth();
  const { roles } = useUserRoles(currentUser ?? null);

  // Editable Form fields
  const [lastExtensionDate, setLastExtensionDate] = useState("");
  const [noOfMonthsWorked, setNoOfMonthsWorked] = useState("");
  const [noOfDaysWorked, setNoOfDaysWorked] = useState("");
  const [extensionPeriod, setExtensionPeriod] = useState("");
  const [extensionPeriodPI, setExtensionPeriodPI] = useState("");
  const [extensionPeriodStaff, setExtensionPeriodStaff] = useState("");
  const [incrementPI, setIncrementPI] = useState("");
  const [incrementStaff, setIncrementStaff] = useState("");
  const [committeeId, setCommitteeId] = useState("");

  const [savedPIPeriod, setSavedPIPeriod] = useState("");
  const [savedPIIncrement, setSavedPIIncrement] = useState("");
  const [savedStaffPeriod, setSavedStaffPeriod] = useState("");
  const [savedStaffIncrement, setSavedStaffIncrement] = useState("");
  const [savedCommitteeId, setSavedCommitteeId] = useState("");

  // New-tenure computation — system-suggested (read-only) vs the editable
  // final override that wins at approval time if the staff user sets it.
  const [computedNewJoiningDate, setComputedNewJoiningDate] = useState<string>("");
  const [computedNewCompletionDate, setComputedNewCompletionDate] = useState<string>("");
  const [finalNewJoiningDate, setFinalNewJoiningDate] = useState<string>("");
  const [finalNewCompletionDate, setFinalNewCompletionDate] = useState<string>("");
  // Last system-suggested dates. A final date still equal to its suggestion was never
  // changed by staff, so it follows a new suggestion (e.g. after the period changes).
  const lastSuggestedDatesRef = useRef({ joining: "", completion: "" });
  const [tenurePreview, setTenurePreview] = useState<PreviewNewTenure | null>(null);
  const [tenurePreviewError, setTenurePreviewError] = useState<string | null>(null);
  const [tenurePreviewLoading, setTenurePreviewLoading] = useState(false);
  // Staff-only correction of the applicant's tenure history (table_ymed).
  const [isEditingTenures, setIsEditingTenures] = useState(false);
  const [tenureDraft, setTenureDraft] = useState<Tenure[]>([]);
  const [savingTenures, setSavingTenures] = useState(false);

  const [docName, setDocName] = useState<string | null>(null);
  const [docstatus, setDocstatus] = useState(0);
  const [workflowState, setWorkflowState] = useState("Draft");
  const [loadedExtension, setLoadedExtension] = useState<ExtensionDoc | null>(null);
  const [availableActions, setAvailableActions] = useState<string[]>([]);
  const [pendingAction, setPendingAction] = useState<string | null>(null);
  const [isBusy, setIsBusy] = useState(false);
  const [toast, setToast] = useState<{ type: "success" | "error"; msg: string } | null>(null);
  const [isCommittedForGate, setIsCommittedForGate] = useState<boolean | null>(null);
  const [isEditing, setIsEditing] = useState(true);

  // Actions dropdown + comment modal (mirrors the workflow-actions pattern used elsewhere in the app)
  const [actionsMenuOpen, setActionsMenuOpen] = useState(false);
  const [actionsMenuPos, setActionsMenuPos] = useState<{ top?: number; bottom?: number; left: number }>({ top: 0, left: 0 });
  const actionsMenuBtnRef = useRef<HTMLButtonElement>(null);
  const actionsMenuPortalRef = useRef<HTMLDivElement>(null);
  const [modalAction, setModalAction] = useState<string | null>(null);
  const [modalRequireComment, setModalRequireComment] = useState(true);

  // ── Data fetching ───────────────────────────────────────────────────────────

  const { data: basicResp, isLoading: basicLoading } = useFrappeGetCall<{
    message: BasicDetails | null;
  }>(
    "rndopsapp.rndopsapp.doctype.project_staff_details.project_staff_details.get_my_basic_details",
    undefined,
    currentUser ? undefined : null,
    { revalidateOnFocus: false },
  );
  const basic = basicResp?.message ?? null;
  const isEditMode = !!editDocName;
  // In edit/review mode `basic` describes the current viewer (e.g. a reviewing PI),
  // not the applicant, so it must never win over the saved application data.
  const applicantSource = isEditMode ? null : basic;

  // Applicant's tenure history for an existing extension (reviewers can't use
  // `basic`, which is themselves). `can_edit` is true only for R&D Staff at
  // 'Pending Staff Approval' — enforced again by the backend on update.
  const { data: applicantTenuresResp, mutate: mutateApplicantTenures } = useFrappeGetCall<{
    message: { tenures: Tenure[]; can_edit: boolean };
  }>(
    extensionAPI.getApplicantTenures,
    { docname: editDocName },
    editDocName && currentUser ? undefined : null,
    { revalidateOnFocus: false },
  );
  const applicantTenures = applicantTenuresResp?.message?.tenures;

  // DocType meta (incl. Customize Form / Property Setter overrides) so fields marked
  // hidden in the backend stay hidden here too.
  const { data: doctypeMetaResp } = useFrappeGetCall<{
    docs?: { name: string; fields?: { fieldname: string; hidden?: 0 | 1 }[] }[];
  }>("frappe.desk.form.load.getdoctype", { doctype: "Project Staff Extension" }, undefined, {
    revalidateOnFocus: false,
  });
  const hiddenFields = useMemo(
    () =>
      new Set(
        (doctypeMetaResp?.docs?.find((d) => d.name === "Project Staff Extension")?.fields ?? [])
          .filter((f) => f.hidden)
          .map((f) => f.fieldname),
      ),
    [doctypeMetaResp],
  );
  const isFieldHidden = (fieldname: string) => hiddenFields.has(fieldname);
  const { call: updateApplicantTenures } = useFrappePostCall<{
    message: { tenures: Tenure[]; can_edit: boolean; ex_doj?: string; ex_date_of_expiry?: string };
  }>(extensionAPI.updateApplicantTenures);
  const projectNo = basic?.project_no || loadedExtension?.ex_proj_no || projectParam;

  // Fetch Project Details (for project title)
  const { data: projectList } = useFrappeGetCall<{ message: { project_title: string }[] }>(
    "frappe.client.get_list",
    {
      doctype: "Project Registration",
      filters: [["project_no", "=", projectNo]],
      fields: ["project_title"],
      limit_page_length: 1,
    },
    projectNo ? undefined : null,
    { revalidateOnFocus: false }
  );
  const projectTitle = applicantSource?.project_name || (projectList?.message as any)?.[0]?.project_title || loadedExtension?.ex_proj_name || "";

  const fullName = applicantSource
    ? [applicantSource.ps_first_name, applicantSource.ps_middle_name, applicantSource.ps_last_name].filter(Boolean).join(" ")
    : loadedExtension?.ex_name || (isEditMode ? "" : currentUser || "");
  const { heads: budgetHeads, actualBalance } = useProjectBudget(projectNo);

  const { call: fetchDoc, loading: editDocLoading } = useFrappePostCall<{ message: ExtensionDoc }>(
    "frappe.client.get",
  );

  const { data: listResp, isLoading: listLoading } = useFrappeGetCall<{
    message: { status: string; data: ExtensionDoc[] };
  }>(
    extensionAPI.getList,
    undefined,
    currentUser ? undefined : null,
    { revalidateOnFocus: false },
  );

  const [isCreatingNew, setIsCreatingNew] = useState(searchParams.get("new") === "true");

  // Filter user applications (both Draft and Submitted/In-progress)
  const userApplications = React.useMemo(() => {
    if (!listResp?.message?.data || !currentUser) return [];
    return listResp.message.data.filter((r) => {
      const isMine =
        (basic?.ps_emp_id && r.ex_emp_id === basic.ps_emp_id) ||
        r.owner === currentUser ||
        (currentUser && r.owner?.toLowerCase() === currentUser.toLowerCase());
      return isMine && r.docstatus !== 2;
    });
  }, [listResp, basic, currentUser]);

  useEffect(() => {
    if (editDocName) return;
    if (basic) {
      setNoOfMonthsWorked(basic.no_of_months_worked !== undefined && basic.no_of_months_worked !== null ? String(basic.no_of_months_worked) : "");
      setNoOfDaysWorked(basic.no_of_days_worked !== undefined && basic.no_of_days_worked !== null ? String(basic.no_of_days_worked) : "");
      setLastExtensionDate(basic.ex_last_ex_date ?? "");
    }
  }, [basic, editDocName]);

  useEffect(() => {
    if (!editDocName) return;
    // Wait for the list to resolve first — it's permission-scoped to include
    // records the current user may review (e.g. as PI), whereas frappe.client.get
    // enforces stricter doc-level read permissions that a PI approver may not hold.
    if (listLoading) return;
    let cancelled = false;

    const loadEditDoc = async () => {
      try {
        let doc: ExtensionDoc | undefined = listResp?.message?.data?.find(
          (r) => r.name === editDocName,
        );

        if (!doc) {
          const res = await fetchDoc({
            doctype: "Project Staff Extension",
            name: editDocName,
          });
          doc = res?.message;
        }
        if (!doc || cancelled) return;
        setLoadedExtension(doc);
        setDocName(doc.name);
        setDocstatus(doc.docstatus ?? 0);
        setWorkflowState(doc.workflow_state ?? "Draft");
        setLastExtensionDate(doc.ex_last_ex_date ?? "");
        setNoOfMonthsWorked(doc.ex_no_of_mon_worked ?? "");
        setNoOfDaysWorked(doc.ex_no_of_days_worked ?? "");
        setExtensionPeriod(doc.ex_period ?? "");
        setExtensionPeriodPI(doc.ex_period_pi ?? "");
        setExtensionPeriodStaff(doc.ex_period_staff ?? "");
        setIncrementPI(doc.increment_by_pi ?? "");
        setIncrementStaff(doc.increment_by_staff ?? "");
        setCommitteeId(doc.ex_scr_id ?? "");
        setSavedPIPeriod(doc.ex_period_pi ?? "");
        setSavedPIIncrement(doc.increment_by_pi ?? "");
        setSavedStaffPeriod(doc.ex_period_staff ?? "");
        setSavedStaffIncrement(doc.increment_by_staff ?? "");
        setSavedCommitteeId(doc.ex_scr_id ?? "");
        setComputedNewJoiningDate(doc.ex_computed_new_joining_date ?? "");
        setComputedNewCompletionDate(doc.ex_computed_new_completion_date ?? "");
        setFinalNewJoiningDate(doc.ex_final_new_joining_date ?? doc.ex_computed_new_joining_date ?? "");
        setFinalNewCompletionDate(doc.ex_final_new_completion_date ?? doc.ex_computed_new_completion_date ?? "");
        lastSuggestedDatesRef.current = {
          joining: doc.ex_computed_new_joining_date ?? "",
          completion: doc.ex_computed_new_completion_date ?? "",
        };
        setIsEditing(false);
      } catch (error: unknown) {
        if (!cancelled) showToast("error", getErrorText(error, "Failed to load extension."));
      }
    };

    loadEditDoc();
    return () => {
      cancelled = true;
    };
  }, [editDocName, fetchDoc, listResp, listLoading]);

  // Fetch workflow actions whenever the doc or its state changes
  const { call: fetchWorkflowActions } = useFrappePostCall<WorkflowActionsResponse>(
    extensionAPI.getWorkflowActions,
  );

  const refreshActions = useCallback(async (name: string) => {
    const res = await fetchWorkflowActions({ docname: name });
    if (res?.message?.status === "success") {
      setAvailableActions(res.message.actions ?? []);
      setWorkflowState((current) => res.message.workflow_state ?? current);
      setDocstatus((current) => res.message.docstatus ?? current);
    }
  }, [fetchWorkflowActions]);

  useEffect(() => {
    if (docName) refreshActions(docName);
  }, [docName, refreshActions]);

  // ── API hooks ───────────────────────────────────────────────────────────────

  const { call: saveExtension } = useFrappePostCall<{
    message: { status: string; docname: string };
  }>(extensionAPI.save);

  const { call: performAction } = useFrappePostCall<{
    message: { status: string; message?: string; workflow_state?: string; docstatus?: number; next_actions?: string[] };
  }>(extensionAPI.performAction);

  const { call: addComment } = useFrappePostCall(
    "rndopsapp.rndopsapp.api.add_project_comment",
  );

  const { call: directSubmit } = useFrappePostCall<{
    message: { status: string; docstatus?: number };
  }>(extensionAPI.submit);

  const { call: previewNewTenure } = useFrappePostCall<{
    message: PreviewNewTenure;
  }>(extensionAPI.previewNewTenure);

  // ── Business rules (extension eligibility policy) ─────────────────────────────
  // 1. A staff member may apply only within the last 1 month of the (current/new)
  //    term completion date.
  // 2. Maximum total service period is 33 months.
  // 3. Max grantable extension = 33 − months already worked (never negative).
  // 4. Latest term duration + extension must not exceed 11 months. If the latest
  //    term is already ≥ 11 months, the request is a re-engagement — not blocked,
  //    only the messaging changes.
  // NOTE: these are client-side guards for UX. The backend controller MUST enforce
  // the same rules authoritatively — the frontend cannot be trusted for policy.
  const MAX_TOTAL_SERVICE_MONTHS = 33;
  const APPLICATION_WINDOW_MONTHS = 1;
  const MAX_TERM_MONTHS = 11;

  // Use the LATEST tenure's completion date (ex_date_of_expiry from the backend is
  // derived from the newest table_ymed row) — the parent ps_term_completion_date can
  // be an older term and must not drive the application window.
  const termCompletionDateStr =
    basic?.ex_date_of_expiry ||
    loadedExtension?.ex_date_of_expiry ||
    basic?.ps_term_completion_date ||
    "";
  const termCompletionDate = termCompletionDateStr ? parseISO(termCompletionDateStr) : null;
  const applicationWindowOpenDate =
    termCompletionDate && isValid(termCompletionDate)
      ? subMonths(termCompletionDate, APPLICATION_WINDOW_MONTHS)
      : null;
  // If we can't determine the term completion date, don't block on the window.
  const isWithinApplicationWindow = applicationWindowOpenDate
    ? !isBefore(startOfDay(new Date()), startOfDay(applicationWindowOpenDate))
    : true;

  // Months served across ALL tenure terms (each term in whole months, start and end
  // inclusive). Every full block of 11 months is one completed engagement; the leftover
  // months are the current term, which may be extended up to 11. A leftover of 0 means
  // the last engagement is complete → re-engagement for up to 11 months. In edit mode
  // `basic` is the viewer, so its tenures are only trusted when the viewer is the
  // applicant (own draft).
  const eligibilityTenures =
    applicantSource?.tenures ??
    applicantTenures ??
    (loadedExtension?.owner && loadedExtension.owner === currentUser ? basic?.tenures : undefined) ??
    [];
  const termMonthsList = eligibilityTenures
    .filter((t) => t.joining_date && t.term_completion_date)
    .map((t) => {
      const start = parseISO(t.joining_date as string);
      const end = parseISO(t.term_completion_date as string);
      // Same as the backend (get_service_context / extension order): round(days / 30.437)
      // per term, so a 29-day term counts as 1 month instead of truncating to 0.
      return isValid(start) && isValid(end)
        ? Math.max(0, Math.round((differenceInCalendarDays(end, start) + 1) / 30.437))
        : null;
    })
    .filter((m): m is number => m !== null);
  const termCount = termMonthsList.length;
  const totalTermMonths = termCount > 0 ? termMonthsList.reduce((a, b) => a + b, 0) : null;
  // Months already served in the current 11-month engagement.
  const currentCycleMonths = totalTermMonths === null ? null : totalTermMonths % MAX_TERM_MONTHS;
  const isReEngagement = totalTermMonths !== null && totalTermMonths > 0 && currentCycleMonths === 0;
  // Unknown history or re-engagement → no term-based cap beyond the 11-month maximum.
  const termRemainingMonths =
    currentCycleMonths === null || isReEngagement
      ? MAX_TERM_MONTHS
      : MAX_TERM_MONTHS - currentCycleMonths;

  // Total service across all terms when the tenure history is known (matches the backend's
  // get_service_context); otherwise the applicant-entered months worked.
  const monthsWorkedNum = totalTermMonths ?? (Number.parseFloat(noOfMonthsWorked) || 0);
  const serviceRemainingMonths = Math.max(
    0,
    Math.floor(MAX_TOTAL_SERVICE_MONTHS - monthsWorkedNum),
  );
  const maxExtensionAllowed = Math.min(serviceRemainingMonths, termRemainingMonths);
  // Human-readable reason for whichever cap is binding, used in messages.
  const maxExtensionReason =
    serviceRemainingMonths <= termRemainingMonths
      ? `total service cannot exceed ${MAX_TOTAL_SERVICE_MONTHS} months; ${monthsWorkedNum} already worked`
      : `${currentCycleMonths} month(s) already served in the current ${MAX_TERM_MONTHS}-month term; a term cannot exceed ${MAX_TERM_MONTHS} months`;
  const reEngagementMessage = `You have completed ${totalTermMonths} month(s) across ${termCount} term(s), so this will be a re-engagement.`;
  // The period selects only offer 1–11; cap the allowed range to that.
  // Options are capped only by the service limit, not the term limit — a period that
  // breaks the 11-month term rule is rejected on save/submit with a message instead.
  const maxSelectableMonths = Math.min(11, serviceRemainingMonths);
  const monthOptions = Array.from({ length: Math.max(0, maxSelectableMonths) }, (_, i) => i + 1);
  const serviceCapReached = serviceRemainingMonths <= 0;
  const exceededServiceCap = monthsWorkedNum > MAX_TOTAL_SERVICE_MONTHS;

  const applicationWindowMessage =
    applicationWindowOpenDate && termCompletionDate
      ? `You can apply for an extension only within the last ${APPLICATION_WINDOW_MONTHS} month of your term completion date (${format(termCompletionDate, "dd MMM yyyy")}). The application window opens on ${format(applicationWindowOpenDate, "dd MMM yyyy")}.`
      : "You are not yet within the extension application window.";

  const serviceCapMessage = exceededServiceCap
    ? `You have already completed ${monthsWorkedNum} months of service, which exceeds the maximum permissible ${MAX_TOTAL_SERVICE_MONTHS} months. No further extension can be applied for.`
    : `You have completed the maximum permissible service period of ${MAX_TOTAL_SERVICE_MONTHS} months. No further extension can be applied for.`;

  // Applicant-stage eligibility (window + service cap + selected duration).
  const validateApplicantEligibility = (): string | null => {
    if (!isWithinApplicationWindow) return applicationWindowMessage;
    if (serviceCapReached) return serviceCapMessage;
    if (extensionPeriod && Number(extensionPeriod) > maxExtensionAllowed) {
      return `The maximum extension you can apply for is ${maxExtensionAllowed} month(s) (${maxExtensionReason}). Please select ${maxExtensionAllowed} month(s) or fewer.`;
    }
    return null;
  };

  // Grant-stage cap for PI/Staff — the granted period cannot push total service over 33.
  const validateGrantPeriod = (period: string, label: string): string | null => {
    if (!period) return null;
    if (Number(period) > maxExtensionAllowed) {
      return `The extension ${label} (${period} months) cannot exceed the maximum of ${maxExtensionAllowed} month(s) (${maxExtensionReason}).`;
    }
    return null;
  };

  // ── Handlers ────────────────────────────────────────────────────────────────

  const showToast = (type: "success" | "error", msg: string) => {
    setToast({ type, msg });
    setTimeout(() => setToast(null), 4500);
  };

  const buildPayload = () => ({
    ...(docName ? { name: docName } : {}),
    ex_proj_name: projectTitle,
    ex_proj_no: projectNo,
    ex_name: fullName,
    ex_emp_id: basic?.ps_emp_id || loadedExtension?.ex_emp_id || "",
    ex_designation: basic?.ps_designation || loadedExtension?.ex_designation || "",
    department: basic?.ps_department_name || basic?.ps_department || loadedExtension?.department || "",
    ex_doj: basic?.ps_joining_date || loadedExtension?.ex_doj || "",
    ex_date_of_expiry: basic?.ps_term_completion_date || loadedExtension?.ex_date_of_expiry || "",
    ex_current_basic: basic?.ps_basic_salary || loadedExtension?.ex_current_basic || "",
    ex_last_ex_date: lastExtensionDate || null,
    ex_no_of_mon_worked: noOfMonthsWorked,
    ex_no_of_days_worked: noOfDaysWorked,
    ex_period: extensionPeriod,
    ex_period_pi: extensionPeriodPI,
    ex_period_staff: extensionPeriodStaff,
    increment_by_pi: incrementPI,
    increment_by_staff: incrementStaff,
    ex_scr_id: committeeId,
    ...(canEditStaffFields
      ? {
        ex_final_new_joining_date: finalNewJoiningDate || null,
        ex_final_new_completion_date: finalNewCompletionDate || null,
      }
      : {}),
  });

  const handleSave = async () => {
    const dateProblem = dateBlockingMessage(buildPayload());
    if (dateProblem) { showToast("error", dateProblem); return; }
    if (!extensionPeriod) { showToast("error", "Please select the period of extension."); return; }
    // Applicant (Draft) — enforce window + service cap + duration limit.
    if (isEditable) {
      const eligibilityError = validateApplicantEligibility();
      if (eligibilityError) { showToast("error", eligibilityError); return; }
    }
    // Staff — enforce the granted period cap. The PI's suggested period is not capped.
    if (canEditStaffFields) {
      const staffError = validateGrantPeriod(extensionPeriodStaff, "allowed by Staff");
      if (staffError) { showToast("error", staffError); return; }
    }
    setIsBusy(true);
    try {
      const res = await saveExtension({ doc_data: JSON.stringify(buildPayload()) });
      if (res?.message?.status === "success") {
        const newName = res.message.docname;
        setDocName(newName);
        if (!docName) {
          setDocstatus(0);
          setWorkflowState("Draft");
        }
        setSavedPIPeriod(extensionPeriodPI);
        setSavedPIIncrement(incrementPI);
        setSavedStaffPeriod(extensionPeriodStaff);
        setSavedStaffIncrement(incrementStaff);
        setSavedCommitteeId(committeeId);
        setIsEditing(false);
        showToast("success", "Extension saved successfully as Draft.");
        await refreshActions(newName);
      } else {
        showToast("error", "Save failed. Please try again.");
      }
    } catch (e: unknown) {
      showToast("error", getErrorText(e, "Save failed."));
    } finally {
      setIsBusy(false);
    }
  };

  const handleActionConfirm = async (comment: string, actionToRun: string) => {
    const dateProblem = dateBlockingMessage();
    if (dateProblem) { showToast("error", dateProblem); setPendingAction(null); return; }
    if (!docName) {
      showToast("error", "Please Save as draft before submitting");
      return;
    }

    if (workflowState === "Draft" && !extensionPeriod) {
      showToast("error", "Please select the extension period before submitting.");
      setPendingAction(null);
      return;
    }

    const actionLower = actionToRun.toLowerCase();
    const isPositiveAction = actionLower.includes("approve") || actionLower.includes("forward") || actionLower.includes("submit");

    if (isPositiveAction && workflowState === "Pending PI Approval" && !extensionPeriodPI) {
      showToast("error", "Please select the extension period suggested by PI.");
      setPendingAction(null);
      return;
    }

    if (isPositiveAction && workflowState === "Pending Staff Approval" && !extensionPeriodStaff) {
      showToast("error", "Please select the extension period allowed by Staff.");
      setPendingAction(null);
      return;
    }

    // Policy guards — window + 33-month service cap + per-stage duration limit.
    if (workflowState === "Draft") {
      const eligibilityError = validateApplicantEligibility();
      if (eligibilityError) { showToast("error", eligibilityError); setPendingAction(null); return; }
    }
    if (isPositiveAction && workflowState === "Pending Staff Approval") {
      const staffError = validateGrantPeriod(extensionPeriodStaff, "allowed by Staff");
      if (staffError) { showToast("error", staffError); setPendingAction(null); return; }
    }

    setIsBusy(true);
    try {
      if (
        workflowState === "Draft" ||
        workflowState === "Pending PI Approval" ||
        workflowState === "Pending Staff Approval"
      ) {
        await saveExtension({ doc_data: JSON.stringify(buildPayload()) });
      }

      let succeeded = false;
      let actionError: unknown = null;
      let actionStatusMsg = "";

      try {
        // Unlike most doctypes' perform-action endpoints, Project Staff Extension's own
        // perform_project_staff_extension_action hard-requires a non-empty `comment` param
        // server-side (frappe.throw "A comment is required before performing this action"),
        // so it can't drop this the way the other uniform-comment-persistence doctypes did —
        // every action here failed outright once this stopped being sent.
        const res = await performAction({ docname: docName, action: actionToRun, comment: comment.trim() });
        if (res?.message?.status === "success") {
          setWorkflowState(res.message.workflow_state ?? workflowState);
          setDocstatus(res.message.docstatus ?? docstatus);
          setAvailableActions(res.message.next_actions ?? []);
          showToast("success", res.message.message ?? `Action '${actionToRun}' completed.`);
          succeeded = true;
          if (comment.trim()) {
            try {
              await addComment({
                doctype: "Project Staff Extension",
                docname: docName,
                content: comment.trim(),
              });
            } catch {
              // comment failure is non-fatal
            }
          }
        } else {
          // Endpoint responded but did not complete the transition — keep the reason.
          actionStatusMsg = res?.message?.message ?? "";
        }
      } catch (err: unknown) {
        actionError = err;
      }

      const errMsg = getErrorText(actionError);
      if (!succeeded && errMsg.includes("Illegal Document Status")) {
        showToast(
          "error",
          "Document state is out of sync. Refreshing — please retry if needed.",
        );
        await refreshActions(docName);
        return;
      }

      // Fallback: any submit/forward-style action out of Draft should still push the
      // document into the workflow via a plain submit when the workflow endpoint could
      // not resolve the named transition (action-label mismatch, or the workflow not yet
      // reloaded on the backend). Previously this only fired for an exact "Submit" label,
      // so a differently-named Draft action left the applicant stuck on "Action failed".
      const isSubmitLike =
        actionToRun.toLowerCase().includes("submit") ||
        actionToRun.toLowerCase().includes("forward");
      if (!succeeded && workflowState === "Draft" && isSubmitLike) {
        try {
          const fallback = await directSubmit({ docname: docName });
          if (
            fallback?.message?.status === "success" ||
            fallback?.message?.status === "info" ||
            fallback?.message?.docstatus === 1
          ) {
            setDocstatus(1);
            setWorkflowState("Pending PI Approval");
            setAvailableActions([]);
            showToast("success", "Extension application submitted successfully.");
            succeeded = true;
            await refreshActions(docName);
          }
        } catch (err: unknown) {
          if (!actionError) actionError = err;
        }
      }

      if (!succeeded) {
        const detail = actionStatusMsg || getErrorText(actionError);
        showToast("error", detail ? `Submission failed: ${detail}` : "Action failed. Please try again.");
      }
    } catch (e: unknown) {
      showToast("error", getErrorText(e, "Action failed."));
    } finally {
      setIsBusy(false);
      setPendingAction(null);
    }
  };

  // Actions dropdown — position + outside-click handling (same pattern as TADASettlementActionButtons).
  useEffect(() => {
    if (!actionsMenuOpen) return;
    const handleOutside = (e: MouseEvent) => {
      const target = e.target as Node;
      if (!actionsMenuBtnRef.current?.contains(target) && !actionsMenuPortalRef.current?.contains(target)) {
        setActionsMenuOpen(false);
      }
    };
    document.addEventListener("mousedown", handleOutside);
    return () => document.removeEventListener("mousedown", handleOutside);
  }, [actionsMenuOpen]);

  const toggleActionsMenu = () => {
    if (!actionsMenuOpen && actionsMenuBtnRef.current) {
      const rect = actionsMenuBtnRef.current.getBoundingClientRect();
      const left = rect.left + window.scrollX;
      // The action row sits at the bottom of the form, so open upward when there is no room below.
      setActionsMenuPos(
        window.innerHeight - rect.bottom < 280
          ? { bottom: document.documentElement.clientHeight - rect.top - window.scrollY + 4, left }
          : { top: rect.bottom + window.scrollY + 4, left },
      );
    }
    setActionsMenuOpen((o) => !o);
  };

  // Opens the shared comment modal for a workflow transition — same eligibility checks that
  // previously disabled the inline action buttons (with a matching tooltip) now short-circuit here.
  const openActionModal = (action: string, requireComment = true) => {
    setActionsMenuOpen(false);
    const isForwardOrApprove =
      action.toLowerCase().includes("forward") ||
      action.toLowerCase().includes("approve") ||
      action.toLowerCase().includes("submit");
    const evaluationUnsaved = isForwardOrApprove && hasUnsavedEvaluationChanges;
    const isDraftUnsaved = isForwardOrApprove && workflowState === "Draft" && !docName;
    const applicantIneligible =
      isForwardOrApprove && workflowState === "Draft" && (!isWithinApplicationWindow || serviceCapReached);

    if (applicantIneligible) {
      showToast("error", !isWithinApplicationWindow ? applicationWindowMessage : serviceCapMessage);
      return;
    }
    if (isDraftUnsaved) {
      showToast("error", "Please Save as draft before submitting");
      return;
    }
    if (evaluationUnsaved) {
      showToast("error", "Please Click save changes before forwarding");
      return;
    }
    if (commitRequired && isForwardOrApprove) {
      showToast("error", "Submit a commitment first");
      return;
    }
    setModalRequireComment(requireComment);
    setModalAction(action);
  };

  const handleSubmitActionModal = async (comment: string) => {
    const action = modalAction;
    if (!action) return;
    setModalAction(null);
    setPendingAction(action);
    await handleActionConfirm(comment.trim() || "Submitted for approval", action);
  };

  // ── Derived state ────────────────────────────────────────────────────────────
  const isLoading = basicLoading || listLoading || editDocLoading;
  const hasFormData = !!basic || !!loadedExtension || (!isEditMode && !!currentUser);
  const applicantEmpId = applicantSource?.ps_emp_id || loadedExtension?.ex_emp_id || "";
  const applicantDesignation = applicantSource?.ps_designation || loadedExtension?.ex_designation || "";
  const applicantDepartment = applicantSource?.ps_department_name || applicantSource?.ps_department || loadedExtension?.department || "";
  const dateOfJoining = applicantSource?.ps_joining_date || loadedExtension?.ex_doj || "";
  const expiryOfTenure =
    applicantSource?.ex_date_of_expiry ||
    loadedExtension?.ex_date_of_expiry ||
    applicantSource?.ps_term_completion_date ||
    "";
  const currentBasic = applicantSource?.ps_basic_salary || loadedExtension?.ex_current_basic || "";

  // All tenure terms (joining + completion per term) for the applicant details table.
  // Falls back to a single-row view when the full tenure history isn't available.
  const fetchedTenures = applicantSource?.tenures ?? applicantTenures;
  const tenureRows: Tenure[] =
    fetchedTenures && fetchedTenures.length > 0
      ? fetchedTenures
      : dateOfJoining || expiryOfTenure
        ? [{ joining_date: dateOfJoining, term_completion_date: expiryOfTenure }]
        : [];

  // The new term this extension gives (final dates, else the system-suggested or previewed ones). It is shown as
  // an extra row of the tenure table until it already appears in the stored tenure history.
  const newTermStart = finalNewJoiningDate || computedNewJoiningDate || tenurePreview?.new_joining_date || "";
  const newTermEnd = finalNewCompletionDate || computedNewCompletionDate || tenurePreview?.new_completion_date || "";
  const showNewTermRow =
    !!newTermStart && !!newTermEnd && !tenureRows.some((t) => t.joining_date === newTermStart && t.term_completion_date === newTermEnd);

  // The order as R&D Staff issued it — available once it has been printed (Completed).
  const { data: issuedOrderResp } = useFrappeGetCall<{
    message: { issued: boolean; order_type: string; order_no: string; order_html: string };
  }>(
    extensionAPI.getIssuedExtensionOrder,
    { docname: docName },
    docName && (workflowState === "Approved" || workflowState === "Completed") ? undefined : null,
    { revalidateOnFocus: false },
  );
  const issuedOrder = issuedOrderResp?.message?.issued ? issuedOrderResp.message : null;
  const issuedOrderLabel = issuedOrder?.order_type === "Re-engagement" ? "View Re-engagement Order" : "View Extension Order";

  const handleViewIssuedOrder = () => {
    if (!issuedOrder) return;
    const ok = openIssuedOrder(issuedOrder.order_html, `${issuedOrder.order_type} Order - ${fullName}`);
    if (!ok) setToast({ type: "error", msg: "Pop-up blocked. Allow pop-ups to view the order." });
  };

  // Approved is terminal for the form: its only remaining step (Print Ext.Order → Completed)
  // happens from the Extension Order page, not from the Actions menu.
  const isApprovedOrCompleted = workflowState === "Approved" || workflowState === "Completed";
  const isTerminal = isApprovedOrCompleted || workflowState === "Rejected" || workflowState === "Cancelled";
  const isEditable = workflowState === "Draft" && docstatus === 0;
  const canEdit = isEditable && isEditing;

  const isRnDStaff = roles.some((r) => {
    const lower = r.toLowerCase();
    return (
      lower.includes("rnd staff") ||
      lower.includes("r&d staff") ||
      lower.includes("research and development staff") ||
      lower.includes("staff, rnd") ||
      lower.includes("system manager")
    );
  });

  const isPI = roles.some((r) => {
    const lower = r.toLowerCase();
    return (
      lower.includes("pi") ||
      lower.includes("principal investigator") ||
      lower.includes("faculty") ||
      lower.includes("system manager")
    );
  });

  const isFromRegistry = searchParams.get("fromRegistry") === "true";

  // User can act on PI Approval if they have PI role OR backend returns available actions
  const isPIActor = workflowState === "Pending PI Approval" && (isPI || availableActions.length > 0);

  // User can act on Staff Approval if they have Staff role OR backend returns available actions
  const isStaffActor = workflowState === "Pending Staff Approval" && (isRnDStaff || availableActions.length > 0);

  // User can act on other non-terminal workflow states if backend returns available actions
  const isOtherActor =
    !isTerminal &&
    workflowState !== "Draft" &&
    workflowState !== "Pending PI Approval" &&
    workflowState !== "Pending Staff Approval" &&
    availableActions.length > 0;

  const canUserActOnCurrentState = Boolean(
    !isFromRegistry &&
    !isTerminal &&
    ((workflowState === "Draft" && isEditable) ||
      isPIActor ||
      isStaffActor ||
      isOtherActor)
  );

  const canEditPIFields = !isFromRegistry && isPIActor;
  const canEditStaffFields = !isFromRegistry && isStaffActor;
  // Tenure history is editable only from the staff dashboard (Staff Approval stage),
  // never by the applicant or the PI. The backend re-checks this on save.
  const canEditTenures =
    canEditStaffFields &&
    !!applicantTenuresResp?.message?.can_edit &&
    tenureRows.length > 0 &&
    tenureRows.every((t) => !!t.name);

  const startEditingTenures = () => {
    setTenureDraft(tenureRows.map((t) => ({ ...t })));
    setIsEditingTenures(true);
  };

  const updateTenureDraft = (idx: number, field: "joining_date" | "term_completion_date", value: string) => {
    setTenureDraft((prev) => prev.map((t, i) => (i === idx ? { ...t, [field]: value } : t)));
  };

  const handleSaveTenures = async () => {
    if (!editDocName) return;
    const dateProblem = dateBlockingMessage(tenureDraft);
    if (dateProblem) { showToast("error", dateProblem); return; }
    for (const [idx, t] of tenureDraft.entries()) {
      if (!t.joining_date || !t.term_completion_date) {
        showToast("error", `Term ${idx + 1}: both dates are required.`);
        return;
      }
      if (t.term_completion_date < t.joining_date) {
        showToast("error", `Term ${idx + 1}: Term Completion Date cannot be before Date of Joining.`);
        return;
      }
    }
    setSavingTenures(true);
    try {
      const res = await updateApplicantTenures({
        docname: editDocName,
        tenures: JSON.stringify(
          tenureDraft.map(({ name, joining_date, term_completion_date }) => ({ name, joining_date, term_completion_date })),
        ),
      });
      await mutateApplicantTenures(res, { revalidate: false });
      // Backend returns the extension's current-term dates (changed only when the latest term was edited).
      const { ex_doj, ex_date_of_expiry } = res?.message ?? {};
      if (ex_doj || ex_date_of_expiry) {
        setLoadedExtension((prev) =>
          prev ? { ...prev, ex_doj: ex_doj || prev.ex_doj, ex_date_of_expiry: ex_date_of_expiry || prev.ex_date_of_expiry } : prev,
        );
      }
      setIsEditingTenures(false);
      showToast("success", "Tenure details updated.");
    } catch (err: unknown) {
      showToast("error", getErrorText(err, "Could not update tenure details."));
    } finally {
      setSavingTenures(false);
    }
  };

  const hasUnsavedEvaluationChanges =
    (canEditPIFields && (extensionPeriodPI !== savedPIPeriod || incrementPI !== savedPIIncrement)) ||
    (canEditStaffFields && (extensionPeriodStaff !== savedStaffPeriod || incrementStaff !== savedStaffIncrement || committeeId !== savedCommitteeId));

  // Live preview of the new tenure (start/end date, new basic) as the staff user
  // enters/edits the period and increment — debounced so it doesn't fire on
  // every keystroke. Only relevant while the staff evaluation fields are editable.
  useEffect(() => {
    if (!canEditStaffFields || !applicantEmpId || !extensionPeriodStaff) {
      setTenurePreview(null);
      setTenurePreviewError(null);
      return;
    }
    let cancelled = false;
    const timer = setTimeout(async () => {
      setTenurePreviewLoading(true);
      setTenurePreviewError(null);
      try {
        const res = await previewNewTenure({
          ex_emp_id: applicantEmpId,
          period: extensionPeriodStaff,
          increment: incrementStaff || undefined,
        });
        if (cancelled) return;
        const preview = res?.message;
        if (preview) {
          setTenurePreview(preview);
          // Suggest the computed dates into the editable override unless the user has
          // set their own (a final date still equal to the previous suggestion is untouched).
          const lastSuggested = lastSuggestedDatesRef.current;
          lastSuggestedDatesRef.current = {
            joining: preview.new_joining_date,
            completion: preview.new_completion_date,
          };
          setComputedNewJoiningDate(preview.new_joining_date);
          setComputedNewCompletionDate(preview.new_completion_date);
          setFinalNewJoiningDate((prev) =>
            !prev || prev === lastSuggested.joining ? preview.new_joining_date : prev,
          );
          setFinalNewCompletionDate((prev) =>
            !prev || prev === lastSuggested.completion ? preview.new_completion_date : prev,
          );
        }
      } catch (err: unknown) {
        if (!cancelled) {
          setTenurePreview(null);
          setTenurePreviewError(getErrorText(err, "Could not compute the new tenure preview."));
        }
      } finally {
        if (!cancelled) setTenurePreviewLoading(false);
      }
    }, 500);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [canEditStaffFields, applicantEmpId, extensionPeriodStaff, incrementStaff, applicantTenures]);

  // "[Put Back]" notice: shown while it is still the latest comment on this extension
  const putBackNotice = usePutBackNotice("Project Staff Extension", docName);
  const [putBackDismissed, setPutBackDismissed] = useState(false);
  useEffect(() => setPutBackDismissed(false), [docName]);

  const showCommitSection =
    !!docName &&
    !!projectNo &&
    isStaffActor &&
    workflowState === "Pending Staff Approval";
  // Until a commitment is confirmed (including while it is still being checked) forwarding is not allowed
  const commitRequired = showCommitSection && isCommittedForGate !== true;

  // Level-based Put To options; refresh the state and actions once a put-back lands.
  const putBack = usePutBack("Project Staff Extension", docName || undefined, () => {
    if (docName) refreshActions(docName);
  });

  const workflowActions = canUserActOnCurrentState
    ? availableActions.length > 0
      ? availableActions
      : workflowState === "Draft"
        ? ["Submit"]
        : isPIActor
          ? ["Forward", "Reject"]
          : isStaffActor
            ? ["Forward", "Reject"]
            : []
    : [];

  // ── Render ───────────────────────────────────────────────────────────────────

  // Loading state when initial list is fetching and user hasn't selected a doc
  if (!editDocName && listLoading) {
    return (
      <div className="psd-root min-h-screen flex items-center justify-center">

        <div className="flex flex-col items-center gap-3">
          <Loader2 className="h-8 w-8 animate-spin text-[var(--psd-primary)]" />
          <p className="text-sm font-medium text-[var(--psd-body)]">
            Loading Extension Applications...
          </p>
        </div>
      </div>
    );
  }

  // If user has existing applications (Submitted or Draft) and is not opening a specific doc or creating new
  if (!editDocName && !isCreatingNew && userApplications.length > 0) {
    return (
      <div className="psd-root min-h-screen">

        <main className="flex-1 p-0">
          <div className="w-full">
            <PageHeader title="Project Staff Extension — My Applications">
              <button
                type="button"
                onClick={() => setIsCreatingNew(true)}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-lg text-[13px] font-semibold text-white bg-[#2563EB] hover:bg-[#1D4ED8] transition-colors shadow-sm"
              >
                + Create New Application
              </button>
            </PageHeader>

            {/* List Table */}
            <div className="psd-card !rounded-xl overflow-hidden">
              <div className="p-5 border-b border-[var(--psd-border)] flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <div className="p-1.5 bg-[var(--psd-primary-light)] rounded-lg">
                    <FileText className="h-4 w-4 text-[var(--psd-primary)]" />
                  </div>
                  <h2 className="font-bold text-[var(--psd-heading)] text-sm uppercase tracking-wide">
                    My Extension Applications ({userApplications.length})
                  </h2>
                </div>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead className="bg-[var(--psd-bg)] text-xs font-bold text-[var(--psd-body)] uppercase tracking-wider border-b border-[var(--psd-border)]">
                    <tr>
                      <th className="px-5 py-3.5">Application ID</th>
                      <th className="px-5 py-3.5">Project No</th>
                      <th className="px-5 py-3.5">Extension Period</th>
                      <th className="px-5 py-3.5">Workflow State</th>
                      <th className="px-5 py-3.5">Last Saved</th>
                      <th className="px-5 py-3.5 text-right">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--psd-border)]">
                    {userApplications.map((app) => {
                      const stateText = app.workflow_state || (app.docstatus === 1 ? "Submitted" : "Draft");
                      const isDraft = app.docstatus === 0 && (!app.workflow_state || app.workflow_state === "Draft");
                      return (
                        <tr key={app.name} className="hover:bg-zinc-50/50 dark:hover:bg-zinc-700/30 transition-colors">
                          <td className="px-5 py-4 font-semibold text-[var(--psd-heading)]">
                            {app.name}
                          </td>
                          <td className="px-5 py-4 text-[var(--psd-body)]">
                            {app.ex_proj_no || projectNo || "—"}
                          </td>
                          <td className="px-5 py-4 text-[var(--psd-body)]">
                            {app.ex_period ? `${app.ex_period} Months` : "—"}
                          </td>
                          <td className="px-5 py-4">
                            <span className={cn(
                              "inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-medium",
                              stateBadgeClass(stateText)
                            )}>
                              {stateText}
                            </span>
                          </td>
                          <td className="px-5 py-4 text-[var(--psd-body)] text-xs">
                            {new Date((app as any).modified || (app as any).creation || Date.now()).toLocaleDateString("en-IN", {
                              day: "2-digit",
                              month: "short",
                              year: "numeric",
                              hour: "2-digit",
                              minute: "2-digit",
                            })}
                          </td>
                          <td className="px-5 py-4 text-right">
                            <button
                              type="button"
                              onClick={() => navigate(`/project-staff-extension?edit=${app.name}`)}
                              className={cn(
                                "inline-flex items-center gap-1.5 px-4 py-1.5 rounded-lg text-xs font-semibold transition-all shadow-sm",
                                isDraft
                                  ? "text-white bg-[var(--psd-primary)] hover:bg-[var(--psd-primary-hover)]"
                                  : "text-[var(--psd-heading)] bg-zinc-100 hover:bg-zinc-200 dark:bg-zinc-700 dark:hover:bg-zinc-600"
                              )}
                            >
                              {isDraft ? "Edit" : "View"}
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        </main>
      </div>
    );
  }

      const headerActionRow = !isLoading && hasFormData && !isTerminal && !isFromRegistry && (() => {
        const fallbackSubmitAvailable = !!docName && isEditable && !availableActions.some(
          (a) => a.toLowerCase().includes("submit") || a.toLowerCase().includes("forward"),
        );
        const hasWorkflowMenuItems = workflowActions.length > 0 || fallbackSubmitAvailable || putBack.hasPutBack;
        // The Actions button is only usable when the document is at this user's step; otherwise it is shown disabled
        const actionsEnabled = canUserActOnCurrentState && hasWorkflowMenuItems;

        const categoriseAction = (action: string) => {
          const a = action.toLowerCase();
          if (a.includes("forward") || a.includes("approve") || a.includes("submit")) return "forward";
          if (a.includes("reject") || a.includes("cancel")) return "reject";
          return "neutral";
        };
        const actionItemStyle = (action: string) => {
          const cat = categoriseAction(action);
          if (cat === "forward") return "text-[var(--psd-primary)] hover:bg-[var(--psd-primary-light)] dark:hover:bg-[var(--psd-primary)]/15";
          if (cat === "reject") return "text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-900/20";
          return "text-zinc-600 dark:text-zinc-300 hover:bg-zinc-50 dark:hover:bg-zinc-700";
        };
        const workflowGroups = [
          workflowActions.filter((a) => categoriseAction(a) === "forward"),
          workflowActions.filter((a) => categoriseAction(a) === "neutral"),
          workflowActions.filter((a) => categoriseAction(a) === "reject"),
        ].filter((g) => g.length > 0);

        return (
          <div className="flex flex-wrap items-center justify-start gap-2">
            {/* Edit — switch from read-only to edit mode while in Draft */}
            {isEditable && !isEditing && (
              <button
                type="button"
                onClick={() => setIsEditing(true)}
                disabled={isBusy}
                className={cn(
                  "inline-flex h-9 items-center gap-2 px-4 rounded-lg text-xs font-bold uppercase tracking-wide transition-all",
                  "bg-[var(--psd-primary)] text-white hover:bg-[var(--psd-primary-hover)] shadow-sm",
                  "disabled:opacity-50 disabled:cursor-not-allowed",
                )}
              >
                Edit
              </button>
            )}

            {/* Save Draft — only while actively editing */}
            {canEdit && (
              <button
                type="button"
                onClick={handleSave}
                disabled={isBusy}
                className={cn(
                  "inline-flex h-9 items-center gap-2 px-4 rounded-lg text-xs font-bold uppercase tracking-wide transition-all",
                  "bg-white dark:bg-zinc-700 border border-zinc-200 dark:border-zinc-600",
                  "text-[var(--psd-heading)] hover:bg-zinc-50 dark:hover:bg-zinc-600",
                  "disabled:opacity-50 disabled:cursor-not-allowed",
                )}
              >
                {isBusy && <Loader2 className="h-4 w-4 animate-spin" />}
                Save Draft
              </button>
            )}

            {(hasWorkflowMenuItems || !canUserActOnCurrentState) && (
              <div className="relative">
                <button
                  ref={actionsMenuBtnRef}
                  type="button"
                  onClick={toggleActionsMenu}
                  disabled={isBusy || !actionsEnabled}
                  title={actionsEnabled ? undefined : "No action is available for you in this state"}
                  className={cn(
                    "inline-flex items-center gap-2 h-9 px-4 text-xs font-bold uppercase tracking-wide rounded-lg shadow-sm transition-all disabled:opacity-50",
                    !actionsEnabled && "!cursor-not-allowed !bg-[var(--psd-bg)] !text-[var(--psd-muted)] !border-[var(--psd-border)] hover:!bg-[var(--psd-bg)] hover:!text-[var(--psd-muted)]",
                    actionsMenuOpen
                      ? "bg-[var(--psd-primary)] text-white border border-[#3b5cf6]"
                      : "bg-[#EEF2FF] dark:bg-[var(--psd-primary)]/15 text-[var(--psd-primary)] border border-[#4A6CF7]/40 hover:bg-[var(--psd-primary)] hover:text-white dark:hover:bg-[var(--psd-primary)]/30",
                  )}
                >
                  {isBusy ? "Processing…" : "Actions"}
                  <ChevronDown className={cn("h-3.5 w-3.5 transition-transform duration-150", actionsMenuOpen && "rotate-180")} />
                </button>

                {actionsMenuOpen && actionsEnabled && createPortal(
                  <div
                    ref={actionsMenuPortalRef}
                    style={{ position: "absolute", top: actionsMenuPos.top, bottom: actionsMenuPos.bottom, left: actionsMenuPos.left, zIndex: 9999 }}
                    className="psd-root min-w-[210px] !bg-[var(--psd-surface)] border border-[var(--psd-border)] rounded-xl shadow-2xl overflow-hidden"
                  >
                    <div className="px-4 py-2 !bg-[var(--psd-bg)] border-b border-[var(--psd-border)]">
                      <span className="text-[10px] font-extrabold uppercase tracking-widest text-zinc-400 dark:text-zinc-500">
                        Workflow Actions
                      </span>
                    </div>
                    {workflowGroups.map((group, gi) => (
                      <React.Fragment key={gi}>
                        {gi > 0 && <div className="h-px bg-[var(--psd-border)] mx-3" />}
                        {group.map((action) => (
                          <button
                            key={action}
                            type="button"
                            onClick={() => openActionModal(action)}
                            disabled={commitRequired && categoriseAction(action) === "forward"}
                            title={commitRequired && categoriseAction(action) === "forward" ? "Submit a commitment before forwarding" : undefined}
                            className={cn(
                              "w-full flex items-center gap-2.5 px-4 py-2.5 text-[12px] font-semibold text-left transition-colors",
                              actionItemStyle(action),
                              commitRequired && categoriseAction(action) === "forward" && "!cursor-not-allowed !text-[var(--psd-muted)] opacity-60 hover:!bg-transparent",
                            )}
                          >
                            {actionIcon(action)}
                            {action}
                          </button>
                        ))}
                      </React.Fragment>
                    ))}
                    {fallbackSubmitAvailable && (
                      <button
                        type="button"
                        onClick={() => openActionModal("Submit", false)}
                        className="w-full flex items-center gap-2.5 px-4 py-2.5 text-[12px] font-semibold text-left text-[var(--psd-primary)] hover:bg-[var(--psd-primary-light)] dark:hover:bg-[var(--psd-primary)]/15 transition-colors"
                      >
                        <CheckCircle className="h-3.5 w-3.5" />
                        Submit
                      </button>
                    )}
                    {putBack.menu(() => setActionsMenuOpen(false), workflowActions.length > 0 || fallbackSubmitAvailable)}
                  </div>,
                  document.body,
                )}
              </div>
            )}


            {commitRequired && (
              <span
                title="A commitment must be submitted before forwarding this application."
                className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-amber-200 bg-amber-50 px-2.5 text-[11px] font-semibold text-amber-700 dark:border-amber-800 dark:bg-amber-900/20 dark:text-amber-300"
              >
                <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
                Commitment required before forwarding
              </span>
            )}
            {hasUnsavedEvaluationChanges && (
              <span
                title='Please click "Save Changes" before forwarding.'
                className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-amber-200 bg-amber-50 px-2.5 text-[11px] font-semibold text-amber-700 dark:border-amber-800 dark:bg-amber-900/20 dark:text-amber-300"
              >
                <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
                Save changes before forwarding
              </span>
            )}
            {workflowState === "Draft" && !docName && (
              <span
                title="Please Save as draft before submitting."
                className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-amber-200 bg-amber-50 px-2.5 text-[11px] font-semibold text-amber-700 dark:border-amber-800 dark:bg-amber-900/20 dark:text-amber-300"
              >
                <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
                Save as draft before submitting
              </span>
            )}
          </div>
        );
      })();

  return (
    <div className="psd-root min-h-screen">

      <main className="flex-1 p-0">
        <div className="w-full">

          <header className="psd-hero relative mb-2.5 flex flex-wrap items-center justify-between gap-3 overflow-hidden rounded-lg border-[2.5px] border-transparent [background:linear-gradient(var(--psd-surface),var(--psd-surface))_padding-box,linear-gradient(135deg,#6842D9,#4775E8,#0DA875,#F59E0B,#F47721)_border-box] px-3 py-2">
            <div className="relative z-10 flex min-w-0 items-center gap-2.5">
              <button
                type="button"
                onClick={() => {
                  if ((window.history.state?.idx ?? 0) > 0) navigate(-1);
                  else navigate("/project-staff-extension");
                }}
                title="Go Back"
                aria-label="Go Back"
                className="psd-focus grid size-8 shrink-0 place-items-center rounded-lg border border-[var(--psd-border)] bg-[var(--psd-surface)] text-[var(--psd-body)] transition-colors hover:border-[var(--psd-primary)] hover:text-[var(--psd-primary)]"
              >
                <ArrowLeft className="h-4 w-4" />
              </button>
              <div className="grid size-[30px] shrink-0 place-items-center rounded-lg bg-gradient-to-br from-[#6842D9] to-[#4775E8] text-white shadow-sm">
                <CalendarDays className="size-4" strokeWidth={1.8} />
              </div>
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-[10px] font-bold uppercase leading-none tracking-[0.16em] text-[var(--psd-body)]">Project Staff</span>
                  {workflowState && (
                    <span className={cn("inline-flex items-center rounded-full px-2.5 py-0.5 text-[10px] font-bold", stateBadgeClass(workflowState))}>{workflowState}</span>
                  )}
                </div>
                <h1 className="mt-0.5 text-[16px] font-bold leading-tight tracking-[-0.01em] text-[var(--psd-heading)]">Extension Form</h1>
              </div>
            </div>
            <div className="relative z-10 flex flex-wrap items-center gap-2">
              {projectNo && <span className="hidden font-mono text-xs font-semibold text-[var(--psd-body)] md:block">{projectNo}</span>}
              {workflowState === "Approved" && docName && isRnDStaff && (
                <button
                  type="button"
                  onClick={() => navigate(`/project-staff-extension/order/${encodeURIComponent(docName)}`)}
                  className="inline-flex items-center gap-2 rounded-lg bg-[var(--psd-primary)] px-4 py-2 text-sm font-semibold text-white hover:bg-[var(--psd-primary-hover)]"
                >
                  <Printer className="h-4 w-4" />
                  Generate Ext Order
                </button>
              )}
              {issuedOrder && (
                <button
                  type="button"
                  onClick={handleViewIssuedOrder}
                  className="inline-flex h-9 items-center gap-2 rounded-lg border border-[var(--psd-primary)] px-4 text-xs font-bold uppercase tracking-wide text-[var(--psd-primary)] hover:bg-[var(--psd-primary-light)]"
                >
                  <FileText className="h-4 w-4" />
                  {issuedOrderLabel}
                </button>
              )}
              {isRnDStaff && projectNo && (
                <ViewProjectButton
                  doctype="Project Staff Extension"
                  data={loadedExtension || { ex_proj_no: projectNo }}
                />
              )}
              {headerActionRow}
            </div>
          </header>

          {putBack.modal}

          <CommentModal
            isOpen={!!modalAction}
            onClose={() => setModalAction(null)}
            onSubmit={handleSubmitActionModal}
            action={modalAction || "Action"}
            isLoading={isBusy}
            requireComment={modalRequireComment}
          />

          {/* Put-back push notification: same top-right toast as the other forms (e.g. Fund Received) */}
          {putBackNotice && !putBackDismissed && (
            <div className="fixed top-4 right-4 z-[9999] w-full max-w-sm animate-in slide-in-from-right-4 fade-in duration-300">
              <div role="alert" className="overflow-hidden rounded-xl border border-[var(--psd-border)] bg-[var(--psd-surface)] shadow-2xl">
                <div className="h-1 bg-[var(--psd-accent)]" />
                <div className="flex gap-3 p-4">
                  <div className="flex h-8 w-8 flex-shrink-0 items-center justify-center rounded-lg bg-[var(--psd-returned-bg)] text-[var(--psd-returned)]">
                    <AlertTriangle className="h-4 w-4" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="mb-0.5 text-[12px] font-bold text-[var(--psd-heading)]">Put Back</p>
                    <div className="break-words text-[12px] leading-relaxed text-[var(--psd-body)]" dangerouslySetInnerHTML={{ __html: putBackNotice.content }} />
                    {putBackNotice.timestamp && (
                      <p className="mt-1 text-[11px] text-[var(--psd-muted)]">{new Date(putBackNotice.timestamp).toLocaleString("en-IN", { day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" })}</p>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={() => setPutBackDismissed(true)}
                    aria-label="Dismiss"
                    className="h-fit flex-shrink-0 rounded-lg p-1 text-[var(--psd-muted)] transition-colors hover:bg-[var(--psd-bg)] hover:text-[var(--psd-heading)]"
                  >
                    <XCircle className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* Toast */}
          {toast && (
            <div className={cn(
              "flex items-center gap-2.5 px-4 py-3 rounded-lg text-sm font-medium mb-5 shadow-sm",
              toast.type === "success"
                ? "bg-emerald-50 text-emerald-800 border border-emerald-200 dark:bg-emerald-900/20 dark:text-emerald-300 dark:border-emerald-800"
                : "bg-red-50 text-red-800 border border-red-200 dark:bg-red-900/20 dark:text-red-300 dark:border-red-800",
            )}>
              {toast.type === "success"
                ? <CheckCircle2 className="h-4 w-4 flex-shrink-0" />
                : <AlertCircle className="h-4 w-4 flex-shrink-0" />}
              {toast.msg}
            </div>
          )}

          {isLoading ? (
            <div className="flex items-center justify-center py-20">
              <Loader2 className="h-6 w-6 animate-spin text-[var(--psd-primary)]" />
            </div>
          ) : !hasFormData ? (
            <div className="psd-card !rounded-xl p-8 text-center">
              <AlertCircle className="h-8 w-8 mx-auto mb-2 text-amber-400" />
              <p className="text-sm font-medium text-[var(--psd-heading)]">
                {isEditMode
                  ? "No extension record could be loaded."
                  : "Project staff details could not be loaded."}
              </p>
              <p className="text-xs text-[var(--psd-body)] mt-1">
                Contact your administrator if this is incorrect.
              </p>
            </div>
          ) : (
            <>
              {/* Summary hero — who/what at a glance, plus headline figures */}
              {docName && (
                <section className="mb-2.5 psd-card !rounded-xl overflow-hidden">
                  <div className="px-3.5 py-2.5 flex flex-col gap-2.5 sm:flex-row sm:items-start">
                    <div className="h-9 w-9 flex-shrink-0 rounded-full bg-gradient-to-br from-[#6842D9] to-[#4775E8] text-white flex items-center justify-center text-[13px] font-bold shadow-sm">
                      {(fullName || "?").trim().split(/\s+/).slice(0, 2).map((w: string) => w[0]?.toUpperCase()).join("")}
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <h2 className="!font-sans text-[15px] font-bold text-[var(--psd-heading)] leading-tight">{fullName || "—"}</h2>
                        {workflowState && (
                          <span className={cn("inline-flex items-center px-2 py-px rounded-full text-[10.5px] font-bold", stateBadgeClass(workflowState))}>
                            {workflowState}
                          </span>
                        )}
                      </div>
                      <p className="text-[12px] text-[var(--psd-body)]">
                        {[applicantDesignation, applicantDepartment].filter(Boolean).join(" · ") || "—"}
                      </p>
                      <p className="mt-1 text-[12px] text-[var(--psd-heading)] leading-snug break-words">
                        <span className="font-mono text-[11px] font-semibold text-[var(--psd-primary)] mr-2">{projectNo}</span>
                        {projectTitle}
                      </p>
                    </div>
                  </div>

                  <div className="px-3.5 pb-2.5 grid grid-cols-2 md:grid-cols-3 xl:grid-cols-5 gap-2">
                    <StatTile label="Current term ends" value={fmtDmy(expiryOfTenure) || "—"} />
                    <StatTile label="Sought" value={extensionPeriod ? `${extensionPeriod} Months` : "—"} />
                    <StatTile label="PI suggested" value={extensionPeriodPI ? `${extensionPeriodPI} Months` : "—"} />
                    <StatTile label="Staff allowed" value={extensionPeriodStaff ? `${extensionPeriodStaff} Months` : "—"} />
                    <StatTile
                      label="New term"
                      tone={isApprovedOrCompleted ? "success" : "default"}
                      value={
                        (finalNewJoiningDate || computedNewJoiningDate) && (finalNewCompletionDate || computedNewCompletionDate)
                          ? `${fmtDmy(finalNewJoiningDate || computedNewJoiningDate)} → ${fmtDmy(finalNewCompletionDate || computedNewCompletionDate)}`
                          : "—"
                      }
                    />
                  </div>

                  {isTerminal && (
                    <div className={cn(
                      "flex items-center gap-2 px-3.5 py-2 text-[12.5px] border-t",
                      isApprovedOrCompleted
                        ? "bg-emerald-50 border-emerald-200 text-emerald-800 dark:bg-emerald-900/20 dark:border-emerald-800 dark:text-emerald-300"
                        : "bg-red-50 border-red-200 text-red-800 dark:bg-red-900/20 dark:border-red-800 dark:text-red-300",
                    )}>
                      {isApprovedOrCompleted
                        ? <CheckCircle2 className="h-4 w-4 flex-shrink-0" />
                        : <AlertCircle className="h-4 w-4 flex-shrink-0" />}
                      {workflowState === "Completed"
                        ? "Your extension request has been approved and the extension order has been issued."
                        : workflowState === "Approved"
                        ? "Your extension request has been approved."
                        : `Your extension request has been ${workflowState.toLowerCase()}. No further actions are available.`}
                    </div>
                  )}
                </section>
              )}

            <div className={cn(showCommitSection ? "grid grid-cols-1 lg:grid-cols-4 gap-6" : "space-y-5")}>
              <div className={cn("space-y-5", showCommitSection && "lg:col-span-3")}>

                {/* Workflow Timeline */}
                {docName && (
                  <div className="psd-card !rounded-xl px-4 py-2.5">
                    <h2 className="font-bold text-[var(--psd-heading)] text-[11px] uppercase tracking-wide mb-1.5">
                      Approval Status
                    </h2>
                    <WorkflowTimeline currentState={workflowState} />
                  </div>
                )}

                {/* Applicant Details — read-only, prefilled */}
                <div className="psd-card !rounded-xl p-5">
                  <div className="flex items-center gap-2 mb-4">
                    <div className="p-1.5 bg-[var(--psd-primary-light)] rounded-lg">
                      <UserIcon className="h-4 w-4 text-[var(--psd-primary)]" />
                    </div>
                    <h2 className="font-bold text-[var(--psd-heading)] text-sm uppercase tracking-wide">
                      Applicant Details
                    </h2>
                    <span className="ml-auto text-[10px] text-[var(--psd-muted)] italic">Auto-filled from your profile</span>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <InfoRow icon={<UserIcon className="h-4 w-4" />} label="Full Name" value={fullName} />
                    <InfoRow icon={<IdCard className="h-4 w-4" />} label="Employee ID" value={applicantEmpId} />
                    <InfoRow
                      icon={<FolderOpen className="h-4 w-4" />}
                      label="Project No."
                      value={
                        <span>{projectNo}</span>
                      }
                    />
                    <InfoRow icon={<FileText className="h-4 w-4" />} label="Project Name" value={projectTitle} wrap className="sm:col-span-2" />
                    <InfoRow icon={<Briefcase className="h-4 w-4" />} label="Designation" value={applicantDesignation} />
                    <InfoRow icon={<Building2 className="h-4 w-4" />} label="Department" value={applicantDepartment} />
                    <InfoRow icon={<IndianRupee className="h-4 w-4" />} label="Current Basic Pay" value={currentBasic ? `₹${Number(currentBasic).toLocaleString("en-IN")}` : ""} />
                  </div>

                  {/* Tenure history — joining & term completion date for each term */}
                  <div className="mt-5">
                    <div className="flex items-center gap-2 mb-2">
                      <CalendarDays className="h-4 w-4 text-[var(--psd-muted)]" />
                      <p className="text-xs font-semibold uppercase tracking-wide text-[var(--psd-body)]">
                        Tenure Details
                      </p>
                      {canEditTenures && (
                        <div className="ml-auto flex items-center gap-2">
                          {isEditingTenures ? (
                            <>
                              <button
                                type="button"
                                onClick={() => setIsEditingTenures(false)}
                                disabled={savingTenures}
                                className="px-2.5 py-1 text-xs font-medium rounded-md border border-[var(--psd-border)] text-[var(--psd-heading)] hover:bg-zinc-50 dark:hover:bg-zinc-700 disabled:opacity-50"
                              >
                                Cancel
                              </button>
                              <button
                                type="button"
                                onClick={handleSaveTenures}
                                disabled={savingTenures}
                                className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium rounded-md bg-[var(--psd-primary)] text-white hover:bg-[var(--psd-primary-hover)] disabled:opacity-50"
                              >
                                {savingTenures && <Loader2 className="h-3 w-3 animate-spin" />}
                                Save Tenure
                              </button>
                            </>
                          ) : (
                            <button
                              type="button"
                              onClick={startEditingTenures}
                              className="px-2.5 py-1 text-xs font-medium rounded-md border border-[var(--psd-primary)]/40 text-[var(--psd-primary)] hover:bg-[var(--psd-primary-light)]"
                            >
                              Edit
                            </button>
                          )}
                        </div>
                      )}
                    </div>
                    <div className="overflow-x-auto rounded-lg border border-[var(--psd-border)]">
                      <table className="w-full text-left text-sm">
                        <thead className="bg-[var(--psd-bg)] text-xs font-bold text-[var(--psd-body)] uppercase tracking-wider border-b border-[var(--psd-border)]">
                          <tr>
                            <th className="px-4 py-2.5 w-12">Term</th>
                            <th className="px-4 py-2.5">Date of Joining</th>
                            <th className="px-4 py-2.5">Term Completion Date</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-[var(--psd-border)]">
                          {isEditingTenures ? (
                            tenureDraft.map((t, idx) => (
                              <tr key={t.name ?? idx} className="text-[var(--psd-heading)]">
                                <td className="px-4 py-2 text-[var(--psd-body)]">{idx + 1}</td>
                                {(["joining_date", "term_completion_date"] as const).map((field) => (
                                  <td key={field} className="px-4 py-2">
                                    <DateInputDMY
                                      minYear={PROJECT_STAFF_YEAR_RANGE.min}
                                      maxYear={PROJECT_STAFF_YEAR_RANGE.max}
                                      value={t[field] ?? ""}
                                      onChange={(iso) => updateTenureDraft(idx, field, iso)}
                                      disabled={savingTenures}
                                      className="w-full px-2 py-1 text-sm rounded-md border border-[var(--psd-border)] bg-[var(--psd-surface)] focus:outline-none focus:ring-2 focus:ring-[var(--psd-primary)]/20 focus:border-[var(--psd-primary)]"
                                    />
                                  </td>
                                ))}
                              </tr>
                            ))
                          ) : tenureRows.length > 0 ? (
                            <>
                              {tenureRows.map((t, idx) => (
                                <tr key={idx} className="text-[var(--psd-heading)]">
                                  <td className="px-4 py-2.5 text-[var(--psd-body)]">{idx + 1}</td>
                                  <td className="px-4 py-2.5 font-medium">{fmtDmy(t.joining_date) || "—"}</td>
                                  <td className="px-4 py-2.5 font-medium">{fmtDmy(t.term_completion_date) || "—"}</td>
                                </tr>
                              ))}
                              {showNewTermRow && (
                                <tr className="bg-[var(--psd-approved-bg)] text-[var(--psd-heading)]">
                                  <td className="px-4 py-2.5 text-[var(--psd-body)]">{tenureRows.length + 1}</td>
                                  <td className="px-4 py-2.5 font-semibold">
                                    {fmtDmy(newTermStart)}
                                    <span className="ml-2 rounded-full bg-[var(--psd-approved)] px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-white">New</span>
                                  </td>
                                  <td className="px-4 py-2.5 font-semibold">{fmtDmy(newTermEnd)}</td>
                                </tr>
                              )}
                            </>
                          ) : (
                            <tr>
                              <td colSpan={3} className="px-4 py-3 text-center text-[var(--psd-muted)]">
                                No tenure records found.
                              </td>
                            </tr>
                          )}
                        </tbody>
                      </table>
                    </div>
                    {tenureRows.length > 0 && (
                      <p className="mt-1.5 text-[11px] text-[var(--psd-muted)]">
                        Current term completion date:{" "}
                        <strong className="text-[var(--psd-body)]">{fmtDmy(expiryOfTenure) || "—"}</strong>
                        {" "}— extension eligibility is based on this date.
                      </p>
                    )}
                  </div>
                </div>

                {/* Extension Details — editable in Draft only */}
                <div className="psd-card !rounded-xl p-5">
                  <div className="flex items-center gap-2 mb-4">
                    <div className="p-1.5 bg-[var(--psd-primary-light)] rounded-lg">
                      <CalendarDays className="h-4 w-4 text-[var(--psd-primary)]" />
                    </div>
                    <h2 className="font-bold text-[var(--psd-heading)] text-sm uppercase tracking-wide">
                      Extension Details
                    </h2>
                  </div>

                  {/* Eligibility notice — applicant, Draft only */}
                  {canEdit && (
                    (!isWithinApplicationWindow || serviceCapReached) ? (
                      <div className="flex items-start gap-2.5 px-4 py-3 mb-4 rounded-lg text-sm border bg-red-50 border-red-200 text-red-800 dark:bg-red-900/20 dark:border-red-800 dark:text-red-300">
                        <AlertCircle className="h-4 w-4 flex-shrink-0 mt-0.5" />
                        <span>{!isWithinApplicationWindow ? applicationWindowMessage : serviceCapMessage}</span>
                      </div>
                    ) : isReEngagement ? (
                      <div className="flex items-start gap-2.5 px-4 py-3 mb-4 rounded-lg text-sm border bg-amber-50 border-amber-200 text-amber-800 dark:bg-amber-900/20 dark:border-amber-800 dark:text-amber-300">
                        <AlertCircle className="h-4 w-4 flex-shrink-0 mt-0.5" />
                        <span>
                          {reEngagementMessage} The maximum period you may apply for is{" "}
                          <strong>{maxExtensionAllowed}</strong> month(s).
                        </span>
                      </div>
                    ) : (
                      <div className="flex items-start gap-2.5 px-4 py-3 mb-4 rounded-lg text-sm border bg-blue-50 border-blue-200 text-blue-800 dark:bg-blue-900/20 dark:border-blue-800 dark:text-blue-300">
                        <AlertCircle className="h-4 w-4 flex-shrink-0 mt-0.5" />
                        <span>
                          {totalTermMonths !== null ? (
                            <>
                              You have completed <strong>{totalTermMonths}</strong> month(s) across{" "}
                              <strong>{termCount}</strong> term(s), of which <strong>{currentCycleMonths}</strong> month(s)
                              fall in the current {MAX_TERM_MONTHS}-month term
                            </>
                          ) : (
                            <>You have worked <strong>{monthsWorkedNum}</strong> month(s)</>
                          )}
                          . The maximum extension you may apply for is{" "}
                          <strong>{maxExtensionAllowed}</strong> month(s) ({maxExtensionReason}).
                        </span>
                      </div>
                    )
                  )}

                  <div className="space-y-5">
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                      <div>
                        <label className="flex items-center gap-1.5 text-sm font-medium text-[var(--psd-heading)] mb-1.5">
                          Date of Last Extension
                        </label>
                        {canEdit ? (
                          <DateInputDMY
                            minYear={PROJECT_STAFF_YEAR_RANGE.min}
                            maxYear={PROJECT_STAFF_YEAR_RANGE.max}
                            value={lastExtensionDate}
                            onChange={(iso) => setLastExtensionDate(iso)}
                            disabled={isBusy}
                            className={cn(
                              "w-full px-3 py-2 text-sm rounded-lg border transition-colors",
                              "bg-[var(--psd-surface)] text-[var(--psd-heading)]",
                              "border-[var(--psd-border)]",
                              "focus:outline-none focus:ring-2 focus:ring-[var(--psd-primary)]/20 focus:border-[var(--psd-primary)]",
                              "disabled:opacity-60 disabled:cursor-not-allowed",
                            )}
                          />
                        ) : (
                          <p className="rounded-lg bg-[var(--psd-bg)] border border-[var(--psd-border)] px-3 py-2 text-sm font-semibold text-[var(--psd-heading)]">
                            {fmtDmy(lastExtensionDate) || "—"}
                          </p>
                        )}
                      </div>

                      <div>
                        <label className="flex items-center gap-1.5 text-sm font-medium text-[var(--psd-heading)] mb-1.5">
                          Number of Months Worked
                        </label>
                        {canEdit ? (
                          <>
                            <input
                              type="text"
                              value={noOfMonthsWorked}
                              onChange={(e) => setNoOfMonthsWorked(e.target.value)}
                              disabled={isBusy}
                              placeholder="e.g. 12"
                              maxLength={INT_MAX_LENGTH}
                              className={cn(
                                "w-full px-3 py-2 text-sm rounded-lg border transition-colors",
                                "bg-[var(--psd-surface)] text-[var(--psd-heading)]",
                                "border-[var(--psd-border)]",
                                "focus:outline-none focus:ring-2 focus:ring-[var(--psd-primary)]/20 focus:border-[var(--psd-primary)]",
                                "disabled:opacity-60 disabled:cursor-not-allowed",
                              )}
                            />
                            <CharLimitAlert value={noOfMonthsWorked} maxLength={INT_MAX_LENGTH} className="mt-1" />
                          </>
                        ) : (
                          <p className="rounded-lg bg-[var(--psd-bg)] border border-[var(--psd-border)] px-3 py-2 text-sm font-semibold text-[var(--psd-heading)]">
                            {noOfMonthsWorked || "—"}
                          </p>
                        )}
                      </div>

                      {((noOfMonthsWorked && parseInt(noOfMonthsWorked, 10) < 1) || noOfMonthsWorked === "0" || !noOfMonthsWorked) && (
                        <div>
                          <label className="flex items-center gap-1.5 text-sm font-medium text-[var(--psd-heading)] mb-1.5">
                            Number of Days Worked
                          </label>
                          {canEdit ? (
                            <>
                              <input
                                type="text"
                                value={noOfDaysWorked}
                                onChange={(e) => setNoOfDaysWorked(e.target.value)}
                                disabled={isBusy}
                                placeholder="e.g. 15"
                                maxLength={INT_MAX_LENGTH}
                                className={cn(
                                  "w-full px-3 py-2 text-sm rounded-lg border transition-colors",
                                  "bg-[var(--psd-surface)] text-[var(--psd-heading)]",
                                  "border-[var(--psd-border)]",
                                  "focus:outline-none focus:ring-2 focus:ring-[var(--psd-primary)]/20 focus:border-[var(--psd-primary)]",
                                  "disabled:opacity-60 disabled:cursor-not-allowed",
                                )}
                              />
                              <CharLimitAlert value={noOfDaysWorked} maxLength={INT_MAX_LENGTH} className="mt-1" />
                            </>
                          ) : (
                            <p className="rounded-lg bg-[var(--psd-bg)] border border-[var(--psd-border)] px-3 py-2 text-sm font-semibold text-[var(--psd-heading)]">
                              {noOfDaysWorked || "—"}
                            </p>
                          )}
                        </div>
                      )}
                    </div>

                    <div>
                      <label className="block text-sm font-medium text-[var(--psd-heading)] mb-1.5">
                        Period Of Re-Engagement / Extension Sought (Months)
                        {canEdit && <span className="text-red-500 ml-0.5">*</span>}
                      </label>
                      {canEdit ? (
                        <select
                          value={extensionPeriod}
                          onChange={(e) => setExtensionPeriod(e.target.value)}
                          disabled={isBusy}
                          required
                          className={cn(
                            "w-full sm:w-64 px-3 py-2 text-sm rounded-lg border transition-colors",
                            "bg-[var(--psd-surface)] text-[var(--psd-heading)]",
                            "border-[var(--psd-border)]",
                            "focus:outline-none focus:ring-2 focus:ring-[var(--psd-primary)]/20 focus:border-[var(--psd-primary)]",
                            "disabled:opacity-60 disabled:cursor-not-allowed",
                          )}
                        >
                          <option value="">Select Months...</option>
                          {monthOptions.map((m) => (
                            <option key={m} value={String(m)}>
                              {m} {m === 1 ? "Month" : "Months"}
                            </option>
                          ))}
                        </select>
                      ) : (
                        <p className="rounded-lg bg-[var(--psd-bg)] border border-[var(--psd-border)] px-3 py-2 text-sm font-semibold text-[var(--psd-heading)]">
                          {extensionPeriod ? `${extensionPeriod} Months` : "—"}
                        </p>
                      )}
                      {canEdit && !serviceCapReached && isWithinApplicationWindow && (
                        <p className="mt-1.5 text-[11px] text-[var(--psd-body)]">
                          Maximum allowed: {maxExtensionAllowed} month(s) — {maxExtensionReason}.
                        </p>
                      )}
                    </div>
                  </div>
                </div>

                {/* PI Evaluation — visible if not in Draft state or if it already has values */}
                {(workflowState !== "Draft" || extensionPeriodPI || incrementPI || isEditing) && (
                  <div className="psd-card !rounded-xl p-5">
                    <div className="flex items-center gap-2 mb-4">
                      <div className="p-1.5 bg-[var(--psd-primary-light)] rounded-lg">
                        <UserCheck className="h-4 w-4 text-[var(--psd-primary)]" />
                      </div>
                      <h2 className="font-bold text-[var(--psd-heading)] text-sm uppercase tracking-wide">
                        PI Recommendation / Evaluation
                      </h2>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                      <div>
                        <label className="block text-sm font-medium text-[var(--psd-heading)] mb-1.5">
                          Period Of Re-Engagement / Extension Suggested by PI (Months)
                          {canEditPIFields && <span className="text-red-500 ml-0.5">*</span>}
                        </label>
                        {canEditPIFields ? (
                          <select
                            value={extensionPeriodPI}
                            onChange={(e) => setExtensionPeriodPI(e.target.value)}
                            disabled={isBusy}
                            required
                            className={cn(
                              "w-full px-3 py-2 text-sm rounded-lg border transition-colors",
                              "bg-[var(--psd-surface)] text-[var(--psd-heading)]",
                              "border-[var(--psd-border)]",
                              "focus:outline-none focus:ring-2 focus:ring-[var(--psd-primary)]/20 focus:border-[var(--psd-primary)]",
                              "disabled:opacity-60 disabled:cursor-not-allowed",
                            )}
                          >
                            <option value="">Select Months...</option>
                            {monthOptions.map((m) => (
                              <option key={m} value={String(m)}>
                                {m} {m === 1 ? "Month" : "Months"}
                              </option>
                            ))}
                          </select>
                        ) : (
                          <p className="rounded-lg bg-[var(--psd-bg)] border border-[var(--psd-border)] px-3 py-2 text-sm font-semibold text-[var(--psd-heading)]">
                            {extensionPeriodPI ? `${extensionPeriodPI} Months` : "—"}
                          </p>
                        )}
                        {canEditPIFields && (
                          <p className="mt-1.5 text-[11px] text-[var(--psd-body)]">
                            Maximum grantable: {maxExtensionAllowed} month(s) ({maxExtensionReason}).{isReEngagement && " This is a re-engagement."}
                          </p>
                        )}
                      </div>

                      <div>
                        <label className="block text-sm font-medium text-[var(--psd-heading)] mb-1.5">
                          Increment Recommended by PI (Rs.)
                        </label>
                        {canEditPIFields ? (
                          <div className="relative">
                            <span className="absolute left-3 top-2.5 text-zinc-400 text-sm">₹</span>
                            <input
                              type="text"
                              value={incrementPI}
                              onChange={(e) => setIncrementPI(e.target.value)}
                              disabled={isBusy}
                              placeholder="e.g. 2000 (enter 0 for no increment)"
                              maxLength={CURRENCY_MAX_LENGTH}
                              className={cn(
                                "w-full pl-7 pr-3 py-2 text-sm rounded-lg border transition-colors",
                                "bg-[var(--psd-surface)] text-[var(--psd-heading)]",
                                "border-[var(--psd-border)]",
                                "focus:outline-none focus:ring-2 focus:ring-[var(--psd-primary)]/20 focus:border-[var(--psd-primary)]",
                                "disabled:opacity-60 disabled:cursor-not-allowed",
                              )}
                            />
                          </div>
                        ) : (
                          <p className="rounded-lg bg-[var(--psd-bg)] border border-[var(--psd-border)] px-3 py-2 text-sm font-semibold text-[var(--psd-heading)]">
                            {incrementPI ? `₹${incrementPI}` : "—"}
                          </p>
                        )}
                        {canEditPIFields && (
                          <CharLimitAlert value={incrementPI} maxLength={CURRENCY_MAX_LENGTH} className="mt-1" />
                        )}
                      </div>
                    </div>

                    {canEditPIFields && (
                      <div className="mt-4 pt-4 border-t border-[var(--psd-border)] flex justify-end">
                        <button
                          type="button"
                          onClick={handleSave}
                          disabled={isBusy}
                          className={cn(
                            "inline-flex items-center gap-2 px-5 py-2.5 rounded-full text-sm font-medium transition-all shadow-sm",
                            "bg-[var(--psd-primary)] text-white hover:bg-[var(--psd-primary-hover)]",
                            "disabled:opacity-50 disabled:cursor-not-allowed",
                          )}
                        >
                          {isBusy && <Loader2 className="h-4 w-4 animate-spin" />}
                          Save Changes
                        </button>
                      </div>
                    )}
                  </div>
                )}

                {/* Staff Evaluation — visible if not in Draft/Pending PI states or if it already has values */}
                {((workflowState !== "Draft" && workflowState !== "Pending PI Approval") || extensionPeriodStaff || incrementStaff || isEditing) && (
                  <div className="psd-card !rounded-xl p-5">
                    <div className="flex items-center gap-2 mb-4">
                      <div className="p-1.5 bg-[var(--psd-primary-light)] rounded-lg">
                        <TrendingUp className="h-4 w-4 text-[var(--psd-primary)]" />
                      </div>
                      <h2 className="font-bold text-[var(--psd-heading)] text-sm uppercase tracking-wide">
                        R&D Staff Decision / Evaluation
                      </h2>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                      <div>
                        <label className="block text-sm font-medium text-[var(--psd-heading)] mb-1.5">
                          Period Of Re-Engagement / Extension Allowed by Staff (Months)
                          {canEditStaffFields && <span className="text-red-500 ml-0.5">*</span>}
                        </label>
                        {canEditStaffFields ? (
                          <select
                            value={extensionPeriodStaff}
                            onChange={(e) => setExtensionPeriodStaff(e.target.value)}
                            disabled={isBusy}
                            required
                            className={cn(
                              "w-full px-3 py-2 text-sm rounded-lg border transition-colors",
                              "bg-[var(--psd-surface)] text-[var(--psd-heading)]",
                              "border-[var(--psd-border)]",
                              "focus:outline-none focus:ring-2 focus:ring-[var(--psd-primary)]/20 focus:border-[var(--psd-primary)]",
                              "disabled:opacity-60 disabled:cursor-not-allowed",
                            )}
                          >
                            <option value="">Select Months...</option>
                            {monthOptions.map((m) => (
                              <option key={m} value={String(m)}>
                                {m} {m === 1 ? "Month" : "Months"}
                              </option>
                            ))}
                          </select>
                        ) : (
                          <p className="rounded-lg bg-[var(--psd-bg)] border border-[var(--psd-border)] px-3 py-2 text-sm font-semibold text-[var(--psd-heading)]">
                            {extensionPeriodStaff ? `${extensionPeriodStaff} Months` : "—"}
                          </p>
                        )}
                        {canEditStaffFields && (
                          <p className="mt-1.5 text-[11px] text-[var(--psd-body)]">
                            Maximum grantable: {maxExtensionAllowed} month(s) ({maxExtensionReason}).{isReEngagement && " This is a re-engagement."}
                          </p>
                        )}
                      </div>

                      <div>
                        <label className="block text-sm font-medium text-[var(--psd-heading)] mb-1.5">
                          Increment Allowed by Staff (Rs.)
                        </label>
                        {canEditStaffFields ? (
                          <div className="relative">
                            <span className="absolute left-3 top-2.5 text-zinc-400 text-sm">₹</span>
                            <input
                              type="text"
                              value={incrementStaff}
                              onChange={(e) => setIncrementStaff(e.target.value)}
                              disabled={isBusy}
                              placeholder="e.g. 2000 (enter 0 for no increment)"
                              maxLength={CURRENCY_MAX_LENGTH}
                              className={cn(
                                "w-full pl-7 pr-3 py-2 text-sm rounded-lg border transition-colors",
                                "bg-[var(--psd-surface)] text-[var(--psd-heading)]",
                                "border-[var(--psd-border)]",
                                "focus:outline-none focus:ring-2 focus:ring-[var(--psd-primary)]/20 focus:border-[var(--psd-primary)]",
                                "disabled:opacity-60 disabled:cursor-not-allowed",
                              )}
                            />
                          </div>
                        ) : (
                          <p className="rounded-lg bg-[var(--psd-bg)] border border-[var(--psd-border)] px-3 py-2 text-sm font-semibold text-[var(--psd-heading)]">
                            {incrementStaff ? `₹${incrementStaff}` : "—"}
                          </p>
                        )}
                        {canEditStaffFields && (
                          <CharLimitAlert value={incrementStaff} maxLength={CURRENCY_MAX_LENGTH} className="mt-1" />
                        )}
                      </div>

                      {!isFieldHidden("ex_scr_id") && (
                      <div>
                        <label className="block text-sm font-medium text-[var(--psd-heading)] mb-1.5">
                          New Selection Committee Report ID
                        </label>
                        {canEditStaffFields ? (
                          <input
                            type="text"
                            value={committeeId}
                            onChange={(e) => setCommitteeId(e.target.value)}
                            disabled={isBusy}
                            placeholder="e.g. SCR-2026-00123"
                            className={cn(
                              "w-full px-3 py-2 text-sm rounded-lg border transition-colors",
                              "bg-[var(--psd-surface)] text-[var(--psd-heading)]",
                              "border-[var(--psd-border)]",
                              "focus:outline-none focus:ring-2 focus:ring-[var(--psd-primary)]/20 focus:border-[var(--psd-primary)]",
                              "disabled:opacity-60 disabled:cursor-not-allowed",
                            )}
                          />
                        ) : (
                          <p className="rounded-lg bg-[var(--psd-bg)] border border-[var(--psd-border)] px-3 py-2 text-sm font-semibold text-[var(--psd-heading)]">
                            {committeeId || "—"}
                          </p>
                        )}
                        {canEditStaffFields && (
                          <p className="mt-1.5 text-[11px] text-[var(--psd-body)]">
                            The committee that authorized this extension — recorded on the staff record once approved.
                          </p>
                        )}
                      </div>
                      )}
                    </div>

                    {/* New Tenure — live preview + editable final override.
                        Visible from Pending PI Approval onward (mirrors the
                        card's own visibility), editable only for staff at
                        Pending Staff Approval. */}
                    {(extensionPeriodStaff || computedNewJoiningDate || finalNewJoiningDate) && (
                      <div className="mt-4 pt-4 border-t border-[var(--psd-border)]">
                        <div className="flex items-center gap-2 mb-3">
                          <div className="p-1.5 bg-emerald-500/10 rounded-lg">
                            <CalendarDays className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
                          </div>
                          <h3 className="font-bold text-[var(--psd-heading)] text-xs uppercase tracking-wide">
                            New Tenure
                          </h3>
                        </div>

                        {canEditStaffFields && (
                          <div className="mb-3">
                            {tenurePreviewLoading ? (
                              <div className="flex items-center gap-2 text-sm text-[var(--psd-body)]">
                                <Loader2 className="h-3.5 w-3.5 animate-spin" />
                                Computing probable new term…
                              </div>
                            ) : tenurePreviewError ? (
                              <div className="flex items-start gap-2 px-3 py-2 rounded-lg bg-red-50 dark:bg-red-900/20 border border-red-200 dark:border-red-800 text-sm text-red-700 dark:text-red-300">
                                <AlertCircle className="h-4 w-4 flex-shrink-0 mt-0.5" />
                                {tenurePreviewError}
                              </div>
                            ) : tenurePreview ? (
                              <div className="px-3 py-2.5 rounded-lg bg-emerald-50 dark:bg-emerald-900/20 border border-emerald-200 dark:border-emerald-800 text-sm text-emerald-800 dark:text-emerald-300">
                                Probable new term:{" "}
                                <span className="font-semibold">{fmtDmy(tenurePreview.new_joining_date)}</span>
                                {" → "}
                                <span className="font-semibold">{fmtDmy(tenurePreview.new_completion_date)}</span>
                                , new basic{" "}
                                <span className="font-semibold">₹{tenurePreview.new_basic_salary.toLocaleString("en-IN")}</span>
                              </div>
                            ) : null}
                          </div>
                        )}

                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                          <div>
                            <label className="block text-sm font-medium text-[var(--psd-heading)] mb-1.5">
                              New Term Start (Final)
                            </label>
                            {canEditStaffFields ? (
                              <DateInputDMY
                                minYear={PROJECT_STAFF_YEAR_RANGE.min}
                                maxYear={PROJECT_STAFF_YEAR_RANGE.max}
                                value={finalNewJoiningDate}
                                onChange={(iso) => setFinalNewJoiningDate(iso)}
                                disabled={isBusy}
                                className={cn(
                                  "w-full px-3 py-2 text-sm rounded-lg border transition-colors",
                                  "bg-[var(--psd-surface)] text-[var(--psd-heading)]",
                                  "border-[var(--psd-border)]",
                                  "focus:outline-none focus:ring-2 focus:ring-[var(--psd-primary)]/20 focus:border-[var(--psd-primary)]",
                                  "disabled:opacity-60 disabled:cursor-not-allowed",
                                )}
                              />
                            ) : (
                              <p className="rounded-lg bg-[var(--psd-bg)] border border-[var(--psd-border)] px-3 py-2 text-sm font-semibold text-[var(--psd-heading)]">
                                {fmtDmy(finalNewJoiningDate || computedNewJoiningDate) || "—"}
                              </p>
                            )}
                            {computedNewJoiningDate && computedNewJoiningDate !== finalNewJoiningDate && (
                              <p className="mt-1.5 text-[11px] text-[var(--psd-body)]">
                                System-suggested: {fmtDmy(computedNewJoiningDate)}
                              </p>
                            )}
                          </div>

                          <div>
                            <label className="block text-sm font-medium text-[var(--psd-heading)] mb-1.5">
                              New Term End (Final)
                            </label>
                            {canEditStaffFields ? (
                              <DateInputDMY
                                minYear={PROJECT_STAFF_YEAR_RANGE.min}
                                maxYear={PROJECT_STAFF_YEAR_RANGE.max}
                                value={finalNewCompletionDate}
                                onChange={(iso) => setFinalNewCompletionDate(iso)}
                                disabled={isBusy}
                                className={cn(
                                  "w-full px-3 py-2 text-sm rounded-lg border transition-colors",
                                  "bg-[var(--psd-surface)] text-[var(--psd-heading)]",
                                  "border-[var(--psd-border)]",
                                  "focus:outline-none focus:ring-2 focus:ring-[var(--psd-primary)]/20 focus:border-[var(--psd-primary)]",
                                  "disabled:opacity-60 disabled:cursor-not-allowed",
                                )}
                              />
                            ) : (
                              <p className="rounded-lg bg-[var(--psd-bg)] border border-[var(--psd-border)] px-3 py-2 text-sm font-semibold text-[var(--psd-heading)]">
                                {fmtDmy(finalNewCompletionDate || computedNewCompletionDate) || "—"}
                              </p>
                            )}
                            {computedNewCompletionDate && computedNewCompletionDate !== finalNewCompletionDate && (
                              <p className="mt-1.5 text-[11px] text-[var(--psd-body)]">
                                System-suggested: {fmtDmy(computedNewCompletionDate)}
                              </p>
                            )}
                          </div>
                        </div>
                      </div>
                    )}

                    {canEditStaffFields && (
                      <div className="mt-4 pt-4 border-t border-[var(--psd-border)] flex justify-end">
                        <button
                          type="button"
                          onClick={handleSave}
                          disabled={isBusy}
                          className={cn(
                            "inline-flex items-center gap-2 px-5 py-2.5 rounded-full text-sm font-medium transition-all shadow-sm",
                            "bg-[var(--psd-primary)] text-white hover:bg-[var(--psd-primary-hover)]",
                            "disabled:opacity-50 disabled:cursor-not-allowed",
                          )}
                        >
                          {isBusy && <Loader2 className="h-4 w-4 animate-spin" />}
                          Save Changes
                        </button>
                      </div>
                    )}
                  </div>
                )}
              </div>

              {/* Right Sidebar Column: Commit window */}
              {showCommitSection && (
                <aside className="lg:col-span-1 space-y-5">
                  <CommitPayment
                    doctype="Project Staff Extension"
                    docName={docName || ""}
                    projectName={projectNo}
                    budgetHeads={budgetHeads}
                    actualBalance={actualBalance}
                    title="Release Extension Commitment"
                    description="Stage the project commitment required before forwarding this extension request."
                    onCommitSuccess={() => showToast("success", "Commitment staged successfully.")}
                    onStagingStatusChange={(committed) => setIsCommittedForGate(committed)}
                  />
                </aside>
              )}
            </div>
            </>
          )}
        </div>
      </main>

      {docName && <FloatingActivityLogButton doctype="Project Staff Extension" docname={docName} />}
    </div>
  );
};

export default ProjectStaffExtensionForm;