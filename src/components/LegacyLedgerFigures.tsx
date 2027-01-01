import React, { useMemo, useState } from "react";
import { ChevronDownIcon, ChevronRightIcon } from "lucide-react";
import { cn } from "@/lib/utils";
import { workbookHeads } from "@/utils/legacyLedger";
import type { HeadFigures, LedgerHead, LedgerReason, LedgerRowCells } from "@/utils/legacyLedger";

/** The server sends at most this many sheets and does not say when it leaves some out. */
const SHEET_LIMIT = 20;

/** Paise are shown only when there are any, so Received − Used visibly equals Balance. */
const formatRupees = (amount: number) =>
    amount.toLocaleString("en-IN", {
        style: "currency",
        currency: "INR",
        minimumFractionDigits: Number.isInteger(amount) ? 0 : 2,
        maximumFractionDigits: 2,
    });

const REASON_TEXT: Partial<Record<LedgerReason, string>> = {
    balance_mismatch: "the entries do not add up to the sheet's closing balance",
    no_sheet_balance: "the sheet has no closing balance to check against",
    missing_column: "the Received, Payment or Balance column is missing",
    duplicate_column: "a money column appears twice",
    bad_cell: "an amount cell holds text or a broken formula",
    balance_without_entries: "the sheet states a balance but has no entries",
    entries_above_heading: "some entries sit above the column headings",
    opening_balance_as_entry: "money from an earlier ledger is entered as a transaction",
    mixed_projects: "the sheet covers more than one project",
    repeated_block: "the same entries appear twice in the sheet",
    unlabelled_total_row: "a total is mixed in with the entries",
    truncated: "the sheet is too long to read in full here; download the file to see all of it",
};

const COLUMNS = ["Received", "Used", "Committed unpaid", "Balance"] as const;

const Money = ({ amount }: { amount: number }) => (
    <span className={cn(amount < 0 && "font-bold text-[#B91C1C] dark:text-[#FCA5A5]")}>
        {formatRupees(amount)}
    </span>
);

/** On a phone each head becomes a small card, so every amount carries its own label there. */
const AmountCell = ({ label, children }: { label: string; children: React.ReactNode }) => (
    <td className="flex items-baseline justify-between gap-3 px-3 py-0.5 text-[12px] tabular-nums text-[var(--psd-heading)] md:table-cell md:whitespace-nowrap md:py-2 md:text-right">
        <span className="text-[11px] font-semibold text-[var(--psd-body)] md:hidden">{label}</span>
        {children}
    </td>
);

const HeadDetails = ({ figures }: { figures: HeadFigures }) => {
    const items: [string, number][] = [
        ["Total receipts", figures.receivedGross],
        ["Refunds and transfers out", figures.receivedReductions],
        ["Total payments", figures.usedGross],
        ["Credits and transfers in", figures.usedCredits],
    ];
    return (
        <dl className="grid grid-cols-1 gap-x-6 gap-y-1.5 min-[420px]:grid-cols-2 md:grid-cols-4">
            {items.map(([label, amount]) => (
                <div key={label}>
                    <dt className="text-[11px] font-semibold text-[var(--psd-body)]">{label}</dt>
                    <dd className="text-[12px] tabular-nums text-[var(--psd-heading)]">
                        <Money amount={amount} />
                    </dd>
                </div>
            ))}
        </dl>
    );
};

const HeadRow = ({ head }: { head: LedgerHead }) => {
    const [isOpen, setIsOpen] = useState(false);
    const Chevron = isOpen ? ChevronDownIcon : ChevronRightIcon;
    const name = (
        <span className="min-w-0 break-words">
            {head.label}
            {head.label !== head.sheetName && (
                <span className="block text-[11px] font-medium text-[var(--psd-body)]">
                    Sheet: {head.sheetName}
                </span>
            )}
        </span>
    );

    return (
        <>
            <tr className="block border-t border-[var(--psd-border)] py-2 md:table-row md:py-0">
                <th
                    scope="row"
                    className="block px-3 py-1 text-left text-[12px] font-bold text-[var(--psd-heading)] md:table-cell md:py-2"
                >
                    {head.kind === "figures" ? (
                        <button
                            type="button"
                            onClick={() => setIsOpen((open) => !open)}
                            aria-expanded={isOpen}
                            title="Show total receipts, payments, refunds and credits"
                            className="psd-focus flex items-start gap-1.5 rounded text-left hover:text-[var(--psd-primary)]"
                        >
                            <Chevron className="mt-0.5 h-3.5 w-3.5 flex-shrink-0 text-[var(--psd-body)]" />
                            {name}
                        </button>
                    ) : (
                        <span className="flex pl-5">{name}</span>
                    )}
                </th>
                {head.kind === "figures" ? (
                    <>
                        <AmountCell label={COLUMNS[0]}>
                            <Money amount={head.figures.received} />
                        </AmountCell>
                        <AmountCell label={COLUMNS[1]}>
                            <Money amount={head.figures.used} />
                        </AmountCell>
                        <AmountCell label={COLUMNS[2]}>
                            {head.figures.committedUnpaid === null ? (
                                <span
                                    className="text-[var(--psd-body)]"
                                    title="The commitments in this sheet do not agree with its commitable balance"
                                >
                                    Not verified
                                </span>
                            ) : (
                                <Money amount={head.figures.committedUnpaid} />
                            )}
                        </AmountCell>
                        <AmountCell label={COLUMNS[3]}>
                            <Money amount={head.figures.balance} />
                        </AmountCell>
                    </>
                ) : (
                    <td
                        colSpan={COLUMNS.length}
                        className="block px-3 py-1 pl-8 text-[12px] text-[var(--psd-body)] md:table-cell md:py-2 md:pl-3"
                    >
                        {head.kind === "empty"
                            ? "No entries"
                            : `Can't be totalled: ${REASON_TEXT[head.reason] ?? "the sheet could not be read as a ledger"}.`}
                    </td>
                )}
            </tr>
            {isOpen && head.kind === "figures" && (
                <tr className="block bg-[var(--psd-bg)] md:table-row">
                    <td colSpan={COLUMNS.length + 1} className="block px-3 py-2 pl-8 md:table-cell">
                        <HeadDetails figures={head.figures} />
                    </td>
                </tr>
            )}
        </>
    );
};

/**
 * Received, Used, Committed unpaid and Balance of each budget head in one old workbook.
 *
 * There is no total row on purpose: transfers between heads would be counted twice.
 * Uses the --psd-* tokens, so it must sit inside a .psd-root page.
 */
const LegacyLedgerFigures: React.FC<{
    sheets: { name: string; rows: LedgerRowCells[]; truncated: boolean }[];
}> = ({ sheets }) => {
    const { heads, repeatedSheets } = useMemo(() => workbookHeads(sheets), [sheets]);

    return (
        <section
            aria-label="Amounts by budget head"
            className="border-b border-[#D4D4D8] bg-[var(--psd-surface)] dark:border-[#52525B]"
        >
            {heads.length > 0 ? (
                <div className="overflow-x-auto">
                    <table className="block w-full border-collapse md:table">
                        <thead className="hidden bg-[var(--psd-bg)] md:table-header-group">
                            <tr>
                                <th scope="col" className="px-3 py-2 text-left text-[11px] font-bold text-[var(--psd-body)]">
                                    Head
                                </th>
                                {COLUMNS.map((column) => (
                                    <th
                                        key={column}
                                        scope="col"
                                        className="whitespace-nowrap px-3 py-2 text-right text-[11px] font-bold text-[var(--psd-body)]"
                                    >
                                        {column}
                                    </th>
                                ))}
                            </tr>
                        </thead>
                        <tbody className="block md:table-row-group">
                            {heads.map((head, index) => (
                                <HeadRow key={index} head={head} />
                            ))}
                        </tbody>
                    </table>
                </div>
            ) : (
                <p className="px-3 py-2 text-[12px] text-[var(--psd-body)]">
                    No account ledger was found in this file.
                </p>
            )}

            <div className="space-y-1 border-t border-[var(--psd-border)] px-3 py-2 text-[11px] text-[var(--psd-body)]">
                {heads.length > 0 && (
                    <p>
                        Read from the old Excel ledger. These figures may differ from any sanctioned
                        amount shown above. Used means paid.
                    </p>
                )}
                {repeatedSheets.length > 0 && (
                    <p>Not listed, because they repeat amounts from other sheets: {repeatedSheets.join(", ")}.</p>
                )}
                {sheets.length >= SHEET_LIMIT && (
                    <p>
                        Only the first {SHEET_LIMIT} sheets are read here, so this file may have more
                        heads. Download it to see every sheet.
                    </p>
                )}
            </div>
        </section>
    );
};

export default LegacyLedgerFigures;
