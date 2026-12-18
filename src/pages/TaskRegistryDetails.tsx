import { FRAPPE_BASE_URL } from "@/utils/frappeUrl";
import React, { useState, useEffect, useRef } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { useFrappeGetDoc, useFrappePostCall, useFrappeAuth, useFrappeGetCall } from 'frappe-react-sdk';
import {
    FileTextIcon, ClipboardListIcon, ShoppingCartIcon,
    LayoutGridIcon, PaperclipIcon, Printer, FolderOpenIcon, XIcon,
    ExternalLinkIcon, CreditCardIcon, CheckCircle2Icon,
    UserIcon as UserRoundIcon, BriefcaseIcon, PackageIcon, ScrollTextIcon, WalletIcon, HashIcon, ArrowLeftIcon,
} from "lucide-react";
import '@/pages/dashboards/projectStaffDashboard.css';
import { ICSS_LAYOUT_TYPES, ICSS_HIDDEN_KEYS, IcssField, IcssSection, RegistryHtml, RegistryTable, RegistryFormView } from '@/components/RegistryFormView';
import { cn } from '@/lib/utils';


import { FloatingActivityLogButton } from '@/components/FloatingActivityLogButton';
import { ActivityLog } from '@/components/ActivityLog';
import { P11PrintModal } from '@/components/P11PrintModal';
import { generateRecruitmentAdhocContractualHtml } from '@/utils/recruitmentAdhocContractualPrint';
import { fetchActivityLogHtml } from '@/utils/fetchActivityLogHtml';
import { DynamicFormRenderer, type FormField, type LinkOption } from '@/components/forms/DynamicFormRenderer';
import { travelAPI, advanceSettlementAPI, temporaryAdvanceAPI, tadaAPI, recruitmentAdhocContractualAPI, selectionCommitteeReportAPI, disbursalOfHonorariumAPI, dpPoAPI, directPurchaseAPI, icssAPI } from '@/services/apiService';
import { useUserRoles } from '@/components/UserRole';
import { getFileUrl, getMinioKey } from '@/utils/fileUtils';
import { BudgetHeadName } from '@/components/BudgetHeadName';
import { DepartmentName } from '@/components/DepartmentName';
import { POEditor } from '@/components/POEditor';
import { CommitPayment } from '@/components/CommitPayment';
import { DeclarationFields } from '@/components/DeclarationFields';
import TravelApplicantSummary from '@/components/TravelApplicantSummary';
import ProjectDetailsView from "./ProjectDetails";
import ProjectDetailsOverview from "./ProjectDetailsOverview";
import { generateTemporaryAdvanceHtml } from '@/utils/temporaryAdvancePrint';
import { generateDisbursalOfHonorariumHtml, resolveHonorariumPrintData, type ActivityItem } from '@/utils/disbursalOfHonorariumPrint';
import { generateTopUpFellowshipHtml, resolveTopUpFellowshipPrintData } from '@/utils/topUpFellowshipPrint';
import { generateSanctionSheetHtml } from '@/utils/sanctionSheetPrint';
import { generateIcssHtml } from '@/utils/icssPrint';
import { resolveDepartmentLabel } from '@/utils/resolveDepartmentLabel';
import { resolveBudgetHeadLabel } from '@/utils/resolveBudgetHeadLabel';
import { DOCTYPE_PR_LINKS, type PRLinkStrategy } from '@/utils/projectTypeMapping';
import { useIsProjectStaffViewer } from '@/hooks/useProjectStaffApplicant';

// ── Shared helpers ────────────────────────────────────────────────────────────
const isFilePath = (value: string) => {
    if (typeof value !== 'string') return false;
    return value.startsWith('/private/files/') ||
        value.startsWith('/files/') ||
        getMinioKey(value) !== null ||
        !!value.match(/\.(pdf|jpg|jpeg|png|doc|docx|xls|xlsx)$/i);
};
const getFileName = (path: string) => path.split('/').pop() || path;

const DP_EXCLUDED = [
    'doctype', 'docstatus', 'idx', 'owner', 'creation', 'modified',
    'modified_by', '_user_tags', '_comments', '_assign', '_liked_by', 'name',
    'workflow_state', '_seen', 'parent', 'parenttype', 'parentfield',
];
const DP_FIELD_LABELS: Record<string, string> = {
    small_text_adcz: 'Remarks',
    ss_remarks: 'Remarks',
    remarks: 'Remarks',
    additional_terms_and_conditions_if_any: 'Additional Terms & Conditions',
    additional_terms_conditions: 'Additional Terms & Conditions',
    additional_terms: 'Additional Terms & Conditions',
    ss_applicant_name: 'Applicant Name',
    ss_year_period_of_sanction: 'Year / Period of Sanction',
    ss_department_for_purchase: 'Department for Purchase',
    ss_account_head: 'Account Head',
    ss_funding_agency: 'Funding Agency',
    ss_funds_allocated: 'Funds Allocated',
    ss_balance_available: 'Balance Available',
    ss_actual_expenditure: 'Actual Expenditure',
    ss_name_of_firms: 'Name of Firms',
    ss_pack_forward: 'Packing & Forwarding',
    ss_freight: 'Freight',
    ss_other_charges: 'Other Charges',
    ss_grand_total: 'Grand Total',
    ss_total_es_basic_value: 'Total Estimated Basic Value',
    ss_warranty: 'Warranty',
    ss_delivery: 'Delivery',
    ss_payment: 'Payment',
    ss_file_number: 'File Number',
    the_purchase_committe_recommends_purchase_of_the_items_from_ms: 'Purchase Committee Recommendation',
    quotation_recieved_for_purchase_of_the_items_from_ms: 'Quotation Received From',
};
const dpFmt = (key: string) => DP_FIELD_LABELS[key] ?? key.replace(/_/g, ' ').replace(/\b\w/g, l => l.toUpperCase());
const dpIsAmt = (key: string) => /amount|total|price|estimate|budget|salary|fee|cost/i.test(key);
const dpIsBool = (key: string, val: any) =>
    (val === 0 || val === 1) &&
    (key.startsWith('dec_') || key.startsWith('is_') || key.startsWith('has_') || key.startsWith('declaration_'));
const dpINR = (val: any) =>
    Number(val).toLocaleString('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 0 });

// ── Spinner ───────────────────────────────────────────────────────────────────
const Spinner = () => (
    <div className="flex items-center justify-center rounded-xl border border-dashed border-[#E4E4E7] bg-[#FAFAF9] py-12 dark:border-[#3F3F46] dark:bg-[#18181B]">
        <div className="animate-spin rounded-full h-7 w-7 border-2 border-[#D97757] border-t-transparent" />
    </div>
);

// ── Section heading ───────────────────────────────────────────────────────────
const SectionHeading = ({ icon, title }: { icon: React.ReactNode; title: string }) => (
    <div className="mb-2 flex items-center gap-2.5">
        <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-[var(--psd-primary-light)] text-[var(--psd-primary)]">
            <span className="[&_svg]:h-3.5 [&_svg]:w-3.5">{icon}</span>
        </span>
        <span className="text-[11.5px] font-bold uppercase tracking-[0.1em] text-[var(--psd-heading)]">
            {title}
        </span>
        <span className="h-px flex-1 bg-gradient-to-r from-[var(--psd-border)] to-transparent" />
    </div>
);

function getOriginalApplicationRoute(refDoctype: string, refName: string): string {
    if (!refDoctype || !refName) return "";
    const name = encodeURIComponent(refName);

    switch (refDoctype) {
        case "Reimbursement":
            return `/reimbursement/${name}`;
        case "Disbursal of Honorarium":
            return `/disbursal-of-honorarium/${name}`;
        case "Disbursal of Consultancy":
            return `/disbursal-of-consultancy/${name}`;
        case "Travel":
            return `/travel/${name}`;
        case "Loan Request":
            return `/loan-request/${name}`;
        case "Acc Head to Head Fund Transfer":
            return `/head-to-head-transfer/${name}`;
        case "Miscellaneous Commit":
            return `/miscellaneous-commit/${name}`;
        case "Indent General Form":
            return `/indent-general-form-details/${name}`;
        case "Indent Cum Sanction Sheet":
            return `/indent-cum-sanction-sheet/${name}`;
        case "Selection Committee Report":
            return `/selection-committee-report/${name}`;
        case "Temporary Advance":
            return `/temporary-advance/${name}`;
        case "Direct Purchase":
            return `/direct-purchase/${name}`;
        case "Advance Settlement":
            return `/advance-settlement/${name}`;
        case "Top Up Fellowship":
            return `/top-up-fellowship/${name}`;
        default:
            return `/pending-tasks/${encodeURIComponent(refDoctype)}/${name}`;
    }
}

const OriginalCommitmentModal = ({
    record,
    onClose,
}: {
    record: any;
    onClose: () => void;
}) => {
    let payloadObj: Record<string, any> = {};
    try {
        const raw = record.payload ?? record.commit_payload ?? "{}";
        payloadObj = typeof raw === "string" ? JSON.parse(raw) : raw;
    } catch {
        payloadObj = {};
    }

    const commitAmount = payloadObj.commit_amount ?? payloadObj.commitAmount;
    const budgetHead = payloadObj.budget_head ?? payloadObj.budgetHead;
    const projectName = payloadObj.project_name ?? payloadObj.projectName;
    const particulars = payloadObj.commit_particular ?? payloadObj.commitParticular;

    const rawStatus: string = record.status ?? "";
    const displayStatus = rawStatus === "PUBLISHED" ? "Committed" : rawStatus;

    return (
        <div
            className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm"
            onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}
        >
            <div className="relative w-full max-w-lg flex flex-col bg-white dark:bg-zinc-900 rounded-2xl shadow-2xl overflow-hidden border border-zinc-200 dark:border-zinc-800">
                {/* Header */}
                <div className="flex items-center justify-between px-6 py-4 border-b border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-900/50">
                    <div className="flex items-center gap-2.5">
                        <CreditCardIcon className="w-5 h-5 text-[#D97757]" />
                        <h2 className="text-base font-extrabold text-zinc-900 dark:text-zinc-100 uppercase tracking-wider">
                            Commitment Details
                        </h2>
                    </div>
                    <button
                        onClick={onClose}
                        className="p-1.5 rounded-lg hover:bg-zinc-200 dark:hover:bg-zinc-800 text-zinc-500 hover:text-zinc-800 dark:hover:text-zinc-200 transition-colors"
                        aria-label="Close separate window"
                    >
                        <XIcon className="w-5 h-5" />
                    </button>
                </div>

                {/* Content */}
                <div className="p-6 space-y-4 overflow-y-auto max-h-[80vh]">
                    <div className="text-center py-4 bg-orange-50/50 dark:bg-zinc-800/30 rounded-xl border border-orange-100/50 dark:border-zinc-800">
                        <p className="text-xs text-zinc-500 dark:text-zinc-400 font-semibold uppercase tracking-wider mb-1">Commit Amount</p>
                        <p className="text-3xl font-extrabold text-[#D97757]">
                            ₹{commitAmount !== undefined ? Number(commitAmount).toLocaleString("en-IN") : "0"}
                        </p>
                    </div>

                    <div className="space-y-3">
                        <div className="grid grid-cols-3 gap-2 py-2.5 border-b border-zinc-100 dark:border-zinc-800">
                            <span className="text-zinc-500 dark:text-zinc-400 text-xs font-semibold uppercase tracking-wider">Reference ID</span>
                            <span className="col-span-2 text-xs font-mono font-bold text-zinc-800 dark:text-zinc-200 text-right break-all">
                                {record.reference_name}
                            </span>
                        </div>
                        <div className="grid grid-cols-3 gap-2 py-2.5 border-b border-zinc-100 dark:border-zinc-800">
                            <span className="text-zinc-500 dark:text-zinc-400 text-xs font-semibold uppercase tracking-wider">Reference Type</span>
                            <span className="col-span-2 text-xs font-bold text-zinc-800 dark:text-zinc-200 text-right">
                                {record.reference_doctype}
                            </span>
                        </div>
                        <div className="grid grid-cols-3 gap-2 py-2.5 border-b border-zinc-100 dark:border-zinc-800">
                            <span className="text-zinc-500 dark:text-zinc-400 text-xs font-semibold uppercase tracking-wider">Budget Head</span>
                            <span className="col-span-2 text-xs font-bold text-zinc-800 dark:text-zinc-200 text-right break-all">
                                {budgetHead || "-"}
                            </span>
                        </div>
                        <div className="grid grid-cols-3 gap-2 py-2.5 border-b border-zinc-100 dark:border-zinc-800">
                            <span className="text-zinc-500 dark:text-zinc-400 text-xs font-semibold uppercase tracking-wider">Project Name</span>
                            <span className="col-span-2 text-xs font-bold text-zinc-800 dark:text-zinc-200 text-right break-all">
                                {projectName || "-"}
                            </span>
                        </div>
                        <div className="grid grid-cols-3 gap-2 py-2.5 border-b border-zinc-100 dark:border-zinc-800">
                            <span className="text-zinc-500 dark:text-zinc-400 text-xs font-semibold uppercase tracking-wider">Staging Status</span>
                            <div className="col-span-2 text-right">
                                <span className={`px-2 py-0.5 rounded text-[10px] font-bold uppercase ${displayStatus === "Committed"
                                        ? "bg-emerald-100 text-emerald-700 dark:bg-emerald-950/30 dark:text-emerald-400"
                                        : "bg-blue-100 text-blue-700 dark:bg-blue-950/30 dark:text-blue-400"
                                    }`}>
                                    {displayStatus}
                                </span>
                            </div>
                        </div>
                        <div className="grid grid-cols-3 gap-2 py-2.5 border-b border-zinc-100 dark:border-zinc-800">
                            <span className="text-zinc-500 dark:text-zinc-400 text-xs font-semibold uppercase tracking-wider">Staging ID</span>
                            <span className="col-span-2 text-xs font-mono font-semibold text-zinc-500 dark:text-zinc-400 text-right break-all">
                                {record.name}
                            </span>
                        </div>
                        <div className="grid grid-cols-3 gap-2 py-2.5 border-b border-zinc-100 dark:border-zinc-800">
                            <span className="text-zinc-500 dark:text-zinc-400 text-xs font-semibold uppercase tracking-wider">Modified By</span>
                            <span className="col-span-2 text-xs text-zinc-800 dark:text-zinc-200 text-right break-all">
                                {record.modified_by || "-"}
                            </span>
                        </div>
                        <div className="grid grid-cols-3 gap-2 py-2.5">
                            <span className="text-zinc-500 dark:text-zinc-400 text-xs font-semibold uppercase tracking-wider">Modified</span>
                            <span className="col-span-2 text-xs text-zinc-800 dark:text-zinc-200 text-right">
                                {record.modified ? new Date(record.modified).toLocaleString('en-IN', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' }) : '-'}
                            </span>
                        </div>
                    </div>

                    {particulars && (
                        <div className="flex flex-col gap-1.5 pt-3 border-t border-zinc-100 dark:border-zinc-800">
                            <span className="text-zinc-500 dark:text-zinc-400 text-xs font-semibold uppercase tracking-wider">Particulars / Comments</span>
                            <span className="text-xs text-zinc-700 dark:text-zinc-300 leading-relaxed bg-zinc-50 dark:bg-zinc-800/40 p-3 rounded-lg border border-zinc-100 dark:border-zinc-800/80">
                                {particulars}
                            </span>
                        </div>
                    )}
                </div>

                {/* Footer */}
                <div className="flex items-center justify-end px-6 py-4 border-t border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-900/50">
                    <button
                        onClick={onClose}
                        className="px-4 py-2 text-xs font-bold uppercase tracking-wider rounded-lg bg-zinc-200 hover:bg-zinc-300 dark:bg-zinc-800 dark:hover:bg-zinc-700 text-zinc-800 dark:text-zinc-200 transition-colors"
                    >
                        Close
                    </button>
                </div>
            </div>
        </div>
    );
};

const OriginalCommitmentSidebar = ({ refName, refDoctype }: { refName?: string; refDoctype?: string }) => {
    const [record, setRecord] = useState<any>(null);
    const [loading, setLoading] = useState(false);
    const [isModalOpen, setIsModalOpen] = useState(false);
    const navigate = useNavigate();

    useEffect(() => {
        if (!refName) return;
        setLoading(true);
        const fetchStaging = async () => {
            try {
                const url = `${FRAPPE_BASE_URL}/api/method/rndopsapp.rndopsapp.cancellation_api.get_original_commitment?reference_doctype=${encodeURIComponent(refDoctype || '')}&reference_name=${encodeURIComponent(refName)}`;
                const res = await fetch(url, { credentials: "include" });
                if (res.ok) {
                    const json = await res.json();
                    const record = json?.message || null;
                    if (record) {
                        setRecord(record);
                    }
                }
            } catch (err) {
            } finally {
                setLoading(false);
            }
        };
        fetchStaging();
    }, [refName, refDoctype]);

    if (loading) {
        return (
            <div className="bg-white dark:bg-zinc-900 p-5 rounded-xl border border-zinc-200 dark:border-zinc-800 shadow-sm flex items-center gap-3">
                <div className="animate-spin rounded-full h-4 w-4 border-2 border-[#D97757] border-t-transparent" />
                <span className="text-sm text-zinc-500 dark:text-zinc-400">Loading original commitment…</span>
            </div>
        );
    }

    if (!record) {
        return (
            <div className="bg-white dark:bg-zinc-900 p-5 rounded-xl border border-zinc-200 dark:border-zinc-800 shadow-sm">
                <div className="flex items-center gap-2 mb-3">
                    <CreditCardIcon className="w-4 h-4 text-zinc-400" />
                    <h3 className="text-sm font-bold text-zinc-500 dark:text-zinc-400 uppercase tracking-wider">
                        Original Commitment
                    </h3>
                </div>
                <p className="text-xs text-zinc-500 dark:text-zinc-400 leading-relaxed">
                    No active budget commitment was found for the original application <span className="font-semibold">{refName}</span>.
                </p>
            </div>
        );
    }

    let payloadObj: Record<string, any> = {};
    try {
        const raw = record.payload ?? record.commit_payload ?? "{}";
        payloadObj = typeof raw === "string" ? JSON.parse(raw) : raw;
    } catch {
        payloadObj = {};
    }

    const commitAmount = payloadObj.commit_amount ?? payloadObj.commitAmount;
    const budgetHead = payloadObj.budget_head ?? payloadObj.budgetHead;
    const projectName = payloadObj.project_name ?? payloadObj.projectName;
    const particulars = payloadObj.commit_particular ?? payloadObj.commitParticular;

    return (
        <div className="bg-white dark:bg-zinc-900 p-5 rounded-xl border border-zinc-200 dark:border-zinc-800 shadow-sm">
            <div className="flex items-center gap-2 mb-4">
                <CheckCircle2Icon className="w-4 h-4 text-emerald-500 flex-shrink-0" />
                <h3 className="text-sm font-bold text-zinc-500 dark:text-zinc-400 uppercase tracking-wider">
                    Original Commitment
                </h3>
            </div>

            <div className="space-y-3 text-sm">
                {commitAmount !== undefined && (
                    <div className="flex justify-between items-center gap-2 py-1.5 border-b border-zinc-100 dark:border-zinc-800">
                        <span className="text-zinc-500 dark:text-zinc-400 text-xs font-medium">Commit Amount</span>
                        <span className="font-bold text-[#D97757] text-right">
                            ₹{Number(commitAmount).toLocaleString("en-IN")}
                        </span>
                    </div>
                )}
                {budgetHead && (
                    <div className="flex justify-between items-center gap-2 py-1.5 border-b border-zinc-100 dark:border-zinc-800">
                        <span className="text-zinc-500 dark:text-zinc-400 text-xs font-medium">Budget Head</span>
                        <span className="font-semibold text-zinc-900 dark:text-zinc-100 text-right break-all">
                            {budgetHead}
                        </span>
                    </div>
                )}
                {projectName && (
                    <div className="flex justify-between items-center gap-2 py-1.5 border-b border-zinc-100 dark:border-zinc-800">
                        <span className="text-zinc-500 dark:text-zinc-400 text-xs font-medium">Project Name</span>
                        <span className="font-semibold text-zinc-900 dark:text-zinc-100 text-right break-all">
                            {projectName}
                        </span>
                    </div>
                )}
                {particulars && (
                    <div className="flex flex-col gap-1 py-1.5">
                        <span className="text-zinc-500 dark:text-zinc-400 text-xs font-medium">Particulars</span>
                        <span className="text-xs text-zinc-700 dark:text-zinc-300 leading-relaxed bg-zinc-50 dark:bg-zinc-800/40 p-2 rounded-lg mt-1 border border-zinc-100 dark:border-zinc-800/80">
                            {particulars}
                        </span>
                    </div>
                )}
                <div className="flex justify-between items-center gap-2 pt-2 text-xs">
                    <span className="text-zinc-500 dark:text-zinc-400 font-medium">Status</span>
                    <span className="px-2 py-0.5 rounded bg-emerald-100 text-emerald-700 dark:bg-emerald-950/30 dark:text-emerald-400 font-bold uppercase text-[10px]">
                        {record.status === "PUBLISHED" ? "Committed" : record.status}
                    </span>
                </div>

                <div className="pt-3 border-t border-zinc-100 dark:border-zinc-800/80">
                    <button
                        type="button"
                        onClick={() => setIsModalOpen(true)}
                        className="w-full flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-lg bg-zinc-50 hover:bg-zinc-100 dark:bg-zinc-800/50 dark:hover:bg-zinc-800 text-zinc-700 dark:text-zinc-300 hover:text-zinc-900 dark:hover:text-zinc-100 transition-colors border border-zinc-200/60 dark:border-zinc-800"
                    >
                        <ExternalLinkIcon className="w-3.5 h-3.5" />
                        Open in Separate Window
                    </button>
                </div>
            </div>

            {isModalOpen && (
                <OriginalCommitmentModal
                    record={record}
                    onClose={() => setIsModalOpen(false)}
                />
            )}
        </div>
    );
};

const DPDocumentViewer = ({ data, doctype: viewerDoctype }: { data: Record<string, any>; doctype?: string }) => {
    const allScalar = Object.entries(data).filter(([key, value]) => {
        if (DP_EXCLUDED.includes(key)) return false;
        if (key.startsWith('_')) return false;
        if (Array.isArray(value)) return false;
        if (value === null || value === undefined || value === '') return false;
        return true;
    });
    const childTables = Object.entries(data).filter(([, value]) => Array.isArray(value) && (value as any[]).length > 0);
    const fileFields = allScalar.filter(([k, v]) => isFilePath(String(v)) || k.startsWith('upload_'));
    const amountFields = allScalar.filter(([k, v]) => dpIsAmt(k) && !isFilePath(String(v)) && !dpIsBool(k, v));
    const infoFields = allScalar.filter(([k, v]) =>
        !isFilePath(String(v)) && !dpIsBool(k, v) && !k.startsWith('upload_'));

    return (
        <div className="space-y-6">
            {/* Financial KPI strip */}
            {amountFields.length > 0 && (
                <div className={cn(
                    "grid gap-3",
                    amountFields.length === 1 && "grid-cols-1 max-w-xs",
                    amountFields.length === 2 && "grid-cols-1 sm:grid-cols-2",
                    amountFields.length >= 3 && "grid-cols-1 sm:grid-cols-3",
                )}>
                    {amountFields.slice(0, 3).map(([key, value]) => (
                        <div key={key} className="rounded-xl border border-[#E4E4E7] bg-white px-4 py-3 shadow-sm dark:border-[#3F3F46] dark:bg-zinc-800/50">
                            <p className="text-[10px] font-extrabold uppercase tracking-wider text-[#71717A] dark:text-[#A1A1AA] mb-1">{dpFmt(key)}</p>
                            <p className="text-[17px] font-extrabold text-[#3F3F46] dark:text-[#E4E4E7] tracking-tight">
                                {!isNaN(Number(value)) ? dpINR(value) : String(value)}
                            </p>
                        </div>
                    ))}
                </div>
            )}

            {/* Info fields */}
            {infoFields.length > 0 && (
                <div>
                    <SectionHeading icon={<LayoutGridIcon />} title="Information" />
                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3">
                        {infoFields.map(([key, value]) => (
                            <div key={key} className="flex min-w-0 flex-col gap-2 rounded-xl border border-[#E4E4E7] bg-[#FAFAF9] px-3.5 py-3 dark:border-[#3F3F46] dark:bg-[#18181B]">
                                <div className="inline-flex w-fit max-w-full items-center rounded-md bg-white px-2 py-1 text-[10px] font-extrabold uppercase tracking-wider text-[#2563EB] ring-1 ring-[#E4E4E7] dark:bg-[#27272A] dark:text-blue-300 dark:ring-[#3F3F46]">
                                    <span className="truncate">{dpFmt(key)}</span>
                                </div>
                                <p className="text-[13px] font-semibold text-[#3F3F46] dark:text-[#E4E4E7] break-words leading-relaxed">
                                    {key === 'account_head' || key === 'ss_account_head'
                                        ? <BudgetHeadName id={String(value)} />
                                        : key === 'applicant_department' || key === 'applying_for_department'
                                            ? <DepartmentName name={String(value)} />
                                            : String(value)}
                                </p>
                            </div>
                        ))}
                    </div>
                </div>
            )}

            {/* Declarations */}
            {viewerDoctype && <DeclarationFields doctype={viewerDoctype} />}

            {/* Attachments */}
            {fileFields.length > 0 && (
                <div>
                    <SectionHeading icon={<PaperclipIcon />} title="Attachments" />
                    <div className="flex flex-wrap gap-2">
                        {fileFields.map(([key, value]) => (
                            <a key={key} href={getFileUrl(String(value))} target="_blank" rel="noreferrer"
                                className="inline-flex items-center gap-2 px-3 py-1.5 rounded-lg border border-[#E4E4E7] dark:border-[#3F3F46] bg-zinc-50 dark:bg-zinc-800 text-[#D97757] hover:bg-zinc-100 dark:hover:bg-zinc-700 transition-colors text-sm font-medium">
                                <PaperclipIcon className="h-3.5 w-3.5 flex-shrink-0" />
                                <span className="truncate max-w-[200px]">{getFileName(String(value))}</span>
                            </a>
                        ))}
                    </div>
                </div>
            )}

            {/* Child tables */}
            {childTables.map(([key, value]) => {
                const rows = value as any[];
                const cols = Object.keys(rows[0]).filter(k => !k.startsWith('_') && !DP_EXCLUDED.includes(k));
                const hasAmtCols = cols.some(c => dpIsAmt(c));
                const colTotals: Record<string, number> = {};
                if (hasAmtCols) cols.forEach(c => {
                    if (dpIsAmt(c)) colTotals[c] = rows.reduce((s, r) => s + (parseFloat(r[c]) || 0), 0);
                });
                return (
                    <div key={key}>
                        <SectionHeading icon={<FileTextIcon />} title={dpFmt(key)} />
                        <div className="overflow-hidden rounded-xl border border-[#E4E4E7] dark:border-[#3F3F46] shadow-sm">
                            <table className="w-full table-fixed text-[11px]">
                                <thead>
                                    <tr className="border-b border-[#9DAE85]/50 bg-[#DCE6CD] dark:border-[#5C6D4D] dark:bg-[#34402B]">
                                        <th className="px-2.5 py-2 text-left text-[10px] font-extrabold uppercase tracking-wider text-[#71717A] dark:text-[#A1A1AA] w-9">#</th>
                                        {cols.map(c => (
                                            <th key={c} className="px-2.5 py-2 text-left text-[10px] font-extrabold uppercase tracking-wider text-[#71717A] dark:text-[#A1A1AA] break-words">{dpFmt(c)}</th>
                                        ))}
                                    </tr>
                                </thead>
                                <tbody>
                                    {rows.map((row, i) => (
                                        <tr key={i} className={cn(
                                            "border-b border-[#E4E4E7] dark:border-[#3F3F46] last:border-0 hover:bg-zinc-50/60 dark:hover:bg-zinc-800/30 transition-colors",
                                            i % 2 === 1 && "bg-[#FAFAF9]/60 dark:bg-zinc-800/20",
                                        )}>
                                            <td className="px-2.5 py-2 align-top text-[10px] text-[#71717A] dark:text-[#A1A1AA] font-mono">{i + 1}</td>
                                            {cols.map(c => (
                                                <td key={c} className="px-2.5 py-1.5 align-top text-[var(--psd-heading)] break-words whitespace-normal">
                                                    {dpIsAmt(c) && !isNaN(Number(row[c]))
                                                        ? <span className="font-medium">{dpINR(row[c])}</span>
                                                        : String(row[c] ?? '—')}
                                                </td>
                                            ))}
                                        </tr>
                                    ))}
                                    {hasAmtCols && (
                                        <tr className="border-t-2 border-[var(--psd-border)] bg-[var(--psd-bg)] font-semibold">
                                            <td className="px-2.5 py-2 text-[10px] text-[#71717A] dark:text-[#A1A1AA]" />
                                            {cols.map(c => (
                                                <td key={c} className="px-2.5 py-2 text-[#3F3F46] dark:text-[#E4E4E7] break-words">
                                                    {colTotals[c] != null
                                                        ? <span className="font-semibold text-[#D97757]">{dpINR(colTotals[c])}</span>
                                                        : ''}
                                                </td>
                                            ))}
                                        </tr>
                                    )}
                                </tbody>
                            </table>
                        </div>
                    </div>
                );
            })}
        </div>
    );
};

// ── DP Tab config ─────────────────────────────────────────────────────────────
type DPTabId = 'details' | 'p11' | 'sanction' | 'po';

const DP_TABS: { id: DPTabId; label: string; icon: React.ReactNode }[] = [
    { id: 'details', label: 'Details', icon: <LayoutGridIcon className="h-3.5 w-3.5" /> },
    { id: 'p11', label: 'P-11 Form', icon: <ClipboardListIcon className="h-3.5 w-3.5" /> },
    { id: 'sanction', label: 'Sanction Sheet', icon: <FileTextIcon className="h-3.5 w-3.5" /> },
    { id: 'po', label: 'Purchase Order', icon: <ShoppingCartIcon className="h-3.5 w-3.5" /> },
];

const DP_TAB_ACTIVE: Record<DPTabId, string> = {
    details: 'border-[#2563EB] bg-blue-50 text-[#1D4ED8] shadow-sm dark:border-blue-500/50 dark:bg-blue-950/25 dark:text-blue-300',
    p11: 'border-[#4A6CF7] bg-indigo-50 text-[#4338CA] shadow-sm dark:border-indigo-500/50 dark:bg-indigo-950/25 dark:text-indigo-300',
    sanction: 'border-emerald-500 bg-emerald-50 text-emerald-700 shadow-sm dark:border-emerald-500/50 dark:bg-emerald-950/25 dark:text-emerald-300',
    po: 'border-[#D97757] bg-orange-50 text-[#B45309] shadow-sm dark:border-[#D97757]/60 dark:bg-orange-950/20 dark:text-orange-300',
};

// ── Empty state ───────────────────────────────────────────────────────────────
const EmptyState = ({ icon, title, description }: { icon: React.ReactNode; title: string; description: string }) => (
    <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-[#E4E4E7] bg-[#FAFAF9] px-5 py-12 text-center gap-3 dark:border-[#3F3F46] dark:bg-[#18181B]">
        <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-white text-[#A1A1AA] shadow-sm dark:bg-[#27272A] dark:text-[#71717A]">
            {icon}
        </div>
        <p className="text-[15px] font-extrabold text-[#3F3F46] dark:text-[#E4E4E7]">{title}</p>
        <p className="max-w-md text-[12px] font-medium leading-5 text-[#71717A] dark:text-[#A1A1AA]">{description}</p>
    </div>
);

// ── Project Preview Modal ─────────────────────────────────────────────────────
const ProjectPreviewModal = ({ projectName, onClose }: { projectName: string; onClose: () => void }) => (
    <div
        className="fixed inset-0 z-50 flex flex-col bg-black/60 backdrop-blur-sm"
        onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}
    >
        <div className="relative flex-1 mx-auto my-4 w-full max-w-7xl flex flex-col bg-[#FAFAF9] dark:bg-zinc-900 rounded-2xl shadow-2xl overflow-hidden">
            <div className="flex items-center justify-between px-5 py-3 bg-white dark:bg-zinc-900 border-b border-zinc-200 dark:border-zinc-800 shrink-0">
                <span className="text-sm font-medium text-zinc-500 dark:text-zinc-400 flex items-center gap-2">
                    <FolderOpenIcon className="w-4 h-4 text-[#D97757]" />
                    Project Registration Preview
                    <span className="px-2 py-0.5 rounded-full text-xs bg-orange-50 dark:bg-zinc-800 text-[#D97757] font-mono border border-orange-100 dark:border-zinc-700">
                        {projectName}
                    </span>
                </span>
                <button
                    onClick={onClose}
                    className="p-1.5 rounded-lg hover:bg-zinc-100 dark:hover:bg-zinc-800 text-zinc-500 hover:text-zinc-800 dark:hover:text-zinc-200 transition-colors"
                    aria-label="Close project preview"
                >
                    <XIcon className="w-5 h-5" />
                </button>
            </div>
            <div className="flex-1 overflow-y-auto">
                <ProjectDetailsOverview projectName={projectName} embedded hideActions />
            </div>
        </div>
    </div>
);

// ── DPLinkedDocTab ────────────────────────────────────────────────────────────
const DPLinkedDocTab = ({ doctype, filterField, filterValue, emptyTitle, emptyDescription, emptyIcon }: {
    doctype: string; filterField: string; filterValue: string;
    emptyTitle: string; emptyDescription: string; emptyIcon: React.ReactNode;
}) => {
    const filters = JSON.stringify([[filterField, '=', filterValue]]);
    const [docName, setDocName] = React.useState<string | null>(null);
    const [listLoading, setListLoading] = React.useState(true);
    const { data: docData, isLoading: docLoading } = useFrappeGetDoc<Record<string, any>>(doctype, docName || '');

    React.useEffect(() => {
        setListLoading(true);
        fetch(`${FRAPPE_BASE_URL}/api/v2/document/${doctype}?filters=${encodeURIComponent(filters)}&fields=${encodeURIComponent('["name"]')}`, {
            credentials: 'include', headers: { Accept: 'application/json' },
        }).then(r => r.json()).then(res => {
            setDocName(res?.data?.[0]?.name || null);
        }).catch(() => { }).finally(() => setListLoading(false));
    }, [doctype, filterValue]);

    if (listLoading || docLoading) return <Spinner />;
    if (!docName || !docData) return (
        <EmptyState icon={emptyIcon} title={emptyTitle} description={emptyDescription} />
    );

    return (
        <div className="space-y-4">
            <div className="flex items-center gap-2 px-1">
                <span className="rounded-md border border-[#E4E4E7] bg-[#FAFAF9] px-2 py-1 font-mono text-[11px] font-bold text-[#71717A] dark:border-[#3F3F46] dark:bg-[#18181B] dark:text-[#A1A1AA]">
                    {docName}
                </span>
            </div>
            <DPDocumentViewer data={docData} doctype={doctype} />
        </div>
    );
};

// ── DP Workflow stepper ───────────────────────────────────────────────────────
const DP_WORKFLOW_STAGES = [
    "Draft",
    "Pending PI Approval",
    "Pending RnD Approval",
    "Approved",
    "RDP-11 Generated",
    "RDP-11 Verified",
    "Sanction Sheet Generated",
    "Sanction Sheet Printed",
    "Sanction Approved",
    "POGenerated",
    "PO Sent",
    "Completed",
];

const ROLE_ABBR: Record<string, string> = {
    "staff, RnD": "RnD",
    "Staff RnD": "RnD",
    "RnD Staff": "RnD",
    "System Manager": "Admin",
    "Permanent Employee": "PI",
    "project staff": "PI",
    "head_approver_1": "Head",
    "Ado_RnD": "Ado",
    "Hos, RnD": "HoS",
    "Dean, RnD": "Dean",
    "Director": "Dir",
    "All_ProRnd_User": "All",
};

const abbreviateRole = (role: string) => ROLE_ABBR[role] ?? role.split(/[\s,_]/)[0];

const useDPWorkflowRoles = () => {
    const { data: wfList } = useFrappeGetCall<{ message: { name: string }[] }>(
        'frappe.client.get_list',
        { doctype: 'Workflow', filters: JSON.stringify([['document_type', '=', 'Direct Purchase'], ['is_active', '=', 1]]), fields: JSON.stringify(['name']), limit_page_length: 1 }
    );
    const wfName = wfList?.message?.[0]?.name;
    const { data: wfDoc } = useFrappeGetCall<{ message: { transitions: { state: string; allowed: string }[] } }>(
        'frappe.client.get',
        { doctype: 'Workflow', name: wfName },
        wfName ? undefined : null
    );
    return React.useMemo(() => {
        const map: Record<string, string[]> = {};
        (wfDoc?.message?.transitions || []).forEach(t => {
            if (!map[t.state]) map[t.state] = [];
            const abbr = abbreviateRole(t.allowed);
            if (abbr && !map[t.state].includes(abbr)) map[t.state].push(abbr);
        });
        return map;
    }, [wfDoc]);
};

const DPWorkflowStepper = ({ currentState }: { currentState: string }) => {
    const currentIdx = DP_WORKFLOW_STAGES.indexOf(currentState);
    const isRejected = currentState?.toLowerCase().includes("reject") || currentState?.toLowerCase().includes("cancel");
    const rolesByState = useDPWorkflowRoles();

    return (
        <div className="flex items-center gap-0 overflow-x-auto pb-1 scrollbar-none">
            {DP_WORKFLOW_STAGES.map((stage, idx) => {
                const isDone = currentIdx > idx;
                const isActive = currentIdx === idx;
                const roles = rolesByState[stage] || [];
                return (
                    <React.Fragment key={stage}>
                        <div className="flex flex-col items-center gap-1 flex-shrink-0">
                            <div className={cn(
                                "w-6 h-6 rounded-full flex items-center justify-center text-[9px] font-extrabold border-2 transition-all",
                                isDone && "bg-emerald-500 border-emerald-500 text-white",
                                isActive && !isRejected && "bg-[#D97757] border-[#D97757] text-white shadow-md shadow-orange-200 dark:shadow-orange-900/30 scale-110",
                                isActive && isRejected && "bg-red-500 border-red-500 text-white",
                                !isDone && !isActive && "bg-white dark:bg-zinc-800 border-[#E4E4E7] dark:border-zinc-600 text-[#A1A1AA]",
                            )}>
                                {isDone ? <CheckCircle2Icon className="w-3 h-3" /> : idx + 1}
                            </div>
                            <span className={cn(
                                "text-[8px] font-bold text-center leading-tight max-w-[52px] break-words",
                                isDone && "text-emerald-600 dark:text-emerald-400",
                                isActive && !isRejected && "text-[#D97757]",
                                isActive && isRejected && "text-red-500",
                                !isDone && !isActive && "text-[#A1A1AA] dark:text-zinc-500",
                            )}>
                                {stage}
                            </span>
                            {roles.length > 0 && (
                                <span className={cn(
                                    "text-[7px] font-semibold text-center leading-tight max-w-[52px]",
                                    isActive ? "text-[#D97757]/80" : "text-[#C1C1C8] dark:text-zinc-600",
                                )}>
                                    {roles.join("/")}
                                </span>
                            )}
                        </div>
                        {idx < DP_WORKFLOW_STAGES.length - 1 && (
                            <div className={cn(
                                "h-[2px] flex-1 min-w-[10px] mx-0.5 mb-6 rounded-full transition-all",
                                currentIdx > idx ? "bg-emerald-400 dark:bg-emerald-600" : "bg-[#E4E4E7] dark:bg-zinc-700",
                            )} />
                        )}
                    </React.Fragment>
                );
            })}
        </div>
    );
};

// ── DirectPurchaseTabView ─────────────────────────────────────────────────────
const DirectPurchaseTabView = ({ data, docName }: { data: Record<string, any>; docName: string }) => {
    const [activeTab, setActiveTab] = React.useState<DPTabId>('details');
    const [poSanctionData, setPoSanctionData] = React.useState<Record<string, any> | null>(null);
    const [isLoadingPOData, setIsLoadingPOData] = React.useState(false);
    const [ssSanctionData, setSsSanctionData] = React.useState<Record<string, any> | null>(null);
    // Whether a dp_po doc already exists for this Direct Purchase — i.e. the PO
    // has actually been generated (not just that the sanction sheet exists).
    const [dpPoName, setDpPoName] = React.useState<string | null>(null);
    const navigate = useNavigate();
    const { currentUser } = useFrappeAuth();
    const { roles } = useUserRoles(currentUser ?? null);
    const isStaffRnD = roles.some(r => ["staff, RnD", "Staff RnD", "RnD Staff", "System Manager"].includes(r));
    const isPermanentEmployee = roles.some(r => r === "Permanent Employee");

    React.useEffect(() => {
        if (activeTab !== 'po' || !docName || poSanctionData) return;
        setIsLoadingPOData(true);
        const csrf = (window as any).csrf_token || '';
        const load = async () => {
            const filters = JSON.stringify([["app_id", "=", docName]]);
            const ssRes = await fetch(`${FRAPPE_BASE_URL}/api/v2/document/sanction_sheet?filters=${encodeURIComponent(filters)}&fields=${encodeURIComponent('["name"]')}`, {
                credentials: 'include', headers: { Accept: 'application/json' },
            }).then(r => r.json()).catch(() => null);
            const ssName = ssRes?.data?.[0]?.name;
            if (!ssName) return;

            const docRes = await fetch(`${FRAPPE_BASE_URL}/api/method/frappe.client.get`, {
                method: 'POST', credentials: 'include',
                headers: { 'Content-Type': 'application/json', Accept: 'application/json', 'X-Frappe-CSRF-Token': csrf },
                body: JSON.stringify({ doctype: 'sanction_sheet', name: ssName }),
            }).then(r => r.json()).catch(() => null);
            const ssDoc = docRes?.message;
            if (!ssDoc) return;

            // Read-only lookup — unlike the Direct Purchase application page, this
            // view must NOT auto-create a dp_po doc if one doesn't exist yet.
            const dpPoRes = await fetch(`${FRAPPE_BASE_URL}/api/method/${dpPoAPI.getByDirectPurchase}`, {
                method: 'POST', credentials: 'include',
                headers: { 'Content-Type': 'application/json', Accept: 'application/json', 'X-Frappe-CSRF-Token': csrf },
                body: JSON.stringify({ dp_docname: docName }),
            }).then(r => r.json()).catch(() => null);
            const dpPoData = dpPoRes?.message?.data ?? null;
            const dpPoName = dpPoRes?.message?.docname ?? null;
            setDpPoName(dpPoName);

            // Signatory details (HoS RnD → fallback rndadmin), same as the Direct
            // Purchase application page, so the printed PO isn't missing a signee.
            let signeeName = dpPoData?.signee_name || "";
            let signeeDesignation = dpPoData?.signee_designation || "";
            if (!signeeName) {
                try {
                    const roleRes = await fetch(`${FRAPPE_BASE_URL}/api/method/frappe.client.get_list`, {
                        method: "POST", credentials: "include",
                        headers: { "Content-Type": "application/json", Accept: "application/json", "X-Frappe-CSRF-Token": csrf },
                        body: JSON.stringify({ doctype: "Has Role", filters: [["role", "=", "Hos, RnD (Head of Section, RnD)"], ["parenttype", "=", "User"]], fields: ["parent"], limit_page_length: 1 }),
                    }).then(r => r.json()).catch(() => null);
                    const hosEmail = roleRes?.message?.[0]?.parent || "";
                    const targetEmail = hosEmail || "rndadmin@iitg.ac.in";
                    const detailsRes = await fetch(`${FRAPPE_BASE_URL}/api/method/${directPurchaseAPI.getUserDetails}`, {
                        method: "POST", credentials: "include",
                        headers: { "Content-Type": "application/json", Accept: "application/json", "X-Frappe-CSRF-Token": csrf },
                        body: JSON.stringify({ user_email: targetEmail }),
                    }).then(r => r.json()).catch(() => null);
                    const details = detailsRes?.message || {};
                    signeeName = details.full_name || details.applicant_name || details.name || targetEmail;
                    signeeDesignation = details.designation_name || details.designation || "";
                } catch {
                    // signatory fetch failed — leave blank
                }
            }

            // SS doc is the base; dp_po fields override — mirrors DirectPurchaseDetails.tsx
            setPoSanctionData({
                ...ssDoc,
                ...(dpPoData
                    ? {
                        vendor_address: dpPoData.vendor_name_address || ssDoc.ss_name_of_firms || "",
                        po_number: dpPoData.po_number || ssDoc.name || "",
                        po_date: dpPoData.po_date || "",
                        quotation_no: dpPoData.quotation_ref_no || "",
                        amount_in_words: dpPoData.amount_in_words || "",
                        terms_and_conditions: dpPoData.terms_and_conditions || "",
                        _dp_po_items: dpPoData.items || [],
                    }
                    : {}),
                signee_name: signeeName,
                signee_designation: signeeDesignation,
                _dp_po_name: dpPoName,
                dp_indent_value: data?.total_estimate ?? "",
            });
        };
        load().catch(() => { }).finally(() => setIsLoadingPOData(false));
    }, [activeTab, docName, poSanctionData, data]);

    React.useEffect(() => {
        if (activeTab !== 'sanction' || !docName || ssSanctionData) return;
        const filters = JSON.stringify([["app_id", "=", docName]]);
        fetch(`${FRAPPE_BASE_URL}/api/v2/document/sanction_sheet?filters=${encodeURIComponent(filters)}&fields=${encodeURIComponent('["name"]')}`, {
            credentials: 'include', headers: { Accept: 'application/json' },
        }).then(r => r.json()).then(async res => {
            const ssName = res?.data?.[0]?.name;
            if (ssName) {
                const docRes = await fetch(`${FRAPPE_BASE_URL}/api/method/frappe.client.get`, {
                    method: 'POST', credentials: 'include',
                    headers: { 'Content-Type': 'application/json', Accept: 'application/json', 'X-Frappe-CSRF-Token': (window as any).csrf_token || '' },
                    body: JSON.stringify({ doctype: 'sanction_sheet', name: ssName }),
                }).then(r => r.json()).catch(() => null);
                if (docRes?.message) setSsSanctionData(docRes.message);
            }
        }).catch(() => { });
    }, [activeTab, docName, ssSanctionData]);

    const handlePrintSanctionSheet = () => {
        if (!ssSanctionData) return;
        const html = generateSanctionSheetHtml({ ...data, ...ssSanctionData });
        const w = window.open('', '_blank');
        if (w) { w.document.write(html); w.document.close(); w.focus(); w.print(); }
    };

    const workflowState = data?.workflow_state || 'Draft';
    const estimatedAmount = data?.estimated_amount || data?.total_amount || data?.amount;
    const applicant = data?.applicant_name || data?.applicant || data?.owner;
    const projectNo = data?.project_no || data?.project_code || data?.project;
    const createdDate = data?.creation ? new Date(data.creation).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' }) : null;
    const purpose = data?.purpose || data?.particulars || data?.item_description;

    return (
        <div className="space-y-5">
            {/* ── Hero summary card ── */}
            <div className="rounded-2xl border border-[#E4E4E7] dark:border-[#3F3F46] bg-white dark:bg-[#27272A] shadow-sm overflow-hidden">
                {/* Top accent bar */}
                <div className="h-1 bg-gradient-to-r from-[#D97757] via-orange-400 to-amber-300" />

                <div className="p-5 md:p-6">
                    <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
                        {/* Left: key fields */}
                        <div className="space-y-3 min-w-0">
                            <div className="flex items-center gap-2">
                                <ShoppingCartIcon className="h-4 w-4 text-[#D97757] flex-shrink-0" />
                                <span className="text-[10px] font-extrabold uppercase tracking-[0.12em] text-[#71717A] dark:text-[#A1A1AA]">Direct Purchase</span>
                            </div>
                            <p className="font-mono text-[11px] text-[#A1A1AA] dark:text-zinc-500 break-all">{docName}</p>
                            {purpose && (
                                <p className="text-[14px] font-semibold text-[#3F3F46] dark:text-[#E4E4E7] leading-snug max-w-md">{purpose}</p>
                            )}
                            <div className="flex flex-wrap gap-x-5 gap-y-1.5 pt-1">
                                {applicant && (
                                    <div className="flex items-center gap-1.5 text-[11px] text-[#71717A] dark:text-[#A1A1AA]">
                                        <span className="font-extrabold uppercase tracking-wider">Applicant</span>
                                        <span className="font-semibold text-[#3F3F46] dark:text-[#E4E4E7]">{applicant}</span>
                                    </div>
                                )}
                                {projectNo && (
                                    <div className="flex items-center gap-1.5 text-[11px] text-[#71717A] dark:text-[#A1A1AA]">
                                        <span className="font-extrabold uppercase tracking-wider">Project</span>
                                        <span className="font-mono font-semibold text-[#3F3F46] dark:text-[#E4E4E7]">{projectNo}</span>
                                    </div>
                                )}
                                {createdDate && (
                                    <div className="flex items-center gap-1.5 text-[11px] text-[#71717A] dark:text-[#A1A1AA]">
                                        <span className="font-extrabold uppercase tracking-wider">Created</span>
                                        <span className="font-semibold text-[#3F3F46] dark:text-[#E4E4E7]">{createdDate}</span>
                                    </div>
                                )}
                            </div>
                        </div>

                        {/* Right: amount + status */}
                        <div className="flex flex-row sm:flex-col items-start sm:items-end gap-3 flex-shrink-0">
                            {estimatedAmount != null && (
                                <div className="rounded-xl bg-orange-50 dark:bg-orange-950/20 border border-orange-100 dark:border-orange-900/30 px-4 py-3 text-right">
                                    <p className="text-[9px] font-extrabold uppercase tracking-[0.12em] text-orange-500 dark:text-orange-400 mb-0.5">Est. Amount</p>
                                    <p className="text-[20px] font-extrabold text-[#D97757] tracking-tight leading-none">
                                        ₹{Number(estimatedAmount).toLocaleString('en-IN')}
                                    </p>
                                </div>
                            )}
                            <span className={cn(
                                "inline-flex px-2.5 py-1 rounded-full text-[10px] font-bold uppercase tracking-wide border",
                                workflowState === "Completed" && "bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/30 dark:text-emerald-400 dark:border-emerald-800/40",
                                workflowState === "Draft" && "bg-zinc-50 text-zinc-600 border-zinc-200 dark:bg-zinc-800 dark:text-zinc-300 dark:border-zinc-700",
                                workflowState?.toLowerCase().includes("pending") && "bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-950/30 dark:text-amber-400 dark:border-amber-800/40",
                                workflowState?.toLowerCase().includes("approved") && "bg-blue-50 text-blue-700 border-blue-200 dark:bg-blue-950/30 dark:text-blue-400 dark:border-blue-800/40",
                                workflowState?.toLowerCase().includes("reject") && "bg-red-50 text-red-700 border-red-200 dark:bg-red-950/30 dark:text-red-400 dark:border-red-800/40",
                                !["Completed", "Draft"].includes(workflowState) && !workflowState?.toLowerCase().includes("pending") && !workflowState?.toLowerCase().includes("approved") && !workflowState?.toLowerCase().includes("reject") && "bg-orange-50 text-[#D97757] border-orange-200 dark:bg-orange-950/20 dark:border-orange-900/30",
                            )}>
                                {workflowState}
                            </span>
                        </div>
                    </div>

                    {/* Workflow stepper */}
                    <div className="mt-5 pt-4 border-t border-[#F4F4F5] dark:border-[#3F3F46]">
                        <p className="text-[9px] font-extrabold uppercase tracking-[0.12em] text-[#A1A1AA] dark:text-zinc-500 mb-3">Workflow Progress</p>
                        <DPWorkflowStepper currentState={workflowState} />
                    </div>
                </div>
            </div>

            {/* ── Tab navigation ── */}
            <div className="flex gap-1 rounded-xl border border-[#E4E4E7] dark:border-[#3F3F46] bg-[#FAFAF9] dark:bg-[#18181B] p-1">
                {DP_TABS.map(tab => (
                    <button
                        key={tab.id}
                        onClick={() => setActiveTab(tab.id)}
                        className={cn(
                            "flex-1 inline-flex items-center justify-center gap-1.5 rounded-lg px-3 py-2 text-[11px] font-bold transition-all duration-150",
                            activeTab === tab.id
                                ? DP_TAB_ACTIVE[tab.id]
                                : "border border-transparent text-[#71717A] hover:bg-white dark:hover:bg-zinc-800 hover:text-[#3F3F46] dark:text-[#A1A1AA] dark:hover:text-[#E4E4E7]",
                        )}
                    >
                        {tab.icon}
                        <span className="hidden sm:inline">{tab.label}</span>
                        <span className="sm:hidden">{tab.label.split(' ')[0]}</span>
                    </button>
                ))}
            </div>

            {/* ── Tab content ── */}
            <div className="rounded-2xl border border-[#E4E4E7] dark:border-[#3F3F46] bg-white dark:bg-[#27272A] shadow-sm overflow-hidden">
                {/* Tab header strip */}
                <div className={cn(
                    "px-5 py-3 border-b border-[#E4E4E7] dark:border-[#3F3F46] flex items-center gap-2",
                    activeTab === 'details' && "bg-blue-50/60 dark:bg-blue-950/10",
                    activeTab === 'p11' && "bg-indigo-50/60 dark:bg-indigo-950/10",
                    activeTab === 'sanction' && "bg-emerald-50/60 dark:bg-emerald-950/10",
                    activeTab === 'po' && "bg-orange-50/60 dark:bg-orange-950/10",
                )}>
                    {DP_TABS.find(t => t.id === activeTab)?.icon}
                    <span className="text-[12px] font-extrabold uppercase tracking-wider text-[#3F3F46] dark:text-[#E4E4E7]">
                        {DP_TABS.find(t => t.id === activeTab)?.label}
                    </span>
                    {activeTab === 'sanction' && ssSanctionData && (
                        <button
                            onClick={handlePrintSanctionSheet}
                            className="ml-auto inline-flex items-center gap-1.5 px-3 py-1.5 text-[11px] font-bold rounded-lg border border-emerald-200 dark:border-emerald-700/60 bg-white dark:bg-zinc-800 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-50 dark:hover:bg-emerald-950/30 transition-colors"
                        >
                            <Printer className="h-3.5 w-3.5" />
                            Print
                        </button>
                    )}
                </div>

                <div className="p-5 md:p-6">
                    {activeTab === 'details' && <DPDocumentViewer data={data} doctype="Direct Purchase" />}
                    {activeTab === 'p11' && (
                        <DPLinkedDocTab
                            doctype="P_11 Form" filterField="app_id" filterValue={docName}
                            emptyTitle="No P-11 Form Generated Yet"
                            emptyDescription="The P-11 Form is generated after the Direct Purchase is approved."
                            emptyIcon={<ClipboardListIcon className="h-5 w-5" />}
                        />
                    )}
                    {activeTab === 'sanction' && (
                        <DPLinkedDocTab
                            doctype="sanction_sheet" filterField="app_id" filterValue={docName}
                            emptyTitle="No Sanction Sheet Generated Yet"
                            emptyDescription="The Sanction Sheet is created by RnD Staff after the P-11 Form is verified."
                            emptyIcon={<FileTextIcon className="h-5 w-5" />}
                        />
                    )}
                    {activeTab === 'po' && (
                        isLoadingPOData ? <Spinner /> :
                            data?.workflow_state === "Sanction Sheet Generated" ? (
                                <div className="flex items-start gap-3 rounded-xl border border-amber-300 bg-amber-50 px-4 py-4 dark:border-amber-700/60 dark:bg-amber-950/40 shadow-sm">
                                    <div className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-amber-100 dark:bg-amber-900/50">
                                        <svg className="h-4 w-4 text-amber-600 dark:text-amber-400" fill="none" viewBox="0 0 24 24" strokeWidth={2} stroke="currentColor">
                                            <path strokeLinecap="round" strokeLinejoin="round" d="M16.5 10.5V6.75a4.5 4.5 0 1 0-9 0v3.75m-.75 11.25h10.5a2.25 2.25 0 0 0 2.25-2.25v-6.75a2.25 2.25 0 0 0-2.25-2.25H6.75a2.25 2.25 0 0 0-2.25 2.25v6.75a2.25 2.25 0 0 0 2.25 2.25Z" />
                                        </svg>
                                    </div>
                                    <div>
                                        <p className="text-[13px] font-bold text-amber-800 dark:text-amber-300">
                                            Purchase Order Locked
                                        </p>
                                        <p className="mt-1 text-[12px] leading-5 text-amber-700 dark:text-amber-400">
                                            The Purchase Order is locked. The Sanction Sheet has not been printed yet
                                            {applicant && (
                                                <> by <span className="font-semibold">{applicant}</span></>
                                            )}
                                            . Once the PI prints the Sanction Sheet, this form will move to{" "}
                                            <span className="font-semibold">"Sanction Sheet Printed"</span>{" "}
                                            status, then RnD staff can process the form and the Purchase Order will be enabled.
                                        </p>
                                        <p className="mt-2 text-[12px] text-amber-700 dark:text-amber-400">
                                            To take action, go to{" "}
                                            <button
                                                onClick={() => navigate(`/direct-purchase/${docName}`)}
                                                className="inline-flex items-center gap-1 font-semibold text-amber-800 dark:text-amber-300 underline underline-offset-2 hover:text-amber-900 dark:hover:text-amber-200 transition-colors"
                                            >
                                                Pending Tasks
                                                <ExternalLinkIcon className="w-3 h-3" />
                                            </button>
                                        </p>
                                    </div>
                                </div>
                            ) :
                                poSanctionData && (isStaffRnD || data?.workflow_state === "POGenerated" || data?.workflow_state === "Sanction Sheet Printed") ? (
                                    <div className="grid grid-cols-1 gap-4 xl:grid-cols-[minmax(0,1fr)_340px] items-start">
                                        <div className="min-w-0">
                                            <POEditor
                                                ssData={poSanctionData}
                                                dpId={docName}
                                                isStaffRnD={isStaffRnD}
                                                isPIReadOnly={isPermanentEmployee && !isStaffRnD}
                                                isSaved={!!dpPoName}
                                            />
                                        </div>
                                        <div className="min-w-0 space-y-4 empty:hidden">
                                            <CommitPayment
                                                readOnly
                                                key={`commit-main-${docName}`}
                                                doctype="Direct Purchase"
                                                docName={docName}
                                                excludeStagingTriggerState="POGenerated"
                                                projectName=""
                                            />
                                            <CommitPayment
                                                readOnly
                                                key={`commit-po-${docName}`}
                                                doctype="Direct Purchase"
                                                docName={docName}
                                                stagingTriggerState="POGenerated"
                                                legacyStagingReferenceName={`${docName}-po`}
                                                projectName=""
                                            />
                                        </div>
                                    </div>
                                ) : poSanctionData ? (
                                    <EmptyState
                                        icon={<ShoppingCartIcon className="h-5 w-5" />}
                                        title="Purchase Order Not Yet Generated"
                                        description="The Purchase Order has not been generated by staff yet. Please check back later."
                                    />
                                ) : (
                                    <EmptyState
                                        icon={<ShoppingCartIcon className="h-5 w-5" />}
                                        title="No Sanction Sheet Available"
                                        description="The Purchase Order is generated once the Sanction Sheet is approved."
                                    />
                                )
                    )}
                </div>
            </div>
        </div>
    );
};

// ── GenericDocViewer ──────────────────────────────────────────────────────────
// ── Indent Cum Sanction Sheet: single-card registry view ─────────────────────
const IcssRegistryView = ({ data }: { data: Record<string, any> }) => {
    const indentType = data?.icss_indent_type || data?.indent_type || '';
    const childName = data?.sub_doctype_reference || '';
    const { call: fetchChildFields } = useFrappePostCall<{ message: any }>(icssAPI.getChildFields);
    const [state, setState] = React.useState<{ loading: boolean; fields: any[]; values: Record<string, any>; links: Record<string, any[]> }>(
        { loading: true, fields: [], values: {}, links: {} }
    );

    React.useEffect(() => {
        if (!indentType || !childName) { setState(s => ({ ...s, loading: false })); return; }
        let cancelled = false;
        fetchChildFields({ indent_type: indentType, child_docname: childName })
            .then((res: any) => {
                if (cancelled) return;
                const m = res?.message || {};
                const prefill = m.prefill_data || {};
                setState({ loading: false, fields: m.fields || [], values: { ...prefill, ...(prefill.child_document || {}) }, links: m.link_options || {} });
            })
            .catch(() => { if (!cancelled) setState(s => ({ ...s, loading: false })); });
        return () => { cancelled = true; };
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [indentType, childName]);

    // Department / account head are stored as ids; resolve to names for display and print.
    const ICSS_DEPT_KEY = 'icss_applicant_department__centre__section';
    const ICSS_HEAD_KEY = 'icss_account_head';
    const [names, setNames] = React.useState<Record<string, string>>({});
    React.useEffect(() => {
        let cancelled = false;
        const lookups: [string, Promise<string>][] = [];
        if (data[ICSS_DEPT_KEY]) lookups.push([ICSS_DEPT_KEY, resolveDepartmentLabel(data[ICSS_DEPT_KEY])]);
        if (data[ICSS_HEAD_KEY]) lookups.push([ICSS_HEAD_KEY, resolveBudgetHeadLabel(data[ICSS_HEAD_KEY])]);
        Promise.all(lookups.map(([, p]) => p)).then(res => {
            if (cancelled) return;
            const out: Record<string, string> = {};
            lookups.forEach(([k], i) => { if (res[i] && res[i] !== '-') out[k] = res[i]; });
            setNames(out);
        });
        return () => { cancelled = true; };
    }, [data[ICSS_DEPT_KEY], data[ICSS_HEAD_KEY]]);

    const empty = (v: any) => v === null || v === undefined || v === '';
    const label = (k: string) => k.replace(/^icss_/, '').replace(/_+/g, ' ').replace(/\b\w/g, l => l.toUpperCase());
    const cell = (v: any, ft?: string): React.ReactNode => {
        if (ft === 'Check') return <span className={cn('rounded px-1.5 py-0.5 text-[11px] font-bold', v ? 'bg-amber-50 text-amber-700' : 'bg-zinc-100 text-zinc-600')}>{v ? 'Yes' : 'No'}</span>;
        if (empty(v)) return <span className="text-[#A1A1AA]">—</span>;
        if (typeof v === 'number') return v.toLocaleString('en-IN');
        if (typeof v === 'string' && isFilePath(v)) return <a href={getFileUrl(v)} target="_blank" rel="noreferrer" className="text-[#475569] underline">{getFileName(v)}</a>;
        return String(v);
    };

    // Parent fields, grouped; anything not listed falls into "Other Details".
    const groups: { title: string; icon: React.ReactNode; keys: string[] }[] = [
        { title: 'Applicant', icon: <UserRoundIcon />, keys: ['icss_applicant_name', 'icss_applicant_designation', 'icss_applicant_webmail_id', 'icss_applicant_department__centre__section', 'self_other', 'icss_other_pi'] },
        { title: 'Project & Indent', icon: <BriefcaseIcon />, keys: ['project_no', 'project_ref', 'icss_account_head', 'sub_doctype_reference', 'icss_indent_type'] },
    ];
    const grouped = new Set(groups.flatMap(g => g.keys));
    const otherKeys = Object.keys(data).filter(k => !grouped.has(k) && !ICSS_HIDDEN_KEYS.has(k) && !k.startsWith('_') && !empty(data[k]) && typeof data[k] !== 'object');

    // Sub-form fields, split into sections by the form's own Section Breaks.
    const sections: { title: string; fields: any[] }[] = [];
    let cur: { title: string; fields: any[] } | null = null;
    state.fields.forEach((f: any) => {
        if (f.hidden) return;
        if (f.fieldtype === 'Section Break') { cur = { title: f.label || indentType || 'Details', fields: [] }; sections.push(cur); return; }
        if (ICSS_LAYOUT_TYPES.includes(f.fieldtype) && !(f.fieldtype === 'HTML' && f.options)) return;
        if (!cur) { cur = { title: indentType || 'Details', fields: [] }; sections.push(cur); }
        cur.fields.push(f);
    });

    const grandField = state.fields.find((f: any) => /grand total/i.test(f.label || ''));
    const gtRaw = grandField ? Number(state.values[grandField.fieldname]) : NaN;
    const grandTotal = Number.isFinite(gtRaw) && gtRaw > 0 ? gtRaw : null;
    const itemCount = state.fields
        .filter((f: any) => f.fieldtype === 'Table')
        .reduce((n: number, f: any) => n + ((state.values[f.fieldname] || []) as any[]).length, 0);

    const grid = 'grid grid-cols-1 gap-x-8 gap-y-3.5 sm:grid-cols-2 lg:grid-cols-3';
    const sendToDirector = !!Number(data.send_to_director || 0);
    const [printOpen, setPrintOpen] = React.useState(false);

    return (
        <div className="overflow-hidden rounded-xl border border-[#E4E4E7] bg-white shadow-sm dark:border-[#3F3F46] dark:bg-[#27272A]">
            <div className="border-b border-slate-100 bg-gradient-to-r from-slate-50 via-amber-50 to-white px-5 py-4 text-[#18181B] dark:border-slate-500/20 dark:from-slate-950/40 dark:via-amber-950/30 dark:to-transparent dark:text-white">
                <div className="flex flex-wrap items-center gap-3">
                    <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-gradient-to-br from-slate-700 to-slate-900 text-white shadow-sm"><ScrollTextIcon className="h-5 w-5" /></span>
                    <div className="min-w-0">
                        <div className="text-[11px] font-bold uppercase tracking-wider text-[#475569] dark:text-slate-300">Indent Cum Sanction Sheet</div>
                        <div className="text-[18px] font-extrabold leading-tight tracking-tight">{data.name}</div>
                    </div>
                    <div className="ml-auto flex flex-wrap items-center gap-2">
                        {sendToDirector && <span className="rounded-full bg-sky-100 px-2.5 py-1 text-[11px] font-bold text-sky-800">Director sign-off</span>}
                        <button
                            onClick={() => setPrintOpen(true)}
                            disabled={state.loading}
                            className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 text-[12px] font-bold text-[#334155] shadow-sm transition-colors hover:bg-slate-50 disabled:opacity-50 dark:border-slate-500/30 dark:bg-white/5 dark:text-slate-200"
                        >
                            <Printer className="h-3.5 w-3.5" />
                            Print / PDF
                        </button>
                        {data.workflow_state && <span className="rounded-full bg-slate-800 px-3 py-1 text-[11px] font-extrabold text-white shadow-sm">{data.workflow_state}</span>}
                    </div>
                </div>
                <div className="mt-3.5 grid grid-cols-2 gap-2 sm:grid-cols-4">
                    {[
                        { icon: <UserRoundIcon />, k: 'Applicant', v: data.icss_applicant_name },
                        { icon: <BriefcaseIcon />, k: 'Project', v: data.project_no },
                        { icon: <PackageIcon />, k: 'Items', v: itemCount > 0 ? `${itemCount} item${itemCount > 1 ? 's' : ''}` : '' },
                        { icon: <WalletIcon />, k: 'Grand Total', v: grandTotal != null ? grandTotal.toLocaleString('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 2 }) : '' },
                    ].filter(x => !empty(x.v)).map(x => (
                        <div key={x.k} className="flex min-w-0 items-center gap-2 rounded-lg border border-slate-100 bg-white px-3 py-2 shadow-sm dark:border-slate-500/20 dark:bg-white/5">
                            <span className="text-[#475569] dark:text-slate-300 [&_svg]:h-4 [&_svg]:w-4">{x.icon}</span>
                            <div className="min-w-0">
                                <div className="text-[10px] font-bold uppercase tracking-wide text-[#475569] dark:text-slate-200">{x.k}</div>
                                <div className="truncate text-[13px] font-bold">{x.v}</div>
                            </div>
                        </div>
                    ))}
                </div>
            </div>

            <div>
            {groups.map(g => {
                const keys = g.keys.filter(k => !empty(data[k]));
                if (keys.length === 0) return null;
                return (
                    <IcssSection key={g.title} title={g.title} icon={g.icon}>
                        <div className={grid}>
                            {keys.map(k => <IcssField key={k} label={label(k)} value={names[k] ?? cell(data[k])} wide={k === 'icss_indent_type'} />)}
                        </div>
                    </IcssSection>
                );
            })}

            {otherKeys.length > 0 && (
                <IcssSection title="Other Details" icon={<HashIcon />}>
                    <div className={grid}>{otherKeys.map(k => <IcssField key={k} label={label(k)} value={cell(data[k])} />)}</div>
                </IcssSection>
            )}

            {state.loading && <div className="border-t border-[#E4E4E7] px-5 py-4 dark:border-[#3F3F46]"><Spinner /></div>}

            {sections.map((sec, si) => {
                const plain = sec.fields.filter(f => f.fieldtype !== 'Table' && f.fieldtype !== 'HTML' && !empty(state.values[f.fieldname]));
                const tables = sec.fields.filter(f => f.fieldtype === 'Table');
                const htmls = sec.fields.filter(f => f.fieldtype === 'HTML' && f.options);
                if (plain.length === 0 && tables.length === 0 && htmls.length === 0) return null;
                return (
                    <IcssSection key={si} title={sec.title} icon={sec.fields.some(f => f.fieldtype === 'Table') ? <PackageIcon /> : <ScrollTextIcon />}>
                        {plain.length > 0 && (
                            <div className={grid}>
                                {plain.map(f => {
                                    const v = state.values[f.fieldname];
                                    const long = typeof v === 'string' && v.length > 70;
                                    return <IcssField key={f.fieldname} label={f.label} value={cell(v, f.fieldtype)} wide={long} />;
                                })}
                            </div>
                        )}
                        {tables.map(t => {
                            const cols = ((t.child_fields || []) as any[]).filter(c => !c.hidden && !ICSS_LAYOUT_TYPES.includes(c.fieldtype));
                            const rows: any[] = state.values[t.fieldname] || [];
                            if (rows.length === 0) return null;
                            return (
                                <div key={t.fieldname} className={cn(plain.length > 0 && 'mt-4')}>
                                    {t.label && t.label !== sec.title && <div className="mb-1.5 text-[12px] font-bold text-[#3F3F46] dark:text-[#E4E4E7]">{t.label}</div>}
                                    <RegistryTable cols={cols} rows={rows} />
                                </div>
                            );
                        })}
                        {htmls.map(h => (
                            <div key={h.fieldname} className="mt-4"><RegistryHtml html={h.options as string} /></div>
                        ))}
                    </IcssSection>
                );
            })}
            </div>
            <P11PrintModal
                title="Indent Cum Sanction Sheet Preview"
                isOpen={printOpen}
                onClose={() => setPrintOpen(false)}
                htmlContent={printOpen ? generateIcssHtml({ ...data, ...state.values, name: data.name, ...Object.fromEntries(Object.entries(names).map(([k, v]) => [`${k}_name`, v])) }, null, null, null, null, state.links) : ''}
                docName={data.name || 'ICSS'}
            />
        </div>
    );
};

const GenericDocViewer = ({ data, doctype }: { data: Record<string, any>; doctype?: string }) => {
    const navigate = useNavigate();
    const EXCLUDED = ['doctype', 'docstatus', 'idx', 'owner', 'creation', 'modified', 'modified_by', '_user_tags', '_comments', '_assign', '_liked_by', '_seen'];
    const simpleFields = Object.entries(data).filter(([key, value]) => {
        if (EXCLUDED.includes(key) || key.startsWith('_')) return false;
        if (Array.isArray(value) || (typeof value === 'object' && value !== null)) return false;
        return value !== null && value !== undefined && value !== '';
    });
    const tableFields = Object.entries(data).filter(([key, value]) => Array.isArray(value) && !key.startsWith('_'));
    const budgetYearCols = ['first_year_budget', 'second_year_budget', 'third_year_budget', 'fourth_year_budget', 'fifth_year_budget'];
    const fmt = (key: string) => key.replace(/_/g, ' ').replace(/\b\w/g, l => l.toUpperCase());

    return (
        <div className="space-y-3">
            {simpleFields.length > 0 && (
                <div>
                    <SectionHeading icon={<LayoutGridIcon />} title="Information" />
                    <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-4">
                        {simpleFields.map(([key, value]) => (
                            <div key={key} className="flex min-w-0 flex-col gap-0.5 rounded-lg border border-[var(--psd-border)] bg-[var(--psd-surface)] px-3 py-1.5">
                                <div className="inline-flex w-fit max-w-full items-center text-[10.5px] font-bold uppercase tracking-wide text-[var(--psd-muted)]">
                                    <span className="truncate">{fmt(key)}</span>
                                </div>
                                {isFilePath(String(value)) ? (
                                    <a href={getFileUrl(String(value))} target="_blank" rel="noreferrer"
                                        className="text-[13px] font-semibold text-[var(--psd-primary)] underline break-words">{getFileName(String(value))}</a>
                                ) : doctype === "Cancellation Request" && key === "reference_name" && data?.reference_doctype ? (
                                    <button
                                        onClick={() => {
                                            const route = getOriginalApplicationRoute(
                                                data.reference_doctype,
                                                String(value),
                                            );
                                            if (route) navigate(route);
                                        }}
                                        className="text-left text-[13px] font-semibold text-[var(--psd-primary)] hover:underline transition-colors inline-flex items-center gap-1 break-words"
                                    >
                                        {String(value)}
                                        <ExternalLinkIcon className="h-3.5 w-3.5 flex-shrink-0" />
                                    </button>
                                ) : (
                                    <p className="text-[13px] font-semibold text-[var(--psd-heading)] break-words leading-snug">
                                        {(doctype === "Cancellation Request" && key === "status" && value === "Approved") ? "Cancelled" : String(value)}
                                    </p>
                                )}
                            </div>
                        ))}
                    </div>
                </div>
            )}
            {tableFields.map(([key, value]) => {
                const rows = value as any[];
                if (!rows.length) return null;
                const isBudget = key.toLowerCase().includes('budget') || key.toLowerCase().includes('breakup');
                const headers = Object.keys(rows[0]).filter(k =>
                    !k.startsWith('_') && !['name', 'owner', 'creation', 'modified', 'modified_by', 'docstatus', 'idx', 'parent', 'parentfield', 'parenttype', 'doctype'].includes(k)
                );
                const colTotals: Record<string, number> = {};
                if (isBudget) budgetYearCols.forEach(c => { colTotals[c] = rows.reduce((s, r) => s + (parseFloat(r[c]) || 0), 0); });
                const grandTotal = Object.values(colTotals).reduce((s, v) => s + v, 0);
                return (
                    <div key={key}>
                        <SectionHeading icon={<FileTextIcon />} title={fmt(key)} />
                        <div className="overflow-hidden rounded-xl border border-[var(--psd-border)]">
                            <table className="w-full table-fixed text-[12px]">
                                <thead>
                                    <tr className="border-b border-[#E4E4E7] bg-[#EEF2FF] dark:border-[#3F3F46] dark:bg-[#1E3A8A]/20">
                                        {headers.map(h => (
                                            <th key={h} className="px-2.5 py-1.5 text-left text-[10.5px] font-bold uppercase tracking-wider text-[#33441F] dark:text-[#D5E2C2] break-words">{fmt(h)}</th>
                                        ))}
                                        {isBudget && <th className="px-2.5 py-1.5 text-left text-[10.5px] font-bold uppercase tracking-wider text-[var(--psd-accent)]">Row Total</th>}
                                    </tr>
                                </thead>
                                <tbody>
                                    {rows.map((row, i) => {
                                        const rowTotal = isBudget ? budgetYearCols.reduce((s, c) => s + (parseFloat(row[c]) || 0), 0) : 0;
                                        return (
                                            <tr key={i} className={cn(
                                                "border-b border-[var(--psd-border)] last:border-0 hover:bg-[var(--psd-primary-light)]/40 transition-colors",
                                                i % 2 === 1 && "bg-[var(--psd-bg)]",
                                            )}>
                                                {headers.map(h => (
                                                    <td key={h} className="px-2.5 py-2 align-top text-[#3F3F46] dark:text-[#E4E4E7] break-words whitespace-normal">
                                                        {budgetYearCols.includes(h)
                                                            ? (parseFloat(row[h]) || 0).toLocaleString('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 0 })
                                                            : String(row[h] ?? '—')}
                                                    </td>
                                                ))}
                                                {isBudget && (
                                                    <td className="px-2.5 py-1.5 font-semibold text-[var(--psd-accent)]">
                                                        {rowTotal.toLocaleString('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 0 })}
                                                    </td>
                                                )}
                                            </tr>
                                        );
                                    })}
                                    {isBudget && (
                                        <tr className="border-t-2 border-[#E4E4E7] dark:border-[#3F3F46] bg-zinc-50 dark:bg-zinc-800/60 font-semibold">
                                            {headers.map(h => (
                                                <td key={h} className="px-2.5 py-2 text-[#3F3F46] dark:text-[#E4E4E7] break-words">
                                                    {h === 'account_head' ? 'Total' : colTotals[h] != null
                                                        ? colTotals[h].toLocaleString('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 0 })
                                                        : ''}
                                                </td>
                                            ))}
                                            <td className="px-2.5 py-1.5 font-bold text-white bg-[var(--psd-primary)]">
                                                {grandTotal.toLocaleString('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 0 })}
                                            </td>
                                        </tr>
                                    )}
                                </tbody>
                            </table>
                        </div>
                    </div>
                );
            })}
        </div>
    );
};

// ── RegistryPanel ─────────────────────────────────────────────────────────────
const RegistryPanel = ({ title, children }: { title: string; children: React.ReactNode }) => (
    <div className="psd-card overflow-hidden !rounded-xl">
        <div className="border-b border-l-[3px] border-b-[var(--psd-border)] border-l-[var(--psd-accent)] bg-[var(--psd-bg)] px-4 py-2">
            <h3 className="text-[12px] font-bold tracking-wide text-[var(--psd-heading)] uppercase">{title}</h3>
        </div>
        <div className="p-3">{children}</div>
    </div>
);

// ── FundSanctionView ──────────────────────────────────────────────────────────
const FundSanctionView = ({ data, docname, canEdit, onRefresh }: {
    data: Record<string, any>;
    docname: string;
    canEdit: boolean;
    onRefresh: () => void;
}) => {
    type FsFileRow = {
        _key: string;
        description: string;
        sanction_file: string;
        filename?: string;
        content?: string;
        is_new: boolean;
    };
    type BudgetRow = {
        account_head: string;
        first_year_budget: number;
        second_year_budget: number;
        third_year_budget: number;
        fourth_year_budget: number;
        fifth_year_budget: number;
    };
    const [fsFiles, setFsFiles] = useState<FsFileRow[]>([]);
    const [isSaving, setIsSaving] = useState(false);
    const [msg, setMsg] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
    const fileInputRef = useRef<HTMLInputElement>(null);

    const [isEditingBudget, setIsEditingBudget] = useState(false);
    const [editBudgetRows, setEditBudgetRows] = useState<BudgetRow[]>([]);
    const [isSavingBudget, setIsSavingBudget] = useState(false);
    const [budgetMsg, setBudgetMsg] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
    const [budgetHeadList, setBudgetHeadList] = useState<string[]>([]);

    useEffect(() => {
        fetch(`${FRAPPE_BASE_URL}/api/resource/Budget%20Head?fields=["budget_head","id"]&order_by=id%20asc&limit_page_length=0`)
            .then(r => r.json())
            .then(j => { if (j?.data) setBudgetHeadList(j.data.map((x: any) => x.budget_head).filter(Boolean)); })
            .catch(() => { });
    }, []);

    const startEditBudget = () => {
        setEditBudgetRows(
            (data.sanctioned_budget_breakup ?? []).map((r: any) => ({
                account_head: r.account_head ?? '',
                first_year_budget: parseFloat(r.first_year_budget) || 0,
                second_year_budget: parseFloat(r.second_year_budget) || 0,
                third_year_budget: parseFloat(r.third_year_budget) || 0,
                fourth_year_budget: parseFloat(r.fourth_year_budget) || 0,
                fifth_year_budget: parseFloat(r.fifth_year_budget) || 0,
            }))
        );
        setIsEditingBudget(true);
        setBudgetMsg(null);
    };

    const cancelEditBudget = () => {
        setIsEditingBudget(false);
        setEditBudgetRows([]);
        setBudgetMsg(null);
    };

    const saveBudget = async () => {
        setIsSavingBudget(true);
        setBudgetMsg(null);
        try {
            const res = await fetch(
                `${FRAPPE_BASE_URL}/api/method/rndopsapp.rndopsapp.doctype.fund_sanction.fund_sanction.update_sanctioned_budget_breakup`,
                {
                    method: 'POST',
                    credentials: 'include',
                    headers: {
                        'Content-Type': 'application/json',
                        Accept: 'application/json',
                        'X-Frappe-CSRF-Token': (window as any).csrf_token || '',
                    },
                    body: JSON.stringify({ docname, rows: editBudgetRows }),
                },
            );
            const json = await res.json().catch(() => ({}));
            if (!res.ok) throw new Error(json?.exception || `HTTP ${res.status}`);
            onRefresh();
            setIsEditingBudget(false);
            setEditBudgetRows([]);
            setBudgetMsg({ type: 'success', text: 'Budget breakup updated.' });
        } catch (e: any) {
            setBudgetMsg({ type: 'error', text: e?.message || 'Failed to save.' });
        } finally {
            setIsSavingBudget(false);
        }
    };

    useEffect(() => {
        const rows: any[] = data?.sanction_related_files || [];
        setFsFiles(rows.map((r: any, i: number) => ({
            _key: `existing-${i}-${r.sanction_file || i}`,
            description: r.description || '',
            sanction_file: r.sanction_file || '',
            is_new: false,
        })));
    }, [data?.sanction_related_files]);

    const handleFileAdd = (e: React.ChangeEvent<HTMLInputElement>) => {
        const file = e.target.files?.[0];
        if (!file) return;
        if (file.size > 10 * 1024 * 1024) {
            setMsg({ type: 'error', text: `"${file.name}" exceeds the 10 MB limit.` });
            e.target.value = '';
            return;
        }
        const reader = new FileReader();
        reader.onload = () => {
            const dataUrl = reader.result as string;
            const base64 = dataUrl.includes(',') ? dataUrl.split(',')[1] : dataUrl;
            setFsFiles(prev => [...prev, {
                _key: `new-${Date.now()}-${file.name}`,
                description: '',
                sanction_file: '',
                filename: file.name,
                content: base64,
                is_new: true,
            }]);
            setMsg(null);
        };
        reader.onerror = () => setMsg({ type: 'error', text: 'Failed to read file.' });
        reader.readAsDataURL(file);
        e.target.value = '';
    };

    const handleSave = async () => {
        setIsSaving(true);
        setMsg(null);
        try {
            const existingFiles = fsFiles.filter(f => !f.is_new).map(f => ({ sanction_file: f.sanction_file, description: f.description }));
            const newFiles = fsFiles.filter(f => f.is_new).map(f => ({
                filename: f.filename || 'file',
                content: f.content || '',
                description: f.description,
                is_private: 1,
                fieldname: '',
            }));
            const res = await fetch(
                `${FRAPPE_BASE_URL}/api/method/rndopsapp.rndopsapp.doctype.fund_sanction.fund_sanction.update_fund_sanction_files`,
                {
                    method: 'POST',
                    credentials: 'include',
                    headers: {
                        'Content-Type': 'application/json',
                        Accept: 'application/json',
                        'X-Frappe-CSRF-Token': (window as any).csrf_token || '',
                    },
                    body: JSON.stringify({
                        docname,
                        files: newFiles,
                        existing_files: existingFiles,
                        project_reg: data?.project_proposal || undefined,
                        replace: true,
                    }),
                },
            );
            const json = await res.json().catch(() => ({}));
            if (!res.ok || json?.message?.status === 'error') {
                throw new Error(json?.message?.message || json?.exception || `HTTP ${res.status}`);
            }
            onRefresh();
            const total = json?.message?.total_file_rows ?? fsFiles.length;
            setMsg({ type: 'success', text: `Saved. ${total} file${total !== 1 ? 's' : ''} on record.` });
        } catch (e: any) {
            setMsg({ type: 'error', text: e?.message || 'Failed to save files.' });
        } finally {
            setIsSaving(false);
        }
    };

    const years = ['first_year_budget', 'second_year_budget', 'third_year_budget', 'fourth_year_budget', 'fifth_year_budget'];

    return (
        <div className="space-y-4">
            {/* Summary cards */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                {[
                    { label: 'Total Sanctioned', value: data.total_sanctioned_amount != null ? Number(data.total_sanctioned_amount).toLocaleString('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 0 }) : '—' },
                    { label: 'Letter No', value: data.sanctioned_letter_no || '—' },
                    { label: 'Letter Date', value: data.sanctioned_letter_date || '—' },
                ].map(({ label, value }) => (
                    <div key={label} className="rounded-xl border border-[#E4E4E7] dark:border-[#3F3F46] bg-[#FAFAF9] dark:bg-[#18181B] px-4 py-3">
                        <p className="text-[10px] font-extrabold uppercase tracking-[0.12em] text-[#71717A] dark:text-[#A1A1AA] mb-1">{label}</p>
                        <p className={label === 'Total Sanctioned' ? 'text-xl font-bold text-[#D97757]' : 'text-[13px] font-semibold text-[#3F3F46] dark:text-[#E4E4E7]'}>{value}</p>
                    </div>
                ))}
            </div>

            {/* Sanction details */}
            <RegistryPanel title="Sanction Details">
                <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-3">
                    {[
                        { label: 'Project', value: data.project_proposal || data.refnum_prj_num },
                        { label: 'Project Title', value: data.project_title },
                        { label: 'Funding Agency', value: data.funding_agency },
                        { label: 'Sanction Order No', value: data.sanction_order_no || data.sanctioned_letter_no },
                        { label: 'Date of Sanction', value: data.date_of_sanction || data.sanctioned_letter_date },
                        { label: 'Duration (Months)', value: data.duration_of_project },
                        { label: 'Start Date', value: data.start_date },
                        { label: 'End Date', value: data.end_date },
                        { label: 'Principal Investigator', value: data.principal_investigator || data.pi_name },
                        { label: 'Department', value: data.department },
                        { label: 'Remarks', value: data.remarks },
                    ].filter(f => f.value != null && f.value !== '').map(({ label, value }) => (
                        <div key={label} className="flex min-w-0 flex-col gap-1.5 rounded-xl border border-[#E4E4E7] dark:border-[#3F3F46] bg-[#FAFAF9] dark:bg-[#18181B] px-3.5 py-3">
                            <div className="inline-flex w-fit items-center rounded-md bg-white dark:bg-[#27272A] px-2 py-1 text-[10px] font-extrabold uppercase tracking-wider text-[#2563EB] dark:text-blue-300 ring-1 ring-[#E4E4E7] dark:ring-[#3F3F46]">
                                {label}
                            </div>
                            <p className="text-[13px] font-semibold text-[#3F3F46] dark:text-[#E4E4E7] break-words leading-snug">{String(value)}</p>
                        </div>
                    ))}
                </div>
            </RegistryPanel>

            {/* Budget breakup */}
            {(data.sanctioned_budget_breakup?.length > 0 || canEdit) && (
                <div className="overflow-hidden rounded-2xl border border-[#E4E4E7] dark:border-[#3F3F46] bg-white dark:bg-[#27272A] shadow-sm">
                    <div className="flex items-center justify-between px-5 py-3 border-b border-[#E4E4E7] dark:border-[#3F3F46] bg-[#FAFAF9] dark:bg-[#18181B]">
                        <h3 className="text-[13px] font-extrabold uppercase tracking-wide text-[#3F3F46] dark:text-[#E4E4E7]">Sanctioned Budget Breakup</h3>
                        {canEdit && !isEditingBudget && (
                            <button
                                type="button"
                                onClick={startEditBudget}
                                className="inline-flex items-center gap-1.5 h-7 px-3 text-[11px] font-bold uppercase tracking-wide rounded-lg bg-[#D97757]/10 hover:bg-[#D97757]/20 text-[#D97757] border border-[#D97757]/30 transition-colors"
                            >
                                <PaperclipIcon className="h-3 w-3" />
                                Edit
                            </button>
                        )}
                        {canEdit && isEditingBudget && (
                            <div className="flex items-center gap-2">
                                <button
                                    type="button"
                                    onClick={cancelEditBudget}
                                    disabled={isSavingBudget}
                                    className="inline-flex items-center gap-1 h-7 px-3 text-[11px] font-bold uppercase tracking-wide rounded-lg border border-[#E4E4E7] dark:border-[#3F3F46] text-zinc-600 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-700 disabled:opacity-50 transition-colors"
                                >
                                    <XIcon className="h-3 w-3" />
                                    Cancel
                                </button>
                                <button
                                    type="button"
                                    onClick={saveBudget}
                                    disabled={isSavingBudget}
                                    className="inline-flex items-center gap-1 h-7 px-3 text-[11px] font-bold uppercase tracking-wide rounded-lg bg-[#D97757] hover:bg-[#c5684a] text-white disabled:opacity-50 transition-colors"
                                >
                                    {isSavingBudget ? 'Saving…' : 'Save'}
                                </button>
                            </div>
                        )}
                    </div>
                    <div className="p-4 space-y-3">
                        {budgetMsg && (
                            <div className={cn(
                                'px-3 py-2 rounded-lg text-[12px] font-medium',
                                budgetMsg.type === 'success'
                                    ? 'bg-emerald-50 dark:bg-emerald-900/20 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800'
                                    : 'bg-red-50 dark:bg-red-900/20 text-red-700 dark:text-red-300 border border-red-200 dark:border-red-800',
                            )}>
                                {budgetMsg.text}
                            </div>
                        )}
                        {isEditingBudget ? (
                            <div className="space-y-3">
                                <div className="overflow-x-auto rounded-lg border border-zinc-200 dark:border-zinc-800">
                                    <table className="min-w-full divide-y divide-zinc-200 dark:divide-zinc-800 text-xs">
                                        <thead className="bg-zinc-50 dark:bg-zinc-800/50">
                                            <tr>
                                                <th className="px-3 py-2 text-left font-semibold text-zinc-600 dark:text-zinc-400 uppercase tracking-wider">Budget Head</th>
                                                {[{ key: 'first_year_budget', label: 'Year 1' }, { key: 'second_year_budget', label: 'Year 2' }, { key: 'third_year_budget', label: 'Year 3' }, { key: 'fourth_year_budget', label: 'Year 4' }, { key: 'fifth_year_budget', label: 'Year 5' }].map(y => (
                                                    <th key={y.key} className="px-3 py-2 text-right font-semibold text-zinc-600 dark:text-zinc-400 uppercase tracking-wider">{y.label}</th>
                                                ))}
                                                <th className="px-3 py-2 text-right font-semibold text-zinc-600 dark:text-zinc-400 uppercase tracking-wider">Total</th>
                                                <th className="px-3 py-2 w-8" />
                                            </tr>
                                        </thead>
                                        <tbody className="bg-white dark:bg-zinc-900 divide-y divide-zinc-200 dark:divide-zinc-800">
                                            {editBudgetRows.map((row, idx) => {
                                                const yearKeys = ['first_year_budget', 'second_year_budget', 'third_year_budget', 'fourth_year_budget', 'fifth_year_budget'] as const;
                                                const rowTotal = yearKeys.reduce((s, k) => s + (row[k] || 0), 0);
                                                return (
                                                    <tr key={idx}>
                                                        <td className="px-2 py-1.5">
                                                            <select
                                                                className="w-full rounded border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-800 text-zinc-900 dark:text-zinc-100 px-2 py-1 text-xs"
                                                                value={row.account_head}
                                                                onChange={e => {
                                                                    const updated = [...editBudgetRows];
                                                                    updated[idx] = { ...updated[idx], account_head: e.target.value };
                                                                    setEditBudgetRows(updated);
                                                                }}
                                                            >
                                                                <option value="">— Select —</option>
                                                                {budgetHeadList.map(bh => <option key={bh} value={bh}>{bh}</option>)}
                                                            </select>
                                                        </td>
                                                        {yearKeys.map(k => (
                                                            <td key={k} className="px-2 py-1.5">
                                                                <input
                                                                    type="text"
                                                                    inputMode="numeric"
                                                                    className="w-24 rounded border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-800 text-zinc-900 dark:text-zinc-100 px-2 py-1 text-xs text-right"
                                                                    value={row[k] || ''}
                                                                    onChange={e => {
                                                                        const updated = [...editBudgetRows];
                                                                        updated[idx] = { ...updated[idx], [k]: Number(e.target.value) };
                                                                        setEditBudgetRows(updated);
                                                                    }}
                                                                />
                                                            </td>
                                                        ))}
                                                        <td className="px-2 py-1.5 text-right text-xs font-semibold text-zinc-700 dark:text-zinc-300 whitespace-nowrap">
                                                            {rowTotal.toLocaleString('en-IN')}
                                                        </td>
                                                        <td className="px-2 py-1.5">
                                                            <button
                                                                type="button"
                                                                className="text-zinc-400 hover:text-red-500"
                                                                onClick={() => setEditBudgetRows(editBudgetRows.filter((_, i) => i !== idx))}
                                                            >
                                                                <XIcon className="h-3.5 w-3.5" />
                                                            </button>
                                                        </td>
                                                    </tr>
                                                );
                                            })}
                                        </tbody>
                                        <tfoot className="bg-zinc-100 dark:bg-zinc-800">
                                            <tr>
                                                <td className="px-3 py-2 text-xs font-bold text-zinc-900 dark:text-zinc-100">Total</td>
                                                {(['first_year_budget', 'second_year_budget', 'third_year_budget', 'fourth_year_budget', 'fifth_year_budget'] as const).map(k => (
                                                    <td key={k} className="px-3 py-2 text-xs font-bold text-zinc-900 dark:text-zinc-100 text-right">
                                                        {editBudgetRows.reduce((s, r) => s + (r[k] || 0), 0).toLocaleString('en-IN')}
                                                    </td>
                                                ))}
                                                <td className="px-3 py-2 text-xs font-bold text-[#D97757] text-right">
                                                    ₹ {editBudgetRows.reduce((s, r) => s + r.first_year_budget + r.second_year_budget + r.third_year_budget + r.fourth_year_budget + r.fifth_year_budget, 0).toLocaleString('en-IN')}
                                                </td>
                                                <td />
                                            </tr>
                                        </tfoot>
                                    </table>
                                </div>
                                <button
                                    type="button"
                                    onClick={() => setEditBudgetRows([...editBudgetRows, { account_head: '', first_year_budget: 0, second_year_budget: 0, third_year_budget: 0, fourth_year_budget: 0, fifth_year_budget: 0 }])}
                                    className="inline-flex items-center gap-1 h-7 px-3 text-[11px] font-bold uppercase tracking-wide rounded-lg border border-[#E4E4E7] dark:border-[#3F3F46] text-zinc-600 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-700 transition-colors"
                                >
                                    + Add Row
                                </button>
                            </div>
                        ) : (
                            <div className="overflow-x-auto">
                                <table className="w-full table-fixed text-[11px]">
                                    <thead>
                                        <tr className="border-b border-[#C7D2FE] dark:border-[#4A6CF7]/30 bg-[#EEF2FF] dark:bg-[#1E3A8A]/18">
                                            <th className="px-3 py-2.5 text-left text-[10px] font-extrabold uppercase tracking-wider text-[#1E3A8A] dark:text-[#C7D2FE]">Account Head</th>
                                            {['Yr 1', 'Yr 2', 'Yr 3', 'Yr 4', 'Yr 5', 'Total'].map(h => (
                                                <th key={h} className="px-3 py-2.5 text-right text-[10px] font-extrabold uppercase tracking-wider text-[#1E3A8A] dark:text-[#C7D2FE]">{h}</th>
                                            ))}
                                        </tr>
                                    </thead>
                                    <tbody>
                                        {data.sanctioned_budget_breakup.map((row: any, i: number) => {
                                            const rowTotal = years.reduce((s, k) => s + (parseFloat(row[k]) || 0), 0);
                                            return (
                                                <tr key={i} className="border-b border-[#E4E4E7] dark:border-[#3F3F46] last:border-0 hover:bg-zinc-50/60 dark:hover:bg-zinc-800/30">
                                                    <td className="px-3 py-2 font-mono text-xs text-zinc-800 dark:text-zinc-100">{row.account_head}</td>
                                                    {years.map(k => (
                                                        <td key={k} className="px-3 py-2 text-right tabular-nums text-zinc-600 dark:text-zinc-300">
                                                            {parseFloat(row[k]) ? Number(row[k]).toLocaleString('en-IN') : '—'}
                                                        </td>
                                                    ))}
                                                    <td className="px-3 py-2 text-right tabular-nums font-bold text-zinc-900 dark:text-zinc-100">
                                                        {rowTotal ? rowTotal.toLocaleString('en-IN') : '—'}
                                                    </td>
                                                </tr>
                                            );
                                        })}
                                    </tbody>
                                    <tfoot className="border-t-2 border-[#E4E4E7] dark:border-[#3F3F46] bg-[#FAFAF9] dark:bg-[#18181B]">
                                        <tr>
                                            <td className="px-3 py-2.5 text-[10px] font-bold uppercase text-zinc-700 dark:text-zinc-300">Total</td>
                                            {years.map(k => {
                                                const t = data.sanctioned_budget_breakup.reduce((s: number, r: any) => s + (parseFloat(r[k]) || 0), 0);
                                                return <td key={k} className="px-3 py-2.5 text-right tabular-nums font-bold text-zinc-800 dark:text-zinc-100">{t ? t.toLocaleString('en-IN') : '—'}</td>;
                                            })}
                                            <td className="px-3 py-2.5 text-right tabular-nums font-bold text-[#D97757]">
                                                ₹ {years.reduce((grand, k) => grand + data.sanctioned_budget_breakup.reduce((s: number, r: any) => s + (parseFloat(r[k]) || 0), 0), 0).toLocaleString('en-IN')}
                                            </td>
                                        </tr>
                                    </tfoot>
                                </table>
                            </div>
                        )}
                    </div>
                </div>
            )}

            {/* Sanction letter attachment */}
            {data.sanction_letter && (
                <RegistryPanel title="Sanction Letter">
                    <a href={getFileUrl(data.sanction_letter)} target="_blank" rel="noreferrer"
                        className="inline-flex items-center gap-2 px-4 py-2 rounded-lg border border-[#E4E4E7] dark:border-[#3F3F46] bg-zinc-50 dark:bg-zinc-800 text-[#D97757] hover:bg-zinc-100 dark:hover:bg-zinc-700 transition-colors text-sm font-medium">
                        <PaperclipIcon className="h-4 w-4" />
                        {getFileName(data.sanction_letter)}
                    </a>
                </RegistryPanel>
            )}

            {/* Sanction files — editable for staff, RnD; read-only for others */}
            <div className="overflow-hidden rounded-2xl border border-[#E4E4E7] dark:border-[#3F3F46] bg-white dark:bg-[#27272A] shadow-sm">
                <div className="flex items-center justify-between px-5 py-3 border-b border-[#E4E4E7] dark:border-[#3F3F46] bg-[#FAFAF9] dark:bg-[#18181B]">
                    <h3 className="text-[13px] font-extrabold uppercase tracking-wide text-[#3F3F46] dark:text-[#E4E4E7]">Sanction Files</h3>
                    {canEdit && (
                        <>
                            <button
                                type="button"
                                onClick={() => fileInputRef.current?.click()}
                                className="inline-flex items-center gap-1.5 h-7 px-3 text-[11px] font-bold uppercase tracking-wide rounded-lg bg-[#D97757]/10 hover:bg-[#D97757]/20 text-[#D97757] border border-[#D97757]/30 transition-colors"
                            >
                                <PaperclipIcon className="h-3 w-3" />
                                Add File
                            </button>
                            <input ref={fileInputRef} type="file" className="hidden"
                                accept=".pdf,.jpg,.jpeg,.png,.doc,.docx,.xls,.xlsx"
                                onChange={handleFileAdd} />
                        </>
                    )}
                </div>
                <div className="p-5 space-y-3">
                    {msg && (
                        <div className={cn(
                            'px-3 py-2 rounded-lg text-[12px] font-medium',
                            msg.type === 'success'
                                ? 'bg-emerald-50 dark:bg-emerald-900/20 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800'
                                : 'bg-red-50 dark:bg-red-900/20 text-red-700 dark:text-red-300 border border-red-200 dark:border-red-800',
                        )}>
                            {msg.text}
                        </div>
                    )}
                    {fsFiles.length === 0 ? (
                        <p className="text-[12px] text-[#A1A1AA] py-2">
                            {canEdit ? 'No files attached. Click "Add File" to upload.' : 'No sanction files attached.'}
                        </p>
                    ) : (
                        <div className="space-y-2">
                            {fsFiles.map((row, idx) => (
                                <div key={row._key} className="flex items-start gap-2 p-3 rounded-lg border border-[#E4E4E7] dark:border-[#3F3F46] bg-[#FAFAF9] dark:bg-[#18181B]">
                                    <PaperclipIcon className="h-4 w-4 text-[#D97757] mt-0.5 shrink-0" />
                                    <div className="flex-1 min-w-0 space-y-1">
                                        {row.is_new ? (
                                            <p className="text-[12px] font-mono text-zinc-600 dark:text-zinc-300 truncate">{row.filename}</p>
                                        ) : (
                                            <a href={getFileUrl(row.sanction_file)} target="_blank" rel="noreferrer"
                                                className="inline-flex items-center gap-1 text-[12px] font-medium text-[#D97757] hover:underline truncate">
                                                {getFileName(row.sanction_file)}
                                            </a>
                                        )}
                                        {canEdit ? (
                                            <input
                                                type="text"
                                                placeholder="Description (optional)"
                                                value={row.description}
                                                onChange={e => setFsFiles(prev => prev.map((f, i) => i === idx ? { ...f, description: e.target.value } : f))}
                                                className="w-full h-7 px-2 text-[12px] bg-white dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 rounded-md text-zinc-700 dark:text-zinc-200 focus:outline-none focus:ring-1 focus:ring-[#D97757]/30 focus:border-[#D97757]"
                                            />
                                        ) : row.description ? (
                                            <p className="text-[11px] text-[#71717A] dark:text-[#A1A1AA]">{row.description}</p>
                                        ) : null}
                                    </div>
                                    {canEdit && (
                                        <button
                                            type="button"
                                            onClick={() => setFsFiles(prev => prev.filter((_, i) => i !== idx))}
                                            className="p-1 rounded text-zinc-400 hover:text-red-500 hover:bg-red-50 dark:hover:bg-red-900/20 transition-colors shrink-0"
                                            title="Remove"
                                        >
                                            <span className="text-[14px] leading-none">×</span>
                                        </button>
                                    )}
                                </div>
                            ))}
                        </div>
                    )}
                    {canEdit && (
                        <div className="flex justify-end pt-1">
                            <button
                                type="button"
                                onClick={handleSave}
                                disabled={isSaving}
                                className="h-8 px-5 bg-[#D97757] hover:bg-[#c5684a] disabled:opacity-50 disabled:cursor-not-allowed text-white font-bold text-[11px] uppercase tracking-wide rounded-lg transition-colors"
                            >
                                {isSaving ? 'Saving…' : 'Save Files'}
                            </button>
                        </div>
                    )}
                </div>
            </div>
        </div>
    );
};

// ── Main Component ────────────────────────────────────────────────────────────
const TaskRegistryDetails: React.FC = () => {
    const { doctype: rawDoctype, name } = useParams<{ doctype: string; name: string }>();
    const navigate = useNavigate();
    const doctype = rawDoctype ? decodeURIComponent(rawDoctype) : '';

    const { data, isLoading, error, mutate } = useFrappeGetDoc(doctype || '', name || '');
    const { data: activityData } = useFrappeGetCall<{ message: ActivityItem[] }>(
        "rndopsapp.rndopsapp.api.get_project_activity",
        { doctype, docname: name },
        doctype && name ? undefined : null,
    );
    const { currentUser } = useFrappeAuth();
    const { roles } = useUserRoles(currentUser ?? null);
    const canEditFsFiles = roles.some(r => ["staff, RnD", "Staff RnD", "RnD Staff", "System Manager"].includes(r));
    const isStaffRnD = roles.some(r => ["staff, RnD", "Staff RnD", "RnD Staff", "System Manager"].includes(r));

    const [travelFields, setTravelFields] = useState<FormField[]>([]);
    const [travelLinkOptions, setTravelLinkOptions] = useState<Record<string, LinkOption[]>>({});
    const [isTravelLoading, setIsTravelLoading] = useState(false);

    const [advFields, setAdvFields] = useState<FormField[]>([]);
    const [advLinkOptions, setAdvLinkOptions] = useState<Record<string, LinkOption[]>>({});
    const [isAdvLoading, setIsAdvLoading] = useState(false);

    const [taFields, setTaFields] = useState<FormField[]>([]);
    const [taLinkOptions, setTaLinkOptions] = useState<Record<string, LinkOption[]>>({});
    const [isTaLoading, setIsTaLoading] = useState(false);

    const [tadaFields, setTadaFields] = useState<FormField[]>([]);
    const [tadaLinkOptions, setTadaLinkOptions] = useState<Record<string, LinkOption[]>>({});
    const [isTadaLoading, setIsTadaLoading] = useState(false);

    const [recFields, setRecFields] = useState<FormField[]>([]);
    const [recLinkOptions, setRecLinkOptions] = useState<Record<string, LinkOption[]>>({});
    const [isRecLoading, setIsRecLoading] = useState(false);

    const [scrFields, setScrFields] = useState<FormField[]>([]);
    const [scrLinkOptions, setScrLinkOptions] = useState<Record<string, LinkOption[]>>({});
    const [isScrLoading, setIsScrLoading] = useState(false);

    const [dohFields, setDohFields] = useState<FormField[]>([]);
    const [dohLinkOptions, setDohLinkOptions] = useState<Record<string, LinkOption[]>>({});
    const [isDohLoading, setIsDohLoading] = useState(false);

    const [tufLinkOptions, setTufLinkOptions] = useState<Record<string, LinkOption[]>>({});
    const [isTufPrintOpen, setIsTufPrintOpen] = useState(false);
    const [isRecPrintOpen, setIsRecPrintOpen] = useState(false);
    const [recActivityHtml, setRecActivityHtml] = useState('');
    const tufActivityLogContainerRef = useRef<HTMLDivElement>(null);

    const [resolvedAccountHead, setResolvedAccountHead] = useState<string>("");
    const [resolvedProjectTitle, setResolvedProjectTitle] = useState<string>("");
    const [resolvedApplicantName, setResolvedApplicantName] = useState<string>("");

    const [prPreviewName, setPrPreviewName] = useState<string | null>(null);
    // Project staff may not view project details.
    const isProjectStaffViewer = useIsProjectStaffViewer();
    const [prPreviewLoading, setPrPreviewLoading] = useState(false);

    const [displayData, setDisplayData] = useState<Record<string, any>>({});

    useEffect(() => {
        if (data) {
            setDisplayData(data);
        }
    }, [data]);

    const resolveLinkFields = async (
        fields: FormField[],
        currentData: Record<string, any>,
    ) => {
        const fieldsToResolve = fields.filter(
            (f) =>
                (f.fieldname === "applicant_department" ||
                    f.fieldname === "applicant_category" ||
                    f.fieldname.includes("department") ||
                    f.fieldname.includes("category")) &&
                f.fieldtype === "Link" &&
                f.options &&
                currentData[f.fieldname],
        );

        if (fieldsToResolve.length === 0) return;

        const updates: Record<string, any> = {};

        await Promise.all(
            fieldsToResolve.map(async (field) => {
                const value = currentData[field.fieldname];
                if (!value) return;

                try {
                    const res = await fetch(`${FRAPPE_BASE_URL}/api/v2/document/${encodeURIComponent(field.options ?? '')}/${encodeURIComponent(String(value))}`, {
                        credentials: "include",
                        headers: { Accept: "application/json" },
                    });
                    if (!res.ok) return;
                    const json = await res.json();
                    if (json?.data) {
                        const doc = json.data;
                        let readable = value;
                        if (doc.title) readable = doc.title;
                        else if (doc.dept_name) readable = doc.dept_name;
                        else if (doc.department_name) readable = doc.department_name;
                        else if (doc.employee_category_name)
                            readable = doc.employee_category_name;
                        else if (doc.employee_category)
                            readable = doc.employee_category;
                        else if (doc.category_name)
                            readable = doc.category_name;
                        else if (doc.designation_name)
                            readable = doc.designation_name;
                        else if (doc.name && doc.name !== value)
                            readable = doc.name;

                        if (
                            (field.options === "Department" || field.options === "Department_prornd") &&
                            (doc.dept_name || doc.department_name)
                        )
                            readable = doc.dept_name || doc.department_name;
                        if (
                            field.options === "Employee Category" &&
                            (doc.employee_category || doc.employee_category_name)
                        )
                            readable = doc.employee_category || doc.employee_category_name;

                        if (readable === value) {
                            const potential = Object.values(doc).find(
                                (v) =>
                                    typeof v === "string" &&
                                    v !== value &&
                                    (v as string).length > 2 &&
                                    (v as string).length < 50,
                            );
                            if (potential) readable = potential as string;
                        }

                        updates[field.fieldname] = readable;
                    }
                } catch (e) {
                }
            }),
        );

        if (Object.keys(updates).length > 0) {
            setDisplayData((prev) => ({ ...prev, ...updates }));
        }
    };

    useEffect(() => {
        if (data) {
            let activeFields: FormField[] = [];
            if (doctype === 'Travel') activeFields = travelFields;
            else if (doctype === 'Advance Settlement') activeFields = advFields;
            else if (doctype === 'Temporary Advance') activeFields = taFields;
            else if (doctype === 'TA DA Settlement') activeFields = tadaFields;
            else if (doctype === 'Recruitment Adhoc Contractual') activeFields = recFields;
            else if (doctype === 'Selection Committee Report') activeFields = scrFields;
            else if (doctype === 'Disbursal of Honorarium') activeFields = dohFields;

            if (activeFields.length > 0) {
                resolveLinkFields(activeFields, data);
            }
        }
    }, [data, doctype, travelFields, advFields, taFields, tadaFields, recFields, scrFields, dohFields]);

    useEffect(() => {
        if (doctype === "Temporary Advance" && data) {
            // Account Head
            if (data.account_head) {
                fetch(`${FRAPPE_BASE_URL}/api/v2/document/Budget%20Head/${data.account_head}`)
                    .then(r => r.json())
                    .then(res => {
                        if (res.data) setResolvedAccountHead(res.data.budget_head || res.data.name);
                    })
                    .catch(() => { });
            }

            // Department — resolve raw ID to human-readable name for print
            const deptId = data.applicant_department;
            if (deptId) {
                fetch(`${FRAPPE_BASE_URL}/api/v2/document/Department_prornd/${encodeURIComponent(deptId)}`, { credentials: "include" })
                    .then(r => r.json())
                    .then(res => {
                        const name = res.data?.dept_name;
                        if (name) setDisplayData(prev => ({ ...prev, applicant_department: name }));
                    })
                    .catch(() => { });
            }

            // Applicant full name — applicant_name may store email; resolve from User
            const email = data.applicant_webmail || data.owner || "";
            if (email) {
                fetch(`${FRAPPE_BASE_URL}/api/method/frappe.client.get_value?doctype=User&filters=${encodeURIComponent(email)}&fieldname=full_name`, { credentials: "include" })
                    .then(r => r.json())
                    .then(res => {
                        const fullName = res.message?.full_name;
                        if (fullName) setResolvedApplicantName(fullName);
                    })
                    .catch(() => { });
            }

            // Project Title — project_code/project_no is the project number, NOT the Frappe doc name.
            // Must search by project_no filter, not fetch by document name.
            const projectRef = data.project_code || data.project_no;
            if (projectRef) {
                const resolveProjectTitle = async () => {
                    // 1. Check loaded link options for a label that differs from the raw ID
                    const opts = taLinkOptions[data.project_code ? 'project_code' : 'project_no']
                        || taLinkOptions['Project Registration']
                        || taLinkOptions['Project Proposal'] || [];
                    const fromOpts = (opts as any[]).find((o) => o.value === projectRef);
                    if (fromOpts?.label && fromOpts.label !== projectRef) {
                        setResolvedProjectTitle(fromOpts.label);
                        setDisplayData(prev => ({ ...prev, project_name: fromOpts.label }));
                        return;
                    }
                    // 2. Search Project Registration by project_no using POST (GET with encoded filters is unreliable)
                    try {
                        const postOpts = { method: "POST", headers: { "Content-Type": "application/json" }, credentials: "include" as RequestCredentials };
                        let res = await fetch(`${FRAPPE_BASE_URL}/api/method/frappe.client.get_list`, { ...postOpts, body: JSON.stringify({ doctype: "Project Registration", filters: { project_no: projectRef }, fields: ["project_title"], limit_page_length: 1 }) });
                        let json = await res.json();
                        let title = json?.message?.[0]?.project_title || "";
                        // 3. Fall back to Project Proposal
                        if (!title) {
                            res = await fetch(`${FRAPPE_BASE_URL}/api/method/frappe.client.get_list`, { ...postOpts, body: JSON.stringify({ doctype: "Project Proposal", filters: { project_no: projectRef }, fields: ["project_title"], limit_page_length: 1 }) });
                            json = await res.json();
                            title = json?.message?.[0]?.project_title || "";
                        }
                        if (title) {
                            setResolvedProjectTitle(title);
                            setDisplayData(prev => ({ ...prev, project_name: title }));
                        } else if (data.project_name) {
                            setResolvedProjectTitle(data.project_name);
                        }
                    } catch (err) {
                        if (data.project_name) setResolvedProjectTitle(data.project_name);
                    }
                };
                resolveProjectTitle();
            }
        }
    }, [data, doctype, taLinkOptions]);

    useEffect(() => {
        if (doctype !== "Disbursal of Honorarium" || !data) return;
        const postOpts = { method: "POST", headers: { "Content-Type": "application/json" }, credentials: "include" as RequestCredentials };

        // Project title — look up by project_no in Project Registration
        const projectRef = data.project_no;
        if (projectRef) {
            (async () => {
                try {
                    let res = await fetch(`${FRAPPE_BASE_URL}/api/method/frappe.client.get_list`, { ...postOpts, body: JSON.stringify({ doctype: "Project Registration", filters: { project_no: projectRef }, fields: ["project_title"], limit_page_length: 1 }) });
                    let json = await res.json();
                    let title = json?.message?.[0]?.project_title || "";
                    if (!title) {
                        res = await fetch(`${FRAPPE_BASE_URL}/api/method/frappe.client.get_list`, { ...postOpts, body: JSON.stringify({ doctype: "Project Proposal", filters: { project_no: projectRef }, fields: ["project_title"], limit_page_length: 1 }) });
                        json = await res.json();
                        title = json?.message?.[0]?.project_title || "";
                    }
                    if (title) setDisplayData(prev => ({ ...prev, project_name: title }));
                } catch { }
            })();
        }

        // Applicant full name — webmail_id holds the email
        const email = data.webmail_id || data.web_mail_id;
        if (email) {
            fetch(`${FRAPPE_BASE_URL}/api/method/frappe.client.get_value?doctype=User&filters=${encodeURIComponent(email)}&fieldname=full_name`, { credentials: "include" })
                .then(r => r.json())
                .then(res => {
                    const fullName = res.message?.full_name;
                    if (fullName) setDisplayData(prev => ({ ...prev, name_of_applicant: fullName }));
                })
                .catch(() => { });
        }
    }, [data, doctype]);

    const handlePrintDisbursalOfHonorarium = () => {
        if (!data) return;
        const html = generateDisbursalOfHonorariumHtml(
            resolveHonorariumPrintData(displayData, dohLinkOptions),
            activityData?.message || [],
        );
        const printWindow = window.open("", "_blank");
        if (printWindow) {
            printWindow.document.write(html);
            printWindow.document.close();
            setTimeout(() => { printWindow.print(); }, 500);
        }
    };

    const handlePrintTemporaryAdvance = () => {
        if (!data) return;
        const html = generateTemporaryAdvanceHtml(displayData, resolvedProjectTitle, resolvedAccountHead, resolvedApplicantName);
        const printWindow = window.open("", "_blank");
        if (printWindow) {
            printWindow.document.write(html);
            printWindow.document.close();
            setTimeout(() => {
                printWindow.print();
            }, 500);
        }
    };


    const { call: fetchTravelFields } = useFrappePostCall<{ message: { fields: FormField[]; link_options: any } }>(travelAPI.getFields);
    const { call: fetchAdvFields } = useFrappePostCall<{ message: { fields: FormField[]; link_options: any; child_table_meta?: any } }>(advanceSettlementAPI.getFields);
    const { call: fetchTaFields } = useFrappePostCall<{ message: { fields: FormField[]; link_options: any } }>(temporaryAdvanceAPI.getFields);
    const { call: fetchTadaFields } = useFrappePostCall<{ message: { fields: FormField[]; link_options: any; child_table_meta?: any } }>(tadaAPI.getFields);
    const { call: fetchRecFields } = useFrappePostCall<{ message: { fields: FormField[]; link_options: any; child_table_meta?: any } }>(recruitmentAdhocContractualAPI.getFields);
    const { call: fetchScrFields } = useFrappePostCall<{ message: { fields: FormField[]; link_options: any; child_table_meta?: any } }>(selectionCommitteeReportAPI.getFields);
    const { call: fetchDohFields } = useFrappePostCall<{ message: { fields: FormField[]; link_options: any; child_table_fields?: any } }>(disbursalOfHonorariumAPI.getFields);
    const { call: fetchTufFields } = useFrappePostCall<{ message: { link_options: Record<string, LinkOption[]> } }>(
        'rndopsapp.rndopsapp.doctype.top_up_fellowship.top_up_fellowship.get_top_up_fellowship_fields',
    );

    useEffect(() => {
        if (doctype === 'Disbursal of Consultancy' && name) navigate(`/disbursal-of-consultancy/${name}`, { replace: true });
        if (doctype === 'Travel' && name) navigate(`/travel/${name}`, { replace: true });
        if (doctype === 'Project Staff Extension' && name) {
            navigate(`/project-staff-extension?edit=${name}&fromRegistry=true`, { replace: true });
        }
        if (doctype === 'Project Staff Resignation' && name) {
            navigate(`/project-staff-resignation?edit=${name}&fromRegistry=true`, { replace: true });
        }
        if (doctype === 'Project Staff Details' && name) {
            navigate(`/project-staff-joining?docname=${name}&fromRegistry=true`, { replace: true });
        }
    }, [doctype, name]);

    useEffect(() => {
        if (doctype === 'Travel' && name) {
            setIsTravelLoading(true);
            fetchTravelFields({ doc_name: name }).then(res => {
                if (res?.message) { setTravelFields(res.message.fields || []); setTravelLinkOptions(res.message.link_options || {}); }
            }).finally(() => setIsTravelLoading(false));
        }
    }, [doctype, name]);

    useEffect(() => {
        if (doctype === 'Advance Settlement' && name) {
            setIsAdvLoading(true);
            fetchAdvFields({ doc_name: name }).then(res => {
                if (res?.message) {
                    const { fields: apiFields, link_options, child_table_meta } = res.message;
                    // Merge child_table_meta into Table fields as child_fields, same as AdvanceSettlementForm.tsx
                    const fieldsWithChildren = (apiFields || []).map((field: FormField) => {
                        if (field.fieldtype === 'Table' && field.fieldname && child_table_meta?.[field.fieldname]) {
                            const childFields = child_table_meta[field.fieldname].fields.map((cf: any) => ({
                                ...cf,
                                label: cf.label || cf.fieldname || '',
                            }));
                            return { ...field, child_fields: childFields };
                        }
                        return field;
                    });
                    setAdvFields(fieldsWithChildren);
                    setAdvLinkOptions(link_options || {});
                }
            }).finally(() => setIsAdvLoading(false));
        }
    }, [doctype, name]);

    useEffect(() => {
        if (doctype === 'Temporary Advance' && name) {
            setIsTaLoading(true);
            fetchTaFields({ doc_name: name }).then(res => {
                if (res?.message) { setTaFields(res.message.fields || []); setTaLinkOptions(res.message.link_options || {}); }
            }).finally(() => setIsTaLoading(false));
        }
    }, [doctype, name]);

    useEffect(() => {
        if (doctype === 'TA DA Settlement' && name) {
            setIsTadaLoading(true);
            fetchTadaFields({ doc_name: name }).then(res => {
                if (res?.message) { setTadaFields(res.message.fields || []); setTadaLinkOptions(res.message.link_options || {}); }
            }).finally(() => setIsTadaLoading(false));
        }
    }, [doctype, name]);

    useEffect(() => {
        if (doctype === 'Recruitment Adhoc Contractual' && name) {
            setIsRecLoading(true);
            fetchRecFields({ doc_name: name }).then(res => {
                if (res?.message) { setRecFields(res.message.fields || []); setRecLinkOptions(res.message.link_options || {}); }
            }).finally(() => setIsRecLoading(false));
        }
    }, [doctype, name]);

    useEffect(() => {
        if (doctype === 'Top Up Fellowship' && name) {
            fetchTufFields({ doc_name: name }).then(res => {
                if (res?.message) setTufLinkOptions(res.message.link_options || {});
            }).catch(() => { });
        }
    }, [doctype, name]);

    useEffect(() => {
        if (doctype === 'Selection Committee Report' && name) {
            setIsScrLoading(true);
            fetchScrFields({ doc_name: name }).then(res => {
                if (res?.message) { setScrFields(res.message.fields || []); setScrLinkOptions(res.message.link_options || {}); }
            }).finally(() => setIsScrLoading(false));
        }
    }, [doctype, name]);

    useEffect(() => {
        if (doctype === 'Disbursal of Honorarium' && name) {
            setIsDohLoading(true);

            const postList = (doctype: string, fields: string[]) =>
                fetch(`${FRAPPE_BASE_URL}/api/method/frappe.client.get_list`, {
                    method: 'POST', credentials: 'include',
                    headers: { 'Content-Type': 'application/json', 'X-Frappe-CSRF-Token': (window as any).csrf_token || '' },
                    body: JSON.stringify({ doctype, fields, limit_page_length: 0 }),
                }).then(r => r.json()).catch(() => null);

            Promise.all([
                fetchDohFields({ doc_name: name }),
                postList('Budget Head', ['name', 'budget_head']),
                postList('Department_prornd', ['name', 'dept_name']),
            ]).then(([fieldsRes, bhRes, deptRes]) => {
                if (fieldsRes?.message) {
                    const { fields: apiFields, link_options, child_table_fields } = fieldsRes.message;
                    const enhanced = (apiFields || []).map((f: FormField) => {
                        if (f.fieldtype === 'Table' && child_table_fields?.[f.fieldname]) {
                            return { ...f, child_fields: child_table_fields[f.fieldname] };
                        }
                        return f;
                    });
                    setDohFields(enhanced);

                    const merged: Record<string, LinkOption[]> = { ...(link_options || {}) };

                    if (bhRes?.message) {
                        const bhOpts: LinkOption[] = bhRes.message.map((h: any) => ({ value: h.name, label: h.budget_head || h.name }));
                        merged['account_head'] = bhOpts;
                        merged['Budget Head'] = bhOpts;
                    }
                    if (deptRes?.message) {
                        const deptOpts: LinkOption[] = deptRes.message.map((d: any) => ({ value: d.name, label: d.dept_name || d.name }));
                        merged['applicant_department'] = deptOpts;
                        merged['department_for'] = deptOpts;
                        merged['department'] = deptOpts;
                        merged['Department_prornd'] = deptOpts;
                    }
                    setDohLinkOptions(merged);
                }
            }).finally(() => setIsDohLoading(false));
        }
    }, [doctype, name]);

    if (isLoading) return (
        <div className="psd-root flex items-center justify-center min-h-screen">
            <div className="psd-card flex flex-col items-center gap-3 !rounded-xl px-6 py-4">
                <div className="psd-loadbar w-40" />
                <span className="text-sm font-semibold text-[var(--psd-body)]">Loading…</span>
            </div>
        </div>
    );

    if (doctype === 'Project Registration') return (
        <ProjectDetailsView projectName={name} backUrl="/task-registry" backLabel="Back to Registry" />
    );

    if (error || !data) return (
        <div className="flex flex-col h-screen items-center justify-center bg-[#FAFAF9] dark:bg-[#18181B] p-4">
            <div className="bg-white dark:bg-[#27272A] border border-[#E4E4E7] dark:border-[#3F3F46] p-8 rounded-2xl shadow-sm max-w-lg w-full text-center">
                <div className="text-red-500 font-extrabold text-xl mb-2">Document Not Found</div>
                <p className="text-[#71717A] dark:text-[#A1A1AA] text-sm mb-4">{doctype} · {name}</p>
                <button onClick={() => navigate(-1)}
                    className="px-4 py-2 rounded-lg text-sm font-semibold border border-[#E4E4E7] dark:border-[#3F3F46] bg-white dark:bg-transparent text-[#3F3F46] dark:text-[#E4E4E7] hover:bg-zinc-50 dark:hover:bg-zinc-800">
                    Go Back
                </button>
            </div>
        </div>
    );

    const readOnlyRendererProps = {
        onChange: () => { }, onFileChange: () => { }, onTableRowChange: () => { },
        onTableFileChange: () => { }, onAddTableRow: () => { }, onDeleteTableRow: () => { },
        readOnly: true,
    };

    const renderContent = () => {
        if (doctype === 'Fund Sanction') return (
            <FundSanctionView
                data={data}
                docname={name!}
                canEdit={canEditFsFiles}
                onRefresh={() => mutate()}
            />
        );

        if (doctype === 'Direct Purchase') return <DirectPurchaseTabView data={data} docName={name!} />;

        if (doctype === 'Selection Committee Report') {
            if (isScrLoading) return <Spinner />;
            if (scrFields.length > 0) return (
                <RegistryPanel title="Selection Committee Report">
                    <DynamicFormRenderer fields={scrFields} formData={data} linkOptions={scrLinkOptions} {...readOnlyRendererProps} />
                </RegistryPanel>
            );
        }

        if (doctype === 'Travel') {
            if (isTravelLoading) return <Spinner />;
            if (travelFields.length > 0) return (
                <RegistryPanel title="Travel">
                    <TravelApplicantSummary className="mb-6"
                        webmail={data?.webmail_id_travel} fullName={data?.applicant_name_travel}
                        department={data?.department_travel} designation={data?.designation_travel}
                        projectNo={data?.travel_project_number} />
                    <DynamicFormRenderer fields={travelFields} formData={displayData} linkOptions={travelLinkOptions} {...readOnlyRendererProps} />
                </RegistryPanel>
            );
        }

        if (doctype === 'Advance Settlement') {
            if (isAdvLoading) return <Spinner />;
            if (advFields.length > 0) return (
                <RegistryFormView
                    kicker="Advance Settlement"
                    name={String(displayData?.name || name)}
                    workflowState={displayData?.workflow_state}
                    fields={advFields}
                    values={displayData}
                    linkOptions={advLinkOptions}
                    icon={<WalletIcon />}
                    kpis={[
                        { icon: <WalletIcon />, k: 'Total Settlement', v: displayData?.total_amount ? `₹ ${Number(displayData.total_amount).toLocaleString('en-IN')}` : '' },
                        { icon: <BriefcaseIcon />, k: 'Project', v: displayData?.project_code },
                        { icon: <FileTextIcon />, k: 'Temporary Advance Ref', v: displayData?.temporary_advance_application },
                    ]}
                />
            );
        }

        if (doctype === 'Temporary Advance') {
            if (isTaLoading) return <Spinner />;
            if (taFields.length > 0) return (
                <RegistryPanel title="Temporary Advance">
                    <DynamicFormRenderer fields={taFields.filter(f => f.fieldname !== 'applying_for_select')} formData={displayData} linkOptions={taLinkOptions} {...readOnlyRendererProps} />
                </RegistryPanel>
            );
        }

        if (doctype === 'TA DA Settlement') {
            if (isTadaLoading) return <Spinner />;
            if (tadaFields.length > 0) return (
                <RegistryPanel title="TA DA Settlement">
                    <DynamicFormRenderer fields={tadaFields} formData={displayData} linkOptions={tadaLinkOptions} {...readOnlyRendererProps} />
                </RegistryPanel>
            );
        }

        if (doctype === 'Recruitment Adhoc Contractual') {
            if (isRecLoading) return <Spinner />;
            if (recFields.length > 0) return (
                <RegistryPanel title="Recruitment Adhoc Contractual">
                    <DynamicFormRenderer fields={recFields} formData={displayData} linkOptions={recLinkOptions} {...readOnlyRendererProps} />
                </RegistryPanel>
            );
        }

        if (doctype === 'Disbursal of Honorarium') {
            if (isDohLoading) return <Spinner />;
            if (dohFields.length > 0) return (
                <RegistryFormView
                    kicker="Disbursal of Honorarium"
                    name={String(displayData?.name || name)}
                    workflowState={displayData?.workflow_state}
                    fields={dohFields}
                    values={displayData}
                    linkOptions={dohLinkOptions}
                    icon={<WalletIcon />}
                    onPrint={handlePrintDisbursalOfHonorarium}
                />
            );
        }

        if (doctype === 'Indent Cum Sanction Sheet') return <IcssRegistryView data={displayData} />;

        return (
            <div className="psd-card overflow-hidden !rounded-xl">
                <div className="border-b border-l-[3px] border-b-[var(--psd-border)] border-l-[var(--psd-accent)] bg-[var(--psd-bg)] px-4 py-2">
                    <h3 className="text-[12px] font-bold tracking-wide text-[var(--psd-heading)] uppercase">{doctype}</h3>
                </div>
                <div className="p-3">
                    <GenericDocViewer data={displayData} doctype={doctype} />
                </div>
            </div>
        );
    };

    return (
        <div className="psd-root min-h-screen font-sans overflow-x-hidden">

            <main className="transition-all duration-300 ease-in-out px-0 py-0 overflow-x-hidden space-y-2.5">
                <header className="psd-hero relative flex flex-col gap-2 overflow-hidden rounded-lg border-[2.5px] border-transparent [background:linear-gradient(var(--psd-surface),var(--psd-surface))_padding-box,linear-gradient(135deg,#6842D9,#4775E8,#0DA875,#F59E0B,#F47721)_border-box] px-3 py-2">
                    <div className="relative z-10 flex flex-wrap items-center justify-between gap-3">
                        <div className="flex min-w-0 items-center gap-2.5">
                            <button
                                type="button"
                                onClick={() => {
                                    if ((window.history.state?.idx ?? 0) > 0) navigate(-1);
                                    else navigate('/task-registry');
                                }}
                                title="Go Back"
                                aria-label="Go Back"
                                className="psd-focus grid size-8 shrink-0 place-items-center rounded-lg border border-[var(--psd-border)] bg-[var(--psd-surface)] text-[var(--psd-body)] transition-colors hover:border-[var(--psd-primary)] hover:text-[var(--psd-primary)]"
                            >
                                <ArrowLeftIcon className="h-4 w-4" />
                            </button>
                            <div className="grid size-[30px] shrink-0 place-items-center rounded-lg bg-gradient-to-br from-[#6842D9] to-[#4775E8] text-white shadow-sm">
                                <FileTextIcon className="size-4" strokeWidth={1.8} />
                            </div>
                            <div className="min-w-0">
                                <div className="flex flex-wrap items-center gap-2">
                                    <span className="text-[10px] font-bold uppercase leading-none tracking-[0.16em] text-[var(--psd-body)]">Task Registry</span>
                                    {data?.workflow_state && (
                                        <span className="inline-flex items-center rounded-full border border-[var(--psd-border)] bg-[var(--psd-bg)] px-2.5 py-0.5 text-[10px] font-bold text-[var(--psd-heading)]">{data.workflow_state}</span>
                                    )}
                                </div>
                                <h1 className="mt-0.5 break-all font-mono text-[16px] font-bold leading-tight tracking-[-0.01em] text-[var(--psd-heading)]">{name || ''}</h1>
                            </div>
                        </div>
                        {(data?.project_name || data?.project_no) && (
                            <span className="hidden max-w-md truncate text-xs text-[var(--psd-body)] md:block" title={String(data?.project_name || data?.project_no)}>
                                {data?.project_name || data?.project_no}
                            </span>
                        )}
                    </div>
                    <div className="relative z-10">
                    <div className="flex flex-col md:flex-row md:items-center justify-between w-full gap-4">
                        {/* Meta strip */}
                        <div className="flex flex-wrap gap-x-5 gap-y-1 text-[11px] text-[var(--psd-body)]">
                            <span><span className="font-extrabold uppercase tracking-wider">Type</span> &nbsp;{doctype}</span>
                            <span><span className="font-extrabold uppercase tracking-wider">Owner</span> &nbsp;{data?.owner || '—'}</span>
                            {data?.modified && (
                                <span>
                                    <span className="font-extrabold uppercase tracking-wider">Modified</span>
                                    &nbsp;{new Date(data.modified).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' })}
                                </span>
                            )}
                        </div>
                        <div className="flex items-center gap-3 flex-wrap">
                            {doctype !== 'Project Registration' && data && !isProjectStaffViewer && (
                                <button
                                    onClick={async () => {
                                        const mapping = DOCTYPE_PR_LINKS[doctype];
                                        if (!mapping) return;

                                        // Try primary first, then fallback — a mapping like Fund Sanction's
                                        // (primary: direct_type, fallback: pr_name) previously only ever
                                        // checked primary, so its fallback pr_name field was never read and
                                        // the button silently no-opped for every such doctype.
                                        const tryDirectName = (s: PRLinkStrategy): string | null => {
                                            if (s.type === 'self') return name || null;
                                            if (s.type === 'pr_name') return data[s.field] || null;
                                            return null;
                                        };
                                        const directName = tryDirectName(mapping.primary) ?? (mapping.fallback ? tryDirectName(mapping.fallback) : null);
                                        if (directName) { setPrPreviewName(directName); return; }

                                        const noField = mapping.primary.type === 'pr_project_no' ? mapping.primary.field
                                            : mapping.fallback?.type === 'pr_project_no' ? mapping.fallback.field
                                                : null;
                                        const projectNo = noField ? data[noField] : null;
                                        if (!projectNo) return;
                                        setPrPreviewLoading(true);
                                        try {
                                            const params = new URLSearchParams({
                                                filters: JSON.stringify([['project_no', '=', projectNo]]),
                                                fields: JSON.stringify(['name']),
                                                limit: '1',
                                            });
                                            const res = await fetch(`${FRAPPE_BASE_URL}/api/resource/Project%20Registration?${params}`, { credentials: 'include' }).then(r => r.json());
                                            const prName = (res?.data ?? res?.message ?? [])[0]?.name;
                                            if (prName) setPrPreviewName(prName);
                                        } finally {
                                            setPrPreviewLoading(false);
                                        }
                                    }}
                                    disabled={prPreviewLoading}
                                    className="inline-flex items-center gap-1.5 h-9 px-3 text-xs font-bold uppercase tracking-wide rounded-lg border border-[#E4E4E7] dark:border-[#3F3F46] bg-[#FAFAF9] dark:bg-zinc-800 text-zinc-600 dark:text-zinc-300 hover:border-[#D97757] hover:text-[#D97757] shadow-sm transition-all disabled:opacity-60"
                                >
                                    <FolderOpenIcon className="h-3.5 w-3.5" />
                                    {prPreviewLoading ? 'Loading…' : 'View Project'}
                                </button>
                            )}
                            {doctype === 'Temporary Advance' && isStaffRnD && (
                                <button
                                    onClick={handlePrintTemporaryAdvance}
                                    className="inline-flex items-center justify-center gap-2 h-9 px-4 text-xs font-bold uppercase tracking-wide rounded-lg border border-zinc-200 dark:border-zinc-700 bg-[#FAFAF9] dark:bg-zinc-800 text-zinc-700 dark:text-zinc-200 hover:bg-[#EFF6FF] dark:hover:bg-[#2563EB]/10 hover:border-[#2563EB]/40 shadow-sm transition-all"
                                    title="Print Temporary Advance"
                                >
                                    <Printer className="h-4 w-4 text-[#2563EB] dark:text-[#60A5FA]" />
                                    Print
                                </button>
                            )}
                            {doctype === 'Recruitment Adhoc Contractual' && name && (
                                <button
                                    onClick={() => {
                                        setIsRecPrintOpen(true);
                                        fetchActivityLogHtml('Recruitment Adhoc Contractual', name).then(setRecActivityHtml);
                                    }}
                                    className="inline-flex items-center justify-center gap-2 h-9 px-4 text-xs font-bold uppercase tracking-wide rounded-lg border border-zinc-200 dark:border-zinc-700 bg-[#FAFAF9] dark:bg-zinc-800 text-zinc-700 dark:text-zinc-200 hover:bg-[#EFF6FF] dark:hover:bg-[#2563EB]/10 hover:border-[#2563EB]/40 shadow-sm transition-all"
                                    title="Print Recruitment Adhoc Contractual"
                                >
                                    <Printer className="h-4 w-4 text-[#2563EB] dark:text-[#60A5FA]" />
                                    Print
                                </button>
                            )}
                            {doctype === 'Top Up Fellowship' && isStaffRnD && (
                                <button
                                    onClick={() => setIsTufPrintOpen(true)}
                                    className="inline-flex items-center justify-center gap-2 h-9 px-4 text-xs font-bold uppercase tracking-wide rounded-lg border border-zinc-200 dark:border-zinc-700 bg-[#FAFAF9] dark:bg-zinc-800 text-zinc-700 dark:text-zinc-200 hover:bg-[#EFF6FF] dark:hover:bg-[#2563EB]/10 hover:border-[#2563EB]/40 shadow-sm transition-all"
                                    title="Print Top Up Fellowship"
                                >
                                    <Printer className="h-4 w-4 text-[#2563EB] dark:text-[#60A5FA]" />
                                    Print
                                </button>
                            )}
                            {doctype === "Cancellation Request" && data?.reference_doctype && data?.reference_name && (
                                <button
                                    onClick={() => {
                                        const route = getOriginalApplicationRoute(
                                            data.reference_doctype,
                                            data.reference_name,
                                        );
                                        if (route) navigate(route);
                                    }}
                                    className="inline-flex items-center gap-1.5 px-2.5 py-1.5 h-fit rounded-md text-xs font-medium border border-[#E4E4E7] bg-[#FAFAF9] text-[#71717A] transition-colors hover:border-[#D97757]/30 hover:bg-[#D97757]/10 hover:text-[#D97757] dark:border-[#3F3F46] dark:bg-[#18181B]"
                                >
                                    <ExternalLinkIcon className="w-3.5 h-3.5" />
                                    View Original Application
                                </button>
                            )}
                        </div>
                    </div>
                    </div>
                </header>

                {doctype === "Cancellation Request" ? (
                    <div className="grid grid-cols-1 lg:grid-cols-4 gap-3">
                        <div className="lg:col-span-3 space-y-3">
                            {renderContent()}
                        </div>
                        <div className="lg:col-span-1 space-y-3">
                            <div className="sticky top-6 space-y-3">
                                <OriginalCommitmentSidebar
                                    refName={data?.reference_name}
                                    refDoctype={data?.reference_doctype}
                                />
                            </div>
                        </div>
                    </div>
                ) : (
                    <div className="space-y-3">
                        {renderContent()}
                    </div>
                )}
            </main>

            {name && doctype && (
                <FloatingActivityLogButton doctype={doctype} docname={name} />
            )}

            {prPreviewName && (
                <ProjectPreviewModal
                    projectName={prPreviewName}
                    onClose={() => setPrPreviewName(null)}
                />
            )}

            {doctype === 'Recruitment Adhoc Contractual' && (
                <P11PrintModal
                    title="Recruitment Adhoc Contractual Preview"
                    isOpen={isRecPrintOpen}
                    onClose={() => setIsRecPrintOpen(false)}
                    docName={name || ""}
                    htmlContent={
                        isRecPrintOpen
                            ? generateRecruitmentAdhocContractualHtml(displayData, recFields, recLinkOptions, recActivityHtml)
                            : ""
                    }
                />
            )}

            {doctype === 'Top Up Fellowship' && (
                <>
                    <div style={{ display: "none" }} ref={tufActivityLogContainerRef}>
                        {name && (
                            <ActivityLog
                                doctype="Top Up Fellowship"
                                docname={name}
                                fallbackOwner={displayData?.owner}
                                fallbackCreation={displayData?.creation}
                            />
                        )}
                    </div>

                    <P11PrintModal
                        title="Top Up Fellowship"
                        isOpen={isTufPrintOpen}
                        onClose={() => setIsTufPrintOpen(false)}
                        docName={name || ""}
                        htmlContent={
                            isTufPrintOpen ? generateTopUpFellowshipHtml(
                                resolveTopUpFellowshipPrintData(displayData, tufLinkOptions),
                                activityData?.message || [],
                                [],
                                tufActivityLogContainerRef.current
                            ) : ""
                        }
                    />
                </>
            )}
        </div>
    );
};

export default TaskRegistryDetails;
