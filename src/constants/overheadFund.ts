/**
 * The single budget head an overhead spend is booked against. These funds have no head
 * dimension — the balance is one pool — but an overhead commit still carries a real
 * account head. Budget Head id 1 is "Overhead".
 *
 * Kept in a module of their own so both `@/hooks/useProjectBudget` and
 * `@/services/overheadLedger` can import them without importing each other: the hook
 * needs the ledger fetch, and a cycle between the two would crash at load.
 */
export const PDF_BUDGET_HEAD = "Overhead";
export const PDF_BUDGET_HEAD_ID = 1;
