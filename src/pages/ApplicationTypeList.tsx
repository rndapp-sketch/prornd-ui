import { useMemo, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { useFrappeAuth, useFrappeGetDocList } from "frappe-react-sdk";
import { ArrowLeft, ChevronLeft, ChevronRight, FileText, Plus, Search, X } from "lucide-react";
import { cn } from "@/lib/utils";
import { APPLICATION_LIST_TYPES } from "@/utils/applicationListTypes";
import "@/pages/dashboards/projectStaffDashboard.css";

type Row = { name: string; workflow_state?: string; modified?: string; creation?: string; docstatus?: number };

const PAGE_SIZE = 10;
const fmt = (d?: string) =>
  d ? new Date(d.replace(" ", "T")).toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" }) : "—";

const stateOf = (r: Row) => r.workflow_state || "Draft";
const tone = (state: string) => {
  const s = state.toLowerCase();
  if (s.includes("draft")) return "bg-[var(--psd-info-bg)] text-[var(--psd-info)] border-[var(--psd-info)]/35";
  if (s.includes("return") || s.includes("reject") || s.includes("cancel") || s.includes("back")) return "bg-[var(--psd-returned-bg)] text-[var(--psd-returned)] border-[var(--psd-returned)]/35";
  if (s.includes("approved") || s.includes("complete") || s.includes("paid") || s.includes("sanction") || s.includes("closed")) return "bg-[var(--psd-approved-bg)] text-[var(--psd-approved)] border-[var(--psd-approved)]/35";
  return "bg-[var(--psd-review-bg)] text-[var(--psd-review)] border-[var(--psd-review)]/35";
};

export default function ApplicationTypeList() {
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const type = params.get("type") ?? "";
  const cfg = APPLICATION_LIST_TYPES[type];
  const { currentUser } = useFrappeAuth();
  const [tab, setTab] = useState("All");
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);

  const { data, isLoading, error } = useFrappeGetDocList<Row>(
    cfg?.doctype ?? "Direct Purchase",
    {
      fields: ["name", "workflow_state", "modified", "creation", "docstatus"],
      filters: currentUser && cfg ? [["owner", "=", currentUser]] : [["name", "=", "NON_EXISTENT"]],
      orderBy: { field: "modified", order: "desc" },
      limit: 500,
    },
    currentUser && cfg ? undefined : null,
  );

  const rows = useMemo(() => data ?? [], [data]);
  const states = useMemo(() => {
    const m = new Map<string, number>();
    rows.forEach((r) => m.set(stateOf(r), (m.get(stateOf(r)) ?? 0) + 1));
    return [...m.entries()].sort((a, b) => (a[0] === "Draft" ? -1 : b[0] === "Draft" ? 1 : b[1] - a[1]));
  }, [rows]);

  const q = search.trim().toLowerCase();
  const filtered = rows.filter(
    (r) => (tab === "All" || stateOf(r) === tab) && (!q || r.name.toLowerCase().includes(q) || stateOf(r).toLowerCase().includes(q)),
  );
  const pages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const cur = Math.min(page, pages);
  const shown = filtered.slice((cur - 1) * PAGE_SIZE, cur * PAGE_SIZE);

  if (!cfg) {
    return (
      <div className="psd-root p-6 text-center text-[13px] text-[var(--psd-body)]">
        Unknown application type.{" "}
        <button className="font-semibold text-[var(--psd-primary)]" onClick={() => navigate(-1)}>Go back</button>
      </div>
    );
  }

  return (
    <main className="psd-root flex-1 w-full space-y-2.5 pb-4">
      <header className="psd-hero relative flex items-center justify-between gap-3 overflow-hidden rounded-lg border-[2.5px] border-transparent [background:linear-gradient(var(--psd-surface),var(--psd-surface))_padding-box,linear-gradient(135deg,#6842D9,#4775E8,#0DA875,#F59E0B,#F47721)_border-box] px-3 py-2">
        <div className="flex min-w-0 items-center gap-2.5">
          <button
            onClick={() => navigate(-1)}
            aria-label="Back"
            className="psd-focus grid size-8 shrink-0 place-items-center rounded-lg border border-[var(--psd-border)] bg-[var(--psd-surface)] text-[var(--psd-body)] transition-colors hover:border-[var(--psd-primary)] hover:text-[var(--psd-primary)]"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
          </button>
          <div className="grid size-[30px] shrink-0 place-items-center rounded-lg bg-gradient-to-br from-[#6842D9] to-[#4775E8] text-white shadow-sm">
            <FileText className="size-4" strokeWidth={1.8} />
          </div>
          <div className="min-w-0">
            <div className="text-[10px] font-bold uppercase leading-none tracking-[0.16em] text-[var(--psd-body)]">My applications</div>
            <h1 className="mt-0.5 font-sans text-[16px] font-bold leading-tight tracking-[-0.01em] text-[var(--psd-heading)]">{type}</h1>
          </div>
        </div>
        <button
          onClick={() => navigate(cfg.create)}
          className="psd-focus inline-flex h-9 shrink-0 items-center gap-1.5 rounded-lg bg-[var(--psd-primary)] px-3.5 text-[13px] font-semibold text-white shadow-sm transition-opacity hover:opacity-90"
        >
          <Plus className="size-4" /> New {type}
        </button>
      </header>

      <div className="psd-card !rounded-xl overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-2.5 border-b border-[var(--psd-border)] px-3 py-2.5">
          <div className="flex flex-wrap gap-1.5">
            {[["All", rows.length] as [string, number], ...states].map(([name, count]) => (
              <button
                key={name}
                onClick={() => { setTab(name); setPage(1); }}
                className={cn(
                  "inline-flex h-8 items-center gap-1.5 rounded-lg border px-3 text-[12px] font-semibold transition-colors",
                  tab === name
                    ? "border-[var(--psd-primary)] bg-[var(--psd-primary)] text-white"
                    : "border-[var(--psd-border)] bg-[var(--psd-surface)] text-[var(--psd-heading)] hover:border-[var(--psd-primary)]",
                )}
              >
                {name}
                <span className={cn("rounded-full px-1.5 text-[10.5px] tabular-nums", tab === name ? "bg-white/20" : "bg-[var(--psd-bg)] text-[var(--psd-muted)]")}>{count}</span>
              </button>
            ))}
          </div>
          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[var(--psd-muted)]" />
            <input
              value={search}
              onChange={(e) => { setSearch(e.target.value); setPage(1); }}
              placeholder="Search by ID or status…"
              className="h-9 w-64 rounded-lg border border-[var(--psd-border)] bg-[var(--psd-surface)] pl-9 pr-8 text-[13px] text-[var(--psd-heading)] placeholder:text-[var(--psd-muted)] focus:border-[var(--psd-primary)] focus:outline-none"
            />
            {search && (
              <button onClick={() => setSearch("")} aria-label="Clear search" className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[var(--psd-muted)] hover:text-[var(--psd-heading)]">
                <X className="h-3.5 w-3.5" />
              </button>
            )}
          </div>
        </div>

        {isLoading ? (
          <div className="space-y-2 p-4"><div className="psd-loadbar" /><p className="text-[11.5px] font-semibold text-[var(--psd-body)]">Loading applications…</p></div>
        ) : error ? (
          <div className="px-4 py-10 text-center text-[13px] text-[var(--psd-body)]">Could not load your applications.</div>
        ) : shown.length === 0 ? (
          <div className="px-4 py-12 text-center">
            <p className="text-[13px] font-semibold text-[var(--psd-heading)]">{rows.length === 0 ? `No ${type} applications yet` : "No applications match"}</p>
            {rows.length === 0 && (
              <button onClick={() => navigate(cfg.create)} className="mt-2 text-[12.5px] font-semibold text-[var(--psd-primary)] hover:underline">
                Start your first one
              </button>
            )}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[640px] text-left text-[12.5px]">
              <thead className="bg-[var(--psd-bg)] text-[10.5px] font-bold uppercase tracking-wider text-[var(--psd-muted)]">
                <tr>
                  <th className="px-4 py-2.5">Application ID</th>
                  <th className="px-3 py-2.5">Status</th>
                  <th className="px-3 py-2.5">Created</th>
                  <th className="px-3 py-2.5">Last modified</th>
                  <th className="px-4 py-2.5 text-right"> </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--psd-border)]">
                {shown.map((r) => (
                  <tr key={r.name} onClick={() => navigate(cfg.open(r.name))} className="cursor-pointer transition-colors hover:bg-[var(--psd-bg)]">
                    <td className="px-4 py-2.5 font-semibold text-[var(--psd-heading)]">{r.name}</td>
                    <td className="px-3 py-2.5">
                      <span className={cn("inline-block rounded-md border px-2 py-0.5 text-[11px] font-bold", tone(stateOf(r)))}>{stateOf(r)}</span>
                    </td>
                    <td className="px-3 py-2.5 text-[var(--psd-body)]">{fmt(r.creation)}</td>
                    <td className="px-3 py-2.5 text-[var(--psd-body)]">{fmt(r.modified)}</td>
                    <td className="px-4 py-2.5 text-right">
                      <span className="inline-flex items-center gap-1 text-[12px] font-semibold text-[var(--psd-primary)]">
                        {stateOf(r) === "Draft" ? "Continue" : "View"} <ChevronRight className="size-3.5" />
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {filtered.length > PAGE_SIZE && (
          <div className="flex items-center justify-between border-t border-[var(--psd-border)] bg-[var(--psd-bg)] px-4 py-2 text-[11.5px] text-[var(--psd-muted)]">
            <span>{(cur - 1) * PAGE_SIZE + 1}–{Math.min(cur * PAGE_SIZE, filtered.length)} of {filtered.length}</span>
            <div className="flex items-center gap-1.5">
              <button disabled={cur <= 1} onClick={() => setPage(cur - 1)} aria-label="Previous page" className="grid size-7 place-items-center rounded-md border border-[var(--psd-border)] bg-[var(--psd-surface)] text-[var(--psd-heading)] disabled:opacity-40"><ChevronLeft className="size-4" /></button>
              <span className="tabular-nums">{cur} / {pages}</span>
              <button disabled={cur >= pages} onClick={() => setPage(cur + 1)} aria-label="Next page" className="grid size-7 place-items-center rounded-md border border-[var(--psd-border)] bg-[var(--psd-surface)] text-[var(--psd-heading)] disabled:opacity-40"><ChevronRight className="size-4" /></button>
            </div>
          </div>
        )}
      </div>
    </main>
  );
}
