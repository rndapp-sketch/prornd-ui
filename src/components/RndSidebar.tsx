
import { safeStorage } from "@/lib/safeStorage";
import { UC_REQUEST_ENABLED } from "@/config/features";
import { FRAPPE_BASE_URL, frappeUrl } from "@/utils/frappeUrl";
import React from "react";
import {
    Sidebar,
    SidebarContent,
    SidebarFooter,
    SidebarGroup,
    SidebarHeader,
    SidebarMenu,
    SidebarMenuItem,
    SidebarMenuButton,
    SidebarMenuSub,
    SidebarMenuSubButton,
    SidebarMenuSubItem,
    useSidebar,
} from "@/components/ui/sidebar";
import {
    HomeIcon,
    FileText,
    ChevronDownIcon,
    ChevronRightIcon,
    LogOutIcon,
    ListTodo,
    ClipboardCheck,
    BarChart3,
    MessageCircle,
    Users as UsersIcon,
    UserCheck,
    IndianRupee,
    Calendar,
    HelpCircle,
    Search,
    Share2 as Share2Icon,
    Archive,
    GraduationCap,
    IdCard,
    Receipt,
    Activity,
    FilePlus2,
    Wrench,
} from "lucide-react";
import type { LucideIcon } from "lucide-react";
import {
    useFrappeAuth,
    useFrappeGetDoc,
    useFrappeGetCall,
    useFrappeGetDocList,
} from "frappe-react-sdk";
import { useNavigate, useLocation } from "react-router-dom";
import { useEffect, useState } from "react";
import { cn } from "@/lib/utils";
import { GlobalLoader } from "@/components/ui/global-loader";
import { FestivalAccent, FestivalAvatarDecor } from "@/components/festival/FestivalDecor";
import { useSWRConfig } from "swr";
import { useUserRoles } from "./UserRole";
import { selectionCommitteeReportAPI } from "@/services/apiService";
import { useAppwriteSession } from "@/hooks/useAppwriteSession";
import { useMyModules } from "@/hooks/useMyModules";
import { useUnreadCount } from "@/hooks/useUnreadCount";
import { HelpModule } from "./HelpModule";
import { usePutBackCount, usePutBackNotice } from "@/hooks/usePutBackNotice";
import { useRecruitmentAdvertisementPending } from "@/hooks/useRecruitmentAdvertisementPending";
import { usePendingPdfUploads } from "@/hooks/usePendingPdfUploads";
import "@/pages/dashboards/projectStaffDashboard.css";
import { isProjectStaffApplicant } from "@/hooks/useProjectStaffApplicant";

// --- LOGIC: Interfaces (Unchanged) ---
interface SubMenuItem {
    label: string;
    path: string;
    visible?: boolean;
}

const TASK_GROUP_LABEL = "Task Management";

// Record pages whose URL doesn't sit under any menu path. They highlight the task list
// the user opened them from.
const TASK_DETAIL_PATHS = [/^\/fund-received\/[^/]+/];
const TASK_LIST_PATHS = ["/pending-task", "/task-registry", "/put-back-documents"];
const TASK_ORIGIN_KEY = "prornd-task-origin";
const FINANCE_GROUP_LABEL = "Finance & Ledger";
const TOOLS_GROUP_LABEL = "Tools";

interface MenuItem {
    label: string;
    icon: LucideIcon;
    path?: string;
    subMenu?: SubMenuItem[];
    isSubOf?: string;
    action?: () => void;
    alwaysOpen?: boolean;
}

export function AppSidebar() {
    // --- LOGIC: Hooks and State (Unchanged) ---
    const { logout, currentUser, isLoading } = useFrappeAuth();
    const { state } = useSidebar();
    const navigate = useNavigate();
    const location = useLocation();
    const [openSubMenus, setOpenSubMenus] = useState<string[]>([]);
    const [isLoggingOut, setIsLoggingOut] = useState(false);
    const [isHelpOpen, setIsHelpOpen] = useState(false);
    const { mutate } = useSWRConfig();
    const appwriteSession = useAppwriteSession();
    const { unreadCount } = useUnreadCount(appwriteSession.user?.$id ?? null);

    const { data: userDoc, isLoading: isLoadingUserDoc } = useFrappeGetDoc(
        "User",
        currentUser || "",
        currentUser ? undefined : null,
    );

    const { roles } = useUserRoles(currentUser || null);
    const isHeadApprover = roles?.includes("head_approver_1") ?? false;
    const isPermanentEmployee = roles?.includes("Permanent Employee") ?? false;
    const canUploadDirectorPdf = roles?.includes("staff, RnD") ?? false;
    const isRndStaffRole = roles?.includes("staff, RnD") ?? false;
    // Approved recruitments not yet published (staff, RnD only), split by project type
    const recruitmentPending = useRecruitmentAdvertisementPending(isRndStaffRole && !!currentUser);
    const pdfUploadsPending = usePendingPdfUploads(canUploadDirectorPdf && !!currentUser);
    const isHosRnd = roles?.includes("Hos, RnD (Head of Section, RnD)") ?? false;
    const isAdoRnd = roles?.includes("Ado_RnD") ?? false;
    const isDoRnd = roles?.includes("Dean, RnD") ?? false;

    // Fetch projects assigned to current user as head_approver (same filter as PendingTask.tsx)
    const { data: headApproverProjects } = useFrappeGetDocList("Project Registration", {
        filters: [["head_approver", "=", currentUser ?? ""]],
        fields: ["name"],
        limit: 500,
    }, isHeadApprover && currentUser ? undefined : null);

    const allowedProjectNames = React.useMemo(() => {
        if (!isHeadApprover || !headApproverProjects) return null;
        return new Set(headApproverProjects.map((p: { name: string }) => p.name));
    }, [isHeadApprover, headApproverProjects]);

    // Fetch Leave Module names where PI matches current user (for accurate count)
    const { data: piLeaveModules } = useFrappeGetDocList("Leave Module", {
        filters: [["pi", "=", currentUser ?? ""]],
        fields: ["name"],
        limit: 500,
    }, isPermanentEmployee && currentUser ? undefined : null);

    const allowedLeaveNames = React.useMemo(() => {
        if (!isPermanentEmployee || !piLeaveModules) return null;
        return new Set(piLeaveModules.map((l: { name: string }) => l.name));
    }, [isPermanentEmployee, piLeaveModules]);

    // "My Modules" filter shared with the Pending Task page
    const { myModuleNames, active: myModulesOn } = useMyModules(isRndStaffRole);

    // Fetch pending task count
    const { data: pendingTaskData } = useFrappeGetCall<{
        message: {
            research: Array<{ status: string; doctype: string; name: string; mod_vis: number | null; owner: string }>;
            consultancy: Array<{ status: string; doctype: string; name: string; mod_vis: number | null; owner: string }>;
            others: Array<{ status: string; doctype: string; name: string; mod_vis: number | null; owner: string }>;
        };
    }>(
        "rndopsapp.rndopsapp.doctype.module_registry.module_registry.get_categorized_pending_task",
        { page_name: "pending-task" },
        currentUser ? undefined : null,
    );

    const { data: pendingDirectorPdfData } = useFrappeGetCall<{
        message: { status: string; data: Array<{ name: string }> };
    }>(
        selectionCommitteeReportAPI.getPendingDirectorUploads,
        {},
        currentUser && canUploadDirectorPdf ? undefined : null,
    );

    // Calculate count matching PendingTask.tsx filter logic exactly
    const SIDEBAR_HIDDEN_DOCTYPES = new Set(["Kafka Commit Staging", "Project Number Generation"]);
    const pendingTaskCount = React.useMemo(() => {
        if (!pendingTaskData?.message) return 0;
        const records = [
            ...(pendingTaskData.message.research ?? []),
            ...(pendingTaskData.message.consultancy ?? []),
            ...(pendingTaskData.message.others ?? []),
        ];
        let count = 0;
        records.forEach((record) => {
            if (SIDEBAR_HIDDEN_DOCTYPES.has(record.doctype)) return;
            const shouldIncludeGroup = !!record.mod_vis || record.doctype === "Advance Settlement";
            const isHosPending = record.status === "Pending HoS Approval";
            // PI-only approvals appear in Pending Application / PI Inbox, not Pending Tasks.
            if (record.status === "Pending PI Approval" || record.status === "Pending Other PI") return;
            // get_pending_task already scopes "Pending Head Approval" rows to exactly the named
            // head_approver on the backend — trust that directly rather than the separate
            // head-approver-projects fetch below, which can disagree with the backend (stale
            // cache, user-id vs email mismatch) and would otherwise hide a record the backend
            // already correctly scoped to this user.
            const isOwnHeadApproval = isHeadApprover && record.doctype === "Project Registration" && record.status === "Pending Head Approval";
            if (myModulesOn && !myModuleNames.includes(record.doctype) && !isOwnHeadApproval) return;
            if (!shouldIncludeGroup && !(isHosRnd && isHosPending) && !isOwnHeadApproval) return;
            if (isHeadApprover && record.doctype === "Project Registration" && allowedProjectNames && !allowedProjectNames.has(record.name) && !(isHosRnd && isHosPending) && !isOwnHeadApproval) return;
            if (isPermanentEmployee && record.doctype === "Leave Module" && allowedLeaveNames) {
                if (record.status === "Pending PI Approval" && !allowedLeaveNames.has(record.name)) return;
            }
            // Disbursal of Consultancy is filed by the PI themselves, so a record in
            // "Pending PI Approval" is only actionable by that specific PI — mirrors
            // the same owner check in PendingTask.tsx.
            if (record.doctype === "Disbursal of Consultancy" && record.status === "Pending PI Approval" && record.owner !== currentUser) return;
            if (record.status === "Endorsement Approved") return;
            if (record.status === "Sanction Approved" && record.doctype !== "Direct Purchase") return;
            if (isHosRnd && !isAdoRnd && record.status === "Pending Associate Dean") return;
            if (isAdoRnd && !isHosRnd && record.status === "Pending HoS Approval") return;
            count++;
        });
        return count;
    }, [pendingTaskData, isHeadApprover, allowedProjectNames, isPermanentEmployee, allowedLeaveNames, isHosRnd, isAdoRnd, currentUser, myModulesOn, myModuleNames]);

    const pendingDirectorPdfCount = pendingDirectorPdfData?.message?.data?.length ?? 0;

    // Leave Module applications pending the current user's approval as PI —
    // scoped server-side, so no extra client-side filtering is needed here.
    // Fetched for every role that can see the "Pending Application" menu item
    // (not just Permanent Employee), since head_approver_1 / Dean, RnD users
    // can also be a PI on some applications.
    const { data: pendingApplicationData } = useFrappeGetCall<{
        message: { user: string; results: Array<{ name: string; doctype?: string }> };
    }>(
        "rndopsapp.rndopsapp.doctype.module_registry.module_registry.get_pending_application",
        {},
        currentUser && (isPermanentEmployee || isHeadApprover || isDoRnd) ? undefined : null,
    );
    const pendingApplicationCount = pendingApplicationData?.message?.results?.length ?? 0;
    // Extensions waiting for this PI that were put back (their latest comment is a "[Put Back]" one)
    const pendingExtensionNames = React.useMemo(
        () => (pendingApplicationData?.message?.results ?? []).filter((r) => r.doctype === "Project Staff Extension").map((r) => r.name),
        [pendingApplicationData],
    );
    // The extension that is open right now (/project-staff-extension?edit=...): flag its menu entry when it was put back
    const openExtensionName =
        location.pathname.replace(/\/+$/, "") === "/project-staff-extension"
            ? new URLSearchParams(location.search).get("edit")
            : null;
    const openExtensionPutBack = usePutBackNotice("Project Staff Extension", openExtensionName);
    const putBackExtensionCount = usePutBackCount("Project Staff Extension", pendingExtensionNames, pendingExtensionNames.length > 0);

    // Unread "put back" notifications on the user's own forms. mark_read=0 keeps the
    // badge until the user opens "Pending Application (as PI)", which marks them read.
    const PUT_BACK_NOTIFICATIONS = "rndopsapp.rndopsapp.put_back_action.get_my_put_back_notifications";
    const { data: putBackData, mutate: refreshPutBack } = useFrappeGetCall<{
        message: { status: string; count: number };
    }>(PUT_BACK_NOTIFICATIONS, { mark_read: 0 }, currentUser ? `put-back-${currentUser}` : null);
    const returnedIcssCount = putBackData?.message?.count ?? 0;
    const markPutBacksRead = React.useCallback(async () => {
        try {
            await fetch(`${FRAPPE_BASE_URL}/api/method/${PUT_BACK_NOTIFICATIONS}?mark_read=1`, { credentials: "include" });
            refreshPutBack();
        } catch { /* badge simply stays until next visit */ }
    }, [refreshPutBack]);

    // Fetch pending ID Card requests for HR (Submitted state only)
    const isHrUser = roles?.some(r => ["staff, RnD", "System Manager"].includes(r)) ?? false;
    const { data: pendingIdCardList } = useFrappeGetDocList("Employee ID Card", {
        filters: [
            ["workflow_state", "=", "Submitted"],
            ["docstatus", "=", 1]
        ],
        fields: ["name", "project_number__"],
        limit: 500,
    }, currentUser && isHrUser ? undefined : null);
    const pendingIdCardCount = isHrUser ? (pendingIdCardList?.length ?? 0) : 0;
    // Same split as the ID Card Management tabs: the letter ending the project number's first segment is the type.
    const pendingIdCardSplit = (() => {
        const split = { research: 0, consultancy: 0, others: 0 };
        if (!isHrUser) return split;
        (pendingIdCardList ?? []).forEach((c: any) => {
            const prefix = String(c.project_number__ || "").trim().split("-")[0];
            const type = prefix.charAt(prefix.length - 1).toUpperCase();
            if (type === "R") split.research++;
            else if (type === "C") split.consultancy++;
            else split.others++;
        });
        return split;
    })();

    // Fetch returned ID Card requests for project staff (Draft state with HR remarks)
    const isProjectStaff = roles?.includes("project staff") ?? false;
    const { data: myReturnedIdCardsData } = useFrappeGetCall<any>(
        "rndopsapp.rndopsapp.doctype.employee_id_card.employee_id_card.get_my_id_card_details",
        undefined,
        currentUser && isProjectStaff ? undefined : null
    );
    const myReturnedIdCards = Array.isArray(myReturnedIdCardsData?.message)
        ? myReturnedIdCardsData.message
        : Array.isArray(myReturnedIdCardsData) ? myReturnedIdCardsData : [];
    const returnedIdCardCount = isProjectStaff
        ? myReturnedIdCards.filter((c: any) => (c.workflow_state === "Draft" || !c.workflow_state) && (c.remarks || c.hr_comments)).length
        : 0;

    // --- LOGIC: Menu Data (Unchanged) ---
    const isDirector = roles?.includes("Director");
    const hasOverviewAccess = roles?.some(r => ["Director", "Dean, RnD", "Ado_RnD", "Hos, RnD (Head of Section, RnD)"].includes(r));

    // One collapsible group for the approver/staff work queues; each entry keeps its own role gate.
    const hasAnyRole = (allowed: string[]) => !!roles && allowed.some((role) => roles.includes(role));
    const taskGroupSubMenu: SubMenuItem[] = [
        {
            label: "Pending Task (as Approver)",
            path: "/pending-task",
            visible: hasAnyRole([
                "Dean, RnD",
                "Ado_RnD",
                "head_approver_1",
                "Hos, RnD (Head of Section, RnD)",
                "staff, RnD",
            ]),
        },
        {
            // Not for permanent employees
            label: "Task Registry",
            path: "/task-registry",
            visible: hasAnyRole([
                "staff, RnD",
                "Hos, RnD (Head of Section, RnD)",
                "Dean, RnD",
                "Ado_RnD",
                "head_approver_1",
            ]),
        },
        { label: "Put Back Documents", path: "/put-back-documents", visible: hasAnyRole(["staff, RnD", "System Manager"]) },
        { label: "Recruitment Advertisement", path: "/recruitment-advertisement", visible: hasAnyRole(["staff, RnD"]) },
        { label: "ID Card Management", path: "/hr-id-card-management", visible: hasAnyRole(["staff, RnD"]) },
        { label: "Upload Director PDF", path: "/director-pdf-upload", visible: canUploadDirectorPdf },
        { label: "Faculty Admission PDF Upload", path: "/top-up-fellowship-faculty-admission", visible: canUploadDirectorPdf },
        { label: "UC Format Library", path: "/uc-format-library", visible: UC_REQUEST_ENABLED && hasAnyRole(["staff, RnD"]) },
    ].filter((sub) => sub.visible);

    const financeGroupSubMenu: SubMenuItem[] = [
        {
            label: "Payments",
            path: "/payments",
            visible: hasAnyRole(["staff, RnD", "Hos, RnD (Head of Section, RnD)"]),
        },
        { label: "Salary Module", path: "/salary-module", visible: isRndStaffRole },
        { label: "Commit / De-Commit", path: "/miscellaneous-commit", visible: isRndStaffRole },
        { label: "Vendor Payment", path: "/vendor-payment", visible: isRndStaffRole },
        { label: "Ledger Export", path: "/project-ledger-export", visible: isRndStaffRole },
    ].filter((sub) => sub.visible);

    const toolsGroupSubMenu: SubMenuItem[] = [
        { label: "Research Highlights", path: "/tools/research-highlights", visible: isRndStaffRole },
        { label: "Message Log", path: "/tools/kafka-messages", visible: isRndStaffRole },
        {
            label: "Legacy Excel Explorer",
            path: "/tools/legacy-excel-upload",
            visible: hasAnyRole(["staff, RnD", "System Manager"]),
        },
    ].filter((sub) => sub.visible);

    const menuItems: MenuItem[] = [
        ...(!isDirector ? [{
            label: "Home",
            icon: HomeIcon,
            path: "/dashboard"
        }] : []),
        ...(hasOverviewAccess ? [
            {
                label: "Overview",
                icon: BarChart3,
                path: "/director-dashboard?view=Director",
            },
            {
                label: "Departments",
                icon: BarChart3,
                path: "/director-dashboard?view=Department",
                isSubOf: "Overview",
            },
            {
                label: "PI Projects",
                icon: BarChart3,
                path: "/director-dashboard?view=PI",
                isSubOf: "Overview",
            },
        ] : []),

        // HEAD OVERVIEW (Specific view for head_approver_1)
        ...(isHeadApprover && !hasOverviewAccess ? [
            { label: "Overview", icon: BarChart3, path: "/head-overview?view=Overview" },
            { label: "PI Projects", icon: UsersIcon, path: "/head-overview?view=PI", isSubOf: "Overview" },
        ] : []),
        {
            label: "Projects",
            icon: FileText,
            alwaysOpen: true,
            subMenu: [
                { label: "Projects View", path: "/projects-view" },
                { label: "Co-Projects", path: "/co-projects" },
                { label: "Apply on Other PI Projects", path: "/other-pi" },
                { label: "Project Registration", path: "/project-registration" },
            ],
        },
        // {
        //   label: "HR Portal",
        //   icon: UsersIcon,
        //   path: "/hr-portal",
        // },
        // {
        //   label: "Reimbursement",
        //   icon: HandCoinsIcon,
        //   path: "/reimbursement",
        // },
        // Project staff start purchase / travel / reimbursement applications from their dashboard's
        // Applications tab; their PI fills in the project and account head later.
        {
            label: "Apply Application",
            icon: FilePlus2,
            path: "/project-staff-dashboard?tab=quick-actions",
        },
        {
            label: "Delegate User",
            icon: UserCheck,
            path: "/delegate-user",
        },
        {
            label: "Delegated to Me",
            icon: Share2Icon,
            path: "/delegated-to-me",
        },
        {
            label: "Leave Module",
            icon: Calendar,
            path: "/leave-module",
        },
        {
            label: "Resignation",
            icon: FileText,
            path: "/project-staff-resignation",
        },
        {
            label: "Extension",
            icon: FileText,
            path: "/project-staff-extension",
        },
        {
            label: "ID Card Request",
            icon: IdCard,
            path: "/id-card-request",
        },
        {
            label: "My Salary Slip",
            icon: Receipt,
            path: "/my-salary-slip",
        },
        ...(isPermanentEmployee ? [{
            label: "Form Cancellation",
            icon: FileText,
            path: "/form-application",
        }] : []),
        ...(isPermanentEmployee ? [{
            label: "My Old Project Excel",
            icon: Archive,
            path: "/my-legacy-projects",
        }] : []),
        {
            label: TASK_GROUP_LABEL,
            icon: ListTodo,
            subMenu: taskGroupSubMenu,
        },
        ...(isPermanentEmployee || isHeadApprover || isDoRnd ? [{
            label: "Pending Application (as PI)",
            icon: ClipboardCheck,
            path: "/pending-application",
        }] : []),
        {
            label: FINANCE_GROUP_LABEL,
            icon: IndianRupee,
            subMenu: financeGroupSubMenu,
        },
        {
            label: "Project Staff",
            icon: UsersIcon,
            path: "/project-staff-attendance",
        },
        {
            label: "Add Student",
            icon: GraduationCap,
            path: "/added-students",
        },
        {
            label: "Track Application",
            icon: Search,
            path: "/track-application",
        },
        ...(isRndStaffRole ? [{
            label: "Project Staff Details",
            icon: UsersIcon,
            path: "/project-staff-details",
        }] : []),
        {
            label: "Project Search",
            icon: Search,
            path: "/project-search",
        },
        {
            label: "Invoice",
            icon: Receipt,
            path: "/consultancy-invoice",
        },
        {
            label: "Kafka Trace",
            icon: Activity,
            path: "/kafka-trace",
        },
        {
            label: "Stakeholder Registration",
            icon: FileText,
            path: "/universal-registration",
        },
        {
            label: TOOLS_GROUP_LABEL,
            icon: Wrench,
            subMenu: toolsGroupSubMenu,
        },
    ].filter((item) => {
        if (item.label === TASK_GROUP_LABEL) {
            return (item.subMenu?.length ?? 0) > 0;
        }
        if (item.label === FINANCE_GROUP_LABEL || item.label === TOOLS_GROUP_LABEL) {
            return (item.subMenu?.length ?? 0) > 0;
        }
        if (item.label === "Project Search") {
            return roles?.includes("staff, RnD") ?? false;
        }
        if (item.label === "Kafka Trace") {
            return roles?.includes("System Manager") ?? false;
        }
        if (item.label === "Invoice") {
            return roles?.includes("MISC_IISI") ?? false;
        }
        if (item.label === "Universal Forms") {
            // Visible only to staff, RnD
            const allowedRoles = ["staff, RnD"];
            return roles && allowedRoles.some((role) => roles.includes(role));
        }
        if (item.label === "Agency Registration") {
            const allowedRoles = ["staff, RnD", "Permanent Employee"];
            return roles && allowedRoles.some((role) => roles.includes(role));
        }
        if (item.label === "Track Application") {
            const allowedRoles = [
                "staff, RnD",
                "Permanent Employee",
                "head_approver_1",
                "Hos, RnD (Head of Section, RnD)",
                "Dean, RnD",
                "Ado_RnD",
            ];
            return roles && allowedRoles.some((role) => roles.includes(role));
        }
        if (item.label === "Projects") {
            const allowedRoles = ["Permanent Employee", "head_approver_1", "Dean, RnD", "Independent Researcher"];
            return roles && allowedRoles.some((role) => roles.includes(role));
        }
        if (item.label === "Project Staff") {
            return roles?.includes("Permanent Employee") ?? false;
        }
        if (item.label === "Add Student") {
            return roles?.includes("Permanent Employee") ?? false;
        }
        if (item.label === "Stakeholder Registration") {
            return !(roles?.includes("project staff") ?? false);
        }
        if (item.label === "Delegate User") {
            const allowedRoles = [
                "Permanent Employee",
                "HoS (Head of School)",
                "Hos, RnD (Head of Section, RnD)",
                "HOSRnD",
                "HoC (Head of Center)",
                "HoD",
                "HoD (Head of Department)",
                "head_department_center_school",
                "head_approver_1",
                "Ado_RnD",
                "Associate Dean, RND",
                "Dean, RnD",
                "Director",
            ];
            return roles ? allowedRoles.some((role) => roles.includes(role)) : false;
        }
        if (item.label === "Delegated to Me") {
            return (roles?.includes("project staff") || roles?.includes("Student")) ?? false;
        }
        if (item.label === "Leave Module") {
            const allowedRoles = ["project staff", "IF - Inspired Faculty", "Independent Researcher"];
            return roles ? allowedRoles.some((role) => roles.includes(role)) : false;
        }
        if (item.label === "ID Card Request") {
            // Students never apply for a project-staff ID card, even if they also carry "project staff".
            return (roles?.includes("project staff") ?? false) && !roles?.includes("Student");
        }
        if (item.label === "Apply Application") {
            // Same audience as the project staff dashboard itself.
            return isProjectStaffApplicant(roles);
        }
        if (item.label === "My Salary Slip") {
            return roles?.includes("project staff") ?? false;
        }
        if (item.label === "Resignation" || item.label === "Extension") {
            return roles?.includes("project staff") ?? false;
        }
        return true;
    });

    // Open the group that owns the current page so the active entry is visible
    useEffect(() => {
        const owner = menuItems.find((m) => m.subMenu?.some((sub) => isActivePath(sub.path)));
        if (owner && !owner.alwaysOpen) {
            setOpenSubMenus((prev) => (prev.includes(owner.label) ? prev : [...prev, owner.label]));
        }
    // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [location.pathname, roles]);

    const handleMenuItemClick = (item: MenuItem) => {
        if (item.label === "Pending Application (as PI)" && returnedIcssCount > 0) markPutBacksRead();
        if (item.action) {
            item.action();
        } else if (item.subMenu && !item.alwaysOpen && state !== "expanded" && item.subMenu[0]) {
            // Icon-only sidebar has no room to show the group, so open its first entry
            navigate(item.subMenu[0].path);
        } else if (item.subMenu && !item.alwaysOpen) {
            setOpenSubMenus((prev) =>
                prev.includes(item.label)
                    ? prev.filter((label) => label !== item.label)
                    : [...prev, item.label],
            );
        } else if (item.path) {
            navigate(item.path);
        } else if (item.label === "Home") {
            navigate("/dashboard");
        }
    };

    const handleSubMenuItemClick = (subItem: SubMenuItem) => {
        navigate(subItem.path);
    };

    const handleLogout = async () => {
        setIsLoggingOut(true);
        try {
            await logout();
        } catch (error) {
            const csrfToken = (window as any).csrf_token || "";
            const requests: Array<{ method: "POST" | "GET"; url: string }> = [
                { method: "POST", url: `${FRAPPE_BASE_URL}/api/method/logout` },
                { method: "GET", url: `${FRAPPE_BASE_URL}/api/method/logout` },
            ];
            for (const req of requests) {
                try {
                    await fetch(req.url, {
                        method: req.method,
                        credentials: "include",
                        headers:
                            req.method === "POST"
                                ? {
                                    "Content-Type": "application/json",
                                    ...(csrfToken ? { "X-Frappe-CSRF-Token": csrfToken } : {}),
                                }
                                : undefined,
                    });
                } catch {
                    // best-effort fallback path
                }
            }
        } finally {
            // Clear all SWR cache
            await mutate(
                () => true, // Match all keys
                undefined, // No data to update
                { revalidate: false }, // Do not revalidate
            );
            safeStorage.removeItem("prornd_last_user");
            navigate("/login", { replace: true });
            // Hard reload for a clean slate (fresh Frappe session/socket state) — must
            // use the configured base path, not a bare "/login": under a non-root base
            // (e.g. /dev/), an unprefixed absolute path is outside the SPA's mount
            // point and the backend/proxy won't resolve it to the login page, so this
            // used to silently strand the user instead of logging them out.
            window.location.href = `${import.meta.env.BASE_URL}login`;
            setIsLoggingOut(false);
        }
    };

    // --- LOGIC: Path Checking (Unchanged) ---
    // "Home" links to /dashboard, which only redirects each user to their own landing page, so Home
    // must count as active on any of those pages (not just on /dashboard itself).
    const HOME_LANDING_PATHS = [
        "/dashboard",
        "/home",
        "/pihomepage",
        "/dean-dashboard",
        "/ado-rnd-dashboard",
        "/head-dashboard",
        "/hos-rnd-dashboard",
        "/rnd-staff-dashboard",
        "/project-staff-dashboard",
        "/student-dashboard",
        "/independent-researcher-dashboard",
    ];

    const isActivePath = (path: string) => {
        // An explicit ?from= wins, including over the prefix match (some records open under /task-registry/...).
        const from = `/${new URLSearchParams(location.search).get("from") ?? ""}`;
        if (TASK_LIST_PATHS.includes(from)) return path === from;

        if (TASK_DETAIL_PATHS.some((re) => re.test(location.pathname))) {
            let origin: string | null = null;
            try { origin = sessionStorage.getItem(TASK_ORIGIN_KEY); } catch { /* storage unavailable */ }
            return path === (origin && TASK_LIST_PATHS.includes(origin) ? origin : "/pending-task");
        }

        if (path === "/dashboard") {
            return HOME_LANDING_PATHS.includes(location.pathname);
        }

        if (path === "/home") {
            return (
                location.pathname === "/home" ||
                location.pathname === "/pihomepage"
            );
        }

        if (path.startsWith("/director-dashboard")) {
            const searchParams = new URLSearchParams(location.search);
            const viewMode = searchParams.get("view") || "Director";
            return location.pathname === "/director-dashboard" && path === `/director-dashboard?view=${viewMode}`;
        }

        if (path.startsWith("/head-overview")) {
            const searchParams = new URLSearchParams(location.search);
            const viewMode = searchParams.get("view") || "Overview";
            return location.pathname === "/head-overview" && path === `/head-overview?view=${viewMode}`;
        }

        // Links into a dashboard tab are active only on that tab.
        if (path.includes("?")) {
            const [pathname, query] = path.split("?");
            const tab = new URLSearchParams(query).get("tab");
            return location.pathname === pathname && new URLSearchParams(location.search).get("tab") === tab;
        }

        return location.pathname.startsWith(path) && path !== "/";
    };

    useEffect(() => {
        const list = TASK_LIST_PATHS.find((p) => location.pathname === p || location.pathname.startsWith(`${p}/`) || location.pathname.startsWith(`${p}s/`));
        if (!list || new URLSearchParams(location.search).has("from")) return;
        try { sessionStorage.setItem(TASK_ORIGIN_KEY, list); } catch { /* storage unavailable */ }
    }, [location.pathname, location.search]);

    // --- Presentation helpers ---
    const expanded = state === "expanded";

    // Subtle section dividers before these groups (skipped when first in list)
    const DIVIDER_BEFORE = new Set([
        TASK_GROUP_LABEL,
        FINANCE_GROUP_LABEL,
        TOOLS_GROUP_LABEL,
        "Track Application",
    ]);

    // Groups get a tinted panel so they read as one block instead of loose items
    const GROUP_TINT: Record<string, string> = {
        [TASK_GROUP_LABEL]: "bg-[var(--psd-review-bg)]/70 ring-1 ring-[var(--psd-review)]/25",
        [FINANCE_GROUP_LABEL]: "bg-[var(--psd-approved-bg)]/70 ring-1 ring-[var(--psd-approved)]/25",
        [TOOLS_GROUP_LABEL]: "bg-[var(--psd-review-bg)]/70 ring-1 ring-[var(--psd-review)]/25",
    };

    // Right-aligned notification badges: orange = pending, red = secondary
    const getBadge = (label: string): { count: number; tone: "orange" | "red" } | null => {
        const map: Record<string, { count: number; tone: "orange" | "red" }> = {
            "Pending Task (as Approver)": { count: pendingTaskCount, tone: "orange" },
            "Pending Application (as PI)": returnedIcssCount + putBackExtensionCount > 0
                ? { count: pendingApplicationCount + returnedIcssCount, tone: "red" }
                : { count: pendingApplicationCount, tone: "orange" },
            "Upload Director PDF": { count: pendingDirectorPdfCount, tone: "orange" },
            "ID Card Management": { count: pendingIdCardCount, tone: "red" },
            "ID Card Request": { count: returnedIdCardCount, tone: "red" },
            Extension: { count: openExtensionPutBack ? 1 : 0, tone: "red" },
            "Recruitment Advertisement": { count: recruitmentPending.total, tone: "orange" },
        };
        if (label === TASK_GROUP_LABEL) {
            // Group badge = sum of its entries, so pending work is visible while collapsed
            const total = taskGroupSubMenu.reduce((sum, sub) => sum + (map[sub.label]?.count ?? 0), 0);
            return total > 0 ? { count: total, tone: "orange" } : null;
        }
        const badge = map[label];
        return badge && badge.count > 0 ? badge : null;
    };

    const NavBadge = ({ count, tone }: { count: number; tone: "orange" | "red" }) => (
        <span
            className={cn(
                "ml-auto inline-flex items-center justify-center min-w-[20px] h-[18px] px-1.5 rounded-full text-[10px] font-bold leading-none text-white",
                tone === "orange" ? "bg-[#F97316]" : "bg-[#EF4444]",
            )}
        >
            {count > 99 ? "99+" : count}
        </span>
    );

    const navButtonClass = (active: boolean) =>
        cn(
            "relative w-full rounded-[10px] text-[12px] transition-all duration-150",
            expanded ? "px-3 py-1.5 !h-auto min-h-[34px] justify-start items-center "+"[&>span:last-child]:whitespace-normal [&>span:last-child]:overflow-visible [&>span:last-child]:text-clip" : "px-0 justify-center",
            active
                ? "bg-[#F3DA94] text-[#5A3F06] font-semibold shadow-sm dark:bg-[#7A5A1A]/55 dark:text-[#F6E3B0]"
                : "text-[var(--psd-body)] font-medium hover:bg-[#FBEFCF]/90 hover:text-[#5A3F06] dark:hover:bg-[#4A3D22]/60 dark:hover:text-[#F6E3B0]",
        );

    const UTIL_TONES = {
        manual: {
            idle: "text-[var(--psd-body)] hover:bg-[#FBEFCF]/90 hover:text-[#5A3F06] dark:hover:bg-[#4A3D22]/60",
            active: "bg-[#F3DA94] text-[#5A3F06] font-semibold dark:bg-[#7A5A1A]/55 dark:text-[#F6E3B0]",
            icon: "text-[var(--psd-primary)]",
        },
        support: {
            idle: "text-[var(--psd-body)] hover:bg-[var(--psd-approved-bg)] hover:text-[#0A7F58]",
            active: "bg-[var(--psd-approved-bg)] text-[#0A7F58] font-semibold",
            icon: "text-[var(--psd-approved)]",
        },
    } as const;

    const utilButtonClass = (active: boolean, tone?: keyof typeof UTIL_TONES) =>
        cn(
            "relative w-full rounded-[10px] text-[12px] transition-all duration-150",
            expanded ? "px-3 py-1.5 !h-auto min-h-[34px] justify-start gap-3 "+"[&>span:last-child]:whitespace-normal [&>span:last-child]:overflow-visible [&>span:last-child]:text-clip" : "px-0 justify-center",
            tone
                ? cn("font-medium", active ? UTIL_TONES[tone].active : UTIL_TONES[tone].idle)
                : active
                ? "bg-[#F3DA94] text-[#5A3F06] font-semibold shadow-sm dark:bg-[#7A5A1A]/55 dark:text-[#F6E3B0]"
                : "text-[var(--psd-body)] font-medium hover:bg-[#FBEFCF]/90 hover:text-[#5A3F06] dark:hover:bg-[#4A3D22]/60 dark:hover:text-[#F6E3B0]",
        );

    const subButtonClass = (active: boolean) =>
        cn(
            "w-full h-auto min-h-[28px] px-3 py-1.5 text-[11px] rounded-[10px] whitespace-normal break-words transition-colors duration-150 !overflow-visible [&>span]:!overflow-visible [&>span]:!whitespace-normal [&>span]:![text-overflow:clip]",
            active
                ? "bg-[#F3DA94] text-[#5A3F06] font-semibold shadow-sm dark:bg-[#7A5A1A]/55 dark:text-[#F6E3B0]"
                : "text-[var(--psd-body)] font-medium hover:bg-[#FBEFCF]/90 hover:text-[#5A3F06] dark:hover:bg-[#4A3D22]/60 dark:hover:text-[#F6E3B0]",
        );

    const subListClass = "ml-[1.6rem] mt-0.5 pl-3 border-l border-[var(--psd-border)] space-y-0.5";

    const ActiveBar = () => (
        <span className="absolute left-0 top-2 bottom-2 w-[3px] rounded-r-full bg-[#C98A0B]" />
    );

    // The gradient lives on the sidebar itself; header, menu and footer are transparent so it reads as one surface.
    const sidebarGradient =
        "!bg-[linear-gradient(180deg,#FFFFFF_0%,#F2F6EC_45%,#E3ECD5_100%)] dark:!bg-[linear-gradient(180deg,#27272A_0%,#262D25_50%,#2C3627_100%)]";
    const sidebarBg = "!bg-transparent";

    return (
        <>
            <GlobalLoader isLoading={isLoggingOut} />
            <Sidebar
                collapsible="icon"
                variant="sidebar"
                className={cn("psd-root border-r border-[var(--psd-border)] z-50 [&_[data-slot=sidebar-container]]:z-50", sidebarGradient)}
                style={{ "--sidebar-width": "14.5rem", "--sidebar-width-icon": "4rem" } as React.CSSProperties}
            >
                {/* Header / Branding */}
                <SidebarHeader className="relative gap-0 p-0 h-[55px] box-border justify-center overflow-hidden border-b border-[var(--psd-border)] bg-[var(--psd-surface)]/60 backdrop-blur-sm">
                    <FestivalAccent className="absolute inset-x-0 top-0 h-[3px]" base="bg-[linear-gradient(to_right,#6842D9,#4775E8,#0DA875,#F59E0B,#F47721)]" />
                    <div className={cn(
                        "flex items-center transition-all duration-200",
                        expanded ? "px-[18px] gap-3 h-full" : "justify-center px-0 h-full",
                    )}>
                        <div className="flex items-center justify-center h-9 w-auto flex-shrink-0">
                            <img src={`${import.meta.env.BASE_URL}pragati_rnd_logo_light.png`} alt="PRAGATI R&D Logo" className="h-full w-auto object-contain dark:hidden" />
                            <img src={`${import.meta.env.BASE_URL}pragati_rnd_logo_dark.png`} alt="PRAGATI R&D Logo" className="hidden h-full w-auto object-contain dark:block" />
                        </div>
                        {expanded && (
                            <div className="flex flex-col overflow-hidden min-w-0">
                                <span className="text-[13px] font-extrabold tracking-tight text-[var(--psd-heading)] whitespace-nowrap leading-tight">
                                    PRAGATI R&D
                                </span>
                                <span className="text-[9px] font-semibold tracking-[0.14em] text-[var(--psd-muted)] whitespace-nowrap leading-tight mt-0.5">
                                    IIT GUWAHATI
                                </span>
                            </div>
                        )}
                    </div>
                </SidebarHeader>

                {/* Navigation */}
                <SidebarContent className={cn("px-3 py-3", sidebarBg)}>
                    <SidebarGroup className="p-0">
                        {expanded && (
                            <div className="px-3 pb-2 text-[10px] font-bold uppercase tracking-[0.12em] text-[var(--psd-muted)]">
                                Main
                            </div>
                        )}
                        <SidebarMenu className="gap-0.5">
                            {menuItems.map((item, index) => {
                                if (item.isSubOf) {
                                    if (!expanded) return null;
                                    const isSubActive = item.path ? isActivePath(item.path) : false;
                                    return (
                                        <SidebarMenuItem key={item.label}>
                                            <SidebarMenuSub className={cn(subListClass, "mt-0")}>
                                                <SidebarMenuSubItem>
                                                    <SidebarMenuSubButton
                                                        onClick={() => item.path && navigate(item.path)}
                                                        className={subButtonClass(isSubActive)}
                                                    >
                                                        {item.label}
                                                    </SidebarMenuSubButton>
                                                </SidebarMenuSubItem>
                                            </SidebarMenuSub>
                                        </SidebarMenuItem>
                                    );
                                }

                                const isAnySubMenuActive = item.subMenu?.some((sub) => isActivePath(sub.path)) ?? false;
                                const isActive = !!((item.path && isActivePath(item.path)) || isAnySubMenuActive);
                                const isSubMenuOpen = openSubMenus.includes(item.label);
                                const badge = getBadge(item.label);
                                const groupTint = GROUP_TINT[item.label];
                                const showDivider = index > 0 && DIVIDER_BEFORE.has(item.label) && !groupTint;

                                return (
                                    <SidebarMenuItem
                                        key={item.label}
                                        className={cn(
                                            showDivider && "border-t border-[var(--psd-border)] mt-1.5 pt-1.5",
                                            expanded && groupTint && cn("rounded-xl p-1 my-1", groupTint),
                                        )}
                                    >
                                        <SidebarMenuButton
                                            onClick={() => handleMenuItemClick(item)}
                                            className={cn(navButtonClass(isActive), expanded && "gap-3")}
                                            tooltip={item.label}
                                        >
                                            {isActive && expanded && <ActiveBar />}
                                            <item.icon
                                                className={cn(
                                                    "!w-5 !h-5 flex-shrink-0",
                                                    isActive ? "text-[#9A6A06] dark:text-[#F0D68A]" : "text-[var(--psd-body)]",
                                                )}
                                                strokeWidth={1.75}
                                            />
                                            {expanded && <span className="leading-snug break-words min-w-0">{item.label}</span>}

                                            {badge && expanded && <NavBadge {...badge} />}
                                            {badge && !expanded && (
                                                <span className={cn(
                                                    "absolute top-1.5 right-1.5 h-2.5 w-2.5 rounded-full",
                                                    badge.tone === "orange" ? "bg-[#F97316]" : "bg-[#EF4444]",
                                                )} />
                                            )}

                                            {item.subMenu && !item.alwaysOpen && expanded && (
                                                <ChevronDownIcon
                                                    className={cn(
                                                        "w-4 h-4 transition-transform flex-shrink-0 ml-auto",
                                                        isActive ? "text-[#9A6A06]" : "text-[var(--psd-muted)]",
                                                        isSubMenuOpen && "rotate-180",
                                                    )}
                                                    strokeWidth={2}
                                                />
                                            )}
                                        </SidebarMenuButton>

                                        {item.subMenu && (isSubMenuOpen || item.alwaysOpen) && expanded && (
                                            <SidebarMenuSub className={subListClass}>
                                                {item.subMenu.map((subItem) => (
                                                    <SidebarMenuSubItem key={subItem.label}>
                                                        <SidebarMenuSubButton
                                                            onClick={() => handleSubMenuItemClick(subItem)}
                                                            className={subButtonClass(isActivePath(subItem.path))}
                                                        >
                                                            {(() => {
                                                                // Research / Consultancy pending counts, shown as two stacked badges
                                                                const split =
                                                                    subItem.label === "Recruitment Advertisement" ? recruitmentPending
                                                                    : subItem.label === "ID Card Management" ? pendingIdCardSplit
                                                                    : subItem.label === "Upload Director PDF" ? pdfUploadsPending.director
                                                                    : subItem.label === "Faculty Admission PDF Upload" ? pdfUploadsPending.facultyAdmission
                                                                    : null;
                                                                if (!split) return <span className="min-w-0 flex-1 break-words">{subItem.label}</span>;
                                                                // Recruitment Advertisement has always shown only Research and Consultancy
                                                                const others = subItem.label === "Recruitment Advertisement" ? 0 : split.others;
                                                                return (
                                                                    <div className="flex w-full min-w-0 items-center gap-2">
                                                                        <span className="min-w-0 flex-1 !whitespace-normal [overflow-wrap:normal] [word-break:normal]">{subItem.label}</span>
                                                                        {(split.research > 0 || split.consultancy > 0 || others > 0) && (
                                                                            <span className="ml-auto flex shrink-0 flex-col items-center gap-1 whitespace-nowrap">
                                                                                {split.research > 0 && (
                                                                                    <span title={`${split.research} Research pending`} className="inline-flex h-[18px] min-w-[20px] shrink-0 items-center justify-center rounded-full bg-[#6842D9] px-1.5 text-[10px] font-bold leading-none text-white">
                                                                                        {split.research > 99 ? "99+" : split.research}
                                                                                    </span>
                                                                                )}
                                                                                {split.consultancy > 0 && (
                                                                                    <span title={`${split.consultancy} Consultancy pending`} className="inline-flex h-[18px] min-w-[20px] shrink-0 items-center justify-center rounded-full bg-[#0DA875] px-1.5 text-[10px] font-bold leading-none text-white">
                                                                                        {split.consultancy > 99 ? "99+" : split.consultancy}
                                                                                    </span>
                                                                                )}
                                                                                {others > 0 && (
                                                                                    <span title={`${others} pending, no Research/Consultancy project number`} className="inline-flex h-[18px] min-w-[20px] shrink-0 items-center justify-center rounded-full bg-[#71717A] px-1.5 text-[10px] font-bold leading-none text-white">
                                                                                        {others > 99 ? "99+" : others}
                                                                                    </span>
                                                                                )}
                                                                            </span>
                                                                        )}
                                                                    </div>
                                                                );
                                                            })()}
                                                            {["Recruitment Advertisement", "ID Card Management", "Upload Director PDF", "Faculty Admission PDF Upload"].includes(subItem.label) ? null : (() => {
                                                                const subBadge = getBadge(subItem.label);
                                                                return subBadge ? <NavBadge {...subBadge} /> : null;
                                                            })()}
                                                        </SidebarMenuSubButton>
                                                    </SidebarMenuSubItem>
                                                ))}
                                            </SidebarMenuSub>
                                        )}
                                    </SidebarMenuItem>
                                );
                            })}
                        </SidebarMenu>
                    </SidebarGroup>
                </SidebarContent>

                {/* Footer: utility links + profile */}
                <SidebarFooter className={cn("p-0 border-t border-[var(--psd-border)]", sidebarBg)}>
                    <div className="mx-3 mt-3 mb-2 p-1.5 space-y-0.5 rounded-xl bg-[var(--psd-surface)]/70 ring-1 ring-[var(--psd-border)] backdrop-blur-sm">
                        <SidebarMenuItem>
                            <SidebarMenuButton
                                onClick={() => navigate("/rnd-staff-modules")}
                                className={utilButtonClass(isActivePath("/rnd-staff-modules"))}
                                tooltip="R&D (Dealing Staff)"
                            >
                                <UsersIcon className="!w-5 !h-5 flex-shrink-0 text-[var(--psd-primary)]" strokeWidth={1.75} />
                                {expanded && <span>R&D (Dealing Staff)</span>}
                            </SidebarMenuButton>
                        </SidebarMenuItem>
                        <SidebarMenuItem>
                            <SidebarMenuButton
                                onClick={() => setIsHelpOpen(true)}
                                className={utilButtonClass(isHelpOpen, "manual")}
                                tooltip="User Manual"
                            >
                                <HelpCircle className={cn("!w-5 !h-5 flex-shrink-0", UTIL_TONES.manual.icon)} strokeWidth={1.75} />
                                {expanded && <span>User Manual</span>}
                            </SidebarMenuButton>
                        </SidebarMenuItem>
                        <SidebarMenuItem>
                            <SidebarMenuButton
                                onClick={() => navigate("/messages")}
                                className={utilButtonClass(isActivePath("/messages"), "support")}
                                tooltip="Help and Support"
                            >
                                <MessageCircle className={cn("!w-5 !h-5 flex-shrink-0", UTIL_TONES.support.icon)} strokeWidth={1.75} />
                                {expanded && <span>Help and Support</span>}
                                {unreadCount > 0 && expanded && <NavBadge count={unreadCount} tone="orange" />}
                                {unreadCount > 0 && !expanded && (
                                    <span className="absolute top-1.5 right-1.5 h-2.5 w-2.5 rounded-full bg-[#F97316]" />
                                )}
                            </SidebarMenuButton>
                        </SidebarMenuItem>
                        <SidebarMenuItem>
                            <SidebarMenuButton
                                onClick={handleLogout}
                                className={cn(
                                    utilButtonClass(false),
                                    "hover:!bg-red-200 hover:!text-red-700 dark:hover:!bg-red-950/20 dark:hover:!text-red-400",
                                )}
                                tooltip="Log out"
                            >
                                <LogOutIcon className="!w-5 !h-5 flex-shrink-0 text-[var(--psd-body)]" strokeWidth={1.75} />
                                {expanded && <span>Log out</span>}
                            </SidebarMenuButton>
                        </SidebarMenuItem>
                    </div>

                    <div className="px-3 pb-3 pt-1">
                        {isLoading || isLoadingUserDoc ? (
                            <div className={cn("h-[58px] rounded-xl bg-[#F1F5F9] dark:bg-[#27272A] animate-pulse", !expanded && "w-9 h-9 mx-auto")} />
                        ) : (
                            <div
                                onClick={() => navigate("/profile")}
                                className={cn(
                                    "flex items-center cursor-pointer transition-colors duration-150",
                                    expanded
                                        ? "gap-3 px-3 py-2.5 rounded-xl bg-[var(--psd-surface)] border border-[var(--psd-border)] hover:border-[var(--psd-primary)]/50 hover:shadow-sm"
                                        : "justify-center",
                                )}
                            >
                                <div className="relative flex items-center justify-center flex-shrink-0 w-9 h-9 rounded-full bg-gradient-to-br from-[#6842D9] to-[#4775E8] text-white font-bold text-[14px] shadow-sm">
                                    {userDoc?.user_image ? (
                                        <img src={frappeUrl(userDoc.user_image)} alt="Profile" className="w-full h-full rounded-full object-cover" />
                                    ) : (
                                        userDoc?.full_name?.charAt(0).toUpperCase() || "U"
                                    )}
                                    <FestivalAvatarDecor />
                                </div>
                                {expanded && (
                                    <>
                                        <div className="flex-1 min-w-0 text-left">
                                            <div className="truncate text-[12px] font-bold text-[var(--psd-heading)] leading-tight">
                                                {userDoc?.full_name || "User Name"}
                                            </div>
                                            <div className="truncate text-[9.5px] text-[var(--psd-muted)] leading-tight mt-0.5">
                                                {userDoc?.email || ""}
                                            </div>
                                        </div>
                                        <ChevronRightIcon className="w-4 h-4 flex-shrink-0 text-[var(--psd-muted)]" strokeWidth={2} />
                                    </>
                                )}
                            </div>
                        )}
                    </div>
                </SidebarFooter>
            </Sidebar>
            <HelpModule isOpen={isHelpOpen} onClose={() => setIsHelpOpen(false)} />
        </>
    );
}
