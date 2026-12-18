/**
 * The UC ledger between two dates: the entries, the balances brought in, and the totals and
 * balances as on the last day. Read and added up the same way as the figures in Prepare UC.
 */
import type { UCLedgerRow } from "@/services/ucLedger";
import { projectLedgerFor } from "@/services/projectLedger";
import { loadUcFigures, type HeadRef } from "@/utils/ucFill/figures";
import type { DateRange } from "@/utils/ucPeriod";
import type { UCLedgerReport } from "@/utils/ucLedgerPrint";

const openingRow = (from: string, { commit, payment }: { commit: number; payment: number }): UCLedgerRow => ({
    transactionType: "OPENING_BALANCE", transactionId: null, transactionDate: from, particulars: "Brought forward", refDetails: null,
    fundReceivedAmount: null, commitAmount: null, paymentAmount: null, commitableBalance: commit, paymentBalance: payment, balance: payment,
    status: null, bmr: null, frapAppId: null,
});

export async function fetchUCLedgerForPeriod(projectNumber: string, projectStart: string | null | undefined, heads: HeadRef[], period: DateRange):
Promise<Pick<UCLedgerReport, "heads" | "totals" | "totalsError" | "opening">> {
    const figures = await loadUcFigures({ projectNumber, projectStart, heads, from: period.from || null, to: period.to || "9999-12-31" });
    const ledger = projectLedgerFor(figures.heads.map((h) => ({ id: h.id, name: h.name, rows: h.allRows, error: h.error })), period);
    const t = ledger.totals;
    const failed = ledger.heads.filter((h) => h.error);
    return {
        heads: ledger.heads.map((h) => ({
            id: h.id, name: h.name, error: h.error,
            rows: h.opening ? [openingRow(period.from, h.opening), ...h.rows] : h.rows,
        })),
        // Added up from the heads' entries, so a head that could not be read would be missing
        totalsError: failed.length ? `${failed.map((h) => h.name).join(", ")} could not be read` : undefined,
        totals: failed.length ? null : {
            projectNumber, totalFundReceived: t.fund, totalCommitted: t.committed, totalPaid: t.paid,
            availableCommitAmount: t.availableCommit, availablePaymentAmount: t.availablePayment,
        },
        opening: !period.from || failed.length ? undefined : ledger.heads.reduce((s, h) => ({ commit: s.commit + (h.opening?.commit ?? 0), payment: s.payment + (h.opening?.payment ?? 0) }), { commit: 0, payment: 0 }),
    };
}
