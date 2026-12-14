import { useMemo, useEffect, useState } from "react";
import type { ElementType } from "react";
import { useNavigate } from "react-router-dom";
import { useFrappeAuth, useFrappeGetDoc, useFrappeGetCall } from "frappe-react-sdk";
import { cn } from "@/lib/utils";
import "@/pages/dashboards/projectStaffDashboard.css";
import { AnnouncementsPanel } from "@/components/dashboard/AnnouncementsPanel";
import { getPendingTaskRoute } from "@/utils/applicationRoutes";
import { vendorPaymentAPI } from "@/services/apiService";
import { FRAPPE_BASE_URL } from "@/utils/frappeUrl";
import {
  FolderKanban, ClipboardList, Layers, Activity,
  AlertCircle, Zap, BarChart3, ChevronRight, Search,
  Filter, X, ArrowRight, FileText, Banknote,
  Receipt, Clock, TrendingUp, CheckCircle2, Eye, IndianRupee,
} from "lucide-react";

// ─── Types ───────────────────────────────────────────────────────────────────

interface TaskRecord { name: string; title: string; status: string; creation: string; modified: string; owner: string; }
interface TaskGroup { doctype: string; records: TaskRecord[]; mod_vis?: number; }
// Row shape returned by work_intelligence.get_my_work (status=pending).
interface MyWorkRecord {
  form: string; name: string; title: string; state: string; docstatus: number;
  owner: string; owner_name?: string; creation: string; modified: string;
  queue?: "action_needed" | "follow_up"; actions?: string[]; tier?: string; category?: string;
}
interface MyWorkResponse { message: { status: string; pending?: { total_count: number; has_next: boolean; records: MyWorkRecord[]; counts_by_queue?: { action_needed: number; follow_up: number } } } }
interface VendorPaymentRow {
  name: string; project_number?: string; name_of_vendor?: string; invoice_bill_no?: string;
  workflow_state?: string; total_amount?: number; modified: string;
}
interface TaskRegistryResponse { message: { results: TaskGroup[]; pagination: unknown; filters: unknown }; }

// ─── Helpers ─────────────────────────────────────────────────────────────────

const getAgeDays = (d: string) => (Date.now() - new Date(d).getTime()) / 86400000;

const getPriority = (d: string) => {
  const age = getAgeDays(d);
  if (age > 3) return { label: "High",   dot: "bg-[var(--psd-returned)]", badge: "bg-[var(--psd-returned-bg)] text-[#C02B3D] dark:text-rose-300" };
  if (age > 1) return { label: "Medium", dot: "bg-[var(--psd-review)]",   badge: "bg-[var(--psd-review-bg)] text-[#B26A00] dark:text-amber-300" };
  return             { label: "Normal",  dot: "bg-[var(--psd-approved)]", badge: "bg-[var(--psd-approved-bg)] text-[#0A8A60] dark:text-emerald-300" };
};

const getStatusStyle = (s: string) => {
  const l = s?.toLowerCase() || "";
  if (["pending", "under review", "approval pending"].some(t => l.includes(t)))
    return "bg-[var(--psd-review-bg)] text-[#B26A00] dark:text-amber-300 border border-[var(--psd-review)]/40";
  if (l.includes("approved"))
    return "bg-[var(--psd-approved-bg)] text-[#0A8A60] dark:text-emerald-300 border border-[var(--psd-approved)]/40";
  if (l.includes("draft"))
    return "bg-[var(--psd-bg)] text-[var(--psd-body)] border border-[var(--psd-border)]";
  if (l.includes("rejected"))
    return "bg-[var(--psd-returned-bg)] text-[#C02B3D] dark:text-rose-300 border border-[var(--psd-returned)]/40";
  if (l.includes("forwarded") || l.includes("processed"))
    return "bg-[var(--psd-primary-light)] text-[var(--psd-primary)] border border-[var(--psd-primary)]/35";
  return "bg-[var(--psd-info-bg)] text-[#2F5BC4] dark:text-blue-300 border border-[var(--psd-info)]/35";
};

const fmtTime = (dateStr: string) => {
  const m = Math.floor((Date.now() - new Date(dateStr).getTime()) / 60000);
  if (m < 1) return "just now";
  if (m < 60) return `${m}m ago`;
  const h = Math.floor(m / 60);
  if (h < 24) return `${h}h ago`;
  const d = Math.floor(h / 24);
  if (d === 1) return "Yesterday";
  if (d < 7) return `${d}d ago`;
  return new Date(dateStr).toLocaleDateString("en-IN", { day: "numeric", month: "short" });
};

// ─── Sub-components ───────────────────────────────────────────────────────────

function Spinner() {
  return (
    <div className="space-y-2 p-4">
      <div className="psd-loadbar" />
      {[70, 55, 80].map((w, i) => (
        <div key={i} className="psd-shimmer h-4" style={{ width: `${w}%`, animationDelay: `${i * 120}ms` }} />
      ))}
    </div>
  );
}

function EmptyState({ icon: Icon, message }: { icon: ElementType; message: string }) {
  return (
    <div className="py-10 flex flex-col items-center text-[var(--psd-muted)]">
      <Icon className="h-8 w-8 mb-2 opacity-40" />
      <p className="text-[12.5px] font-medium">{message}</p>
    </div>
  );
}

function KpiCard({ title, value, subtitle, icon: Icon, accentColor, onClick }: {
  title: string; value: string; subtitle: string; icon: ElementType;
  accentColor: string; bgClass?: string; textClass?: string; onClick?: () => void;
}) {
  return (
    <div
      onClick={onClick}
      className={cn(
        "psd-card !rounded-xl border-l-[3px] border-r-[3px] px-3 py-2 flex items-center gap-2.5 transition-all duration-150",
        onClick && "cursor-pointer hover:-translate-y-0.5 select-none",
      )}
      style={{ borderLeftColor: accentColor, borderRightColor: accentColor }}
    >
      <div
        className="w-8 h-8 rounded-lg flex items-center justify-center flex-shrink-0"
        style={{ backgroundColor: `${accentColor}1A`, color: accentColor }}
      >
        <Icon className="h-4 w-4" />
      </div>
      <div className="min-w-0">
        <div className="text-[10px] font-bold text-[var(--psd-body)] uppercase tracking-wider truncate">{title}</div>
        <div className="text-[19px] font-bold tracking-tight leading-tight tabular-nums text-[var(--psd-heading)]">{value}</div>
        <div className="text-[10.5px] text-[var(--psd-muted)] truncate">{subtitle}</div>
      </div>
    </div>
  );
}

// The clock ticks every second, so it lives in its own component: only this small chip re-renders,
// not the whole dashboard (which made the lists and cards flicker).
function LiveClock() {
  const [t, setT] = useState(new Date());
  useEffect(() => {
    const id = setInterval(() => setT(new Date()), 1000);
    return () => clearInterval(id);
  }, []);
  return <>{t.toLocaleTimeString("en-US", { hour: "2-digit", minute: "2-digit", second: "2-digit" })}</>;
}

// Dashboard data is loaded once and kept: no refetch on focus, reconnect or re-render
const STABLE_FETCH = {
  revalidateOnFocus: false,
  revalidateOnReconnect: false,
  revalidateIfStale: false,
  dedupingInterval: 10 * 60 * 1000,
  keepPreviousData: true,
} as const;
const VENDOR_PENDING_PARAMS = { page_length: 50 };
const MY_WORK_PARAMS = { status: "pending", page: 1, page_size: 100 };
const TASK_REGISTRY_PARAMS = { page_name: "task-registry" };

// ─── Main Component ───────────────────────────────────────────────────────────

export function RndStaffDashboard() {
  const navigate = useNavigate();
  const { currentUser } = useFrappeAuth();
  const { data: userData } = useFrappeGetDoc("User", currentUser ?? "", currentUser ? undefined : null);

  const { data: pendingData, isLoading: pendingLoading } = useFrappeGetCall<MyWorkResponse>(
    "rndopsapp.rndopsapp.work_intelligence.get_my_work", MY_WORK_PARAMS, undefined, STABLE_FETCH
  );
  const { data: registryData, isLoading: registryLoading } = useFrappeGetCall<TaskRegistryResponse>(
    "rndopsapp.rndopsapp.doctype.module_registry.module_registry.get_task_registry", TASK_REGISTRY_PARAMS, undefined, STABLE_FETCH
  );

  // Vendor Payments waiting on this user — for staff, the ones to commit before forwarding.
  const { data: vendorPaymentData, isLoading: vendorPaymentLoading } = useFrappeGetCall<{ message: VendorPaymentRow[] }>(
    vendorPaymentAPI.getPending, VENDOR_PENDING_PARAMS, "dashboard-vendor-payments-pending", STABLE_FETCH
  );
  const vendorPayments = vendorPaymentData?.message ?? [];

  // Greeting and date are fixed for the visit; only the small LiveClock chip ticks
  const [liveTime] = useState(new Date());
  const [search, setSearch]           = useState("");
  const [moduleFilter, setModuleFilter] = useState("");
  const [statusFilter, setStatusFilter] = useState("");
  const [priorityFilter, setPriorityFilter] = useState("");
  const [showFilters, setShowFilters]   = useState(false);

  const fullName = (userData?.full_name || currentUser || "Guest") as string;
  const initials = fullName.split(" ").map((n: string) => n[0]).slice(0, 2).join("").toUpperCase();
  const greeting = liveTime.getHours() < 12 ? "Good morning" : liveTime.getHours() < 17 ? "Good afternoon" : "Good evening";
  const isLoading = pendingLoading || registryLoading;

  // Per-module counts need every pending record, not just page 1: load the remaining pages in the background.
  const [extraRecords, setExtraRecords] = useState<MyWorkRecord[]>([]);
  const hasNextPage = pendingData?.message?.pending?.has_next;
  useEffect(() => {
    if (!hasNextPage) { setExtraRecords([]); return; }
    let cancelled = false;
    (async () => {
      const acc: MyWorkRecord[] = [];
      for (let page = 2; page <= 30; page++) {
        try {
          const res = await fetch(
            `${FRAPPE_BASE_URL}/api/method/rndopsapp.rndopsapp.work_intelligence.get_my_work?status=pending&page=${page}&page_size=100`,
            { credentials: "include", headers: { Accept: "application/json" } }
          );
          if (!res.ok) break;
          const pg = (await res.json())?.message?.pending;
          acc.push(...(pg?.records ?? []));
          if (cancelled) return;
          setExtraRecords([...acc]);
          if (!pg?.has_next) break;
        } catch { break; }
      }
    })();
    return () => { cancelled = true; };
  }, [hasNextPage]);

  // Every loaded page, not just page 1: get_my_work orders pages by the user's history with each
  // form, so a form nobody has worked on yet (e.g. a newly added module) only appears on later pages.
  const pendingTasks = useMemo(() => {
    const seen = new Set<string>();
    const records = [...(pendingData?.message?.pending?.records ?? []), ...extraRecords].filter(r => {
      const k = `${r.form}::${r.name}`;
      if (seen.has(k)) return false;
      seen.add(k);
      return true;
    });
    const tasks: (TaskRecord & { doctype: string })[] = records.map(r => ({
      name: r.name, title: r.title || r.name, status: r.state,
      creation: r.creation, modified: r.modified, owner: r.owner_name || r.owner, doctype: r.form,
    }));
    return tasks.sort((a, b) => new Date(b.modified).getTime() - new Date(a.modified).getTime());
  }, [pendingData, extraRecords]);

  const registryTasks = useMemo(() => {
    if (!registryData?.message?.results) return [];
    const tasks: (TaskRecord & { doctype: string })[] = [];
    registryData.message.results.forEach(g => {
      if (Array.isArray(g.records)) g.records.forEach(r => tasks.push({ ...r, doctype: g.doctype }));
    });
    return tasks.sort((a, b) => new Date(b.modified).getTime() - new Date(a.modified).getTime());
  }, [registryData]);

  const totalPending   = pendingData?.message?.pending?.total_count ?? pendingTasks.length;
  const totalProcessed = registryTasks.length;
  const staleCount     = useMemo(() => pendingTasks.filter(t => getAgeDays(t.modified) > 3).length, [pendingTasks]);
  const freshCount     = useMemo(() => pendingTasks.filter(t => getAgeDays(t.modified) < 1).length, [pendingTasks]);
  const agingCount     = useMemo(() => pendingTasks.filter(t => { const a = getAgeDays(t.modified); return a >= 1 && a <= 3; }).length, [pendingTasks]);
  const todayCount     = useMemo(() => {
    const d = new Date().toDateString();
    return [...pendingTasks, ...registryTasks].filter(t => new Date(t.modified).toDateString() === d).length;
  }, [pendingTasks, registryTasks]);
  const activeModules  = useMemo(() => {
    const s = new Set<string>(); [...pendingTasks, ...registryTasks].forEach(t => s.add(t.doctype)); return s.size;
  }, [pendingTasks, registryTasks]);
  const avgAge = useMemo(() =>
    pendingTasks.length ? pendingTasks.reduce((s, t) => s + getAgeDays(t.modified), 0) / pendingTasks.length : 0,
    [pendingTasks]
  );

  const moduleBreakdown = useMemo(() => {
    const seen = new Set<string>();
    const counts: Record<string, number> = {};
    [...(pendingData?.message?.pending?.records ?? []), ...extraRecords].forEach(r => {
      const k = `${r.form}::${r.name}`;
      if (seen.has(k)) return;
      seen.add(k);
      counts[r.form] = (counts[r.form] || 0) + 1;
    });
    return Object.entries(counts).map(([doctype, count]) => ({ doctype, count })).sort((a, b) => b.count - a.count);
  }, [pendingData, extraRecords]);
  const maxCount = Math.max(...moduleBreakdown.map(m => m.count), 1);

  const allModules  = useMemo(() => [...new Set(pendingTasks.map(t => t.doctype))], [pendingTasks]);
  const allStatuses = useMemo(() => [...new Set(pendingTasks.map(t => t.status))], [pendingTasks]);

  const filteredTasks = useMemo(() => pendingTasks.filter(t => {
    if (search && !t.title.toLowerCase().includes(search.toLowerCase()) && !t.doctype.toLowerCase().includes(search.toLowerCase())) return false;
    if (moduleFilter && t.doctype !== moduleFilter) return false;
    if (statusFilter && t.status !== statusFilter) return false;
    if (priorityFilter && getPriority(t.modified).label !== priorityFilter) return false;
    return true;
  }), [pendingTasks, search, moduleFilter, statusFilter, priorityFilter]);

  const activeFilterCount = [search, moduleFilter, statusFilter, priorityFilter].filter(Boolean).length;
  const clearFilters = () => { setSearch(""); setModuleFilter(""); setStatusFilter(""); setPriorityFilter(""); };

  const quickActions = [
    { label: "Pending Tasks",  icon: ClipboardList, route: "/pending-task",   color: "#F47721" },
    { label: "Task Registry",  icon: FolderKanban,  route: "/task-registry",  color: "#4775E8" },
    { label: "Fund Received",  icon: Banknote,      route: "/fund-received",  color: "#0DA875" },
    { label: "Reimbursements", icon: Receipt,       route: "/reimbursement",  color: "#6842D9" },
  ];

  return (
    <div className="psd-root min-h-screen font-sans text-[14px]">
      <div className="px-0 pt-0 pb-4">

        {/* ─── Header ─── */}
        <header className="psd-hero relative mb-2.5 flex flex-wrap items-center justify-between gap-3 overflow-hidden rounded-lg border-[2.5px] border-transparent [background:linear-gradient(var(--psd-surface),var(--psd-surface))_padding-box,linear-gradient(135deg,#6842D9,#4775E8,#0DA875,#F59E0B,#F47721)_border-box] px-3 py-2">
          <div className="relative z-10 flex items-center gap-2.5 min-w-0">
            <div className="grid size-[30px] shrink-0 place-items-center rounded-lg bg-gradient-to-br from-[#6842D9] to-[#4775E8] text-white shadow-sm">
              <ClipboardList className="size-4" strokeWidth={1.8} />
            </div>
            <div className="min-w-0">
              <div className="text-[10px] font-bold uppercase leading-none tracking-[0.16em] text-[var(--psd-body)]">R&D Staff</div>
              <h1 className="mt-0.5 text-[16px] font-bold leading-tight tracking-[-0.01em] text-[var(--psd-heading)]">R&D Operations</h1>
            </div>
            <p className="hidden pl-2 text-xs text-[var(--psd-body)] lg:block truncate">
              {greeting}, <span className="font-semibold text-[var(--psd-heading)]">{fullName.split(" ")[0]}</span>
              <span> · {liveTime.toLocaleDateString("en-US", { weekday: "long", month: "long", day: "numeric" })}</span>
            </p>
          </div>

          <div className="relative z-10 flex items-center gap-2 flex-shrink-0">
            <div className="hidden md:flex items-center gap-2 bg-[var(--psd-surface)] border border-[var(--psd-border)] rounded-lg px-2.5 h-8 w-48 focus-within:border-[var(--psd-primary)] transition-colors">
              <Search className="h-3.5 w-3.5 text-[var(--psd-muted)] flex-shrink-0" />
              <input
                value={search}
                onChange={e => setSearch(e.target.value)}
                placeholder="Search tasks…"
                className="bg-transparent text-[12px] text-[var(--psd-heading)] placeholder:text-[var(--psd-muted)] outline-none w-full"
              />
              {search && (
                <button onClick={() => setSearch("")} aria-label="Clear search">
                  <X className="h-3 w-3 text-[var(--psd-muted)] hover:text-[var(--psd-heading)]" />
                </button>
              )}
            </div>
            <div className="hidden sm:flex items-center gap-1.5 text-[10.5px] text-[var(--psd-body)] font-mono bg-[var(--psd-surface)] px-2.5 h-8 rounded-lg border border-[var(--psd-border)]">
              <span className="w-1.5 h-1.5 rounded-full bg-[var(--psd-approved)] animate-pulse flex-shrink-0" />
              <LiveClock />
            </div>
            <div className="w-8 h-8 rounded-lg bg-gradient-to-br from-[#6842D9] to-[#4775E8] flex items-center justify-center text-white text-[11px] font-bold flex-shrink-0">
              {initials}
            </div>
          </div>
        </header>

        {/* ─── KPI Cards ─── */}
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-2.5 mb-2.5">
          <KpiCard
            title="Pending Tasks"
            value={isLoading ? "—" : String(totalPending)}
            subtitle={isLoading ? "Loading…" : `${freshCount} fresh today`}
            icon={AlertCircle}
            accentColor="#F47721"
            bgClass="bg-[var(--psd-primary-light)]"
            textClass="text-[var(--psd-primary)]"
            onClick={() => navigate("/pending-task")}
          />
          <KpiCard
            title="Processed"
            value={isLoading ? "—" : String(totalProcessed)}
            subtitle="Total handled"
            icon={CheckCircle2}
            accentColor="#4775E8"
            bgClass="bg-[var(--psd-info-bg)]"
            textClass="text-[var(--psd-info)]"
            onClick={() => navigate("/task-registry")}
          />
          <KpiCard
            title="Active Modules"
            value={isLoading ? "—" : String(activeModules)}
            subtitle={`${moduleBreakdown.length} with pending`}
            icon={Layers}
            accentColor="#6842D9"
            bgClass="bg-[var(--psd-primary-light)]"
            textClass="text-[var(--psd-primary)]"
          />
          <KpiCard
            title="Today's Activity"
            value={isLoading ? "—" : String(todayCount)}
            subtitle="Modified today"
            icon={Activity}
            accentColor="#0DA875"
            bgClass="bg-emerald-50 dark:bg-emerald-950/20"
            textClass="text-emerald-600 dark:text-emerald-400"
          />
          <KpiCard
            title="Overdue Tasks"
            value={isLoading ? "—" : String(staleCount)}
            subtitle="Older than 3 days"
            icon={Clock}
            accentColor={staleCount > 0 ? "#F04455" : "#0DA875"}
            bgClass={staleCount > 0 ? "bg-red-50 dark:bg-red-950/20" : "bg-emerald-50 dark:bg-emerald-950/20"}
            textClass={staleCount > 0 ? "text-red-500 dark:text-red-400" : "text-emerald-600 dark:text-emerald-400"}
          />
        </div>

        {/* ─── Content Grid ─── */}
        <div className="grid grid-cols-1 items-start xl:grid-cols-[1fr_280px] gap-2.5">

          {/* Left: Pending Tasks + Recent Activity */}
          <div className="grid min-w-0 grid-cols-1 items-stretch gap-2.5 lg:grid-cols-2">

            {/* My Pending Tasks */}
            <div className="psd-card !rounded-xl overflow-hidden flex h-full flex-col">

              {/* Card header */}
              <div className="flex items-center justify-between px-3.5 py-2 border-b border-x-[3px] border-b-[var(--psd-border)] border-x-[var(--psd-accent)] bg-[var(--psd-bg)]">
                <div className="flex items-center gap-2.5 flex-wrap">
                  <div className="w-6 h-6 bg-[var(--psd-primary-light)] rounded-lg flex items-center justify-center flex-shrink-0">
                    <ClipboardList className="h-3.5 w-3.5 text-[var(--psd-primary)]" />
                  </div>
                  <span className="text-[13px] font-bold text-[var(--psd-heading)]">My Pending Tasks</span>
                  {!isLoading && totalPending > 0 && (
                    <span className="px-2 py-0.5 rounded-md bg-[var(--psd-primary-light)] text-[var(--psd-primary)] text-[10px] font-bold">{totalPending}</span>
                  )}
                  {!isLoading && staleCount > 0 && (
                    <span className="px-2 py-0.5 rounded-md bg-[var(--psd-returned-bg)] text-[#C02B3D] dark:text-rose-300 text-[10px] font-bold border border-[var(--psd-returned)]/40">
                      {staleCount} overdue
                    </span>
                  )}
                </div>
                <div className="flex items-center gap-2 flex-shrink-0">
                  <button
                    onClick={() => setShowFilters(v => !v)}
                    className={cn(
                      "flex items-center gap-1.5 text-[11px] font-bold px-3 py-1.5 rounded-lg border transition-colors",
                      showFilters
                        ? "bg-[var(--psd-primary-light)] border-[var(--psd-primary)]/30 text-[var(--psd-primary)]"
                        : "bg-[var(--psd-bg)] border-transparent text-[var(--psd-body)] hover:border-[#E4E4E7] dark:hover:border-[#52525B]"
                    )}
                  >
                    <Filter className="h-3 w-3" />
                    Filters
                    {activeFilterCount > 0 && (
                      <span className="w-4 h-4 rounded-full bg-[var(--psd-primary)] text-white text-[9px] font-extrabold flex items-center justify-center">
                        {activeFilterCount}
                      </span>
                    )}
                  </button>
                  <button
                    onClick={() => navigate("/pending-task")}
                    className="flex items-center gap-1 text-[11px] font-bold text-[var(--psd-primary)] hover:text-[var(--psd-primary-hover)] transition-colors"
                  >
                    View all <ChevronRight className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>

              {/* Filters panel */}
              {showFilters && (
                <div className="px-4 py-2 border-b border-[var(--psd-border)] bg-[var(--psd-bg)] flex flex-wrap gap-2 items-center">
                  {/* Mobile search */}
                  <div className="flex md:hidden items-center gap-2 bg-[var(--psd-surface)] border border-[var(--psd-border)] rounded-lg px-3 py-1.5 flex-1 min-w-[140px]">
                    <Search className="h-3 w-3 text-[#A1A1AA] flex-shrink-0" />
                    <input
                      value={search}
                      onChange={e => setSearch(e.target.value)}
                      placeholder="Search…"
                      className="bg-transparent text-[12px] outline-none w-full text-[var(--psd-heading)] placeholder-[#A1A1AA]"
                    />
                  </div>

                  <select
                    value={moduleFilter}
                    onChange={e => setModuleFilter(e.target.value)}
                    className="text-[11px] font-semibold bg-[var(--psd-surface)] border border-[var(--psd-border)] rounded-lg px-2.5 py-1.5 text-[var(--psd-heading)] outline-none cursor-pointer"
                  >
                    <option value="">All Modules</option>
                    {allModules.map(m => <option key={m} value={m}>{m}</option>)}
                  </select>

                  <select
                    value={statusFilter}
                    onChange={e => setStatusFilter(e.target.value)}
                    className="text-[11px] font-semibold bg-[var(--psd-surface)] border border-[var(--psd-border)] rounded-lg px-2.5 py-1.5 text-[var(--psd-heading)] outline-none cursor-pointer"
                  >
                    <option value="">All Statuses</option>
                    {allStatuses.map(s => <option key={s} value={s}>{s}</option>)}
                  </select>

                  <select
                    value={priorityFilter}
                    onChange={e => setPriorityFilter(e.target.value)}
                    className="text-[11px] font-semibold bg-[var(--psd-surface)] border border-[var(--psd-border)] rounded-lg px-2.5 py-1.5 text-[var(--psd-heading)] outline-none cursor-pointer"
                  >
                    <option value="">All Priorities</option>
                    <option value="High">High</option>
                    <option value="Medium">Medium</option>
                    <option value="Normal">Normal</option>
                  </select>

                  {activeFilterCount > 0 && (
                    <button
                      onClick={clearFilters}
                      className="flex items-center gap-1 text-[11px] font-bold text-[var(--psd-body)] hover:text-red-500 transition-colors"
                    >
                      <X className="h-3 w-3" /> Clear
                    </button>
                  )}
                </div>
              )}

              {/* Task rows */}
              {isLoading ? <Spinner /> : filteredTasks.length === 0 ? (
                <EmptyState
                  icon={ClipboardList}
                  message={activeFilterCount > 0 ? "No tasks match your filters" : "All clear — no pending tasks"}
                />
              ) : (
                <>
                  <div className="divide-y divide-[var(--psd-border)]">
                    {filteredTasks.slice(0, 6).map(task => {
                      const priority = getPriority(task.modified);
                      return (
                        <div
                          key={task.name}
                          className="flex items-center gap-3 px-4 py-1.5 hover:bg-[var(--psd-primary-light)]/40 transition-colors"
                        >
                          {/* Priority dot */}
                          <span className={cn("w-2 h-2 rounded-full flex-shrink-0 mt-0.5", priority.dot)} />

                          {/* Info block */}
                          <div className="flex-1 min-w-0">
                            <div className="flex items-center gap-2 mb-0.5 min-w-0">
                              <span className="text-[10.5px] font-bold px-1.5 py-0.5 rounded bg-[var(--psd-primary-light)] text-[var(--psd-primary)] border border-[var(--psd-primary)]/35 flex-shrink-0 whitespace-nowrap">
                                {task.doctype}
                              </span>
                              <span className="text-[13px] font-semibold text-[var(--psd-heading)] truncate min-w-0" title={task.title}>{task.title}</span>
                              <span className={cn("text-[10px] font-bold px-1.5 py-0.5 rounded flex-shrink-0 ml-auto", priority.badge)}>
                                {priority.label}
                              </span>
                            </div>
                            <div className="flex items-center gap-2 text-[11px] text-[var(--psd-muted)] whitespace-nowrap overflow-hidden">
                              <span className="font-bold text-[var(--psd-heading)]">{task.owner}</span>
                              <span>·</span>
                              <span className="font-mono">{fmtTime(task.modified)}</span>
                            </div>
                          </div>

                          {/* Status badge */}
                          <span className={cn("hidden 2xl:inline-flex px-2 py-1 rounded-lg text-[10px] font-bold flex-shrink-0 whitespace-nowrap", getStatusStyle(task.status))}>
                            {task.status}
                          </span>

                          {/* CTA */}
                          <button
                            onClick={() => navigate(getPendingTaskRoute(task.doctype, task.name))}
                            className="flex items-center gap-1 text-[11px] font-bold px-3 py-1.5 bg-[var(--psd-primary)] text-white hover:bg-[var(--psd-primary-hover)] rounded-lg transition-all flex-shrink-0"
                          >
                            Review <ArrowRight className="h-3 w-3" />
                          </button>
                        </div>
                      );
                    })}
                  </div>
                  {filteredTasks.length > 6 && (
                    <div className="px-4 py-2 border-t border-[var(--psd-border)] bg-[var(--psd-bg)]">
                      <button onClick={() => navigate("/pending-task")} className="text-[11px] font-bold text-[var(--psd-primary)] hover:text-[var(--psd-primary-hover)] transition-colors">
                        + {filteredTasks.length - 6} more tasks →
                      </button>
                    </div>
                  )}
                </>
              )}
            </div>

            {/* Recent Activity */}
            <div className="psd-card !rounded-xl overflow-hidden flex h-full flex-col">
              <div className="flex items-center justify-between px-3.5 py-2 border-b border-x-[3px] border-b-[var(--psd-border)] border-x-[var(--psd-accent)] bg-[var(--psd-bg)]">
                <div className="flex items-center gap-2.5">
                  <div className="w-6 h-6 bg-[var(--psd-info-bg)] rounded-lg flex items-center justify-center">
                    <FolderKanban className="h-3.5 w-3.5 text-[var(--psd-info)]" />
                  </div>
                  <span className="text-[13px] font-bold text-[var(--psd-heading)]">Recent Activity</span>
                  {!isLoading && totalProcessed > 0 && (
                    <span className="px-2 py-0.5 rounded-md bg-[var(--psd-primary-light)] text-[var(--psd-primary)] text-[10px] font-bold">{totalProcessed}</span>
                  )}
                </div>
                <button onClick={() => navigate("/task-registry")} className="flex items-center gap-1 text-[11px] font-bold text-[var(--psd-primary)] hover:text-[var(--psd-primary-hover)] transition-colors">
                  View all <ChevronRight className="h-3.5 w-3.5" />
                </button>
              </div>
              {isLoading ? <Spinner /> : registryTasks.length === 0 ? (
                <EmptyState icon={FolderKanban} message="No processed documents yet" />
              ) : (
                <div className="divide-y divide-[var(--psd-border)]">
                  {registryTasks.slice(0, 6).map(task => (
                    <button
                      key={task.name}
                      onClick={() => {
                        if (task.doctype === "Fund Received") navigate(`/fund-received/${task.name}`);
                        else if (task.doctype === "Reimbursement") navigate(`/reimbursement/${task.name}`);
                        else navigate(`/task-registry/${task.doctype}/${task.name}`);
                      }}
                      className="w-full flex items-center gap-3 px-4 py-2 hover:bg-[var(--psd-primary-light)]/40 transition-colors group text-left"
                    >
                      <div className="w-7 h-7 rounded-lg bg-[var(--psd-bg)] flex items-center justify-center flex-shrink-0">
                        <FileText className="h-3.5 w-3.5 text-[var(--psd-muted)]" />
                      </div>
                      <div className="flex-1 min-w-0">
                        <p className="text-[12px] font-semibold text-[var(--psd-heading)] truncate">{task.title}</p>
                        <p className="text-[11px] text-[var(--psd-muted)] truncate mt-0.5">{task.doctype} · {task.owner}</p>
                      </div>
                      <span className={cn("hidden 2xl:inline-flex px-2 py-0.5 rounded text-[10px] font-bold flex-shrink-0 whitespace-nowrap", getStatusStyle(task.status))}>
                        {task.status}
                      </span>
                      <span className="text-[11px] text-[var(--psd-muted)] flex-shrink-0 font-mono">{fmtTime(task.modified)}</span>
                      <Eye className="h-3.5 w-3.5 text-[#D4D4D8] group-hover:text-[var(--psd-info)] flex-shrink-0 transition-colors" />
                    </button>
                  ))}
                </div>
              )}
            </div>

            {/* Pending by Module */}
            <div className="psd-card !rounded-xl overflow-hidden lg:col-span-2">
              <div className="flex items-center justify-between px-3.5 py-2 border-b border-x-[3px] border-b-[var(--psd-border)] border-x-[var(--psd-accent)] bg-[var(--psd-bg)]">
                <div className="flex items-center gap-2.5">
                  <div className="w-6 h-6 bg-[var(--psd-primary-light)] rounded-lg flex items-center justify-center">
                    <Layers className="h-3.5 w-3.5 text-[var(--psd-primary)]" />
                  </div>
                  <span className="text-[13px] font-bold text-[var(--psd-heading)]">My Pending by Module</span>
                  {!isLoading && moduleBreakdown.length > 0 && (
                    <span className="px-2 py-0.5 rounded-md bg-[var(--psd-primary-light)] text-[var(--psd-primary)] text-[10px] font-bold">{moduleBreakdown.length}</span>
                  )}
                </div>
              </div>
              {isLoading ? <Spinner /> : moduleBreakdown.length === 0 ? (
                <EmptyState icon={Layers} message="No pending tasks in any module" />
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-x-6 gap-y-2.5 p-4">
                  {moduleBreakdown.map(m => (
                    <button
                      key={m.doctype}
                      onClick={() => { setModuleFilter(m.doctype); }}
                      className="text-left group"
                    >
                      <div className="flex items-center justify-between mb-1">
                        <span className="text-[12px] font-semibold text-[var(--psd-heading)] truncate">{m.doctype}</span>
                        <span className="text-[12px] font-bold tabular-nums text-[var(--psd-primary)]">{m.count}</span>
                      </div>
                      <div className="h-1.5 rounded-full bg-[var(--psd-bg)] overflow-hidden">
                        <div className="h-full rounded-full bg-[var(--psd-primary)] transition-all" style={{ width: `${(m.count / maxCount) * 100}%` }} />
                      </div>
                    </button>
                  ))}
                </div>
              )}
            </div>
          </div>

          {/* ─── Right Sidebar ─── */}
          <div className="space-y-2.5">

            {/* Vendor Payment — commit window */}
            <div className="psd-card !rounded-xl overflow-hidden">
              <div className="flex items-center justify-between gap-2 px-3.5 py-2 border-b border-x-[3px] border-b-[var(--psd-border)] border-x-[var(--psd-accent)] bg-[var(--psd-bg)]">
                <div className="flex items-center gap-2.5 min-w-0">
                  <div className="w-6 h-6 bg-[var(--psd-primary-light)] rounded-lg flex items-center justify-center flex-shrink-0">
                    <IndianRupee className="h-3.5 w-3.5 text-[var(--psd-primary)]" />
                  </div>
                  <span className="text-[13px] font-bold text-[var(--psd-heading)] truncate">Vendor Payments to Commit</span>
                </div>
                <button onClick={() => navigate("/vendor-payment")} className="text-[11px] font-semibold text-[var(--psd-primary)] hover:underline flex-shrink-0">
                  View all
                </button>
              </div>
              {vendorPaymentLoading && !vendorPaymentData ? <Spinner /> : vendorPayments.length === 0 ? (
                <EmptyState icon={IndianRupee} message="Nothing to commit" />
              ) : (
                <div className="divide-y divide-[var(--psd-border)]">
                  {vendorPayments.slice(0, 5).map(vp => (
                    <button
                      key={vp.name}
                      onClick={() => navigate(`/vendor-payment/${encodeURIComponent(vp.name)}`)}
                      className="w-full flex items-center justify-between gap-3 px-4 py-2.5 text-left hover:bg-[var(--psd-primary-light)]/40 transition-colors"
                    >
                      <div className="min-w-0">
                        <p className="text-[12px] font-semibold text-[var(--psd-heading)] truncate">{vp.name_of_vendor || vp.name}</p>
                        <p className="text-[11px] text-[var(--psd-muted)] truncate mt-0.5">
                          {vp.project_number || "—"} · {vp.workflow_state}
                        </p>
                      </div>
                      <div className="text-right flex-shrink-0">
                        <p className="text-[12px] font-extrabold text-[var(--psd-heading)] tabular-nums">
                          ₹{(Number(vp.total_amount) || 0).toLocaleString("en-IN")}
                        </p>
                        <p className="text-[10px] text-[var(--psd-muted)] font-mono">{fmtTime(vp.modified)}</p>
                      </div>
                    </button>
                  ))}
                  {vendorPayments.length > 5 && (
                    <button onClick={() => navigate("/vendor-payment")} className="w-full px-4 py-2 text-[11px] font-semibold text-[#71717A] hover:text-[var(--psd-primary)] text-center">
                      +{vendorPayments.length - 5} more
                    </button>
                  )}
                </div>
              )}
            </div>

            {/* Announcements (same ones as the bell; opening one marks it read) */}
            {currentUser && <AnnouncementsPanel user={currentUser} />}

            {/* Workload Summary */}
            <div className="psd-card !rounded-xl p-4">
              <div className="flex items-center gap-2 mb-4">
                <TrendingUp className="h-4 w-4 text-[var(--psd-body)]" />
                <span className="text-[12px] font-bold text-[var(--psd-body)] uppercase tracking-widest">Workload Summary</span>
              </div>
              <div className="space-y-3">
                {[
                  { label: "Fresh (<1d)",    value: freshCount,  dot: "bg-emerald-400" },
                  { label: "Aging (1–3d)",   value: agingCount,  dot: "bg-amber-400" },
                  { label: "Overdue (>3d)",  value: staleCount,  dot: "bg-red-500" },
                ].map(({ label, value, dot }) => (
                  <div key={label} className="flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      <span className={cn("w-2 h-2 rounded-full flex-shrink-0", dot)} />
                      <span className="text-[12px] text-[var(--psd-body)]">{label}</span>
                    </div>
                    <span className="text-[12px] font-bold text-[var(--psd-heading)] tabular-nums">
                      {isLoading ? "—" : value}
                    </span>
                  </div>
                ))}
                {!isLoading && totalPending > 0 && (
                  <div className="mt-3 pt-3 border-t border-[var(--psd-border)]">
                    <div className="flex h-2 w-full rounded-full overflow-hidden gap-0.5">
                      {freshCount > 0 && (
                        <div className="h-full bg-emerald-400 rounded-full" style={{ width: `${(freshCount / totalPending) * 100}%` }} />
                      )}
                      {agingCount > 0 && (
                        <div className="h-full bg-amber-400 rounded-full" style={{ width: `${(agingCount / totalPending) * 100}%` }} />
                      )}
                      {staleCount > 0 && (
                        <div className="h-full bg-red-500 rounded-full" style={{ width: `${(staleCount / totalPending) * 100}%` }} />
                      )}
                    </div>
                  </div>
                )}
              </div>
            </div>

          </div>
        </div>
      </div>
    </div>
  );
}
