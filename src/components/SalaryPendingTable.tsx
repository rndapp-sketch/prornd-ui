import React from "react";
import { CheckCircle2, Eye, IndianRupee, Loader2, Maximize2, RotateCcw } from "lucide-react";
import { cn } from "@/lib/utils";
import { DepartmentName } from "@/components/DepartmentName";

export interface PendingRow {
    docName: string;
    employeeId: string;
    name: string;
    designation: string;
    department: string;
    projectNo: string;
    days: number;
    daysInMonth: number;
    gross: number;
    deductions: number;
    net: number;
    selected: boolean;
    edited: boolean;
    processed: boolean;
    resigned: boolean;
    /** Highlight colour and tooltip, applied to the row */
    rowProps: React.HTMLAttributes<HTMLTableRowElement>;
}

type SortColumn = "first_name" | "project_no" | "days" | "gross" | "total_ded" | "net";

interface Props {
    rows: PendingRow[];
    /** Row shown in the side panel */
    activeDocName?: string;
    /** Folds away the Project and Actions columns, so the table fits beside the side panel */
    narrow?: boolean;
    totals: { gross: number; deductions: number; net: number };
    /** Header props and arrow that make a column sortable */
    sortable: (key: SortColumn) => React.ThHTMLAttributes<HTMLTableCellElement>;
    sortMark: (key: SortColumn) => React.ReactNode;
    onSelect: (employeeId: string, selected: boolean) => void;
    onSelectAll: (selected: boolean) => void;
    selectedCount: number;
    onPaySelected: () => void;
    paying: boolean;
    onRowClick: (e: React.MouseEvent, docName: string) => void;
    onView: (docName: string) => void;
    onSlip: (docName: string) => void;
    onReset: (docName: string) => void;
    onHistory: (employeeId: string, name: string) => void;
}

const inr = (n: number) => `₹${Math.round(Number(n) || 0).toLocaleString("en-IN")}`;
const head = "whitespace-nowrap border-b border-zinc-200 bg-zinc-50 px-2 py-2 text-[10px] font-bold uppercase tracking-wider dark:border-zinc-700 dark:bg-zinc-900";
const cell = "border-b border-zinc-300 px-2 py-2 align-middle dark:border-zinc-600";
const foot = "border-t-2 border-zinc-200 bg-zinc-50 px-2 py-2 dark:border-zinc-700 dark:bg-zinc-900";
const sub = "mt-0.5 truncate text-[10.5px] text-zinc-500 dark:text-zinc-400";
const actionCls = "inline-flex items-center gap-1 rounded-lg border px-2 py-1.5 text-[11px] font-bold transition-colors";

/** The row open in the side panel: blue fill, a line above and below, and a thick bar on the left.
 *  Styled per cell, and `.group` outranks the project highlight colour so the selection always shows. */
const ACTIVE_ROW = "[&.group>td]:!bg-[#BFD0FF] dark:[&.group>td]:!bg-[#1E3A8A] [&>td]:shadow-[inset_0_2px_0_#2563EB,inset_0_-2px_0_#2563EB] [&>td:first-child]:!shadow-[inset_6px_0_0_#2563EB,inset_0_2px_0_#2563EB,inset_0_-2px_0_#2563EB]";

/** Same timing as the side panel, so the columns and the panel move together */
const EASE = "duration-300 ease-in-out motion-reduce:transition-none";
/** The Project and Actions cells. They stay in the table and shrink to nothing, instead of popping in and out. */
const folding = (narrow: boolean) => cn("overflow-hidden whitespace-nowrap transition-[opacity,padding,visibility]", EASE, narrow && "invisible !px-0 opacity-0");

/** "Salary To Be Processed" in a summary that fits the screen. Amounts are edited in the popup. */
const SalaryPendingTable: React.FC<Props> = ({ rows, activeDocName, narrow = false, totals, sortable, sortMark, onSelect, onSelectAll, selectedCount, onPaySelected, paying, onRowClick, onView, onSlip, onReset, onHistory }) => {
    const payButton = selectedCount > 0 && (
        <button type="button" onClick={e => { e.stopPropagation(); onPaySelected(); }} disabled={paying} className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3 py-1.5 text-[11px] font-bold normal-case text-white shadow-sm hover:bg-emerald-700 disabled:opacity-60">
            {paying ? <Loader2 className="h-3 w-3 animate-spin" /> : <IndianRupee className="h-3 w-3" />}
            Pay {selectedCount} Selected
        </button>
    );
    const widths = narrow ? ["7%", "6%", "34%", "0%", "8%", "15%", "15%", "15%", "0%"] : ["4%", "4%", "21%", "17%", "6%", "10%", "10%", "10%", "18%"];

    return (
    <table className={cn(narrow ? "min-w-[560px]" : "min-w-[900px]", "transition-[min-width]", EASE, "w-full table-fixed border-separate border-spacing-0 text-left text-[12px] leading-tight")}>
        <colgroup>
            {widths.map((width, i) => <col key={i} style={{ width }} className={cn("transition-[width]", EASE)} />)}
        </colgroup>
        <thead className="sticky top-0 z-20 text-zinc-500 dark:text-zinc-400">
            <tr>
                <th className={cn(head, "text-center")}>
                    <input type="checkbox" title="Select all" checked={rows.length > 0 && rows.every(r => r.selected)} onChange={e => onSelectAll(e.target.checked)} className="h-4 w-4 cursor-pointer rounded border-zinc-300 text-[#4A6CF7]" />
                </th>
                <th className={head}>#</th>
                <th className={head} {...sortable("first_name")}>
                    <div className="flex items-center justify-between gap-2"><span>Employee{sortMark("first_name")}</span>{narrow && payButton}</div>
                </th>
                <th className={cn(head, folding(narrow))} {...sortable("project_no")}>Project{sortMark("project_no")}</th>
                <th className={cn(head, "text-center")} {...sortable("days")}>Days{sortMark("days")}</th>
                <th className={cn(head, "text-right")} {...sortable("gross")}>Gross{sortMark("gross")}</th>
                <th className={cn(head, "text-right")} {...sortable("total_ded")}>Deductions{sortMark("total_ded")}</th>
                <th className={cn(head, "text-right")} {...sortable("net")}>Net Pay{sortMark("net")}</th>
                <th className={cn(head, "text-center", folding(narrow))}>{(!narrow && payButton) || "Actions"}</th>
            </tr>
        </thead>
        <tbody className="text-zinc-700 dark:text-zinc-300">
            {rows.map((r, i) => {
                const { className: highlightClass, ...rowProps } = r.rowProps;
                return (
                    <tr key={r.docName || i} {...rowProps} onClick={e => onRowClick(e, r.docName)} className={cn("group cursor-pointer bg-white transition-colors hover:bg-blue-50 dark:bg-[#27272A] dark:hover:bg-zinc-800", r.selected && "!bg-indigo-50 dark:!bg-indigo-950/30", highlightClass, r.docName === activeDocName && ACTIVE_ROW)} aria-selected={r.docName === activeDocName}>
                        <td className={cn(cell, "text-center")}>
                            <input type="checkbox" aria-label={`Select ${r.name}`} checked={r.selected} onChange={e => onSelect(r.employeeId, e.target.checked)} className="h-4 w-4 cursor-pointer rounded border-zinc-300 text-[#4A6CF7]" />
                        </td>
                        <td className={cn(cell, "tabular-nums text-zinc-400")}>{i + 1}</td>
                        <td className={cell}>
                            <div className="flex items-center gap-1.5">
                                <button type="button" onClick={() => onHistory(r.employeeId, r.name)} title="View full salary history" className="truncate text-[12.5px] font-bold text-zinc-900 hover:text-[#2563EB] hover:underline dark:text-white">{r.name}</button>
                                {r.resigned && <span title="Resigned (approved)" className="shrink-0 rounded bg-red-600 px-1 text-[9px] font-extrabold text-white">R</span>}
                            </div>
                            <p className={sub}>
                                <span className="font-mono text-[#4A6CF7] dark:text-[#A5B4FC]">{r.employeeId}</span>
                                {r.designation && <> · {r.designation}</>}
                            </p>
                        </td>
                        <td className={cn(cell, folding(narrow))}>
                            <div className="truncate font-mono text-[11.5px]">{r.projectNo || "—"}</div>
                            <div className={sub}>{r.department && r.department !== "—" ? <DepartmentName name={r.department} /> : "—"}</div>
                        </td>
                        <td className={cn(cell, "text-center tabular-nums", r.days < r.daysInMonth && "font-bold text-amber-600")}>{r.days}</td>
                        <td className={cn(cell, "text-right font-bold tabular-nums text-emerald-700 dark:text-emerald-400")}>{inr(r.gross)}</td>
                        <td className={cn(cell, "text-right font-bold tabular-nums text-rose-700 dark:text-rose-400")}>{inr(r.deductions)}</td>
                        <td className={cn(cell, "text-right text-[13px] font-extrabold tabular-nums text-zinc-900 dark:text-white")}>{inr(r.net)}</td>
                        <td className={cn(cell, folding(narrow))}>
                            <div className="flex items-center justify-center gap-1.5">
                                <button type="button" onClick={() => onView(r.docName)} title="View and edit all columns" className={cn(actionCls, "border-blue-200 bg-blue-50 text-blue-700 hover:bg-[#4A6CF7] hover:text-white dark:border-blue-900/50 dark:bg-blue-950/20 dark:text-blue-300")}>
                                    <Maximize2 className="h-3 w-3" /> View
                                </button>
                                <button type="button" onClick={() => onSlip(r.docName)} title="Generate Pay Slip" className={cn(actionCls, "border-orange-200 bg-orange-50 text-orange-600 hover:bg-[#D97757] hover:text-white dark:border-orange-900/50 dark:bg-orange-950/20 dark:text-orange-400")}>
                                    <Eye className="h-3 w-3" /> Slip
                                </button>
                                {r.edited && (
                                    <button type="button" onClick={() => onReset(r.docName)} title={`Reset the manual edits for ${r.name} only`} className={cn(actionCls, "border-red-200 bg-red-50 text-red-700 hover:bg-red-100 dark:border-red-900/50 dark:bg-red-950/20 dark:text-red-400")}>
                                        <RotateCcw className="h-3 w-3" /> Reset
                                    </button>
                                )}
                                {r.processed && (
                                    <span className="inline-flex items-center gap-1 text-[10px] font-bold text-emerald-700 dark:text-emerald-400"><CheckCircle2 className="h-3 w-3" /> Paid</span>
                                )}
                            </div>
                        </td>
                    </tr>
                );
            })}
        </tbody>
        <tfoot className="sticky bottom-0 z-20 text-[12px] font-extrabold tabular-nums text-zinc-800 dark:text-zinc-100">
            <tr>
                <td colSpan={5} className={foot}>Total · {rows.length} staff</td>
                <td className={cn(foot, "text-right")}>{inr(totals.gross)}</td>
                <td className={cn(foot, "text-right")}>{inr(totals.deductions)}</td>
                <td className={cn(foot, "text-right")}>{inr(totals.net)}</td>
                <td className={cn(foot, folding(narrow))} />
            </tr>
        </tfoot>
    </table>
    );
};

export default SalaryPendingTable;
