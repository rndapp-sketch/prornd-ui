import { useMemo } from "react";
import { useFrappeGetCall } from "frappe-react-sdk";
import { cn } from "@/lib/utils";
import { useProjectBudget } from "@/hooks/useProjectBudget";
import { FA_NO, FA_SUBJECT_TO_AVAILABILITY, FA_YES } from "@/services/travelSettlement";

interface Props {
    /** The TA DA Settlement's own docname (its commit is booked under this id). */
    settlementName: string;
    /** The Travel this settlement settles. */
    travelName: string;
    /** Project code the travel and settlement are charged to. */
    projectNo: string;
    /** Account Head label, as the ledger names it (e.g. "Recurring"). */
    headLabel: string;
    /** Total Amount Claimed on the settlement. */
    claimed: number;
}

const inr = (n: number) => `₹${n.toLocaleString("en-IN", { maximumFractionDigits: 2 })}`;

/**
 * What the travel committed, what this settlement claims, and how much of it is subject to
 * availability — shown on the TA/DA settlement to everyone who opens it (PI, R&D staff,
 * approvers), so nobody has to work it out from the ledger.
 *
 * A "Yes" travel committed up to the head's balance; the settlement replaces that commitment,
 * so only the claim above it needs new balance. A "Subject to Availability" travel committed
 * nothing, so the whole claim needs balance.
 */
export const TravelAssistanceSettlementPanel = ({
    settlementName,
    travelName,
    projectNo,
    headLabel,
    claimed,
}: Props) => {
    const { data: travelRes } = useFrappeGetCall<{
        message: { travel_financial_assistance?: string; total_estimate?: number } | null;
    }>(
        "frappe.client.get_value",
        {
            doctype: "Travel",
            filters: travelName,
            fieldname: JSON.stringify(["travel_financial_assistance", "total_estimate"]),
        },
        travelName ? `tada-travel-fa-summary-${travelName}` : null,
    );
    const { budgetData, headBalances, failedHeads, isLoading, error } = useProjectBudget(projectNo);

    const summary = useMemo(() => {
        const answer = String(travelRes?.message?.travel_financial_assistance || "").trim();
        if (!answer) return null;
        const estimate = Number(travelRes?.message?.total_estimate) || 0;
        const head = headLabel ? `"${headLabel}"` : "the Account Head";

        const commitmentsOf = (appId: string) =>
            budgetData
                .filter((e) => e.type === "commitment" && e.frapAppId === appId)
                .reduce((sum, e) => sum + (Number(e.committed) || 0), 0);
        const travelCommitted = commitmentsOf(travelName);
        const settlementCommitted = budgetData.some(
            (e) => e.type === "commitment" && e.frapAppId === settlementName,
        );

        const headKey = Object.keys(headBalances).find(
            (k) => k.trim().toLowerCase() === headLabel.trim().toLowerCase(),
        );
        const available =
            isLoading || error || !headKey || failedHeads.includes(headKey)
                ? null
                : Math.max(0, Number(headBalances[headKey]?.commitable) || 0);

        const rows: { label: string; value: string }[] = [];
        const lines: { text: string; tone?: "ok" | "warn" }[] = [];
        if (estimate > 0) rows.push({ label: "Travel estimate", value: inr(estimate) });

        if (answer === FA_NO) {
            rows.push({ label: "Claimed now", value: inr(claimed) });
            lines.push({ text: "The travel had no financial assistance." });
            return { answer, rows, lines };
        }

        // The part of the claim that needs fresh balance on the head.
        let needed: number;
        if (answer === FA_YES) {
            rows.push({ label: "Committed for the travel", value: inr(travelCommitted) });
            rows.push({ label: "Claimed now", value: inr(claimed) });
            needed = claimed - travelCommitted;
            if (needed > 0) {
                rows.push({ label: "Subject to availability", value: inr(needed) });
            } else if (needed < 0) {
                lines.push({ text: `${inr(-needed)} of the travel commitment will be released.` });
            } else {
                lines.push({ text: "The claim equals the travel commitment: no extra balance needed." });
            }
        } else if (answer === FA_SUBJECT_TO_AVAILABILITY) {
            rows.push({ label: "Committed for the travel", value: inr(0) });
            rows.push({ label: "Claimed now", value: inr(claimed) });
            needed = claimed;
            if (needed > 0) rows.push({ label: "Subject to availability", value: inr(needed) });
            lines.push({ text: "Nothing was committed for the travel: the claim is committed in full at this step." });
        } else {
            return { answer, rows, lines };
        }

        if (settlementCommitted) {
            lines.push({ text: `Settlement committed: the total commitment is now ${inr(claimed)}.`, tone: "ok" });
        } else if (needed > 0) {
            if (available === null) {
                lines.push({ text: `Checking the balance of ${head}…` });
            } else if (available >= needed) {
                lines.push({
                    text: `${head} has ${inr(available)} available: the ${inr(needed)} can be committed now.`,
                    tone: "ok",
                });
            } else {
                lines.push({
                    text: `${head} has ${inr(available)} available: ${inr(needed - available)} more is needed. The settlement waits until funds are available.`,
                    tone: "warn",
                });
            }
        }
        return { answer, rows, lines };
    }, [travelRes, budgetData, headBalances, failedHeads, isLoading, error, travelName, settlementName, headLabel, claimed]);

    if (!summary) return null;

    return (
        <div className="psd-card !rounded-xl px-4 py-3">
            <div className="flex items-center justify-between gap-2 mb-2">
                <span className="text-xs font-semibold text-[var(--psd-body)] uppercase tracking-wider">
                    Travel Financial Assistance
                </span>
                <span
                    className={cn(
                        "px-2.5 py-0.5 text-xs font-bold rounded-full whitespace-nowrap",
                        summary.answer === FA_YES &&
                            "bg-green-100 text-green-700 dark:bg-green-900/30 dark:text-green-400",
                        summary.answer === FA_SUBJECT_TO_AVAILABILITY &&
                            "bg-amber-100 text-amber-700 dark:bg-amber-900/30 dark:text-amber-400",
                        summary.answer === FA_NO &&
                            "bg-zinc-100 text-zinc-700 dark:bg-zinc-800 dark:text-zinc-300",
                    )}
                >
                    {summary.answer}
                </span>
            </div>
            {summary.rows.length > 0 && (
                <div className="mb-2 divide-y divide-zinc-100 dark:divide-zinc-800 border border-zinc-100 dark:border-zinc-800 rounded-lg overflow-hidden">
                    {summary.rows.map((r) => (
                        <div key={r.label} className="flex justify-between gap-2 px-3 py-1.5 text-xs">
                            <span className="text-[var(--psd-body)]">{r.label}</span>
                            <span className="font-semibold text-[var(--psd-primary)] whitespace-nowrap">{r.value}</span>
                        </div>
                    ))}
                </div>
            )}
            {summary.lines.map((l) => (
                <p
                    key={l.text}
                    className={cn(
                        "text-xs leading-relaxed",
                        l.tone === "ok" && "text-green-700 dark:text-green-400",
                        l.tone === "warn" && "text-amber-700 dark:text-amber-400",
                        !l.tone && "text-[var(--psd-body)]",
                    )}
                >
                    {l.text}
                </p>
            ))}
        </div>
    );
};
