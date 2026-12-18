import { useContext, useMemo, useState } from "react";
import { FrappeContext, type FrappeConfig, useFrappeGetCall } from "frappe-react-sdk";
import useSWR from "swr";
import { Link, useNavigate } from "react-router-dom";
import { useDebounce } from "use-debounce";
import { ArrowLeft, History, Info, Undo2, X } from "lucide-react";
import { FormSelect } from "@/components/FormSelect";
import { cn } from "@/lib/utils";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { getApplicationRoute } from "@/utils/applicationRoutes";
import "@/pages/dashboards/projectStaffDashboard.css";

type Group = "research" | "consultancy" | "others";

interface PutBackEvent {
  when: string;
  by: string | null;
  from_state: string | null;
  to_state: string | null;
  reason: string | null;
  kind: string;
  source: string;
}

interface PutBackRow {
  doctype: string;
  docname: string;
  module: string | null;
  project_no: string | null;
  project_category: Group;
  put_back_count: number;
  last_put_back: string | null;
  current_state: string | null;
  pending_rectification: boolean;
  went_through_rectification: boolean;
  events?: PutBackEvent[];
}

interface GroupSummary { documents: number; put_backs: number; pending_rectification: number }

interface PutBackResponse {
  message: {
    total_documents: number;
    total_put_backs: number;
    total_pending_rectification: number;
    summary: Record<Group, GroupSummary>;
    research: PutBackRow[];
    consultancy: PutBackRow[];
    others: PutBackRow[];
  };
}

const METHOD = "rndopsapp.rndopsapp.put_back_api.get_put_back_documents";
const SWR_OPTIONS = { revalidateOnFocus: false, revalidateOnReconnect: false, shouldRetryOnError: false };
const GROUPS: { key: Group; label: string }[] = [
  { key: "research", label: "Research" },
  { key: "consultancy", label: "Consultancy" },
  { key: "others", label: "Others" },
];

// Server-time strings ("2026-12-02 10:59:30.387808"). Formatted from their parts, so no timezone conversion happens.
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const fmtWhen = (value: string | null) => {
  if (!value) return "-";
  const m = value.match(/^(\d{4})-(\d{2})-(\d{2})[ T](\d{2}:\d{2})/);
  return m ? `${Number(m[3])} ${MONTHS[Number(m[2]) - 1]} ${m[1]}, ${m[4]}` : value;
};

// Reasons come from comments, which may carry markup. Shown as plain text only.
const plainText = (value: string) =>
  new DOMParser().parseFromString(value, "text/html").body.textContent?.trim() ?? "";

const inputClass =
  "h-9 rounded-lg border border-[var(--psd-border)] bg-[var(--psd-surface)] px-2.5 text-[13px] text-[var(--psd-heading)] placeholder:text-[var(--psd-muted)] transition-all focus:border-[var(--psd-primary)] focus:outline-none focus:ring-[3px] focus:ring-[var(--psd-primary)]/15";
const buttonBase =
  "psd-focus inline-flex items-center justify-center gap-2 rounded-lg px-3.5 py-1.5 text-[12px] font-semibold transition-all duration-200 disabled:cursor-not-allowed disabled:opacity-50";
const primaryButton = cn(buttonBase, "bg-[var(--psd-primary)] text-white shadow-sm hover:bg-[var(--psd-primary-hover)] active:scale-[0.98]");
const outlineButton = cn(buttonBase, "border border-[var(--psd-border)] bg-[var(--psd-surface)] text-[var(--psd-heading)] hover:border-[var(--psd-primary)] hover:text-[var(--psd-primary)]");
const thClass =
  "px-3 py-2 text-left text-[10.5px] font-bold uppercase tracking-wider text-[#33441F] dark:text-[#D5E2C2] border-r border-[#9DAE85]/50 dark:border-[#5C6D4D] last:border-r-0";
const tdClass = "px-3 py-2 align-middle";

// Same pill colours as the Project Type tabs on the Pending Tasks page.
const PILL: Record<Group, { active: string; idle: string; badge: string }> = {
  research: {
    active: "bg-[#6842D9] border-[#6842D9] text-white shadow-sm",
    idle: "border-[#6842D9]/35 bg-[#6842D9]/8 text-[#5632C5] hover:bg-[#6842D9]/15 dark:text-[#C9B8FA]",
    badge: "bg-white/80 text-[#6842D9] dark:bg-[#18181B]/50",
  },
  consultancy: {
    active: "bg-[#0DA875] border-[#0DA875] text-white shadow-sm",
    idle: "border-[#0DA875]/35 bg-[#0DA875]/8 text-[#0A8A60] hover:bg-[#0DA875]/15 dark:text-[#7BE0BC]",
    badge: "bg-white/80 text-[#0A8A60] dark:bg-[#18181B]/50",
  },
  others: {
    active: "bg-[#64748B] border-[#64748B] text-white shadow-sm",
    idle: "border-[var(--psd-border)] bg-[var(--psd-surface)] text-[var(--psd-body)] hover:bg-[var(--psd-bg)]",
    badge: "bg-[var(--psd-bg)] text-[var(--psd-body)]",
  },
};

const pageNumbers = (current: number, total: number): (number | string)[] => {
  if (total <= 7) return Array.from({ length: total }, (_, i) => i + 1);
  if (current <= 4) return [1, 2, 3, 4, 5, "...", total];
  if (current >= total - 3) return [1, "...", total - 4, total - 3, total - 2, total - 1, total];
  return [1, "...", current - 1, current, current + 1, "...", total];
};

// Tells the sidebar which menu to highlight on the record page. In the URL, so it survives a new tab or a refresh.
const withOrigin = (route: string) => `${route}${route.includes("?") ? "&" : "?"}from=put-back-documents`;

function RectificationBadge({ row }: { row: PutBackRow }) {
  if (row.pending_rectification)
    return <span className="rounded-md bg-[var(--psd-returned-bg)] px-2 py-0.5 text-[10.5px] font-bold text-[#C02B3D] dark:text-rose-300">Pending</span>;
  if (row.went_through_rectification)
    return <span className="rounded-md bg-[var(--psd-approved-bg)] px-2 py-0.5 text-[10.5px] font-bold text-[#0A8A60] dark:text-emerald-300">Rectified</span>;
  return <span className="text-[var(--psd-muted)]">-</span>;
}

function Timeline({ row }: { row: PutBackRow }) {
  // The API has no docname filter: narrow by doctype + project, then walk the pages until the document is found.
  const [start, setStart] = useState(0);
  const { data, error, isLoading } = useFrappeGetCall<PutBackResponse>(
    METHOD,
    {
      include_events: "1", limit: "500", start: String(start), doctype: row.doctype,
      ...(row.project_no ? { project_no: row.project_no } : {}),
    },
    `put-back-events|${row.doctype}|${row.project_no ?? ""}|${start}`,
    SWR_OPTIONS,
  );

  if (error) return <p className="py-6 text-center text-[13px] text-[var(--psd-body)]">Could not load the history.</p>;
  if (isLoading || !data) return <div className="py-6"><div className="psd-loadbar" /></div>;

  const found = data.message[row.project_category]?.find((r) => r.docname === row.docname);
  if (!found) {
    const next = start + 500;
    if (next < (data.message.summary[row.project_category]?.documents ?? 0))
      return (
        <div className="py-6 text-center">
          <button onClick={() => setStart(next)} className={inputClass}>Search older records</button>
        </div>
      );
    return <p className="py-6 text-center text-[13px] text-[var(--psd-muted)]">No history found for this document.</p>;
  }

  const events = found.events ?? [];
  if (events.length === 0)
    return <p className="py-6 text-center text-[13px] text-[var(--psd-muted)]">No put-back events recorded.</p>;

  return (
    <ol className="space-y-3">
      {events.map((e, i) => (
        <li key={`${e.when}-${i}`} className="border-l-2 border-[var(--psd-primary)] pl-3">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-[12.5px] font-bold text-[var(--psd-heading)]">{e.kind}</span>
            <span className="text-[11px] text-[var(--psd-muted)]">{fmtWhen(e.when)}</span>
          </div>
          {e.by && <p className="text-[11.5px] text-[var(--psd-body)]">by {e.by}</p>}
          {(e.from_state || e.to_state) && (
            <p className="text-[11.5px] text-[var(--psd-body)]">{e.from_state ?? "Unknown"} → {e.to_state ?? "Unknown"}</p>
          )}
          {e.reason && (
            <p className="mt-1 whitespace-pre-wrap rounded-md bg-[var(--psd-bg)] px-2.5 py-1.5 text-[12px] text-[var(--psd-heading)] [overflow-wrap:anywhere]">
              {plainText(e.reason)}
            </p>
          )}
        </li>
      ))}
    </ol>
  );
}

export default function PutBackDocuments() {
  const navigate = useNavigate();
  const [tab, setTab] = useState<Group>("research");
  const [pages, setPages] = useState<Record<Group, number>>({ research: 0, consultancy: 0, others: 0 });
  const [fromDate, setFromDate] = useState("");
  const [toDate, setToDate] = useState("");
  const [doctype, setDoctype] = useState("");
  const [searchInput, setSearchInput] = useState("");
  const [debouncedSearch] = useDebounce(searchInput.trim().toLowerCase(), 400);
  const search = searchInput.trim() ? debouncedSearch : "";
  const [selected, setSelected] = useState<PutBackRow | null>(null);
  const [pageSize, setPageSize] = useState(10);

  const filters = useMemo(() => ({
    ...(fromDate ? { from_date: fromDate } : {}),
    ...(toDate ? { to_date: toDate } : {}),
    ...(doctype ? { doctype } : {}),
  }), [fromDate, toDate, doctype]);

  const start = pages[tab] * pageSize;
  const { data, error, isLoading } = useFrappeGetCall<PutBackResponse>(
    METHOD,
    { ...filters, include_events: "0", limit: String(pageSize), start: String(start) },
    `put-back-list|${JSON.stringify(filters)}|${pageSize}|${start}`,
    { ...SWR_OPTIONS, keepPreviousData: true },
  );

  // The API can't search by document ID or partial project number, so a search loads every row
  // matching the other filters and matches locally.
  const { call } = useContext(FrappeContext) as FrappeConfig;
  const { data: allRows, error: searchError, isLoading: searchLoading } = useSWR(
    search ? `put-back-search|${JSON.stringify(filters)}` : null,
    async () => {
      const all: Record<Group, PutBackRow[]> = { research: [], consultancy: [], others: [] };
      for (let offset = 0; ; offset += 500) {
        const res = await call.get<PutBackResponse>(METHOD, { ...filters, include_events: "0", limit: "500", start: String(offset) });
        GROUPS.forEach((g) => all[g.key].push(...(res.message[g.key] ?? [])));
        if (GROUPS.every((g) => offset + 500 >= (res.message.summary[g.key]?.documents ?? 0))) return all;
      }
    },
    SWR_OPTIONS,
  );
  const matches = useMemo(() => {
    if (!search || !allRows) return null;
    const hit = (r: PutBackRow) => r.docname.toLowerCase().includes(search) || (r.project_no ?? "").toLowerCase().includes(search);
    return { research: allRows.research.filter(hit), consultancy: allRows.consultancy.filter(hit), others: allRows.others.filter(hit) };
  }, [search, allRows]);

  // Unfiltered sample, only used to fill the DocType dropdown.
  const { data: optionData } = useFrappeGetCall<PutBackResponse>(
    METHOD, { include_events: "0", limit: "500" }, "put-back-filter-options", SWR_OPTIONS,
  );
  const doctypeOptions = useMemo(() => {
    const rows = [optionData, data].flatMap((d) => (d ? GROUPS.flatMap((g) => d.message[g.key] ?? []) : []));
    return [...new Set(rows.map((r) => r.doctype))].sort();
  }, [optionData, data]);

  const resetPages = () => setPages({ research: 0, consultancy: 0, others: 0 });
  const hasFilters = !!(fromDate || toDate || doctype || searchInput);
  const clearFilters = () => {
    setFromDate(""); setToDate(""); setDoctype(""); setSearchInput("");
    resetPages();
  };

  const msg = data?.message;
  const rows = search ? (matches?.[tab].slice(start, start + pageSize) ?? []) : (msg?.[tab] ?? []);
  const countFor = (group: Group) => (search ? matches?.[group].length : msg?.summary[group]?.documents);
  const totalRows = countFor(tab) ?? 0;
  const listError = search ? searchError : error;
  const listLoading = search ? searchLoading : isLoading;
  const totalPages = Math.max(1, Math.ceil(totalRows / pageSize));
  const currentPage = pages[tab] + 1;
  const goTo = (page: number) => setPages((p) => ({ ...p, [tab]: page - 1 }));

  return (
    <div className="psd-root min-h-screen font-sans">
    <main className="w-full flex-1 space-y-2.5 px-0 pb-4 pt-0">
      <header className="psd-hero relative flex items-center justify-between gap-3 overflow-hidden rounded-lg border-[2.5px] border-transparent [background:linear-gradient(var(--psd-surface),var(--psd-surface))_padding-box,linear-gradient(135deg,#6842D9,#4775E8,#0DA875,#F59E0B,#F47721)_border-box] px-3 py-2">
        <div className="relative z-10 flex min-w-0 items-center gap-2.5">
          <button
            onClick={() => navigate(-1)}
            className="psd-focus grid size-8 shrink-0 place-items-center rounded-lg border border-[var(--psd-border)] bg-[var(--psd-surface)] text-[var(--psd-body)] transition-colors hover:border-[var(--psd-primary)] hover:text-[var(--psd-primary)]"
            aria-label="Back"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
          </button>
          <div className="grid size-[30px] shrink-0 place-items-center rounded-lg bg-gradient-to-br from-[#6842D9] to-[#4775E8] text-white shadow-sm">
            <Undo2 className="size-4" strokeWidth={1.8} />
          </div>
          <div className="min-w-0">
            <div className="text-[10px] font-bold uppercase leading-none tracking-[0.16em] text-[var(--psd-body)]">Approvals</div>
            <h1 className="mt-0.5 text-[16px] font-bold leading-tight tracking-[-0.01em] text-[var(--psd-heading)]">Put Back Documents</h1>
          </div>
        </div>
        <p className="relative z-10 hidden text-xs text-[var(--psd-body)] md:block">Track documents that were put back for rectification.</p>
      </header>

      {listLoading && (
        <div role="status" aria-live="polite" className="space-y-1">
          <div className="psd-loadbar" />
          <p className="text-[11.5px] font-semibold text-[var(--psd-body)]">Fetching put-back documents…</p>
        </div>
      )}

      {msg && (
        <div className="psd-card flex items-center gap-2.5 !rounded-xl border-l-[3px] !border-l-[var(--psd-info)] px-3 py-1.5">
          <div className="flex size-7 shrink-0 items-center justify-center rounded-lg bg-[var(--psd-info-bg)] text-[var(--psd-info)]">
            <Info className="h-4 w-4" />
          </div>
          <p className="text-[12px] leading-snug text-[var(--psd-body)]">
            <b className="font-bold text-[var(--psd-heading)]">{msg.total_pending_rectification} pending rectification.</b>{" "}
            {msg.total_documents} documents, {msg.total_put_backs} put backs in total.
          </p>
        </div>
      )}

      <div className="psd-card !rounded-xl px-3 py-2">
        <div className="mb-1.5 text-[10px] font-bold uppercase tracking-[0.14em] text-[var(--psd-body)]">Project Type</div>
        <div className="flex items-center gap-2 overflow-x-auto" role="tablist">
          {GROUPS.map((g) => {
            const active = tab === g.key;
            return (
              <button
                key={g.key}
                role="tab"
                aria-selected={active}
                onClick={() => setTab(g.key)}
                className={cn(
                  "flex h-8 flex-shrink-0 items-center gap-2 rounded-full border px-3 text-[11px] font-bold uppercase tracking-wide transition-all duration-150",
                  active ? PILL[g.key].active : PILL[g.key].idle,
                )}
              >
                {g.label}
                <span className={cn("rounded-full px-2 py-0.5 text-[10.5px] font-bold leading-none", active ? "bg-white/25 text-white" : PILL[g.key].badge)}>
                  {countFor(g.key) ?? "—"}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      <div className="psd-card flex flex-col justify-between gap-2.5 !rounded-xl px-3 py-2 xl:flex-row xl:items-center">
        <div className="flex flex-wrap items-center gap-2.5">
          <div className="w-[190px]">
            <FormSelect compact value={doctype} onChange={(e) => { setDoctype(e.target.value); resetPages(); }}>
              <option value="">All DocTypes</option>
              {doctypeOptions.map((d) => <option key={d} value={d}>{d}</option>)}
            </FormSelect>
          </div>
          <label className="flex items-center gap-1.5 text-[12px] font-semibold text-[var(--psd-body)]">
            From
            <input type="date" className={inputClass} value={fromDate} max={toDate || undefined} onChange={(e) => { setFromDate(e.target.value); resetPages(); }} />
          </label>
          <label className="flex items-center gap-1.5 text-[12px] font-semibold text-[var(--psd-body)]">
            To
            <input type="date" className={inputClass} value={toDate} min={fromDate || undefined} onChange={(e) => { setToDate(e.target.value); resetPages(); }} />
          </label>
          {hasFilters && (
            <button onClick={clearFilters} className={outlineButton}>
              <X className="h-3.5 w-3.5" /> Clear
            </button>
          )}
        </div>

        <div className="flex items-center gap-3">
          <input type="text" className={cn(inputClass, "w-64")} placeholder="Search project no. or document ID…" aria-label="Search by project number or document ID" value={searchInput} onChange={(e) => { setSearchInput(e.target.value); resetPages(); }} />
          <div className="mr-1 flex items-center gap-2 border-r border-[var(--psd-border)] pr-3">
            <span className="hidden whitespace-nowrap text-[12px] font-semibold text-[var(--psd-body)] sm:inline">Rows:</span>
            <div className="w-[72px]">
              <FormSelect compact value={String(pageSize)} onChange={(e) => { setPageSize(Number(e.target.value)); resetPages(); }}>
                <option value="5">5</option>
                <option value="10">10</option>
                <option value="20">20</option>
                <option value="50">50</option>
              </FormSelect>
            </div>
          </div>
          <div className="whitespace-nowrap text-[12px] font-medium text-[var(--psd-body)]">
            Showing <span className="font-bold text-[var(--psd-heading)]">{totalRows}</span> documents
          </div>
        </div>
      </div>

      <div className="psd-card overflow-hidden !rounded-xl p-0">
        <div className="overflow-x-auto">
          <table className="w-full">
            <thead className="bg-[#DCE6CD] dark:bg-[#34402B]">
              <tr>
                <th className={thClass}>Status</th>
                <th className={thClass}>DocType</th>
                <th className={thClass}>Document ID</th>
                <th className={thClass}>Project No.</th>
                <th className={thClass}>Put backs</th>
                <th className={thClass}>Last put back</th>
                <th className={thClass}>Rectification</th>
                <th className={cn(thClass, "!text-end")}>Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--psd-border)] bg-[var(--psd-surface)] text-xs">
              {listError || rows.length === 0 ? (
                <tr>
                  <td colSpan={8} className="p-12 text-center text-[var(--psd-body)]">
                    {listError
                      ? listError.httpStatus === 403 ? "You don't have access to this report." : "Could not load put-back documents. Please try again later."
                      : listLoading ? "Loading…" : "No put-back documents found matching your criteria."}
                  </td>
                </tr>
              ) : rows.map((row) => (
                <tr key={`${row.doctype}|${row.docname}`} className="group transition-colors hover:bg-[var(--psd-primary-light)]/40">
                  <td className={tdClass}>
                    {row.current_state ? (
                      <span className="inline-flex rounded-md border border-[var(--psd-review)]/40 bg-[var(--psd-review-bg)] px-2 py-0.5 text-[10.5px] font-bold text-[#B26A00] dark:text-amber-300">{row.current_state}</span>
                    ) : "-"}
                  </td>
                  <td className={cn(tdClass, "font-semibold text-[var(--psd-heading)]")}>{row.doctype}</td>
                  <td className={cn(tdClass, "font-semibold text-[var(--psd-heading)]")}>{row.docname}</td>
                  <td className={cn(tdClass, "font-mono text-[var(--psd-body)]")}>{row.project_no || "-"}</td>
                  <td className={cn(tdClass, "tabular-nums text-[var(--psd-heading)]")}>{row.put_back_count}</td>
                  <td className={cn(tdClass, "whitespace-nowrap text-[var(--psd-body)]")}>{fmtWhen(row.last_put_back)}</td>
                  <td className={tdClass}><RectificationBadge row={row} /></td>
                  <td className={cn(tdClass, "text-right")}>
                    <div className="flex items-center justify-end gap-2">
                      {(row.current_state || row.module) && row.current_state?.trim().toLowerCase() !== "draft" && (
                        <Link to={withOrigin(getApplicationRoute(row.doctype, row.docname))} className={cn(primaryButton, "!px-3 !py-1 !text-xs")}>View</Link>
                      )}
                      <button onClick={() => setSelected(row)} className={cn(outlineButton, "!px-3 !py-1 !text-xs")}>
                        <History className="h-3.5 w-3.5" /> History
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        {!listError && totalRows > 0 && (
          <div className="flex items-center justify-between border-t border-[var(--psd-border)] bg-[var(--psd-bg)] px-4 py-2">
            <div className="text-[12px] text-[var(--psd-body)]">
              Showing <span className="font-bold text-[var(--psd-heading)]">{start + 1}</span> to <span className="font-bold text-[var(--psd-heading)]">{Math.min(start + pageSize, totalRows)}</span> of {totalRows} entries
            </div>
            <div className="flex gap-1">
              <button onClick={() => goTo(currentPage - 1)} disabled={currentPage === 1} className={outlineButton}>Previous</button>
              {pageNumbers(currentPage, totalPages).map((page, index) => (
                <button
                  key={index}
                  onClick={() => typeof page === "number" && goTo(page)}
                  disabled={typeof page !== "number"}
                  className={cn(
                    "flex h-8 w-8 items-center justify-center rounded-lg text-[12px] font-semibold transition-colors",
                    page === currentPage
                      ? "bg-[var(--psd-primary)] text-white shadow-sm"
                      : "text-[var(--psd-body)] hover:bg-[var(--psd-primary-light)]",
                    typeof page !== "number" && "cursor-default hover:bg-transparent",
                  )}
                >
                  {page}
                </button>
              ))}
              <button onClick={() => goTo(currentPage + 1)} disabled={currentPage >= totalPages} className={outlineButton}>Next</button>
            </div>
          </div>
        )}
      </div>

      <Sheet open={!!selected} onOpenChange={(open: boolean) => !open && setSelected(null)}>
        <SheetContent className="w-full overflow-y-auto p-5 sm:max-w-md">
          <SheetHeader>
            <SheetTitle>Put-back history</SheetTitle>
            <SheetDescription>{selected ? `${selected.doctype} · ${selected.docname}` : ""}</SheetDescription>
          </SheetHeader>
          {selected && <Timeline key={`${selected.doctype}|${selected.docname}`} row={selected} />}
        </SheetContent>
      </Sheet>
    </main>
    </div>
  );
}
