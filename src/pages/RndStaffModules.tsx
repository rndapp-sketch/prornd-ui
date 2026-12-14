import { useMemo, useState } from "react";
import { useFrappeGetCall } from "frappe-react-sdk";
import { useNavigate } from "react-router-dom";
import { ArrowLeft, ChevronDown, Info, Layers, Search, Users, X } from "lucide-react";
import { cn } from "@/lib/utils";
import "@/pages/dashboards/projectStaffDashboard.css";

// Response of work_intelligence.get_staff_modules. Field names inside the per-module
// details are read defensively (module_name / module / form) since they are not fixed in the spec.
interface ModuleDetail {
  module_name?: string; module?: string; form?: string;
  category?: string; tier?: string; applications?: number; last_activity?: string;
}
interface StaffEntry {
  user?: string; email?: string; name?: string; full_name?: string; user_name?: string; employee_name?: string;
  module_names?: string[]; modules?: ModuleDetail[];
}
interface ModuleEntry {
  module_name?: string; module?: string; name?: string; category?: string;
  staff?: StaffEntry[];
}
interface StaffModulesResponse { message: { staff?: StaffEntry[]; modules?: ModuleEntry[] } }

const TIER_STYLE: Record<string, string> = {
  primary: "bg-[var(--psd-primary-light)] text-[var(--psd-primary)] border-[var(--psd-primary)]/35",
  secondary: "bg-[var(--psd-info-bg)] text-[#2F5BC4] dark:text-blue-300 border-[var(--psd-info)]/35",
  unclaimed: "bg-[var(--psd-review-bg)] text-[var(--psd-review)] border-[var(--psd-review)]/35",
  occasional: "bg-[var(--psd-bg)] text-[var(--psd-body)] border-[var(--psd-border)]",
};

const detailName = (d: ModuleDetail) => d.module_name ?? d.module ?? d.form ?? "";
const staffEmail = (s: StaffEntry) => s.email ?? s.user ?? s.name ?? "";
const staffLabel = (s: StaffEntry) => {
  const n = s.full_name || s.user_name || s.employee_name || s.name;
  return n && n !== staffEmail(s) ? n : staffEmail(s).split("@")[0];
};
const moduleLabel = (m: ModuleEntry) => m.module_name ?? m.module ?? m.name ?? "";
const fmtDate = (d?: string) => (d ? new Date(d.replace(" ", "T")).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" }) : "");

const SECTION_ACCENTS = ["#6842D9", "#4775E8", "#0DA875"];
const accentFor = (name: string) => SECTION_ACCENTS[[...name].reduce((a, c) => a + c.charCodeAt(0), 0) % SECTION_ACCENTS.length];
const TIER_ORDER: Record<string, number> = { primary: 0, secondary: 1, occasional: 2, unclaimed: 3 };

const AVATAR_TONES = ["#6842D9", "#4775E8", "#0DA875"];
function Avatar({ name, size = 28 }: { name: string; size?: number }) {
  const initials = name.split(/[\s._-]+/).filter(Boolean).slice(0, 2).map(w => w[0]?.toUpperCase()).join("") || "?";
  const tone = AVATAR_TONES[[...name].reduce((a, c) => a + c.charCodeAt(0), 0) % AVATAR_TONES.length];
  return (
    <span
      className="grid shrink-0 place-items-center rounded-full font-bold text-white"
      style={{ width: size, height: size, fontSize: size * 0.38, backgroundColor: tone }}
      aria-hidden
    >
      {initials}
    </span>
  );
}

function StatChip({ label, value }: { label: string; value: number }) {
  return (
    <span className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--psd-border)] bg-[var(--psd-surface)] px-2.5 py-1 text-[11px] font-semibold text-[var(--psd-body)]">
      <span className="text-[13px] font-bold tabular-nums text-[var(--psd-primary)]">{value}</span>{label}
    </span>
  );
}

const TIER_RULE: Record<string, string> = {
  primary: "At least 3 applications, and the module is at least 10% of the person's work or they did at least 15% of the module's work.",
  secondary: "At least 3 applications, below both primary limits, and at least 2% of the person's work.",
  occasional: "1–2 applications, or under 2% of the person's work.",
  unclaimed: "Handled only occasionally, and no active staff member handles this module as primary work.",
};

const TIER_HELP: Array<{ tier: string; text: string }> = [
  { tier: "primary", text: "A main module for this person, or one where they do a large share of the work." },
  { tier: "secondary", text: "A smaller but meaningful part of their work." },
  { tier: "occasional", text: "Handled only once or twice, or a very small part of their work. Hidden by default." },
  { tier: "unclaimed", text: "Handled only occasionally, on a module with no active primary person." },
];

function TierLegend() {
  return (
    <details className="psd-card group !rounded-xl px-3 py-1.5">
      <summary className="flex cursor-pointer list-none items-center justify-between gap-2 text-[12px] font-semibold text-[var(--psd-heading)] [&::-webkit-details-marker]:hidden">
        <span className="inline-flex items-center gap-1.5"><Info className="h-3.5 w-3.5 text-[var(--psd-primary)]" />How are primary, secondary and occasional decided?</span>
        <ChevronDown className="h-4 w-4 text-[var(--psd-muted)] transition-transform group-open:rotate-180" />
      </summary>
      <div className="mt-2 grid gap-x-6 gap-y-1.5 border-t border-[var(--psd-border)] pt-2 md:grid-cols-2">
        {TIER_HELP.map(({ tier, text }) => (
          <div key={tier} className="flex items-start gap-2 text-[12px] text-[var(--psd-body)]">
            <span className="w-[74px] shrink-0"><TierBadge tier={tier} /></span>
            <span>{text}</span>
          </div>
        ))}
      </div>
      <p className="mt-2 text-[11.5px] text-[var(--psd-muted)]">
        Based on applications handled in the past year, with recent ones counting more. The number beside a module is how many applications the person handled.
      </p>
      <p className="mt-1 text-[11.5px] text-[var(--psd-muted)]">
        <b className="text-[var(--psd-body)]">Include occasional:</b> also show people who have only occasionally handled a module. Unchecked, only primary and secondary are listed, which answers "who normally handles this?".
      </p>
    </details>
  );
}

function TierBadge({ tier }: { tier?: string }) {
  if (!tier) return null;
  return (
    <span
      title={`${tier.charAt(0).toUpperCase()}${tier.slice(1)}: ${TIER_HELP.find(h => h.tier === tier)?.text ?? ""}\n${TIER_RULE[tier] ?? ""}`}
      className={cn("cursor-help text-[10px] font-bold px-1.5 py-0.5 rounded border capitalize flex-shrink-0", TIER_STYLE[tier] ?? TIER_STYLE.occasional)}
    >
      {tier}
    </span>
  );
}

export default function RndStaffModules() {
  const navigate = useNavigate();
  const [view, setView] = useState<"staff" | "module">("module");
  const [search, setSearch] = useState("");
  const [includeAll, setIncludeAll] = useState(false);

  const params = useMemo(() => ({
    ...(includeAll ? { include_all: 1 } : {}),
  }), [includeAll]);

  const { data, isLoading, error } = useFrappeGetCall<StaffModulesResponse>(
    "rndopsapp.rndopsapp.work_intelligence.get_staff_modules",
    params,
    `rnd-staff-modules-${includeAll ? 1 : 0}-`,
    { revalidateOnFocus: false, revalidateOnReconnect: false, keepPreviousData: true, shouldRetryOnError: false }
  );

  const staff = useMemo(() => data?.message?.staff ?? [], [data]);
  const modules = useMemo(() => data?.message?.modules ?? [], [data]);

  const q = search.trim().toLowerCase();
  const filteredStaff = useMemo(() => staff.filter(s => {
    const names = s.module_names ?? (s.modules ?? []).map(detailName);
    if (!q) return true;
    return staffLabel(s).toLowerCase().includes(q) || staffEmail(s).toLowerCase().includes(q) || names.some(n => n.toLowerCase().includes(q));
  }), [staff, q]);

  const filteredModules = useMemo(() => modules.filter(m => {
    if (!q) return true;
    return moduleLabel(m).toLowerCase().includes(q) || (m.staff ?? []).some(s => staffLabel(s).toLowerCase().includes(q) || staffEmail(s).toLowerCase().includes(q));
  }), [modules, q]);

  const sortByTier = <T,>(arr: T[], tierOf: (x: T) => string | undefined) =>
    [...arr].sort((a, b) => (TIER_ORDER[tierOf(a) ?? "occasional"] ?? 4) - (TIER_ORDER[tierOf(b) ?? "occasional"] ?? 4));

  const sortedModules = useMemo(() => [...filteredModules].sort((x, y) => moduleLabel(x).localeCompare(moduleLabel(y))), [filteredModules]);
  const sortedStaff = useMemo(() => [...filteredStaff].sort((x, y) => staffLabel(x).localeCompare(staffLabel(y))), [filteredStaff]);
  // Every section starts collapsed; a search opens the matches.
  const [openKeys, setOpenKeys] = useState<Set<string>>(new Set());
  const isOpen = (key: string) => !!q || openKeys.has(key);
  const toggle = (key: string) => setOpenKeys(prev => { const n = new Set(prev); if (n.has(key)) n.delete(key); else n.add(key); return n; });
  const listCount = view === "module" ? sortedModules.length : sortedStaff.length;

  const TIER_DOT: Record<string, string> = { primary: "#6842D9", secondary: "#4775E8", occasional: "#9CA3AF", unclaimed: "#F59E0B" };
  return (
    <main className="flex-1 w-full space-y-3 pb-4">
      <header className="psd-hero relative flex items-center justify-between gap-3 overflow-hidden rounded-lg border-[2.5px] border-transparent [background:linear-gradient(var(--psd-surface),var(--psd-surface))_padding-box,linear-gradient(135deg,#6842D9,#4775E8,#0DA875,#F59E0B,#F47721)_border-box] px-3 py-2">
        <div className="flex min-w-0 items-center gap-2.5">
          <button
            onClick={() => navigate(-1)}
            className="psd-focus grid size-8 shrink-0 place-items-center rounded-lg border border-[var(--psd-border)] bg-[var(--psd-surface)] text-[var(--psd-body)] transition-colors hover:border-[var(--psd-primary)] hover:text-[var(--psd-primary)]"
            aria-label="Back"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
          </button>
          <div className="grid size-[30px] shrink-0 place-items-center rounded-lg bg-gradient-to-br from-[#6842D9] to-[#4775E8] text-white shadow-sm">
            <Users className="size-4" strokeWidth={1.8} />
          </div>
          <div className="min-w-0">
            <div className="text-[10px] font-bold uppercase leading-none tracking-[0.16em] text-[var(--psd-body)]">Directory</div>
            <h1 className="mt-0.5 font-sans text-[16px] font-bold leading-tight tracking-[-0.01em] text-[var(--psd-heading)]">R&amp;D (Dealing Staff) &amp; Modules</h1>
          </div>
        </div>
        <div className="hidden items-center gap-2 md:flex">
          <StatChip label="staff" value={staff.length} />
          <StatChip label="modules" value={modules.length} />
        </div>
      </header>

      <TierLegend />

      <div className="psd-card overflow-hidden !rounded-xl">
        {/* Toolbar */}
        <div className="flex flex-wrap items-center justify-between gap-2.5 border-b border-[var(--psd-border)] px-3 py-2.5">
          <div role="tablist" className="inline-flex gap-1.5">
            {(["module", "staff"] as const).map(v => (
              <button
                key={v}
                role="tab"
                aria-selected={view === v}
                onClick={() => setView(v)}
                className={cn(
                  "h-9 rounded-lg border px-4 text-[13px] font-semibold transition-colors",
                  view === v
                    ? "border-[#6842D9] bg-[#6842D9] text-white shadow-sm"
                    : "border-[var(--psd-border)] bg-[var(--psd-surface)] text-[var(--psd-heading)] hover:border-[#6842D9] hover:text-[#6842D9]"
                )}
              >
                {v === "staff" ? "By Staff" : "By Module"}
              </button>
            ))}
          </div>
          <div className="flex flex-wrap items-center gap-3">
            {<button
              type="button"
              onClick={() => setOpenKeys(openKeys.size ? new Set() : new Set((view === "module" ? sortedModules.map(m => `m:${moduleLabel(m)}`) : sortedStaff.map(st => `s:${staffEmail(st)}`))))}
              className="h-9 rounded-lg border border-[var(--psd-border)] bg-[var(--psd-surface)] px-3 text-[12px] font-semibold text-[var(--psd-heading)] hover:border-[#6842D9] hover:text-[#6842D9]"
            >
              {openKeys.size ? "Collapse all" : "Expand all"}
            </button>}
            <label title="Also show people who have only occasionally handled a module" className="flex cursor-pointer items-center gap-2 text-[12px] font-semibold text-[var(--psd-body)]">
              <input type="checkbox" className="accent-[var(--psd-primary)]" checked={includeAll} onChange={e => setIncludeAll(e.target.checked)} />
              Include occasional
            </label>
            <div className="relative">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[var(--psd-muted)]" />
              <input
                type="text"
                placeholder="Search name, email or module…"
                value={search}
                onChange={e => setSearch(e.target.value)}
                className="h-9 w-64 rounded-lg border border-[var(--psd-border)] bg-[var(--psd-surface)] pl-9 pr-8 text-[13px] text-[var(--psd-heading)] placeholder:text-[var(--psd-muted)] focus:border-[var(--psd-primary)] focus:outline-none"
              />
              {search && (
                <button onClick={() => setSearch("")} className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[var(--psd-muted)] hover:text-[var(--psd-heading)]" aria-label="Clear search">
                  <X className="h-3.5 w-3.5" />
                </button>
              )}
            </div>
          </div>
        </div>

        {isLoading && !data ? (
          <div className="space-y-2 p-4"><div className="psd-loadbar" /><p className="text-[11.5px] font-semibold text-[var(--psd-body)]">Loading R&amp;D staff…</p></div>
        ) : error ? (
          <div className="px-4 py-8 text-center text-[13px] text-[var(--psd-body)]">Could not load staff modules. Please try again later.</div>
        ) : listCount === 0 ? (
          <div className="px-4 py-12 text-center text-[13px] text-[var(--psd-muted)]">{view === "module" ? "No modules match." : "No staff match."}</div>
        ) : (
          <div className="grid items-start gap-3 bg-[var(--psd-bg)] p-3 md:grid-cols-2 xl:grid-cols-3">
            {view === "module"
              ? sortedModules.map(m => {
                  const name = moduleLabel(m);
                  const rows = sortByTier(
                    (m.staff ?? []).map(st => {
                      const d = (st.modules ?? []).find(x => detailName(x) === name) ?? (st as ModuleDetail);
                      return { st, tier: d.tier, apps: d.applications, last: d.last_activity };
                    }),
                    r => r.tier
                  );
                  return (
                    <section key={name} className={cn("psd-card !rounded-xl overflow-hidden border-x-[3px] transition-all duration-150 hover:-translate-y-0.5", isOpen(`m:${name}`) && "pb-3")} style={{ borderLeftColor: accentFor(name), borderRightColor: accentFor(name) }}>
                      <div
                        role="button"
                        tabIndex={0}
                        aria-expanded={isOpen(`m:${name}`)}
                        onClick={() => toggle(`m:${name}`)}
                        onKeyDown={e => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); toggle(`m:${name}`); } }}
                        className={cn("flex cursor-pointer select-none items-center justify-between gap-3 px-3 py-2 transition-colors hover:bg-[var(--psd-bg)]", isOpen(`m:${name}`) && "border-b border-[var(--psd-border)] bg-[var(--psd-bg)]")}
                      >
                        <div className="flex min-w-0 items-center gap-2.5">
                          <div className="flex size-8 shrink-0 items-center justify-center rounded-lg" style={{ backgroundColor: `${accentFor(name)}1A`, color: accentFor(name) }}>
                            <Layers className="h-4 w-4" />
                          </div>
                          <div className="min-w-0">
                            <div className="truncate text-[10px] font-bold uppercase tracking-wider text-[var(--psd-body)]">{m.category || "Module"}</div>
                            <h2 className="truncate font-sans text-[14px] font-bold leading-tight text-[var(--psd-heading)]">{name}</h2>
                            <div className="text-[10.5px] text-[var(--psd-muted)]">{rows.length} {rows.length === 1 ? "member" : "members"}</div>
                          </div>
                        </div>
                        <ChevronDown className={cn("h-4 w-4 shrink-0 text-zinc-700 transition-transform dark:text-zinc-300", isOpen(`m:${name}`) && "rotate-180")} />
                      </div>
                      {!isOpen(`m:${name}`) ? null : rows.length === 0 ? (
                        <p className="mt-2 px-3 text-[12px] italic text-[var(--psd-muted)]">No one regularly handles this module.</p>
                      ) : (
                        <div className="mt-2.5 grid gap-2 px-3">
                          {rows.map(({ st, tier, apps, last }) => (
                            <div key={staffEmail(st)} className="flex items-start gap-2.5 rounded-lg border border-[var(--psd-border)] bg-[var(--psd-surface)] p-2.5 transition-colors hover:border-[var(--psd-primary)]/50 hover:bg-[var(--psd-bg)]" title={last ? `Last activity ${fmtDate(last)}` : undefined}>
                              <Avatar name={staffLabel(st)} size={36} />
                              <div className="min-w-0 flex-1">
                                <div className="truncate text-[13px] font-bold text-[var(--psd-heading)]">{staffLabel(st)}</div>
                                <a href={`mailto:${staffEmail(st)}`} className="block truncate text-[11px] text-[var(--psd-muted)] hover:text-[var(--psd-primary)]">{staffEmail(st)}</a>
                                <div className="mt-1.5 flex items-center gap-2">
                                  <TierBadge tier={tier} />
                                  {apps != null && <span className="text-[11px] tabular-nums text-[var(--psd-muted)]">{apps} applications</span>}
                                </div>
                              </div>
                            </div>
                          ))}
                        </div>
                      )}
                    </section>
                  );
                })
              : sortedStaff.map(st => {
                  const list = (st.modules ?? []).length ? (st.modules ?? []) : (st.module_names ?? []).map(n => ({ module_name: n } as ModuleDetail));
                  const rows = sortByTier(list, d => d.tier);
                  return (
                    <section key={staffEmail(st)} className={cn("psd-card !rounded-xl overflow-hidden border-x-[3px] transition-all duration-150 hover:-translate-y-0.5", isOpen(`s:${staffEmail(st)}`) && "pb-3")} style={{ borderLeftColor: accentFor(staffLabel(st)), borderRightColor: accentFor(staffLabel(st)) }}>
                      <div
                        role="button"
                        tabIndex={0}
                        aria-expanded={isOpen(`s:${staffEmail(st)}`)}
                        onClick={() => toggle(`s:${staffEmail(st)}`)}
                        onKeyDown={e => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); toggle(`s:${staffEmail(st)}`); } }}
                        className={cn("flex cursor-pointer select-none items-center justify-between gap-3 px-3 py-2 transition-colors hover:bg-[var(--psd-bg)]", isOpen(`s:${staffEmail(st)}`) && "border-b border-[var(--psd-border)] bg-[var(--psd-bg)]")}
                      >
                        <div className="flex min-w-0 items-center gap-2.5">
                          <Avatar name={staffLabel(st)} size={32} />
                          <div className="min-w-0">
                            <div className="truncate text-[10px] font-bold uppercase tracking-wider text-[var(--psd-body)]">{rows.length} {rows.length === 1 ? "module" : "modules"}</div>
                            <h2 className="truncate font-sans text-[14px] font-bold leading-tight text-[var(--psd-heading)]">{staffLabel(st)}</h2>
                            <div className="truncate text-[10.5px] text-[var(--psd-muted)]">{staffEmail(st)}</div>
                          </div>
                        </div>
                        <ChevronDown className={cn("h-4 w-4 shrink-0 text-zinc-700 transition-transform dark:text-zinc-300", isOpen(`s:${staffEmail(st)}`) && "rotate-180")} />
                      </div>
                      {!isOpen(`s:${staffEmail(st)}`) ? null : rows.length === 0 ? (
                        <p className="mt-2 px-3 text-[12px] italic text-[var(--psd-muted)]">No usual modules yet.</p>
                      ) : (
                        <div className="mt-2.5 grid gap-2 px-3">
                          {rows.map(d => (
                            <div key={detailName(d)} className="flex items-center gap-2.5 rounded-lg border border-[var(--psd-border)] bg-[var(--psd-surface)] px-3 py-2 transition-colors hover:border-[var(--psd-primary)]/50 hover:bg-[var(--psd-bg)]" title={d.last_activity ? `Last activity ${fmtDate(d.last_activity)}` : undefined}>
                              <span className="min-w-0 flex-1 truncate text-[12.5px] font-semibold text-[var(--psd-heading)]">{detailName(d)}</span>
                              {d.applications != null && <span className="shrink-0 text-[11px] tabular-nums text-[var(--psd-muted)]" title="Applications handled">{d.applications}</span>}
                              <TierBadge tier={d.tier} />
                            </div>
                          ))}
                        </div>
                      )}
                    </section>
                  );
                })}
          </div>
        )}
        {!isLoading && !error && listCount > 0 && (
          <div className="border-t border-[var(--psd-border)] bg-[var(--psd-bg)] px-4 py-2 text-[11px] text-[var(--psd-muted)]">
            {listCount} {view === "module" ? "modules" : "staff"} · dot colour shows the level: <span style={{ color: TIER_DOT.primary }}>●</span> primary <span style={{ color: TIER_DOT.secondary }}>●</span> secondary <span style={{ color: TIER_DOT.occasional }}>●</span> occasional <span style={{ color: TIER_DOT.unclaimed }}>●</span> unclaimed
          </div>
        )}
      </div>
    </main>
  );
}
