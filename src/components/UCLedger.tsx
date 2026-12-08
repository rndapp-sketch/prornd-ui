import { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useFrappePostCall } from "frappe-react-sdk";
import { BookOpenText, Download, FileSpreadsheet, Loader2, Printer, RefreshCw, X } from "lucide-react";
import { fetchUCLedger, fetchUCTotals, financialYearsSince } from "@/services/ucLedger";
import { generateUCLedgerCsv, generateUCLedgerHtml, type UCLedgerHead, type UCLedgerReport } from "@/utils/ucLedgerPrint";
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

/**
 * UC Ledger report of a UC Request's project — from the Accounts section's UC
 * transactions — viewable, printable and downloadable (PDF / CSV).
 */
export const UCLedgerModal = ({
    doc, deptName, onClose,
}: {
    doc: Record<string, any>;
    deptName?: string;
    onClose: () => void;
}) => {
    const projectNo: string = doc.project_no;
    const years = useMemo(() => financialYearsSince(doc.prj_start_date), [doc.prj_start_date]);
    const [financialYear, setFinancialYear] = useState("");
    const [report, setReport] = useState<UCLedgerReport | null>(null);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState<string | null>(null);
    const [reloadKey, setReloadKey] = useState(0);
    const [isDownloading, setIsDownloading] = useState(false);
    const iframeRef = useRef<HTMLIFrameElement>(null);
    const { call: fetchHeads } = useFrappePostCall<{ message: { id: number | null; budget_head: string }[] }>(BUDGET_HEADS_METHOD);

    useEffect(() => {
        let cancelled = false;
        setLoading(true);
        setError(null);
        (async () => {
            try {
                const headsRes = await fetchHeads({ project_no: projectNo });
                const heads = (headsRes?.message ?? []).filter((h) => h.id != null);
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
    }, [projectNo, financialYear, reloadKey]);

    const html = useMemo(() => (report ? generateUCLedgerHtml(report) : ""), [report]);
    const [blobUrl, setBlobUrl] = useState("");
    useEffect(() => {
        if (!html) return;
        const url = URL.createObjectURL(new Blob([html], { type: "text/html" }));
        setBlobUrl(url);
        return () => URL.revokeObjectURL(url);
    }, [html]);

    const fileBase = `UC-Ledger-${projectNo}${financialYear ? `-FY${financialYear}` : ""}`;

    const handleDownloadPdf = async () => {
        if (!html) return;
        setIsDownloading(true);
        try {
            const bytes = await htmlToPdfBytes(html, "landscape");
            download(new Blob([bytes], { type: "application/pdf" }), `${fileBase}.pdf`);
        } catch (err: any) {
            setError(`PDF could not be generated: ${err?.message || err}`);
        } finally {
            setIsDownloading(false);
        }
    };

    const btn = "inline-flex items-center gap-2 px-3 py-2 rounded-lg text-sm font-medium disabled:opacity-50";
    const busy = loading || !report;

    return createPortal(
        <div className="fixed inset-0 bg-black/70 flex flex-col z-[99999]">
            <div className="flex items-center justify-between gap-3 flex-wrap px-6 py-3 bg-white dark:bg-zinc-900 border-b border-zinc-200 dark:border-zinc-800 shrink-0">
                <h3 className="font-bold text-zinc-900 dark:text-zinc-100 flex items-center gap-2">
                    <BookOpenText className="w-4 h-4 text-[#D97757]" /> UC Ledger — {projectNo}
                </h3>
                <div className="flex items-center gap-2 flex-wrap">
                    <select
                        value={financialYear}
                        onChange={(e) => setFinancialYear(e.target.value)}
                        disabled={loading}
                        className="px-3 py-2 text-sm border border-zinc-300 dark:border-zinc-600 rounded-lg bg-white dark:bg-zinc-900"
                        title="Financial year"
                    >
                        <option value="">Default (PFMS: current FY · others: all years)</option>
                        {years.map((y) => <option key={y} value={y}>FY {y}</option>)}
                    </select>
                    <button onClick={() => setReloadKey((k) => k + 1)} disabled={loading} className={`${btn} bg-zinc-100 dark:bg-zinc-800 hover:bg-zinc-200 dark:hover:bg-zinc-700 text-zinc-900 dark:text-zinc-100`} title="Reload">
                        <RefreshCw className={`w-4 h-4 ${loading ? "animate-spin" : ""}`} />
                    </button>
                    <button onClick={() => iframeRef.current?.contentWindow?.print()} disabled={busy} className={`${btn} bg-zinc-100 dark:bg-zinc-800 hover:bg-zinc-200 dark:hover:bg-zinc-700 text-zinc-900 dark:text-zinc-100`}>
                        <Printer className="w-4 h-4" /> Print
                    </button>
                    <button onClick={handleDownloadPdf} disabled={busy || isDownloading} className={`${btn} bg-[#D97757] hover:bg-[#c66a4e] text-white`}>
                        {isDownloading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Download className="w-4 h-4" />} Download PDF
                    </button>
                    <button
                        onClick={() => report && download(new Blob(["﻿" + generateUCLedgerCsv(report)], { type: "text/csv;charset=utf-8" }), `${fileBase}.csv`)}
                        disabled={busy}
                        className={`${btn} border border-zinc-300 dark:border-zinc-600 text-zinc-700 dark:text-zinc-300 hover:border-[#D97757] hover:text-[#D97757]`}
                    >
                        <FileSpreadsheet className="w-4 h-4" /> Excel (CSV)
                    </button>
                    <button onClick={onClose} className="p-2 rounded-lg hover:bg-zinc-100 dark:hover:bg-zinc-800 text-zinc-500" aria-label="Close UC Ledger">
                        <X className="w-5 h-5" />
                    </button>
                </div>
            </div>
            <div className="flex-1 bg-zinc-300 relative min-h-0">
                {loading && (
                    <div className="absolute inset-0 flex items-center justify-center gap-2 text-sm font-medium text-zinc-700 bg-zinc-300/80 z-10">
                        <Loader2 className="w-4 h-4 animate-spin" /> Loading UC ledger from Accounts…
                    </div>
                )}
                {error && (
                    <div className="absolute top-3 left-1/2 -translate-x-1/2 z-20 px-4 py-2 rounded-lg bg-red-50 border border-red-200 text-sm text-red-700">
                        {error}
                    </div>
                )}
                {blobUrl && <iframe ref={iframeRef} src={blobUrl} className="w-full h-full border-0" title="UC Ledger" />}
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
                    Fund received, commitments and payments of this project, head-wise, from the Accounts section.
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
