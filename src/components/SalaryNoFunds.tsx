import React, { useEffect, useMemo, useState } from "react";
import { AlertCircle, CheckCircle2, Loader2, RefreshCw } from "lucide-react";
import { cn } from "@/lib/utils";

export interface FundStaff {
    docName: string;
    employeeId: string;
    name: string;
    designation: string;
    projectNo: string;
    /** Gross salary for the month, which is the amount committed when paying */
    salary: number;
}

interface HeadFund { name: string; balance: number }
type ProjectFund =
    | { state: "ok"; heads: HeadFund[] }
    | { state: "failed" }
    /** PDF / DPF overhead funds must not be read through the open ledger proxy */
    | { state: "skipped" };

const inr = (n: number) => `₹${Math.round(n).toLocaleString("en-IN")}`;

const getJson = async (url: string) => {
    const res = await fetch(url, { credentials: "include", headers: { Accept: "application/json" } });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return res.json();
};

interface BudgetHead { name: string; budget_head: string; id: number | null; fromMiscCommit?: boolean }

/** Which Miscellaneous Commits are about paying staff, so travel or equipment heads are not picked up */
const SALARY_COMMIT = /salar|fellowship|stipend|wages|man\s*-?\s*power|recruitment|^11$/i;

/**
 * The salary account head of each project: the Account Head chosen on its recruitment
 * (Recruitment Adhoc Contractual), approved ones first. A project with none there falls back
 * to the Budget Head of its salary-related Miscellaneous Commits.
 */
async function loadSalaryHeads(baseUrl: string): Promise<Record<string, BudgetHead[]>> {
    const list = (doctype: string, fields: string[]) =>
        getJson(`${baseUrl}/api/resource/${encodeURIComponent(doctype)}?fields=${encodeURIComponent(JSON.stringify(fields))}&limit_page_length=0`);
    const [recruitments, miscCommits, projects, budgetHeads] = await Promise.all([
        list("Recruitment Adhoc Contractual", ["*"]),
        list("Miscellaneous Commit", ["*"]),
        list("Project Registration", ["name", "project_no"]),
        list("Budget Head", ["name", "budget_head", "id"]),
    ]);
    const allHeads = budgetHeads.data as BudgetHead[];
    const headFor = (value: string): BudgetHead =>
        allHeads.find(h => h.name === value) ?? allHeads.find(h => h.budget_head === value || String(h.id) === value)
        ?? { name: value, budget_head: value, id: null };
    // A Miscellaneous Commit points at the Project Registration record, not the project number
    const projectNoOf = new Map<string, string>((projects.data as any[]).map(p => [p.name, String(p.project_no || "").trim()]));
    const isDead = (r: any) => r.docstatus === 2 || /reject|cancel/i.test(String(r.workflow_state || ""));

    /** project → account heads, preferring those on approved records */
    const group = (records: any[], projectOf: (r: any) => string, headOf: (r: any) => string) => {
        const found: Record<string, { approved: Set<string>; other: Set<string> }> = {};
        records.forEach(r => {
            const project = projectOf(r);
            const head = headOf(r);
            if (!project || !head || isDead(r)) return;
            const entry = (found[project] ??= { approved: new Set(), other: new Set() });
            (/approved/i.test(String(r.workflow_state || "")) ? entry.approved : entry.other).add(head);
        });
        return Object.entries(found).map(([project, { approved, other }]) =>
            [project, [...(approved.size ? approved : other)].map(headFor)] as const);
    };

    const fromRecruitment = group(
        recruitments.data,
        r => String(r.upfa_project_code || r.project_code || "").trim(),
        r => r.account_head,
    );
    const fromMisc = group(
        (miscCommits.data as any[]).filter(r => !/de-?commit/i.test(String(r.commit_decommit || ""))
            && [r.module, r.commit_particular].some(v => SALARY_COMMIT.test(String(v || "").trim()))),
        r => projectNoOf.get(r.project_number) || String(r.project_number || "").trim(),
        r => r.budget_head,
    );

    return Object.fromEntries([
        ...fromMisc.map(([project, heads]) => [project, heads.map(h => ({ ...h, fromMiscCommit: true }))] as const),
        // listed second, so the recruitment wins wherever it has a head
        ...fromRecruitment,
    ]);
}

/** The money left (received − paid) in a project's salary head */
async function loadFund(projectNo: string, salaryHeads: BudgetHead[]): Promise<ProjectFund> {
    if (/^(PDF|DPF)/.test(projectNo)) return { state: "skipped" };
    try {
        const heads = await Promise.all(salaryHeads.map(async h => {
            if (h.id == null) throw new Error(`Account head ${h.budget_head} has no ledger id`);
            const rows = await getJson(`/ledger-api/commit-payment-transactions?projectNumber=${encodeURIComponent(projectNo)}&accountHeadId=${h.id}`);
            if (!Array.isArray(rows)) throw new Error("Unexpected ledger response");
            return {
                name: h.fromMiscCommit ? `${h.budget_head} (from Misc. Commit)` : h.budget_head,
                balance: (rows as any[]).reduce((sum, r) => sum + (r.fundReceivedAmount || 0)
                    - (r.status === "CANCELLED" || r.status === "REJECTED" ? 0 : r.paymentAmount || 0), 0),
            };
        }));
        return { state: "ok", heads };
    } catch {
        return { state: "failed" };
    }
}

interface Props {
    baseUrl: string;
    /** Staff still to be paid this month */
    staff: FundStaff[];
    onView: (docName: string) => void;
    onHistory: (employeeId: string, name: string) => void;
}

/** Staff whose project does not have enough money in its salary head to pay them */
const SalaryNoFunds: React.FC<Props> = ({ baseUrl, staff, onView, onHistory }) => {
    const [funds, setFunds] = useState<Record<string, ProjectFund>>({});
    const [round, setRound] = useState(0);
    // The recruitment records could not be read, so no project's salary head is known
    const [headsError, setHeadsError] = useState(false);
    const projects = useMemo(() => [...new Set(staff.map(s => s.projectNo))].sort(), [staff]);
    const projectsKey = projects.join("|");

    useEffect(() => {
        let cancelled = false;
        const queue = projects.filter(p => p && p !== "—" && !funds[p]);
        if (queue.length === 0) return;
        setHeadsError(false);
        (async () => {
            let salaryHeads: Record<string, BudgetHead[]>;
            try {
                salaryHeads = await loadSalaryHeads(baseUrl);
            } catch {
                if (!cancelled) setHeadsError(true);
                return;
            }
            // A few projects at a time
            const worker = async () => {
                for (let p = queue.shift(); p && !cancelled; p = queue.shift()) {
                    const fund = await loadFund(p, salaryHeads[p] ?? []);
                    if (!cancelled) setFunds(f => ({ ...f, [p as string]: fund }));
                }
            };
            for (let i = 0; i < 4; i++) void worker();
        })();
        return () => { cancelled = true; };
        // `funds` is left out on purpose: each result must not restart the queue
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [baseUrl, projectsKey, round]);

    const checkable = projects.filter(p => p && p !== "—");
    const checked = checkable.filter(p => funds[p]).length;
    const loading = !headsError && checked < checkable.length;

    // Salary needed by everyone on the same project, since they share its balance
    const needed: Record<string, number> = {};
    staff.forEach(s => { needed[s.projectNo] = (needed[s.projectNo] || 0) + s.salary; });

    const short = staff.flatMap(s => {
        const fund = funds[s.projectNo];
        if (!s.projectNo || s.projectNo === "—") return [{ ...s, balance: null as number | null, head: "", reason: "No project number" }];
        if (!fund || fund.state !== "ok") return [];
        if (fund.heads.length === 0) return [{ ...s, balance: null, head: "", reason: "No account head found" }];
        const balance = fund.heads.reduce((sum, h) => sum + h.balance, 0);
        if (balance >= needed[s.projectNo]) return [];
        return [{ ...s, balance, head: fund.heads.map(h => h.name).join(", "), reason: balance < 1 ? "No funds" : "Not enough funds" }];
    }).sort((a, b) => a.projectNo.localeCompare(b.projectNo));

    const failed = checkable.filter(p => funds[p]?.state === "failed");
    const skipped = checkable.filter(p => funds[p]?.state === "skipped");
    const th = "whitespace-nowrap border-b border-zinc-200 bg-zinc-50 px-3 py-2 text-[10px] font-bold uppercase tracking-wider text-zinc-500 dark:border-zinc-700 dark:bg-zinc-900";
    const td = "border-b border-zinc-300 px-3 py-2 align-middle dark:border-zinc-600";

    if (headsError) {
        return (
            <div className="py-16 text-center">
                <AlertCircle className="mx-auto mb-3 h-10 w-10 text-red-500" />
                <p className="text-sm font-bold text-red-600">Could not read the recruitment and commit records, so funds were not checked.</p>
                <button type="button" onClick={() => setRound(r => r + 1)} className="mt-3 text-sm font-bold text-[#D97757] hover:underline">Try again</button>
            </div>
        );
    }

    return (
        <div>
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1 border-b border-zinc-200 px-4 py-2 text-xs dark:border-zinc-700">
                {loading ? (
                    <span className="flex items-center gap-2 font-semibold text-zinc-600 dark:text-zinc-300"><Loader2 className="h-3.5 w-3.5 animate-spin" /> Checking project funds… {checked} of {checkable.length}</span>
                ) : (
                    <span className="font-semibold text-zinc-600 dark:text-zinc-300">{short.length} staff short of funds · {checkable.length} projects checked</span>
                )}
                {failed.length > 0 && <span className="font-semibold text-red-600" title={failed.join("\n")}>{failed.length} project(s) could not be checked</span>}
                {skipped.length > 0 && <span className="text-zinc-500" title={skipped.join("\n")}>{skipped.length} overhead fund(s) not checked</span>}
                <button type="button" onClick={() => { setFunds({}); setRound(r => r + 1); }} disabled={loading} className="ml-auto inline-flex items-center gap-1.5 rounded-md border border-zinc-200 px-2.5 py-1 font-bold text-zinc-700 hover:bg-zinc-50 disabled:opacity-50 dark:border-zinc-700 dark:text-zinc-300 dark:hover:bg-zinc-800">
                    <RefreshCw className="h-3.5 w-3.5" /> Check again
                </button>
            </div>

            {short.length === 0 ? (
                !loading && (
                    <div className="py-16 text-center">
                        {failed.length ? <AlertCircle className="mx-auto mb-3 h-10 w-10 text-amber-500" /> : <CheckCircle2 className="mx-auto mb-3 h-10 w-10 text-emerald-400" />}
                        <p className="text-sm text-zinc-500">{failed.length ? "No shortfall found in the projects that could be checked." : "Every project checked has enough funds for these salaries."}</p>
                    </div>
                )
            ) : (
                <div className="max-h-[calc(100vh-280px)] overflow-auto">
                    <table className="w-full min-w-[900px] border-separate border-spacing-0 text-left text-[12px] leading-tight">
                        <thead className="sticky top-0 z-10">
                            <tr>
                                <th className={th}>#</th>
                                <th className={th}>Employee</th>
                                <th className={th}>Project</th>
                                <th className={th} title="Account Head from the recruitment, or else from a salary Miscellaneous Commit">Salary head</th>
                                <th className={cn(th, "text-right")}>Salary</th>
                                <th className={cn(th, "text-right")} title="Total salary of the listed staff on this project">Project needs</th>
                                <th className={cn(th, "text-right")}>Available</th>
                                <th className={cn(th, "text-center")}>Status</th>
                            </tr>
                        </thead>
                        <tbody className="text-zinc-700 dark:text-zinc-300">
                            {short.map((s, i) => (
                                <tr key={s.docName} onClick={() => onView(s.docName)} title="Click to view salary details" className="cursor-pointer bg-white hover:bg-blue-50 dark:bg-[#27272A] dark:hover:bg-zinc-800">
                                    <td className={cn(td, "text-zinc-400")}>{i + 1}</td>
                                    <td className={td}>
                                        <button type="button" onClick={e => { e.stopPropagation(); onHistory(s.employeeId, s.name); }} title="View full salary history" className="font-bold text-zinc-900 hover:text-[#2563EB] hover:underline dark:text-white">{s.name}</button>
                                        <p className="mt-0.5 text-[10.5px] text-zinc-500"><span className="font-mono">{s.employeeId}</span> · {s.designation}</p>
                                    </td>
                                    <td className={cn(td, "font-mono text-[11.5px]")}>{s.projectNo}</td>
                                    <td className={td}>{s.head || "—"}</td>
                                    <td className={cn(td, "text-right tabular-nums")}>{inr(s.salary)}</td>
                                    <td className={cn(td, "text-right tabular-nums")}>{inr(needed[s.projectNo])}</td>
                                    <td className={cn(td, "text-right font-bold tabular-nums text-rose-700 dark:text-rose-400")}>{s.balance === null ? "—" : inr(s.balance)}</td>
                                    <td className={cn(td, "text-center")}>
                                        <span className={cn("inline-block whitespace-nowrap rounded-full px-2 py-0.5 text-[11px] font-bold", s.reason === "No account head found" ? "bg-zinc-100 text-zinc-600 dark:bg-zinc-800 dark:text-zinc-300" : s.reason === "Not enough funds" ? "bg-amber-100 text-amber-800 dark:bg-amber-950/40 dark:text-amber-300" : "bg-red-100 text-red-700 dark:bg-red-950/40 dark:text-red-400")}>{s.reason}</span>
                                    </td>
                                </tr>
                            ))}
                        </tbody>
                    </table>
                </div>
            )}
        </div>
    );
};

export default SalaryNoFunds;
