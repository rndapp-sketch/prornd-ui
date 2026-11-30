import React from "react";
import { useNavigate } from "react-router-dom";
import { useFrappeAuth, useFrappeGetDoc, useFrappeGetCall, useFrappeGetDocList } from "frappe-react-sdk";
import { useUserRoles } from "../../components/UserRole";
import { CurrentTime } from "../../components/DashboardCards";
import "@/pages/dashboards/projectStaffDashboard.css";
import { cn } from "@/lib/utils";
import {
  ClipboardCheck, Briefcase, BarChart, Layers,
  AlertCircle, Zap, Activity, Clock, Shield,
  ArrowRight, ChevronRight, Mail
} from "lucide-react";

// --- Interfaces ---
interface TaskRecord {
  name: string;
  title: string;
  status: string;
  creation: string;
  modified: string;
  owner: string;
}

interface TaskGroup {
  doctype: string;
  records: TaskRecord[];
  mod_vis?: number;
}

// Row shape returned by get_categorized_pending_task, already bucketed into
// research/consultancy/others and resolved server-side via DOCTYPE_PR_LINKS.
// It has no `modified` field — only `date` (creation, truncated) — so recency
// sorting/display below is keyed off creation date, not last-modified.
interface CategorizedTaskRow {
  status: string;
  module: string;
  title: string;
  project_no: string;
  date: string;
  owner: string;
  doctype: string;
  name: string;
  mod_vis: number | null;
  deposit_slip?: string;
}

interface PendingTaskResponse {
  message: {
    research: CategorizedTaskRow[];
    consultancy: CategorizedTaskRow[];
    others: CategorizedTaskRow[];
  };
}

interface TaskRegistryResponse {
  message: {
    results: TaskGroup[];
    pagination: any;
    filters: any;
  };
}

// --- Helpers ---
const getStatusStyle = (status: string) => {
  const s = status?.toLowerCase() || "";
  if (["pending", "under review", "approval pending"].some(t => s.includes(t)))
    return "bg-[var(--psd-review-bg)] text-[#B26A00] dark:text-amber-300";
  if (s.includes("approved"))
    return "bg-[var(--psd-approved-bg)] text-[#0A8A60] dark:text-emerald-300";
  if (s.includes("draft"))
    return "bg-[var(--psd-bg)] text-[var(--psd-body)]";
  if (s.includes("rejected"))
    return "bg-[var(--psd-returned-bg)] text-[#C02B3D] dark:text-rose-300";
  if (s.includes("forwarded") || s.includes("processed"))
    return "bg-[var(--psd-primary-light)] text-[var(--psd-primary)]";
  return "bg-[var(--psd-info-bg)] text-[#2F5BC4] dark:text-blue-300";
};

// Small KPI card, same as the other dashboards
const Kpi = ({ title, value, subtitle, icon, color }: { title: string; value: string; subtitle: string; icon: React.ReactNode; color: string }) => (
  <div className="psd-card !rounded-xl flex items-center gap-2.5 border-x-[3px] px-3 py-2" style={{ borderLeftColor: color, borderRightColor: color }}>
    <div className="flex h-8 w-8 flex-shrink-0 items-center justify-center rounded-lg" style={{ backgroundColor: `${color}1A`, color }}>
      {icon}
    </div>
    <div className="min-w-0">
      <div className="truncate text-[10px] font-bold uppercase tracking-wider text-[var(--psd-body)]">{title}</div>
      <div className="text-[19px] font-bold leading-tight tabular-nums text-[var(--psd-heading)]">{value}</div>
      <div className="truncate text-[10.5px] text-[var(--psd-muted)]">{subtitle}</div>
    </div>
  </div>
);

// Card header with the orange bars used on the other dashboards
const CardHead = ({ icon, title, action }: { icon: React.ReactNode; title: string; action?: React.ReactNode }) => (
  <div className="flex items-center justify-between border-x-[3px] border-b border-x-[var(--psd-accent)] border-b-[var(--psd-border)] bg-[var(--psd-bg)] px-3.5 py-2">
    <div className="flex items-center gap-2 text-[var(--psd-primary)]">
      {icon}
      <h3 className="text-[12px] font-bold uppercase tracking-wider text-[var(--psd-heading)]">{title}</h3>
    </div>
    {action}
  </div>
);

const getTaskRoute = (doctype: string, id: string) => {
  if (doctype === "Fund Received") return `/fund-received/${id}`;
  if (doctype === "Reimbursement") return `/reimbursement/${id}`;
  if (doctype === "Advance Settlement") return `/advance-settlement/${id}`;
  if (doctype === "Temporary Advance") return `/pending-tasks/${encodeURIComponent(doctype)}/${id}`;
  if (doctype === "Project Staff Details") return `/project-staff-joining?docname=${encodeURIComponent(id)}`;
  return `/pending-tasks/${doctype}/${id}`;
};

const formatRelativeTime = (dateStr: string) => {
  const now = new Date();
  const date = new Date(dateStr);
  const diffMs = now.getTime() - date.getTime();
  const diffMins = Math.floor(diffMs / 60000);
  if (diffMins < 1) return "just now";
  if (diffMins < 60) return `${diffMins}m ago`;
  const diffHrs = Math.floor(diffMins / 60);
  if (diffHrs < 24) return `${diffHrs}h ago`;
  const diffDays = Math.floor(diffHrs / 24);
  if (diffDays === 1) return "Yesterday";
  if (diffDays < 7) return `${diffDays}d ago`;
  return date.toLocaleDateString("en-IN", { day: "numeric", month: "short" });
};

// --- Main Component ---
export function HeadDashboard() {
  const navigate = useNavigate();
  const { currentUser } = useFrappeAuth();
  const { data: userData } = useFrappeGetDoc("User", currentUser ?? "", currentUser ? undefined : null);

  // Fetch Pending Tasks
  const { data: pendingData, isLoading: pendingLoading } = useFrappeGetCall<PendingTaskResponse>(
    "rndopsapp.rndopsapp.doctype.module_registry.module_registry.get_categorized_pending_task",
    { page_name: "pending-task" }
  );

  // Fetch Task Registry
  const { data: registryData, isLoading: registryLoading } = useFrappeGetCall<TaskRegistryResponse>(
    "rndopsapp.rndopsapp.doctype.module_registry.module_registry.get_task_registry",
    { page_name: "task-registry" }
  );

  const { roles } = useUserRoles(currentUser ?? null);
  const isHeadApprover = roles?.includes("head_approver_1") ?? false;

  // Fetch projects where current user is the head_approver (same filter as PendingTask.tsx)
  const { data: headApproverProjects } = useFrappeGetDocList("Project Registration", {
    filters: [["head_approver", "=", currentUser ?? ""]],
    fields: ["name"],
    limit: 500,
  }, isHeadApprover && currentUser ? undefined : null);

  const allowedProjectNames = React.useMemo(() => {
    if (!isHeadApprover || !headApproverProjects) return null;
    return new Set(headApproverProjects.map((p: { name: string }) => p.name));
  }, [isHeadApprover, headApproverProjects]);

  const fullName = userData?.full_name || currentUser || "Guest";
  const isLoading = pendingLoading || registryLoading;

  // --- Computed Data ---
  const pendingTasks = React.useMemo(() => {
    if (!pendingData?.message) return [];
    const records = [
      ...(pendingData.message.research ?? []),
      ...(pendingData.message.consultancy ?? []),
      ...(pendingData.message.others ?? []),
    ];
    const tasks: (TaskRecord & { doctype: string })[] = records
      .filter((r) => r.mod_vis || r.doctype === "Advance Settlement")
      .filter((r) => !(isHeadApprover && r.doctype === "Project Registration" && allowedProjectNames && !allowedProjectNames.has(r.name)))
      .map((r) => ({
        name: r.name,
        title: r.title,
        status: r.status,
        creation: r.date,
        modified: r.date,
        owner: r.owner,
        doctype: r.doctype,
      }));
    return tasks.sort((a, b) => new Date(b.modified).getTime() - new Date(a.modified).getTime());
  }, [pendingData, isHeadApprover, allowedProjectNames]);

  const registryTasks = React.useMemo(() => {
    if (!registryData?.message?.results) return [];
    const tasks: (TaskRecord & { doctype: string })[] = [];
    registryData.message.results.forEach((group) => {
      if (group.records && Array.isArray(group.records)) {
        group.records.forEach((record) => {
          if (isHeadApprover && group.doctype === "Project Registration" && allowedProjectNames && !allowedProjectNames.has(record.name)) {
            return;
          }
          tasks.push({ ...record, doctype: group.doctype });
        });
      }
    });
    return tasks.sort((a, b) => new Date(b.modified).getTime() - new Date(a.modified).getTime());
  }, [registryData, isHeadApprover, allowedProjectNames]);

  // Stats
  const totalPending = pendingTasks.length;
  const totalProcessed = registryTasks.length;

  const activeModules = React.useMemo(() => {
    const doctypes = new Set<string>();
    pendingTasks.forEach(t => doctypes.add(t.doctype));
    registryTasks.forEach(t => doctypes.add(t.doctype));
    return doctypes.size;
  }, [pendingTasks, registryTasks]);

  const recentActivityCount = React.useMemo(() => {
    const today = new Date().toDateString();
    return [...pendingTasks, ...registryTasks].filter(
      t => new Date(t.modified).toDateString() === today
    ).length;
  }, [pendingTasks, registryTasks]);

  // Module breakdown for pending tasks
  const moduleBreakdown = React.useMemo(() => {
    const counts: Record<string, number> = {};
    pendingTasks.forEach(t => {
      counts[t.doctype] = (counts[t.doctype] || 0) + 1;
    });
    return Object.entries(counts)
      .map(([doctype, count]) => ({ doctype, count }))
      .sort((a, b) => b.count - a.count);
  }, [pendingTasks]);

  const maxModuleCount = Math.max(...moduleBreakdown.map(m => m.count), 1);

  const taskRow = (task: TaskRecord & { doctype: string }, onOpen: () => void) => (
    <button
      key={task.name}
      onClick={onOpen}
      className="psd-focus group flex w-full items-center gap-3 px-3.5 py-2 text-left transition-colors hover:bg-[var(--psd-primary-light)]/40"
    >
      <div className="min-w-0 flex-1">
        <div className="mb-0.5 flex items-center gap-2">
          <span className={cn("rounded-full px-2 py-px text-[9.5px] font-bold uppercase tracking-wide", getStatusStyle(task.status))}>{task.status}</span>
          <span className="text-[10px] font-bold uppercase tracking-wide text-[var(--psd-muted)]">{task.doctype}</span>
        </div>
        <p className="truncate text-[12.5px] font-semibold text-[var(--psd-heading)]">{task.title}</p>
        <p className="text-[10.5px] text-[var(--psd-muted)]">{task.owner} · {formatRelativeTime(task.modified)}</p>
      </div>
      <ChevronRight className="h-3.5 w-3.5 flex-shrink-0 text-[var(--psd-muted)] transition-all group-hover:translate-x-0.5 group-hover:text-[var(--psd-primary)]" />
    </button>
  );

  const loadingBlock = (
    <div className="space-y-2 p-4">
      <div className="psd-loadbar" />
      {[70, 55, 80].map((w, i) => <div key={i} className="psd-shimmer h-4" style={{ width: `${w}%`, animationDelay: `${i * 120}ms` }} />)}
    </div>
  );

  const shortcuts = [
    { label: "Pending Approvals", route: "/pending-task", icon: <ClipboardCheck className="h-4 w-4" />, color: "#F47721", badge: totalPending, text: totalPending > 0 ? `${totalPending} requests awaiting your action` : "No pending approvals" },
    { label: "Department Projects", route: "/department-projects", icon: <Briefcase className="h-4 w-4" />, color: "#0DA875", badge: 0, text: "Monitor ongoing and completed projects" },
    { label: "Task Registry", route: "/task-registry", icon: <BarChart className="h-4 w-4" />, color: "#6842D9", badge: totalProcessed, text: totalProcessed > 0 ? `${totalProcessed} documents processed` : "View all processed documents" },
  ];

  return (
    <div className="psd-root min-h-screen font-sans">
      <div className="flex-1 p-0">
        <div className="w-full space-y-2.5">

          {/* Header */}
          <header className="psd-hero relative flex flex-wrap items-center justify-between gap-3 overflow-hidden rounded-lg border-[2.5px] border-transparent [background:linear-gradient(var(--psd-surface),var(--psd-surface))_padding-box,linear-gradient(135deg,#6842D9,#4775E8,#0DA875,#F59E0B,#F47721)_border-box] px-3 py-2">
            <div className="relative z-10 flex min-w-0 items-center gap-2.5">
              <div className="grid size-[30px] shrink-0 place-items-center rounded-lg bg-gradient-to-br from-[#6842D9] to-[#4775E8] text-white shadow-sm">
                <Shield className="size-4" strokeWidth={1.8} />
              </div>
              <div className="min-w-0">
                <div className="text-[10px] font-bold uppercase leading-none tracking-[0.16em] text-[var(--psd-body)]">Head of Department</div>
                <h1 className="mt-0.5 text-[16px] font-bold leading-tight tracking-[-0.01em] text-[var(--psd-heading)]">Head's Dashboard</h1>
              </div>
              <p className="hidden pl-2 text-xs text-[var(--psd-body)] md:block">
                Welcome back, <span className="font-semibold text-[var(--psd-heading)]">{fullName}</span>
              </p>
            </div>
            <div className="relative z-10 text-[var(--psd-body)]"><CurrentTime /></div>
          </header>

          {/* Shortcuts */}
          <section className="grid grid-cols-1 gap-2.5 md:grid-cols-3">
            {shortcuts.map((c) => (
              <button
                key={c.label}
                onClick={() => navigate(c.route)}
                className="psd-card psd-focus group relative flex items-center gap-3 overflow-hidden !rounded-xl border-x-[3px] px-3.5 py-2.5 text-left transition-all hover:-translate-y-0.5"
                style={{ borderLeftColor: c.color, borderRightColor: c.color }}
              >
                <div className="flex h-9 w-9 flex-shrink-0 items-center justify-center rounded-lg" style={{ backgroundColor: `${c.color}1A`, color: c.color }}>
                  {c.icon}
                </div>
                <div className="min-w-0 flex-1">
                  <h3 className="text-[13px] font-bold tracking-tight text-[var(--psd-heading)]">{c.label}</h3>
                  <p className="truncate text-[11.5px] text-[var(--psd-body)]">{c.text}</p>
                </div>
                {c.badge > 0 && (
                  <span className="rounded-full px-2 py-0.5 text-[10px] font-bold text-white" style={{ backgroundColor: c.color }}>{c.badge}</span>
                )}
                <ArrowRight className="h-4 w-4 flex-shrink-0 text-[var(--psd-muted)] transition-all group-hover:translate-x-1 group-hover:text-[var(--psd-primary)]" />
              </button>
            ))}
          </section>

          {/* KPIs */}
          <section className="grid grid-cols-2 gap-2.5 lg:grid-cols-4">
            <Kpi title="Pending" value={isLoading ? "—" : String(totalPending)} subtitle="Awaiting your approval" icon={<AlertCircle className="h-4 w-4" />} color="#F59E0B" />
            <Kpi title="Processed" value={isLoading ? "—" : String(totalProcessed)} subtitle="Approved / Forwarded" icon={<Zap className="h-4 w-4" />} color="#0DA875" />
            <Kpi title="Active Modules" value={isLoading ? "—" : String(activeModules)} subtitle="Document types in use" icon={<Layers className="h-4 w-4" />} color="#4775E8" />
            <Kpi title="Today's Activity" value={isLoading ? "—" : String(recentActivityCount)} subtitle="Modified today" icon={<Activity className="h-4 w-4" />} color="#6842D9" />
          </section>

          {/* Two-Column: Recent Pending + Recently Processed */}
          <section className="grid grid-cols-1 items-stretch gap-2.5 lg:grid-cols-2">
            <div className="psd-card flex h-full flex-col overflow-hidden !rounded-xl">
              <CardHead
                icon={<ClipboardCheck className="h-4 w-4" />}
                title="Recent Approvals Needed"
                action={<button onClick={() => navigate("/pending-task")} className="flex items-center gap-0.5 text-[11px] font-bold uppercase tracking-wide text-[var(--psd-primary)] hover:text-[var(--psd-primary-hover)]">View All <ChevronRight className="h-3 w-3" /></button>}
              />
              <div className="divide-y divide-[var(--psd-border)]">
                {isLoading ? loadingBlock : pendingTasks.length === 0 ? (
                  <div className="p-8 text-center text-[var(--psd-muted)]">
                    <ClipboardCheck className="mx-auto mb-2 h-7 w-7 opacity-40" />
                    <p className="text-xs font-bold uppercase tracking-wide">No pending approvals</p>
                    <p className="mt-0.5 text-xs">You're all caught up!</p>
                  </div>
                ) : (
                  pendingTasks.slice(0, 5).map((task) => taskRow(task, () => navigate(getTaskRoute(task.doctype, task.name))))
                )}
              </div>
            </div>

            <div className="psd-card flex h-full flex-col overflow-hidden !rounded-xl">
              <CardHead
                icon={<BarChart className="h-4 w-4" />}
                title="Recently Processed"
                action={<button onClick={() => navigate("/task-registry")} className="flex items-center gap-0.5 text-[11px] font-bold uppercase tracking-wide text-[var(--psd-primary)] hover:text-[var(--psd-primary-hover)]">View All <ChevronRight className="h-3 w-3" /></button>}
              />
              <div className="divide-y divide-[var(--psd-border)]">
                {isLoading ? loadingBlock : registryTasks.length === 0 ? (
                  <div className="p-8 text-center text-[var(--psd-muted)]">
                    <BarChart className="mx-auto mb-2 h-7 w-7 opacity-40" />
                    <p className="text-xs font-bold uppercase tracking-wide">No processed documents yet</p>
                  </div>
                ) : (
                  registryTasks.slice(0, 5).map((task) =>
                    taskRow(task, () => {
                      if (task.doctype === "Fund Received") navigate(`/fund-received/${task.name}`);
                      else if (task.doctype === "Reimbursement") navigate(`/reimbursement/${task.name}`);
                      else navigate(`/task-registry/${task.doctype}/${task.name}`);
                    }),
                  )
                )}
              </div>
            </div>
          </section>

          {/* Module Breakdown */}
          {moduleBreakdown.length > 0 && (
            <section className="psd-card overflow-hidden !rounded-xl">
              <CardHead icon={<Clock className="h-4 w-4" />} title="Pending by Module" />
              <div className="space-y-2.5 p-4">
                {moduleBreakdown.map(({ doctype, count }) => (
                  <div key={doctype} className="flex items-center gap-3">
                    <span className="w-44 flex-shrink-0 truncate text-[12px] font-semibold text-[var(--psd-heading)]">{doctype}</span>
                    <div className="h-2 flex-1 overflow-hidden rounded-full bg-[var(--psd-bg)]">
                      <div className="h-full rounded-full bg-gradient-to-r from-[#6842D9] to-[#4775E8] transition-all duration-700" style={{ width: `${(count / maxModuleCount) * 100}%` }} />
                    </div>
                    <span className="w-6 flex-shrink-0 text-right text-[12px] font-bold tabular-nums text-[var(--psd-heading)]">{count}</span>
                  </div>
                ))}
              </div>
            </section>
          )}

          {/* Footer */}
          <footer className="pb-3 pt-1 text-center text-[var(--psd-muted)]">
            <div className="flex items-center justify-center gap-1.5 text-[11px]">
              <Mail className="size-3" />
              <p>For any query, e-mail to <a href="mailto:ernd@iitg.ac.in" className="font-bold text-[var(--psd-primary)] hover:underline">ernd@iitg.ac.in</a></p>
            </div>
          </footer>
        </div>
      </div>
    </div>
  );
}
