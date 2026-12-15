import React, { useEffect, useState } from "react";
import { AlertTriangle, ChevronLeft, ChevronRight, Loader2, Search, X } from "lucide-react";
import { createPortal } from "react-dom";
import { useDebounce } from "use-debounce";
import { PageHeader } from "@/components/common/PageHeader";
import { cn } from "@/lib/utils";
import { getKafkaMessage, getKafkaSummary, listKafkaMessages, type KafkaDirection, type KafkaList, type KafkaRow } from "@/utils/kafkaDataApi";

const BORDER = "border border-[#E4E4E7] dark:border-[#3F3F46]";
const CARD = `rounded-xl bg-white shadow-sm dark:bg-[#27272A] ${BORDER}`;
const INPUT = `h-9 rounded-lg bg-white px-3 text-[13px] outline-none focus:border-zinc-500 focus:ring-2 focus:ring-zinc-400/25 dark:bg-[#18181B] ${BORDER}`;
const LABEL = "flex flex-col gap-1 text-[10px] font-extrabold uppercase tracking-wider text-[#71717A]";
/** Quick views: each one sets the Status filter, so errors and dead-letter messages are never mixed */
const VIEWS = [
    { label: "All", status: "" },
    { label: "Success", status: "SUCCESS" },
    { label: "Error", status: "ERROR" },
    { label: "DLQ", status: "DLQ" },
];
const PAGE_SIZES = [10, 25, 50];

const fmtTime = (t?: string | null) => (t ? String(t).slice(0, 19).replace("T", " ") : "—");
const payloadText = (p: unknown) => (p === undefined || p === null || p === "" ? "—" : typeof p === "string" ? p : JSON.stringify(p));
const when = (r: KafkaRow) => r.creation ?? r.timestamp ?? r.published_at ?? r.consumed_at ?? r.modified;

const toneOf = (status?: string) => {
    const s = (status || "").toUpperCase();
    if (["SUCCESS", "PUBLISHED", "CONSUMED", "INFO"].includes(s)) return "bg-emerald-50 text-emerald-700 dark:bg-emerald-900/30 dark:text-emerald-300";
    if (["FAILED", "ERROR", "DLQ"].includes(s)) return "bg-rose-50 text-rose-700 dark:bg-rose-900/30 dark:text-rose-300";
    if (["SKIPPED", "REVERTED", "WARNING", "PENDING"].includes(s)) return "bg-amber-50 text-amber-700 dark:bg-amber-900/30 dark:text-amber-300";
    return "bg-[#F4F4F5] text-[#52525B] dark:bg-[#3F3F46] dark:text-[#D4D4D8]";
};

function StatusPill({ status }: { status?: string }) {
    return status ? <span className={cn("rounded-full px-2 py-0.5 text-[11px] font-bold", toneOf(status))}>{status}</span> : <>—</>;
}

/** Counts in the summary: scalars and {name: count} maps, whatever the backend names them. */
function Counts({ title, value }: { title: string; value: any }) {
    if (value === null || value === undefined) return null;
    const isMap = typeof value === "object" && !Array.isArray(value);
    const entries: [string, any][] = Array.isArray(value)
        ? value.map((v: any) => [String(v.status ?? v.topic ?? v.name ?? "—"), v.count ?? v.total ?? ""])
        : isMap ? Object.entries(value) : [];
    return (
        <div>
            <p className="text-[10px] font-extrabold uppercase tracking-wider text-[#71717A]">{title}</p>
            {entries.length === 0 ? (
                <p className="mt-0.5 text-sm font-bold tabular-nums text-zinc-900 dark:text-white">{String(value)}</p>
            ) : (
                <div className="mt-1 flex flex-wrap gap-1.5">
                    {entries.map(([k, v]) => (
                        <span key={k} className="rounded-md bg-zinc-100 px-2 py-0.5 text-[11px] font-semibold text-zinc-700 dark:bg-zinc-800 dark:text-zinc-200">
                            {k} <b className="tabular-nums">{typeof v === "object" ? JSON.stringify(v) : String(v)}</b>
                        </span>
                    ))}
                </div>
            )}
        </div>
    );
}

export default function KafkaMessages() {
    const [direction, setDirection] = useState<KafkaDirection>("consumer");
    const [filters, setFilters] = useState({ topic: "", status: "", project_number: "", event_type: "", reference_name: "", search: "", from_date: "", to_date: "" });
    const [debounced] = useDebounce(filters, 400);
    const [page, setPage] = useState(1);
    const [pageSize, setPageSize] = useState(25);
    const [list, setList] = useState<KafkaList | null>(null);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState("");
    const [summary, setSummary] = useState<Record<string, any> | null>(null);
    const [open, setOpen] = useState<{ name: string; detail?: Record<string, any>; error?: string } | null>(null);

    useEffect(() => {
        if (!open) return;
        const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") setOpen(null); };
        window.addEventListener("keydown", onKey);
        return () => window.removeEventListener("keydown", onKey);
    }, [open]);

    const set = (k: keyof typeof filters, v: string) => { setFilters(f => ({ ...f, [k]: v })); setPage(1); };

    useEffect(() => {
        getKafkaSummary(debounced.from_date).then(setSummary).catch(() => setSummary(null));
    }, [debounced.from_date]);

    useEffect(() => {
        let stale = false;
        setLoading(true);
        setError("");
        listKafkaMessages({ direction, ...debounced, page, page_size: pageSize, include_payload: 1 })
            .then(r => { if (!stale) setList(r); })
            .catch(e => { if (!stale) { setError(e.message); setList(null); } })
            .finally(() => { if (!stale) setLoading(false); });
        return () => { stale = true; };
    }, [direction, debounced, page, pageSize]);

    const show = async (row: KafkaRow) => {
        // The list already carries the payload, so show it at once while the full record loads
        setOpen({ name: row.name, detail: row.payload !== undefined ? { ...row } : undefined });
        try {
            setOpen({ name: row.name, detail: await getKafkaMessage(direction, row.name) });
        } catch (e: any) {
            setOpen({ name: row.name, error: e.message });
        }
    };

    const dirSummary = summary?.[direction] ?? summary?.[`${direction}s`];
    // Newest first, whatever order the server returns
    const rows = [...(list?.rows ?? [])].sort((a, b) => String(when(b) ?? "").localeCompare(String(when(a) ?? "")));
    const dirty = Object.values(filters).some(Boolean);
    const payload = open?.detail?.payload;

    return (
        <div className="min-h-screen space-y-3 bg-[#FAFAF9] p-3 dark:bg-[#18181B]">
            <PageHeader title="Message Log" />

            <div className={cn(CARD, "space-y-3 p-3")}>
                <div className="flex flex-wrap items-center gap-3">
                    <div className="inline-flex rounded-lg bg-zinc-100 p-0.5 dark:bg-zinc-800">
                        {(["consumer", "publish"] as const).map(d => (
                            <button key={d} type="button" onClick={() => { setDirection(d); setPage(1); }}
                                className={cn("rounded-md px-4 py-1.5 text-xs font-bold capitalize", direction === d ? "bg-white text-zinc-900 shadow-sm dark:bg-zinc-600 dark:text-white" : "text-zinc-500")}>
                                {d === "consumer" ? "Consumed" : "Published"}
                            </button>
                        ))}
                    </div>
                    {summary && dirSummary && typeof dirSummary === "object" && (
                        <div className="flex flex-wrap items-start gap-x-8 gap-y-2">
                            {Object.entries(dirSummary).map(([k, v]) => <Counts key={k} title={k.replace(/_/g, " ")} value={k.includes("last") ? fmtTime(String(v ?? "")) : v} />)}
                        </div>
                    )}
                    {summary && !dirSummary && summary.last_message && <Counts title="last message" value={fmtTime(summary.last_message)} />}
                </div>

                <div className="flex flex-wrap gap-1.5">
                    {VIEWS.map(v => (
                        <button key={v.label} type="button" onClick={() => set("status", v.status)}
                            className={cn("rounded-full border px-3.5 py-1 text-xs font-bold",
                                filters.status.toUpperCase() === v.status ? "border-zinc-800 bg-zinc-800 text-white dark:border-zinc-200 dark:bg-zinc-200 dark:text-zinc-900" : "border-zinc-300 text-zinc-600 hover:bg-zinc-100 dark:border-zinc-600 dark:text-zinc-300 dark:hover:bg-zinc-800")}>
                            {v.label}
                        </button>
                    ))}
                </div>

                <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
                    <label className={cn(LABEL, "lg:col-span-2")}>Search
                        <span className="relative"><Search className="pointer-events-none absolute left-2.5 top-2.5 h-4 w-4 text-zinc-400" />
                            <input className={cn(INPUT, "w-full pl-8")} value={filters.search} onChange={e => set("search", e.target.value)} placeholder="Search messages..." /></span>
                    </label>
                    <label className={LABEL}>Topic<input className={INPUT} value={filters.topic} onChange={e => set("topic", e.target.value)} /></label>
                    <label className={LABEL}>Status<input className={INPUT} value={filters.status} onChange={e => set("status", e.target.value)} placeholder="e.g. FAILED" /></label>
                    <label className={LABEL}>Project number<input className={INPUT} value={filters.project_number} onChange={e => set("project_number", e.target.value)} /></label>
                    <label className={LABEL}>Event type<input className={INPUT} value={filters.event_type} onChange={e => set("event_type", e.target.value)} /></label>
                    <label className={LABEL}>Reference<input className={INPUT} value={filters.reference_name} onChange={e => set("reference_name", e.target.value)} /></label>
                    <div className="grid grid-cols-2 gap-2">
                        <label className={LABEL}>From<input type="date" className={INPUT} value={filters.from_date} onChange={e => set("from_date", e.target.value)} /></label>
                        <label className={LABEL}>To<input type="date" className={INPUT} value={filters.to_date} onChange={e => set("to_date", e.target.value)} /></label>
                    </div>
                </div>
                {dirty && (
                    <button type="button" onClick={() => { setFilters({ topic: "", status: "", project_number: "", event_type: "", reference_name: "", search: "", from_date: "", to_date: "" }); setPage(1); }}
                        className="text-xs font-bold text-zinc-600 underline hover:text-zinc-900 dark:text-zinc-300">Clear filters</button>
                )}
            </div>

            <div className={cn(CARD, "overflow-hidden")}>
                {loading ? (
                    <div className="flex h-40 items-center justify-center"><Loader2 className="h-6 w-6 animate-spin text-zinc-400" /></div>
                ) : error ? (
                    <p className="flex items-center gap-2 p-4 text-sm text-red-600"><AlertTriangle className="h-4 w-4" /> {error}</p>
                ) : rows.length === 0 ? (
                    <p className="p-10 text-center text-sm text-zinc-500">No messages match.</p>
                ) : (
                    <div className="overflow-x-auto">
                        <table className="w-full text-left text-xs">
                            <thead className="bg-zinc-50 text-[10px] font-extrabold uppercase tracking-wider text-zinc-500 dark:bg-zinc-900">
                                <tr>{["Time", "Topic", "Event", "Status", "Project", "Reference", "Payload", "ID"].map(h => <th key={h} className="whitespace-nowrap px-3 py-2">{h}</th>)}</tr>
                            </thead>
                            <tbody className="divide-y divide-zinc-200 dark:divide-zinc-700">
                                {rows.map(r => (
                                    <tr key={r.name} onClick={() => show(r)} className="cursor-pointer hover:bg-blue-50 dark:hover:bg-zinc-800">
                                        <td className="whitespace-nowrap px-3 py-2 tabular-nums">{fmtTime(when(r))}</td>
                                        <td className="px-3 py-2 font-mono font-semibold">{r.topic || "—"}</td>
                                        <td className="px-3 py-2">{r.event_type || "—"}</td>
                                        <td className="px-3 py-2"><StatusPill status={r.status} /></td>
                                        <td className="whitespace-nowrap px-3 py-2 font-mono">{r.project_number || "—"}</td>
                                        <td className="whitespace-nowrap px-3 py-2 font-mono">{r.reference_name || "—"}</td>
                                        <td className="px-3 py-2 font-mono text-[11px] text-zinc-600 dark:text-zinc-300"><div className="max-w-[320px] truncate" title="Click the row for the full payload">{payloadText(r.payload)}</div></td>
                                        <td className="whitespace-nowrap px-3 py-2 font-mono text-zinc-400">{r.name}</td>
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    </div>
                )}
                {!loading && !error && rows.length > 0 && (
                    <div className="flex flex-wrap items-center justify-between gap-3 border-t border-zinc-200 px-3 py-2 text-xs text-zinc-600 dark:border-zinc-700 dark:text-zinc-400">
                        <span>{list!.total.toLocaleString("en-IN")} messages</span>
                        <div className="flex items-center gap-2">
                            <select value={pageSize} onChange={e => { setPageSize(Number(e.target.value)); setPage(1); }} className="h-8 rounded-md border border-zinc-200 bg-white px-1.5 font-semibold dark:border-zinc-700 dark:bg-zinc-800">
                                {PAGE_SIZES.map(n => <option key={n} value={n}>{n} / page</option>)}
                            </select>
                            <button type="button" aria-label="Previous page" disabled={page <= 1} onClick={() => setPage(p => p - 1)} className="grid h-8 w-8 place-items-center rounded-md border border-zinc-200 disabled:opacity-40 dark:border-zinc-700"><ChevronLeft className="h-4 w-4" /></button>
                            <span className="font-semibold">Page {page} of {list!.totalPages}</span>
                            <button type="button" aria-label="Next page" disabled={page >= list!.totalPages} onClick={() => setPage(p => p + 1)} className="grid h-8 w-8 place-items-center rounded-md border border-zinc-200 disabled:opacity-40 dark:border-zinc-700"><ChevronRight className="h-4 w-4" /></button>
                        </div>
                    </div>
                )}
            </div>

            {open && createPortal(
                <div className="fixed inset-0 z-[100] flex justify-end bg-black/40" onClick={() => setOpen(null)}>
                    <aside onClick={e => e.stopPropagation()} className="flex h-full w-full max-w-2xl flex-col bg-white shadow-2xl dark:bg-[#27272A]">
                        <div className="flex items-center justify-between border-b border-zinc-200 px-4 py-3 dark:border-zinc-700">
                            <div className="min-w-0">
                                <h3 className="truncate text-sm font-bold">{open.detail?.topic || "Message"}</h3>
                                <p className="font-mono text-[11px] text-zinc-500">{open.name}</p>
                            </div>
                            <button type="button" aria-label="Close" onClick={() => setOpen(null)} className="grid h-8 w-8 place-items-center rounded text-zinc-500 hover:bg-zinc-100 dark:hover:bg-zinc-800"><X className="h-4 w-4" /></button>
                        </div>
                        <div className="flex-1 space-y-4 overflow-y-auto p-4">
                            {!open.detail && !open.error && <Loader2 className="mx-auto h-6 w-6 animate-spin text-zinc-400" />}
                            {open.error && <p className="text-sm text-red-600">{open.error}</p>}
                            {open.detail && (<>
                                <dl className="grid grid-cols-2 gap-x-4 gap-y-2 text-xs">
                                    {Object.entries(open.detail).filter(([k, v]) => !["payload", "processing_log"].includes(k) && (v === null || typeof v !== "object")).map(([k, v]) => (
                                        <div key={k} className="min-w-0">
                                            <dt className="text-[10px] font-extrabold uppercase tracking-wider text-[#71717A]">{k.replace(/_/g, " ")}</dt>
                                            <dd className="break-all font-semibold">{k === "status" ? <StatusPill status={String(v)} /> : String(v ?? "—")}</dd>
                                        </div>
                                    ))}
                                </dl>
                                {payload !== undefined && (
                                    <div>
                                        <p className="mb-1 text-[10px] font-extrabold uppercase tracking-wider text-[#71717A]">Payload</p>
                                        <pre className="max-h-[40vh] overflow-auto rounded-lg bg-zinc-900 p-3 text-[11px] leading-relaxed text-zinc-100">{typeof payload === "string" ? payload : JSON.stringify(payload, null, 2)}</pre>
                                    </div>
                                )}
                                {open.detail.processing_log && (
                                    <div>
                                        <p className="mb-1 text-[10px] font-extrabold uppercase tracking-wider text-[#71717A]">Processing log</p>
                                        <pre className="max-h-[30vh] overflow-auto whitespace-pre-wrap rounded-lg bg-zinc-100 p-3 text-[11px] dark:bg-zinc-900">{typeof open.detail.processing_log === "string" ? open.detail.processing_log : JSON.stringify(open.detail.processing_log, null, 2)}</pre>
                                    </div>
                                )}
                            </>)}
                        </div>
                    </aside>
                </div>,
                document.body,
            )}
        </div>
    );
}
