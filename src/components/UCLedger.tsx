import { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useFrappePostCall } from "frappe-react-sdk";
import { BookOpenText, Download, FileSpreadsheet, Loader2, Printer, RefreshCw, X } from "lucide-react";
import { fetchUCLedger, fetchUCTotals, financialYearsSince, type UCLedgerRow } from "@/services/ucLedger";
import { generateUCLedgerCsv, generateUCLedgerHtml, type UCLedgerHead, type UCLedgerReport } from "@/utils/ucLedgerPrint";
import { fetchProjectLedger, loanLedgers, projectLedgerFor, withLoanDetails, type LedgerHead, type LoanLedger } from "@/services/projectLedger";
import { generateLoanLedgerCsv, generateLoanLedgerHtml, generateProjectLedgerCsv, generateProjectLedgerHtml } from "@/utils/projectLedgerPrint";
import { DEFAULT_VIEW, describeView, type LedgerView, type SortKey } from "@/utils/ledgerView";
import { LedgerViewBar } from "@/components/LedgerViewBar";
import { fetchUCLedgerForPeriod } from "@/utils/ucLedgerPeriod";
import { fyRange, rangeLabel, ucPeriodLabel, type DateRange } from "@/utils/ucPeriod";
import { DateInputDMY } from "@/components/ui/date-input-dmy";
import { useFloatingWindow } from "@/hooks/useFloatingWindow";
import { ResizeEdges } from "@/components/ResizeEdges";
import { htmlToPdfBytes } from "@/utils/pdfBundle";
import { isOverheadProjectNo } from "@/services/overheadLedger";

const BUDGET_HEADS_METHOD = "rndopsapp.rndopsapp.doctype.budget_head.budget_head.get_budget_heads_by_project";

const download = (blob: Blob, filename: string) => {
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
};

type Tab = "uc" | "project" | "loan";
const TABS: { key: Tab; label: string; hint: string }[] = [
    { key: "uc", label: "UC Ledger", hint: "Entries that count for the UC; loans are left out" },
    { key: "project", label: "Project Ledger", hint: "Every entry of the project, loans included" },
    { key: "loan", label: "Loan Expenditure", hint: "What was committed and paid while each loan was open" },
];

// Choices of the period list besides a financial year and "" (Accounts' default / all years)
const UC_PERIOD = "uc-period";
const CUSTOM = "custom";

/** The loan report has no Payment Balance column. */
const HIDDEN_SORTS: Record<Tab, SortKey[]> = { uc: [], project: [], loan: ["payment"] };

/**
 * Ledger reports of a UC Request's project, from the Accounts section: the UC ledger, the
 * whole project ledger, and the expenditure during each loan. Each is viewable, printable
 * and downloadable (PDF / CSV).
 */
export const UCLedgerModal = ({
    doc, deptName, floating = false, onClose,
}: {
    doc: Record<string, any>;
    deptName?: string;
    /** A window to move and resize over the page (Prepare UC), instead of covering it */
    floating?: boolean;
    onClose: () => void;
}) => {
    const projectNo: string = doc.project_no;
    const years = useMemo(() => financialYearsSince(doc.prj_start_date), [doc.prj_start_date]);
    // The report opens on the period the PI asked the UC for
    const ucPeriod = useMemo((): DateRange | null =>
        (doc.uc_period_to ? { from: doc.uc_period_from || "", to: doc.uc_period_to } : null), [doc.uc_period_from, doc.uc_period_to]);
    const [periodChoice, setPeriodChoice] = useState(ucPeriod ? UC_PERIOD : "");
    const [custom, setCustom] = useState<DateRange>(ucPeriod ?? { from: "", to: "" });
    /** Dates to report on; null for a financial year or the default view */
    const range = periodChoice === UC_PERIOD ? ucPeriod : periodChoice === CUSTOM && (custom.from || custom.to) ? custom : null;
    const { from: rangeFrom, to: rangeTo } = range ?? { from: "", to: "" };
    const rangeError = rangeFrom && rangeTo && rangeFrom > rangeTo ? "The From date is after the To date." : null;
    const financialYear = periodChoice === UC_PERIOD || periodChoice === CUSTOM ? "" : periodChoice;
    const periodLabel = range ? (periodChoice === UC_PERIOD && ucPeriodLabel(doc)) || rangeLabel(range) : financialYear ? `FY ${financialYear}` : "";
    const [tab, setTab] = useState<Tab>("uc");
    const [chosenView, setView] = useState<LedgerView>(DEFAULT_VIEW);
    // The choice carries over between tabs, less what the open one does not have
    const view = useMemo((): LedgerView => ({
        ...chosenView,
        groups: chosenView.groups.filter((g) => tab !== "uc" || g !== "loan"),
        sort: chosenView.sort.filter((l) => !HIDDEN_SORTS[tab].includes(l.key)),
    }), [chosenView, tab]);
    const [report, setReport] = useState<UCLedgerReport | null>(null);
    const [ucLoading, setLoading] = useState(true);
    const [ucError, setError] = useState<string | null>(null);
    // The project ledger and the loans come from the same entries, read when either tab is first opened
    const [projectData, setProjectData] = useState<{ heads: LedgerHead[]; loans: LoanLedger[] } | null>(null);
    const [projectError, setProjectError] = useState<string | null>(null);
    const [pdfError, setPdfError] = useState<string | null>(null);
    const [reloadKey, setReloadKey] = useState(0);
    const [isDownloading, setIsDownloading] = useState(false);
    const { rect, moveHandlers, edgeHandlers } = useFloatingWindow({ isOpen: floating, persistKey: "uc-ledger", minWidth: 760 });
    const iframeRef = useRef<HTMLIFrameElement>(null);
    const { call: fetchHeads } = useFrappePostCall<{ message: { id: number | null; budget_head: string }[] }>(BUDGET_HEADS_METHOD);

    useEffect(() => {
        if (rangeError) return;
        let cancelled = false;
        setLoading(true);
        setError(null);
        (async () => {
            try {
                const headsRes = await fetchHeads({ project_no: projectNo });
                const heads = (headsRes?.message ?? []).filter((h) => h.id != null);
                if (rangeFrom || rangeTo) {
                    const data = await fetchUCLedgerForPeriod(projectNo, doc.prj_start_date,
                        heads.map((h) => ({ id: Number(h.id), name: h.budget_head })), { from: rangeFrom, to: rangeTo });
                    if (!cancelled) setReport({ doc, deptName, financialYear: "", periodLabel, ...data });
                    return;
                }
                const fy = financialYear || undefined;
                const [totalsResult, ...headResults] = await Promise.allSettled([
                    fetchUCTotals(projectNo, fy),
                    ...heads.map((h) => fetchUCLedger(projectNo, Number(h.id), fy)),
                ]);
                if (cancelled) return;
                const ledgerHeads: UCLedgerHead[] = heads
                    .map((h, i) => {
                        const r = headResults[i];
                        return r.status === "fulfilled"
                            ? { id: Number(h.id), name: h.budget_head, rows: r.value as UCLedgerHead["rows"] }
                            : { id: Number(h.id), name: h.budget_head, rows: [], error: String((r.reason as Error)?.message || r.reason) };
                    })
                    // Heads with nothing to show are left out of the report
                    .filter((h) => h.error || h.rows.length > 0);
                setReport({
                    doc,
                    deptName,
                    financialYear,
                    totals: totalsResult.status === "fulfilled" ? (totalsResult.value as UCLedgerReport["totals"]) : null,
                    totalsError: totalsResult.status === "rejected" ? String((totalsResult.reason as Error)?.message || totalsResult.reason) : undefined,
                    heads: ledgerHeads,
                });
            } catch (err: any) {
                if (!cancelled) setError(err?.message || String(err));
            } finally {
                if (!cancelled) setLoading(false);
            }
        })();
        return () => { cancelled = true; };
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [projectNo, financialYear, rangeFrom, rangeTo, rangeError, reloadKey]);

    const needsProject = tab !== "uc";
    useEffect(() => {
        if (!needsProject || projectData) return;
        let cancelled = false;
        setProjectError(null);
        (async () => {
            try {
                const heads = await fetchProjectLedger(projectNo);
                const loans = await withLoanDetails(projectNo, loanLedgers(heads));
                if (!cancelled) setProjectData({ heads, loans });
            } catch (err) {
                if (!cancelled) setProjectError((err as Error)?.message || String(err));
            }
        })();
        return () => { cancelled = true; };
    }, [needsProject, projectData, projectNo, reloadKey]);

    const loading = needsProject ? !projectData && !projectError : ucLoading;
    const error = pdfError || (tab !== "loan" && rangeError) || (needsProject ? projectError : ucError);
    const reload = () => {
        setPdfError(null);
        setProjectData(null);
        setProjectError(null);
        setReloadKey((k) => k + 1);
    };

    const projectLedger = useMemo(() => projectData && projectLedgerFor(projectData.heads,
        rangeFrom || rangeTo ? { from: rangeFrom, to: rangeTo } : financialYear ? fyRange(financialYear) : null), [projectData, financialYear, rangeFrom, rangeTo]);
    const rows = useMemo(() => {
        const heads = tab === "uc" ? report?.heads : tab === "project" ? projectLedger?.heads : projectData?.loans.flatMap((l) => l.heads);
        return (heads ?? []).flatMap((h): UCLedgerRow[] => h.rows);
    }, [tab, report, projectLedger, projectData]);
    const { html, csv } = useMemo((): { html: string; csv: (() => string) | null } => {
        if (tab === "uc") {
            if (!report) return { html: "", csv: null };
            const args = { ...report, view };
            return { html: generateUCLedgerHtml(args), csv: () => generateUCLedgerCsv(args) };
        }
        if (!projectData || !projectLedger) return { html: "", csv: null };
        if (tab === "loan") {
            const args = { doc, deptName, view, ...projectData };
            return { html: generateLoanLedgerHtml(args), csv: () => generateLoanLedgerCsv(args) };
        }
        const args = { doc, deptName, view, periodLabel: periodLabel || "All years", ledger: projectLedger };
        return { html: generateProjectLedgerHtml(args), csv: () => generateProjectLedgerCsv(args) };
    }, [tab, report, projectData, projectLedger, periodLabel, doc, deptName, view]);
    const [blobUrl, setBlobUrl] = useState("");
    useEffect(() => {
        if (!html) { setBlobUrl(""); return; }
        const url = URL.createObjectURL(new Blob([html], { type: "text/html" }));
        setBlobUrl(url);
        return () => URL.revokeObjectURL(url);
    }, [html]);

    const fileBase = `${{ uc: "UC-Ledger", project: "Project-Ledger", loan: "Loan-Expenditure" }[tab]}-${projectNo}${tab === "loan" ? "" : range ? `-${range.from || "start"}_to_${range.to || "today"}` : financialYear ? `-FY${financialYear}` : ""}${describeView(view).file}`;

    const handleDownloadPdf = async () => {
        if (!html) return;
        setIsDownloading(true);
        setPdfError(null);
        try {
            const bytes = await htmlToPdfBytes(html, "landscape");
            download(new Blob([bytes], { type: "application/pdf" }), `${fileBase}.pdf`);
        } catch (err: any) {
            setPdfError(`PDF could not be generated: ${err?.message || err}`);
        } finally {
            setIsDownloading(false);
        }
    };

    const btn = "inline-flex items-center gap-2 px-3 py-2 rounded-lg text-sm font-medium disabled:opacity-50";
    const busy = loading || !html;

    return createPortal(
        <div
            className={floating
                ? "fixed flex flex-col z-[9999] rounded-xl border-2 border-zinc-400 dark:border-zinc-500 shadow-2xl bg-white dark:bg-zinc-900"
                : "fixed inset-0 bg-black/70 flex flex-col z-[99999]"}
            style={floating ? { left: rect.x, top: rect.y, width: rect.w, height: rect.h } : undefined}
            role="dialog"
            aria-label="Ledger"
        >
            {floating && <ResizeEdges edgeHandlers={edgeHandlers} />}
            <div className={`flex items-center justify-between gap-3 flex-wrap px-6 py-3 bg-white dark:bg-zinc-900 border-b border-zinc-200 dark:border-zinc-800 shrink-0 ${floating ? "rounded-t-xl" : ""}`}>
                <h3
                    {...(floating ? moveHandlers : {})}
                    title={floating ? "Drag to move" : undefined}
                    className={`font-bold text-zinc-900 dark:text-zinc-100 flex items-center gap-2 ${floating ? "flex-1 py-1.5 cursor-move select-none touch-none whitespace-nowrap" : ""}`}
                >
                    <BookOpenText className="w-4 h-4 text-[#D97757]" /> Ledger — {projectNo}
                </h3>
                <div className="flex items-center gap-1 rounded-lg bg-zinc-100 dark:bg-zinc-800 p-1" role="tablist" aria-label="Ledger">
                    {TABS.map((t) => (
                        <button
                            key={t.key}
                            type="button"
                            role="tab"
                            aria-selected={tab === t.key}
                            title={t.hint}
                            onClick={() => { setTab(t.key); setPdfError(null); }}
                            className={`px-3 py-1.5 rounded-md text-sm font-semibold transition-colors ${tab === t.key
                                ? "bg-white dark:bg-zinc-950 text-[#D97757] shadow-sm"
                                : "text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-100"}`}
                        >
                            {t.label}
                        </button>
                    ))}
                </div>
                <div className="flex items-center gap-2 flex-wrap">
                    {/* A loan's own dates set the period in the loan tab */}
                    {tab !== "loan" && periodChoice === CUSTOM && (["from", "to"] as const).map((end) => (
                        <label key={end} className="flex items-center gap-1.5 text-xs font-semibold text-zinc-500">
                            {end === "from" ? "From" : "To"}
                            <DateInputDMY
                                value={custom[end]}
                                onChange={(v) => setCustom((c) => ({ ...c, [end]: v }))}
                                className="w-36 px-3 py-2 text-sm font-normal text-zinc-900 dark:text-zinc-100 border border-zinc-300 dark:border-zinc-600 rounded-lg bg-white dark:bg-zinc-900"
                            />
                        </label>
                    ))}
                    {tab !== "loan" && <select
                        value={periodChoice}
                        onChange={(e) => {
                            // Start from the dates on show, to adjust them
                            if (e.target.value === CUSTOM) setCustom(range ?? (financialYear ? fyRange(financialYear) : custom));
                            setPeriodChoice(e.target.value);
                        }}
                        className="px-3 py-2 text-sm border border-zinc-300 dark:border-zinc-600 rounded-lg bg-white dark:bg-zinc-900 max-w-[20rem]"
                        title="Period"
                    >
                        {ucPeriod && <option value={UC_PERIOD}>UC period: {rangeLabel(ucPeriod)}</option>}
                        <option value={CUSTOM}>Between two dates…</option>
                        <option value="">{tab === "uc" ? "Default (PFMS: current FY · others: all years)" : "All years"}</option>
                        {years.map((y) => <option key={y} value={y}>FY {y}</option>)}
                    </select>}
                    <button onClick={reload} disabled={loading} className={`${btn} bg-zinc-100 dark:bg-zinc-800 hover:bg-zinc-200 dark:hover:bg-zinc-700 text-zinc-900 dark:text-zinc-100`} title="Reload">
                        <RefreshCw className={`w-4 h-4 ${loading ? "animate-spin" : ""}`} />
                    </button>
                    <button onClick={() => iframeRef.current?.contentWindow?.print()} disabled={busy} className={`${btn} bg-zinc-100 dark:bg-zinc-800 hover:bg-zinc-200 dark:hover:bg-zinc-700 text-zinc-900 dark:text-zinc-100`}>
                        <Printer className="w-4 h-4" /> Print
                    </button>
                    <button onClick={handleDownloadPdf} disabled={busy || isDownloading || (!!rangeError && tab !== "loan")} className={`${btn} bg-[#D97757] hover:bg-[#c66a4e] text-white`}>
                        {isDownloading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Download className="w-4 h-4" />} Download PDF
                    </button>
                    <button
                        onClick={() => csv && download(new Blob(["﻿" + csv()], { type: "text/csv;charset=utf-8" }), `${fileBase}.csv`)}
                        disabled={busy}
                        className={`${btn} border border-zinc-300 dark:border-zinc-600 text-zinc-700 dark:text-zinc-300 hover:border-[#D97757] hover:text-[#D97757]`}
                    >
                        <FileSpreadsheet className="w-4 h-4" /> Excel (CSV)
                    </button>
                    <button onClick={onClose} className="p-2 rounded-lg hover:bg-zinc-100 dark:hover:bg-zinc-800 text-zinc-500" aria-label="Close ledger">
                        <X className="w-5 h-5" />
                    </button>
                </div>
            </div>
            <LedgerViewBar view={view} onChange={setView} rows={rows} hasLoans={tab !== "uc"} hiddenSorts={HIDDEN_SORTS[tab]} />
            <div className={`flex-1 bg-zinc-300 relative min-h-0 ${floating ? "rounded-b-xl overflow-hidden" : ""}`}>
                {loading && (
                    <div className="absolute inset-0 flex items-center justify-center gap-2 text-sm font-medium text-zinc-700 bg-zinc-300/80 z-10">
                        <Loader2 className="w-4 h-4 animate-spin" /> Loading {needsProject ? "the project ledger" : "UC ledger"} from Accounts…
                    </div>
                )}
                {error && (
                    <div className="absolute top-3 left-1/2 -translate-x-1/2 z-20 px-4 py-2 rounded-lg bg-red-50 border border-red-200 text-sm text-red-700">
                        {error}
                    </div>
                )}
                {blobUrl && <iframe ref={iframeRef} src={blobUrl} className="w-full h-full border-0" title={TABS.find((t) => t.key === tab)?.label} />}
            </div>
        </div>,
        document.body,
    );
};

/** Sidebar card that opens the UC Ledger report. */
export const UCLedgerCard = ({ doc, deptName }: { doc: Record<string, any>; deptName?: string }) => {
    const [open, setOpen] = useState(false);
    // Overhead funds (PDF/DPF) must never travel over the unauthenticated /ledger-api
    // proxy (see services/overheadLedger), so they get no UC Ledger here.
    if (!doc.project_no || isOverheadProjectNo(doc.project_no)) return null;
    return (
        <>
            <div className="bg-white dark:bg-zinc-900 p-5 rounded-xl border border-zinc-200 dark:border-zinc-800 shadow-sm">
                <h3 className="text-xs font-bold text-zinc-500 dark:text-zinc-400 uppercase tracking-wider mb-2">UC Ledger</h3>
                <p className="text-xs text-zinc-500 dark:text-zinc-400 mb-3">
                    UC ledger, whole project ledger and loan expenditure of this project, head-wise, from the Accounts section.
                </p>
                <button
                    onClick={() => setOpen(true)}
                    className="w-full inline-flex items-center justify-center gap-2 px-4 py-2 rounded-lg font-bold text-sm bg-[#D97757] text-white hover:bg-[#c66a4e] shadow-sm transition-all"
                >
                    <BookOpenText className="w-4 h-4" /> UC Ledger
                </button>
            </div>
            {open && <UCLedgerModal doc={doc} deptName={deptName} onClose={() => setOpen(false)} />}
        </>
    );
};
