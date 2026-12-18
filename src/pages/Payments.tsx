import { FRAPPE_BASE_URL } from "@/utils/frappeUrl";
import React, { useState, useEffect, useCallback } from 'react';
import { FaExclamationCircle, FaArrowLeft, FaSearch } from 'react-icons/fa';
import { X } from 'lucide-react';
import { cn } from '@/lib/utils';

import { useNavigate, useSearchParams } from 'react-router-dom';
import { GlobalLoader } from '@/components/ui/global-loader';

import { ledgerService } from '@/services/ledgerService';
import { overheadFundAPI } from '@/services/apiService';
import type { CommitRecord, SettlementNet } from '@/types/ledgerTypes';
import { PaymentForm } from '@/components/PaymentForm';
import { useUserRoles } from '@/components/UserRole';
import { useFrappeAuth, useFrappePostCall } from 'frappe-react-sdk';

// Define interfaces for payments
interface PaymentRecord {
    name: string;
    project_ref_number: string;
    budget_head: string;
    payment_amount: number;
    payment_date: string;
    payment_status: string;
    payment_bmr: string;
    payment_particular: string;
    owner: string;
    creation: string;
    modified: string;
    doctype?: string;  // Module/Doctype name
    // The ledger's /account-head-payments join already computes these per payment
    // row — used to detect commits that already have a payment against them, so
    // staff can't re-initiate a second payment on a commit whose status hasn't
    // caught up yet (see commitPaymentInfo below).
    transaction_commit_number?: number | null;
    // Which service the payment came from. Project and overhead commit ids are separate
    // sequences that collide, so a commit number is only meaningful together with this.
    source?: FundSource;
    remaining_amount?: number;
    commit_status?: string;
}

type FundSource = 'project' | 'overhead';

const formatNet = (n: number) =>
    `${n < 0 ? '−' : ''}₹${Math.abs(n).toLocaleString('en-IN', { minimumFractionDigits: 2 })}`;

// Commit numbers are only unique within one source (project ledger vs overhead tables),
// so every commit <-> payment lookup is keyed on source + number.
const commitKey = (source: FundSource | undefined, num: number | null | undefined): string | null =>
    num == null ? null : `${source ?? 'project'}:${num}`;

// Frappe-styled components
const FrappeCard = ({ children, className }: { children: React.ReactNode; className?: string }) => (
    <div className={cn("bg-white dark:bg-[#27272A] rounded-2xl border border-[#E4E4E7] dark:border-[#3F3F46] shadow-sm", className)}>
        {children}
    </div>
);

const FrappeButton = ({ children, onClick, disabled, className, variant = 'ghost' }: {
    children: React.ReactNode;
    onClick?: (e?: React.MouseEvent<HTMLButtonElement>) => void;
    disabled?: boolean;
    className?: string;
    variant?: 'primary' | 'ghost' | 'outline' | 'action';
}) => (
    <button
        onClick={onClick}
        disabled={disabled}
        className={cn(
            "inline-flex items-center justify-center gap-2 px-4 py-2 rounded-lg font-bold text-sm transition-all duration-150",
            "focus:outline-none focus:ring-2 focus:ring-zinc-400 dark:focus:ring-zinc-500",
            variant === 'primary' && "bg-[#D97757] text-white hover:bg-[#D97757] shadow-md hover:shadow-lg border border-[#D97757]",
            variant === 'ghost' && "bg-transparent text-zinc-900 dark:text-zinc-100 hover:bg-zinc-200 dark:bg-zinc-700 hover:text-zinc-900 dark:text-zinc-100",
            variant === 'outline' && "bg-white border border-zinc-200 text-zinc-700 hover:bg-zinc-50 rounded-lg dark:bg-zinc-900 dark:border-zinc-700 dark:text-zinc-300 dark:hover:bg-zinc-800",
            variant === 'action' && "bg-[#D97757] text-white font-bold hover:bg-[#D97757] shadow-md hover:shadow-lg border-2 border-[#D97757]",
            "disabled:opacity-50 disabled:cursor-not-allowed disabled:shadow-none",
            className
        )}
    >
        {children}
    </button>
);

// Module IDs surfaced on the Miscellaneous Commit tab instead of Pending Commits.
const MISC_TAB_MODULE_IDS: Record<string, 'Miscellaneous Commit' | 'Recruitment Adhoc Contractual'> = {
    '25': 'Miscellaneous Commit',
    '11': 'Recruitment Adhoc Contractual',
};

// Display labels that replace the Module Registry's raw doctype names (moduleId -> label)
const MODULE_LABEL_OVERRIDES: Record<string, string> = {
    '29': 'Direct Purchase (PO)',
};

const Payments: React.FC = () => {
    const navigate = useNavigate();
    const { currentUser } = useFrappeAuth();
    const { roles } = useUserRoles(currentUser ?? null);

    // Comprehensive check for RnD Staff roles
    const isRnDStaff = roles?.some((r: string) =>
        r === "RnD Staff" || r === "R&D Staff" || r === "Research and Development Staff" ||
        r === "System Manager" || r === "staff, RnD" || r === "Hos, RnD (Head of Section, RnD)"
    );

    const [currentPage, setCurrentPage] = useState(1);
    const [selectedStatus, setSelectedStatus] = useState<string>('');
    const [selectedDoctype, setSelectedDoctype] = useState<string>('');
    const [searchQuery, setSearchQuery] = useState('');
    const [debouncedSearch, setDebouncedSearch] = useState('');
    const [isLoading, setIsLoading] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const [payments, setPayments] = useState<PaymentRecord[]>([]);

    // New State for Commits and Tabs
    const [pendingCommits, setPendingCommits] = useState<CommitRecord[]>([]);
    // Set once each list has loaded at least once; the ?pay= shortcut waits for both.
    const [commitsLoaded, setCommitsLoaded] = useState(false);
    const [paymentsLoaded, setPaymentsLoaded] = useState(false);
    const [activeTab, setActiveTab] = useState<'history' | 'commits' | 'partial' | 'misc' | 'paid'>('commits'); // Default to commits context
    const [commitPage, setCommitPage] = useState(1);
    const commitsPerPage = 50;
    const itemsPerPage = 10;

    // Search + module filter for the Pending Commits tab
    const [commitSearchQuery, setCommitSearchQuery] = useState('');
    const [debouncedCommitSearch, setDebouncedCommitSearch] = useState('');
    const [selectedCommitModule, setSelectedCommitModule] = useState<string>('');

    useEffect(() => {
        const timer = setTimeout(() => {
            setDebouncedCommitSearch(commitSearchQuery);
            setCommitPage(1);
        }, 500);
        return () => clearTimeout(timer);
    }, [commitSearchQuery]);

    // --- Miscellaneous Commit tab state ---
    // Sourced entirely from the ledger (pendingCommits) — Miscellaneous Commit (module 25)
    // and Recruitment Adhoc Contractual (module 11) commits are both filtered out of the
    // Pending Commits tab above; this tab surfaces them instead of dropping them.
    const [miscSearchQuery, setMiscSearchQuery] = useState('');
    const [debouncedMiscSearch, setDebouncedMiscSearch] = useState('');
    const [selectedMiscType, setSelectedMiscType] = useState<string>('');
    const [miscPage, setMiscPage] = useState(1);
    const miscPerPage = 50;

    useEffect(() => {
        const timer = setTimeout(() => {
            setDebouncedMiscSearch(miscSearchQuery);
            setMiscPage(1);
        }, 500);
        return () => clearTimeout(timer);
    }, [miscSearchQuery]);

    // Payment Modal State
    const [paymentModalOpen, setPaymentModalOpen] = useState(false);
    const [selectedPaymentName, setSelectedPaymentName] = useState<string | null>(null);
    const [selectedCommit, setSelectedCommit] = useState<CommitRecord | null>(null); // For new payments

    // Pay confirmation (with mandatory comment) — used on the Miscellaneous Commit tab
    // before opening the Payment Form, mirroring the workflow-action comment pattern.
    const [payConfirm, setPayConfirm] = useState<{ open: boolean; commit: CommitRecord | null; doctype: 'Miscellaneous Commit' | 'Recruitment Adhoc Contractual' }>({ open: false, commit: null, doctype: 'Miscellaneous Commit' });
    const [payConfirmComment, setPayConfirmComment] = useState('');
    const [isSubmittingPayConfirm, setIsSubmittingPayConfirm] = useState(false);
    const [payConfirmError, setPayConfirmError] = useState<string | null>(null);
    const { call: addPayConfirmComment } = useFrappePostCall('rndopsapp.rndopsapp.api.add_project_comment');

    // Debounce search input
    useEffect(() => {
        const timer = setTimeout(() => {
            setDebouncedSearch(searchQuery);
            setCurrentPage(1);
        }, 500);
        return () => clearTimeout(timer);
    }, [searchQuery]);


    // Fetch Pending Commits
    const fetchPendingCommits = useCallback(async () => {
        try {
            // Fetch commits for each status
            // const statuses = ['COMMITTED', 'SETTLED', 'PARTIALLY_PAID', 'OVERPAYMENT'];
            const statuses = ['COMMITTED', 'PARTIALLY_PAID', 'OVERPAYMENT'];
            const promises = statuses.map(status => ledgerService.getCommitsByStatus(status));

            // Overhead commits (PDF per employee, DPF per department) come from a second
            // source: the Accounts overhead API has no by-status endpoint, and its data
            // must not go through /ledger-api, so a whitelisted Frappe method returns them
            // already shaped as CommitRecord. Failure here must not blank the project
            // commits, so it resolves to an empty list rather than rejecting.
            // See docs/pdf-project-implementation.md §5.8.2 and docs/dpf-project-implementation.md §5.8.2.
            const overheadCommits = fetch(
                `${FRAPPE_BASE_URL}/api/method/${overheadFundAPI.getCommits}`,
                { credentials: 'include', headers: { Accept: 'application/json' } },
            )
                .then(r => r.json())
                .then(payload => ((payload?.message?.data ?? []) as CommitRecord[])
                    .map(c => ({ ...c, source: 'overhead' as const })))
                .catch(() => [] as CommitRecord[]);

            const [results, overhead] = await Promise.all([
                Promise.all(promises),
                overheadCommits,
            ]);
            // Flatten results and sort by date descending (latest first).
            const allCommits = [
                ...results.flat().map(c => ({ ...c, source: 'project' as const })),
                ...overhead,
            ];
            allCommits.sort((a, b) => {
                const dateA = a.commitDate ? new Date(a.commitDate).getTime() : 0;
                const dateB = b.commitDate ? new Date(b.commitDate).getTime() : 0;
                return dateB - dateA;
            });
            setPendingCommits(allCommits);
        } catch (err) {
        } finally {
            setCommitsLoaded(true);
        }
    }, []);

    // State for Budget Head Mapping
    const [budgetHeadMap, setBudgetHeadMap] = useState<Record<string, string>>({});

    // State for Module Name Mapping (moduleId -> module name)
    const [moduleNameMap, setModuleNameMap] = useState<Record<string, string>>({});

    // Fetch Budget Heads for mapping
    const fetchBudgetHeads = useCallback(async () => {
        try {
            const response = await fetch(`${FRAPPE_BASE_URL}/api/resource/Budget%20Head?fields=["budget_head","id"]&order_by=id%20asc&limit_page_length=0`, {
                credentials: "include",
                headers: { Accept: "application/json" },
            });
            const data = await response.json();
            if (data?.data) {
                const map: Record<string, string> = {};
                data.data.forEach((h: any) => {
                    map[String(h.id)] = h.budget_head;
                });
                setBudgetHeadMap(map);
            }
        } catch (err) {
        }
    }, []);

    // Fetch Module Registry to map moduleId (idx) -> doctype_name
    const fetchModuleRegistry = useCallback(async () => {
        // Fallback map in case API fails or is missing rows (covers all known modules 1–25, plus 26–30, as in the pending-task Module Registry)
        const fallbackMap: Record<string, string> = {
            '1': 'Project Registration',
            '2': 'Project Proposal',
            '3': 'Fund Received',
            '4': 'Fund Sanction',
            '5': 'Reimbursement',
            '6': 'Travel',
            '7': 'Temporary Advance',
            '8': 'Advance Settlement',
            '9': 'Direct Purchase',
            '10': 'Disbursal of Honorarium',
            '11': 'Recruitment Adhoc Contractual',
            '12': 'Disbursal of Consultancy',
            '13': 'TA DA Settlement',
            '14': 'ICSS_PO',
            '15': 'Loan Request',
            '16': 'Indent General Form',
            '17': 'Indent Cum Sanction Sheet',
            '18': 'sanction_sheet',
            '19': 'Selection Committee Report',
            '20': 'P_11 Form',
            '21': 'Leave Module',
            '22': 'Top Up Fellowship',
            '23': 'Project Staff Details',
            '24': 'Cancellation Request',
            '25': 'Miscellaneous Commit',
            '26': 'Project Staff Extension',
            '27': 'Proforma_Invoice',
            '28': 'Project Staff Resignation',
            '29': 'Direct Purchase (PO)',
            '30': 'Po Commit Adjustment',
        };
        try {
            // Use GET to avoid CSRF requirements in dev/proxy environments
            const response = await fetch(
                `${FRAPPE_BASE_URL}/api/method/frappe.client.get?doctype=Module%20Registry&name=pending-task`,
                { credentials: 'include', headers: { Accept: 'application/json' } },
            );
            const data = await response.json();
            const rows = data?.message?.doctype_name;
            const map: Record<string, string> = { ...fallbackMap };
            if (Array.isArray(rows)) {
                rows.forEach((item: any) => {
                    if (item.idx != null && item.doctype_name) {
                        map[String(item.idx)] = item.doctype_name;
                    }
                });
            }
            // The registry stores raw doctype names; show friendlier labels for these ids
            Object.assign(map, MODULE_LABEL_OVERRIDES);
            setModuleNameMap(map);
        } catch (err) {
            setModuleNameMap(fallbackMap);
        }
    }, []);

    // Fetch Payments
    // NOTE: We do NOT depend on moduleNameMap here to avoid an infinite loop.
    // moduleNameMap changes when fetchModuleRegistry completes, which would
    // re-create fetchPayments, re-trigger the useEffect, and loop forever.
    // Instead, we resolve module names in a useMemo on the payments data.
    const fetchPayments = useCallback(async () => {
        setIsLoading(true);
        try {
            // Overhead payments live in the Accounts overhead tables, not the project
            // payment table /account-head-payments reads — so without this an overhead
            // commit never found its payment and kept offering "Pay" on something already
            // paid. Same shape, so the mapping below is shared. Resolves to [] on failure
            // rather than rejecting, so it can never blank the project payments.
            // See docs/dpf-project-implementation.md §5.10.8.
            const overheadPayments = fetch(
                `${FRAPPE_BASE_URL}/api/method/${overheadFundAPI.getPayments}`,
                { credentials: 'include', headers: { Accept: 'application/json' } },
            )
                .then(r => r.json())
                .then(payload => ((payload?.message?.data ?? []) as any[])
                    .map(p => ({ ...p, __source: 'overhead' as const })))
                .catch(() => [] as any[]);

            const [projectPayments, overhead] = await Promise.all([
                ledgerService.getAllPayments(),
                overheadPayments,
            ]);
            const data = [
                ...(Array.isArray(projectPayments) ? projectPayments : []).map(p => ({ ...p, __source: 'project' as const })),
                ...overhead,
            ];
            if (data && Array.isArray(data)) {
                const loadedPayments: PaymentRecord[] = data.map((p: any) => ({
                    name: String(p.transactionPaymentNumber),
                    project_ref_number: p.projectNumber,
                    budget_head: String(p.accountHeadId),
                    payment_amount: p.paymentAmount,
                    payment_date: p.paymentDate,
                    payment_status: p.paymentStatus,
                    payment_bmr: p.bmr,
                    payment_particular: p.paymentParticular,
                    owner: '-',
                    creation: p.paymentDate,
                    modified: p.paymentDate,
                    doctype: String(p.moduleId || ''), // store raw moduleId; resolved later via useMemo
                    transaction_commit_number: p.transactionCommitNumber ?? null,
                    source: p.__source as FundSource,
                    remaining_amount: p.remainingAmount,
                    commit_status: p.commitStatus,
                }));
                // Sort descending by date
                loadedPayments.sort((a, b) => {
                    const dateA = a.payment_date ? new Date(a.payment_date).getTime() : 0;
                    const dateB = b.payment_date ? new Date(b.payment_date).getTime() : 0;
                    return dateB - dateA;
                });
                setPayments(loadedPayments);
            }
        } catch (err) {
        } finally {
            setPaymentsLoaded(true);
            setIsLoading(false);
        }
    }, []);

    // Commit ids paid during this session, before Accounts has echoed the payment back.
    const [justPaidCommitIds, setJustPaidCommitIds] = useState<Set<string>>(new Set());

    // Map commit id -> its most recent payment info. The ledger's commit `status`
    // (COMMITTED/PARTIALLY_PAID/...) frequently doesn't get updated the moment a
    // payment is created against it — new payments start life as `PENDING` and
    // the commit can keep showing up as COMMITTED here even after a payment has
    // already been submitted for it. Without this, "Pay" stays clickable and
    // staff can (and have) submitted duplicate payments on the same commit.
    // `payments` is sorted desc by date, so the first entry seen per commit id
    // is the most recent one.
    const commitPaymentInfo = React.useMemo(() => {
        const map = new Map<string, PaymentRecord>();
        payments.forEach(p => {
            const key = commitKey(p.source, p.transaction_commit_number);
            if (key != null && !map.has(key)) {
                map.set(key, p);
            }
        });
        // A payment just made in this session may not be readable back yet: both payment
        // lists are populated by the Accounts service, which receives ours over Kafka and
        // consumes it asynchronously. Refetching alone therefore leaves "Pay" on screen
        // until that round trip lands — which is what made it look like nothing happened
        // until the page was reloaded. Record it locally so the row flips the moment the
        // modal closes; the real payment replaces this as soon as it comes back.
        justPaidCommitIds.forEach(key => {
            if (!map.has(key)) {
                const [source, num] = key.split(':');
                map.set(key, {
                    name: 'pending…',
                    payment_status: 'PENDING',
                    source: source as FundSource,
                    transaction_commit_number: Number(num),
                } as PaymentRecord);
            }
        });
        return map;
    }, [payments, justPaidCommitIds]);

    // Filter out commits that have module ID '11' or resolved/raw module name 'Recruitment Adhoc Contractual'
    const filteredPendingCommits = React.useMemo(() => {
        return pendingCommits.filter(commit => {
            const rawMod = String(commit.moduleId || '');
            if (rawMod === '11' || rawMod === 'Recruitment Adhoc Contractual') {
                return false;
            }
            const resolvedName = moduleNameMap[rawMod];
            if (resolvedName === 'Recruitment Adhoc Contractual' || resolvedName === '11') {
                return false;
            }
            return true;
        });
    }, [pendingCommits, moduleNameMap]);

    // Per commit: what is PAID, and what is IN PROCESS (a payment submitted but not yet paid). Rejected / failed
    // payments count for neither. Both are spoken for, so together they are what can no longer be paid again.
    const paymentTotalsByCommit = React.useMemo(() => {
        const m = new Map<string, { paid: number; pending: number }>();
        payments.forEach(p => {
            const status = String(p.payment_status || '').toUpperCase();
            if (status !== 'PAID' && status !== 'PENDING') return;
            const key = commitKey(p.source, p.transaction_commit_number);
            if (key == null) return;
            const cur = m.get(key) || { paid: 0, pending: 0 };
            if (status === 'PAID') cur.paid += Number(p.payment_amount) || 0;
            else cur.pending += Number(p.payment_amount) || 0;
            m.set(key, cur);
        });
        return m;
    }, [payments]);
    const paymentsOf = React.useCallback((commit: CommitRecord): { paid: number; pending: number } => {
        const key = commitKey(commit.source, commit.transactionCommitNumber);
        return (key != null && paymentTotalsByCommit.get(key)) || { paid: 0, pending: 0 };
    }, [paymentTotalsByCommit]);

    // Part of the committed amount is paid or in process, but not all of it: more can be paid, up to what is left.
    // The ledger's own PARTIALLY_PAID status is trusted; otherwise it is worked out from the payments (the status can lag).
    // Settlement commits (advance / TA-DA) are paid on a different basis, so only their status counts.
    // Salary and recruitment commits (module 11, Recruitment Adhoc Contractual) and Miscellaneous Commit (25) are paid in one go
    // from their own tabs / the Salary Module, so they are never offered as "partially paid".
    const isOneShotCommit = React.useCallback((commit: CommitRecord): boolean => {
        const id = String(commit.moduleId ?? '');
        const name = (moduleNameMap[id] || '').toLowerCase();
        return id in MISC_TAB_MODULE_IDS || /recruitment|salary|miscellaneous/.test(name);
    }, [moduleNameMap]);
    const isPartiallyPaid = React.useCallback((commit: CommitRecord): boolean => {
        if (isOneShotCommit(commit)) return false;
        if (commit.status === 'PARTIALLY_PAID') return true;
        if (['8', '13'].includes(String(commit.moduleId ?? ''))) return false;
        const total = Number(commit.commitAmount) || 0;
        const { paid, pending } = paymentsOf(commit);
        const used = paid + pending;
        return used > 0 && total > 0 && used < total - 0.005;
    }, [paymentsOf, isOneShotCommit]);
    const partialCommits = React.useMemo(() => filteredPendingCommits.filter(isPartiallyPaid), [filteredPendingCommits, isPartiallyPaid]);
    const unpaidCommits = React.useMemo(() => filteredPendingCommits.filter(c => !isPartiallyPaid(c)), [filteredPendingCommits, isPartiallyPaid]);

    const [partialSearch, setPartialSearch] = useState('');
    const [partialPage, setPartialPage] = useState(1);
    const partialPerPage = 20;
    const searchedPartialCommits = React.useMemo(() => {
        const q = partialSearch.trim().toLowerCase();
        if (!q) return partialCommits;
        return partialCommits.filter(c => {
            const head = budgetHeadMap[String(c.accountHeadId)] || String(c.accountHeadId || '');
            const mod = c.moduleId ? (moduleNameMap[String(c.moduleId)] || String(c.moduleId)) : '';
            return [c.projectNumber, c.frapAppId, c.commitParticular, c.refDetails, head, mod].some(v => String(v ?? '').toLowerCase().includes(q));
        });
    }, [partialCommits, partialSearch, budgetHeadMap, moduleNameMap]);

    // Module names present in the pending commits, for the "filter by module" dropdown
    const commitModuleOptions = React.useMemo(() => {
        const names = new Set<string>();
        unpaidCommits.forEach(c => {
            const name = c.moduleId ? (moduleNameMap[String(c.moduleId)] || String(c.moduleId)) : null;
            if (name) names.add(name);
        });
        return Array.from(names).sort();
    }, [unpaidCommits, moduleNameMap]);

    // Search + module filter applied on top of filteredPendingCommits
    const searchedPendingCommits = React.useMemo(() => {
        let result = unpaidCommits;

        if (selectedCommitModule) {
            result = result.filter(c => {
                const name = c.moduleId ? (moduleNameMap[String(c.moduleId)] || String(c.moduleId)) : '';
                return name === selectedCommitModule;
            });
        }

        if (debouncedCommitSearch) {
            const q = debouncedCommitSearch.toLowerCase();
            result = result.filter(c => {
                const budgetHeadName = budgetHeadMap[String(c.accountHeadId)] || String(c.accountHeadId || '');
                const moduleName = c.moduleId ? (moduleNameMap[String(c.moduleId)] || String(c.moduleId)) : '';
                return (
                    String(c.projectNumber ?? '').toLowerCase().includes(q) ||
                    String(c.frapAppId ?? '').toLowerCase().includes(q) ||
                    String(c.commitParticular ?? '').toLowerCase().includes(q) ||
                    String(c.refDetails ?? '').toLowerCase().includes(q) ||
                    budgetHeadName.toLowerCase().includes(q) ||
                    moduleName.toLowerCase().includes(q)
                );
            });
        }

        return result;
    }, [unpaidCommits, debouncedCommitSearch, selectedCommitModule, budgetHeadMap, moduleNameMap]);

    // --- Paid tab: every payment the ledger reports as PAID (all modules, nothing excluded) ---
    const [paidSearch, setPaidSearch] = useState('');
    const [paidPage, setPaidPage] = useState(1);
    const [paidModule, setPaidModule] = useState('');
    const paidPerPage = 20;
    const allPaid = React.useMemo(
        () => payments
            .filter(p => String(p.payment_status || '').toUpperCase() === 'PAID')
            .map(p => ({
                ...p,
                moduleLabel: p.doctype ? (moduleNameMap[p.doctype] || p.doctype) : '-',
                headLabel: budgetHeadMap[String(p.budget_head)] || p.budget_head,
            })),
        [payments, moduleNameMap, budgetHeadMap],
    );
    const paidModuleOptions = React.useMemo(
        () => Array.from(new Set(allPaid.map(p => p.moduleLabel))).sort(),
        [allPaid],
    );
    const paidPayments = React.useMemo(() => {
        const q = paidSearch.trim().toLowerCase();
        return allPaid
            .filter(p => !paidModule || p.moduleLabel === paidModule)
            .filter(p => !q || [p.name, p.project_ref_number, p.headLabel, p.moduleLabel, p.payment_particular, p.payment_bmr, p.transaction_commit_number]
                .some(v => String(v ?? '').toLowerCase().includes(q)));
    }, [allPaid, paidModule, paidSearch]);
    const paidTotal = React.useMemo(
        () => paidPayments.reduce((sum, p) => sum + (Number(p.payment_amount) || 0), 0),
        [paidPayments],
    );

    // Resolve module names on payments using the moduleNameMap (runs reactively when either changes)
    // Filter out module name or id 11 or "Recruitment Adhoc Contractual"
    const resolvedPayments = React.useMemo(() => {
        const filtered = payments.filter(p => {
            const rawMod = String(p.doctype || '');
            if (rawMod === '11' || rawMod === 'Recruitment Adhoc Contractual') {
                return false;
            }
            return true;
        });
        if (Object.keys(moduleNameMap).length === 0) return filtered;
        return filtered.map(p => ({
            ...p,
            doctype: p.doctype && moduleNameMap[p.doctype] ? moduleNameMap[p.doctype] : (p.doctype || 'AccountHeadPayment'),
        })).filter(p => p.doctype !== 'Recruitment Adhoc Contractual' && p.doctype !== '11');
    }, [payments, moduleNameMap]);

    useEffect(() => {
        fetchPendingCommits();
        fetchBudgetHeads();
        fetchModuleRegistry();
        fetchPayments();
    }, [fetchPendingCommits, fetchBudgetHeads, fetchModuleRegistry, fetchPayments]);

    // Miscellaneous Commit (module 25) and Recruitment Adhoc Contractual (module 11)
    // commits ARE staged in the ledger, but both are excluded from the Pending Commits
    // tab above — surface them here instead of dropping them entirely.
    const combinedMiscTabRows = React.useMemo(() => {
        return pendingCommits
            .filter(c => {
                const rawMod = String(c.moduleId || '');
                const resolvedName = moduleNameMap[rawMod];
                return MISC_TAB_MODULE_IDS[rawMod] || resolvedName === 'Miscellaneous Commit' || resolvedName === 'Recruitment Adhoc Contractual';
            })
            .map((c, index) => {
                const rawMod = String(c.moduleId || '');
                const type = MISC_TAB_MODULE_IDS[rawMod] || (moduleNameMap[rawMod] as 'Miscellaneous Commit' | 'Recruitment Adhoc Contractual');
                return {
                    // Applications can have multiple distinct commits. Use the commit
                    // identity so sibling commits sharing one Frappe App ID stay distinct.
                    key: `ledger-${c.source ?? 'project'}-${c.transactionCommitNumber ?? `unkeyed-${index}`}`,
                    type,
                    projectNumber: c.projectNumber,
                    budgetHead: budgetHeadMap[String(c.accountHeadId)] || String(c.accountHeadId),
                    appId: c.frapAppId || '-',
                    date: c.commitDate,
                    particulars: c.commitParticular,
                    refDetails: c.refDetails,
                    amount: c.commitAmount,
                    status: c.status,
                    commit: c,
                };
            });
    }, [pendingCommits, moduleNameMap, budgetHeadMap]);

    const filteredMiscTabRows = React.useMemo(() => {
        let result = combinedMiscTabRows;
        if (selectedMiscType) {
            result = result.filter(r => r.type === selectedMiscType);
        }
        if (debouncedMiscSearch) {
            const q = debouncedMiscSearch.toLowerCase();
            result = result.filter(r =>
                r.projectNumber?.toLowerCase().includes(q) ||
                r.appId?.toLowerCase().includes(q) ||
                r.particulars?.toLowerCase().includes(q) ||
                r.budgetHead?.toLowerCase().includes(q)
            );
        }
        return result;
    }, [combinedMiscTabRows, selectedMiscType, debouncedMiscSearch]);

    // Module filter options come from the payments themselves (every module that has a payment,
    // including Miscellaneous Commit), not a fixed list that goes stale as modules are added.
    const doctypeFilterOptions = React.useMemo(() => {
        const names = new Set<string>(resolvedPayments.map(p => p.doctype || 'AccountHeadPayment'));
        if (selectedDoctype) names.add(selectedDoctype);
        return Array.from(names).sort((a, b) => a.localeCompare(b));
    }, [resolvedPayments, selectedDoctype]);

    // Client-side filtering
    const filteredPayments = React.useMemo(() => {
        let result = resolvedPayments;

        if (debouncedSearch) {
            const lowerSearch = debouncedSearch.toLowerCase();
            result = result.filter(p =>
                p.name?.toLowerCase().includes(lowerSearch) ||
                p.project_ref_number?.toLowerCase().includes(lowerSearch) ||
                p.payment_particular?.toLowerCase().includes(lowerSearch) ||
                p.owner?.toLowerCase().includes(lowerSearch)
            );
        }

        if (selectedStatus) {
            result = result.filter(p => (p.payment_status || 'PENDING') === selectedStatus);
        }

        if (selectedDoctype) {
            result = result.filter(p => (p.doctype || 'AccountHeadPayment') === selectedDoctype);
        }

        return result;
    }, [resolvedPayments, debouncedSearch, selectedStatus, selectedDoctype]);

    // Client-side pagination
    const paginatedPayments = React.useMemo(() => {
        const startIndex = (currentPage - 1) * itemsPerPage;
        return filteredPayments.slice(startIndex, startIndex + itemsPerPage);
    }, [filteredPayments, currentPage, itemsPerPage]);

    const handlePageChange = (pageNumber: number) => {
        setCurrentPage(pageNumber);
    };

    const handleStatusChange = (status: string) => {
        setSelectedStatus(status);
        setCurrentPage(1);
    };

    const handleDoctypeChange = (doctype: string) => {
        setSelectedDoctype(doctype);
        setCurrentPage(1);
    };

    const handleSearchChange = (e: React.ChangeEvent<HTMLInputElement>) => {
        setSearchQuery(e.target.value);
    };

    const getStatusBadge = (status: string) => {
        const s = status?.toUpperCase();
        let style = "bg-zinc-100 dark:bg-zinc-800 text-zinc-800 dark:text-zinc-200 border-zinc-300 dark:border-zinc-700";
        if (s === "COMMITTED") {
            style = "bg-blue-100 text-blue-800 border-blue-300";
        } else if (s === "SETTLED") {
            style = "bg-emerald-100 text-emerald-800 border-emerald-300";
        } else if (s === "PARTIALLY_PAID") {
            style = "bg-amber-100 text-amber-800 border-amber-300";
        } else if (s === "OVERPAYMENT") {
            style = "bg-purple-100 text-purple-800 border-purple-300";
        } else if (s === "PENDING" || s === "DRAFT") {
            style = "bg-zinc-100 dark:bg-zinc-800 text-zinc-800 dark:text-zinc-200 border-zinc-400 dark:border-zinc-600";
        }
        return cn("px-2.5 py-1 rounded-md text-xs font-bold border uppercase", style);
    };

    const getPageNumbers = () => {
        const totalPages = Math.ceil(filteredPayments.length / itemsPerPage) || 1;
        const pages: (number | string)[] = [];
        const maxButtons = 3;

        if (totalPages <= maxButtons) {
            for (let i = 1; i <= totalPages; i++) pages.push(i);
        } else {
            if (currentPage <= 3) {
                pages.push(1, 2, 3, '...', totalPages);
            } else if (currentPage >= totalPages - 2) {
                pages.push(1, '...', totalPages - 2, totalPages - 1, totalPages);
            } else {
                pages.push(1, '...', currentPage - 1, currentPage, currentPage + 1, '...', totalPages);
            }
        }
        return pages;
    };

    // Open payment modal for editing
    const openPaymentModal = useCallback((payment: PaymentRecord) => {
        setSelectedPaymentName(payment.name);
        setSelectedCommit(null);
        setPaymentModalOpen(true);
    }, []);

    // Create New Payment from Commit
    // The payment that stops "Pay" being offered for a commit. A PARTIALLY_PAID commit has an
    // earlier payment by definition, so that alone must not block the next instalment — only a
    // payment still in flight (PENDING, including one just made this session) does.
    const blockingPayment = (commit: CommitRecord): PaymentRecord | undefined => {
        const key = commitKey(commit.source, commit.transactionCommitNumber);
        if (key == null) return undefined;
        const latest = commitPaymentInfo.get(key);
        if (!latest) return undefined;
        if (commit.status === 'PARTIALLY_PAID' && String(latest.payment_status).toUpperCase() !== 'PENDING') {
            return undefined;
        }
        return latest;
    };

    // A TA/DA (13) or advance (8) settlement against a parent commit is paid by Accounts as
    // billAmount − every PAID payment across the parent + settlement chain, whatever amount
    // is sent (AccountHeadPaymentServiceImpl). The row's commitAmount is the chain total, so
    // when the advance was already paid it overstates what is owed: a 4,000 bill on a paid
    // 4,500 advance nets to −500, recovered from the applicant. The payment still sends the
    // bill; this is only what staff are shown. Null when nothing was paid across the chain,
    // since the commit amount is then already right.
    const settlementNetFor = React.useMemo(() => {
        const paidByCommit = new Map<string, number>();
        payments.forEach(p => {
            if (String(p.payment_status || '').toUpperCase() !== 'PAID') return;
            const key = commitKey(p.source, p.transaction_commit_number);
            if (key != null) paidByCommit.set(key, (paidByCommit.get(key) || 0) + (Number(p.payment_amount) || 0));
        });
        return (commit: CommitRecord | null | undefined): SettlementNet | null => {
            if (!commit || !['8', '13'].includes(String(commit.moduleId ?? ''))) return null;
            const root = Number(String(commit.refDetails ?? '').trim());
            if (!Number.isInteger(root) || root <= 0) return null;
            const chain = new Set<number>([root]);
            pendingCommits.forEach(c => {
                if ((c.source ?? 'project') === (commit.source ?? 'project') && Number(c.refDetails) === root && c.transactionCommitNumber != null) {
                    chain.add(c.transactionCommitNumber);
                }
            });
            if (commit.transactionCommitNumber != null) chain.add(commit.transactionCommitNumber);
            let paidAcrossChain = 0;
            chain.forEach(n => { paidAcrossChain += paidByCommit.get(commitKey(commit.source, n) as string) || 0; });
            if (paidAcrossChain <= 0) return null;
            const bill = Number(commit.billAmount ?? commit.commitAmount) || 0;
            return { bill, paidAcrossChain, net: bill - paidAcrossChain };
        };
    }, [payments, pendingCommits]);
    const selectedSettlementNet = settlementNetFor(selectedCommit);

    // Earlier payments against the commit being paid, oldest first.
    const previousPayments = React.useMemo(() => {
        const key = commitKey(selectedCommit?.source, selectedCommit?.transactionCommitNumber);
        if (key == null) return [];
        return payments
            .filter(p => commitKey(p.source, p.transaction_commit_number) === key)
            .sort((a, b) => new Date(a.payment_date || 0).getTime() - new Date(b.payment_date || 0).getTime());
    }, [payments, selectedCommit]);

    // Only PAID payments count towards what has been paid (the ledger's remainingAmount
    // does the same); PENDING / REJECTED ones are listed but not subtracted.
    const previousPaidTotal = React.useMemo(
        () => previousPayments
            .filter(p => ['PAID', 'PENDING'].includes(String(p.payment_status || '').toUpperCase()))
            .reduce((sum, p) => sum + (Number(p.payment_amount) || 0), 0),
        [previousPayments],
    );

    const initiatePaymentForCommit = useCallback((commit: CommitRecord) => {
        setSelectedPaymentName(null);
        setSelectedCommit(commit);
        setPaymentModalOpen(true);
    }, []);

    // Open the "confirm with comment" dialog before paying a Miscellaneous Commit / Recruitment tab row.
    // The comment is saved against whichever of those two doctypes the row actually belongs to
    // (see confirmPayWithComment) — callers must pass the row's resolved type.
    const requestPayConfirmation = useCallback((commit: CommitRecord, doctype: 'Miscellaneous Commit' | 'Recruitment Adhoc Contractual') => {
        setPayConfirmComment('');
        setPayConfirmError(null);
        setPayConfirm({ open: true, commit, doctype });
    }, []);

    // Shortcut from an application page: /payments?pay=<application id> pays that application's
    // open commitment exactly as its own Pay button would — on its tab (Pending, Partially Paid,
    // or Miscellaneous, which asks for a confirmation comment first). When there is nothing to
    // pay (not in the ledger yet, or a payment already in process) a note says why.
    const [searchParams, setSearchParams] = useSearchParams();
    const payForApp = searchParams.get('pay');
    const [payShortcutNote, setPayShortcutNote] = useState<string | null>(null);
    useEffect(() => {
        if (!payForApp || !commitsLoaded || !paymentsLoaded || !isRnDStaff) return;
        const commit = pendingCommits.find(c => String(c.frapAppId || '') === payForApp);
        const rawMod = String(commit?.moduleId || '');
        const modName = moduleNameMap[rawMod];
        const resolvedType = MISC_TAB_MODULE_IDS[rawMod] || (modName as 'Miscellaneous Commit' | 'Recruitment Adhoc Contractual' | undefined);
        const onMiscTab = !!commit && (resolvedType === 'Miscellaneous Commit' || resolvedType === 'Recruitment Adhoc Contractual');
        if (onMiscTab) {
            setActiveTab('misc');
            setMiscSearchQuery(payForApp);
        } else if (commit && isPartiallyPaid(commit)) {
            setActiveTab('partial');
            setPartialSearch(payForApp);
        } else {
            setActiveTab('commits');
            setCommitSearchQuery(payForApp);
        }
        if (!commit) {
            setPayShortcutNote(
                `No open commitment found for ${payForApp}. A commitment reaches the ledger shortly after approval: refresh in a minute. If it has already been paid, see the History tab.`,
            );
        } else if (blockingPayment(commit)) {
            setPayShortcutNote(`A payment for ${payForApp} is already in process: see the History tab.`);
        } else {
            setPayShortcutNote(null);
            if (onMiscTab && resolvedType) requestPayConfirmation(commit, resolvedType);
            else initiatePaymentForCommit(commit);
        }
        const next = new URLSearchParams(searchParams);
        next.delete('pay');
        setSearchParams(next, { replace: true });
        // blockingPayment / isPartiallyPaid read the loaded lists; the loaded flags gate this
        // to run once, after both lists are in.
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [payForApp, commitsLoaded, paymentsLoaded, isRnDStaff, pendingCommits]);

    const cancelPayConfirmation = useCallback(() => {
        if (isSubmittingPayConfirm) return;
        setPayConfirm({ open: false, commit: null, doctype: 'Miscellaneous Commit' });
        setPayConfirmComment('');
        setPayConfirmError(null);
    }, [isSubmittingPayConfirm]);

    const confirmPayWithComment = useCallback(async () => {
        const commit = payConfirm.commit;
        if (!commit) return;
        const trimmedComment = payConfirmComment.trim();
        if (!trimmedComment) {
            setPayConfirmError('A comment is required before proceeding.');
            return;
        }
        setIsSubmittingPayConfirm(true);
        setPayConfirmError(null);
        try {
            // The comment is saved against the row's resolved doctype (Miscellaneous Commit or
            // Recruitment Adhoc Contractual — see requestPayConfirmation). The ledger's moduleId
            // is occasionally stale/wrong for a given commit, so if that guess doesn't exist as
            // that doctype, retry once against the other one before giving up.
            if (commit.frapAppId) {
                try {
                    await addPayConfirmComment({
                        doctype: payConfirm.doctype,
                        docname: commit.frapAppId,
                        content: trimmedComment,
                    });
                } catch (err: any) {
                    if (err?.exc_type !== 'DoesNotExistError') throw err;
                    const alternate = payConfirm.doctype === 'Miscellaneous Commit'
                        ? 'Recruitment Adhoc Contractual'
                        : 'Miscellaneous Commit';
                    await addPayConfirmComment({
                        doctype: alternate,
                        docname: commit.frapAppId,
                        content: trimmedComment,
                    });
                }
            }
            setPayConfirm({ open: false, commit: null, doctype: 'Miscellaneous Commit' });
            setPayConfirmComment('');
            initiatePaymentForCommit(commit);
        } catch (err: any) {
            setPayConfirmError(err?.message || 'Failed to save comment. Please try again.');
        } finally {
            setIsSubmittingPayConfirm(false);
        }
    }, [payConfirm.commit, payConfirm.doctype, payConfirmComment, addPayConfirmComment, initiatePaymentForCommit]);


    if (error) {
        return (
            <div className="flex h-screen items-center justify-center bg-[#FAFAF9] dark:bg-[#18181B]">
                <FrappeCard className="p-8 text-center">
                    <FaExclamationCircle className="h-12 w-12 text-red-600 mx-auto mb-4" />
                    <h2 className="text-xl font-bold text-zinc-900 dark:text-zinc-100 mb-2">Error Loading Payments</h2>
                    <p className="text-zinc-900 dark:text-zinc-100">{error}</p>
                    <FrappeButton variant="primary" onClick={() => window.location.reload()} className="mt-4">
                        Retry
                    </FrappeButton>
                </FrappeCard>
            </div>
        );
    }

    const totalPages = Math.ceil(filteredPayments.length / itemsPerPage) || 0;
    const totalCount = filteredPayments.length;
    const currentCount = paginatedPayments.length;
    const indexOfFirstPayment = (currentPage - 1) * itemsPerPage;

    return (
        <div className="bg-[#FAFAF9] dark:bg-[#18181B] min-h-screen font-sans">
            <GlobalLoader isLoading={isLoading} />

            <main className="flex-1 px-0 pt-0 pb-4 w-full overflow-hidden">
                {/* Header */}
                <FrappeCard className="mb-3 overflow-hidden p-0">
                    <div className="h-[3px] bg-gradient-to-r from-[#4A6CF7] via-[#2563EB] to-[#D97757]" />
                    <div className="flex items-start gap-3 px-4 py-2.5">
                        <button
                            onClick={() => navigate(-1)}
                            className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-[#E4E4E7] dark:border-[#3F3F46] bg-[#FAFAF9] dark:bg-[#18181B] text-[#71717A] hover:text-[#D97757] hover:border-[#D97757]/30 hover:bg-[#D97757]/10 transition-colors"
                            aria-label="Go back"
                        >
                            <FaArrowLeft className="h-3.5 w-3.5" />
                        </button>
                        <div className="min-w-0">
                            <span className="text-[10px] font-extrabold uppercase tracking-[0.14em] text-[#D97757]">Finance Operations</span>
                            <h1 className="text-[18px] font-extrabold tracking-normal text-[#3F3F46] dark:text-[#E4E4E7] leading-tight">Payments</h1>
                            <p className="text-[12px] font-medium text-[#71717A] dark:text-[#A1A1AA]">View and manage payment records.</p>
                        </div>
                    </div>
                </FrappeCard>
                {payShortcutNote && (
                    <div className="mb-3 flex items-start justify-between gap-3 rounded-lg border border-amber-200 dark:border-amber-800/40 bg-amber-50 dark:bg-amber-950/20 px-4 py-2.5 text-[12.5px] font-medium text-amber-800 dark:text-amber-300">
                        <span>{payShortcutNote}</span>
                        <button onClick={() => setPayShortcutNote(null)} className="shrink-0 text-amber-700 hover:text-amber-900" aria-label="Dismiss">
                            <X className="h-4 w-4" />
                        </button>
                    </div>
                )}

                {/* Tabs */}
                <div className="mb-3 flex gap-2 border-t-2 border-[#4A6CF7]/35 pt-3 dark:border-[#818CF8]/35 overflow-x-auto" role="tablist">
                    {([
                        ['commits', 'Pending Commits', unpaidCommits.length],
                        ['partial', 'Partially Paid', partialCommits.length],
                        ['misc', 'Miscellaneous Commit', combinedMiscTabRows.length],
                        ['paid', 'Paid', allPaid.length],
                    ] as const).map(([id, label, count]) => {
                        const active = activeTab === id;
                        return (
                            <button
                                key={id}
                                role="tab"
                                aria-selected={active}
                                onClick={() => setActiveTab(id)}
                                className={cn(
                                    "flex h-10 flex-shrink-0 items-center gap-2 rounded-lg border-2 px-4 text-[12px] font-extrabold uppercase tracking-wide transition-colors",
                                    active
                                        ? "border-[#4A6CF7] bg-[#4A6CF7] text-white shadow-sm"
                                        : "border-[#C7D2FE] bg-[#EEF2FF] text-[#1E3A8A] hover:border-[#4A6CF7]/60 hover:bg-[#E0E7FF]"
                                )}
                            >
                                {label}
                                <span
                                    className={cn(
                                        "min-w-[1.5rem] rounded-full px-1.5 py-0.5 text-center text-[11px] font-bold leading-none",
                                        active ? "bg-white/20 text-white" : "bg-white text-[#1E3A8A]"
                                    )}
                                >
                                    {count}
                                </span>
                            </button>
                        );
                    })}
                </div>

                {activeTab === 'commits' && (
                    <FrappeCard className="overflow-hidden p-0">
                        <div className="bg-[#FAFAF9] dark:bg-[#27272A] px-3 py-2.5 border-b border-[#E4E4E7] dark:border-[#3F3F46]">
                            <p className="text-[12px] uppercase tracking-[0.12em] text-[#1E3A8A] dark:text-[#C7D2FE] font-extrabold">
                                Pending Commits from Ledger
                            </p>
                            <p className="text-[12px] text-[#71717A] dark:text-[#A1A1AA]">
                                These are committed funds waiting for payment or settlement.
                            </p>
                        </div>

                        {/* Search + Module Filter */}
                        <div className="px-3 py-2 border-b border-[#E4E4E7] dark:border-[#3F3F46]">
                            <div className="flex flex-col md:flex-row gap-4 items-center justify-between">
                                <div className="flex flex-1 items-center gap-4 w-full flex-wrap">
                                    <div className="relative w-full md:w-64">
                                        <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none">
                                            <FaSearch className="text-zinc-400 dark:text-zinc-500" />
                                        </div>
                                        <input
                                            type="text"
                                            placeholder="Search documents..."
                                            value={commitSearchQuery}
                                            onChange={(e) => setCommitSearchQuery(e.target.value)}
                                            className="h-9 w-full pl-10 pr-4 rounded-lg border border-[#E4E4E7] dark:border-[#3F3F46] bg-[#FAFAF9] dark:bg-[#18181B] text-[13px] text-[#3F3F46] dark:text-[#E4E4E7] placeholder:text-[#A1A1AA] focus:outline-none focus:border-[#4A6CF7] focus:ring-[3px] focus:ring-[#4A6CF7]/12 transition-colors"
                                        />
                                    </div>

                                    <div className="flex items-center gap-2">
                                        <label htmlFor="commit-module-filter" className="font-bold text-zinc-900 dark:text-zinc-100 uppercase text-sm whitespace-nowrap hidden md:block">
                                            Module:
                                        </label>
                                        <select
                                            id="commit-module-filter"
                                            value={selectedCommitModule}
                                            onChange={(e) => { setSelectedCommitModule(e.target.value); setCommitPage(1); }}
                                            className="h-9 px-3 bg-[#FAFAF9] dark:bg-[#18181B] border border-[#E4E4E7] dark:border-[#3F3F46] rounded-lg font-bold text-[12px] text-[#3F3F46] dark:text-[#E4E4E7] focus:outline-none focus:ring-[3px] focus:ring-[#4A6CF7]/12 focus:border-[#4A6CF7]"
                                        >
                                            <option value="">All Modules</option>
                                            {commitModuleOptions.map((name) => (
                                                <option key={name} value={name}>{name}</option>
                                            ))}
                                        </select>
                                    </div>

                                    {(commitSearchQuery || selectedCommitModule) && (
                                        <FrappeButton
                                            onClick={() => { setCommitSearchQuery(''); setSelectedCommitModule(''); setCommitPage(1); }}
                                            className="text-red-600 hover:bg-red-50 border border-red-200"
                                        >
                                            Clear Filters
                                        </FrappeButton>
                                    )}
                                </div>

                                <div className="text-sm text-zinc-900 dark:text-zinc-100 font-bold whitespace-nowrap">
                                    Total: {searchedPendingCommits.length} commits
                                </div>
                            </div>
                        </div>

                        <div className="overflow-x-auto">
                            <table className="w-full border border-[#E4E4E7] dark:border-[#3F3F46] rounded-lg overflow-hidden">
                                <thead className="bg-[#EEF2FF] dark:bg-[#1E3A8A]/18">
                                    <tr>
                                        <th className="px-3 py-2 text-left text-[10px] font-extrabold text-[#1E3A8A] dark:text-[#C7D2FE] uppercase tracking-wider border-r border-[#C7D2FE]/70 dark:border-[#4A6CF7]/25">Project No.</th>
                                        <th className="px-3 py-2 text-left text-[10px] font-extrabold text-[#1E3A8A] dark:text-[#C7D2FE] uppercase tracking-wider border-r border-[#C7D2FE]/70 dark:border-[#4A6CF7]/25">Account Head</th>
                                        <th className="px-3 py-2 text-left text-[10px] font-extrabold text-[#1E3A8A] dark:text-[#C7D2FE] uppercase tracking-wider border-r border-[#C7D2FE]/70 dark:border-[#4A6CF7]/25">Module</th>
                                        <th className="px-3 py-2 text-left text-[10px] font-extrabold text-[#1E3A8A] dark:text-[#C7D2FE] uppercase tracking-wider border-r border-[#C7D2FE]/70 dark:border-[#4A6CF7]/25">App ID</th>
                                        <th className="px-3 py-2 text-left text-[10px] font-extrabold text-[#1E3A8A] dark:text-[#C7D2FE] uppercase tracking-wider border-r border-[#C7D2FE]/70 dark:border-[#4A6CF7]/25">Date</th>
                                        <th className="px-3 py-2 text-left text-[10px] font-extrabold text-[#1E3A8A] dark:text-[#C7D2FE] uppercase tracking-wider border-r border-[#C7D2FE]/70 dark:border-[#4A6CF7]/25">Particulars</th>
                                        <th className="px-3 py-2 text-left text-[10px] font-extrabold text-[#1E3A8A] dark:text-[#C7D2FE] uppercase tracking-wider border-r border-[#C7D2FE]/70 dark:border-[#4A6CF7]/25">Ref Details</th>
                                        <th className="px-3 py-2 text-right text-[10px] font-extrabold text-[#1E3A8A] dark:text-[#C7D2FE] uppercase tracking-wider border-r border-[#C7D2FE]/70 dark:border-[#4A6CF7]/25">Amount</th>
                                        <th className="px-3 py-2 text-left text-[10px] font-extrabold text-[#1E3A8A] dark:text-[#C7D2FE] uppercase tracking-wider">Action</th>
                                    </tr>
                                </thead>
                                <tbody className="divide-y divide-zinc-200 dark:divide-zinc-800">
                                    {searchedPendingCommits.length > 0 ? (
                                        searchedPendingCommits
                                            .slice((commitPage - 1) * commitsPerPage, commitPage * commitsPerPage)
                                            .map((commit, idx) => {
                                                const existingPayment = blockingPayment(commit);
                                                return (
                                                <tr key={idx} className="even:bg-[#FAFAFA] hover:bg-[#EEF2FF] dark:bg-zinc-800/50">
                                                    <td className="px-3 py-2 text-sm font-mono font-medium">{commit.projectNumber}</td>
                                                    <td className="px-3 py-2 text-sm text-zinc-700 dark:text-zinc-300 font-bold">
                                                        {budgetHeadMap[String(commit.accountHeadId)] || commit.accountHeadId}
                                                    </td>
                                                    <td className="px-3 py-2 text-sm text-zinc-700 dark:text-zinc-300">
                                                        {commit.moduleId ? (moduleNameMap[String(commit.moduleId)] || commit.moduleId) : '-'}
                                                    </td>
                                                    <td className="px-3 py-2 text-sm font-mono text-zinc-600 dark:text-zinc-400">
                                                        {commit.frapAppId || '-'}
                                                    </td>
                                                    <td className="px-3 py-2 text-sm">{commit.commitDate}</td>
                                                    <td className="px-3 py-2 text-sm">{commit.commitParticular}</td>
                                                    <td className="px-3 py-2 text-sm text-zinc-600 dark:text-zinc-400">{commit.refDetails}</td>
                                                    <td className="px-3 py-2 text-right font-bold text-zinc-900 dark:text-zinc-100 text-sm">
                                                        {(() => {
                                                            const settlement = settlementNetFor(commit);
                                                            if (!settlement) {
                                                                return <>₹{commit.commitAmount?.toLocaleString('en-IN', { minimumFractionDigits: 2 })}</>;
                                                            }
                                                            return (
                                                                <div title="Settlement: bill amount less the advance already paid against the travel/advance commit">
                                                                    <div className={settlement.net < 0 ? 'text-red-600 dark:text-red-400' : ''}>
                                                                        {formatNet(settlement.net)}
                                                                    </div>
                                                                    <div className="text-[10px] font-medium text-zinc-500 dark:text-zinc-400 whitespace-nowrap">
                                                                        Bill {formatNet(settlement.bill)} − advance paid {formatNet(settlement.paidAcrossChain)}
                                                                    </div>
                                                                    {settlement.net < 0 && (
                                                                        <div className="text-[10px] font-semibold text-red-600 dark:text-red-400 whitespace-nowrap">Recover from applicant</div>
                                                                    )}
                                                                </div>
                                                            );
                                                        })()}
                                                    </td>
                                                    <td className="px-3 py-2">
                                                        <div className="flex gap-2 items-center">
                                                            {isRnDStaff && (
                                                                existingPayment ? (
                                                                    <span
                                                                        title={`Payment ${existingPayment.name} (${existingPayment.payment_status}) already exists for this commit. The commit's status here hasn't caught up with the ledger yet — check the History tab before paying again.`}
                                                                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-amber-300 dark:border-amber-700 bg-amber-50 dark:bg-amber-950/30 text-amber-700 dark:text-amber-400 text-[11px] font-bold whitespace-nowrap"
                                                                    >
                                                                        Payment Pending
                                                                    </span>
                                                                ) : (
                                                                    <FrappeButton
                                                                        variant="primary"
                                                                        className="text-xs py-1 px-3"
                                                                        onClick={() => initiatePaymentForCommit(commit)}
                                                                    >
                                                                        Pay
                                                                    </FrappeButton>
                                                                )
                                                            )}
                                                            <FrappeButton
                                                                variant="outline"
                                                                className="text-xs py-1 px-3"
                                                                onClick={() => {
                                                                    const moduleName = commit.moduleId
                                                                        ? (moduleNameMap[String(commit.moduleId)] || '').toLowerCase()
                                                                        : '';
                                                                    const appId = commit.frapAppId;

                                                                    const routeMap: Record<string, string> = {
                                                                        'reimbursement': '/reimbursement',
                                                                        'travel': '/travel',
                                                                        'temporary advance': '/temporary-advance',
                                                                        'advance settlement': '/advance-settlement',
                                                                        'fund received': '/fund-received',
                                                                        'fund sanction': '/add-fund-sanction',
                                                                        'project registration': '/project-details',
                                                                        'project proposal': '/project-proposal-details',
                                                                    };

                                                                    const basePath = routeMap[moduleName];
                                                                    if (basePath && appId) {
                                                                        navigate(`${basePath}/${appId}`);
                                                                    }
                                                                }}
                                                            >
                                                                View
                                                            </FrappeButton>
                                                        </div>
                                                    </td>
                                                </tr>
                                                );
                                            })
                                    ) : (
                                        <tr>
                                            <td colSpan={9} className="p-8 text-center text-zinc-500 dark:text-zinc-400">
                                                No pending commits found.
                                            </td>
                                        </tr>
                                    )}
                                </tbody>
                            </table>
                        </div>

                        {/* Commits Pagination */}
                        {searchedPendingCommits.length > commitsPerPage && (
                            <div className="px-4 py-2 border-t border-zinc-300 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-800/50 flex justify-between items-center">
                                <div className="text-sm text-zinc-900 dark:text-zinc-100 font-medium">
                                    Showing {(commitPage - 1) * commitsPerPage + 1} to {Math.min(commitPage * commitsPerPage, searchedPendingCommits.length)} of {searchedPendingCommits.length} commits
                                </div>
                                <div className="flex gap-1">
                                    <FrappeButton
                                        onClick={() => setCommitPage(p => Math.max(1, p - 1))}
                                        disabled={commitPage === 1}
                                        variant="outline"
                                    >
                                        Previous
                                    </FrappeButton>
                                    <FrappeButton
                                        onClick={() => setCommitPage(p => p + 1)}
                                        disabled={commitPage * commitsPerPage >= searchedPendingCommits.length}
                                        variant="outline"
                                    >
                                        Next
                                    </FrappeButton>
                                </div>
                            </div>
                        )}
                    </FrappeCard>
                )}

                {activeTab === 'partial' && (
                    <FrappeCard className="overflow-hidden p-0">
                        <div className="bg-[#FAFAF9] dark:bg-[#27272A] px-3 py-2.5 border-b border-[#E4E4E7] dark:border-[#3F3F46]">
                            <p className="text-[12px] uppercase tracking-[0.12em] text-[#1E3A8A] dark:text-[#C7D2FE] font-extrabold">Partially Paid Commits</p>
                            <p className="text-[12px] text-[#71717A] dark:text-[#A1A1AA]">
                                Part of the committed amount has been paid. You can pay more, but the total paid can never exceed the committed amount.
                            </p>
                        </div>
                        <div className="px-3 py-2 border-b border-[#E4E4E7] dark:border-[#3F3F46] flex items-center justify-between gap-3 flex-wrap">
                            <div className="relative w-full md:w-64">
                                <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none">
                                    <FaSearch className="text-zinc-400 dark:text-zinc-500" />
                                </div>
                                <input
                                    type="text"
                                    placeholder="Search documents..."
                                    value={partialSearch}
                                    onChange={(e) => { setPartialSearch(e.target.value); setPartialPage(1); }}
                                    className="h-9 w-full pl-10 pr-4 rounded-lg border border-[#E4E4E7] dark:border-[#3F3F46] bg-[#FAFAF9] dark:bg-[#18181B] text-[13px] text-[#3F3F46] dark:text-[#E4E4E7] focus:outline-none focus:border-[#4A6CF7]"
                                />
                            </div>
                            <div className="text-sm text-zinc-900 dark:text-zinc-100 font-bold whitespace-nowrap">Total: {searchedPartialCommits.length} commits</div>
                        </div>
                        <div className="overflow-x-auto">
                            <table className="w-full border border-[#E4E4E7] dark:border-[#3F3F46] rounded-lg overflow-hidden">
                                <thead className="bg-[#EEF2FF] dark:bg-[#1E3A8A]/18">
                                    <tr>
                                        {['Project No.', 'Account Head', 'Module', 'App ID', 'Date', 'Particulars', 'Committed', 'Paid', 'Remaining', 'Action'].map((h, i) => (
                                            <th key={h} className={cn("px-3 py-2 text-[10px] font-extrabold text-[#1E3A8A] dark:text-[#C7D2FE] uppercase tracking-wider", i >= 6 && i <= 8 ? "text-right" : "text-left", i < 9 && "border-r border-[#C7D2FE]/70 dark:border-[#4A6CF7]/25")}>{h}</th>
                                        ))}
                                    </tr>
                                </thead>
                                <tbody className="divide-y divide-zinc-200 dark:divide-zinc-800">
                                    {searchedPartialCommits.length > 0 ? (
                                        searchedPartialCommits
                                            .slice((partialPage - 1) * partialPerPage, partialPage * partialPerPage)
                                            .map((commit, idx) => {
                                                const total = Number(commit.commitAmount) || 0;
                                                const { paid, pending } = paymentsOf(commit);
                                                const remaining = Math.max(0, total - paid - pending);
                                                const money = (n: number) => `₹${n.toLocaleString('en-IN', { minimumFractionDigits: 2 })}`;
                                                return (
                                                    <tr key={idx} className="even:bg-[#FAFAFA] hover:bg-[#EEF2FF] dark:bg-zinc-800/50">
                                                        <td className="px-3 py-2 text-sm font-mono font-medium">{commit.projectNumber}</td>
                                                        <td className="px-3 py-2 text-sm text-zinc-700 dark:text-zinc-300 font-bold">{budgetHeadMap[String(commit.accountHeadId)] || commit.accountHeadId}</td>
                                                        <td className="px-3 py-2 text-sm text-zinc-700 dark:text-zinc-300">{commit.moduleId ? (moduleNameMap[String(commit.moduleId)] || commit.moduleId) : '-'}</td>
                                                        <td className="px-3 py-2 text-sm font-mono text-zinc-600 dark:text-zinc-400">{commit.frapAppId || '-'}</td>
                                                        <td className="px-3 py-2 text-sm">{commit.commitDate}</td>
                                                        <td className="px-3 py-2 text-sm">{commit.commitParticular}</td>
                                                        <td className="px-3 py-2 text-right text-sm font-bold">{money(total)}</td>
                                                        <td className="px-3 py-2 text-right text-sm font-bold text-emerald-700 dark:text-emerald-400">
                                                            {money(paid)}
                                                            {pending > 0 && <div className="text-[10px] font-semibold text-amber-700 dark:text-amber-400">+ {money(pending)} in process</div>}
                                                        </td>
                                                        <td className="px-3 py-2 text-right text-sm font-bold text-amber-700 dark:text-amber-400">{money(remaining)}</td>
                                                        <td className="px-3 py-2">
                                                            {isRnDStaff && (
                                                                remaining > 0 ? (
                                                                    <FrappeButton variant="primary" className="text-xs py-1 px-3" onClick={() => initiatePaymentForCommit(commit)}>
                                                                        Pay more
                                                                    </FrappeButton>
                                                                ) : (
                                                                    <span className="text-xs text-zinc-400">{pending > 0 ? 'Payment in process' : 'Fully paid'}</span>
                                                                )
                                                            )}
                                                        </td>
                                                    </tr>
                                                );
                                            })
                                    ) : (
                                        <tr>
                                            <td colSpan={10} className="p-8 text-center text-zinc-500 dark:text-zinc-400">No partially paid commits.</td>
                                        </tr>
                                    )}
                                </tbody>
                            </table>
                        </div>
                        {searchedPartialCommits.length > partialPerPage && (
                            <div className="px-4 py-2 border-t border-zinc-300 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-800/50 flex justify-between items-center">
                                <div className="text-sm text-zinc-900 dark:text-zinc-100 font-medium">
                                    Showing {(partialPage - 1) * partialPerPage + 1} to {Math.min(partialPage * partialPerPage, searchedPartialCommits.length)} of {searchedPartialCommits.length}
                                </div>
                                <div className="flex gap-1">
                                    <FrappeButton onClick={() => setPartialPage(p => Math.max(1, p - 1))} disabled={partialPage === 1} variant="outline">Previous</FrappeButton>
                                    <FrappeButton onClick={() => setPartialPage(p => p + 1)} disabled={partialPage * partialPerPage >= searchedPartialCommits.length} variant="outline">Next</FrappeButton>
                                </div>
                            </div>
                        )}
                    </FrappeCard>
                )}

                {activeTab === 'misc' && (
                    <FrappeCard className="overflow-hidden p-0">
                        <div className="bg-[#FAFAF9] dark:bg-[#27272A] px-3 py-2.5 border-b border-[#E4E4E7] dark:border-[#3F3F46]">
                            <p className="text-[12px] uppercase tracking-[0.12em] text-[#1E3A8A] dark:text-[#C7D2FE] font-extrabold">
                                Miscellaneous &amp; Recruitment Commits
                            </p>
                            <p className="text-[12px] text-[#71717A] dark:text-[#A1A1AA]">
                                Miscellaneous Commit records (not staged to the ledger) and Recruitment Adhoc Contractual commits (excluded from Pending Commits above).
                            </p>
                        </div>

                        {/* Search + Type Filter */}
                        <div className="px-3 py-2 border-b border-[#E4E4E7] dark:border-[#3F3F46]">
                            <div className="flex flex-col md:flex-row gap-4 items-center justify-between">
                                <div className="flex flex-1 items-center gap-4 w-full flex-wrap">
                                    <div className="relative w-full md:w-64">
                                        <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none">
                                            <FaSearch className="text-zinc-400 dark:text-zinc-500" />
                                        </div>
                                        <input
                                            type="text"
                                            placeholder="Search documents..."
                                            value={miscSearchQuery}
                                            onChange={(e) => setMiscSearchQuery(e.target.value)}
                                            className="h-9 w-full pl-10 pr-4 rounded-lg border border-[#E4E4E7] dark:border-[#3F3F46] bg-[#FAFAF9] dark:bg-[#18181B] text-[13px] text-[#3F3F46] dark:text-[#E4E4E7] placeholder:text-[#A1A1AA] focus:outline-none focus:border-[#4A6CF7] focus:ring-[3px] focus:ring-[#4A6CF7]/12 transition-colors"
                                        />
                                    </div>

                                    <div className="flex items-center gap-2">
                                        <label htmlFor="misc-type-filter" className="font-bold text-zinc-900 dark:text-zinc-100 uppercase text-sm whitespace-nowrap hidden md:block">
                                            Type:
                                        </label>
                                        <select
                                            id="misc-type-filter"
                                            value={selectedMiscType}
                                            onChange={(e) => { setSelectedMiscType(e.target.value); setMiscPage(1); }}
                                            className="h-9 px-3 bg-[#FAFAF9] dark:bg-[#18181B] border border-[#E4E4E7] dark:border-[#3F3F46] rounded-lg font-bold text-[12px] text-[#3F3F46] dark:text-[#E4E4E7] focus:outline-none focus:ring-[3px] focus:ring-[#4A6CF7]/12 focus:border-[#4A6CF7]"
                                        >
                                            <option value="">All Types</option>
                                            <option value="Miscellaneous Commit">Miscellaneous Commit</option>
                                            <option value="Recruitment Adhoc Contractual">Recruitment Adhoc Contractual</option>
                                        </select>
                                    </div>

                                    {(miscSearchQuery || selectedMiscType) && (
                                        <FrappeButton
                                            onClick={() => { setMiscSearchQuery(''); setSelectedMiscType(''); setMiscPage(1); }}
                                            className="text-red-600 hover:bg-red-50 border border-red-200"
                                        >
                                            Clear Filters
                                        </FrappeButton>
                                    )}
                                </div>

                                <div className="text-sm text-zinc-900 dark:text-zinc-100 font-bold whitespace-nowrap">
                                    Total: {filteredMiscTabRows.length} records
                                </div>
                            </div>
                        </div>

                        <div className="overflow-x-auto">
                            <table className="w-full border border-[#E4E4E7] dark:border-[#3F3F46] rounded-lg overflow-hidden">
                                <thead className="bg-[#EEF2FF] dark:bg-[#1E3A8A]/18">
                                    <tr>
                                        <th className="px-3 py-2 text-left text-[10px] font-extrabold text-[#1E3A8A] dark:text-[#C7D2FE] uppercase tracking-wider border-r border-[#C7D2FE]/70 dark:border-[#4A6CF7]/25">Type</th>
                                        <th className="px-3 py-2 text-left text-[10px] font-extrabold text-[#1E3A8A] dark:text-[#C7D2FE] uppercase tracking-wider border-r border-[#C7D2FE]/70 dark:border-[#4A6CF7]/25">Project No.</th>
                                        <th className="px-3 py-2 text-left text-[10px] font-extrabold text-[#1E3A8A] dark:text-[#C7D2FE] uppercase tracking-wider border-r border-[#C7D2FE]/70 dark:border-[#4A6CF7]/25">Budget Head</th>
                                        <th className="px-3 py-2 text-left text-[10px] font-extrabold text-[#1E3A8A] dark:text-[#C7D2FE] uppercase tracking-wider border-r border-[#C7D2FE]/70 dark:border-[#4A6CF7]/25">App ID</th>
                                        <th className="px-3 py-2 text-left text-[10px] font-extrabold text-[#1E3A8A] dark:text-[#C7D2FE] uppercase tracking-wider border-r border-[#C7D2FE]/70 dark:border-[#4A6CF7]/25">Commit No.</th>
                                        <th className="px-3 py-2 text-left text-[10px] font-extrabold text-[#1E3A8A] dark:text-[#C7D2FE] uppercase tracking-wider border-r border-[#C7D2FE]/70 dark:border-[#4A6CF7]/25">Date</th>
                                        <th className="px-3 py-2 text-left text-[10px] font-extrabold text-[#1E3A8A] dark:text-[#C7D2FE] uppercase tracking-wider border-r border-[#C7D2FE]/70 dark:border-[#4A6CF7]/25">Particulars</th>
                                        <th className="px-3 py-2 text-left text-[10px] font-extrabold text-[#1E3A8A] dark:text-[#C7D2FE] uppercase tracking-wider border-r border-[#C7D2FE]/70 dark:border-[#4A6CF7]/25">Ref / Linked App</th>
                                        <th className="px-3 py-2 text-right text-[10px] font-extrabold text-[#1E3A8A] dark:text-[#C7D2FE] uppercase tracking-wider border-r border-[#C7D2FE]/70 dark:border-[#4A6CF7]/25">Amount</th>
                                        <th className="px-3 py-2 text-left text-[10px] font-extrabold text-[#1E3A8A] dark:text-[#C7D2FE] uppercase tracking-wider border-r border-[#C7D2FE]/70 dark:border-[#4A6CF7]/25">Status</th>
                                        <th className="px-3 py-2 text-left text-[10px] font-extrabold text-[#1E3A8A] dark:text-[#C7D2FE] uppercase tracking-wider">Action</th>
                                    </tr>
                                </thead>
                                <tbody className="divide-y divide-zinc-200 dark:divide-zinc-800">
                                    {filteredMiscTabRows.length > 0 ? (
                                        filteredMiscTabRows
                                            .slice((miscPage - 1) * miscPerPage, miscPage * miscPerPage)
                                            .map((row) => {
                                                const existingPayment = blockingPayment(row.commit);
                                                return (
                                                <tr key={row.key} className="even:bg-[#FAFAFA] hover:bg-[#EEF2FF] dark:bg-zinc-800/50">
                                                    <td className="px-3 py-2 text-sm">
                                                        <span className={cn(
                                                            "px-2 py-0.5 rounded-full text-[10px] font-bold border",
                                                            row.type === 'Miscellaneous Commit'
                                                                ? "bg-indigo-50 text-indigo-700 border-indigo-200 dark:bg-indigo-900/20 dark:text-indigo-300 dark:border-indigo-800"
                                                                : "bg-purple-50 text-purple-700 border-purple-200 dark:bg-purple-900/20 dark:text-purple-300 dark:border-purple-800",
                                                        )}>
                                                            {row.type}
                                                        </span>
                                                    </td>
                                                    <td className="px-3 py-2 text-sm font-mono font-medium">{row.projectNumber}</td>
                                                    <td className="px-3 py-2 text-sm text-zinc-700 dark:text-zinc-300 font-bold">{row.budgetHead}</td>
                                                    <td className="px-3 py-2 text-sm font-mono text-zinc-600 dark:text-zinc-400">{row.appId}</td>
                                                    <td className="px-3 py-2 text-sm font-mono text-zinc-600 dark:text-zinc-400">{row.commit.transactionCommitNumber ?? '-'}</td>
                                                    <td className="px-3 py-2 text-sm">{row.date}</td>
                                                    <td className="px-3 py-2 text-sm">{row.particulars}</td>
                                                    <td className="px-3 py-2 text-sm text-zinc-600 dark:text-zinc-400">{row.refDetails}</td>
                                                    <td className="px-3 py-2 text-right font-bold text-zinc-900 dark:text-zinc-100 text-sm">
                                                        ₹{row.amount?.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                                                    </td>
                                                    <td className="px-3 py-2">
                                                        <span className={getStatusBadge(row.status)}>{row.status}</span>
                                                    </td>
                                                    <td className="px-3 py-2">
                                                        {isRnDStaff && (
                                                            existingPayment ? (
                                                                <span
                                                                    title={`Payment ${existingPayment.name} (${existingPayment.payment_status}) already exists for this commit. The commit's status here hasn't caught up with the ledger yet — check the History tab before paying again.`}
                                                                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-amber-300 dark:border-amber-700 bg-amber-50 dark:bg-amber-950/30 text-amber-700 dark:text-amber-400 text-[11px] font-bold whitespace-nowrap"
                                                                >
                                                                    Payment Pending
                                                                </span>
                                                            ) : (
                                                                <FrappeButton
                                                                    variant="primary"
                                                                    className="text-xs py-1 px-3"
                                                                    onClick={() => requestPayConfirmation(row.commit, row.type)}
                                                                >
                                                                    Pay
                                                                </FrappeButton>
                                                            )
                                                        )}
                                                    </td>
                                                </tr>
                                                );
                                            })
                                    ) : (
                                        <tr>
                                            <td colSpan={10} className="p-8 text-center text-zinc-500 dark:text-zinc-400">
                                                No miscellaneous or recruitment commit records found.
                                            </td>
                                        </tr>
                                    )}
                                </tbody>
                            </table>
                        </div>

                        {filteredMiscTabRows.length > miscPerPage && (
                            <div className="px-4 py-2 border-t border-zinc-300 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-800/50 flex justify-between items-center">
                                <div className="text-sm text-zinc-900 dark:text-zinc-100 font-medium">
                                    Showing {(miscPage - 1) * miscPerPage + 1} to {Math.min(miscPage * miscPerPage, filteredMiscTabRows.length)} of {filteredMiscTabRows.length} records
                                </div>
                                <div className="flex gap-1">
                                    <FrappeButton
                                        onClick={() => setMiscPage(p => Math.max(1, p - 1))}
                                        disabled={miscPage === 1}
                                        variant="outline"
                                    >
                                        Previous
                                    </FrappeButton>
                                    <FrappeButton
                                        onClick={() => setMiscPage(p => p + 1)}
                                        disabled={miscPage * miscPerPage >= filteredMiscTabRows.length}
                                        variant="outline"
                                    >
                                        Next
                                    </FrappeButton>
                                </div>
                            </div>
                        )}
                    </FrappeCard>
                )}

                {activeTab === 'paid' && (
                    <FrappeCard className="overflow-hidden p-0">
                        <div className="bg-[#FAFAF9] dark:bg-[#27272A] px-3 py-2.5 border-b border-[#E4E4E7] dark:border-[#3F3F46] flex flex-wrap items-center justify-between gap-3">
                            <div className="relative w-full md:w-72">
                                <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none">
                                    <FaSearch className="text-zinc-400 dark:text-zinc-500" />
                                </div>
                                <input
                                    type="text"
                                    placeholder="Search paid payments..."
                                    value={paidSearch}
                                    onChange={(e) => { setPaidSearch(e.target.value); setPaidPage(1); }}
                                    className="h-9 w-full pl-10 pr-4 rounded-lg border border-[#E4E4E7] dark:border-[#3F3F46] bg-[#FAFAF9] dark:bg-[#18181B] text-[13px] text-[#3F3F46] dark:text-[#E4E4E7] placeholder:text-[#A1A1AA] focus:outline-none focus:border-[#4A6CF7]"
                                />
                            </div>
                            <div className="flex items-center gap-2">
                                <label htmlFor="paid-module" className="font-bold text-zinc-900 dark:text-zinc-100 uppercase text-sm whitespace-nowrap hidden md:block">Module:</label>
                                <select
                                    id="paid-module"
                                    value={paidModule}
                                    onChange={(e) => { setPaidModule(e.target.value); setPaidPage(1); }}
                                    className="h-9 px-3 bg-[#FAFAF9] dark:bg-[#18181B] border border-[#E4E4E7] dark:border-[#3F3F46] rounded-lg font-bold text-[12px] text-[#3F3F46] dark:text-[#E4E4E7] focus:outline-none focus:border-[#4A6CF7]"
                                >
                                    <option value="">All Modules</option>
                                    {paidModuleOptions.map(m => <option key={m} value={m}>{m}</option>)}
                                </select>
                            </div>
                            <div className="text-sm font-bold text-zinc-900 dark:text-zinc-100">
                                Total: {paidPayments.length} paid · ₹{paidTotal.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                            </div>
                        </div>
                        <div className="overflow-x-auto">
                            <table className="w-full">
                                <thead className="bg-[#EEF2FF] dark:bg-[#1E3A8A]/18">
                                    <tr>
                                        {['Payment No.', 'Commit', 'Module', 'Project No.', 'Account Head', 'Particulars', 'BMR', 'Date'].map(h => (
                                            <th key={h} className="px-3 py-2 text-left text-[10px] font-extrabold text-[#1E3A8A] dark:text-[#C7D2FE] uppercase tracking-wider">{h}</th>
                                        ))}
                                        <th className="px-3 py-2 text-right text-[10px] font-extrabold text-[#1E3A8A] dark:text-[#C7D2FE] uppercase tracking-wider">Amount</th>
                                    </tr>
                                </thead>
                                <tbody className="divide-y divide-zinc-200 dark:divide-zinc-800">
                                    {paidPayments.length > 0 ? (
                                        paidPayments
                                            .slice((paidPage - 1) * paidPerPage, paidPage * paidPerPage)
                                            .map((p) => (
                                                <tr key={p.name} className="even:bg-[#FAFAFA] hover:bg-[#EEF2FF] dark:bg-zinc-800/50">
                                                    <td className="px-3 py-2 text-sm font-mono">{p.name}</td>
                                                    <td className="px-3 py-2 text-sm font-mono">{p.transaction_commit_number ?? '-'}</td>
                                                    <td className="px-3 py-2 text-sm">{p.moduleLabel}</td>
                                                    <td className="px-3 py-2 text-sm font-mono font-medium">{p.project_ref_number || '-'}</td>
                                                    <td className="px-3 py-2 text-sm font-bold text-zinc-700 dark:text-zinc-300">{p.headLabel || '-'}</td>
                                                    <td className="px-3 py-2 text-sm">{p.payment_particular || '-'}</td>
                                                    <td className="px-3 py-2 text-sm">{p.payment_bmr || '-'}</td>
                                                    <td className="px-3 py-2 text-sm">{p.payment_date ? new Date(p.payment_date).toLocaleDateString('en-IN') : '-'}</td>
                                                    <td className="px-3 py-2 text-right font-bold text-sm">
                                                        ₹{(Number(p.payment_amount) || 0).toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                                                    </td>
                                                </tr>
                                            ))
                                    ) : (
                                        <tr>
                                            <td colSpan={9} className="p-8 text-center text-zinc-500 dark:text-zinc-400">No paid payments found</td>
                                        </tr>
                                    )}
                                </tbody>
                            </table>
                        </div>
                        {paidPayments.length > paidPerPage && (
                            <div className="flex items-center justify-between px-3 py-2 border-t border-[#E4E4E7] dark:border-[#3F3F46] text-xs">
                                <span>Showing {(paidPage - 1) * paidPerPage + 1} to {Math.min(paidPage * paidPerPage, paidPayments.length)} of {paidPayments.length}</span>
                                <div className="flex gap-2">
                                    <FrappeButton variant="outline" className="text-xs py-1 px-3" disabled={paidPage === 1} onClick={() => setPaidPage(pg => pg - 1)}>Previous</FrappeButton>
                                    <FrappeButton variant="outline" className="text-xs py-1 px-3" disabled={paidPage * paidPerPage >= paidPayments.length} onClick={() => setPaidPage(pg => pg + 1)}>Next</FrappeButton>
                                </div>
                            </div>
                        )}
                    </FrappeCard>
                )}

                {activeTab === 'history' && (
                    <>
                        {/* Filter & Search Section */}
                        <FrappeCard className="mb-3 px-3 py-2">
                            <div className="flex flex-col md:flex-row gap-4 items-center justify-between">
                                <div className="flex flex-1 items-center gap-4 w-full flex-wrap">
                                    {/* Search Input */}
                                    <div className="relative w-full md:w-64">
                                        <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none">
                                            <FaSearch className="text-zinc-400 dark:text-zinc-500" />
                                        </div>
                                        <input
                                            type="text"
                                            placeholder="Search payments..."
                                            value={searchQuery}
                                            onChange={handleSearchChange}
                                            className="h-9 w-full pl-10 pr-4 rounded-lg border border-[#E4E4E7] dark:border-[#3F3F46] bg-[#FAFAF9] dark:bg-[#18181B] text-[13px] text-[#3F3F46] dark:text-[#E4E4E7] placeholder:text-[#A1A1AA] focus:outline-none focus:border-[#4A6CF7] focus:ring-[3px] focus:ring-[#4A6CF7]/12 transition-colors"
                                        />
                                    </div>

                                    {/* Doctype/Module Filter */}
                                    <div className="flex items-center gap-2">
                                        <label htmlFor="doctype-filter" className="font-bold text-zinc-900 dark:text-zinc-100 uppercase text-sm whitespace-nowrap hidden md:block">
                                            Module:
                                        </label>
                                        <select
                                            id="doctype-filter"
                                            value={selectedDoctype}
                                            onChange={(e) => handleDoctypeChange(e.target.value)}
                                            className="h-9 px-3 bg-[#FAFAF9] dark:bg-[#18181B] border border-[#E4E4E7] dark:border-[#3F3F46] rounded-lg font-bold text-[12px] text-[#3F3F46] dark:text-[#E4E4E7] focus:outline-none focus:ring-[3px] focus:ring-[#4A6CF7]/12 focus:border-[#4A6CF7]"
                                        >
                                            <option value="">All Modules</option>
                                            {doctypeFilterOptions.map((name) => (
                                                <option key={name} value={name}>
                                                    {name === 'AccountHeadPayment' ? 'Account Head Payment' : name}
                                                </option>
                                            ))}
                                        </select>
                                    </div>

                                    {/* Status Filter */}
                                    <div className="flex items-center gap-2">
                                        <label htmlFor="status-filter" className="font-bold text-zinc-900 dark:text-zinc-100 uppercase text-sm whitespace-nowrap hidden md:block">
                                            Status:
                                        </label>
                                        <select
                                            id="status-filter"
                                            value={selectedStatus}
                                            onChange={(e) => handleStatusChange(e.target.value)}
                                            className="h-9 px-3 bg-[#FAFAF9] dark:bg-[#18181B] border border-[#E4E4E7] dark:border-[#3F3F46] rounded-lg font-bold text-[12px] text-[#3F3F46] dark:text-[#E4E4E7] focus:outline-none focus:ring-[3px] focus:ring-[#4A6CF7]/12 focus:border-[#4A6CF7]"
                                        >
                                            <option value="">All Status</option>
                                            <option value="SETTLED">SETTLED</option>
                                            <option value="PARTIALLY_PAID">PARTIALLY_PAID</option>
                                            <option value="OVERPAYMENT">OVERPAYMENT</option>
                                            <option value="COMMITTED">COMMITTED</option>
                                        </select>
                                    </div>

                                    {/* Clear Filters Button */}
                                    {(selectedStatus || selectedDoctype) && (
                                        <FrappeButton
                                            onClick={() => {
                                                handleStatusChange('');
                                                handleDoctypeChange('');
                                            }}
                                            className="text-red-600 hover:bg-red-50 border border-red-200"
                                        >
                                            Clear Filters
                                        </FrappeButton>
                                    )}
                                </div>

                                <div className="text-sm text-zinc-900 dark:text-zinc-100 font-bold whitespace-nowrap">
                                    Total: {totalCount} payments
                                </div>
                            </div>
                        </FrappeCard>

                        {/* Table */}
                        <FrappeCard className="overflow-hidden p-0">
                            <div className="overflow-x-auto rounded-lg border border-[#E4E4E7] dark:border-[#3F3F46]">
                                <table className="w-full">
                                    <thead className="bg-[#EEF2FF] dark:bg-[#1E3A8A]/18">
                                        <tr>
                                            <th className="px-3 py-2 text-left text-[10px] font-extrabold text-[#1E3A8A] dark:text-[#C7D2FE] uppercase tracking-wider border-r border-[#C7D2FE]/70 dark:border-[#4A6CF7]/25">Status</th>
                                            <th className="px-3 py-2 text-left text-[10px] font-extrabold text-[#1E3A8A] dark:text-[#C7D2FE] uppercase tracking-wider border-r border-[#C7D2FE]/70 dark:border-[#4A6CF7]/25">Module</th>
                                            <th className="px-3 py-2 text-left text-[10px] font-extrabold text-[#1E3A8A] dark:text-[#C7D2FE] uppercase tracking-wider border-r border-[#C7D2FE]/70 dark:border-[#4A6CF7]/25">Particulars</th>
                                            <th className="px-3 py-2 text-left text-[10px] font-extrabold text-[#1E3A8A] dark:text-[#C7D2FE] uppercase tracking-wider border-r border-[#C7D2FE]/70 dark:border-[#4A6CF7]/25">Project No.</th>
                                            <th className="px-3 py-2 text-left text-[10px] font-extrabold text-[#1E3A8A] dark:text-[#C7D2FE] uppercase tracking-wider border-r border-[#C7D2FE]/70 dark:border-[#4A6CF7]/25">Date</th>
                                            <th className="px-3 py-2 text-left text-[10px] font-extrabold text-[#1E3A8A] dark:text-[#C7D2FE] uppercase tracking-wider border-r border-[#C7D2FE]/70 dark:border-[#4A6CF7]/25">Owner</th>
                                            <th className="px-3 py-2 text-right text-[10px] font-extrabold text-[#1E3A8A] dark:text-[#C7D2FE] uppercase tracking-wider border-r border-[#C7D2FE]/70 dark:border-[#4A6CF7]/25">Amount</th>
                                            <th className="px-3 py-2 text-left text-[10px] font-extrabold text-[#1E3A8A] dark:text-[#C7D2FE] uppercase tracking-wider">Action</th>
                                        </tr>
                                    </thead>
                                    <tbody className="divide-y divide-zinc-200 dark:divide-zinc-800">
                                        {paginatedPayments.length > 0 ? (
                                            paginatedPayments.map((payment) => (
                                                <tr
                                                    key={payment.name}
                                                    className="hover:bg-zinc-50 dark:bg-zinc-800/50 cursor-pointer transition-colors"
                                                >
                                                    <td className="px-3 py-2">
                                                        <span className={getStatusBadge(payment.payment_status)}>
                                                            {payment.payment_status}
                                                        </span>
                                                    </td>
                                                    <td className="px-3 py-2 font-bold text-zinc-900 dark:text-zinc-100 text-sm">
                                                        {payment.doctype || 'AccountHeadPayment'}
                                                    </td>
                                                    <td className="px-3 py-2 font-medium text-zinc-900 dark:text-zinc-100 text-sm">
                                                        {payment.payment_particular?.length > 30
                                                            ? `${payment.payment_particular.substring(0, 30)}...`
                                                            : payment.payment_particular || '-'}
                                                    </td>
                                                    <td className="px-3 py-2 text-sm font-mono text-zinc-900 dark:text-zinc-100">
                                                        {payment.project_ref_number?.length > 25
                                                            ? `${payment.project_ref_number.substring(0, 25)}...`
                                                            : payment.project_ref_number || '-'}
                                                    </td>
                                                    <td className="px-3 py-2 text-sm font-mono text-zinc-900 dark:text-zinc-100">
                                                        {payment.payment_date
                                                            ? new Date(payment.payment_date).toLocaleDateString("en-IN")
                                                            : "-"}
                                                    </td>
                                                    <td className="px-3 py-2 text-sm text-zinc-900 dark:text-zinc-100">
                                                        {payment.owner?.length > 20
                                                            ? `${payment.owner.substring(0, 20)}...`
                                                            : payment.owner || '-'}
                                                    </td>
                                                    <td className="px-3 py-2 text-right font-bold text-zinc-900 dark:text-zinc-100 text-sm">
                                                        ₹{payment.payment_amount?.toLocaleString('en-IN', { minimumFractionDigits: 2 }) || '0.00'}
                                                    </td>
                                                    <td className="px-3 py-2">
                                                        {isRnDStaff && payment.payment_status !== 'PAID' && (
                                                            <FrappeButton
                                                                variant="action"
                                                                onClick={(e) => {
                                                                    e?.stopPropagation();
                                                                    openPaymentModal(payment);
                                                                }}
                                                                className="text-xs px-4 py-2"
                                                            >
                                                                Payment
                                                            </FrappeButton>
                                                        )}
                                                    </td>
                                                </tr>
                                            ))
                                        ) : (
                                            <tr>
                                                <td colSpan={8} className="p-8 text-center text-zinc-900 dark:text-zinc-100 font-bold">
                                                    {isLoading ? "Loading payments..." : "No payments found matching your criteria."}
                                                </td>
                                            </tr>
                                        )}
                                    </tbody>
                                </table>
                            </div>

                            {/* Pagination Controls */}
                            {payments.length > 0 && (
                                <div className="px-4 py-2 border-t border-zinc-300 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-800/50 flex justify-between items-center">
                                    <div>
                                        <div className="text-sm text-zinc-900 dark:text-zinc-100 font-medium">
                                            Showing {indexOfFirstPayment + 1} to {indexOfFirstPayment + currentCount} of {totalCount} entries
                                        </div>
                                    </div>
                                    <div className="flex gap-1">
                                        <FrappeButton
                                            onClick={() => handlePageChange(currentPage - 1)}
                                            disabled={currentPage === 1}
                                            variant="outline"
                                        >
                                            Previous
                                        </FrappeButton>
                                        {getPageNumbers().map((page, index) => (
                                            <FrappeButton
                                                key={index}
                                                onClick={() => typeof page === 'number' && handlePageChange(page)}
                                                disabled={typeof page !== 'number'}
                                                variant={page === currentPage ? "primary" : "outline"}
                                                className={cn(typeof page !== 'number' && "cursor-default")}
                                            >
                                                {page}
                                            </FrappeButton>
                                        ))}
                                        <FrappeButton
                                            onClick={() => handlePageChange(currentPage + 1)}
                                            disabled={currentPage === totalPages}
                                            variant="outline"
                                        >
                                            Next
                                        </FrappeButton>
                                    </div>
                                </div>
                            )}
                        </FrappeCard>
                    </>
                )}
            </main>

            {payConfirm.open && payConfirm.commit && (
                <div
                    className="fixed inset-0 bg-black/50 flex items-center justify-center z-[60] p-4"
                    onClick={cancelPayConfirmation}
                >
                    <div
                        className="bg-white dark:bg-zinc-900 rounded-xl shadow-2xl border border-zinc-200 dark:border-zinc-700 w-full max-w-md"
                        onClick={e => e.stopPropagation()}
                    >
                        <div className="px-5 py-4 border-b border-zinc-200 dark:border-zinc-700">
                            <h2 className="text-base font-bold text-zinc-900 dark:text-zinc-100">Confirm Payment</h2>
                            <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-1">
                                You're about to pay{' '}
                                <span className="font-semibold text-zinc-900 dark:text-zinc-100">
                                    {(() => {
                                        const settlement = settlementNetFor(payConfirm.commit);
                                        return settlement
                                            ? `${formatNet(settlement.net)} (bill ${formatNet(settlement.bill)} − advance paid ${formatNet(settlement.paidAcrossChain)})`
                                            : `₹${payConfirm.commit.commitAmount?.toLocaleString('en-IN', { minimumFractionDigits: 2 })}`;
                                    })()}
                                </span>{' '}
                                for <span className="font-mono">{payConfirm.commit.frapAppId || payConfirm.commit.projectNumber}</span>.
                                A comment is required before proceeding.
                            </p>
                        </div>
                        <div className="px-5 py-4 space-y-2">
                            <label className="block text-xs font-medium text-zinc-500 dark:text-zinc-400 uppercase tracking-wide">
                                Comment <span className="text-red-500">*</span>
                            </label>
                            <textarea
                                rows={3}
                                value={payConfirmComment}
                                onChange={(e) => { setPayConfirmComment(e.target.value); if (payConfirmError) setPayConfirmError(null); }}
                                placeholder="Add a comment before confirming this payment..."
                                className="w-full px-3 py-2 border border-zinc-300 dark:border-zinc-700 rounded-lg text-sm bg-white dark:bg-zinc-800 text-zinc-900 dark:text-zinc-100 focus:outline-none focus:ring-2 focus:ring-[#D97757]/25 focus:border-[#D97757] resize-none"
                                autoFocus
                            />
                            {payConfirmError && (
                                <p className="text-xs font-medium text-red-600 dark:text-red-400">{payConfirmError}</p>
                            )}
                        </div>
                        <div className="flex justify-end gap-2 px-5 py-4 border-t border-zinc-200 dark:border-zinc-700">
                            <button
                                onClick={cancelPayConfirmation}
                                disabled={isSubmittingPayConfirm}
                                className="px-4 py-2 rounded-lg text-sm font-medium bg-zinc-100 dark:bg-zinc-800 hover:bg-zinc-200 dark:hover:bg-zinc-700 disabled:opacity-50"
                            >
                                Cancel
                            </button>
                            <button
                                onClick={confirmPayWithComment}
                                disabled={isSubmittingPayConfirm || !payConfirmComment.trim()}
                                className="px-4 py-2 rounded-lg text-sm font-semibold bg-[#D97757] hover:bg-[#c66a4e] text-white disabled:opacity-50 disabled:cursor-not-allowed"
                            >
                                {isSubmittingPayConfirm ? 'Confirming...' : 'Confirm & Pay'}
                            </button>
                        </div>
                    </div>
                </div>
            )}

            {paymentModalOpen && (
                <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4" onClick={() => setPaymentModalOpen(false)}>
                    <div className="bg-white dark:bg-zinc-900 rounded-xl shadow-2xl w-full max-w-5xl max-h-[90vh] overflow-hidden flex flex-col" onClick={e => e.stopPropagation()}>
                        <div className="flex bg-zinc-50 dark:bg-zinc-800/50 px-6 py-4 border-b items-center justify-between">
                            <h2 className="text-xl font-bold text-zinc-900 dark:text-zinc-100">
                                {selectedPaymentName ? "Edit Payment" : "Process Payment"}
                            </h2>
                            <button onClick={() => setPaymentModalOpen(false)} className="p-2 hover:bg-zinc-200 dark:bg-zinc-700 rounded-full transition-colors">
                                <X className="w-5 h-5 text-zinc-600 dark:text-zinc-400" />
                            </button>
                        </div>
                        <div className="flex-1 overflow-auto p-0">
                            {!selectedPaymentName && selectedCommit && previousPayments.length > 0 && (() => {
                                const paid = previousPaidTotal;
                                const remaining = Math.max(0, (Number(selectedCommit.commitAmount) || 0) - paid);
                                const money = (n: number) => `₹${n.toLocaleString('en-IN', { minimumFractionDigits: 2 })}`;
                                return (
                                    <div className="m-4 mb-0 rounded-xl border border-amber-200 dark:border-amber-800/40 bg-amber-50 dark:bg-amber-950/20 p-4">
                                        <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
                                            <h3 className="text-sm font-bold text-amber-800 dark:text-amber-300">Previous payments on this commit</h3>
                                            <div className="text-xs font-semibold text-amber-800 dark:text-amber-300">
                                                Committed {money(Number(selectedCommit.commitAmount) || 0)} · Paid or in process {money(paid)} · Remaining {money(remaining)}
                                            </div>
                                        </div>
                                        <table className="w-full text-xs">
                                            <thead>
                                                <tr className="text-left text-amber-700 dark:text-amber-400 uppercase tracking-wide">
                                                    <th className="py-1 pr-3">Payment</th>
                                                    <th className="py-1 pr-3">Date</th>
                                                    <th className="py-1 pr-3">Particulars</th>
                                                    <th className="py-1 pr-3 text-right">Amount</th>
                                                    <th className="py-1">Status</th>
                                                </tr>
                                            </thead>
                                            <tbody>
                                                {previousPayments.map(p => (
                                                    <tr key={p.name} className="border-t border-amber-200/60 dark:border-amber-800/30">
                                                        <td className="py-1 pr-3 font-mono">{p.name}</td>
                                                        <td className="py-1 pr-3">{p.payment_date ? String(p.payment_date).slice(0, 10) : '-'}</td>
                                                        <td className="py-1 pr-3">{p.payment_particular || '-'}</td>
                                                        <td className="py-1 pr-3 text-right font-bold">{money(Number(p.payment_amount) || 0)}</td>
                                                        <td className="py-1">{p.payment_status}</td>
                                                    </tr>
                                                ))}
                                            </tbody>
                                        </table>
                                    </div>
                                );
                            })()}
                            <PaymentForm
                                docName={selectedPaymentName || undefined}
                                commitData={selectedCommit || undefined}
                                resolvedBudgetHead={selectedCommit ? budgetHeadMap[String(selectedCommit.accountHeadId)] : undefined}
                                previousPaid={previousPaidTotal}
                                settlementNet={selectedSettlementNet}
                                onSuccess={() => {
                                    const paidKey = commitKey(selectedCommit?.source, selectedCommit?.transactionCommitNumber);
                                    if (paidKey != null) {
                                        setJustPaidCommitIds(prev => new Set(prev).add(paidKey));
                                    }
                                    setPaymentModalOpen(false);
                                    fetchPendingCommits();
                                    // Was missing: commitPaymentInfo — which decides whether a row
                                    // shows Pay or Payment Pending — is built from `payments`, not
                                    // from the commits. Without this the row kept offering Pay
                                    // until the page was reloaded.
                                    fetchPayments();
                                }}
                                onCancel={() => setPaymentModalOpen(false)}
                            />
                        </div>
                    </div>
                </div>
            )}
        </div>
    );
};

export default Payments;
