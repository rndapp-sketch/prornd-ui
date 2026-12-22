

// -=-=-=-=-=-=

import { getPendingTaskRoute } from "@/utils/applicationRoutes";
import { FRAPPE_BASE_URL } from "@/utils/frappeUrl";
import React, { useState, useRef } from 'react';
import { FaExclamationCircle, FaArrowLeft } from 'react-icons/fa';
import { cn } from '@/lib/utils';
import { FormSelect } from '@/components/FormSelect';
import '@/pages/dashboards/projectStaffDashboard.css';
import { ActivityLog } from '@/components/ActivityLog';
import { XIcon, ActivityIcon } from 'lucide-react';

import { useNavigate, useSearchParams } from 'react-router-dom';
import { awaitingLabel } from '@/utils/cancellationLabels';
import { useFrappeGetCall, useFrappeAuth, useFrappeGetDocList, useFrappePostCall } from 'frappe-react-sdk';
import { GlobalLoader } from '@/components/ui/global-loader';
import { useMyModules } from '@/hooks/useMyModules';
import { ModuleFilterSelect } from '@/components/ModuleFilterSelect';
import { useUserRoles } from '../components/UserRole';
import { selectionCandidateDetailsAPI, selectionCommitteeReportAPI } from '@/services/apiService';
import { projectTypeTabLabel, withOverheadCategory, type ProjectCategory } from '@/utils/projectTypeMapping';

/** The Project Registration fields this page reads, fetched once for every PR. */
interface PRRow {
    name: string;
    project_no?: string;
    funding_agen?: string;
}

// Row shape returned by get_categorized_pending_task, already bucketed into
// research/consultancy/others and resolved server-side via DOCTYPE_PR_LINKS
// (see rndopsapp/project_type_links.py, the backend's single source of truth).
interface CategorizedTaskRow {
    status: string;
    module: string;
    title: string;
    project_no: string;
    date: string;
    owner: string;
    doctype: string;
    name: string;
    // Backend passthrough of get_pending_task's group-level visibility flag —
    // filtering on it is still entirely a frontend concern (see allTasks below).
    mod_vis: number | null;
    deposit_slip?: string;
    /** UC Request only, e.g. "Audited UC" */
    uc_type?: string;
}

interface CategorizedPendingTaskResponse {
    message: {
        research: CategorizedTaskRow[];
        consultancy: CategorizedTaskRow[];
        others: CategorizedTaskRow[];
        // Not returned today — overhead tasks arrive in one of the three buckets above and
        // are moved by project number (see withOverheadCategory). Read if the backend ever
        // starts bucketing them itself.
        overhead?: CategorizedTaskRow[];
    };
}

interface FlattenedTask {
    id: string;
    title: string;
    projectNo: string;
    status: string;
    creation: string;
    owner: string;
    doctype: string;
    project_type: ProjectCategory;
    depositSlip?: string;
    ucType?: string;
    /** Actionable by this user specifically (e.g. they're the named head approver) —
     * never hidden by the "My Modules" declutter filter, even if the doctype isn't
     * one of their usual ones. */
    exemptFromMyModules?: boolean;
}

type ProjectTypeTab = ProjectCategory;

type SCRCandidate = {
    name: string;
    candidate_name: string;
    application_id: string;
    candidate_id: string;
    category: string;
    selection_status: string;
    appointment_order_number: string;
    medical_report_number: string;
    joining_report_number: string;
    wl_number: string;
    /** True if a Project Staff Details (joining) doc for this candidate has docstatus >= 1. */
    joining_submitted?: boolean;
};

const parseCandidateRows = (value: unknown): any[] => {
    if (Array.isArray(value)) return value;
    if (typeof value === "string" && value.trim()) {
        try {
            const parsed = JSON.parse(value);
            return Array.isArray(parsed) ? parsed : [];
        } catch {
            return [];
        }
    }
    return [];
};

const normalizeSCRCandidate = (row: any): SCRCandidate => {
    const selectionStatus = row.selection_status || row.recommendation || "";
    return {
        name: row.name || row.id || "",
        candidate_name: row.candidate_name || row.display_name || "",
        application_id: String(row.application_id || ""),
        candidate_id: String(row.candidate_id || ""),
        category: row.category || "",
        selection_status: selectionStatus,
        appointment_order_number: row.appointment_order_number || "",
        medical_report_number: row.medical_report_number || "",
        joining_report_number: row.joining_report_number || "",
        wl_number: row.wl_number || row.waitlist_no || "",
    };
};

// ─── Hierarchical workflow button ────────────────────────────────────────────
// Three canonical states drive the entire row: prior step incomplete -> disabled,
// step ready but not yet done -> available, step already done -> completed.
type WorkflowButtonState = 'disabled' | 'available' | 'completed';

const WORKFLOW_BUTTON_CLASSES: Record<WorkflowButtonState, string> = {
    disabled: 'bg-zinc-200 dark:bg-zinc-800 text-zinc-400 dark:text-zinc-500 cursor-not-allowed shadow-none',
    available: 'bg-blue-600 text-white hover:bg-blue-700 shadow-sm hover:shadow-md',
    completed: 'bg-emerald-600 text-white hover:bg-emerald-700 shadow-sm',
};

const WorkflowButton: React.FC<{
    state: WorkflowButtonState;
    label: string;
    onClick?: () => void;
    title?: string;
}> = ({ state, label, onClick, title }) => (
    <button
        type="button"
        onClick={state === 'disabled' ? undefined : onClick}
        disabled={state === 'disabled'}
        title={
            title ??
            (state === 'disabled'
                ? 'Complete the previous step first'
                : state === 'completed'
                    ? 'Already completed'
                    : undefined)
        }
        className={cn(
            'inline-flex items-center justify-center gap-1 px-3 py-1.5 text-xs h-8 rounded-lg font-semibold transition-all duration-200',
            'focus:outline-none focus:ring-2 focus:ring-zinc-400 dark:focus:ring-zinc-500',
            WORKFLOW_BUTTON_CLASSES[state],
        )}
    >
        {state === 'completed' && <span aria-hidden>✓</span>}
        {label}
    </button>
);

// Derive button states for one candidate. Add new steps here as the workflow grows.
const getCandidateWorkflow = (
    c: SCRCandidate,
): Record<'appOrder' | 'medReport' | 'join' | 'joiningReport', WorkflowButtonState> => {
    const appOrderDone = !!c.appointment_order_number;
    const medReportDone = !!c.medical_report_number;
    const joiningDone = !!c.joining_submitted;
    const joiningReportDone = !!c.joining_report_number;
    return {
        appOrder: appOrderDone ? 'completed' : 'available',
        medReport: !appOrderDone ? 'disabled' : medReportDone ? 'completed' : 'available',
        join: !appOrderDone ? 'disabled' : joiningDone ? 'completed' : 'available',
        // Joining Report is a printable office-order, enabled once the candidate
        // has joined. Marked completed once its reference number is saved on SCD.
        joiningReport: !joiningDone ? 'disabled' : joiningReportDone ? 'completed' : 'available',
    };
};

const PROJECT_TYPE_TABS: ProjectTypeTab[] = ['Research', 'Consultancy', 'Others', 'Overhead'];
const HIDDEN_OTHERS_DOCTYPES = new Set(['Kafka Commit Staging', 'Project Number Generation']);

const FrappeCard = ({ children, className }: { children: React.ReactNode; className?: string }) => (
    <div className={cn("psd-card !rounded-xl", className)}>
        {children}
    </div>
);

const FrappeButton = ({ children, onClick, disabled, className, variant = 'ghost' }: {
    children: React.ReactNode;
    onClick?: () => void;
    disabled?: boolean;
    className?: string;
    variant?: 'primary' | 'ghost' | 'outline' | 'action';
}) => (
    <button
        onClick={onClick}
        disabled={disabled}
        className={cn(
            "psd-focus inline-flex items-center justify-center gap-2 px-3.5 py-1.5 rounded-lg font-semibold text-[12px] transition-all duration-200",
            variant === 'primary' && "bg-[var(--psd-primary)] text-white hover:bg-[var(--psd-primary-hover)] shadow-sm active:scale-[0.98]",
            variant === 'ghost' && "bg-transparent text-[var(--psd-body)] hover:bg-[var(--psd-primary-light)] hover:text-[var(--psd-primary)]",
            variant === 'outline' && "bg-[var(--psd-surface)] border border-[var(--psd-border)] text-[var(--psd-heading)] hover:border-[var(--psd-primary)] hover:text-[var(--psd-primary)]",
            variant === 'action' && "bg-[var(--psd-accent)] text-white hover:brightness-95 shadow-sm active:scale-[0.98]",
            "disabled:opacity-50 disabled:cursor-not-allowed disabled:shadow-none",
            className
        )}
    >
        {children}
    </button>
);

const PendingTask: React.FC = () => {
    const navigate = useNavigate();
    const [searchParams, setSearchParams] = useSearchParams();
    const [currentPage, setCurrentPage] = useState(1);
    const selectedModule = searchParams.get('module') ?? 'all';
    // Shown for every module. The agency is a property of the *project*, so any
    // application that carries a project number can display it (see prRowForTask below).
    // Rows that resolve to no project show "-".
    const showFundingAgencyColumn = true;
    const searchQuery = searchParams.get('q') ?? '';
    const selectedProjectType = (searchParams.get('type') as ProjectTypeTab) ?? 'Research';
    const searchInputRef = useRef<HTMLInputElement>(null);
    const [itemsPerPage, setItemsPerPage] = useState<number>(10);
    // Activity peek panel state
    const [selectedTask, setSelectedTask] = useState<{ doctype: string; docname: string; title: string } | null>(null);

    const { currentUser } = useFrappeAuth();
    const { roles } = useUserRoles(currentUser ?? null);
    const isHeadApprover = roles?.includes("head_approver_1") ?? false;
    const isStaffRnD = roles?.includes("staff, RnD") ?? false;
    const isPermanentEmployee = roles?.includes("Permanent Employee") ?? false;
    const isHosRnd = roles?.includes("Hos, RnD (Head of Section, RnD)") ?? false;
    const isAdoRnd = roles?.includes("Ado_RnD") ?? false;
    const [orderModal, setOrderModal] = useState<{
        open: boolean;
        loading: boolean;
        error: string | null;
        scrName: string;
        candidates: SCRCandidate[];
    }>({ open: false, loading: false, error: null, scrName: '', candidates: [] });

    const { call: fetchCandidatesByInterview } = useFrappePostCall(selectionCandidateDetailsAPI.getByInterview);
    const { call: fetchSCRFields } = useFrappePostCall<{ message: any }>(selectionCommitteeReportAPI.getFields);
    const { call: fetchPSDList } = useFrappePostCall<{ message: Array<{
        ps_first_name?: string;
        ps_middle_name?: string;
        ps_last_name?: string;
        docstatus?: number;
        workflow_state?: string;
    }> }>('frappe.client.get_list');
    const { call: fetchSCDList } = useFrappePostCall<{ message: Array<{
        application_id?: string;
        candidate_id?: string;
        appointment_order_number?: string;
        medical_report_number?: string;
    }> }>('frappe.client.get_list');

    // Best-effort match: normalize spaces & case so "Anil  Kumar" === "anil kumar".
    const normalizeName = (...parts: Array<string | undefined>) =>
        parts.filter(Boolean).join(' ').toLowerCase().replace(/\s+/g, ' ').trim();

    const handleOrderClick = async (taskId: string) => {
        setOrderModal({ open: true, loading: true, error: null, scrName: taskId, candidates: [] });
        try {
            const res = await fetchCandidatesByInterview({ interview_id: taskId, selection_status: 'Recommended' });
            if (res?.message?.status === 'error') {
                setOrderModal(prev => ({ ...prev, loading: false, error: res.message.message || 'Failed to fetch candidates.' }));
                return;
            }
            let candidates: SCRCandidate[] = Array.isArray(res?.message?.data) ? res.message.data : [];

            if (candidates.length === 0) {
                try {
                    const scrRes = await fetchSCRFields({ doc_name: taskId });
                    const prefill = scrRes?.message?.prefill_data || {};
                    const savedRows = parseCandidateRows(prefill.candidates);
                    candidates = savedRows
                        .filter((row) => {
                            const status = String(row.recommendation || row.selection_status || "").trim().toLowerCase();
                            return status === "recommended";
                        })
                        .map(normalizeSCRCandidate);
                } catch (scrErr) {
                }

                // Enrich fallback candidates with appointment_order_number and
                // medical_report_number from Selection Candidate Details, since
                // those fields are not stored on the SCR candidates table itself.
                if (candidates.length > 0) {
                    try {
                        const scdRes = await fetchSCDList({
                            doctype: 'Selection Candidate Details',
                            filters: JSON.stringify([['scr_id', '=', taskId]]),
                            fields: JSON.stringify(['application_id', 'candidate_id', 'appointment_order_number', 'medical_report_number']),
                            limit_page_length: 0,
                        });
                        const scdRows = scdRes?.message ?? [];
                        if (scdRows.length > 0) {
                            const byAppId = new Map(scdRows.map(r => [String(r.application_id ?? ''), r]));
                            const byCandId = new Map(scdRows.map(r => [String(r.candidate_id ?? ''), r]));
                            candidates = candidates.map(c => {
                                const scd = byAppId.get(String(c.application_id)) ?? byCandId.get(String(c.candidate_id));
                                if (!scd) return c;
                                return {
                                    ...c,
                                    appointment_order_number: scd.appointment_order_number || c.appointment_order_number,
                                    medical_report_number: scd.medical_report_number || c.medical_report_number,
                                };
                            });
                        }
                    } catch {
                        /* enrichment failure is non-fatal */
                    }
                }
            }

            // Enrich with joining-submitted status by name-matching Project Staff Details
            // rows that share this SCR. Falls back silently if the lookup fails.
            let enriched = candidates;
            try {
                const psdRes = await fetchPSDList({
                    doctype: 'Project Staff Details',
                    filters: JSON.stringify([['scr_id', '=', taskId]]),
                    fields: JSON.stringify(['ps_first_name', 'ps_middle_name', 'ps_last_name', 'docstatus', 'workflow_state']),
                    limit_page_length: 0,
                });
                // Joining started is enough to unlock the Joining Report. Frappe
                // workflows commonly keep docstatus=0 until final approval.
                const isJoiningSubmitted = (p: { docstatus?: number; workflow_state?: string }) =>
                    Number(p.docstatus) >= 1 ||
                    (!!p.workflow_state && p.workflow_state.toLowerCase() !== 'draft');
                const submitted = new Set<string>();
                for (const p of (psdRes?.message ?? [])) {
                    if (!isJoiningSubmitted(p)) continue;
                    const variants = [
                        normalizeName(p.ps_first_name, p.ps_middle_name, p.ps_last_name),
                        normalizeName(p.ps_first_name, p.ps_last_name),
                        normalizeName(p.ps_first_name),
                    ].filter(Boolean);
                    for (const v of variants) submitted.add(v);
                }
                if (submitted.size > 0) {
                    enriched = candidates.map(c => ({
                        ...c,
                        joining_submitted: submitted.has(normalizeName(c.candidate_name)),
                    }));
                }
            } catch {
                /* leave joining_submitted undefined */
            }

            setOrderModal(prev => ({ ...prev, loading: false, candidates: enriched }));
        } catch {
            setOrderModal(prev => ({ ...prev, loading: false, error: 'Failed to fetch candidates. Please try again.' }));
        }
    };

    const { data: headApproverProjects } = useFrappeGetDocList("Project Registration", {
        filters: [["head_approver", "=", currentUser ?? ""]],
        fields: ["name"],
        limit: 500,
    }, isHeadApprover && !!currentUser ? `project-registration-head-approver:${currentUser}` : null);

    // Funding Agency needs a lookup on Project Registration rows — project_type
    // resolution itself happens server-side (get_categorized_pending_task), so this call only
    // exists for that one column. `limit: 0`, same "fetch everything" idiom as `allFundingAgencies`.
    const { data: allProjectRegistrations } = useFrappeGetDocList("Project Registration", {
        fields: ["name", "project_no", "funding_agen"],
        limit: 0,
    }, "project-registration-all-for-funding-agency-lookup");

    // Funding Agency id -> display name, same bulk-map pattern used by ProjectsView.tsx's "My Projects" list
    const { data: allFundingAgencies } = useFrappeGetDocList("fundingagency_", {
        fields: ["name", "funding_agency_name"],
        limit: 0,
    } as any);

    const fundingAgencyNameMap = React.useMemo(() => {
        const map = new Map<string, string>();
        (allFundingAgencies ?? []).forEach((agency: any) => {
            if (agency.name && agency.funding_agency_name) {
                map.set(agency.name, agency.funding_agency_name);
            }
        });
        return map;
    }, [allFundingAgencies]);

    const allowedProjectNames = React.useMemo(() => {
        if (!isHeadApprover || !headApproverProjects) return null;
        return new Set(headApproverProjects.map((p: { name: string }) => p.name));
    }, [isHeadApprover, headApproverProjects]);

    // Fetch Leave Module names where pi matches current user (PI sees only their assigned leaves)
    const { data: piLeaveModules } = useFrappeGetDocList("Leave Module", {
        filters: [["pi", "=", currentUser ?? ""]],
        fields: ["name"],
        limit: 500,
    }, isPermanentEmployee && !!currentUser ? undefined : null);

    const allowedLeaveNames = React.useMemo(() => {
        if (!isPermanentEmployee || !piLeaveModules) return null;
        return new Set(piLeaveModules.map((l: { name: string }) => l.name));
    }, [isPermanentEmployee, piLeaveModules]);

    // prByName / prByNo: the whole PR row, keyed both ways, so a task can yield its project's
    // funding agency whichever form of project reference its row carries.
    const { prByName, prByNo } = React.useMemo(() => {
        const prByName = new Map<string, PRRow>();
        const prByNo = new Map<string, PRRow>();
        (allProjectRegistrations ?? []).forEach((p: PRRow) => {
            if (p.name) prByName.set(p.name, p);
            if (p.project_no) prByNo.set(p.project_no, p);
        });
        return { prByName, prByNo };
    }, [allProjectRegistrations]);

    /**
     * The Project Registration row behind a task. A Project Registration task *is* the row
     * (its id is the PR name); every other doctype points at it through the `project_no` the
     * server already resolved onto the row — a project_no for most, a PR docname for a few,
     * so both maps are tried. Overhead projects are hidden from non-owners, so this can
     * legitimately miss; callers fall back to "-".
     */
    const prRowForTask = React.useCallback((task: { id: string; doctype: string; projectNo: string }): PRRow | undefined => {
        if (task.doctype === "Project Registration") return prByName.get(task.id);
        if (!task.projectNo) return undefined;
        return prByNo.get(task.projectNo) ?? prByName.get(task.projectNo);
    }, [prByName, prByNo]);

    // Personalised modules; the on/off state is shared with the sidebar badge.
    // R&D Staff-only: other roles (head approver, HoS, ADO, …) see every pending task
    // regardless of this toggle or its persisted on/off state.
    const { myModuleNames, active: myModulesOnRaw, setEnabled: setMyModulesEnabled } = useMyModules(isStaffRnD);
    const myModulesOn = isStaffRnD && myModulesOnRaw;

    const { data, isLoading, error } = useFrappeGetCall<CategorizedPendingTaskResponse>(
        "rndopsapp.rndopsapp.doctype.module_registry.module_registry.get_categorized_pending_task",
        { page_name: "pending-task" }
    );

    const allTasks: FlattenedTask[] = React.useMemo(() => {
        if (!data?.message) return [];

        const buckets: [ProjectCategory, CategorizedTaskRow[]][] = [
            ['Research', data.message.research ?? []],
            ['Consultancy', data.message.consultancy ?? []],
            ['Others', data.message.others ?? []],
            ['Overhead', data.message.overhead ?? []],
        ];

        const tasks: FlattenedTask[] = [];
        buckets.forEach(([bucket_type, rows]) => rows.forEach((record) => {
            // Overhead funds (PDF/DPF/…) announce themselves in the project number, so the
            // task is moved into the Overhead tab whichever bucket the backend put it in.
            const project_type = withOverheadCategory(bucket_type, record.project_no);
            // HoS users: also include records from mod_vis=0 groups if status is "Pending HoS Approval"
            const shouldIncludeGroup = !!record.mod_vis || record.doctype === "Advance Settlement";
            const isHosPendingRecord = record.status === "Pending HoS Approval";
            // get_pending_task already scopes "Pending Head Approval" Project Registration rows
            // to exactly the named head_approver on the backend (module_registry.py) — trust that
            // directly rather than re-deriving it from the separate head-approver-projects fetch
            // below, which can disagree with the backend (stale cache, user-id vs email mismatch,
            // etc.) and would otherwise hide a record the backend already correctly scoped to this
            // user. A head approver's own assigned project is actionable regardless of mod_vis —
            // that role isn't meant to see the whole module, just the project(s) routed to them
            // (mirrors the HoS carve-out above).
            const isOwnHeadApprovalRecord = isHeadApprover && record.doctype === "Project Registration" && record.status === "Pending Head Approval";
            // Include if: normal group OR HoS user with a HoS-specific record OR the head approver's own project
            if (!shouldIncludeGroup && !(isHosRnd && isHosPendingRecord) && !isOwnHeadApprovalRecord) return;

            if (isHeadApprover && record.doctype === "Project Registration" && allowedProjectNames && !allowedProjectNames.has(record.name) && !(isHosRnd && isHosPendingRecord) && !isOwnHeadApprovalRecord) {
                return;
            }
            if (isPermanentEmployee && record.doctype === "Leave Module" && record.status === "Pending PI Approval" && allowedLeaveNames && !allowedLeaveNames.has(record.name)) {
                return;
            }
            // Disbursal of Consultancy is filed by the PI themselves (the doc `owner`
            // is the PI), so a record in "Pending PI Approval" is only actionable by
            // that specific PI — mod_vis makes the whole doctype group visible to
            // other roles (Dean/RnD staff/etc.) for its other workflow states, but
            // this particular status should never surface for anyone but its own PI.
            if (record.doctype === "Disbursal of Consultancy" && record.status === "Pending PI Approval" && record.owner !== currentUser) {
                return;
            }
            // Awaiting a specific PI: never listed on this page
            if (record.status === "Pending PI Approval" || record.status === "Pending Other PI") {
                return;
            }
            if (record.status === "Endorsement Approved") {
                return;
            }
            if (
                record.status === "Sanction Approved" &&
                record.doctype !== "Direct Purchase"
            ) {
                return;
            }
            // HoS users should not see Associate Dean tasks
            if (isHosRnd && !isAdoRnd && record.status === "Pending Associate Dean") {
                return;
            }
            // ADO users should not see HoS-only tasks
            if (isAdoRnd && !isHosRnd && record.status === "Pending HoS Approval") {
                return;
            }

            tasks.push({
                id: record.name,
                title: record.title,
                projectNo: record.project_no || "",
                status: record.status,
                creation: record.date,
                owner: record.owner,
                doctype: record.doctype,
                depositSlip: record.deposit_slip,
                ucType: record.uc_type,
                project_type,
                exemptFromMyModules: isOwnHeadApprovalRecord,
            });
        }));
        return tasks;
    }, [data, isHeadApprover, allowedProjectNames, isPermanentEmployee, allowedLeaveNames, isHosRnd, isAdoRnd, currentUser]);

    // Phase-2c: fetch project_no for PSD tasks, then resolve project title from Project Registration
    const [psdProjectNos, setPsdProjectNos] = React.useState<Map<string, string>>(new Map());
    const [psdProjectTitles, setPsdProjectTitles] = React.useState<Map<string, string>>(new Map());
    React.useEffect(() => {
        const psdIds = allTasks
            .filter(t => t.doctype === "Project Staff Details")
            .map(t => t.id);
        if (!psdIds.length) return;

        const params = new URLSearchParams({
            fields: JSON.stringify(["name", "project_no"]),
            filters: JSON.stringify([["name", "in", psdIds.join(",")]]),
            limit: String(psdIds.length),
        });

        fetch(`${FRAPPE_BASE_URL}/api/resource/Project%20Staff%20Details?${params}`, { credentials: "include" })
            .then(r => r.json())
            .then(async (result) => {
                const docs: any[] = result?.data ?? [];
                const noMap = new Map<string, string>();
                docs.forEach((rec: any) => { if (rec.project_no) noMap.set(rec.name, rec.project_no); });
                if (noMap.size > 0) setPsdProjectNos(new Map(noMap));

                // Resolve project titles from Project Registration using project_no values
                const projectNos = [...new Set(docs.map((r: any) => r.project_no).filter(Boolean))];
                if (!projectNos.length) return;

                const prParams = new URLSearchParams({
                    fields: JSON.stringify(["project_no", "project_title"]),
                    filters: JSON.stringify([["project_no", "in", projectNos.join(",")]]),
                    limit: String(projectNos.length),
                });
                const prRes = await fetch(`${FRAPPE_BASE_URL}/api/resource/Project%20Registration?${prParams}`, { credentials: "include" });
                const prResult = await prRes.json();
                const titleByNo = new Map<string, string>();
                (prResult?.data ?? []).forEach((pr: any) => {
                    if (pr.project_no && pr.project_title) titleByNo.set(pr.project_no, pr.project_title);
                });

                const titleMap = new Map<string, string>();
                docs.forEach((rec: any) => {
                    const title = rec.project_no ? titleByNo.get(rec.project_no) : undefined;
                    if (title) titleMap.set(rec.name, title);
                });
                if (titleMap.size > 0) setPsdProjectTitles(new Map(titleMap));
            })
            .catch(() => {});
    }, [allTasks]);

    // Phase-3: fetch director_signed_pdf for all doctypes that support Director Approval flow
    const DIRECTOR_PDF_DOCTYPES = ["Travel", "Indent General Form", "Selection Committee Report", "Indent Cum Sanction Sheet", "Disbursal of Honorarium"];
    const [directorPdfStatus, setDirectorPdfStatus] = React.useState<Map<string, boolean>>(new Map());
    React.useEffect(() => {
        const byDoctype = new Map<string, string[]>();
        allTasks
            .filter(t => t.status === "Pending Director Approval" && DIRECTOR_PDF_DOCTYPES.includes(t.doctype))
            .forEach(t => {
                if (!byDoctype.has(t.doctype)) byDoctype.set(t.doctype, []);
                byDoctype.get(t.doctype)!.push(t.id);
            });
        if (!byDoctype.size) return;

        const combined = new Map<string, boolean>();
        const fetches = Array.from(byDoctype.entries()).map(([doctype, ids]) => {
            const params = new URLSearchParams({
                fields: JSON.stringify(["name", "director_signed_pdf"]),
                filters: JSON.stringify([["name", "in", ids.join(",")]]),
                limit: String(ids.length),
            });
            return fetch(`${FRAPPE_BASE_URL}/api/resource/${encodeURIComponent(doctype)}?${params}`, { credentials: "include" })
                .then(r => r.json())
                .then(result => {
                    (result?.data ?? result?.message ?? []).forEach((rec: any) => {
                        combined.set(rec.name, !!rec.director_signed_pdf);
                    });
                })
                .catch(() => {});
        });
        Promise.all(fetches).then(() => setDirectorPdfStatus(new Map(combined)));
    }, [allTasks]);

    // Top Up Fellowship: Faculty Admission's signed PDF, uploaded while still Pending Staff Approval
    const [facultyPdfStatus, setFacultyPdfStatus] = React.useState<Map<string, boolean>>(new Map());
    React.useEffect(() => {
        const ids = allTasks
            .filter(t => t.status === "Pending Staff Approval" && t.doctype === "Top Up Fellowship")
            .map(t => t.id);
        if (!ids.length) return;
        const params = new URLSearchParams({
            fields: JSON.stringify(["name", "faculty_admission_pdf"]),
            filters: JSON.stringify([["name", "in", ids.join(",")]]),
            limit: String(ids.length),
        });
        fetch(`${FRAPPE_BASE_URL}/api/resource/Top%20Up%20Fellowship?${params}`, { credentials: "include" })
            .then(r => r.json())
            .then(result => {
                const m = new Map<string, boolean>();
                (result?.data ?? []).forEach((rec: any) => m.set(rec.name, !!String(rec.faculty_admission_pdf || "").trim()));
                setFacultyPdfStatus(m);
            })
            .catch(() => {});
    }, [allTasks]);

    const visibleTasks = React.useMemo(() =>
        allTasks.filter(task => !(task.project_type === 'Others' && HIDDEN_OTHERS_DOCTYPES.has(task.doctype))),
        [allTasks]);

    const tabCounts = React.useMemo(() => {
        const scoped = myModulesOn ? visibleTasks.filter(t => myModuleNames.includes(t.doctype) || t.exemptFromMyModules) : visibleTasks;
        return {
            Research: scoped.filter(t => t.project_type === 'Research').length,
            Consultancy: scoped.filter(t => t.project_type === 'Consultancy').length,
            Others: scoped.filter(t => t.project_type === 'Others').length,
            Overhead: scoped.filter(t => t.project_type === 'Overhead').length,
        };
    }, [visibleTasks, myModulesOn, myModuleNames]);

    // Module names scoped to current project type tab
    const moduleNames = React.useMemo(() => {
        const baseTasks = visibleTasks.filter(t => t.project_type === selectedProjectType && (!myModulesOn || myModuleNames.includes(t.doctype) || t.exemptFromMyModules));
        const uniqueModules = new Set(baseTasks.map(task => task.doctype));
        return Array.from(uniqueModules).sort();
    }, [visibleTasks, selectedProjectType, myModulesOn, myModuleNames]);

    const moduleCounts = React.useMemo(() => {
        const baseTasks = visibleTasks.filter(t => t.project_type === selectedProjectType && (!myModulesOn || myModuleNames.includes(t.doctype) || t.exemptFromMyModules));
        const counts: Record<string, number> = {};
        baseTasks.forEach(task => { counts[task.doctype] = (counts[task.doctype] ?? 0) + 1; });
        return counts;
    }, [visibleTasks, selectedProjectType, myModulesOn, myModuleNames]);

    const filteredTasks = React.useMemo(() => {
        let tasks = visibleTasks.filter(t => t.project_type === selectedProjectType);

        if (myModulesOn) {
            tasks = tasks.filter(task => myModuleNames.includes(task.doctype) || task.exemptFromMyModules);
        }
        if (selectedModule !== 'all') {
            tasks = tasks.filter(task => task.doctype === selectedModule);
        }
        if (searchQuery.trim()) {
            const q = searchQuery.toLowerCase().trim();
            tasks = tasks.filter(task => {
                const ownerUsername = task.owner?.split("@")[0]?.toLowerCase() ?? "";
                return (
                    task.title?.toLowerCase().includes(q) ||
                    task.id?.toLowerCase().includes(q) ||
                    task.projectNo?.toLowerCase().includes(q) ||
                    task.owner?.toLowerCase().includes(q) ||
                    ownerUsername.includes(q) ||
                    task.doctype?.toLowerCase().includes(q) ||
                    task.ucType?.toLowerCase().includes(q)
                );
            });
        }
        return tasks;
    }, [visibleTasks, selectedProjectType, selectedModule, searchQuery, myModulesOn, myModuleNames]);

    // Only UC Requests have a UC type, so the column is there when the list has one
    const showUcTypeColumn = filteredTasks.some(t => t.doctype === "UC Request");

    const totalPages = Math.ceil(filteredTasks.length / itemsPerPage);
    const indexOfLastTask = currentPage * itemsPerPage;
    const indexOfFirstTask = indexOfLastTask - itemsPerPage;
    const currentTasks = filteredTasks.slice(indexOfFirstTask, indexOfLastTask);

    // Cancellation request (if any) per visible row, keyed "doctype|id" — same lookup the
    // detail page's CancellationStatusBanner uses.
    const [cancellations, setCancellations] = React.useState<Map<string, { status: string; workflowState?: string }>>(new Map());
    const cancellationLookedUp = React.useRef<Set<string>>(new Set());
    React.useEffect(() => {
        const toFetch = currentTasks.filter(
            (t) => t.doctype !== "Cancellation Request" && !cancellationLookedUp.current.has(`${t.doctype}|${t.id}`),
        );
        if (!toFetch.length) return;
        toFetch.forEach((t) => cancellationLookedUp.current.add(`${t.doctype}|${t.id}`));

        Promise.all(
            toFetch.map(async (t) => {
                try {
                    const params = new URLSearchParams({ reference_doctype: t.doctype, reference_name: t.id });
                    const res = await fetch(
                        `${FRAPPE_BASE_URL}/api/method/rndopsapp.rndopsapp.cancellation_api.get_cancellation_status?${params}`,
                        { credentials: "include" },
                    ).then((r) => r.json());
                    const list: { status?: string; workflow_state?: string }[] = res?.message?.cancellation_requests || [];
                    const req = list.find((r) => (r.status || "").toLowerCase() === "pending") || list[0];
                    return req ? ([`${t.doctype}|${t.id}`, { status: (req.status || "Pending").trim(), workflowState: req.workflow_state }] as const) : null;
                } catch {
                    return null;
                }
            }),
        ).then((entries) => {
            const found = entries.filter((e): e is NonNullable<typeof e> => !!e);
            if (found.length) setCancellations((prev) => new Map([...prev, ...found]));
        });
    }, [currentTasks]);

    const handlePageChange = (pageNumber: number) => setCurrentPage(pageNumber);

    const handleProjectTypeChange = (tab: ProjectTypeTab) => {
        setSearchParams(prev => { prev.set('type', tab); prev.delete('module'); prev.delete('q'); return prev; });
        setCurrentPage(1);
    };

    const handleModuleChange = (module: string) => {
        setSearchParams(prev => { module === 'all' ? prev.delete('module') : prev.set('module', module); return prev; });
        setCurrentPage(1);
    };

    const handleMyModulesToggle = () => {
        setMyModulesEnabled(!myModulesOn);
        setSearchParams(prev => { prev.delete('module'); return prev; });
        setCurrentPage(1);
    };

    const handleSearchChange = (e: React.ChangeEvent<HTMLInputElement>) => {
        setSearchParams(prev => { e.target.value ? prev.set('q', e.target.value) : prev.delete('q'); return prev; });
        setCurrentPage(1);
    };

    const handleClearSearch = () => {
        setSearchParams(prev => { prev.delete('q'); return prev; });
        searchInputRef.current?.focus();
    };

    const getStatusBadge = (status: string) => {
        const s = status?.toLowerCase();
        let style = "bg-[var(--psd-review-bg)] text-[#B26A00] border-[var(--psd-review)]/40 dark:text-amber-300";
        if (["pending", "under review", "approval pending"].some(t => s?.includes(t))) {
            style = "bg-[var(--psd-review-bg)] text-[#B26A00] border-[var(--psd-review)]/40 dark:text-amber-300";
        } else if (s?.includes("approved")) {
            style = "bg-[var(--psd-approved-bg)] text-[#0A8A60] border-[var(--psd-approved)]/40 dark:text-emerald-300";
        } else if (s?.includes("draft")) {
            style = "bg-[var(--psd-bg)] text-[var(--psd-body)] border-[var(--psd-border)]";
        } else if (s?.includes("rejected")) {
            style = "bg-[var(--psd-returned-bg)] text-[#C02B3D] border-[var(--psd-returned)]/40 dark:text-rose-300";
        }
        return cn("inline-flex items-center rounded-full border px-2.5 py-0.5 text-[10.5px] font-bold", style);
    };

    const getPageNumbers = () => {
        const pages: (number | string)[] = [];
        const maxButtons = 3;
        if (totalPages <= maxButtons) {
            for (let i = 1; i <= totalPages; i++) pages.push(i);
        } else {
            if (currentPage <= 3) {
                pages.push(1, 2, 3, '...', totalPages);
            } else if (currentPage >= totalPages - 2) {
                pages.push(1, '...', totalPages - 2, totalPages - 1, totalPages);
            } else {
                pages.push(1, '...', currentPage - 1, currentPage, currentPage + 1, '...', totalPages);
            }
        }
        return pages;
    };

    if (error) {
        return (
            <div className="psd-root flex h-screen items-center justify-center">
                <FrappeCard className="p-12 text-center max-w-md w-full">
                    <div className="w-12 h-12 bg-[var(--psd-returned-bg)] rounded-full flex items-center justify-center mx-auto mb-4">
                        <FaExclamationCircle className="h-6 w-6 text-[var(--psd-returned)]" />
                    </div>
                    <h2 className="text-[17px] font-bold text-[var(--psd-heading)] mb-2">Unable to Load Tasks</h2>
                    <p className="text-[var(--psd-body)]">{error.message}</p>
                    <FrappeButton onClick={() => window.location.reload()} variant="outline" className="mt-6">
                        Retry
                    </FrappeButton>
                </FrappeCard>
            </div>
        );
    }

    return (
        <>
        <div className="psd-root min-h-screen font-sans">
            <GlobalLoader isLoading={isLoading} />

            <main className="flex-1 px-0 pt-0 pb-4 w-full space-y-2.5">
                {/* Header */}
                <header className="psd-hero relative flex items-center justify-between gap-3 overflow-hidden rounded-lg border-[2.5px] border-transparent [background:linear-gradient(var(--psd-surface),var(--psd-surface))_padding-box,linear-gradient(135deg,#6842D9,#4775E8,#0DA875,#F59E0B,#F47721)_border-box] px-3 py-2">
                    <div className="relative z-10 flex min-w-0 items-center gap-2.5">
                        <button
                            onClick={() => navigate(-1)}
                            className="psd-focus grid size-8 shrink-0 place-items-center rounded-lg border border-[var(--psd-border)] bg-[var(--psd-surface)] text-[var(--psd-body)] transition-colors hover:border-[var(--psd-primary)] hover:text-[var(--psd-primary)]"
                            aria-label="Back to dashboard"
                        >
                            <FaArrowLeft className="h-3.5 w-3.5" />
                        </button>
                        <div className="grid size-[30px] shrink-0 place-items-center rounded-lg bg-gradient-to-br from-[#6842D9] to-[#4775E8] text-white shadow-sm">
                            <ActivityIcon className="size-4" strokeWidth={1.8} />
                        </div>
                        <div className="min-w-0">
                            <div className="text-[10px] font-bold uppercase leading-none tracking-[0.16em] text-[var(--psd-body)]">Approvals</div>
                            <h1 className="mt-0.5 text-[16px] font-bold leading-tight tracking-[-0.01em] text-[var(--psd-heading)]">Pending Tasks</h1>
                        </div>
                    </div>
                    <p className="relative z-10 hidden text-xs text-[var(--psd-body)] md:block">Manage and track pending approvals.</p>
                </header>

                {isLoading && (
                    <div role="status" aria-live="polite" className="space-y-1">
                        <div className="psd-loadbar" />
                        <p className="text-[11.5px] font-semibold text-[var(--psd-body)]">Fetching pending tasks…</p>
                    </div>
                )}

                {/* Info banner */}
                <div className="psd-card flex items-center gap-2.5 !rounded-xl border-l-[3px] !border-l-[var(--psd-info)] px-3 py-1.5">
                    <div className="flex size-7 shrink-0 items-center justify-center rounded-lg bg-[var(--psd-info-bg)] text-[var(--psd-info)]">
                        <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" strokeWidth={2} stroke="currentColor">
                            <path strokeLinecap="round" strokeLinejoin="round" d="m11.25 11.25.041-.02a.75.75 0 0 1 1.063.852l-.708 2.836a.75.75 0 0 0 1.063.853l.041-.021M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0Zm-9-3.75h.008v.008H12V8.25Z" />
                        </svg>
                    </div>
                    <p className="text-[12px] leading-snug text-[var(--psd-body)]">
                        <b className="font-bold text-[var(--psd-heading)]">All form processing must be done from this page.</b>{" "}
                        Approvals, forwarding, and all workflow actions are only available here in Pending Tasks. Open a task and use the action buttons to process it.
                    </p>
                </div>

                {/* Project Type Filter */}
                <div className="psd-card !rounded-xl px-3 py-2">
                    <div className="mb-1.5 text-[10px] font-bold uppercase tracking-[0.14em] text-[var(--psd-body)]">
                        Project Type
                    </div>
                    <div className="flex items-center gap-2 overflow-x-auto">
                        {PROJECT_TYPE_TABS.map((tab) => {
                            const active = selectedProjectType === tab;
                            const tabColors: Record<string, string> = {
                                Research: active ? 'bg-[#6842D9] border-[#6842D9] text-white shadow-sm' : 'border-[#6842D9]/35 bg-[#6842D9]/8 text-[#5632C5] hover:bg-[#6842D9]/15 dark:text-[#C9B8FA]',
                                Consultancy: active ? 'bg-[#0DA875] border-[#0DA875] text-white shadow-sm' : 'border-[#0DA875]/35 bg-[#0DA875]/8 text-[#0A8A60] hover:bg-[#0DA875]/15 dark:text-[#7BE0BC]',
                                Others: active ? 'bg-[#64748B] border-[#64748B] text-white shadow-sm' : 'border-[var(--psd-border)] bg-[var(--psd-surface)] text-[var(--psd-body)] hover:bg-[var(--psd-bg)]',
                                Overhead: active ? 'bg-[#F47721] border-[#F47721] text-white shadow-sm' : 'border-[#F47721]/35 bg-[#F47721]/8 text-[#C2570C] hover:bg-[#F47721]/15 dark:text-[#FDBA8C]',
                            };
                            const badgeColors: Record<string, string> = {
                                Research: active ? 'bg-white/25 text-white' : 'bg-white/80 text-[#6842D9] dark:bg-[#18181B]/50',
                                Consultancy: active ? 'bg-white/25 text-white' : 'bg-white/80 text-[#0A8A60] dark:bg-[#18181B]/50',
                                Others: active ? 'bg-white/25 text-white' : 'bg-[var(--psd-bg)] text-[var(--psd-body)]',
                                Overhead: active ? 'bg-white/25 text-white' : 'bg-white/80 text-[#C2570C] dark:bg-[#18181B]/50',
                            };
                            return (
                                <button
                                    key={tab}
                                    onClick={() => handleProjectTypeChange(tab)}
                                    className={cn(
                                        "flex h-8 flex-shrink-0 items-center gap-2 rounded-full border px-3 text-[11px] font-bold uppercase tracking-wide transition-all duration-150",
                                        tabColors[tab]
                                    )}
                                >
                                    {projectTypeTabLabel(tab, roles)}
                                    <span className={cn("rounded-full px-2 py-0.5 text-[10.5px] font-bold leading-none", badgeColors[tab])}>
                                        {tabCounts[tab]}
                                    </span>
                                </button>
                            );
                        })}
                    </div>
                </div>

                {/* Filter Section */}
                <div className="psd-card flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 !rounded-xl px-3 py-2">
                    <div className="flex items-center gap-3">
                        <ModuleFilterSelect
                            value={selectedModule}
                            onChange={handleModuleChange}
                            modules={moduleNames}
                            counts={moduleCounts}
                            totalCount={visibleTasks.filter(t => t.project_type === selectedProjectType && (!myModulesOn || myModuleNames.includes(t.doctype) || t.exemptFromMyModules)).length}
                            allValue="all"
                        />

                        {isStaffRnD && myModuleNames.length > 0 && (
                            <button
                                type="button"
                                role="switch"
                                onClick={handleMyModulesToggle}
                                aria-checked={myModulesOn}
                                title={myModulesOn ? "Showing only your usual modules. Click to turn off" : "Click to show only your usual modules"}
                                className="flex h-10 items-center gap-2 rounded-lg border border-[var(--psd-border)] bg-[var(--psd-surface)] px-3 text-[13px] font-semibold text-[var(--psd-body)] transition-colors hover:border-[var(--psd-primary)]/50"
                            >
                                <span>My Modules</span>
                                <span className={`relative inline-flex h-5 w-9 flex-shrink-0 items-center rounded-full transition-colors ${myModulesOn ? 'bg-[var(--psd-primary)]' : 'bg-zinc-300 dark:bg-zinc-600'}`}>
                                    <span className={`inline-block h-4 w-4 rounded-full bg-white shadow transition-transform ${myModulesOn ? 'translate-x-[18px]' : 'translate-x-0.5'}`} />
                                </span>
                                <span className={`w-6 text-[11px] font-bold ${myModulesOn ? 'text-[var(--psd-primary)]' : 'text-[var(--psd-muted)]'}`}>{myModulesOn ? 'ON' : 'OFF'}</span>
                            </button>
                        )}

                        {selectedModule !== 'all' && (
                            <>
                                <div className="h-6 w-px bg-[var(--psd-border)]" />
                                <div className="flex items-center gap-1.5">
                                    <span className="rounded-full bg-[var(--psd-primary-light)] px-2.5 py-0.5 text-[12px] font-bold text-[var(--psd-primary)]">{selectedModule}</span>
                                    <button
                                        onClick={() => handleModuleChange('all')}
                                        className="ml-1 rounded-full p-0.5 text-[var(--psd-muted)] transition-colors hover:bg-[var(--psd-returned-bg)] hover:text-[var(--psd-returned)]"
                                        title="Clear filter"
                                    >
                                        <svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><path d="M18 6 6 18" /><path d="m6 6 12 12" /></svg>
                                    </button>
                                </div>
                            </>
                        )}
                    </div>

                    <div className="flex items-center gap-3">
                        <div className="relative">
                            <span className="absolute left-3 top-1/2 -translate-y-1/2 text-[var(--psd-muted)] pointer-events-none">
                                <svg xmlns="http://www.w3.org/2000/svg" width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><circle cx="11" cy="11" r="8" /><path d="m21 21-4.3-4.3" /></svg>
                            </span>
                            <input
                                ref={searchInputRef}
                                type="text"
                                id="task-search"
                                placeholder="Search by title, project no., owner…"
                                value={searchQuery}
                                onChange={handleSearchChange}
                                className="h-9 w-56 rounded-lg border border-[var(--psd-border)] bg-[var(--psd-surface)] pl-9 pr-9 text-[13px] text-[var(--psd-heading)] placeholder:text-[var(--psd-muted)] transition-all focus:border-[var(--psd-primary)] focus:outline-none focus:ring-[3px] focus:ring-[var(--psd-primary)]/15"
                            />
                            {searchQuery && (
                                <button
                                    onClick={handleClearSearch}
                                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[var(--psd-muted)] hover:text-[var(--psd-heading)] transition-colors"
                                    title="Clear search"
                                >
                                    <svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><path d="M18 6 6 18" /><path d="m6 6 12 12" /></svg>
                                </button>
                            )}
                        </div>
                        <div className="flex items-center gap-2 border-r border-[var(--psd-border)] pr-3 mr-1">
                            <span className="hidden whitespace-nowrap text-[12px] font-semibold text-[var(--psd-body)] sm:inline">Rows:</span>
                            <div className="w-[72px]">
                                <FormSelect
                                    compact
                                    value={String(itemsPerPage)}
                                    onChange={(e) => {
                                        setItemsPerPage(Number(e.target.value));
                                        setCurrentPage(1);
                                    }}
                                >
                                    <option value="5">5</option>
                                    <option value="10">10</option>
                                    <option value="20">20</option>
                                    <option value="50">50</option>
                                </FormSelect>
                            </div>
                        </div>
                        <div className="whitespace-nowrap text-[12px] font-medium text-[var(--psd-body)]">
                            Showing <span className="font-bold text-[var(--psd-heading)]">{filteredTasks.length}</span> tasks
                        </div>
                    </div>
                </div>

                {/* Table */}
                <FrappeCard className="overflow-hidden p-0">
                    <div className="overflow-x-auto">
                        <table className="w-full">
                            <thead className="bg-[#DCE6CD] dark:bg-[#34402B]">
                                <tr>
                                    <th className="px-3 py-2 text-left text-[10.5px] font-bold text-[#33441F] dark:text-[#D5E2C2] uppercase tracking-wider border-r border-[#9DAE85]/50 dark:border-[#5C6D4D]">Status</th>
                                    <th className="px-3 py-2 text-left text-[10.5px] font-bold text-[#33441F] dark:text-[#D5E2C2] uppercase tracking-wider border-r border-[#9DAE85]/50 dark:border-[#5C6D4D]">Module</th>
                                    {showUcTypeColumn && (
                                        <th className="px-3 py-2 text-left text-[10.5px] font-bold text-[#33441F] dark:text-[#D5E2C2] uppercase tracking-wider border-r border-[#9DAE85]/50 dark:border-[#5C6D4D]">UC Type</th>
                                    )}
                                    <th className="px-3 py-2 text-left text-[10.5px] font-bold text-[#33441F] dark:text-[#D5E2C2] uppercase tracking-wider border-r border-[#9DAE85]/50 dark:border-[#5C6D4D]">Title/Document ID</th>
                                    {showFundingAgencyColumn && (
                                        <th className="px-3 py-2 text-left text-[10.5px] font-bold text-[#33441F] dark:text-[#D5E2C2] uppercase tracking-wider border-r border-[#9DAE85]/50 dark:border-[#5C6D4D]">Funding Agency</th>
                                    )}
                                    <th className="px-3 py-2 text-left text-[10.5px] font-bold text-[#33441F] dark:text-[#D5E2C2] uppercase tracking-wider border-r border-[#9DAE85]/50 dark:border-[#5C6D4D]">Project No.</th>
                                    <th className="px-3 py-2 text-left text-[10.5px] font-bold text-[#33441F] dark:text-[#D5E2C2] uppercase tracking-wider border-r border-[#9DAE85]/50 dark:border-[#5C6D4D]">Date</th>
                                    <th className="px-3 py-2 text-left text-[10.5px] font-bold text-[#33441F] dark:text-[#D5E2C2] uppercase tracking-wider border-r border-[#9DAE85]/50 dark:border-[#5C6D4D]">Owner</th>
                                    <th className="px-3 py-2 text-end text-[10.5px] font-bold text-[#33441F] dark:text-[#D5E2C2] uppercase tracking-wider">Action</th>
                                </tr>
                            </thead>
                            <tbody className="divide-y divide-[var(--psd-border)] bg-[var(--psd-surface)] text-xs">
                                {currentTasks.length > 0 ? (
                                    currentTasks.map((task) => (
                                        <tr key={task.id} className="group transition-colors hover:bg-[var(--psd-primary-light)]/40">
                                            <td className="px-3 py-2 align-middle">
                                                <span className={getStatusBadge(task.status)}>
                                                    {task.status}
                                                </span>
                                                {(() => {
                                                    const c = cancellations.get(`${task.doctype}|${task.id}`);
                                                    if (!c) return null;
                                                    const approved = /approved/i.test(c.status);
                                                    const rejected = /rejected|declined/i.test(c.status);
                                                    const label = approved ? "Cancelled" : rejected ? "Cancellation Rejected" : "Cancellation Pending";
                                                    const who = !approved && !rejected ? awaitingLabel(c.workflowState) : null;
                                                    return (
                                                        <span className={`mt-1.5 flex items-center gap-1 text-[9px] font-bold uppercase tracking-wide ${rejected ? "text-zinc-500 dark:text-zinc-400" : "text-red-600 dark:text-red-400"}`}>
                                                            <span className={`inline-block w-1.5 h-1.5 rounded-full ${rejected ? "bg-zinc-400" : "bg-red-500"}`} />
                                                            {label}{who ? ` · with ${who}` : ""}
                                                        </span>
                                                    );
                                                })()}
                                                {task.status === "Pending Director Approval" &&
                                                    DIRECTOR_PDF_DOCTYPES.includes(task.doctype) &&
                                                    directorPdfStatus.get(task.id) && (
                                                    <span className="mt-1.5 flex items-center gap-1 text-[9px] font-bold text-emerald-600 dark:text-emerald-400 uppercase tracking-wide">
                                                        <span className="inline-block w-1.5 h-1.5 rounded-full bg-emerald-500" />
                                                        Director Approval Uploaded
                                                    </span>
                                                )}
                                                {task.status === "Pending Staff Approval" &&
                                                    task.doctype === "Top Up Fellowship" &&
                                                    facultyPdfStatus.get(task.id) && (
                                                    <span className="mt-1.5 flex items-center gap-1 text-[9px] font-bold text-emerald-600 dark:text-emerald-400 uppercase tracking-wide">
                                                        <span className="inline-block w-1.5 h-1.5 rounded-full bg-emerald-500" />
                                                        Faculty Admission Uploaded
                                                    </span>
                                                )}
                                            </td>
                                            <td className="px-3 py-2 align-middle text-[var(--psd-heading)] font-semibold">
                                                {task.doctype}
                                            </td>
                                            {showUcTypeColumn && (
                                                <td className="whitespace-nowrap px-3 py-2 align-middle font-semibold text-[var(--psd-heading)]">
                                                    {task.ucType || "-"}
                                                </td>
                                            )}
                                            <td className="px-3 py-2 align-middle font-semibold text-[var(--psd-heading)]">
                                                <button
                                                    className="text-left hover:text-[var(--psd-primary)] transition-colors flex items-center gap-1.5 group/title"
                                                    onClick={() => setSelectedTask({ doctype: task.doctype, docname: task.id, title: task.title })}
                                                    title="Click to preview activity log"
                                                >
                                                    {(() => {
                                                        const display = psdProjectTitles.get(task.id) || task.title;
                                                        return display.length > 40 ? `${display.substring(0, 40)}...` : display;
                                                    })()}
                                                    <ActivityIcon className="w-3.5 h-3.5 opacity-0 group-hover/title:opacity-100 text-[var(--psd-primary)] flex-shrink-0 transition-opacity" />
                                                </button>
                                            </td>
                                            {showFundingAgencyColumn && (
                                                <td className="px-3 py-2 align-middle text-[var(--psd-body)]">
                                                    {(() => {
                                                        // Resolved through the task's own project, so this works for
                                                        // every application form, not just Project Registration.
                                                        const fundingAgen = prRowForTask(task)?.funding_agen;
                                                        if (!fundingAgen) return "-";
                                                        return fundingAgencyNameMap.get(fundingAgen) || fundingAgen;
                                                    })()}
                                                </td>
                                            )}
                                            <td className="px-3 py-2 align-middle font-mono text-[var(--psd-body)] text-xs">
                                                {task.doctype === "Fund Received" ? (
                                                    <div className="flex flex-col gap-0.5">
                                                        <span>{task.projectNo || "-"}</span>
                                                        {task.depositSlip && (
                                                            <span className="text-[10px] text-[var(--psd-accent)] font-semibold">
                                                                Deposit: {task.depositSlip}
                                                            </span>
                                                        )}
                                                    </div>
                                                ) : (
                                                    psdProjectNos.get(task.id) || task.projectNo || task.id
                                                )}
                                            </td>
                                            <td className="px-3 py-2 align-middle text-[var(--psd-body)]">
                                                {task.creation ? new Date(task.creation).toLocaleDateString("en-US", { year: "numeric", month: "short", day: "numeric" }) : "-"}
                                            </td>
                                            <td className="px-3 py-2 align-middle text-[var(--psd-body)]">
                                                <div className="flex items-center gap-2">
                                                    <div className="flex h-6 w-6 items-center justify-center rounded-full bg-[var(--psd-primary-light)] text-xs font-bold text-[var(--psd-primary)]">
                                                        {task.owner.charAt(0).toUpperCase()}
                                                    </div>
                                                    <span className="truncate max-w-[100px]">{task.owner}</span>
                                                </div>
                                            </td>
                                            <td className="px-3 py-2 align-middle text-right">
                                                <div className="flex items-center justify-end gap-2">
                                                    <FrappeButton
                                                        variant="primary"
                                                        onClick={() => {
                                                            navigate(getPendingTaskRoute(task.doctype, task.id));
                                                        }}
                                                        className="!px-3 !py-1 text-xs"
                                                    >
                                                        View
                                                    </FrappeButton>
                                                    {isStaffRnD &&
                                                        task.doctype === "Project Staff Extension" &&
                                                        task.status === "Approved" && (
                                                        <FrappeButton
                                                            variant="action"
                                                            onClick={() => navigate(`/project-staff-extension/order/${encodeURIComponent(task.id)}`)}
                                                            className="!px-3 !py-1 text-xs"
                                                        >
                                                            Generate Ext Order
                                                        </FrappeButton>
                                                    )}
                                                    {isStaffRnD &&
                                                        task.doctype === "Selection Committee Report" &&
                                                        task.status === "Approved" && (
                                                        <FrappeButton
                                                            variant="action"
                                                            onClick={() => handleOrderClick(task.id)}
                                                            className="!px-3 !py-1 text-xs"
                                                        >
                                                            More
                                                        </FrappeButton>
                                                    )}
                                                </div>
                                            </td>
                                        </tr>
                                    ))
                                ) : (
                                    <tr>
                                        <td colSpan={7 + Number(showFundingAgencyColumn) + Number(showUcTypeColumn)} className="p-12 text-center text-[var(--psd-body)]">
                                            No pending tasks found matching your criteria.
                                        </td>
                                    </tr>
                                )}
                            </tbody>
                        </table>
                    </div>

                    {filteredTasks.length > 0 && (
                        <div className="flex items-center justify-between border-t border-[var(--psd-border)] bg-[var(--psd-bg)] px-4 py-2">
                            <div className="text-[12px] text-[var(--psd-body)]">
                                Showing <span className="font-bold text-[var(--psd-heading)]">{indexOfFirstTask + 1}</span> to <span className="font-bold text-[var(--psd-heading)]">{Math.min(indexOfLastTask, filteredTasks.length)}</span> of {filteredTasks.length} entries
                            </div>
                            <div className="flex gap-1">
                                <FrappeButton
                                    onClick={() => handlePageChange(currentPage - 1)}
                                    disabled={currentPage === 1}
                                    variant="outline"
                                    className="px-3"
                                >
                                    Previous
                                </FrappeButton>
                                {getPageNumbers().map((page, index) => (
                                    <button
                                        key={index}
                                        onClick={() => typeof page === 'number' && handlePageChange(page)}
                                        disabled={typeof page !== 'number'}
                                        className={cn(
                                            "flex h-8 w-8 items-center justify-center rounded-lg text-[12px] font-semibold transition-colors",
                                            page === currentPage
                                                ? "bg-[var(--psd-primary)] text-white shadow-sm"
                                                : "text-[var(--psd-body)] hover:bg-[var(--psd-primary-light)]",
                                            typeof page !== 'number' && "cursor-default hover:bg-transparent"
                                        )}
                                    >
                                        {page}
                                    </button>
                                ))}
                                <FrappeButton
                                    onClick={() => handlePageChange(currentPage + 1)}
                                    disabled={currentPage === totalPages}
                                    variant="outline"
                                    className="px-3"
                                >
                                    Next
                                </FrappeButton>
                            </div>
                        </div>
                    )}
                </FrappeCard>
            </main>
        </div>

        {/* Order Modal — Candidates from Approved SCR */}
        {orderModal.open && (
            <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-sm">
                <div className="bg-white dark:bg-zinc-900 rounded-xl shadow-xl border border-zinc-200 dark:border-zinc-700 w-full max-w-4xl mx-4">
                    {/* Header */}
                    <div className="flex items-center justify-between px-6 py-4 border-b border-zinc-200 dark:border-zinc-700">
                        <div>
                            <h2 className="text-base font-bold text-zinc-900 dark:text-zinc-100">Candidates</h2>
                            <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5">
                                {orderModal.scrName}
                            </p>
                        </div>
                        <button
                            onClick={() => setOrderModal(prev => ({ ...prev, open: false }))}
                            className="text-zinc-400 hover:text-zinc-700 dark:hover:text-zinc-200 transition-colors p-1 rounded-md hover:bg-zinc-100 dark:hover:bg-zinc-800"
                        >
                            <svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><path d="M18 6 6 18"/><path d="m6 6 12 12"/></svg>
                        </button>
                    </div>

                    {/* Body */}
                    <div className="px-6 py-4 space-y-3 max-h-[60vh] overflow-y-auto">
                        {orderModal.loading ? (
                            <div className="flex flex-col items-center gap-2 py-8 text-zinc-400">
                                <div className="w-5 h-5 border-2 border-zinc-300 border-t-zinc-600 rounded-full animate-spin" />
                                <p className="text-sm">Loading candidates...</p>
                            </div>
                        ) : orderModal.error ? (
                            <p className="text-sm text-red-500 text-center py-8">{orderModal.error}</p>
                        ) : orderModal.candidates.length === 0 ? (
                            <p className="text-sm text-zinc-500 text-center py-8">No recommended candidates found.</p>
                        ) : (
                            orderModal.candidates.map((candidate, idx) => (
                                <div
                                    key={candidate.name || idx}
                                    className="flex items-center justify-between gap-4 p-4 rounded-lg border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-800"
                                >
                                    <div className="min-w-0 flex-1 space-y-0.5">
                                        <p className="text-sm font-semibold text-zinc-900 dark:text-zinc-100 truncate">
                                            {candidate.candidate_name}
                                        </p>
                                        {candidate.application_id && (
                                            <p className="text-xs text-zinc-500 dark:text-zinc-400">App ID: {candidate.application_id}</p>
                                        )}
                                        {candidate.category && (
                                            <p className="text-xs text-zinc-500 dark:text-zinc-400">Category: {candidate.category}</p>
                                        )}
                                        {candidate.wl_number && (
                                            <p className="text-xs text-zinc-500 dark:text-zinc-400">WL No: {candidate.wl_number}</p>
                                        )}
                                        {candidate.appointment_order_number && (
                                            <p className="text-xs text-zinc-500 dark:text-zinc-400">Order No: {candidate.appointment_order_number}</p>
                                        )}
                                        {candidate.medical_report_number && (
                                            <p className="text-xs text-zinc-500 dark:text-zinc-400">Medical Report: {candidate.medical_report_number}</p>
                                        )}
                                        {candidate.joining_report_number && (
                                            <p className="text-xs text-zinc-500 dark:text-zinc-400">Joining Report: {candidate.joining_report_number}</p>
                                        )}
                                        <span className="inline-block mt-1 px-2 py-0.5 rounded text-[10px] font-bold border bg-emerald-50 text-emerald-700 border-emerald-200">
                                            {candidate.selection_status}
                                        </span>
                                    </div>
                                    {(() => {
                                        const wf = getCandidateWorkflow(candidate);
                                        const qs = `scr=${orderModal.scrName}&candidate_id=${candidate.candidate_id}&application_id=${candidate.application_id}`;
                                        return (
                                            <div className="flex items-center gap-2 flex-shrink-0">
                                                <WorkflowButton
                                                    state={wf.appOrder}
                                                    label="App Order"
                                                    onClick={() => navigate(`/appointment-order?${qs}`)}
                                                />
                                                <WorkflowButton
                                                    state={wf.medReport}
                                                    label="Med Report"
                                                    onClick={() => navigate(`/medical-report?${qs}`)}
                                                    title={wf.medReport === 'disabled' ? 'Save the Appointment Order number first' : undefined}
                                                />
                                                <WorkflowButton
                                                    state={wf.join}
                                                    label={wf.join === 'completed' ? 'Joined' : 'Join'}
                                                    onClick={() => navigate(`/project-staff-joining?${qs}`)}
                                                    title={wf.join === 'disabled' ? 'Save the Appointment Order number first' : undefined}
                                                />
                                                <WorkflowButton
                                                    state={wf.joiningReport}
                                                    label="Joining Report"
                                                    onClick={() => navigate(`/joining-report?${qs}`)}
                                                    title={wf.joiningReport === 'disabled' ? 'Save & submit the Joining form first' : undefined}
                                                />
                                            </div>
                                        );
                                    })()}
                                </div>
                            ))
                        )}
                    </div>
                </div>
            </div>
        )}

        {/* Activity Log Peek Panel */}
        {selectedTask && (
            <div
                className="psd-root fixed inset-0 z-40 !bg-transparent"
                onClick={() => setSelectedTask(null)}
            >
                <div
                    className="absolute right-0 top-0 h-full w-full max-w-sm bg-white dark:bg-zinc-900 border-l border-zinc-200 dark:border-zinc-800 shadow-2xl flex flex-col"
                    onClick={(e) => e.stopPropagation()}
                >
                    {/* Panel header */}
                    <div className="flex items-center justify-between px-5 py-4 border-b border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-800/50">
                        <div className="min-w-0">
                            <p className="text-xs font-semibold text-zinc-500 dark:text-zinc-400 uppercase tracking-wider mb-0.5">
                                {selectedTask.doctype}
                            </p>
                            <p className="text-sm font-bold text-zinc-900 dark:text-zinc-100 truncate">
                                {selectedTask.title}
                            </p>
                            <p className="text-xs font-mono text-zinc-400 dark:text-zinc-500 truncate">
                                {selectedTask.docname}
                            </p>
                        </div>
                        <button
                            onClick={() => setSelectedTask(null)}
                            className="ml-3 p-1.5 rounded-lg hover:bg-zinc-200 dark:hover:bg-zinc-700 text-zinc-500 hover:text-zinc-800 dark:hover:text-zinc-200 transition-colors flex-shrink-0"
                            aria-label="Close panel"
                        >
                            <XIcon className="w-4 h-4" />
                        </button>
                    </div>

                    {/* Activity log */}
                    <div className="flex-1 overflow-y-auto p-5">
                        <ActivityLog
                            doctype={selectedTask.doctype}
                            docname={selectedTask.docname}
                            maxHeight="100%"
                        />
                    </div>

                    {/* Footer: View Full Details */}
                    <div className="px-5 py-4 border-t border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-800/50">
                        <button
                            onClick={() => {
                                setSelectedTask(null);
                                if (selectedTask.doctype === "Project Staff Details") {
                                    navigate(`/project-staff-joining?docname=${encodeURIComponent(selectedTask.docname)}`);
                                } else if (selectedTask.doctype === "Project Staff Resignation") {
                                    navigate(`/project-staff-resignation?edit=${encodeURIComponent(selectedTask.docname)}`);
                                } else if (selectedTask.doctype === "Project Staff Extension") {
                                    navigate(`/project-staff-extension?edit=${encodeURIComponent(selectedTask.docname)}`);
                                } else if (selectedTask.doctype === "Proforma_Invoice") {
                                    navigate(`/proforma-invoice/${selectedTask.docname}`);
                                } else if (selectedTask.doctype === "Miscellaneous Commit") {
                                    navigate(`/miscellaneous-commit/${selectedTask.docname}`);
                                } else if (selectedTask.doctype === "Loan Request") {
                                    navigate(`/loan-request/${selectedTask.docname}`);
                                } else if (selectedTask.doctype === "UC Request") {
                                    navigate(`/uc-request/${selectedTask.docname}`);
                                } else if (selectedTask.doctype === "Loan Settlement") {
                                    navigate(`/loan-settlement/${selectedTask.docname}`);
                                } else if (selectedTask.doctype === "Acc Head to Head Fund Transfer") {
                                    navigate(`/head-to-head-transfer/${selectedTask.docname}`);
                                } else {
                                    navigate(`/pending-tasks/${encodeURIComponent(selectedTask.doctype)}/${selectedTask.docname}`);
                                }
                            }}
                            className="w-full py-2.5 px-4 bg-[#D97757] text-white text-sm font-bold rounded-lg hover:bg-[#c66a4e] transition-colors"
                        >
                            View Full Details →
                        </button>
                    </div>
                </div>
            </div>
        )}
        </>
    );
};

export default PendingTask;
