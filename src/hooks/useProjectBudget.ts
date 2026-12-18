import { FRAPPE_BASE_URL } from "@/utils/frappeUrl";
import { useState, useEffect } from "react";
import { PDF_BUDGET_HEAD, PDF_BUDGET_HEAD_ID } from "@/constants/overheadFund";
import {
  fetchOverheadLedger,
  isOverheadProjectNo,
  type OverheadLedgerRow,
} from "@/services/overheadLedger";

// Re-exported so existing `import { PDF_BUDGET_HEAD } from "@/hooks/useProjectBudget"` keeps working.
export { PDF_BUDGET_HEAD, PDF_BUDGET_HEAD_ID };

/**
 * Hook to fetch Project Ledger data from the Go API service.
 * Refactored to use /ledger-api endpoints as requested.
 */

export interface BudgetEntry {
  sl: number;
  date: string;
  particulars: string;
  ref: string;
  received: number;
  committed: number;
  commitableBalance: number;
  bmr: string;
  payment: number;
  actualBalance: number;
  type: "commitment" | "transaction";
  head?: string;
  headActualBalance?: number;
  transactionId?: number;
  frapAppId?: string;
}

export interface HeadBalance {
  actual: number;
  commitable: number;
  received: number;
  committed: number;
  payment: number;
  id: number;
}

export const useProjectBudget = (projectCode: string) => {
  const [budgetData, setBudgetData] = useState<BudgetEntry[]>([]);
  const [heads, setHeads] = useState<string[]>([]);
  const [headBalances, setHeadBalances] = useState<Record<string, HeadBalance>>(
    {},
  );
  const [actualBalance, setActualBalance] = useState(0);
  const [commitableBalance, setCommitableBalance] = useState(0);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  // Heads whose ledger could not be read. Their balance shows as 0, but that 0 is unknown,
  // not real — callers that act on a zero balance must skip these.
  const [failedHeads, setFailedHeads] = useState<string[]>([]);

  useEffect(() => {
    if (!projectCode) {
      setIsLoading(false);
      return;
    }

    const fetchAllData = async () => {
      setIsLoading(true);
      setError(null);
      setFailedHeads([]);
      try {
        // An overhead fund project (PDF per employee, DPF per department) is a single pool
        // with no head dimension, and its data lives behind a whitelisted Frappe method —
        // never /ledger-api, which is an unauthenticated proxy and would expose one
        // employee's earnings, or one department's fund, to anybody
        // (see docs/pdf-project-implementation.md §5.6d). Handled first so the per-head
        // fan-out below never runs for an overhead fund.
        if (isOverheadProjectNo(projectCode)) {
          // The ledger rows are loaded alongside the balance so pages can find an
          // application's own commitment and payment (matched on frapAppId / refDetails).
          // Without them every overhead application looks uncommitted: no Record Payment,
          // no Settle Travel. A ledger failure leaves the rows empty but keeps the balance.
          const [res, ledgerRows] = await Promise.all([
            fetch(
              `${FRAPPE_BASE_URL}/api/method/rndopsapp.rndopsapp.overhead_fund.get_overhead_balance?project_number=${encodeURIComponent(projectCode)}`,
              { credentials: "include", headers: { Accept: "application/json" } },
            ),
            fetchOverheadLedger(projectCode).catch((): OverheadLedgerRow[] => []),
          ]);
          const payload = await res.json();
          const d = payload?.message?.data;
          if (!d) throw new Error(payload?.message?.message || "Could not load overhead fund balance");

          const commitable = Number(d.availableCommitAmount) || 0;
          const actual = Number(d.availablePaymentAmount) || 0;

          setHeads([PDF_BUDGET_HEAD]);
          setHeadBalances({
            [PDF_BUDGET_HEAD]: {
              received: Number(d.totalFundReceived) || 0,
              committed: Number(d.totalCommitted) || 0,
              payment: Number(d.totalPaid) || 0,
              actual,
              commitable,
              id: PDF_BUDGET_HEAD_ID,
            },
          });
          setActualBalance(actual);
          setCommitableBalance(commitable);
          setBudgetData(
            ledgerRows.map((item, idx) => ({
              sl: idx + 1,
              date: item.transactionDate || "",
              particulars: item.particulars || "",
              ref: item.refDetails || "",
              received: item.fundReceivedAmount || 0,
              committed: item.commitAmount || 0,
              payment: item.paymentAmount || 0,
              commitableBalance: item.commitableBalance ?? 0,
              // The backend normalises paymentBalance → balance for overhead rows.
              actualBalance: item.balance ?? item.paymentBalance ?? 0,
              bmr: item.bmr || "",
              type:
                item.transactionType === "Commitment" || item.transactionType === "COMMIT"
                  ? "commitment"
                  : "transaction",
              head: PDF_BUDGET_HEAD,
              headActualBalance: item.balance ?? item.paymentBalance,
              transactionId: item.transactionId,
              frapAppId: item.frapAppId,
            })),
          );
          setIsLoading(false);
          return;
        }

        // 1. Fetch the Budget Heads actually sanctioned/received for this project —
        // not every Budget Head in the system — so the commit dropdown can't book
        // a spend against a head the project was never funded under.
        const headRes = await fetch(
          `${FRAPPE_BASE_URL}/api/method/rndopsapp.rndopsapp.doctype.budget_head.budget_head.get_budget_heads_by_project?project_no=${encodeURIComponent(projectCode)}`,
          { credentials: "include", headers: { Accept: "application/json" } },
        );
        const headJson = await headRes.json();
        const projectHeads: { name: string; id: number | null; budget_head: string }[] =
          headJson?.message || [];

        const headNames = projectHeads.map((h) => h.budget_head);
        setHeads(headNames);

        // Heads without a proper Budget Head master record (plain sanction text,
        // no matching doc) have no numeric id, so there's no ledger to fan out to —
        // they still appear in the dropdown above, just with a zeroed balance.
        const availableHeads = projectHeads
          .filter((h) => h.id != null)
          .map((h) => ({ budget_head: h.budget_head, id: h.id as number }));

        // 2. Fetch Ledger Data for EACH head
        // Using Promise.all to fetch concurrently
        const promises = availableHeads.map((head: any) => {
          const apiUrl = `/ledger-api/commit-payment-transactions?projectNumber=${encodeURIComponent(projectCode)}&accountHeadId=${head.id}`;

          return fetch(apiUrl, { credentials: "include" })
            .then((res) => {
              if (!res.ok) throw new Error(`Ledger request failed (${res.status})`);
              return res.json();
            })
            .then((data) => {
              if (!Array.isArray(data)) throw new Error("Unexpected ledger response");
              return { head: head.budget_head, headId: head.id, data: data as any, failed: false };
            })
            .catch(() => {
              return { head: head.budget_head, headId: head.id, data: [] as any, failed: true };
            });
        });

        const results = await Promise.all(promises);
        setFailedHeads(results.filter((r) => r.failed).map((r) => r.head));

        // 3. Process Results
        let allEntries: BudgetEntry[] = [];
        let totalActual = 0;
        let totalCommitable = 0;
        const balances: Record<string, HeadBalance> = {};

        results.forEach(({ head, headId, data }) => {
          // Calculate head totals
          const headReceived = data.reduce(
            (sum: number, item: any) => sum + (item.fundReceivedAmount || 0),
            0,
          );
          const isVoided = (item: any) =>
            item.status === "CANCELLED" || item.status === "REJECTED";
          const headCommitted = data.reduce(
            (sum: number, item: any) =>
              isVoided(item) ? sum : sum + (item.commitAmount || 0),
            0,
          );
          const headPayment = data.reduce(
            (sum: number, item: any) =>
              isVoided(item) ? sum : sum + (item.paymentAmount || 0),
            0,
          );

          // Logic from ProjectDetailsOverview:
          // commitableBalance per row is typically running balance.
          // The API returns 'commitableBalance' and 'paymentBalance' in the object.
          // We take the last entry's balance as the current head balance
          // const lastEntry = data.length > 0 ? data[data.length - 1] : null;
          // const currentHeadActual = lastEntry ? lastEntry.paymentBalance : 0;
          // const currentHeadCommitable = lastEntry ? lastEntry.commitableBalance : 0;

          // HOWEVER, if we want to trust our own sum (safer if API pagination issues exist, but API seems to return all):
          // Let's rely on reducing the sums for robustness if API guarantees full history
          // const calcActual = headReceived - headPayment;
          // const calcCommitable = headReceived - headCommitted - headPayment;

          // ProjectDetailsOverview uses the API's provided balance fields primarily for row display
          // but calculates totals in summary view using reduce. Let's do the same.

          // What can still be committed is received − committed. A payment settles an existing
          // commitment, so it must not be deducted a second time (the ledger's "Commit Bal"
          // column ignores payments for the same reason). Cancelled commitments are already
          // excluded from headCommitted above.
          const headCommitable = headReceived - headCommitted;

          balances[head] = {
            received: headReceived,
            committed: headCommitted,
            payment: headPayment,
            actual: headReceived - headPayment, // Calculated Actual
            commitable: headCommitable,
            id: headId,
          };

          totalActual += balances[head].actual;
          totalCommitable += balances[head].commitable;

          // Map API entries to BudgetEntry interface
          const mappedEntries = data.map((item: any, idx: number) => ({
            sl: idx + 1,
            date: item.transactionDate,
            particulars: item.particulars,
            ref: item.refDetails,
            received: item.fundReceivedAmount || 0,
            committed: item.commitAmount || 0,
            payment: item.paymentAmount || 0,

            // Use API provided balances for the ledger row
            commitableBalance: item.commitableBalance,
            actualBalance: item.paymentBalance,

            bmr: item.bmr,
            type:
              item.transactionType === "Commitment" ||
              item.transactionType === "COMMIT"
                ? "commitment"
                : "transaction",
            head: head,
            headActualBalance: item.paymentBalance,
            transactionId: item.transactionId,
            frapAppId: item.frapAppId,
          }));

          allEntries = [...allEntries, ...mappedEntries];
        });

        // Sort all entries by date for a unified "All" view (optional, but good for "All" tab)
        // Note: Sl No will be per-head in the combined view unless we regenerate IDs.
        // ReimbursementDetails ledger modal filters by head anyway.

        setBudgetData(allEntries);
        setHeadBalances(balances);
        setActualBalance(totalActual);
        setCommitableBalance(totalCommitable);

        // Debug logging
      } catch (err: any) {
        setError(err.message || "Failed to load budget data");
      } finally {
        setIsLoading(false);
      }
    };

    fetchAllData();
  }, [projectCode]);

  return {
    budgetData,
    heads,
    headBalances, // Exported for the summary widget
    actualBalance,
    commitableBalance,
    isLoading,
    error,
    failedHeads,
  };
};
