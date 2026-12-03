
import { safeStorage } from "@/lib/safeStorage";
import { FRAPPE_BASE_URL } from "@/utils/frappeUrl";
import React, { useState, useEffect, useCallback, useMemo, useRef } from "react";
import { useNavigate } from "react-router-dom";
import { createPortal } from "react-dom";
import { useFrappePostCall, useFrappeAuth } from "frappe-react-sdk";
import { cn } from "@/lib/utils";
import { CharLimitAlert } from "@/components/CharLimitAlert";
import { FIELD_CHAR_LIMITS } from "@/utils/fieldLimits";
import {
    ArrowLeft, Loader2, Search, Download, RefreshCw,
    User, IndianRupee, AlertCircle, ChevronUp, ChevronDown,
    Printer, Eye, Calendar, Building2, UserCheck, X,
    ChevronRight, Briefcase, Edit3, RotateCcw,
    TrendingDown, CalendarClock, Lock, Unlock, ExternalLink,
    FolderKanban, Tags, CheckCircle2, Clock, XCircle, Info, LogOut, TimerOff
} from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";
import { DepartmentName } from "@/components/DepartmentName";
import { SalaryHistoryModal } from "@/components/SalaryHistoryModal";
import { useUserRoles } from "@/components/UserRole";
import { HScrollArea } from "@/components/HScrollArea";
import { isConsultancyToResearchProject } from "@/constants/consultancyToResearchProjects";

// ─── Types ───────────────────────────────────────────────────────────────────

interface StaffRecord {
    docName: string;
    employee_id: string;
    first_name: string;
    email_id: string;
    department: string;
    designation: string;
    joining_date: string;
    /** Start of the unbroken service block that ends at term_completion_date. Earlier tenure rows that run
     *  straight into the current extension are merged in, so the first part of the month is still paid. */
    service_start_date?: string;
    term_completion_date: string;
    basic_salary: number;
    hra: number;
    hra_percent: number;
    medical_allowance: number;
    hostel: number;
    workflow_state: string;
    project_no?: string;
    bank_account_number?: string;
    ifsc_code?: string;
    ps_hostel?: string | number;
}

interface SalaryGapRange {
    from: string;
    to: string;
    days: number;
}

interface TenureSummary {
    total_months_worked: number;
    total_gap_days: number;
    gap_ranges: SalaryGapRange[];
}

interface SalaryGap {
    has_gap: true;
    gap_days: number;
    gap_ranges: SalaryGapRange[];
    total_days_in_month: number;
    payable_days: number;
    prorated_basic_salary: number;
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type BuildCommitResult = { ok: true; commit: any } | { ok: false; reason: string };

interface PaymentOutcome {
    employeeId: string;
    name: string;
    status: "success" | "error" | "skipped";
    message: string;
}

interface EditableInputs {
    basic: number;
    ta: number;
    otherDeduction: number;
    arrear: number;
    medicalDeduction: number;
    hraDeduction: number;
    idCardCharge: number;
    electricityBill: number;
    // Manual P-Tax; undefined means the Assam slab amount is used
    pTax?: number;
    comment: string;
    remarks: string;
}

const MONTHS = [
    { label: "January", value: 0 },
    { label: "February", value: 1 },
    { label: "March", value: 2 },
    { label: "April", value: 3 },
    { label: "May", value: 4 },
    { label: "June", value: 5 },
    { label: "July", value: 6 },
    { label: "August", value: 7 },
    { label: "September", value: 8 },
    { label: "October", value: 9 },
    { label: "November", value: 10 },
    { label: "December", value: 11 },
];

const getYearOptions = () => {
    const currentYear = new Date().getFullYear();
    return Array.from({ length: 5 }, (_, index) => currentYear - 2 + index);
};

const YEARS = getYearOptions();

// ─── Helpers ──────────────────────────────────────────────────────────────────

const fmt = (n: number) =>
    new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 0, minimumFractionDigits: 0 }).format(Math.round(n));

const fmtDate = (d: string) => {
    if (!d) return "—";
    try { return new Date(d).toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" }); }
    catch { return d; }
};

/** Calculate days in selected month and year. */
const getDaysInMonth = (year: number, month: number): number => {
    return new Date(year, month + 1, 0).getDate();
};

/** Calculate working days dynamically based on joining date, term completion, and selected month/year. */
/** Start of the continuous service block containing the latest tenure row. Tenure rows that touch or overlap
 *  (next joining within a day of the previous term end) belong to the same block; a real gap starts a new one. */
const continuousServiceStart = (tenures: { start: string; end: string }[]): string | undefined => {
    const rows = tenures
        .filter(t => t.start && !isNaN(new Date(t.start).getTime()))
        .sort((a, b) => new Date(a.start).getTime() - new Date(b.start).getTime());
    if (rows.length === 0) return undefined;
    const DAY = 86400000;
    let blockStart = rows[0].start;
    let blockEnd = rows[0].end ? new Date(rows[0].end).getTime() : Infinity;
    for (let i = 1; i < rows.length; i++) {
        const st = new Date(rows[i].start).getTime();
        if (st - blockEnd > DAY) blockStart = rows[i].start; // real gap: a new block begins
        blockEnd = Math.max(blockEnd, rows[i].end ? new Date(rows[i].end).getTime() : Infinity);
    }
    return blockStart;
};

const calcWorkingDaysForPeriod = (joiningDate: string, termCompletionDate: string, year: number, month: number): number => {
    const monthStart = new Date(year, month, 1);
    const monthEnd = new Date(year, month + 1, 0);
    const daysInMonth = monthEnd.getDate();

    if (!joiningDate) return daysInMonth;

    try {
        const jd = new Date(joiningDate);
        jd.setHours(0, 0, 0, 0);

        // If joining date is after the end of this month, 0 working days
        if (jd.getTime() > monthEnd.getTime()) {
            return 0;
        }

        // Determine effective start date in this month
        let start = monthStart.getTime();
        if (jd.getFullYear() === year && jd.getMonth() === month) {
            start = jd.getTime();
        }

        // Determine effective end date in this month
        let end = monthEnd.getTime();
        if (termCompletionDate) {
            const tcd = new Date(termCompletionDate);
            tcd.setHours(0, 0, 0, 0);
            if (tcd.getTime() < monthStart.getTime()) {
                return 0;
            }
            if (tcd.getFullYear() === year && tcd.getMonth() === month) {
                end = tcd.getTime();
            }
        }

        if (end < start) return 0;

        const diffMs = end - start;
        const diffDays = Math.round(diffMs / (1000 * 60 * 60 * 24)) + 1;
        return Math.min(diffDays, daysInMonth);
    } catch {
        return daysInMonth;
    }
};

/** Whole months + leftover days worked between joining and term-completion (or today, if still active). */
const calcMonthsWorked = (joiningDate: string, termCompletionDate: string): { months: number; days: number } | null => {
    if (!joiningDate) return null;
    const start = new Date(joiningDate);
    // Work done so far: never count past today, even when the term runs further
    const today = new Date();
    const term = termCompletionDate ? new Date(termCompletionDate) : today;
    const end = term < today ? term : today;
    if (isNaN(start.getTime()) || isNaN(end.getTime()) || end < start) return null;
    let months = (end.getFullYear() - start.getFullYear()) * 12 + (end.getMonth() - start.getMonth());
    let days = end.getDate() - start.getDate();
    if (days < 0) {
        months -= 1;
        const daysInPrevMonth = new Date(end.getFullYear(), end.getMonth(), 0).getDate();
        days += daysInPrevMonth;
    }
    if (months < 0) return null;
    return { months, days };
};

/** Pro-rata basic amount = round((basic / daysInMonth) * workingDays) */
const calcProRataBasic = (basic: number, workingDays: number, daysInMonth: number): number => {
    return Math.round((basic / daysInMonth) * workingDays);
};

/** HRA recalculated off the (possibly overridden) basic salary, using the same
 *  percent-vs-flat-fraction interpretation of ps_hra as mapRow's initial hraAmount. */
const calcHRAFromBasic = (hraPercent: number, basic: number): number => {
    const factor = hraPercent > 1 ? hraPercent / 100 : hraPercent > 0 ? hraPercent : 0;
    return Math.round(basic * factor);
};

/** Professional Tax (P-Tax) based on the month's actual (pro-rated) Gross pay.
 *  Assam Professional Tax slabs:
 *  Up to ₹15,000       → ₹0
 *  ₹15,001 – ₹25,000   → ₹180
 *  Above ₹25,000       → ₹208
 */
// Assam Professional Tax slabs, effective 15-10-2014
const calcPTax = (grossPay: number): number => {
    if (grossPay <= 15000) return 0;
    if (grossPay <= 25000) return 180;
    return 208;
};

/** P-Tax for a row: the manually entered amount when set, otherwise the slab amount. */
const ptaxOf = (inputs: { pTax?: number }, grossPay: number): number => inputs.pTax ?? calcPTax(grossPay);

/** Convert number to words in Indian Numbering System (INR) */
const numToWords = (num: number): string => {
    const a = [
        "", "One", "Two", "Three", "Four", "Five", "Six", "Seven", "Eight", "Nine", "Ten",
        "Eleven", "Twelve", "Thirteen", "Fourteen", "Fifteen", "Sixteen", "Seventeen", "Eighteen", "Nineteen"
    ];
    const b = ["", "", "Twenty", "Thirty", "Forty", "Fifty", "Sixty", "Seventy", "Eighty", "Ninety"];

    if (num === 0) return "Zero";
    let n = Math.floor(num);

    const helper = (val: number): string => {
        let str = "";
        if (val >= 100) {
            str += a[Math.floor(val / 100)] + " Hundred ";
            val %= 100;
        }
        if (val >= 20) {
            str += b[Math.floor(val / 10)] + " ";
            val %= 10;
        }
        if (val > 0) {
            str += a[val] + " ";
        }
        return str.trim();
    };

    let words = "";

    // Crore
    if (n >= 10000000) {
        words += helper(Math.floor(n / 10000000)) + " Crore ";
        n %= 10000000;
    }
    // Lakh
    if (n >= 100000) {
        words += helper(Math.floor(n / 100000)) + " Lakh ";
        n %= 100000;
    }
    // Thousand
    if (n >= 1000) {
        words += helper(Math.floor(n / 1000)) + " Thousand ";
        n %= 1000;
    }
    // Remaining
    if (n > 0) {
        words += helper(n);
    }

    return words.trim() + " Rupees Only";
};

// Map raw Frappe row → StaffRecord using exact ps_* field names
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const getHRADeduction = (r: StaffRecord, proRataHRA: number): number => {
    if (!r.ps_hostel) return 0;
    const raw = String(r.ps_hostel).trim().toLowerCase();
    if (raw === "0" || raw === "no" || raw === "false" || raw === "") return 0;
    return proRataHRA;
};

const mapRow = (row: any): StaffRecord => {
    const basic = Math.round(parseFloat(row.ps_basic_salary || 0) || 0);

    // HRA is stored as a percentage string e.g. "20%" — calculate amount
    const hraRaw = String(row.ps_hra || "0").replace("%", "").trim();
    const hraPercent = parseFloat(hraRaw) || 0;
    const hraAmount = Math.round(hraPercent > 1 ? (basic * hraPercent) / 100 : hraPercent > 0 ? basic * hraPercent : 0);

    // Medical Allowance: "yes"/"no" or numeric
    const maRaw = String(row.ps_ma || "").toLowerCase();
    const maAmount = maRaw === "yes" || maRaw === "1" || maRaw === "true"
        ? 1250
        : Math.round(parseFloat(row.ps_ma || "0") > 0 ? parseFloat(row.ps_ma) : 0);

    // Hostel: "yes"/"no" or numeric
    const hostelRaw = String(row.ps_hostel || "").toLowerCase();
    const hostelAmount = hostelRaw === "yes" || hostelRaw === "1" || hostelRaw === "true"
        ? Math.round(parseFloat(row.ps_hostel_amount || "0") || 0)
        : Math.round(parseFloat(row.ps_hostel || "0") > 0 ? parseFloat(row.ps_hostel) : 0);

    // Full name from parts
    const nameParts = [row.ps_first_name, row.ps_middle_name, row.ps_last_name]
        .map(p => (p && p !== "null" ? String(p).trim() : ""))
        .filter(Boolean);
    const fullName = nameParts.join(" ") || "—";

    return {
        docName: row.name || "",
        employee_id: row.ps_emp_id || row.name || "—",
        first_name: fullName,
        email_id: row.erp_mail || row.ps_email_id || "—",
        department: row.ps_department || "—",
        designation: row.ps_designation || "—",
        joining_date: row.ps_joining_date || "",
        term_completion_date: row.ps_term_completion_date || "",
        basic_salary: basic,
        hra: hraAmount,
        hra_percent: hraPercent,
        medical_allowance: maAmount,
        hostel: hostelAmount,
        workflow_state: row.workflow_state || "Approved",
        project_no: (row.project_no ? String(row.project_no).trim() : "") || "—",
        bank_account_number: row.bank_account_number || "—",
        ifsc_code: row.ifsc_code || "—",
        ps_hostel: row.ps_hostel !== undefined ? row.ps_hostel : "",
    };
};

type SortKey = keyof StaffRecord;

// Staff who have worked more than this many months need a fresh appointment before salary can continue
const MAX_SERVICE_MONTHS = 33;

// Students (project fellows) are paid through the same register but have no service-limit expiry
const isStudentStaff = (r: { designation?: string }) => /fellow/i.test(r.designation || "");

interface ResignationInfo {
    resignation?: string;
    state?: string;
    resignation_date?: string;
    last_working_date?: string;
    completed?: boolean;
}

// Bucket for projects with no scheme number set on their Project Registration
const PHYSICAL_SCHEME_LABEL = "Physical";

// ─── Component ────────────────────────────────────────────────────────────────

interface SalaryModuleProps {
    /** Rendered at /salary-module/register without the app sidebar/navbar. */
    fullPage?: boolean;
}

const SalaryModule: React.FC<SalaryModuleProps> = ({ fullPage = false }) => {
    const navigate = useNavigate();
    const { currentUser } = useFrappeAuth();
    const { roles } = useUserRoles(currentUser || null);
    const canViewAllStaff = roles?.includes("staff, RnD") ?? false;

    const [records, setRecords] = useState<StaffRecord[]>([]);
    const [isLoading, setIsLoading] = useState(true);
    const [error, setError] = useState<string | null>(null);
    const [search, setSearch] = useState("");
    const [sortKey, setSortKey] = useState<SortKey>("department");
    const [sortDir, setSortDir] = useState<"asc" | "desc">("asc");

    // Dynamic Period State
    const now = new Date();
    const [selectedMonth, setSelectedMonth] = useState<number>(now.getMonth());
    const [selectedYear, setSelectedYear] = useState<number>(now.getFullYear());

    // Filter states
    const [deptFilter, setDeptFilter] = useState<string>("All");
    const [desigFilter, setDesigFilter] = useState<string>("All");
    const [projectFilter, setProjectFilter] = useState<string>("All");
    const [convertedOnly, setConvertedOnly] = useState(false);
    const [schemeFilter, setSchemeFilter] = useState<string>("All");
    // Primary staff-type tab — Research vs Consultancy staff are shown in entirely separate tabs
    // rather than an optional filter, so the two payrolls can never bleed into each other.
    const [staffTypeTab, setStaffTypeTab] = useState<"Research" | "Consultancy">("Research");
    const [departmentLabels, setDepartmentLabels] = useState<Record<string, string>>({});
    const [schemeMap, setSchemeMap] = useState<Record<string, string>>({});
    const [projectTypeMap, setProjectTypeMap] = useState<Record<string, string>>();
    const [schemeNumberMap, setSchemeNumberMap] = useState<Record<string, string>>({});
    const [tenureSummaryMap, setTenureSummaryMap] = useState<Record<string, TenureSummary>>({});

    // Pay slip modal state
    const [selectedSlipRecord, setSelectedSlipRecord] = useState<StaffRecord | null>(null);
    // Employee whose full salary history (get_salary_history) is open in the modal
    const [historyFor, setHistoryFor] = useState<{ id: string; name: string } | null>(null);

    const [loadingEmpId, setLoadingEmpId] = useState<string | null>(null);

    // ─── Checkbox Selection & Scheme-wise BMR Modal ───────────────────────
    const [selectedEmpIds, setSelectedEmpIds] = useState<Set<string>>(new Set());
    const [bmrModalOpen, setBmrModalOpen] = useState(false);
    const [bmrInput, setBmrInput] = useState("");
    const [bmrSubmitting, setBmrSubmitting] = useState(false);
    const [bmrError, setBmrError] = useState<string | null>(null);
    // Stores the pre-built commit payloads for all selected staff, keyed by employee_id
    const [pendingBulkCommits, setPendingBulkCommits] = useState<Record<string, any>>({});
    // Stores the selected records for immediate UI display (calculated from table data)
    const [selectedBulkRecords, setSelectedBulkRecords] = useState<StaffRecord[]>([]);
    // Employees that couldn't even get a commit built (already staged, no commit found, backend error) —
    // carried forward and merged into the final results modal alongside submission outcomes.
    const [buildFailures, setBuildFailures] = useState<PaymentOutcome[]>([]);
    // Per-employee success/error/skipped outcomes shown in the results modal after a bulk submit.
    const [paymentResults, setPaymentResults] = useState<PaymentOutcome[]>([]);
    const [resultsModalOpen, setResultsModalOpen] = useState(false);

    // Editable Inputs state mapped by record's docName (storing only overrides!)
    const [overrides, setOverrides] = useState<Record<string, Partial<EditableInputs>>>({});

    // Prepared status for monthly salary cycles (stored in localStorage)
    const [preparedCycles, setPreparedCycles] = useState<Record<string, boolean>>(() => {
        const saved = safeStorage.getItem("rnd_prepared_salary_cycles");
        if (saved) {
            try { return JSON.parse(saved); } catch (e) { }
        }
        // Default: past and current months (up to May 2026) are prepared
        return {
            "2026-0": true, // Jan
            "2026-1": true, // Feb
            "2026-2": true, // Mar
            "2026-3": true, // Apr
            "2026-4": true, // May
        };
    });

    const cycleKey = `${selectedYear}-${selectedMonth}`;
    const isPrepared = !!preparedCycles[cycleKey];

    // ─── Salary Processing Status ─────────────────────────────────────────
    const [activeTab, setActiveTab] = useState<"pending" | "processed" | "termending" | "resigned" | "expired">("pending");
    // Staff with a resignation in process / completed, keyed by employee_id — excluded from salary processing
    const [resignedMap, setResignedMap] = useState<Record<string, ResignationInfo>>({});
    const [resignedError, setResignedError] = useState<string | null>(null);
    const [processedEmployees, setProcessedEmployees] = useState<Set<string>>(new Set());
    const [stagingRecords, setStagingRecords] = useState<any[]>([]);
    const [isCheckingStatus, setIsCheckingStatus] = useState(false);
    const [dlqCheckResults, setDlqCheckResults] = useState<Record<number, { checking: boolean; errors: any[] }>>({});

    const checkForDlqRejection = useCallback(async (rowIndex: number, rec: any) => {
        setDlqCheckResults(prev => ({ ...prev, [rowIndex]: { checking: true, errors: prev[rowIndex]?.errors ?? [] } }));
        try {
            const response = await fetch(
                `${FRAPPE_BASE_URL}/api/method/rndopsapp.rndopsapp.commitPayment.get_account_head_payment_dlq_errors`,
                {
                    method: "POST",
                    headers: { "Content-Type": "application/json", Accept: "application/json" },
                    credentials: "include",
                    body: JSON.stringify({
                        project_number: rec?.project_no || rec?.projectNumber,
                        budget_head: rec?.budget_head || rec?.accountHeadId,
                    }),
                },
            );
            const result = await response.json();
            const errors = result?.message?.status === "success" ? (result.message.data ?? []) : [];
            setDlqCheckResults(prev => ({ ...prev, [rowIndex]: { checking: false, errors } }));
        } catch {
            setDlqCheckResults(prev => ({ ...prev, [rowIndex]: { checking: false, errors: [] } }));
        }
    }, []);

    // Reset tab when period changes
    useEffect(() => {
        setProcessedEmployees(new Set());
        setStagingRecords([]);
        setActiveTab("pending");
        setSelectedEmpIds(new Set());
    }, [selectedYear, selectedMonth]);

    // Mark an employee as processed (optimistic, within current session)
    const markAsProcessed = useCallback((empId: string) => {
        setProcessedEmployees(prev => {
            const next = new Set(prev);
            next.add(empId);
            return next;
        });
    }, []);

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const { call: getList } = useFrappePostCall<{ message: any[] }>("frappe.client.get_list");
    const { call: getStaffTenureSummary } = useFrappePostCall<{ message: Record<string, TenureSummary> }>("rndopsapp.rndopsapp.commitPayment.get_staff_tenure_summary");

    // ── Build commit payload for a single staff record (shared by single-pay & bulk-pay) ──
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const buildCommitData = useCallback(async (r: StaffRecord, netPay: number): Promise<BuildCommitResult> => {
        const monthLabel = MONTHS[selectedMonth].label.toLowerCase();
        const salary_year_month = `${selectedYear}_${monthLabel}`;
        const daysInMonthVal = getDaysInMonth(selectedYear, selectedMonth);

        // Use getRowInputs directly — NOTE: getRowInputs is defined later but hoisted fine here
        // We re-compute inline to avoid circular dependency ordering issues
        const record = r;
        const dim = getDaysInMonth(selectedYear, selectedMonth);
        const wd = calcWorkingDaysForPeriod(record.service_start_date || record.joining_date, record.term_completion_date, selectedYear, selectedMonth);
        const defaultMedical = Math.round((record.medical_allowance / dim) * wd);
        const rowOverrides = overrides[r.docName] || {};
        const basicForRow = rowOverrides.basic ?? r.basic_salary;
        const currentHRA = calcHRAFromBasic(r.hra_percent, basicForRow);
        const defaultHRADed = getHRADeduction(r, Math.round((currentHRA / dim) * wd));
        const inputs: EditableInputs = {
            basic: basicForRow,
            ta: rowOverrides.ta ?? 0,
            otherDeduction: rowOverrides.otherDeduction ?? 0,
            arrear: rowOverrides.arrear ?? 0,
            medicalDeduction: rowOverrides.medicalDeduction ?? defaultMedical,
            hraDeduction: rowOverrides.hraDeduction ?? defaultHRADed,
            idCardCharge: rowOverrides.idCardCharge ?? 0,
            electricityBill: rowOverrides.electricityBill ?? 0,
            pTax: rowOverrides.pTax,
            comment: rowOverrides.comment ?? "",
            remarks: rowOverrides.remarks ?? "",
        };

        const workingDays = wd;
        const proRataBasic = calcProRataBasic(inputs.basic, workingDays, daysInMonthVal);
        const proRataHRA = Math.round((currentHRA / daysInMonthVal) * workingDays);
        const proRataMedical = Math.round((r.medical_allowance / daysInMonthVal) * workingDays);
        const grossPay = proRataBasic + proRataHRA + proRataMedical + inputs.arrear;
        const pTax = ptaxOf(inputs, grossPay);
        const hraDed = inputs.hraDeduction;
        const totalDed = hraDed + inputs.medicalDeduction + pTax + inputs.ta + inputs.idCardCharge + inputs.electricityBill + inputs.otherDeduction;

        const hostelStatus = (() => {
            if (!r.ps_hostel) return "No";
            const raw = String(r.ps_hostel).trim().toLowerCase();
            return (raw === "0" || raw === "no" || raw === "false" || raw === "") ? "No" : "Yes";
        })();
        const scheme = (r.project_no && schemeNumberMap[r.project_no.trim()] ? schemeNumberMap[r.project_no.trim()].trim() : "") || "";

        const salary_user_details = {
            employee_id: r.employee_id,
            first_name: r.first_name,
            email_id: r.email_id,
            department: r.department,
            designation: r.designation,
            bank_account_number: r.bank_account_number || "",
            ifsc_code: r.ifsc_code || "",
            joining_date: r.joining_date,
            term_completion_date: r.term_completion_date,
            project_no: r.project_no || "",
            scheme,
            hostel: hostelStatus,
            basic_salary: Math.round(inputs.basic),
            hra: Math.round(currentHRA),
            hra_percent: r.hra_percent,
            working_days: workingDays,
            pro_rata_basic: Math.round(proRataBasic),
            pro_rata_hra: Math.round(proRataHRA),
            pro_rata_medical: Math.round(proRataMedical),
            arrear: Math.round(inputs.arrear),
            gross_pay: Math.round(grossPay),
            hra_deduction: Math.round(hraDed),
            medical_deduction: Math.round(inputs.medicalDeduction),
            p_tax: Math.round(pTax),
            ta: Math.round(inputs.ta),
            id_card_charge: Math.round(inputs.idCardCharge),
            electricity_bill: Math.round(inputs.electricityBill),
            other_deduction: Math.round(inputs.otherDeduction),
            total_deduction: Math.round(totalDed),
            net_pay: Math.round(netPay),
            comment: inputs.comment,
            remarks: inputs.remarks,
        };

        const salary_backend_details = {
            ps_emp_id: r.employee_id,
            scr_id: "",
            project_no: r.project_no || "",
            interview_id: "",
            tenure_details: "",
            current_basic_salary: inputs.basic,
            active_basic_salary: inputs.basic,
        };

        // Try salary_payment_data API first. The backend always responds with a LIST:
        //  - [{"status": "error", "message": "..."}] on a real error (no staff record,
        //    no active tenure, no matching Recruitment Adhoc Contractual application, etc.)
        //  - [{"status": "Pending Approval in Account Portal", "message": "Salary already
        //    initiated"}] if this employee/month was already staged — must NOT be retried
        //  - [] (empty) if there's simply no matching commit yet — falls through to the
        //    ledger fallback below
        //  - [{...actual commit record with projectNumber/accountHeadId/...}] on success
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        let commitFromApi: any = null;
        try {
            const apiUrl = `${FRAPPE_BASE_URL}/api/method/rndopsapp.rndopsapp.commitPayment.salary_payment_data?ps_emp_id=${r.employee_id}&yyyy_month=${salary_year_month}`;
            const response = await fetch(apiUrl, { credentials: "include" });
            const json = await response.json();
            if (!response.ok) {
                return { ok: false, reason: `salary_payment_data request failed (HTTP ${response.status})` };
            }
            if (Array.isArray(json?.message) && json.message.length > 0) {
                const first = json.message[0];
                const hasCommitFields = first && typeof first === "object" && "projectNumber" in first;
                if (first && typeof first === "object" && "status" in first && !hasCommitFields) {
                    // Non-commit status object from the backend.
                    // Only "Pending Approval" is a hard stop (salary already staged — must not retry).
                    // All other errors (e.g. "No active tenure found") are non-fatal: fall through
                    // to the ledger fallback below so the payment can still be processed.
                    const status = String(first.status || "").toLowerCase();
                    if (status.includes("pending approval")) {
                        return { ok: false, reason: first.message || "Salary already initiated for this month" };
                    }
                    // Fall through to ledger fallback
                } else {
                    // Real commit record from the API — use it
                    commitFromApi = first;
                }
            } else {
            }
        } catch (err) {
            return { ok: false, reason: `Failed to fetch salary payment data: ${err instanceof Error ? err.message : String(err)}` };
        }

        if (commitFromApi) {
            const projectNo = commitFromApi.projectNumber || commitFromApi.project_no;
            // All required fields must be present — skip employee if any are missing
            const missingFields = [];
            if (!projectNo) missingFields.push("projectNumber/project_no");
            if (!commitFromApi.accountHeadId) missingFields.push("accountHeadId");
            if (!commitFromApi.moduleId) missingFields.push("moduleId");
            if (!commitFromApi.frapAppId) missingFields.push("frapAppId");
            if (!commitFromApi.transactionCommitNumber) missingFields.push("transactionCommitNumber");

            if (missingFields.length > 0) {
                return { ok: false, reason: `Incomplete commit data — missing: ${missingFields.join(", ")}` };
            }
            return {
                ok: true,
                commit: {
                    projectNumber: projectNo,
                    accountHeadId: commitFromApi.accountHeadId,
                    moduleId: commitFromApi.moduleId,
                    frapAppId: commitFromApi.frapAppId,
                    commitDate: commitFromApi.commitDate,
                    commitParticular: `Salary payment for ${r.first_name} (${r.employee_id}) - ${MONTHS[selectedMonth].label} ${selectedYear}`,
                    refDetails: String(commitFromApi.transactionCommitNumber),
                    commitAmount: Math.round(grossPay),
                    transactionCommitNumber: commitFromApi.transactionCommitNumber,
                    salary_year_month,
                    salary_user_details,
                    salary_backend_details: {
                        ...salary_backend_details,
                        project_no: projectNo,
                        scr_id: commitFromApi.frapAppId,
                    },
                    salary_gap: commitFromApi.salary_gap ?? null,
                },
            };
        }

        // No commit data found — try ledger fallback
        try {
            const ledgerFallbackUrl = `/ledger-api/account-head-commit/by-status/COMMITTED`;
            // Include credentials so session cookies are sent (auth required)
            const ledgerRes = await fetch(ledgerFallbackUrl, { credentials: "include" });
            if (ledgerRes.ok) {
                const commits = await ledgerRes.json();

                // Must match this employee's own project — matching on moduleId alone
                // (or against department, which isn't a project number) previously let
                // unrelated employees on other projects be silently stamped with the
                // first COMMITTED moduleId===11 record found in the whole ledger.
                // Normalize (strip whitespace/punctuation, uppercase) before comparing —
                // the ledger and Project Staff Details can format the same project
                // number slightly differently (case, stray spaces, hyphenation).
                const normalizeProjectNo = (v: unknown) => String(v || '').trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
                const targetProjectNo = normalizeProjectNo(r.project_no);
                const match = targetProjectNo
                    ? commits.find((c: any) =>
                        String(c.moduleId) === '11' &&
                        normalizeProjectNo(c.projectNumber) === targetProjectNo
                    )
                    : undefined;

                if (match) {
                    return {
                        ok: true,
                        commit: {
                            ...match,
                            commitAmount: Math.round(grossPay),
                            commitParticular: `Salary payment for ${r.first_name} (${r.employee_id}) - ${MONTHS[selectedMonth].label} ${selectedYear}`,
                            salary_year_month,
                            salary_user_details,
                            salary_backend_details: {
                                ...salary_backend_details,
                                project_no: match.projectNumber || r.project_no,
                                scr_id: match.frapAppId,
                            },
                        },
                    };
                }
                return { ok: false, reason: `No committed budget-head entry found for project ${r.project_no || "(unknown)"}` };
            } else {
                return { ok: false, reason: `Ledger API returned HTTP ${ledgerRes.status} — please check ledger connectivity or contact admin` };
            }
        } catch (ledgerErr) {
            return { ok: false, reason: `Ledger fallback failed: ${ledgerErr instanceof Error ? ledgerErr.message : String(ledgerErr)}` };
        }

        // No commit data found — skip this employee
        return { ok: false, reason: "No salary commit data found for this employee/month" };
    }, [selectedYear, selectedMonth, overrides, schemeNumberMap]);

    // ── Open BMR modal: build all commit payloads for selected pending staff ──
    const handlePaySelected = useCallback(async (selectedRecords: StaffRecord[]) => {
        if (selectedRecords.length === 0) return;

        // All selected must share the same scheme number (not project_no —
        // multiple project_nos can map to the same scheme e.g. 4211)
        const schemeNumbers = new Set(
            selectedRecords.map(r => {
                const pNo = (r.project_no || "").trim();
                const s = pNo && schemeNumberMap[pNo] ? schemeNumberMap[pNo].trim() : "";
                return s || PHYSICAL_SCHEME_LABEL;
            })
        );
        if (schemeNumbers.size > 1) {
            alert("Please select staff from only one scheme at a time. The selected staff belong to different schemes.");
            return;
        }

        // Store selected records immediately for UI display (no need to wait for API)
        setSelectedBulkRecords(selectedRecords);
        setLoadingEmpId("__bulk__");
        try {
            const commits: Record<string, any> = {};
            const failures: PaymentOutcome[] = [];
            for (const r of selectedRecords) {
                const dim = getDaysInMonth(selectedYear, selectedMonth);
                const wd = calcWorkingDaysForPeriod(r.service_start_date || r.joining_date, r.term_completion_date, selectedYear, selectedMonth);
                const defaultMedical = Math.round((r.medical_allowance / dim) * wd);
                const rowOverrides = overrides[r.docName] || {};
                const basicForRow = rowOverrides.basic ?? r.basic_salary;
                const currentHRA = calcHRAFromBasic(r.hra_percent, basicForRow);
                const defaultHRADed = getHRADeduction(r, Math.round((currentHRA / dim) * wd));
                const inputs: EditableInputs = {
                    basic: basicForRow,
                    ta: rowOverrides.ta ?? 0,
                    otherDeduction: rowOverrides.otherDeduction ?? 0,
                    arrear: rowOverrides.arrear ?? 0,
                    medicalDeduction: rowOverrides.medicalDeduction ?? defaultMedical,
                    hraDeduction: rowOverrides.hraDeduction ?? defaultHRADed,
                    idCardCharge: rowOverrides.idCardCharge ?? 0,
                    electricityBill: rowOverrides.electricityBill ?? 0,
            pTax: rowOverrides.pTax,
                    comment: rowOverrides.comment ?? "",
                    remarks: rowOverrides.remarks ?? "",
                };
                const proRataBasic = calcProRataBasic(inputs.basic, wd, dim);
                const proRataHRA = Math.round((currentHRA / dim) * wd);
                const proRataMedical = Math.round((r.medical_allowance / dim) * wd);
                const grossPay = proRataBasic + proRataHRA + proRataMedical + inputs.arrear;
                const hraDed = inputs.hraDeduction;
                const totalDed = hraDed + inputs.medicalDeduction + ptaxOf(inputs, grossPay) + inputs.ta + inputs.idCardCharge + inputs.electricityBill + inputs.otherDeduction;
                const netPay = Math.round(grossPay - totalDed);
                const result = await buildCommitData(r, netPay);
                if (result.ok) {
                    commits[r.employee_id] = result.commit;
                } else {
                    const isSkip = /already (initiated|staged)/i.test(result.reason);
                    failures.push({ employeeId: r.employee_id, name: r.first_name, status: isSkip ? "skipped" : "error", message: result.reason });
                }
            }
            setBuildFailures(failures);

            if (Object.keys(commits).length === 0) {
                // Nothing payable — skip the BMR modal and show the results straight away.
                setPaymentResults(failures);
                setResultsModalOpen(true);
                setSelectedBulkRecords([]);
                return;
            }

            setPendingBulkCommits(commits);
            setBmrInput("");
            setBmrError(null);
            setBmrModalOpen(true);
        } finally {
            setLoadingEmpId(null);
        }
    }, [selectedYear, selectedMonth, overrides, buildCommitData]);


    const getRowInputs = useCallback((docName: string): { inputs: EditableInputs; isEdited: Record<keyof EditableInputs, boolean>; currentHRA: number } => {
        const record = records.find(r => r.docName === docName);
        const daysInMonth = getDaysInMonth(selectedYear, selectedMonth);
        const workingDays = record ? calcWorkingDaysForPeriod(record.service_start_date || record.joining_date, record.term_completion_date, selectedYear, selectedMonth) : daysInMonth;
        const defaultMedical = record ? Math.round((record.medical_allowance / daysInMonth) * workingDays) : 0;

        const rowOverrides = overrides[docName] || {};
        const basicForRow = rowOverrides.basic ?? record?.basic_salary ?? 0;
        const currentHRA = record ? calcHRAFromBasic(record.hra_percent, basicForRow) : 0;
        const defaultHRADed = record ? getHRADeduction(record, Math.round((currentHRA / daysInMonth) * workingDays)) : 0;

        const inputs: EditableInputs = {
            basic: basicForRow,
            ta: rowOverrides.ta ?? 0,
            otherDeduction: rowOverrides.otherDeduction ?? 0,
            arrear: rowOverrides.arrear ?? 0,
            medicalDeduction: rowOverrides.medicalDeduction ?? defaultMedical,
            hraDeduction: rowOverrides.hraDeduction ?? defaultHRADed,
            idCardCharge: rowOverrides.idCardCharge ?? 0,
            electricityBill: rowOverrides.electricityBill ?? 0,
            pTax: rowOverrides.pTax,
            comment: rowOverrides.comment ?? "",
            remarks: rowOverrides.remarks ?? "",
        };

        const isEdited: Record<keyof EditableInputs, boolean> = {
            basic: rowOverrides.basic !== undefined,
            ta: rowOverrides.ta !== undefined,
            otherDeduction: rowOverrides.otherDeduction !== undefined,
            arrear: rowOverrides.arrear !== undefined,
            medicalDeduction: rowOverrides.medicalDeduction !== undefined,
            hraDeduction: rowOverrides.hraDeduction !== undefined,
            idCardCharge: rowOverrides.idCardCharge !== undefined,
            electricityBill: rowOverrides.electricityBill !== undefined,
            pTax: rowOverrides.pTax !== undefined,
            comment: rowOverrides.comment !== undefined,
            remarks: rowOverrides.remarks !== undefined,
        };

        return { inputs, isEdited, currentHRA };
    }, [overrides, records, selectedYear, selectedMonth]);

    const handleInputChange = (docName: string, field: keyof EditableInputs, value: string | number) => {
        setOverrides(prev => {
            const currentOverrides = prev[docName] || {};

            // Check if value is different from default
            let shouldStoreOverride = true;
            if (field === "ta" || field === "otherDeduction" || field === "arrear" || field === "idCardCharge" || field === "electricityBill") {
                if (!value || parseInt(value as string, 10) === 0 || isNaN(parseInt(value as string, 10))) {
                    shouldStoreOverride = false;
                }
            } else if (field === "pTax") {
                // 0 is a valid P-Tax; only an empty box goes back to the slab amount
                if (value === "" || isNaN(Number(value))) {
                    shouldStoreOverride = false;
                }
            } else if (field === "comment" || field === "remarks") {
                if (value === "") {
                    shouldStoreOverride = false;
                }
            } else if (field === "basic") {
                const record = records.find(r => r.docName === docName);
                if (record && Math.round(Number(value)) === Math.round(record.basic_salary)) {
                    shouldStoreOverride = false;
                }
                if (value === "" || isNaN(parseInt(value as string, 10))) {
                    shouldStoreOverride = false;
                }
            } else if (field === "medicalDeduction") {
                const record = records.find(r => r.docName === docName);
                const daysInMonth = getDaysInMonth(selectedYear, selectedMonth);
                const workingDays = record ? calcWorkingDaysForPeriod(record.service_start_date || record.joining_date, record.term_completion_date, selectedYear, selectedMonth) : daysInMonth;
                const defaultMedical = record ? Math.round((record.medical_allowance / daysInMonth) * workingDays) : 0;
                if (Math.round(Number(value)) === defaultMedical) {
                    shouldStoreOverride = false;
                }
            } else if (field === "hraDeduction") {
                const record = records.find(r => r.docName === docName);
                const daysInMonth = getDaysInMonth(selectedYear, selectedMonth);
                const workingDays = record ? calcWorkingDaysForPeriod(record.service_start_date || record.joining_date, record.term_completion_date, selectedYear, selectedMonth) : daysInMonth;
                const basicForRow = currentOverrides.basic ?? record?.basic_salary ?? 0;
                const currentHRA = record ? calcHRAFromBasic(record.hra_percent, basicForRow) : 0;
                const defaultHRADed = record ? getHRADeduction(record, Math.round((currentHRA / daysInMonth) * workingDays)) : 0;
                if (Math.round(Number(value)) === defaultHRADed) {
                    shouldStoreOverride = false;
                }
            }

            const updatedOverrides = { ...currentOverrides };
            if (shouldStoreOverride) {
                // eslint-disable-next-line @typescript-eslint/no-explicit-any
                updatedOverrides[field] = value as any;
            } else {
                delete updatedOverrides[field];
            }

            const result = { ...prev };
            if (Object.keys(updatedOverrides).length > 0) {
                result[docName] = updatedOverrides;
            } else {
                delete result[docName];
            }
            return result;
        });
    };

    const resetOverrides = () => {
        if (window.confirm("Are you sure you want to reset all manual edits for this period?")) {
            setOverrides({});
        }
    };

    const fetchData = useCallback(async () => {
        if (!currentUser) return;
        setIsLoading(true);
        setError(null);

        try {
            // eslint-disable-next-line @typescript-eslint/no-explicit-any
            let rows: any[] = [];

            // "staff, RnD" processes payroll org-wide and must see every Approved record.
            // Everyone else (PIs) is scoped strictly to records they own — no fallback to
            // "show everyone" when the owner filter comes up empty; empty means empty.
            const res = await getList({
                doctype: "Project Staff Details",
                filters: canViewAllStaff
                    ? [["workflow_state", "=", "Approved"]]
                    : [["owner", "=", currentUser], ["workflow_state", "=", "Approved"]],
                fields: ["*"],
                limit_page_length: canViewAllStaff ? 100000 : 500,
            });
            rows = res?.message ?? [];

            // Resigned / resignation-in-process staff are excluded from salary processing.
            // A failure here must not block the page, but it is surfaced on the Resigned tab.
            try {
                const rRes = await fetch(
                    `${FRAPPE_BASE_URL}/api/method/rndopsapp.rndopsapp.commitPayment.get_resigned_or_resigning_staff`,
                    { credentials: "include" }
                );
                if (!rRes.ok) throw new Error(`HTTP ${rRes.status}`);
                const rJson = await rRes.json();
                const msg = rJson?.message;
                const map: Record<string, ResignationInfo> = {};
                if (Array.isArray(msg)) {
                    (msg as Array<ResignationInfo & { employee_id?: string; ps_emp_id?: string }>).forEach(x => {
                        const id = x?.employee_id || x?.ps_emp_id;
                        if (id) map[id] = x;
                    });
                } else if (msg && typeof msg === "object") {
                    Object.assign(map, msg);
                }
                setResignedMap(map);
                setResignedError(null);
            } catch (e) {
                setResignedMap({});
                setResignedError(e instanceof Error ? e.message : String(e));
            }

            // Safety net: client-side Approved filter
            rows = rows.filter((r: any) =>
                (r.workflow_state || "").toLowerCase() === "approved"
            );

            const mapped = rows.map(mapRow);

            // Pull every tenure row (Project Staff Tenure Details) so a month that spans two extensions is paid
            // for all of its days, not just the days of the latest extension. A failure here is non-fatal.
            try {
                const parentNames = mapped.map(m => m.docName).filter(Boolean);
                if (parentNames.length > 0) {
                    const tRes = await getList({
                        doctype: "Project Staff Tenure Details",
                        parent: "Project Staff Details",
                        filters: [["parent", "in", parentNames]],
                        fields: ["parent", "pstd_joining_date", "pstd_term_completion_date"],
                        limit_page_length: 100000,
                    });
                    const byParent: Record<string, { start: string; end: string }[]> = {};
                    ((tRes?.message ?? []) as { parent: string; pstd_joining_date?: string; pstd_term_completion_date?: string }[]).forEach(t => {
                        (byParent[t.parent] ||= []).push({ start: t.pstd_joining_date || "", end: t.pstd_term_completion_date || "" });
                    });
                    mapped.forEach(m => {
                        const start = continuousServiceStart(byParent[m.docName] ?? []);
                        if (start) m.service_start_date = start;
                    });
                }
            } catch { /* keep each staff member's current-extension dates */ }

            setRecords(mapped);
        } catch (err: any) {
            setError(err?.exception || err?.message || String(err));
        } finally {
            setIsLoading(false);
        }
    }, [getList, currentUser, canViewAllStaff]);

    // ── Submit all pending commits with the entered BMR number ──
    const handleBmrSubmit = useCallback(async () => {
        const bmr = bmrInput.trim();
        if (!bmr) { setBmrError("Please enter a BMR number before submitting."); return; }
        setBmrSubmitting(true);
        setBmrError(null);
        const paymentEndpoint = `${FRAPPE_BASE_URL}/api/method/rndopsapp.rndopsapp.commitPayment.submit_payment_data`;
        const outcomes: PaymentOutcome[] = [];
        // Cache Project Registration doc-name lookups by project_no — the backend
        // needs project_name to be the actual Project Registration document name
        // (as the single-Pay PaymentForm flow resolves it), not the raw project
        // number string, or the payment fails to link to the right project.
        const projectRefCache: Record<string, string> = {};
        const resolveProjectRef = async (projectNo: string): Promise<string> => {
            if (!projectNo) return projectNo;
            if (projectRefCache[projectNo]) return projectRefCache[projectNo];
            try {
                const prRes = await fetch(`${FRAPPE_BASE_URL}/api/resource/Project%20Registration?filters=[["project_no","=","${projectNo}"]]&fields=["name"]`);
                if (prRes.ok) {
                    const prData = await prRes.json();
                    const resolved = prData?.data?.[0]?.name;
                    if (resolved) {
                        projectRefCache[projectNo] = resolved;
                        return resolved;
                    }
                }
            } catch (err) {
            }
            return projectNo;
        };
        for (const [empId, commitData] of Object.entries(pendingBulkCommits)) {
            try {
                const rawProjectNo = commitData.projectNumber || commitData.salary_backend_details?.project_no || "";
                const projectRef = await resolveProjectRef(rawProjectNo);
                const body = {
                    ...commitData,
                    doctype: "Recruitment Adhoc Contractual",
                    moduleName: "Recruitment Adhoc Contractual",
                    moduleId: "11",
                    project_ref_number: projectRef,
                    project_name: projectRef,
                    project_no: commitData.salary_backend_details?.project_no || commitData.projectNumber || "",
                    payment_amount: commitData.commitAmount,
                    budget_head: commitData.budget_head ?? String(commitData.accountHeadId ?? ""),
                    payment_particular: String(commitData.commitParticular ?? "").slice(0, 140),
                    payment_date: new Date().toISOString().split("T")[0],
                    payment_status: "PENDING",
                    bmr,
                    frapAppId: commitData.frapAppId,
                    commit_id: commitData.transactionCommitNumber,
                    refDetails: commitData.transactionCommitNumber ? String(commitData.transactionCommitNumber) : undefined,
                    salary_year_month: commitData.salary_year_month,
                    salary_user_details: commitData.salary_user_details,
                    salary_backend_details: commitData.salary_backend_details,
                };
                const res = await fetch(paymentEndpoint, {
                    method: "POST",
                    headers: { "Content-Type": "application/json", Accept: "application/json" },
                    credentials: "include",
                    body: JSON.stringify(body),
                });
                const result = await res.json();
                const msg = result?.message;
                if (!res.ok) throw new Error(msg?.message || `Request failed (HTTP ${res.status})`);
                if (msg?.status === "error") throw new Error(msg?.message || "Salary staging failed");
                if (result.exc || result.exception) throw new Error(result.exc || result.exception);
                // Require positive confirmation (a created doc name) rather than just the
                // absence of an error shape — an HTTP 200 with no `name` means the backend
                // didn't actually stage the payment even though nothing "failed" explicitly.
                if (!msg?.name) throw new Error(msg?.message || "Backend did not confirm the payment was staged");
                markAsProcessed(empId);
                outcomes.push({
                    employeeId: empId,
                    name: commitData.salary_user_details?.first_name || empId,
                    status: "success",
                    message: `Staged as ${msg.name}`,
                });
            } catch (err: any) {
                outcomes.push({
                    employeeId: empId,
                    name: commitData.salary_user_details?.first_name || empId,
                    status: "error",
                    message: err?.message || "Unknown error",
                });
            }
        }
        setBmrSubmitting(false);
        setBmrModalOpen(false);
        setSelectedEmpIds(new Set());
        setPendingBulkCommits({});
        setSelectedBulkRecords([]);
        // Merge in employees that never made it to submission (already staged, no
        // commit found, etc.) so the results modal shows the full picture for
        // everyone that was originally selected, not just the ones that were submitted.
        setPaymentResults([...outcomes, ...buildFailures]);
        setBuildFailures([]);
        setResultsModalOpen(true);
        fetchData();
    }, [bmrInput, pendingBulkCommits, buildFailures, markAsProcessed, fetchData]);

    useEffect(() => { if (currentUser) fetchData(); }, [fetchData, currentUser]);

    // ── Fetch processed employees from Salary Staging (doc name = salary_year_month) ──
    const checkSalaryStatuses = useCallback(async () => {
        if (records.length === 0 || !isPrepared) return;
        setIsCheckingStatus(true);
        const monthLabel = MONTHS[selectedMonth].label.toLowerCase();
        const salary_year_month = `${selectedYear}_${monthLabel}`;
        try {
            // Fetch Salary Staging document by name (e.g. "2026_june")
            const response = await fetch(
                `${FRAPPE_BASE_URL}/api/resource/Salary%20Staging/${encodeURIComponent(salary_year_month)}`,
                { credentials: "include", headers: { Accept: "application/json" } }
            );

            const processedEmpIds = new Set<string>();
            let salaryRecords: any[] = [];

            if (response.ok) {
                const json = await response.json();
                // salary_record is a JSON string array of payment records
                try {
                    const raw = json?.data?.salary_record ?? json?.message?.salary_record ?? "[]";
                    salaryRecords = typeof raw === "string" ? JSON.parse(raw) : raw;
                } catch { /* parse error — treat as empty */ }

                salaryRecords.forEach((rec: any) => {
                    // Primary: salary_backend_details.ps_emp_id
                    const empId =
                        rec?.salary_backend_details?.ps_emp_id ||
                        rec?.salary_user_details?.employee_id;
                    if (empId) processedEmpIds.add(empId);
                });
            }
            // If 404 (no doc for this month) — processedEmpIds stays empty, which is correct.

            // Stale-guard: discard if user switched months while request was in-flight.
            const currentSYM = `${selectedYear}_${MONTHS[selectedMonth].label.toLowerCase()}`;
            if (salary_year_month === currentSYM) {
                setProcessedEmployees(new Set(processedEmpIds));
                setStagingRecords(salaryRecords);
            }
        } catch (err) {
        } finally {
            setIsCheckingStatus(false);
        }
    }, [records, isPrepared, selectedYear, selectedMonth]);

    // ── Auto-reconcile processed status with server on every load / period change ──
    useEffect(() => {
        if (records.length > 0 && isPrepared) {
            checkSalaryStatuses();
        }
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [records, selectedYear, selectedMonth, isPrepared]);

    // Fetch Scheme mapping from Project Registration doctype
    const fetchSchemeMap = useCallback(async () => {
        const projectNos = Array.from(new Set(
            records.map(r => (r.project_no || "").trim()).filter(p => p && p !== "—")
        )) as string[];
        if (projectNos.length === 0) {
            setSchemeMap({});
            setSchemeNumberMap({});
            return;
        }
        try {
            // Fetch unfiltered and match client-side (trimmed) — the DB "in" filter
            // is an exact string match and silently drops rows whose stored
            // project_no has stray leading/trailing whitespace.
            const res = await getList({
                doctype: "Project Registration",
                fields: ["project_no", "funding_agency_schemes", "enter_scheme_number", "project_type"],
                limit_page_length: 0,
            });
            const map: Record<string, string> = {};
            const numberMap: Record<string, string> = {};
            const typeMap: Record<string, string> = {};
            (res?.message || []).forEach((row: any) => {
                const projectNo = row.project_no ? String(row.project_no).trim() : "";
                const schemeName = row.funding_agency_schemes ? String(row.funding_agency_schemes).trim() : "";
                const schemeNo = row.enter_scheme_number ? String(row.enter_scheme_number).trim() : "";
                const pType = row.project_type ? String(row.project_type).trim() : "";
                if (projectNo && schemeName) {
                    map[projectNo] = schemeName;
                }
                if (projectNo && schemeNo) {
                    numberMap[projectNo] = schemeNo;
                }
                if (projectNo && pType) {
                    typeMap[projectNo] = pType;
                }
            });
            setSchemeMap(map);
            setSchemeNumberMap(numberMap);
            setProjectTypeMap(typeMap);
        } catch (err) {
            setSchemeMap({});
            setSchemeNumberMap({});
            setProjectTypeMap({});
        }
    }, [records, getList]);

    useEffect(() => {
        if (records.length > 0) fetchSchemeMap();
    }, [records, fetchSchemeMap]);

    // Fetch cumulative months-worked / gap-period summary for the staff currently on screen
    const fetchTenureSummary = useCallback(async () => {
        const empIds = Array.from(new Set(records.map(r => r.employee_id).filter(Boolean)));
        if (empIds.length === 0) {
            setTenureSummaryMap({});
            return;
        }
        try {
            const res = await getStaffTenureSummary({ ps_emp_ids: JSON.stringify(empIds) });
            setTenureSummaryMap(res?.message || {});
        } catch {
            setTenureSummaryMap({});
        }
    }, [records, getStaffTenureSummary]);

    useEffect(() => {
        if (records.length > 0) fetchTenureSummary();
    }, [records, fetchTenureSummary]);


    // Unique Departments & Designations for dropdown filters
    const departmentsList = useMemo(() => {
        const set = new Set<string>();
        records.forEach(r => { if (r.department && r.department !== "—") set.add(r.department); });
        return ["All", ...Array.from(set)].sort();
    }, [records]);

    // IDs to resolve to human-readable department names. Pulled from both the
    // pending-staff list (records) and the payment-history list (stagingRecords)
    // — the "Salary Processed" tab and its export read department off the
    // staged commit's snapshot (salary_user_details.department), which is a
    // separate value never covered by departmentsList (built from records
    // alone), so those raw Department_prornd IDs were showing unresolved.
    const departmentIdsToResolve = useMemo(() => {
        const set = new Set<string>();
        records.forEach(r => { if (r.department && r.department !== "—") set.add(r.department); });
        stagingRecords.forEach(rec => {
            const d = rec?.salary_user_details?.department;
            if (d) set.add(d);
        });
        return Array.from(set);
    }, [records, stagingRecords]);

    useEffect(() => {
        const departmentIds = departmentIdsToResolve;
        if (departmentIds.length === 0) {
            setDepartmentLabels({});
            return;
        }

        let cancelled = false;
        const fetchDepartmentLabels = async () => {
            try {
                const res = await getList({
                    doctype: "Department_prornd",
                    filters: [["name", "in", departmentIds]],
                    fields: ["name", "dept_name"],
                    limit_page_length: departmentIds.length,
                });
                if (cancelled) return;

                const labels: Record<string, string> = {};
                (res?.message || []).forEach((department: any) => {
                    if (department?.name) {
                        labels[department.name] = department.dept_name || department.name;
                    }
                });
                setDepartmentLabels(labels);
            } catch {
                if (!cancelled) setDepartmentLabels({});
            }
        };

        fetchDepartmentLabels();
        return () => {
            cancelled = true;
        };
    }, [departmentIdsToResolve, getList]);

    const departmentOptions = useMemo(
        () =>
            departmentsList
                .map((value) => ({
                    value,
                    label: value === "All" ? "All" : departmentLabels[value] || value,
                }))
                .sort((a, b) => {
                    if (a.value === "All") return -1;
                    if (b.value === "All") return 1;
                    return a.label.localeCompare(b.label);
                }),
        [departmentsList, departmentLabels],
    );

    const designationsList = useMemo(() => {
        const set = new Set<string>();
        records.forEach(r => { if (r.designation && r.designation !== "—") set.add(r.designation); });
        return ["All", ...Array.from(set)].sort();
    }, [records]);

    const projectsList = useMemo(() => {
        const set = new Set<string>();
        records.forEach(r => { if (r.project_no && r.project_no !== "—") set.add(r.project_no); });
        return ["All", ...Array.from(set)].sort();
    }, [records]);

    const schemesList = useMemo(() => {
        const set = new Set<string>();
        let hasPhysical = false;
        records.forEach(r => {
            const pNo = (r.project_no || "").trim();
            const s = pNo && schemeNumberMap[pNo] ? schemeNumberMap[pNo].trim() : "";
            if (s && s !== "—") set.add(s);
            else hasPhysical = true;
        });
        const sorted = Array.from(set).sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
        return ["All", ...(hasPhysical ? [PHYSICAL_SCHEME_LABEL] : []), ...sorted];
    }, [records, schemeNumberMap]);

    useEffect(() => {
        if (schemeFilter !== "All" && !schemesList.includes(schemeFilter)) {
            setSchemeFilter("All");
        }
    }, [schemesList, schemeFilter]);

    // Months worked as shown in the Gap Period column: the tenure summary when available, else joining → term end.
    const getMonthsWorked = useCallback((r: StaffRecord): number => {
        const summary = tenureSummaryMap[r.employee_id];
        const toDate = calcMonthsWorked(r.joining_date, r.term_completion_date)?.months ?? 0;
        // The tenure summary can count the whole planned term, so it is capped at the time elapsed to date
        if (summary) return Math.min(Number(summary.total_months_worked) || 0, toDate);
        return toDate;
    }, [tenureSummaryMap]);

    // Staff past the service limit — reappointment is required, so they leave the salary register.
    // Resigned staff stay on the Resigned tab only.
    const periodExpiredIds = useMemo(() => {
        const ids = new Set<string>();
        records.forEach(r => {
            if (isStudentStaff(r)) return;
            if (!resignedMap[r.employee_id] && getMonthsWorked(r) > MAX_SERVICE_MONTHS) ids.add(r.employee_id);
        });
        return ids;
    }, [records, resignedMap, getMonthsWorked]);

    // A resignation that is Approved (or already completed) is owed its final salary: that person is payable
    // for the months up to the last working date, the same way as any other staff. Resignations still in
    // process stay on the Resigned tab and are not payable.
    const isApprovedResignation = useCallback((r: { employee_id: string }): boolean => {
        const info = resignedMap[r.employee_id];
        if (!info) return false;
        // "Approved", "Approved by HoS", "Completed" ... count; anything still pending, rejected or cancelled does not
        const state = (info.state || "").trim();
        const approvedState = /\b(approved|completed|accepted|relieved)\b/i.test(state) && !/pending|reject|cancel|withdraw|returned/i.test(state);
        return approvedState || !!info.completed;
    }, [resignedMap]);

    /** Last working day of an approved resignation, if the data has one */
    const lastWorkingDateOf = useCallback((r: { employee_id: string }): Date | null => {
        const info = resignedMap[r.employee_id];
        const lwd = info?.last_working_date || info?.resignation_date;
        const d = lwd ? new Date(lwd) : null;
        return d && !isNaN(d.getTime()) ? d : null;
    }, [resignedMap]);

    /** Rejected/withdrawn/cancelled resignations never happened: treat the staff as not resigning at all */
    const isResignationCancelled = useCallback((r: { employee_id: string }): boolean => {
        const info = resignedMap[r.employee_id];
        if (!info) return false;
        const state = (info.state || "").trim();
        return /reject|cancel|withdraw|returned/i.test(state);
    }, [resignedMap]);

    const isPayableResigned = useCallback((r: { employee_id: string }): boolean => {
        if (isResignationCancelled(r)) return true;
        const d = lastWorkingDateOf(r);
        const selectedMonthStart = new Date(selectedYear, selectedMonth, 1);
        // Months strictly before the resignation/last-working month are unaffected by resignation
        // status — whether the resignation is merely applied or already approved, salary for those
        // earlier months is owed as normal.
        if (d) {
            const resignationMonthStart = new Date(d.getFullYear(), d.getMonth(), 1);
            if (selectedMonthStart < resignationMonthStart) return true;
        }
        // From the resignation month onward, hold pay until the resignation is actually approved.
        if (!isApprovedResignation(r)) return false;
        return !(d && d < selectedMonthStart); // left before this month: pay it in their last month
    }, [isApprovedResignation, isResignationCancelled, lastWorkingDateOf, selectedYear, selectedMonth]);

    // Payable resigned staff are paid up to their last working date (it replaces the term end if it is earlier)
    const payRecords = useMemo(() => records.map(r => {
        if (!isPayableResigned(r)) return r;
        const info = resignedMap[r.employee_id];
        const lwd = info?.last_working_date || info?.resignation_date;
        if (!lwd) return r;
        const end = r.term_completion_date && new Date(r.term_completion_date) < new Date(lwd) ? r.term_completion_date : lwd;
        return { ...r, term_completion_date: end };
    }), [records, resignedMap, isPayableResigned]);

    // ── Approved resignations whose last working month is before the selected one: was that month's salary already paid? ──
    // paidInLastMonth[empId] = true / false once the Salary Staging document of that month has been read.
    const [paidInLastMonth, setPaidInLastMonth] = useState<Record<string, boolean>>({});
    const stagingMonthCache = useRef<Map<string, Set<string>>>(new Map());
    useEffect(() => {
        const need: { empId: string; ym: string }[] = [];
        records.forEach(r => {
            if (!isApprovedResignation(r) || isPayableResigned(r)) return;
            const d = lastWorkingDateOf(r);
            if (!d) return;
            need.push({ empId: r.employee_id, ym: `${d.getFullYear()}_${MONTHS[d.getMonth()].label.toLowerCase()}` });
        });
        if (need.length === 0) return;
        let cancelled = false;
        (async () => {
            const result: Record<string, boolean> = {};
            for (const ym of [...new Set(need.map(n => n.ym))]) {
                if (!stagingMonthCache.current.has(ym)) {
                    const ids = new Set<string>();
                    try {
                        const res = await fetch(`${FRAPPE_BASE_URL}/api/resource/Salary%20Staging/${encodeURIComponent(ym)}`, { credentials: "include", headers: { Accept: "application/json" } });
                        if (res.ok) {
                            const json = await res.json();
                            const raw = json?.data?.salary_record ?? json?.message?.salary_record ?? "[]";
                            const arr: any[] = typeof raw === "string" ? JSON.parse(raw) : raw;
                            arr.forEach(rec => {
                                const id = rec?.salary_backend_details?.ps_emp_id || rec?.salary_user_details?.employee_id;
                                if (id) ids.add(id);
                            });
                        }
                        stagingMonthCache.current.set(ym, ids); // a 404 means no payments that month
                    } catch {
                        continue; // unknown: leave those rows undecided
                    }
                }
            }
            need.forEach(n => {
                const ids = stagingMonthCache.current.get(n.ym);
                if (ids) result[n.empId] = ids.has(n.empId);
            });
            if (!cancelled) setPaidInLastMonth(prev => ({ ...prev, ...result }));
        })();
        return () => { cancelled = true; };
    }, [records, resignedMap, isApprovedResignation, isPayableResigned, lastWorkingDateOf]);

    // Sort & filter
    const filtered = useMemo(() => {
        const q = search.toLowerCase();

        // Filter out employees who are not active in the selected period (working days is 0)
        // Resigned / resignation-in-process staff are not payable (they live on the Resigned tab),
        // unless already paid this period — those stay visible under "Salary Processed".
        let list = payRecords.filter(r => {
            if (((resignedMap[r.employee_id] && !isPayableResigned(r)) || periodExpiredIds.has(r.employee_id)) && !processedEmployees.has(r.employee_id)) return false;
            const wd = calcWorkingDaysForPeriod(r.service_start_date || r.joining_date, r.term_completion_date, selectedYear, selectedMonth);
            return wd > 0;
        });

        // Apply Text Search
        if (q) {
            list = list.filter(r =>
                r.first_name.toLowerCase().includes(q) ||
                r.employee_id.toLowerCase().includes(q) ||
                r.email_id.toLowerCase().includes(q) ||
                r.department.toLowerCase().includes(q) ||
                (departmentLabels[r.department] || "").toLowerCase().includes(q) ||
                r.designation.toLowerCase().includes(q)
            );
        }

        // Apply Dropdown Filters
        if (deptFilter !== "All") {
            list = list.filter(r => r.department === deptFilter);
        }
        if (desigFilter !== "All") {
            list = list.filter(r => r.designation === desigFilter);
        }
        if (projectFilter !== "All") {
            list = list.filter(r => r.project_no === projectFilter);
        }
        if (convertedOnly) {
            list = list.filter(r => isConsultancyToResearchProject(r.project_no));
        }
        if (schemeFilter !== "All") {
            list = list.filter(r => {
                const pNo = (r.project_no || "").trim();
                const s = pNo && schemeNumberMap[pNo] ? schemeNumberMap[pNo].trim() : "";
                return schemeFilter === PHYSICAL_SCHEME_LABEL ? !s : s === schemeFilter;
            });
        }
        if (projectTypeMap) {
            list = list.filter(r => {
                const pNo = (r.project_no || "").trim();
                const t = pNo && projectTypeMap[pNo] ? projectTypeMap[pNo].trim() : "";
                return t.toLowerCase() === staffTypeTab.toLowerCase();
            });
        }

        // Apply Sorting
        const sorted = [...list].sort((a, b) => {
            const getDepartmentName = (record: StaffRecord) =>
                departmentLabels[record.department] || record.department;
            const av = sortKey === "department" ? getDepartmentName(a) : a[sortKey];
            const bv = sortKey === "department" ? getDepartmentName(b) : b[sortKey];
            let cmp = 0;
            if (typeof av === "number" && typeof bv === "number") cmp = av - bv;
            else cmp = String(av).localeCompare(String(bv));
            if (cmp === 0 && sortKey === "department") {
                cmp = a.first_name.localeCompare(b.first_name);
            }
            if (cmp === 0) {
                cmp = a.employee_id.localeCompare(b.employee_id);
            }
            return sortDir === "asc" ? cmp : -cmp;
        });
        // Consultancy → Research staff always sit at the top, in the chosen sort order within each group.
        return [...sorted.filter(r => isConsultancyToResearchProject(r.project_no)), ...sorted.filter(r => !isConsultancyToResearchProject(r.project_no))];
    }, [records, search, deptFilter, desigFilter, projectFilter, convertedOnly, schemeFilter, staffTypeTab, projectTypeMap, schemeMap, sortKey, sortDir, selectedMonth, selectedYear, departmentLabels, resignedMap, periodExpiredIds, processedEmployees, payRecords, isPayableResigned]);

    // Staff active in the selected period, before any type/search/dept/etc. filtering —
    // used to decide whether to show the toolbar/table at all (a "no search results" state
    // should never hide the search box itself; see activeStaffCount below).
    const activeStaffRecords = useMemo(() =>
        records.filter(r => calcWorkingDaysForPeriod(r.service_start_date || r.joining_date, r.term_completion_date, selectedYear, selectedMonth) > 0),
        [records, selectedYear, selectedMonth]);

    // Total active staff per type (for the Research/Consultancy main-tab badges) — independent
    // of which tab is currently selected, and ignores the secondary dept/designation/scheme/search filters.
    const staffCountByType = useMemo(() => {
        const countOf = (type: "Research" | "Consultancy") => activeStaffRecords.filter(r => {
            const pNo = (r.project_no || "").trim();
            const t = pNo && projectTypeMap?.[pNo] ? projectTypeMap[pNo].trim() : "";
            return t.toLowerCase() === type.toLowerCase();
        }).length;
        return { Research: countOf("Research"), Consultancy: countOf("Consultancy") };
    }, [activeStaffRecords, projectTypeMap]);

    // Term-ending / expired records — from ALL records (ignore processedEmployees filter)
    // Includes staff whose term_completion_date is in the selected month/year
    // OR has already passed before the end of the selected period.
    const termEndingRecords = useMemo(() => {
        const periodEnd = new Date(selectedYear, selectedMonth + 1, 0); // last day of selected month
        return records.filter(r => {
            if (resignedMap[r.employee_id] || periodExpiredIds.has(r.employee_id)) return false;
            if (!r.term_completion_date) return false;
            try {
                const tcd = new Date(r.term_completion_date);
                tcd.setHours(0, 0, 0, 0);
                return tcd <= periodEnd;
            } catch { return false; }
        }).sort((a, b) =>
            new Date(a.term_completion_date).getTime() - new Date(b.term_completion_date).getTime()
        );
    }, [records, selectedYear, selectedMonth, resignedMap, periodExpiredIds]);

    // Set of term-ending employee IDs — excluded from pending tab
    const termEndingEmpIds = useMemo(() =>
        new Set(termEndingRecords.map(r => r.employee_id)),
        [termEndingRecords]);

    // Split filtered into pending vs processed (term-ending staff excluded from pending)
    const pendingRecords = useMemo(() =>
        filtered.filter(r => !processedEmployees.has(r.employee_id) && !termEndingEmpIds.has(r.employee_id) && (!resignedMap[r.employee_id] || isPayableResigned(r))),
        [filtered, processedEmployees, termEndingEmpIds, resignedMap, isPayableResigned]);

    // Resigned / resignation-in-process staff for the active Research/Consultancy tab.
    // Built from all records (not period-limited) so people who already left still show up.
    const resignedRecords = useMemo(() => {
        const q = search.trim().toLowerCase();
        return records.filter(r => {
            if (!resignedMap[r.employee_id]) return false;
            const pNo = (r.project_no || "").trim();
            const t = pNo && projectTypeMap?.[pNo] ? projectTypeMap[pNo].trim() : "";
            if (projectTypeMap && t.toLowerCase() !== staffTypeTab.toLowerCase()) return false;
            if (!q) return true;
            return r.first_name.toLowerCase().includes(q) || r.employee_id.toLowerCase().includes(q) ||
                (r.project_no || "").toLowerCase().includes(q);
        }).sort((a, b) => a.employee_id.localeCompare(b.employee_id));
    }, [records, resignedMap, projectTypeMap, staffTypeTab, search]);

    const processedRecords = useMemo(() =>
        filtered.filter(r => processedEmployees.has(r.employee_id)),
        [filtered, processedEmployees]);

    // Period-expired staff for the active Research/Consultancy tab, longest service first
    const expiredRecords = useMemo(() => {
        const q = search.trim().toLowerCase();
        return records.filter(r => {
            if (!periodExpiredIds.has(r.employee_id)) return false;
            const pNo = (r.project_no || "").trim();
            const t = pNo && projectTypeMap?.[pNo] ? projectTypeMap[pNo].trim() : "";
            if (projectTypeMap && t.toLowerCase() !== staffTypeTab.toLowerCase()) return false;
            if (!q) return true;
            return r.first_name.toLowerCase().includes(q) || r.employee_id.toLowerCase().includes(q) ||
                (r.project_no || "").toLowerCase().includes(q);
        }).sort((a, b) => getMonthsWorked(b) - getMonthsWorked(a));
    }, [records, periodExpiredIds, projectTypeMap, staffTypeTab, search, getMonthsWorked]);

    const displayedRecords = activeTab === "pending" ? pendingRecords : activeTab === "processed" ? processedRecords : activeTab === "resigned" ? resignedRecords : activeTab === "expired" ? expiredRecords : termEndingRecords;

    // stagingRecords is fetched independently (raw payment history for the period) and
    // isn't run through the search/dept/designation/scheme/project-type filters that
    // `filtered` applies. Cross-reference against processedRecords (which already has
    // those filters applied) by employee id so the "Salary Processed" table respects
    // the same filters as the rest of the page — e.g. selecting "Consultancy" must not
    // leak Research staff into the processed register.
    const processedFilterEmpIds = useMemo(() =>
        new Set(processedRecords.map(r => r.employee_id)),
        [processedRecords]);

    const filteredStagingRecords = useMemo(() =>
        stagingRecords.filter(rec => {
            const empId = rec?.salary_backend_details?.ps_emp_id || rec?.salary_user_details?.employee_id;
            return !!empId && processedFilterEmpIds.has(empId);
        }),
        [stagingRecords, processedFilterEmpIds]);

    const handleSort = (k: SortKey) => {
        if (sortKey === k) setSortDir(d => d === "asc" ? "desc" : "asc");
        else { setSortKey(k); setSortDir("asc"); }
    };

    // Calculations based on dynamic Month/Year
    const daysInMonth = getDaysInMonth(selectedYear, selectedMonth);

    const totalBasic = filtered.reduce((s, r) => s + getRowInputs(r.docName).inputs.basic, 0);
    const totalOriginalHRA = filtered.reduce((s, r) => s + getRowInputs(r.docName).currentHRA, 0);

    const totalWorkingDays = filtered.reduce((s, r) =>
        s + calcWorkingDaysForPeriod(r.service_start_date || r.joining_date, r.term_completion_date, selectedYear, selectedMonth), 0);

    const totalProRataBasic = filtered.reduce((s, r) =>
        s + calcProRataBasic(getRowInputs(r.docName).inputs.basic, calcWorkingDaysForPeriod(r.service_start_date || r.joining_date, r.term_completion_date, selectedYear, selectedMonth), daysInMonth), 0);

    const totalHRA = filtered.reduce((s, r) =>
        s + Math.round((getRowInputs(r.docName).currentHRA / daysInMonth) * calcWorkingDaysForPeriod(r.service_start_date || r.joining_date, r.term_completion_date, selectedYear, selectedMonth)), 0);

    const totalMedical = filtered.reduce((s, r) =>
        s + Math.round((r.medical_allowance / daysInMonth) * calcWorkingDaysForPeriod(r.service_start_date || r.joining_date, r.term_completion_date, selectedYear, selectedMonth)), 0);

    const totalArrear = filtered.reduce((s, r) => s + getRowInputs(r.docName).inputs.arrear, 0);
    const totalMedicalDed = filtered.reduce((s, r) => s + getRowInputs(r.docName).inputs.medicalDeduction, 0);
    const totalPTax = filtered.reduce((s, r) => {
        const { inputs, currentHRA } = getRowInputs(r.docName);
        const wd = calcWorkingDaysForPeriod(r.service_start_date || r.joining_date, r.term_completion_date, selectedYear, selectedMonth);
        const prb = calcProRataBasic(inputs.basic, wd, daysInMonth);
        const proRataHRA = Math.round((currentHRA / daysInMonth) * wd);
        const proRataMedical = Math.round((r.medical_allowance / daysInMonth) * wd);
        const grossPay = prb + proRataHRA + proRataMedical + inputs.arrear;
        // P‑Tax is calculated on the pro‑rated Gross pay for the month
        return s + ptaxOf(inputs, grossPay);
    }, 0);
    const totalTA = filtered.reduce((s, r) => s + getRowInputs(r.docName).inputs.ta, 0);
    const totalIdCard = filtered.reduce((s, r) => s + getRowInputs(r.docName).inputs.idCardCharge, 0);
    const totalElectricity = filtered.reduce((s, r) => s + getRowInputs(r.docName).inputs.electricityBill, 0);
    const totalOtherDeduct = filtered.reduce((s, r) => s + getRowInputs(r.docName).inputs.otherDeduction, 0);

    const totalEarnings = useMemo(() => {
        return filtered.reduce((s, r) => {
            const { inputs, currentHRA } = getRowInputs(r.docName);
            const wd = calcWorkingDaysForPeriod(r.service_start_date || r.joining_date, r.term_completion_date, selectedYear, selectedMonth);
            const prb = calcProRataBasic(inputs.basic, wd, daysInMonth);
            const proRataHRA = Math.round((currentHRA / daysInMonth) * wd);
            const proRataMedical = Math.round((r.medical_allowance / daysInMonth) * wd);
            return s + (prb + proRataHRA + proRataMedical + inputs.arrear);
        }, 0);
    }, [filtered, getRowInputs, selectedMonth, selectedYear, daysInMonth]);

    const totalHRADed = useMemo(() => {
        return filtered.reduce((s, r) => {
            const { inputs } = getRowInputs(r.docName);
            return s + inputs.hraDeduction;
        }, 0);
    }, [filtered, getRowInputs]);

    const totalDeductions = useMemo(() => {
        return filtered.reduce((s, r) => {
            const { inputs, currentHRA } = getRowInputs(r.docName);
            const wd = calcWorkingDaysForPeriod(r.service_start_date || r.joining_date, r.term_completion_date, selectedYear, selectedMonth);
            const prb = calcProRataBasic(inputs.basic, wd, daysInMonth);
            const proRataHRA = Math.round((currentHRA / daysInMonth) * wd);
            const proRataMedical = Math.round((r.medical_allowance / daysInMonth) * wd);
            const grossPay = prb + proRataHRA + proRataMedical + inputs.arrear;
            const hraDed = inputs.hraDeduction;
            return s + (hraDed + inputs.medicalDeduction + ptaxOf(inputs, grossPay) + inputs.ta + inputs.idCardCharge + inputs.electricityBill + inputs.otherDeduction);
        }, 0);
    }, [filtered, getRowInputs, selectedMonth, selectedYear, daysInMonth]);

    const totalNetPay = useMemo(() => {
        return filtered.reduce((s, r) => {
            const { inputs, currentHRA } = getRowInputs(r.docName);
            const wd = calcWorkingDaysForPeriod(r.service_start_date || r.joining_date, r.term_completion_date, selectedYear, selectedMonth);
            const prb = calcProRataBasic(inputs.basic, wd, daysInMonth);
            const proRataHRA = Math.round((currentHRA / daysInMonth) * wd);
            const proRataMedical = Math.round((r.medical_allowance / daysInMonth) * wd);
            const grossPay = prb + proRataHRA + proRataMedical + inputs.arrear;
            const hraDed = inputs.hraDeduction;
            const deductions = hraDed + inputs.medicalDeduction + ptaxOf(inputs, grossPay) + inputs.ta + inputs.idCardCharge + inputs.electricityBill + inputs.otherDeduction;
            return s + (grossPay - deductions);
        }, 0);
    }, [filtered, getRowInputs, selectedMonth, selectedYear, daysInMonth]);

    // CSV export dropdown state
    const [showExportDropdown, setShowExportDropdown] = useState(false);
    const exportBtnRef = useRef<HTMLDivElement>(null);
    const [exportDropdownPos, setExportDropdownPos] = useState({ top: 0, right: 0 });

    const openExportDropdown = () => {
        if (exportBtnRef.current) {
            const rect = exportBtnRef.current.getBoundingClientRect();
            setExportDropdownPos({ top: rect.bottom + 4, right: window.innerWidth - rect.right });
        }
        setShowExportDropdown(true);
    };

    // CSV export
    const exportCSV = () => {
        const monthLabel = MONTHS.find(m => m.value === selectedMonth)?.label || "Month";
        const headers = [
            "Emp ID", "Name", "Email ID", "Department", "Designation", "Joining Date", "Term Completion Date", "Project No", "Scheme",
            "Basic", "HRA", "MA", "Arrear", "Gross",
            "HRA Ded", "Medical Ded", "P-Tax", "TA", "ID Card", "Electricity", "Other Ded", "Total Ded", "Net Pay",
            "Bank A/C No", "IFSC Code", "Payment Date", "BMR", "Comment", "Remarks"
        ];
        const rows = pendingRecords.map((r) => {
            const { inputs, currentHRA } = getRowInputs(r.docName);
            const workingDays = calcWorkingDaysForPeriod(r.service_start_date || r.joining_date, r.term_completion_date, selectedYear, selectedMonth);
            const proRataBasic = calcProRataBasic(inputs.basic, workingDays, daysInMonth);
            const proRataHRA = Math.round((currentHRA / daysInMonth) * workingDays);
            const proRataMedical = Math.round((r.medical_allowance / daysInMonth) * workingDays);
            const grossPay = proRataBasic + proRataHRA + proRataMedical + inputs.arrear;
            const pTax = ptaxOf(inputs, grossPay);
            const hraDed = inputs.hraDeduction;
            const deductions = hraDed + inputs.medicalDeduction + pTax + inputs.ta + inputs.idCardCharge + inputs.electricityBill + inputs.otherDeduction;
            const netPay = grossPay - deductions;
            const pNo = (r.project_no || "").trim();
            const scheme = (pNo && schemeNumberMap[pNo] ? schemeNumberMap[pNo].trim() : "") || "";
            return [
                r.employee_id, r.first_name, r.email_id, departmentLabels[r.department] || r.department, r.designation,
                r.joining_date, r.term_completion_date, r.project_no || "—", scheme || "—",
                proRataBasic, proRataHRA, proRataMedical, inputs.arrear, grossPay,
                hraDed, inputs.medicalDeduction, pTax, inputs.ta, inputs.idCardCharge, inputs.electricityBill, inputs.otherDeduction,
                deductions, netPay,
                r.bank_account_number || "—", r.ifsc_code || "—", "—", "—", inputs.comment, inputs.remarks
            ];
        });
        const csv = [headers, ...rows].map(row =>
            row.map(c => `"${String(c).replace(/"/g, '""')}"`).join(",")
        ).join("\n");
        const a = document.createElement("a");
        a.href = URL.createObjectURL(new Blob([csv], { type: "text/csv" }));
        a.download = `Staff_Salary_Unprocessed_${monthLabel}_${selectedYear}.csv`;
        a.click();
    };

    const exportStagingCSV = () => {
        const monthLabel = MONTHS.find(m => m.value === selectedMonth)?.label || "Month";
        const headers = [
            "Emp ID", "Name", "Email ID", "Department", "Designation", "Joining Date", "Term Completion Date", "Project No", "Scheme",
            "Basic", "HRA", "MA", "Arrear", "Gross",
            "HRA Ded", "Medical Ded", "P-Tax", "TA", "ID Card", "Electricity", "Other Ded", "Total Ded", "Net Pay",
            "Bank A/C No", "IFSC Code", "Payment Date", "BMR", "Comment", "Remarks"
        ];
        const rows = filteredStagingRecords.map((rec) => {
            const ud = rec?.salary_user_details ?? {};
            const totalDed = ud.total_deduction ?? ((ud.hra_deduction ?? 0) + (ud.medical_deduction ?? 0) + (ud.p_tax ?? 0) + (ud.ta ?? 0) + (ud.id_card_charge ?? 0) + (ud.electricity_bill ?? 0) + (ud.other_deduction ?? 0));
            return [
                ud.employee_id ?? "", ud.first_name ?? "", ud.email_id ?? "",
                (departmentLabels[ud.department] || ud.department) ?? "", ud.designation ?? "",
                ud.joining_date ?? "", ud.term_completion_date ?? "", rec?.project_no || rec?.projectNumber || "", ud.scheme ?? "",
                ud.pro_rata_basic ?? 0, ud.pro_rata_hra ?? 0, ud.pro_rata_medical ?? 0, ud.arrear ?? 0, ud.gross_pay ?? 0,
                ud.hra_deduction ?? 0, ud.medical_deduction ?? 0, ud.p_tax ?? 0, ud.ta ?? 0, ud.id_card_charge ?? 0, ud.electricity_bill ?? 0, ud.other_deduction ?? 0,
                totalDed, ud.net_pay ?? 0,
                ud.bank_account_number ?? "", ud.ifsc_code ?? "", rec?.payment_date ?? "", rec?.bmr ?? "", ud.comment ?? "", ud.remarks ?? ""
            ];
        });
        const csv = [headers, ...rows].map(row =>
            row.map(c => `"${String(c).replace(/"/g, '""')}"`).join(",")
        ).join("\n");
        const a = document.createElement("a");
        a.href = URL.createObjectURL(new Blob([csv], { type: "text/csv" }));
        a.download = `Salary_Processed_${monthLabel}_${selectedYear}.csv`;
        a.click();
    };

    // Column header helper
    const TH = ({ label, k, align = "left", colSpan = 1, rowSpan = 1, className = "" }: { label: string; k?: SortKey; align?: "left" | "right" | "center"; colSpan?: number; rowSpan?: number; className?: string }) => (
        <th
            colSpan={colSpan}
            rowSpan={rowSpan}
            onClick={k ? () => handleSort(k) : undefined}
            className={cn(
                "whitespace-nowrap border-b border-[#C7D2FE]/70 px-3 py-2 text-[10px] font-extrabold uppercase tracking-wider transition-colors dark:border-[#4A6CF7]/25",
                align === "right" ? "text-right" : align === "center" ? "text-center" : "text-left",
                k && "cursor-pointer hover:bg-[#C7D2FE]/40 hover:text-[#1E3A8A] dark:hover:bg-[#4A6CF7]/20 dark:hover:text-[#C7D2FE]",
                className
            )}
        >
            <span className="inline-flex items-center gap-1 justify-center">
                {label}
                {k && sortKey === k && (
                    sortDir === "asc" ? <ChevronUp className="w-3 h-3 text-[#D97757]" /> : <ChevronDown className="w-3 h-3 text-[#D97757]" />
                )}
            </span>
        </th>
    );

    return (
        <div className="min-h-screen bg-[#FAFAF9] dark:bg-[#18181B] font-sans text-[#3F3F46] dark:text-[#E4E4E7]">
            <main className={cn("w-full space-y-1.5", fullPage ? "mx-auto max-w-[2200px] px-3 py-3" : "px-0 py-0")}>

                {/* Header */}
                <header className="overflow-hidden rounded-lg border border-[#E4E4E7] bg-white shadow-sm dark:border-[#3F3F46] dark:bg-[#27272A]">
                    <div className="h-[3px] bg-gradient-to-r from-[#4A6CF7] via-[#2563EB] to-[#D97757]" />
                    <div className="flex flex-col gap-3 px-4 py-2.5 xl:flex-row xl:items-start xl:justify-between">
                        <div className="flex min-w-0 items-start gap-3">
                            <button
                                onClick={() => (fullPage ? navigate("/salary-module") : navigate(-1))}
                                title={fullPage ? "Back to salary module" : undefined}
                                className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-[#E4E4E7] bg-[#FAFAF9] text-[#71717A] transition-colors hover:border-[#D97757]/30 hover:bg-[#D97757]/10 hover:text-[#D97757] dark:border-[#3F3F46] dark:bg-[#18181B] dark:text-[#A1A1AA]"
                            >
                                <ArrowLeft className="h-4 w-4" />
                            </button>
                            <div className="min-w-0">
                                <div className="mb-1.5 flex flex-wrap items-center gap-2">
                                    <span className="text-[10px] font-extrabold uppercase tracking-[0.14em] text-[#D97757]">
                                        Payroll Workspace
                                    </span>
                                    <span className={cn(
                                        "inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[9px] font-bold uppercase tracking-wide",
                                        isPrepared
                                            ? "bg-emerald-50 text-emerald-700 dark:bg-emerald-950/30 dark:text-emerald-400"
                                            : "bg-amber-50 text-amber-700 dark:bg-amber-950/30 dark:text-amber-400",
                                    )}>
                                        <span className={cn("h-[5px] w-[5px] rounded-full", isPrepared ? "bg-emerald-500" : "bg-amber-500")} />
                                        {isPrepared ? "Prepared & Locked" : "Not Prepared"}
                                    </span>
                                </div>
                                <h1 className="text-[18px] font-extrabold leading-tight tracking-normal text-[#3F3F46] dark:text-[#E4E4E7]">
                                    Salary Module
                                </h1>
                                <p className="mt-0.5 text-[12px] font-medium text-[#71717A] dark:text-[#A1A1AA]">
                                    Generate monthly salary registers and slips for approved project staff.
                                    {currentUser && (
                                        <span className="ml-2 font-mono text-[#2563EB] dark:text-[#60A5FA]">
                                            {currentUser}
                                        </span>
                                    )}
                                </p>
                            </div>
                        </div>

                        <div className="flex flex-wrap items-center gap-2">
                            {/* Payout Cycle Selectors */}
                            <div className="flex h-10 items-center gap-2 rounded-lg border border-[#E4E4E7] bg-[#FAFAF9] px-2 dark:border-[#3F3F46] dark:bg-[#18181B]">
                                <Calendar className="ml-1 h-4 w-4 text-[#2563EB] dark:text-[#60A5FA]" />
                                <select
                                    value={selectedMonth}
                                    onChange={e => setSelectedMonth(parseInt(e.target.value))}
                                    className="h-8 bg-transparent pr-7 text-[12px] font-bold text-[#3F3F46] outline-none dark:text-[#E4E4E7]"
                                >
                                    {MONTHS.map(m => <option key={m.value} value={m.value} className="dark:bg-[#27272A]">{m.label}</option>)}
                                </select>
                                <select
                                    value={selectedYear}
                                    onChange={e => setSelectedYear(parseInt(e.target.value))}
                                    className="h-8 border-l border-[#E4E4E7] bg-transparent pl-2 pr-7 text-[12px] font-bold text-[#3F3F46] outline-none dark:border-[#3F3F46] dark:text-[#E4E4E7]"
                                >
                                    {YEARS.map(y => <option key={y} value={y} className="dark:bg-[#27272A]">{y}</option>)}
                                </select>
                            </div>

                            {/* Unlock Payout Cycle Button */}
                            {isPrepared && (
                                <button
                                    onClick={() => {
                                        const confirm = window.confirm(`Are you sure you want to unlock the salary cycle for ${MONTHS[selectedMonth].label} ${selectedYear}? This will revert it to draft mode and reset any processed salaries for this cycle.`);
                                        if (!confirm) return;
                                        setPreparedCycles(prev => {
                                            const next = { ...prev };
                                            delete next[cycleKey];
                                            safeStorage.setItem("rnd_prepared_salary_cycles", JSON.stringify(next));
                                            return next;
                                        });
                                        safeStorage.removeItem(`rnd_processed_salaries_${selectedYear}-${selectedMonth}`);
                                        setProcessedEmployees(new Set());
                                    }}
                                    className="inline-flex h-10 items-center gap-1.5 rounded-lg border border-[#E4E4E7] bg-white px-3 text-[12px] font-bold text-[#3F3F46] transition-all hover:bg-[#FAFAF9] dark:border-[#3F3F46] dark:bg-[#27272A] dark:text-[#D4D4D8] dark:hover:bg-[#3F3F46]"
                                >
                                    <Unlock className="h-3.5 w-3.5" /> Unlock
                                </button>
                            )}

                            {/* Reset edits button */}
                            {Object.keys(overrides).length > 0 && (
                                <button onClick={resetOverrides}
                                    className="inline-flex h-10 items-center gap-2 rounded-lg border border-red-200 bg-red-50 px-3 text-[12px] font-bold text-red-700 transition-all hover:bg-red-100 dark:border-red-900/50 dark:bg-red-950/20 dark:text-red-400">
                                    <RotateCcw className="h-3.5 w-3.5" /> Reset
                                </button>
                            )}

                            <button onClick={fetchData} disabled={isLoading}
                                className="inline-flex h-10 items-center gap-2 rounded-lg border border-[#E4E4E7] bg-white px-3 text-[12px] font-bold text-[#3F3F46] transition-all hover:bg-[#FAFAF9] disabled:opacity-50 dark:border-[#3F3F46] dark:bg-[#27272A] dark:text-[#D4D4D8] dark:hover:bg-[#3F3F46]">
                                <RefreshCw className={cn("h-3.5 w-3.5 text-[#71717A]", isLoading && "animate-spin")} /> Refresh
                            </button>

                            <div ref={exportBtnRef} className="relative">
                                <div className="inline-flex h-10 rounded-lg shadow-sm overflow-hidden border border-[#D97757]">
                                    <button
                                        onClick={() => { exportCSV(); setShowExportDropdown(false); }}
                                        disabled={filtered.length === 0 || isLoading || !isPrepared}
                                        className="inline-flex items-center gap-2 bg-[#D97757] px-3 text-[12px] font-bold text-white transition-all hover:opacity-90 disabled:cursor-not-allowed disabled:bg-[#F4F4F5] disabled:text-[#A1A1AA] dark:disabled:bg-[#3F3F46] dark:disabled:text-[#71717A]"
                                    >
                                        <Download className="h-3.5 w-3.5" /> Export CSV
                                    </button>
                                    <button
                                        onClick={showExportDropdown ? () => setShowExportDropdown(false) : openExportDropdown}
                                        disabled={isLoading || !isPrepared}
                                        className="inline-flex items-center px-2 bg-[#C4673F] text-white hover:bg-[#B85A35] transition-colors disabled:cursor-not-allowed disabled:bg-[#E4E4E7] disabled:text-[#A1A1AA] dark:disabled:bg-[#3F3F46] dark:disabled:text-[#71717A] border-l border-[#B85A35]"
                                    >
                                        <ChevronDown className={cn("h-3.5 w-3.5 transition-transform", showExportDropdown && "rotate-180")} />
                                    </button>
                                </div>
                            </div>
                            {showExportDropdown && (
                                <>
                                    <div className="fixed inset-0 z-[60]" onClick={() => setShowExportDropdown(false)} />
                                    <div
                                        className="fixed z-[61] w-64 rounded-xl border border-[#E4E4E7] bg-white shadow-2xl dark:border-[#3F3F46] dark:bg-[#27272A] overflow-hidden"
                                        style={{ top: exportDropdownPos.top, right: exportDropdownPos.right }}
                                    >
                                        <div className="px-3 py-2 text-[10px] font-extrabold uppercase tracking-wider text-[#71717A] dark:text-[#A1A1AA] border-b border-[#E4E4E7] dark:border-[#3F3F46]">
                                            Select data to export
                                        </div>
                                        <button
                                            onClick={() => { exportCSV(); setShowExportDropdown(false); }}
                                            disabled={pendingRecords.length === 0 || !isPrepared}
                                            className="flex w-full items-center gap-3 px-4 py-3 text-left text-[13px] font-medium text-[#3F3F46] hover:bg-[#FAFAF9] dark:text-[#E4E4E7] dark:hover:bg-[#3F3F46] disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
                                        >
                                            <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md bg-orange-50 dark:bg-orange-950/20">
                                                <Download className="h-3.5 w-3.5 text-[#D97757]" />
                                            </div>
                                            <div>
                                                <p className="font-bold">Unprocessed Records</p>
                                                <p className="text-[11px] text-[#71717A] dark:text-[#A1A1AA]">{pendingRecords.length} pending staff records</p>
                                            </div>
                                        </button>
                                        <button
                                            onClick={() => { exportStagingCSV(); setShowExportDropdown(false); }}
                                            disabled={filteredStagingRecords.length === 0}
                                            className="flex w-full items-center gap-3 px-4 py-3 text-left text-[13px] font-medium text-[#3F3F46] hover:bg-[#FAFAF9] dark:text-[#E4E4E7] dark:hover:bg-[#3F3F46] disabled:opacity-40 disabled:cursor-not-allowed transition-colors border-t border-[#E4E4E7] dark:border-[#3F3F46]"
                                        >
                                            <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md bg-emerald-50 dark:bg-emerald-950/20">
                                                <Download className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
                                            </div>
                                            <div>
                                                <p className="font-bold">Processed Records</p>
                                                <p className="text-[11px] text-[#71717A] dark:text-[#A1A1AA]">{filteredStagingRecords.length} records from Salary Staging</p>
                                            </div>
                                        </button>
                                    </div>
                                </>
                            )}
                        </div>
                    </div>
                </header>

                {/* Overview — Research vs Consultancy are fully separate payrolls (month/year, register, exports all scope to whichever is active) */}
                <div className="flex flex-col overflow-hidden rounded-xl border border-[#E4E4E7] bg-white shadow-sm dark:border-[#3F3F46] dark:bg-[#27272A] lg:flex-row">
                    <div className="flex shrink-0 flex-col justify-center gap-0.5 border-b border-[#E4E4E7] bg-[#FAFAF9] px-3 py-1.5 dark:border-[#3F3F46] dark:bg-[#18181B]/50 lg:w-[340px] lg:border-b-0 lg:border-r">
                        <div
                            className="flex flex-row gap-0.5 rounded-lg border-2 bg-zinc-200/70 p-0.5 transition-[border-color] duration-300 ease-in-out dark:bg-zinc-800"
                            style={{ borderColor: staffTypeTab === "Research" ? "#4A6CF7" : "#D97757" }}
                            role="tablist"
                            aria-label="Staff type"
                        >
                            {([
                                { key: "Research", color: "#4A6CF7" },
                                { key: "Consultancy", color: "#D97757" },
                            ] as const).map(t => {
                                const active = staffTypeTab === t.key;
                                return (
                                    <button
                                        key={t.key}
                                        role="tab"
                                        aria-selected={active}
                                        onClick={() => setStaffTypeTab(t.key)}
                                        className={cn(
                                            "flex flex-1 items-center justify-center gap-2 whitespace-nowrap rounded-md px-3 py-1 text-[12px] font-bold transition-all duration-300 ease-in-out",
                                            active
                                                ? "bg-white shadow-sm dark:bg-[#27272A]"
                                                : "text-[#71717A] hover:text-[#3F3F46] dark:text-[#A1A1AA] dark:hover:text-[#E4E4E7]"
                                        )}
                                        style={active ? { color: t.color } : undefined}
                                    >
                                        <Briefcase className="h-4 w-4" />
                                        {t.key}
                                        <span
                                            className={cn(
                                                "inline-flex h-5 min-w-[22px] items-center justify-center rounded-full px-1.5 text-[10px] font-bold transition-all duration-300 ease-in-out",
                                                !active && "bg-zinc-300/60 text-zinc-600 dark:bg-zinc-700 dark:text-zinc-300"
                                            )}
                                            style={active ? { backgroundColor: t.color, color: "#fff" } : undefined}
                                        >
                                            {staffCountByType[t.key]}
                                        </span>
                                    </button>
                                );
                            })}
                        </div>
                        <span className="px-1 text-[9px] font-bold uppercase tracking-wider text-[#71717A] dark:text-[#A1A1AA]">
                            {MONTHS[selectedMonth].label} {selectedYear} · {staffTypeTab}
                        </span>
                    </div>

                    {!isLoading && !error && activeStaffRecords.length > 0 && isPrepared && (
                        <div key={staffTypeTab} className="grid flex-1 animate-in fade-in duration-300 grid-cols-2 divide-y divide-[#E4E4E7] dark:divide-[#3F3F46] lg:grid-cols-4 lg:divide-x lg:divide-y-0">
                            {[
                                { label: "Staff Count", value: String(filtered.length), desc: "Approved project employees", accent: "#2563EB", icon: <UserCheck className="h-3 w-3" /> },
                                { label: "Gross Salary Payout", value: fmt(totalEarnings), desc: "Basic + allowance + arrears", accent: "#059669", icon: <IndianRupee className="h-3 w-3" /> },
                                { label: "Total Deductions", value: fmt(totalDeductions), desc: "HRA, medical, taxes & other charges", accent: "#DC2626", icon: <TrendingDown className="h-3 w-3" /> },
                                { label: "Net Payout", value: fmt(totalNetPay), desc: "Final credit statement", accent: "#D97757", icon: <IndianRupee className="h-3 w-3" /> },
                            ].map(card => (
                                <div key={card.label} className="flex flex-col justify-center gap-0.5 px-3 py-1.5">
                                    <p className="flex items-center gap-1 text-[9px] font-extrabold uppercase tracking-wider text-[#71717A] dark:text-[#A1A1AA]">
                                        <span style={{ color: card.accent }}>{card.icon}</span>
                                        <span className="truncate">{card.label}</span>
                                    </p>
                                    <p className="text-[16px] font-extrabold leading-tight tabular-nums tracking-tight" style={{ color: card.accent }}>{card.value}</p>
                                    <p className="truncate text-[9px] font-medium leading-tight text-[#A1A1AA] dark:text-[#71717A]" title={card.desc}>{card.desc}</p>
                                </div>
                            ))}
                        </div>
                    )}
                </div>

                {/* Filter Toolbar & Main Table (Conditional on isPrepared) */}
                {!isLoading && !error && activeStaffRecords.length > 0 && isPrepared && (
                    <>
                        {/* Workflow tabs, progress and filters share one card */}
                        <div className="overflow-hidden rounded-xl border border-[#E4E4E7] bg-white shadow-sm dark:border-[#3F3F46] dark:bg-[#27272A]">
                        {/* Tab Switcher & Progress Bar */}
                        <div className="border-b border-[#CBD5B0] bg-[#E6EBD8] dark:border-[#A3B18A]/30 dark:bg-[#A3B18A]/15">
                            <div className="flex items-center justify-between">
                                <div className="flex">
                                    <button
                                        onClick={() => setActiveTab("pending")}
                                        className={cn(
                                            "relative flex items-center gap-2 px-4 py-1.5 text-[13px] font-bold transition-all border-b-2",
                                            activeTab === "pending"
                                                ? "text-[#C2410C] border-[#D97757] bg-[#D97757]/15 shadow-[inset_0_-2px_0_#D97757] dark:text-[#FDBA74] dark:bg-[#D97757]/20"
                                                : "text-[#5A6B34] border-transparent hover:text-[#2F3B16] hover:bg-[#A3B18A]/25 dark:text-[#C5D2A3] dark:hover:text-[#E3EAD0] dark:hover:bg-[#A3B18A]/20"
                                        )}
                                    >
                                        <Clock className="h-4 w-4" />
                                        Salary To Be Processed
                                        <span className={cn(
                                            "inline-flex h-5 min-w-[20px] items-center justify-center rounded-full px-1.5 text-[10px] font-bold",
                                            activeTab === "pending"
                                                ? "bg-[#D97757] text-white"
                                                : "bg-zinc-100 text-zinc-500 dark:bg-zinc-800 dark:text-zinc-400"
                                        )}>
                                            {pendingRecords.length}
                                        </span>
                                    </button>
                                    <button
                                        onClick={() => setActiveTab("processed")}
                                        className={cn(
                                            "relative flex items-center gap-2 px-4 py-1.5 text-[13px] font-bold transition-all border-b-2",
                                            activeTab === "processed"
                                                ? "text-emerald-700 border-emerald-500 bg-emerald-100 shadow-[inset_0_-2px_0_#10b981] dark:bg-emerald-900/30 dark:text-emerald-300"
                                                : "text-[#5A6B34] border-transparent hover:text-[#2F3B16] hover:bg-[#A3B18A]/25 dark:text-[#C5D2A3] dark:hover:text-[#E3EAD0] dark:hover:bg-[#A3B18A]/20"
                                        )}
                                    >
                                        <CheckCircle2 className="h-4 w-4" />
                                        Salary Processed
                                        <span className={cn(
                                            "inline-flex h-5 min-w-[20px] items-center justify-center rounded-full px-1.5 text-[10px] font-bold",
                                            activeTab === "processed"
                                                ? "bg-emerald-500 text-white"
                                                : "bg-zinc-100 text-zinc-500 dark:bg-zinc-800 dark:text-zinc-400"
                                        )}>
                                            {processedRecords.length}
                                        </span>
                                    </button>
                                    <button
                                        onClick={() => setActiveTab("termending")}
                                        className={cn(
                                            "relative flex items-center gap-2 px-4 py-1.5 text-[13px] font-bold transition-all border-b-2",
                                            activeTab === "termending"
                                                ? "text-amber-700 border-amber-500 bg-amber-100 shadow-[inset_0_-2px_0_#f59e0b] dark:bg-amber-900/30 dark:text-amber-300"
                                                : "text-[#5A6B34] border-transparent hover:text-[#2F3B16] hover:bg-[#A3B18A]/25 dark:text-[#C5D2A3] dark:hover:text-[#E3EAD0] dark:hover:bg-[#A3B18A]/20"
                                        )}
                                    >
                                        <CalendarClock className="h-4 w-4" />
                                        Term Ending / Expired
                                        <span className={cn(
                                            "inline-flex h-5 min-w-[20px] items-center justify-center rounded-full px-1.5 text-[10px] font-bold",
                                            activeTab === "termending"
                                                ? "bg-amber-500 text-white"
                                                : "bg-zinc-100 text-zinc-500 dark:bg-zinc-800 dark:text-zinc-400"
                                        )}>
                                            {termEndingRecords.length}
                                        </span>
                                    </button>
                                    <button
                                        onClick={() => setActiveTab("resigned")}
                                        className={cn(
                                            "relative flex items-center gap-2 px-4 py-1.5 text-[13px] font-bold transition-all border-b-2",
                                            activeTab === "resigned"
                                                ? "text-rose-700 border-rose-500 bg-rose-100 shadow-[inset_0_-2px_0_#f43f5e] dark:bg-rose-900/30 dark:text-rose-300"
                                                : "text-[#5A6B34] border-transparent hover:text-[#2F3B16] hover:bg-[#A3B18A]/25 dark:text-[#C5D2A3] dark:hover:text-[#E3EAD0] dark:hover:bg-[#A3B18A]/20"
                                        )}
                                    >
                                        <LogOut className="h-4 w-4" />
                                        Resigned / Resigning
                                        <span className={cn(
                                            "inline-flex h-5 min-w-[20px] items-center justify-center rounded-full px-1.5 text-[10px] font-bold",
                                            activeTab === "resigned"
                                                ? "bg-rose-500 text-white"
                                                : "bg-zinc-100 text-zinc-500 dark:bg-zinc-800 dark:text-zinc-400"
                                        )}>
                                            {resignedRecords.length}
                                        </span>
                                    </button>
                                    <button
                                        onClick={() => setActiveTab("expired")}
                                        className={cn(
                                            "relative flex items-center gap-2 px-4 py-1.5 text-[13px] font-bold transition-all border-b-2",
                                            activeTab === "expired"
                                                ? "text-violet-700 border-violet-500 bg-violet-100 shadow-[inset_0_-2px_0_#8b5cf6] dark:bg-violet-900/30 dark:text-violet-300"
                                                : "text-[#5A6B34] border-transparent hover:text-[#2F3B16] hover:bg-[#A3B18A]/25 dark:text-[#C5D2A3] dark:hover:text-[#E3EAD0] dark:hover:bg-[#A3B18A]/20"
                                        )}
                                    >
                                        <TimerOff className="h-4 w-4" />
                                        Period Expire
                                        <span className={cn(
                                            "inline-flex h-5 min-w-[20px] items-center justify-center rounded-full px-1.5 text-[10px] font-bold",
                                            activeTab === "expired"
                                                ? "bg-violet-500 text-white"
                                                : "bg-zinc-100 text-zinc-500 dark:bg-zinc-800 dark:text-zinc-400"
                                        )}>
                                            {expiredRecords.length}
                                        </span>
                                    </button>
                                </div>
                                <div className="flex items-center gap-3 px-4">
                                    {isCheckingStatus && (
                                        <span className="flex items-center gap-1.5 text-[11px] font-medium text-[#71717A] dark:text-[#A1A1AA]">
                                            <Loader2 className="h-3 w-3 animate-spin" />
                                            Checking statuses...
                                        </span>
                                    )}
                                    <div className="flex items-center gap-2">
                                        <span className="text-[11px] font-bold text-[#71717A] dark:text-[#A1A1AA]">
                                            {processedRecords.length}/{filtered.length} processed
                                        </span>
                                        <div className="h-2 w-24 overflow-hidden rounded-full bg-zinc-100 dark:bg-zinc-800">
                                            <div
                                                className="h-full rounded-full bg-gradient-to-r from-emerald-400 to-emerald-500 transition-all duration-500"
                                                style={{ width: `${filtered.length > 0 ? (processedRecords.length / filtered.length) * 100 : 0}%` }}
                                            />
                                        </div>
                                    </div>
                                </div>
                            </div>
                        </div>

                        {/* Filter Toolbar */}
                        <div className="flex flex-col items-stretch gap-2 bg-[#FAFAF9] p-2 dark:bg-[#18181B]/50 lg:flex-row lg:items-center">
                            {/* Search */}
                            <div className="relative flex-1">
                                <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#A1A1AA] dark:text-[#71717A]" />
                                <input
                                    type="text"
                                    placeholder="Search by employee details (ID, name, email)..."
                                    value={search}
                                    onChange={e => setSearch(e.target.value)}
                                    className="h-8 w-full rounded-[0.4375rem] border-[1.5px] border-[#E4E4E7] bg-white py-2 pl-10 pr-4 text-[13px] text-[#3F3F46] transition-colors placeholder:text-[#A1A1AA] focus:border-[#4A6CF7] focus:outline-none focus:ring-[3px] focus:ring-[#4A6CF7]/12 dark:border-[#3F3F46] dark:bg-[#27272A] dark:text-[#E4E4E7] dark:placeholder:text-[#71717A]"
                                />
                            </div>

                            {/* Department Dropdown */}
                            <div className={cn("flex h-8 shrink-0 items-center gap-2 rounded-lg border px-3 transition-all", deptFilter !== "All" ? "border-[#4A6CF7] bg-[#EEF2FF] dark:border-[#4A6CF7]/60 dark:bg-[#4A6CF7]/10 ring-2 ring-[#4A6CF7]/10" : "border-[#E4E4E7] bg-[#FAFAF9] dark:border-[#3F3F46] dark:bg-[#18181B]")}>
                                <Building2 className={cn("h-4 w-4", deptFilter !== "All" ? "text-[#4A6CF7]" : "text-[#71717A] dark:text-[#A1A1AA]")} />
                                <span className={cn("whitespace-nowrap text-[11px] font-bold uppercase tracking-widest", deptFilter !== "All" ? "text-[#4A6CF7]" : "text-[#71717A] dark:text-[#A1A1AA]")}>Dept</span>
                                <select
                                    value={deptFilter}
                                    onChange={e => setDeptFilter(e.target.value)}
                                    className="max-w-[180px] bg-transparent py-0.5 pr-7 text-[12px] font-semibold text-[#3F3F46] outline-none dark:text-[#E4E4E7]"
                                >
                                    {departmentOptions.map((department) => (
                                        <option
                                            key={department.value}
                                            value={department.value}
                                            className="dark:bg-[#27272A]"
                                        >
                                            {department.label}
                                        </option>
                                    ))}
                                </select>
                            </div>

                            {/* Designation Dropdown */}
                            <div className={cn("flex h-8 shrink-0 items-center gap-2 rounded-lg border px-3 transition-all", desigFilter !== "All" ? "border-[#4A6CF7] bg-[#EEF2FF] dark:border-[#4A6CF7]/60 dark:bg-[#4A6CF7]/10 ring-2 ring-[#4A6CF7]/10" : "border-[#E4E4E7] bg-[#FAFAF9] dark:border-[#3F3F46] dark:bg-[#18181B]")}>
                                <Briefcase className={cn("h-4 w-4", desigFilter !== "All" ? "text-[#4A6CF7]" : "text-[#71717A] dark:text-[#A1A1AA]")} />
                                <span className={cn("whitespace-nowrap text-[11px] font-bold uppercase tracking-widest", desigFilter !== "All" ? "text-[#4A6CF7]" : "text-[#71717A] dark:text-[#A1A1AA]")}>Role</span>
                                <select
                                    value={desigFilter}
                                    onChange={e => setDesigFilter(e.target.value)}
                                    className="max-w-[180px] bg-transparent py-0.5 pr-7 text-[12px] font-semibold text-[#3F3F46] outline-none dark:text-[#E4E4E7]"
                                >
                                    {designationsList.map(dg => <option key={dg} value={dg} className="dark:bg-[#27272A]">{dg}</option>)}
                                </select>
                            </div>

                            {/* Project Dropdown */}
                            <div className={cn("flex h-8 shrink-0 items-center gap-2 rounded-lg border px-3 transition-all", projectFilter !== "All" ? "border-[#4A6CF7] bg-[#EEF2FF] dark:border-[#4A6CF7]/60 dark:bg-[#4A6CF7]/10 ring-2 ring-[#4A6CF7]/10" : "border-[#E4E4E7] bg-[#FAFAF9] dark:border-[#3F3F46] dark:bg-[#18181B]")}>
                                <FolderKanban className={cn("h-4 w-4", projectFilter !== "All" ? "text-[#4A6CF7]" : "text-[#71717A] dark:text-[#A1A1AA]")} />
                                <span className={cn("whitespace-nowrap text-[11px] font-bold uppercase tracking-widest", projectFilter !== "All" ? "text-[#4A6CF7]" : "text-[#71717A] dark:text-[#A1A1AA]")}>Project</span>
                                <select
                                    value={projectFilter}
                                    onChange={e => setProjectFilter(e.target.value)}
                                    className="max-w-[180px] bg-transparent py-0.5 pr-7 text-[12px] font-semibold text-[#3F3F46] outline-none dark:text-[#E4E4E7]"
                                >
                                    {projectsList.map(pn => <option key={pn} value={pn} className="dark:bg-[#27272A]">{pn}</option>)}
                                </select>
                            </div>

                            {/* Scheme Dropdown */}
                            <div className={cn("flex h-8 shrink-0 items-center gap-2 rounded-lg border px-3 transition-all", schemeFilter !== "All" ? "border-[#4A6CF7] bg-[#EEF2FF] dark:border-[#4A6CF7]/60 dark:bg-[#4A6CF7]/10 ring-2 ring-[#4A6CF7]/10" : "border-[#E4E4E7] bg-[#FAFAF9] dark:border-[#3F3F46] dark:bg-[#18181B]")}>
                                <Tags className={cn("h-4 w-4", schemeFilter !== "All" ? "text-[#4A6CF7]" : "text-[#71717A] dark:text-[#A1A1AA]")} />
                                <span className={cn("whitespace-nowrap text-[11px] font-bold uppercase tracking-widest", schemeFilter !== "All" ? "text-[#4A6CF7]" : "text-[#71717A] dark:text-[#A1A1AA]")}>Scheme</span>
                                <select
                                    value={schemeFilter}
                                    onChange={e => setSchemeFilter(e.target.value)}
                                    className="max-w-[200px] bg-transparent py-0.5 pr-7 text-[12px] font-semibold text-[#3F3F46] outline-none dark:text-[#E4E4E7]"
                                >
                                    {schemesList.map(s => <option key={s} value={s} className="dark:bg-[#27272A]">{s}</option>)}
                                </select>
                            </div>

                            {/* Consultancy → Research converted projects: highlighted in the table, filterable here */}
                            {(() => {
                                const convertedCount = records.filter(r => isConsultancyToResearchProject(r.project_no)).length;
                                return (
                                    <button
                                        type="button"
                                        onClick={() => setConvertedOnly(v => !v)}
                                        title="Staff on projects converted from consultancy to research (highlighted in the table)"
                                        className={cn(
                                            "inline-flex h-8 shrink-0 items-center gap-2 rounded-lg border px-3 text-[12px] font-bold transition-all",
                                            convertedOnly
                                                ? "border-[#1F4D2B] bg-[#1F4D2B] text-white ring-2 ring-[#1F4D2B]/30"
                                                : "border-[#7FA37A] bg-[#EEF5EC] text-[#1F4D2B] hover:bg-[#DDEBD9] dark:border-[#2F5D3A]/70 dark:bg-[#2F5D3A]/20 dark:text-[#BFE0B8]",
                                        )}
                                    >
                                        <span className="h-2.5 w-2.5 rounded-full bg-[#1F4D2B]" />
                                        Consultancy → Research
                                        <span className="inline-flex min-w-5 items-center justify-center rounded-full bg-[#1F4D2B] px-1.5 text-[10px] font-bold text-white">{convertedCount}</span>
                                    </button>
                                );
                            })()}

                            {/* Clear button with filter count */}
                            {(() => {
                                const activeCount = [search, deptFilter !== "All", desigFilter !== "All", projectFilter !== "All", schemeFilter !== "All", convertedOnly].filter(Boolean).length;
                                if (activeCount === 0) return null;
                                return (
                                    <button
                                        onClick={() => { setSearch(""); setDeptFilter("All"); setDesigFilter("All"); setProjectFilter("All"); setSchemeFilter("All"); setConvertedOnly(false); }}
                                        className="inline-flex h-8 shrink-0 items-center gap-1.5 rounded-lg border border-red-200 bg-red-50 px-3 text-[12px] font-bold text-red-700 transition-all hover:bg-red-100 dark:border-red-900/50 dark:bg-red-950/20 dark:text-red-400 dark:hover:bg-red-950/30"
                                    >
                                        <X className="h-3.5 w-3.5" />
                                        Clear
                                        <span className="inline-flex h-5 w-5 items-center justify-center rounded-full bg-red-600 text-[10px] font-bold text-white">{activeCount}</span>
                                    </button>
                                );
                            })()}
                        </div>
                        </div>

                        {/* Processed summary strip */}
                        {activeTab === "processed" && !isLoading && !error && filteredStagingRecords.length > 0 && (() => {
                            let gross = 0, ded = 0, net = 0, paidAmt = 0, paidCount = 0;
                            filteredStagingRecords.forEach((rec: any) => {
                                const ud = rec?.salary_user_details ?? {};
                                gross += Number(ud.gross_pay ?? 0);
                                net += Number(ud.net_pay ?? 0);
                                ded += Number(ud.total_deduction ?? ((ud.hra_deduction ?? 0) + (ud.medical_deduction ?? 0) + (ud.p_tax ?? 0) + (ud.ta ?? 0) + (ud.id_card_charge ?? 0) + (ud.electricity_bill ?? 0) + (ud.other_deduction ?? 0)));
                                if ((rec?.payment_status ?? "").toLowerCase() === "paid") {
                                    paidCount += 1;
                                    paidAmt += Number(rec?.payment_amount ?? 0);
                                }
                            });
                            const cards = [
                                { label: "Employees Processed", value: String(filteredStagingRecords.length), sub: `${paidCount} paid`, tone: "border-l-[#4A6CF7] text-[#1E3A8A] dark:text-[#C7D2FE]" },
                                { label: "Gross Pay", value: `₹ ${fmt(gross)}`, sub: "Total earnings", tone: "border-l-emerald-500 text-emerald-800 dark:text-emerald-300" },
                                { label: "Total Deductions", value: `₹ ${fmt(ded)}`, sub: "All deductions", tone: "border-l-rose-500 text-rose-800 dark:text-rose-300" },
                                { label: "Net Pay", value: `₹ ${fmt(net)}`, sub: "Payable to staff", tone: "border-l-amber-500 text-amber-900 dark:text-amber-300" },
                                { label: "Amount Paid", value: `₹ ${fmt(paidAmt)}`, sub: `${paidCount} of ${filteredStagingRecords.length} paid`, tone: "border-l-teal-500 text-teal-800 dark:text-teal-300" },
                            ];
                            return (
                                <div className="grid grid-cols-2 gap-2 md:grid-cols-3 xl:grid-cols-5">
                                    {cards.map(c => (
                                        <div key={c.label} className={cn("rounded-lg border border-[#E4E4E7] border-l-4 bg-white px-3 py-2 shadow-sm dark:border-[#3F3F46] dark:bg-[#27272A]", c.tone.split(" ")[0])}>
                                            <p className="text-[11px] font-semibold uppercase tracking-wide text-zinc-600 dark:text-zinc-400">{c.label}</p>
                                            <p className={cn("mt-0.5 text-[16px] font-extrabold tabular-nums leading-tight", c.tone.split(" ").slice(1).join(" "))}>{c.value}</p>
                                            <p className="text-[11px] text-zinc-500 dark:text-zinc-400">{c.sub}</p>
                                        </div>
                                    ))}
                                </div>
                            );
                        })()}

                        {/* Table Container */}
                        <Card key={staffTypeTab} className="animate-in fade-in duration-300 overflow-clip rounded-lg border border-[#E4E4E7] bg-white shadow-sm dark:border-[#3F3F46] dark:bg-[#27272A]">
                            <div className="sticky top-0 z-30 grid grid-cols-[1fr_auto_1fr] items-center gap-3 border-b border-[#E4E4E7] bg-[#FAFAF9] px-[22px] py-1.5 dark:border-[#3F3F46] dark:bg-[#27272A]">
                                <div className="flex items-center gap-3 text-[15px] font-bold text-[#3F3F46] dark:text-[#E4E4E7]">
                                    <div className="flex h-7 w-7 items-center justify-center rounded-md bg-blue-50 text-[#2563EB] dark:bg-blue-950/20">
                                        <IndianRupee className="h-3.5 w-3.5" />
                                    </div>
                                    Salary Register
                                    <span className="ml-1 inline-flex items-center rounded-full bg-blue-100 dark:bg-blue-900/30 px-2.5 py-0.5 text-[11px] font-bold text-blue-700 dark:text-blue-300">
                                        {activeTab === "processed" ? filteredStagingRecords.length : displayedRecords.length} {(activeTab === "processed" ? filteredStagingRecords.length : displayedRecords.length) === 1 ? 'record' : 'records'}
                                    </span>
                                </div>
                                {/* Horizontal-scroll arrows of the table below render here (see HScrollArea) */}
                                <div id="salary-register-scroll-controls" className="flex min-h-8 items-center justify-center" />
                                <div className="flex items-center justify-self-end gap-2">
                                    <span className="text-[11px] font-bold uppercase tracking-wide text-[#71717A] dark:text-[#A1A1AA]">
                                        {MONTHS[selectedMonth].label} {selectedYear}
                                    </span>
                                    {/* Open full-page in new tab */}
                                    {!fullPage && (
                                        <button
                                            onClick={() => window.open("/salary-module/register", "_blank", "noopener,noreferrer")}
                                            title="Open Salary Register in full page (new tab)"
                                            className="inline-flex items-center gap-1.5 rounded-lg border border-[#E4E4E7] bg-white px-2.5 py-1.5 text-[11px] font-bold text-[#3F3F46] transition-all hover:border-[#4A6CF7]/40 hover:bg-[#EEF2FF] hover:text-[#2563EB] dark:border-[#3F3F46] dark:bg-[#27272A] dark:text-[#D4D4D8] dark:hover:border-[#4A6CF7]/40 dark:hover:bg-[#4A6CF7]/10 dark:hover:text-[#A5B4FC] shadow-sm"
                                        >
                                            <ExternalLink className="h-3.5 w-3.5" />
                                            Full Page
                                        </button>
                                    )}
                                </div>
                            </div>
                            <CardContent className="p-0">
                                {isLoading ? (
                                    <div className="py-24 text-center">
                                        <Loader2 className="mx-auto h-10 w-10 animate-spin text-[#4A6CF7]" />
                                        <p className="mt-4 text-sm font-medium text-[#71717A] dark:text-[#A1A1AA]">Loading approved staff record profiles...</p>
                                    </div>
                                ) : error ? (
                                    <div className="py-16 text-center">
                                        <AlertCircle className="w-12 h-12 text-red-500 mx-auto mb-3" />
                                        <p className="text-sm font-bold text-red-600 dark:text-red-400 mb-1">Failed to load staff list</p>
                                        <p className="text-xs text-red-400 max-w-md mx-auto break-all bg-red-50 dark:bg-red-950/20 p-3 rounded-lg border border-red-200 dark:border-red-900/30">{error}</p>
                                        <button onClick={fetchData} className="mt-5 text-sm text-[#D97757] hover:underline font-bold">Try again</button>
                                    </div>
                                ) : activeTab === "resigned" ? (
                                    <>
                                        {resignedError && (
                                            <div className="flex items-center gap-2 border-b border-amber-200 bg-amber-50 px-4 py-2 text-xs font-medium text-amber-700 dark:border-amber-900/40 dark:bg-amber-950/20 dark:text-amber-400">
                                                <AlertCircle className="h-4 w-4" />
                                                Could not load resignation data ({resignedError}). Resigned staff are not being excluded from salary processing.
                                            </div>
                                        )}
                                        {resignedRecords.length === 0 ? (
                                            <div className="py-24 text-center">
                                                <LogOut className="w-12 h-12 text-zinc-300 dark:text-zinc-600 mx-auto mb-3" />
                                                <p className="text-base font-bold text-zinc-900 dark:text-white mb-1">No resigned staff</p>
                                                <p className="text-sm text-zinc-400 dark:text-zinc-500 max-w-md mx-auto">
                                                    No {staffTypeTab.toLowerCase()} staff have a resignation in process or completed.
                                                </p>
                                            </div>
                                        ) : (
                                            <HScrollArea controlsTargetId="salary-register-scroll-controls" className="overflow-x-auto max-h-[calc(100vh-280px)] overflow-y-auto scroll-smooth">
                                                <table className="w-full min-w-[1100px] border-collapse text-left leading-tight">
                                                    <thead className="sticky top-0 z-20 bg-[#E6EBD8] text-[10px] font-extrabold uppercase tracking-wider text-[#4A5A28] dark:bg-[#2A3320] dark:text-[#C5D2A3]">
                                                        <tr className="border-b border-[#CBD5B0] dark:border-[#A3B18A]/30">
                                                            <th className="w-10 px-3 py-2">#</th>
                                                            <th className="px-3 py-2">Emp ID</th>
                                                            <th className="px-3 py-2">Full Name</th>
                                                            <th className="px-3 py-2">Role &amp; Department</th>
                                                            <th className="px-3 py-2">Project</th>
                                                            <th className="px-3 py-2">Service Period</th>
                                                            <th className="px-3 py-2">Resignation</th>
                                                            <th className="px-3 py-2">Status</th>
                                                            <th className="px-3 py-2 text-right">Action</th>
                                                        </tr>
                                                    </thead>
                                                    <tbody>
                                                        {resignedRecords.map((r, i) => {
                                                            const info = resignedMap[r.employee_id];
                                                            const pNo = (r.project_no || "").trim();
                                                            const scheme = (pNo && schemeNumberMap[pNo]) || "";
                                                            const done = !!info?.completed;
                                                            const resignDate = info?.resignation_date || info?.last_working_date;
                                                            return (
                                                                <tr
                                                                    key={r.employee_id}
                                                                    className="border-b border-[#EEF0E6] align-middle transition-colors odd:bg-white even:bg-[#FAFBF6] hover:bg-[#F1F4E8] dark:border-[#3F3F46]/60 dark:odd:bg-transparent dark:even:bg-white/[0.02] dark:hover:bg-[#A3B18A]/10"
                                                                >
                                                                    <td className="px-3 py-1.5 text-xs font-semibold tabular-nums text-zinc-400">{i + 1}</td>

                                                                    {/* Emp ID */}
                                                                    <td className="whitespace-nowrap px-3 py-1.5">
                                                                        <button
                                                                            type="button"
                                                                            onClick={e => { e.stopPropagation(); setHistoryFor({ id: r.employee_id, name: r.first_name }); }}
                                                                            title="View full salary history"
                                                                            className="font-mono text-[12px] font-bold text-[#2563EB] hover:underline dark:text-[#A5B4FC]"
                                                                        >
                                                                            {r.employee_id}
                                                                        </button>
                                                                    </td>

                                                                    {/* Full name */}
                                                                    <td className="px-3 py-1.5">
                                                                        <button
                                                                            type="button"
                                                                            onClick={e => { e.stopPropagation(); setHistoryFor({ id: r.employee_id, name: r.first_name }); }}
                                                                            title="View full salary history"
                                                                            className="group flex items-center gap-2 text-left"
                                                                        >
                                                                            <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-[#E6EBD8] text-[11px] font-bold text-[#5A6B34] ring-1 ring-[#CBD5B0] dark:bg-[#A3B18A]/20 dark:text-[#C5D2A3] dark:ring-[#A3B18A]/30">
                                                                                {r.first_name.charAt(0).toUpperCase()}
                                                                            </span>
                                                                            <span className="whitespace-nowrap text-[13px] font-semibold text-zinc-900 group-hover:text-[#5A6B34] group-hover:underline dark:text-zinc-100">{r.first_name}</span>
                                                                        </button>
                                                                    </td>

                                                                    {/* Role & department */}
                                                                    <td className="max-w-[260px] px-3 py-1.5">
                                                                        <span className="block truncate text-[13px] font-medium text-zinc-800 dark:text-zinc-100" title={r.designation}>{r.designation || "—"}</span>
                                                                        <span className="block truncate text-[11px] text-zinc-500 dark:text-zinc-400">
                                                                            {r.department && r.department !== "—" ? <DepartmentName name={r.department} /> : "—"}
                                                                        </span>
                                                                    </td>

                                                                    {/* Project & scheme */}
                                                                    <td className="px-3 py-1.5">
                                                                        <span className="block font-mono text-[12px] text-zinc-800 dark:text-zinc-100">{r.project_no || "—"}</span>
                                                                        <span className="mt-0.5 inline-flex items-center rounded bg-[#F1F4E8] px-1.5 text-[10px] leading-4 font-semibold text-[#5A6B34] ring-1 ring-[#CBD5B0] dark:bg-[#A3B18A]/15 dark:text-[#C5D2A3] dark:ring-[#A3B18A]/30">
                                                                            Scheme {scheme || "—"}
                                                                        </span>
                                                                    </td>

                                                                    {/* Service period */}
                                                                    <td className="whitespace-nowrap px-3 py-1.5 text-[12px] leading-tight">
                                                                        <span className="block text-zinc-800 dark:text-zinc-100">{fmtDate(r.joining_date)}</span>
                                                                        <span className="block text-zinc-500 dark:text-zinc-400">to {r.term_completion_date ? fmtDate(r.term_completion_date) : "—"}</span>
                                                                    </td>

                                                                    {/* Resignation */}
                                                                    <td className="whitespace-nowrap px-3 py-1.5 leading-tight">
                                                                        {info?.resignation ? (
                                                                            <a
                                                                                href={`/project-staff-resignation?edit=${encodeURIComponent(info.resignation)}&fromSalary=true`}
                                                                                target="_blank"
                                                                                rel="noopener noreferrer"
                                                                                title="Open resignation details, commitment and payments in a new tab"
                                                                                className="inline-flex items-center gap-1 font-mono text-[12px] font-bold text-[#2563EB] hover:underline dark:text-[#A5B4FC]"
                                                                            >
                                                                                {info.resignation}
                                                                                <ExternalLink className="h-3 w-3" />
                                                                            </a>
                                                                        ) : <span className="text-zinc-400">—</span>}
                                                                        <span className="block text-[11px] text-zinc-500 dark:text-zinc-400">
                                                                            {resignDate ? fmtDate(resignDate) : "—"}
                                                                        </span>
                                                                    </td>

                                                                    {/* Status */}
                                                                    <td className="whitespace-nowrap px-3 py-1.5 leading-tight">
                                                                        <span className={cn(
                                                                            "inline-flex items-center gap-1.5 rounded-full px-2 py-0.5 text-[11px] font-bold ring-1 ring-inset",
                                                                            done
                                                                                ? "bg-rose-50 text-rose-700 ring-rose-600/20 dark:bg-rose-950/30 dark:text-rose-300 dark:ring-rose-400/20"
                                                                                : "bg-amber-50 text-amber-700 ring-amber-600/20 dark:bg-amber-950/30 dark:text-amber-300 dark:ring-amber-400/20"
                                                                        )}>
                                                                            <span className={cn("h-1.5 w-1.5 rounded-full", done ? "bg-rose-500" : "bg-amber-500")} />
                                                                            {done ? "Resigned" : "In process"}
                                                                        </span>
                                                                        {info?.state && (
                                                                            <span className="mt-0.5 block text-[11px] text-zinc-500 dark:text-zinc-400">{info.state}</span>
                                                                        )}
                                                                        {(() => {
                                                                            const d = lastWorkingDateOf(r);
                                                                            const label = d ? d.toLocaleDateString("en-IN", { month: "short", year: "numeric" }) : null;
                                                                            const payableNow = isPayableResigned(r);
                                                                            let note: string | null = null;
                                                                            if (!payableNow) {
                                                                                note = label
                                                                                    ? `Salary held from ${label} until approved`
                                                                                    : "Salary held until approved";
                                                                            } else if (label) {
                                                                                note = isApprovedResignation(r)
                                                                                    ? `Payable up to ${label}`
                                                                                    : `Payable before ${label} (pending approval)`;
                                                                            }
                                                                            return note ? (
                                                                                <span className="mt-0.5 block max-w-[180px] text-[10.5px] italic leading-tight text-zinc-400 dark:text-zinc-500">{note}</span>
                                                                            ) : null;
                                                                        })()}
                                                                    </td>

                                                                    {/* Action: pay the final salary of an approved resignation */}
                                                                    <td className="whitespace-nowrap px-3 py-1.5 text-right">
                                                                        {(() => {
                                                                            const payRec = filtered.find(x => x.employee_id === r.employee_id);
                                                                            const alreadyPaid = processedEmployees.has(r.employee_id);
                                                                            if (!isPayableResigned(r)) {
                                                                                const lwd = lastWorkingDateOf(r);
                                                                                if (isApprovedResignation(r) && lwd) {
                                                                                    // Approved, but they left before the selected month: their final salary belongs to their last month
                                                                                    const label = lwd.toLocaleDateString("en-IN", { month: "short", year: "numeric" });
                                                                                    if (paidInLastMonth[r.employee_id] === true) {
                                                                                        return (
                                                                                            <span title={`Salary for ${label} is already processed`} className="inline-flex items-center rounded bg-emerald-50 px-1.5 py-0.5 text-[10.5px] font-bold text-emerald-700 ring-1 ring-inset ring-emerald-600/20 dark:bg-emerald-950/30 dark:text-emerald-300">
                                                                                                Paid for {label}
                                                                                            </span>
                                                                                        );
                                                                                    }
                                                                                    if (paidInLastMonth[r.employee_id] === undefined) {
                                                                                        return <span className="text-[11px] text-zinc-400">Checking {label}…</span>;
                                                                                    }
                                                                                    return (
                                                                                        <button
                                                                                            type="button"
                                                                                            title={`Last working day ${lwd.toLocaleDateString("en-IN")}: open ${label} to pay the final salary`}
                                                                                            onClick={() => {
                                                                                                setSelectedYear(lwd.getFullYear());
                                                                                                setSelectedMonth(lwd.getMonth());
                                                                                                setSearch(r.employee_id);
                                                                                            }}
                                                                                            className="inline-flex items-center gap-1.5 rounded-lg border border-[#D97757]/50 bg-[#FFF3EC] px-3 py-1 text-[11.5px] font-bold text-[#B8532F] transition-colors hover:bg-[#D97757] hover:text-white dark:bg-[#D97757]/15 dark:text-[#F0A98C]"
                                                                                        >
                                                                                            <IndianRupee className="h-3.5 w-3.5" /> Pay for {label}
                                                                                        </button>
                                                                                    );
                                                                                }
                                                                                return (
                                                                                    <span className="text-[11px] text-zinc-400" title="Payable once the resignation is approved">
                                                                                        Not payable yet{info?.state ? <span className="block text-[10.5px] text-zinc-400/90">resignation: {info.state}</span> : null}
                                                                                    </span>
                                                                                );
                                                                            }
                                                                            if (alreadyPaid) {
                                                                                return <span className="inline-flex items-center rounded bg-emerald-50 px-1.5 py-0.5 text-[10.5px] font-bold text-emerald-700 ring-1 ring-inset ring-emerald-600/20 dark:bg-emerald-950/30 dark:text-emerald-300">Paid this month</span>;
                                                                            }
                                                                            if (!payRec) {
                                                                                return <span className="text-[11px] text-zinc-400" title="No working days in the selected month">No pay this month</span>;
                                                                            }
                                                                            // Defensive guard: never let the selected month's resignation-month-or-later
                                                                            // pay through here unless the resignation is approved, even if some other
                                                                            // state drifted — only months strictly before the resignation month pass.
                                                                            const d = lastWorkingDateOf(r);
                                                                            const selectedMonthStart = new Date(selectedYear, selectedMonth, 1);
                                                                            const resignationMonthStart = d ? new Date(d.getFullYear(), d.getMonth(), 1) : null;
                                                                            const isBeforeResignationMonth = !resignationMonthStart || selectedMonthStart < resignationMonthStart;
                                                                            if (!isBeforeResignationMonth && !isApprovedResignation(r)) {
                                                                                return (
                                                                                    <span className="text-[11px] text-zinc-400" title="Payable once the resignation is approved">
                                                                                        Held until approved
                                                                                    </span>
                                                                                );
                                                                            }
                                                                            const monthLabel = selectedMonthStart.toLocaleDateString("en-IN", { month: "short", year: "numeric" });
                                                                            return (
                                                                                <button
                                                                                    type="button"
                                                                                    disabled={loadingEmpId === "__bulk__"}
                                                                                    title={`Pay salary for ${monthLabel}`}
                                                                                    onClick={() => {
                                                                                        // Same payment flow as the Pending tab, for this person only
                                                                                        setActiveTab("pending");
                                                                                        setSelectedEmpIds(new Set([r.employee_id]));
                                                                                        void handlePaySelected([payRec]);
                                                                                    }}
                                                                                    className="inline-flex items-center gap-1.5 rounded-lg bg-[#D97757] px-3 py-1 text-[11.5px] font-bold text-white shadow-sm transition-colors hover:bg-[#c66a4e] disabled:cursor-not-allowed disabled:opacity-50"
                                                                                >
                                                                                    <IndianRupee className="h-3.5 w-3.5" /> Pay for {monthLabel}
                                                                                </button>
                                                                            );
                                                                        })()}
                                                                    </td>
                                                                </tr>
                                                            );
                                                        })}
                                                    </tbody>
                                                </table>
                                            </HScrollArea>
                                        )}
                                    </>
                                ) : activeTab === "expired" ? (
                                    <>
                                        <div className="flex items-center gap-2 border-b border-violet-200 bg-violet-50 px-4 py-2 text-xs font-medium text-violet-700 dark:border-violet-900/40 dark:bg-violet-950/20 dark:text-violet-300">
                                            <Info className="h-4 w-4 shrink-0" />
                                            Staff with more than {MAX_SERVICE_MONTHS} months of service. Reappointment is required, and they are excluded from the salary register until then.
                                        </div>
                                        {expiredRecords.length === 0 ? (
                                            <div className="py-24 text-center">
                                                <TimerOff className="w-12 h-12 text-zinc-300 dark:text-zinc-600 mx-auto mb-3" />
                                                <p className="text-base font-bold text-zinc-900 dark:text-white mb-1">No expired periods</p>
                                                <p className="text-sm text-zinc-400 dark:text-zinc-500 max-w-md mx-auto">
                                                    No {staffTypeTab.toLowerCase()} staff have worked more than {MAX_SERVICE_MONTHS} months.
                                                </p>
                                            </div>
                                        ) : (
                                            <HScrollArea controlsTargetId="salary-register-scroll-controls" className="overflow-x-auto max-h-[calc(100vh-280px)] overflow-y-auto scroll-smooth">
                                                <table className="min-w-full table-auto border-collapse divide-y divide-[#E4E4E7] dark:divide-[#3F3F46]">
                                                    <thead className="sticky top-0 z-20 bg-[#EEF2FF] text-[10px] font-extrabold uppercase tracking-wider text-[#1E3A8A] dark:bg-[#1E3A8A]/18 dark:text-[#C7D2FE]">
                                                        <tr>
                                                            {["#", "Emp ID", "Full Name", "Department", "Role", "Project No", "Scheme", "Working Months", "Gap Period", "Status"].map(h => (
                                                                <th key={h} className="whitespace-nowrap px-3 py-3 text-left">{h}</th>
                                                            ))}
                                                        </tr>
                                                    </thead>
                                                    <tbody className="divide-y divide-[#F4F4F5] dark:divide-[#3F3F46]/80">
                                                        {expiredRecords.map((r, i) => {
                                                            const pNo = (r.project_no || "").trim();
                                                            const summary = tenureSummaryMap[r.employee_id];
                                                            const months = getMonthsWorked(r);
                                                            return (
                                                                <tr key={r.employee_id} className="hover:bg-blue-50/50 dark:hover:bg-[#27272A]">
                                                                    <td className="px-3 py-2 text-xs font-semibold text-zinc-400">{i + 1}</td>
                                                                    <td className="px-3 py-2 text-xs font-mono font-bold whitespace-nowrap">
                                                                        <button type="button" onClick={e => { e.stopPropagation(); setHistoryFor({ id: r.employee_id, name: r.first_name }); }} title="View full salary history" className="text-[#2563EB] hover:underline dark:text-[#A5B4FC]">{r.employee_id}</button>
                                                                    </td>
                                                                    <td className="px-3 py-2 text-sm font-semibold whitespace-nowrap">
                                                                        <button type="button" onClick={e => { e.stopPropagation(); setHistoryFor({ id: r.employee_id, name: r.first_name }); }} title="View full salary history" className="hover:text-[#2563EB] hover:underline">{r.first_name}</button>
                                                                    </td>
                                                                    <td className="px-3 py-2 text-xs whitespace-nowrap"><DepartmentName name={r.department} /></td>
                                                                    <td className="px-3 py-2 text-xs whitespace-nowrap">{r.designation || "—"}</td>
                                                                    <td className="px-3 py-2 text-xs whitespace-nowrap">{r.project_no || "—"}</td>
                                                                    <td className="px-3 py-2 text-xs whitespace-nowrap">{(pNo && schemeNumberMap[pNo]) || "—"}</td>
                                                                    <td className="px-3 py-2 text-xs font-bold tabular-nums whitespace-nowrap">{months}m</td>
                                                                    <td className="px-3 py-2 text-xs whitespace-nowrap">
                                                                        {summary && summary.total_gap_days > 0 ? (
                                                                            <span
                                                                                title={summary.gap_ranges.map(g => `${g.from} to ${g.to} (${g.days}d)`).join(", ")}
                                                                                className="rounded border border-amber-200 bg-amber-50 px-1.5 py-0.5 text-[10px] font-semibold text-amber-700 dark:border-amber-900/40 dark:bg-amber-950/30 dark:text-amber-400"
                                                                            >
                                                                                {summary.total_gap_days}d gap
                                                                            </span>
                                                                        ) : <span className="text-zinc-400">No gap</span>}
                                                                    </td>
                                                                    <td className="px-3 py-2 whitespace-nowrap">
                                                                        <span className="inline-flex items-center rounded-full bg-violet-50 px-2.5 py-0.5 text-[11px] font-bold text-violet-700 dark:bg-violet-950/30 dark:text-violet-300">
                                                                            Reappointment required
                                                                        </span>
                                                                    </td>
                                                                </tr>
                                                            );
                                                        })}
                                                    </tbody>
                                                </table>
                                            </HScrollArea>
                                        )}
                                    </>
                                ) : activeTab === "processed" ? (
                                    filteredStagingRecords.length === 0 ? (
                                        <div className="py-24 text-center">
                                            <CheckCircle2 className="w-12 h-12 text-zinc-300 dark:text-zinc-600 mx-auto mb-3" />
                                            <p className="text-base font-bold text-zinc-900 dark:text-white mb-1">No processed salaries yet</p>
                                            <p className="text-sm text-zinc-400 dark:text-zinc-500 max-w-md mx-auto">
                                                No salary payments have been processed for this period. Switch to the &ldquo;Salary To Be Processed&rdquo; tab to process payments.
                                            </p>
                                        </div>
                                    ) : (
                                        <HScrollArea controlsTargetId="salary-register-scroll-controls" className="overflow-x-auto max-h-[calc(100vh-280px)] overflow-y-auto scroll-smooth">
                                            <table className="min-w-[4600px] table-auto border-collapse divide-y divide-[#E4E4E7] dark:divide-[#3F3F46]">
                                                <thead className="border-r border-[#C7D2FE]/70 whitespace-nowrap sticky top-0 z-20 bg-[#EEF2FF] text-[11px] font-extrabold uppercase tracking-wider text-[#1E3A8A]  dark:text-[#1E3A8A] dark:text-[#C7D2FE]">
                                                    <tr className="border-b border-emerald-200 dark:border-emerald-900/40">
                                                        {/* Fixed identity columns */}
                                                        <th rowSpan={2} className="whitespace-nowrap w-[48px] min-w-[48px] sticky left-0 z-30 bg-[#EEF2FF]  border-r border-[#C7D2FE] dark:border-[#C7D2FE]/40 px-3 py-2 text-left">#</th>
                                                        <th rowSpan={2} className="whitespace-nowrap w-[120px] min-w-[120px] sticky left-[48px] z-30 bg-[#EEF2FF]  border-r border-[#C7D2FE] dark:border-[#C7D2FE]/40 px-3 py-2 text-left">Emp ID</th>
                                                        <th rowSpan={2} className="whitespace-nowrap w-[190px] min-w-[190px] sticky left-[168px] z-30 bg-[#EEF2FF]  border-r border-[#C7D2FE] dark:border-[#C7D2FE]/40 px-3 py-2 text-left shadow-[4px_0_8px_-3px_rgba(0,0,0,0.1)]">Name</th>
                                                        <th rowSpan={2} className="whitespace-nowrap px-3 py-2 text-left min-w-[200px] border-r border-[#C7D2FE] dark:border-[#C7D2FE]/40">Email ID</th>
                                                        <th rowSpan={2} className="whitespace-nowrap px-3 py-2 text-left min-w-[160px] border-r border-[#C7D2FE] dark:border-[#C7D2FE]/40">Department</th>
                                                        <th rowSpan={2} className="whitespace-nowrap px-3 py-2 text-left min-w-[160px] border-r border-[#C7D2FE] dark:border-[#C7D2FE]/40">Designation</th>
                                                        <th rowSpan={2} className="whitespace-nowrap px-3 py-2 text-left min-w-[100px] border-r border-[#C7D2FE] dark:border-[#C7D2FE]/40">Joining Date</th>
                                                        <th rowSpan={2} className="whitespace-nowrap px-3 py-2 text-left min-w-[100px] border-r border-[#C7D2FE] dark:border-[#C7D2FE]/40">Exit Date</th>
                                                        <th rowSpan={2} className="whitespace-nowrap px-3 py-2 text-left min-w-[110px] border-r border-[#C7D2FE] dark:border-[#C7D2FE]/40">Project No</th>
                                                        <th rowSpan={2} className="whitespace-nowrap px-3 py-2 text-left min-w-[110px] border-r border-[#C7D2FE] dark:border-[#C7D2FE]/40">Scheme</th>
                                                        <th rowSpan={2} className="whitespace-nowrap px-3 py-2 text-left min-w-[80px] border-r border-[#C7D2FE] dark:border-[#C7D2FE]/40">Period</th>
                                                        <th rowSpan={2} className="whitespace-nowrap px-3 py-2 text-left min-w-[130px] border-r border-[#C7D2FE] dark:border-[#C7D2FE]/40">Bank A/C No</th>
                                                        <th rowSpan={2} className="whitespace-nowrap px-3 py-2 text-left min-w-[110px] border-r border-[#C7D2FE] dark:border-[#C7D2FE]/40">IFSC Code</th>
                                                        <th rowSpan={2} className="whitespace-nowrap px-3 py-2 text-center min-w-[70px] border-r border-[#C7D2FE] dark:border-[#C7D2FE]/40">Hostel</th>
                                                        {/* Earnings group */}
                                                        <th colSpan={9} className="border-r border-[#C7D2FE]/70 whitespace-nowrap px-3 py-2 text-center bg-[#EEF2FF] text-[#1E3A8A] dark:text-[#C7D2FE] border-b border-[#C7D2FE] dark:border-[#C7D2FE]/40">Earnings (₹)</th>
                                                        {/* Deductions group */}
                                                        <th colSpan={8} className="border-r border-[#C7D2FE]/70 whitespace-nowrap px-3 py-2 text-center bg-[#EEF2FF] text-[#1E3A8A] dark:text-[#C7D2FE] border-b border-[#C7D2FE] dark:border-[#C7D2FE]/40">Deductions (₹)</th>
                                                        {/* Net */}
                                                        <th rowSpan={2} className="whitespace-nowrap px-3 py-2 text-right min-w-[110px] bg-[#EEF2FF] text-[#1E3A8A] dark:text-[#C7D2FE] border-l border-r border-[#C7D2FE] dark:border-[#C7D2FE]/40 font-bold">Net Pay (₹)</th>
                                                        {/* Payment info */}
                                                        <th rowSpan={2} className="whitespace-nowrap px-3 py-2 text-right min-w-[120px] border-r border-[#C7D2FE] dark:border-[#C7D2FE]/40">Commit Amt (₹)</th>
                                                        <th rowSpan={2} className="whitespace-nowrap px-3 py-2 text-right min-w-[120px] border-r border-[#C7D2FE] dark:border-[#C7D2FE]/40">Pay Amt (₹)</th>
                                                        <th rowSpan={2} className="whitespace-nowrap px-3 py-2 text-left min-w-[160px] border-r border-[#C7D2FE] dark:border-[#C7D2FE]/40">Payment Particular</th>
                                                        <th rowSpan={2} className="whitespace-nowrap px-3 py-2 text-left min-w-[110px] border-r border-[#C7D2FE] dark:border-[#C7D2FE]/40">Payment Date</th>
                                                        <th rowSpan={2} className="whitespace-nowrap px-3 py-2 text-center min-w-[120px] border-r border-[#C7D2FE] dark:border-[#C7D2FE]/40">Payment Status</th>
                                                        <th rowSpan={2} className="whitespace-nowrap px-3 py-2 text-center min-w-[100px] border-r border-[#C7D2FE] dark:border-[#C7D2FE]/40">Status</th>
                                                        <th rowSpan={2} className="whitespace-nowrap px-3 py-2 text-left min-w-[110px] border-r border-[#C7D2FE] dark:border-[#C7D2FE]/40">BMR</th>
                                                        <th rowSpan={2} className="whitespace-nowrap px-3 py-2 text-left min-w-[130px] border-r border-[#C7D2FE] dark:border-[#C7D2FE]/40">Frap App ID</th>
                                                        <th rowSpan={2} className="whitespace-nowrap px-3 py-2 text-left min-w-[180px] border-r border-[#C7D2FE] dark:border-[#C7D2FE]/40">Comment</th>
                                                        <th rowSpan={2} className="whitespace-nowrap px-3 py-2 text-left min-w-[180px] border-r border-[#C7D2FE] dark:border-[#C7D2FE]/40">Remarks</th>
                                                        <th rowSpan={2} className="whitespace-nowrap px-3 py-2 text-center min-w-[90px]">Payslip</th>
                                                    </tr>
                                                    <tr className="bg-[#EEF2FF] dark:bg-emerald-950/30">
                                                        {/* Earnings sub-headers */}
                                                        <th className="border-r border-[#C7D2FE]/70 whitespace-nowrap px-3 py-2 text-right min-w-[100px] bg-[#EEF2FF] text-[#1E3A8A] dark:text-[#C7D2FE]">Basic</th>
                                                        <th className="border-r border-[#C7D2FE]/70 whitespace-nowrap px-3 py-2 text-right min-w-[90px] bg-[#EEF2FF] text-[#1E3A8A] dark:text-[#C7D2FE]">HRA</th>
                                                        <th className="border-r border-[#C7D2FE]/70 whitespace-nowrap px-3 py-2 text-center min-w-[70px] bg-[#EEF2FF] text-[#1E3A8A] dark:text-[#C7D2FE]">HRA (%)</th>
                                                        <th className="border-r border-[#C7D2FE]/70 whitespace-nowrap px-3 py-2 text-center min-w-[70px] bg-[#EEF2FF] text-[#1E3A8A] dark:text-[#C7D2FE]">Days</th>
                                                        <th className="border-r border-[#C7D2FE]/70 whitespace-nowrap px-3 py-2 text-right min-w-[100px] bg-[#EEF2FF] text-[#1E3A8A] dark:text-[#C7D2FE]">Pro Rata Basic</th>
                                                        <th className="border-r border-[#C7D2FE]/70 whitespace-nowrap px-3 py-2 text-right min-w-[100px] bg-[#EEF2FF] text-[#1E3A8A] dark:text-[#C7D2FE]">Pro Rata HRA</th>
                                                        <th className="border-r border-[#C7D2FE]/70 whitespace-nowrap px-3 py-2 text-right min-w-[100px] bg-[#EEF2FF] text-[#1E3A8A] dark:text-[#C7D2FE]">Pro Rata Medical</th>
                                                        <th className="border-r border-[#C7D2FE]/70 whitespace-nowrap px-3 py-2 text-right min-w-[90px] bg-[#EEF2FF] text-[#1E3A8A] dark:text-[#C7D2FE]">Arrear</th>
                                                        <th className="whitespace-nowrap px-3 py-2 text-right min-w-[100px] bg-[#EEF2FF] text-[#1E3A8A] dark:text-[#C7D2FE] font-bold border-r border-[#C7D2FE] dark:border-[#C7D2FE]/40">Gross</th>
                                                        {/* Deductions sub-headers */}
                                                        <th className="border-r border-[#C7D2FE]/70 whitespace-nowrap px-3 py-2 text-right min-w-[90px] bg-[#EEF2FF] text-[#1E3A8A] dark:text-[#C7D2FE]">HRA Ded</th>
                                                        <th className="border-r border-[#C7D2FE]/70 whitespace-nowrap px-3 py-2 text-right min-w-[90px] bg-[#EEF2FF] text-[#1E3A8A] dark:text-[#C7D2FE]">Medical</th>
                                                        <th className="border-r border-[#C7D2FE]/70 whitespace-nowrap px-3 py-2 text-right min-w-[80px] bg-[#EEF2FF] text-[#1E3A8A] dark:text-[#C7D2FE]">P-Tax</th>
                                                        <th className="border-r border-[#C7D2FE]/70 whitespace-nowrap px-3 py-2 text-right min-w-[80px] bg-[#EEF2FF] text-[#1E3A8A] dark:text-[#C7D2FE]">TA</th>
                                                        <th className="border-r border-[#C7D2FE]/70 whitespace-nowrap px-3 py-2 text-right min-w-[80px] bg-[#EEF2FF] text-[#1E3A8A] dark:text-[#C7D2FE]">ID Card</th>
                                                        <th className="border-r border-[#C7D2FE]/70 whitespace-nowrap px-3 py-2 text-right min-w-[80px] bg-[#EEF2FF] text-[#1E3A8A] dark:text-[#C7D2FE]">Electr.</th>
                                                        <th className="border-r border-[#C7D2FE]/70 whitespace-nowrap px-3 py-2 text-right min-w-[80px] bg-[#EEF2FF] text-[#1E3A8A] dark:text-[#C7D2FE]">Other</th>
                                                        <th className="whitespace-nowrap px-3 py-2 text-right min-w-[90px] bg-[#EEF2FF] text-[#1E3A8A] dark:text-[#C7D2FE] font-bold border-r border-[#C7D2FE] dark:border-[#C7D2FE]/40">Total Ded</th>
                                                    </tr>
                                                </thead>
                                                <tbody className="divide-y divide-[#E4E4E7] dark:divide-zinc-800/80 text-[12px]">
                                                    {filteredStagingRecords.map((rec, i) => {
                                                        const ud = rec?.salary_user_details ?? {};
                                                        const isPaid = (rec?.payment_status ?? "").toLowerCase() === "paid";
                                                        const totalDed = ud.total_deduction ?? ((ud.hra_deduction ?? 0) + (ud.medical_deduction ?? 0) + (ud.p_tax ?? 0) + (ud.ta ?? 0) + (ud.id_card_charge ?? 0) + (ud.electricity_bill ?? 0) + (ud.other_deduction ?? 0));
                                                        const rowBg = i % 2 === 0 ? "bg-white dark:bg-zinc-900" : "bg-[#FAFAFA] dark:bg-zinc-900/60";
                                                        return (
                                                            <tr key={i} className={cn("transition-colors hover:bg-[#EEF2FF] dark:hover:bg-emerald-950/10", rowBg)}>
                                                                <td className={cn("border-r border-[#F4F4F5] dark:border-[#3F3F46]/80 sticky left-0 z-10 px-3 py-2 text-xs text-zinc-400 tabular-nums w-[48px] min-w-[48px]", rowBg)}>{i + 1}</td>
                                                                <td className={cn("border-r border-[#F4F4F5] dark:border-[#3F3F46]/80 sticky left-[48px] z-10 px-3 py-2 font-mono text-xs text-[#4A6CF7] dark:text-[#A5B4FC] w-[120px] min-w-[120px] whitespace-nowrap", rowBg)}>{ud.employee_id ? <button type="button" onClick={e => { e.stopPropagation(); setHistoryFor({ id: ud.employee_id, name: ud.first_name ?? "" }); }} title="View full salary history" className="font-mono hover:underline">{ud.employee_id}</button> : "—"}</td>
                                                                <td className={cn("border-r border-[#F4F4F5] dark:border-[#3F3F46]/80 sticky left-[168px] z-10 px-3 py-2 font-semibold text-zinc-900 dark:text-white w-[190px] min-w-[190px] shadow-[4px_0_8px_-3px_rgba(0,0,0,0.05)] whitespace-nowrap", rowBg)}>{ud.employee_id ? <button type="button" onClick={e => { e.stopPropagation(); setHistoryFor({ id: ud.employee_id, name: ud.first_name ?? "" }); }} title="View full salary history" className="hover:text-[#2563EB] hover:underline">{ud.first_name ?? "—"}</button> : (ud.first_name ?? "—")}</td>
                                                                <td className="border-r border-[#F4F4F5] dark:border-[#3F3F46]/80 px-3 py-2 text-zinc-500 dark:text-zinc-400 whitespace-nowrap">{ud.email_id ?? "—"}</td>
                                                                <td className="border-r border-[#F4F4F5] dark:border-[#3F3F46]/80 px-3 py-2 text-zinc-700 dark:text-zinc-300 whitespace-nowrap">{ud.department ? <DepartmentName name={ud.department} /> : "—"}</td>
                                                                <td className="border-r border-[#F4F4F5] dark:border-[#3F3F46]/80 px-3 py-2 text-zinc-700 dark:text-zinc-300 whitespace-nowrap">{ud.designation ?? "—"}</td>
                                                                <td className="border-r border-[#F4F4F5] dark:border-[#3F3F46]/80 px-3 py-2 text-zinc-500 dark:text-zinc-400 whitespace-nowrap">{ud.joining_date ?? "—"}</td>
                                                                <td className="border-r border-[#F4F4F5] dark:border-[#3F3F46]/80 px-3 py-2 text-zinc-500 dark:text-zinc-400 whitespace-nowrap">{ud.term_completion_date ?? "—"}</td>
                                                                <td className={cn("px-3 py-2 border-r border-[#F4F4F5] dark:border-[#3F3F46]/80 font-mono text-xs whitespace-nowrap", isPaid ? "font-bold text-[#3F3F46] dark:text-[#E4E4E7] bg-emerald-50 dark:text-[#3F3F46] dark:text-[#E4E4E7] dark:bg-emerald-950/30" : "text-[#4A6CF7] dark:text-[#A5B4FC]")}>{ud.project_no || rec?.project_no || rec?.projectNumber || "—"}</td>
                                                                <td className="border-r border-[#F4F4F5] dark:border-[#3F3F46]/80 px-3 py-2 text-zinc-600 dark:text-zinc-400 whitespace-nowrap">{ud.scheme || "—"}</td>
                                                                <td className="border-r border-[#F4F4F5] dark:border-[#3F3F46]/80 px-3 py-1.5 text-zinc-500 dark:text-zinc-400 whitespace-nowrap">{(rec?.salary_year_month ?? "").replace("_", " ")}</td>
                                                                <td className="border-r border-[#F4F4F5] dark:border-[#3F3F46]/80 px-3 py-1.5 font-mono text-xs text-zinc-600 dark:text-zinc-400 whitespace-nowrap">{ud.bank_account_number || "—"}</td>
                                                                <td className="border-r border-[#F4F4F5] dark:border-[#3F3F46]/80 px-3 py-1.5 font-mono text-xs text-zinc-600 dark:text-zinc-400 whitespace-nowrap">{ud.ifsc_code || "—"}</td>
                                                                <td className="border-r border-[#F4F4F5] dark:border-[#3F3F46]/80 px-3 py-2.5 text-center text-zinc-600 dark:text-zinc-400 whitespace-nowrap">{ud.hostel ?? "—"}</td>
                                                                {/* Earnings */}
                                                                <td className="border-r border-[#F4F4F5] dark:border-[#3F3F46]/80 px-3 py-2.5 text-right tabular-nums text-[#3F3F46] dark:text-[#E4E4E7] whitespace-nowrap">{fmt(ud.basic_salary ?? 0)}</td>
                                                                <td className="border-r border-[#F4F4F5] dark:border-[#3F3F46]/80 px-3 py-2.5 text-right tabular-nums text-[#3F3F46] dark:text-[#E4E4E7] whitespace-nowrap">{fmt(ud.hra ?? 0)}</td>
                                                                <td className="border-r border-[#F4F4F5] dark:border-[#3F3F46]/80 px-3 py-2.5 text-center tabular-nums text-zinc-600 dark:text-zinc-400">{ud.hra_percent != null ? `${ud.hra_percent}%` : "—"}</td>
                                                                <td className="border-r border-[#F4F4F5] dark:border-[#3F3F46]/80 px-3 py-2.5 text-center tabular-nums text-zinc-600 dark:text-zinc-400">{ud.working_days ?? "—"}</td>
                                                                <td className="border-r border-[#F4F4F5] dark:border-[#3F3F46]/80 px-3 py-2.5 text-right tabular-nums text-[#3F3F46] dark:text-[#E4E4E7] whitespace-nowrap">{fmt(ud.pro_rata_basic ?? 0)}</td>
                                                                <td className="border-r border-[#F4F4F5] dark:border-[#3F3F46]/80 px-3 py-2.5 text-right tabular-nums text-[#3F3F46] dark:text-[#E4E4E7] whitespace-nowrap">{fmt(ud.pro_rata_hra ?? 0)}</td>
                                                                <td className="border-r border-[#F4F4F5] dark:border-[#3F3F46]/80 px-3 py-2.5 text-right tabular-nums text-[#3F3F46] dark:text-[#E4E4E7] whitespace-nowrap">{fmt(ud.pro_rata_medical ?? 0)}</td>
                                                                <td className="border-r border-[#F4F4F5] dark:border-[#3F3F46]/80 px-3 py-2.5 text-right tabular-nums text-[#3F3F46] dark:text-[#E4E4E7] whitespace-nowrap">{fmt(ud.arrear ?? 0)}</td>
                                                                <td className="px-3 py-2.5 text-right tabular-nums font-bold text-[#3F3F46] dark:text-[#E4E4E7] border-r border-[#F4F4F5] dark:border-[#3F3F46]/80 whitespace-nowrap">{fmt(ud.gross_pay ?? 0)}</td>
                                                                {/* Deductions */}
                                                                <td className="border-r border-[#F4F4F5] dark:border-[#3F3F46]/80 px-3 py-2.5 text-right tabular-nums text-[#3F3F46] dark:text-[#E4E4E7] whitespace-nowrap">{fmt(ud.hra_deduction ?? 0)}</td>
                                                                <td className="border-r border-[#F4F4F5] dark:border-[#3F3F46]/80 px-3 py-2.5 text-right tabular-nums text-[#3F3F46] dark:text-[#E4E4E7] whitespace-nowrap">{fmt(ud.medical_deduction ?? 0)}</td>
                                                                <td className="border-r border-[#F4F4F5] dark:border-[#3F3F46]/80 px-3 py-2.5 text-right tabular-nums text-[#3F3F46] dark:text-[#E4E4E7] whitespace-nowrap">{fmt(ud.p_tax ?? 0)}</td>
                                                                <td className="border-r border-[#F4F4F5] dark:border-[#3F3F46]/80 px-3 py-2.5 text-right tabular-nums text-[#3F3F46] dark:text-[#E4E4E7] whitespace-nowrap">{fmt(ud.ta ?? 0)}</td>
                                                                <td className="border-r border-[#F4F4F5] dark:border-[#3F3F46]/80 px-3 py-2.5 text-right tabular-nums text-[#3F3F46] dark:text-[#E4E4E7] whitespace-nowrap">{fmt(ud.id_card_charge ?? 0)}</td>
                                                                <td className="border-r border-[#F4F4F5] dark:border-[#3F3F46]/80 px-3 py-2.5 text-right tabular-nums text-[#3F3F46] dark:text-[#E4E4E7] whitespace-nowrap">{fmt(ud.electricity_bill ?? 0)}</td>
                                                                <td className="border-r border-[#F4F4F5] dark:border-[#3F3F46]/80 px-3 py-2.5 text-right tabular-nums text-[#3F3F46] dark:text-[#E4E4E7] whitespace-nowrap">{fmt(ud.other_deduction ?? 0)}</td>
                                                                <td className="px-3 py-2.5 text-right tabular-nums font-bold text-[#3F3F46] dark:text-[#E4E4E7] border-r border-[#F4F4F5] dark:border-[#3F3F46]/80 whitespace-nowrap">{fmt(totalDed)}</td>
                                                                {/* Net */}
                                                                <td className="px-3 py-2.5 text-right tabular-nums font-bold text-[#3F3F46] dark:text-[#E4E4E7] border-r border-[#F4F4F5] dark:border-[#3F3F46]/80 whitespace-nowrap">{fmt(ud.net_pay ?? 0)}</td>
                                                                {/* Payment */}
                                                                <td className="border-r border-[#F4F4F5] dark:border-[#3F3F46]/80 px-3 py-2.5 text-right tabular-nums text-zinc-700 dark:text-zinc-300 whitespace-nowrap">{fmt(rec?.commitAmount ?? 0)}</td>
                                                                <td className="border-r border-[#F4F4F5] dark:border-[#3F3F46]/80 px-3 py-2.5 text-right tabular-nums text-zinc-700 dark:text-zinc-300 whitespace-nowrap">{fmt(rec?.payment_amount ?? 0)}</td>
                                                                <td className="border-r border-[#F4F4F5] dark:border-[#3F3F46]/80 px-3 py-1.5 text-zinc-600 dark:text-zinc-400">{rec?.payment_particular ?? "—"}</td>
                                                                <td className="border-r border-[#F4F4F5] dark:border-[#3F3F46]/80 px-3 py-1.5 text-zinc-600 dark:text-zinc-400 whitespace-nowrap">{rec?.payment_date ?? "—"}</td>
                                                                <td className="border-r border-[#F4F4F5] dark:border-[#3F3F46]/80 px-3 py-1.5 text-center">
                                                                    <div className="flex flex-col items-center gap-1">
                                                                        <span className={cn("inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-bold", isPaid ? "bg-emerald-50 text-emerald-700 dark:bg-emerald-950/30 dark:text-emerald-400" : "bg-zinc-100 text-zinc-500 dark:bg-zinc-800 dark:text-zinc-400")}>
                                                                            {isPaid && <CheckCircle2 className="w-3 h-3" />}
                                                                            {rec?.payment_status ?? "—"}
                                                                        </span>
                                                                        {dlqCheckResults[i]?.errors?.length ? (
                                                                            <span
                                                                                title={dlqCheckResults[i].errors.map((e: any) => e.why || e.error_message).join("\n")}
                                                                                className="inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-bold bg-red-50 text-red-700 dark:bg-red-950/30 dark:text-red-400"
                                                                            >
                                                                                <XCircle className="w-3 h-3" /> Rejected
                                                                            </span>
                                                                        ) : (
                                                                            <button
                                                                                onClick={() => checkForDlqRejection(i, rec)}
                                                                                disabled={dlqCheckResults[i]?.checking}
                                                                                title="Check if the ledger rejected this payment after acceptance"
                                                                                className="text-[9px] font-semibold text-zinc-400 hover:text-[#D97757] dark:text-zinc-500 dark:hover:text-[#D97757] underline decoration-dotted disabled:opacity-50"
                                                                            >
                                                                                {dlqCheckResults[i]?.checking ? "Checking…" : "Check rejection"}
                                                                            </button>
                                                                        )}
                                                                    </div>
                                                                </td>
                                                                <td className="border-r border-[#F4F4F5] dark:border-[#3F3F46]/80 px-3 py-1.5 text-center">
                                                                    <span className="inline-flex items-center rounded-full px-2 py-0.5 text-[11px] font-bold bg-zinc-100 text-zinc-600 dark:bg-zinc-800 dark:text-zinc-300">{rec?.status ?? "—"}</span>
                                                                </td>
                                                                <td className="border-r border-[#F4F4F5] dark:border-[#3F3F46]/80 px-3 py-1.5 text-zinc-500 dark:text-zinc-400">{rec?.bmr ?? "—"}</td>
                                                                <td className="border-r border-[#F4F4F5] dark:border-[#3F3F46]/80 px-3 py-1.5 font-mono text-xs text-zinc-500 dark:text-zinc-400">{rec?.frapAppId ?? "—"}</td>
                                                                <td className="border-r border-[#F4F4F5] dark:border-[#3F3F46]/80 px-3 py-1.5 text-zinc-500 dark:text-zinc-400">{ud.comment ?? "—"}</td>
                                                                <td className="border-r border-[#F4F4F5] dark:border-[#3F3F46]/80 px-3 py-1.5 text-zinc-500 dark:text-zinc-400">{ud.remarks ?? "—"}</td>
                                                                {/* Payslip */}
                                                                <td className="border-r border-[#F4F4F5] dark:border-[#3F3F46]/80 px-3 py-2.5 text-center">
                                                                    {(() => {
                                                                        const matched = records.find(sr => sr.employee_id === ud.employee_id);
                                                                        return (
                                                                            <button
                                                                                onClick={() => matched && setSelectedSlipRecord(matched)}
                                                                                disabled={!matched}
                                                                                title={matched ? "Generate Pay Slip" : "Staff record not found for this month"}
                                                                                className="inline-flex items-center gap-1 px-2 py-1.5 rounded-lg border border-orange-200 dark:border-orange-900/50 bg-orange-50/40 dark:bg-orange-950/20 text-orange-600 dark:text-orange-400 hover:bg-[#D97757] hover:text-white dark:hover:bg-[#D97757] dark:hover:text-white transition-all shadow-sm active:scale-95 text-[11px] font-bold disabled:opacity-40 disabled:cursor-not-allowed disabled:hover:bg-orange-50/40 disabled:hover:text-orange-600"
                                                                            >
                                                                                <Eye className="w-3 h-3" />
                                                                                Slip
                                                                            </button>
                                                                        );
                                                                    })()}
                                                                </td>
                                                            </tr>
                                                        );
                                                    })}
                                                </tbody>
                                                <tfoot className="sticky bottom-0 z-20 bg-zinc-50 dark:bg-zinc-950 border-t-2 border-zinc-200 dark:border-zinc-700 text-[11px] font-bold uppercase tracking-wide">
                                                    <tr>
                                                        <td colSpan={13} className="px-3 py-2 sticky left-0 bg-zinc-50 dark:bg-zinc-950 text-zinc-500 dark:text-zinc-400">{filteredStagingRecords.length} payments</td>
                                                        {/* Earnings totals */}
                                                        <td className="border-r border-[#F4F4F5] dark:border-[#3F3F46]/80 px-3 py-2 text-right tabular-nums text-[#3F3F46] dark:text-[#E4E4E7] whitespace-nowrap">{fmt(filteredStagingRecords.reduce((s, r) => s + (r?.salary_user_details?.basic_salary ?? 0), 0))}</td>
                                                        <td className="border-r border-[#F4F4F5] dark:border-[#3F3F46]/80 px-3 py-2 text-right tabular-nums text-[#3F3F46] dark:text-[#E4E4E7] whitespace-nowrap">{fmt(filteredStagingRecords.reduce((s, r) => s + (r?.salary_user_details?.hra ?? 0), 0))}</td>
                                                        <td className="border-r border-[#F4F4F5] dark:border-[#3F3F46]/80 px-3 py-2"></td>
                                                        <td className="border-r border-[#F4F4F5] dark:border-[#3F3F46]/80 px-3 py-2"></td>
                                                        <td className="border-r border-[#F4F4F5] dark:border-[#3F3F46]/80 px-3 py-2 text-right tabular-nums text-[#3F3F46] dark:text-[#E4E4E7] whitespace-nowrap">{fmt(filteredStagingRecords.reduce((s, r) => s + (r?.salary_user_details?.pro_rata_basic ?? 0), 0))}</td>
                                                        <td className="border-r border-[#F4F4F5] dark:border-[#3F3F46]/80 px-3 py-2 text-right tabular-nums text-[#3F3F46] dark:text-[#E4E4E7] whitespace-nowrap">{fmt(filteredStagingRecords.reduce((s, r) => s + (r?.salary_user_details?.pro_rata_hra ?? 0), 0))}</td>
                                                        <td className="border-r border-[#F4F4F5] dark:border-[#3F3F46]/80 px-3 py-2 text-right tabular-nums text-[#3F3F46] dark:text-[#E4E4E7] whitespace-nowrap">{fmt(filteredStagingRecords.reduce((s, r) => s + (r?.salary_user_details?.pro_rata_medical ?? 0), 0))}</td>
                                                        <td className="border-r border-[#F4F4F5] dark:border-[#3F3F46]/80 px-3 py-2 text-right tabular-nums text-[#3F3F46] dark:text-[#E4E4E7] whitespace-nowrap">{fmt(filteredStagingRecords.reduce((s, r) => s + (r?.salary_user_details?.arrear ?? 0), 0))}</td>
                                                        <td className="border-r border-[#F4F4F5] dark:border-[#3F3F46]/80 px-3 py-2 text-right tabular-nums text-[#3F3F46] dark:text-[#E4E4E7] whitespace-nowrap">{fmt(filteredStagingRecords.reduce((s, r) => s + (r?.salary_user_details?.gross_pay ?? 0), 0))}</td>
                                                        {/* Deductions totals */}
                                                        <td className="border-r border-[#F4F4F5] dark:border-[#3F3F46]/80 px-3 py-2 text-right tabular-nums text-[#3F3F46] dark:text-[#E4E4E7] whitespace-nowrap">{fmt(filteredStagingRecords.reduce((s, r) => s + (r?.salary_user_details?.hra_deduction ?? 0), 0))}</td>
                                                        <td className="border-r border-[#F4F4F5] dark:border-[#3F3F46]/80 px-3 py-2 text-right tabular-nums text-[#3F3F46] dark:text-[#E4E4E7] whitespace-nowrap">{fmt(filteredStagingRecords.reduce((s, r) => s + (r?.salary_user_details?.medical_deduction ?? 0), 0))}</td>
                                                        <td className="border-r border-[#F4F4F5] dark:border-[#3F3F46]/80 px-3 py-2 text-right tabular-nums text-[#3F3F46] dark:text-[#E4E4E7] whitespace-nowrap">{fmt(filteredStagingRecords.reduce((s, r) => s + (r?.salary_user_details?.p_tax ?? 0), 0))}</td>
                                                        <td className="border-r border-[#F4F4F5] dark:border-[#3F3F46]/80 px-3 py-2 text-right tabular-nums text-[#3F3F46] dark:text-[#E4E4E7] whitespace-nowrap">{fmt(filteredStagingRecords.reduce((s, r) => s + (r?.salary_user_details?.ta ?? 0), 0))}</td>
                                                        <td className="border-r border-[#F4F4F5] dark:border-[#3F3F46]/80 px-3 py-2 text-right tabular-nums text-[#3F3F46] dark:text-[#E4E4E7] whitespace-nowrap">{fmt(filteredStagingRecords.reduce((s, r) => s + (r?.salary_user_details?.id_card_charge ?? 0), 0))}</td>
                                                        <td className="border-r border-[#F4F4F5] dark:border-[#3F3F46]/80 px-3 py-2 text-right tabular-nums text-[#3F3F46] dark:text-[#E4E4E7] whitespace-nowrap">{fmt(filteredStagingRecords.reduce((s, r) => s + (r?.salary_user_details?.electricity_bill ?? 0), 0))}</td>
                                                        <td className="border-r border-[#F4F4F5] dark:border-[#3F3F46]/80 px-3 py-2 text-right tabular-nums text-[#3F3F46] dark:text-[#E4E4E7] whitespace-nowrap">{fmt(filteredStagingRecords.reduce((s, r) => s + (r?.salary_user_details?.other_deduction ?? 0), 0))}</td>
                                                        <td className="border-r border-[#F4F4F5] dark:border-[#3F3F46]/80 px-3 py-2 text-right tabular-nums text-[#3F3F46] dark:text-[#E4E4E7] whitespace-nowrap">{fmt(filteredStagingRecords.reduce((s, r) => s + (r?.salary_user_details?.total_deduction ?? ((r?.salary_user_details?.hra_deduction ?? 0) + (r?.salary_user_details?.medical_deduction ?? 0) + (r?.salary_user_details?.p_tax ?? 0) + (r?.salary_user_details?.ta ?? 0) + (r?.salary_user_details?.id_card_charge ?? 0) + (r?.salary_user_details?.electricity_bill ?? 0) + (r?.salary_user_details?.other_deduction ?? 0))), 0))}</td>
                                                        {/* Net total */}
                                                        <td className="px-3 py-2 text-right tabular-nums text-[#3F3F46] dark:text-[#E4E4E7] border-r border-[#F4F4F5] dark:border-[#3F3F46]/80 whitespace-nowrap">{fmt(filteredStagingRecords.reduce((s, r) => s + (r?.salary_user_details?.net_pay ?? 0), 0))}</td>
                                                        {/* Payment totals */}
                                                        <td className="border-r border-[#F4F4F5] dark:border-[#3F3F46]/80 px-3 py-2 text-right tabular-nums text-zinc-700 dark:text-zinc-300 whitespace-nowrap">{fmt(filteredStagingRecords.reduce((s, r) => s + (r?.commitAmount ?? 0), 0))}</td>
                                                        <td className="border-r border-[#F4F4F5] dark:border-[#3F3F46]/80 px-3 py-2 text-right tabular-nums text-zinc-700 dark:text-zinc-300 whitespace-nowrap">{fmt(filteredStagingRecords.reduce((s, r) => s + (r?.payment_amount ?? 0), 0))}</td>
                                                        <td colSpan={8} className="px-3 py-2 bg-zinc-50 dark:bg-zinc-950"></td>
                                                    </tr>
                                                </tfoot>
                                            </table>
                                        </HScrollArea>
                                    )
                                ) : pendingRecords.length === 0 ? (
                                    <div className="py-24 text-center">
                                        {processedRecords.length > 0 ? (
                                            <>
                                                <CheckCircle2 className="w-12 h-12 text-emerald-400 dark:text-emerald-500 mx-auto mb-3" />
                                                <p className="text-base font-bold text-emerald-700 dark:text-emerald-400 mb-1">All salaries processed!</p>
                                                <p className="text-sm text-zinc-400 dark:text-zinc-500 max-w-md mx-auto">
                                                    All {processedRecords.length} salary payments have been processed. Switch to the &ldquo;Salary Processed&rdquo; tab to review.
                                                </p>
                                            </>
                                        ) : (
                                            <>
                                                <User className="w-12 h-12 text-zinc-300 dark:text-zinc-600 mx-auto mb-3" />
                                                <p className="text-base font-bold text-zinc-900 dark:text-white mb-1">No staff found</p>
                                                <p className="text-sm text-zinc-400 dark:text-zinc-500 max-w-md mx-auto">
                                                    {search || deptFilter !== "All" || desigFilter !== "All" || projectFilter !== "All" || schemeFilter !== "All"
                                                        ? "No staff matches the specified filters. Try clearing your parameters."
                                                        : `No approved Project Staff Details records found for ${currentUser || "your account"} in the selected period.`}
                                                </p>
                                            </>
                                        )}
                                    </div>
                                ) : (
                                    <HScrollArea controlsTargetId="salary-register-scroll-controls" className="overflow-x-auto max-h-[calc(100vh-280px)] overflow-y-auto scroll-smooth">
                                        <table className="min-w-[2400px] table-auto border-collapse divide-y divide-[#E4E4E7] dark:divide-[#3F3F46]">
                                            <thead className="sticky top-0 z-20 bg-[#EEF2FF] text-[10px] font-extrabold uppercase tracking-wider text-[#1E3A8A] dark:bg-[#1E3A8A]/18 dark:text-[#C7D2FE]">
                                                <tr className="border-b border-[#C7D2FE]/70 bg-[#EEF2FF] dark:border-[#4A6CF7]/25 dark:bg-[#1E3A8A]/18">
                                                    {/* Checkbox select-all — shown on pending and termending tabs */}
                                                    {(activeTab === "pending" || activeTab === "termending") && (
                                                        <th rowSpan={2} className="w-[44px] min-w-[44px] border-r border-[#C7D2FE]/70 px-3 py-2 text-center dark:border-[#4A6CF7]/25 sticky left-0 z-30 bg-[#EEF2FF] dark:bg-[#1e293b]">
                                                            <input
                                                                type="checkbox"
                                                                title="Select all"
                                                                checked={displayedRecords.length > 0 && displayedRecords.every(r => selectedEmpIds.has(r.employee_id))}
                                                                onChange={e => {
                                                                    if (e.target.checked) {
                                                                        setSelectedEmpIds(new Set(displayedRecords.map(r => r.employee_id)));
                                                                    } else {
                                                                        setSelectedEmpIds(new Set());
                                                                    }
                                                                }}
                                                                className="h-4 w-4 rounded border-zinc-300 text-[#4A6CF7] cursor-pointer"
                                                            />
                                                        </th>
                                                    )}
                                                    <th rowSpan={2} className={cn("min-w-[48px] border-r border-[#C7D2FE]/70 px-3 py-2 text-left dark:border-[#4A6CF7]/25 z-30 bg-[#EEF2FF] dark:bg-[#1e293b]", (activeTab === "pending" || activeTab === "termending") ? "w-[48px] sticky left-[44px]" : "w-[48px] sticky left-0")}>#</th>
                                                    <th rowSpan={2} className={cn("w-[120px] min-w-[120px] border-r border-[#C7D2FE]/70 px-3 py-2 text-left dark:border-[#4A6CF7]/25 z-30 bg-[#EEF2FF] dark:bg-[#1e293b]", (activeTab === "pending" || activeTab === "termending") ? "sticky left-[92px]" : "sticky left-[48px]")}>Emp ID</th>
                                                    <th rowSpan={2} className={cn("w-[200px] min-w-[200px] border-r border-[#C7D2FE]/70 px-3 py-2 text-left dark:border-[#4A6CF7]/25 z-30 bg-[#EEF2FF] dark:bg-[#1e293b] shadow-[4px_0_8px_-3px_rgba(0,0,0,0.1)]", (activeTab === "pending" || activeTab === "termending") ? "sticky left-[212px]" : "sticky left-[168px]")}>Full Name</th>
                                                    <th rowSpan={2} className="px-3 py-2 text-left">Email ID</th>
                                                    <th rowSpan={2} className="px-3 py-2 text-left">Department</th>
                                                    <th rowSpan={2} className="px-3 py-2 text-left">Role</th>
                                                    <th rowSpan={2} className="px-3 py-2 text-left">Joining</th>
                                                    <th rowSpan={2} className="px-3 py-2 text-left">Exit Date</th>
                                                    <th rowSpan={2} className="px-3 py-2 text-left">Project No</th>
                                                    <th rowSpan={2} className="px-3 py-2 text-left">Scheme</th>
                                                    <th rowSpan={2} className="px-3 py-2 text-left">Bank A/C No</th>
                                                    <th rowSpan={2} className="px-3 py-2 text-left">IFSC Code</th>
                                                    <th rowSpan={2} className="px-3 py-2 text-left">Gap Period</th>
                                                    <th rowSpan={2} className="px-3 py-2 text-center">Hostel</th>

                                                    {/* Earnings section */}
                                                    <th colSpan={9} className="px-3 py-2 bg-emerald-50/50 dark:bg-emerald-950/20 text-emerald-800 dark:text-emerald-400 text-center border-b border-zinc-200 dark:border-zinc-800">Earnings Details (₹)</th>

                                                    {/* Deductions section */}
                                                    <th colSpan={8} className="px-3 py-2 bg-red-50/50 dark:bg-red-950/20 text-red-800 dark:text-red-400 text-center border-b border-zinc-200 dark:border-zinc-800">Deductions Details (₹)</th>

                                                    <th rowSpan={2} className="px-4 py-2 text-right font-bold text-amber-800 dark:text-amber-400 bg-amber-50/20 dark:bg-amber-950/10 border-l border-r border-zinc-200 dark:border-zinc-800">Net Pay (₹)</th>
                                                    <th rowSpan={2} className="px-3 py-2 text-left">Comment</th>
                                                    <th rowSpan={2} className="px-3 py-2 text-left border-r border-zinc-200 dark:border-zinc-800">Remarks</th>
                                                    <th rowSpan={2} className="px-3 py-2 text-center bg-zinc-50 dark:bg-zinc-950 shadow-sm min-w-[160px]">
                                                        {(activeTab === "pending" || activeTab === "termending") && selectedEmpIds.size > 0 ? (
                                                            <button
                                                                onClick={() => handlePaySelected(displayedRecords.filter(r => selectedEmpIds.has(r.employee_id)))}
                                                                disabled={loadingEmpId === "__bulk__"}
                                                                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-600 text-white text-[11px] font-bold hover:bg-emerald-700 transition-all shadow-sm disabled:opacity-60"
                                                            >
                                                                {loadingEmpId === "__bulk__" ? <Loader2 className="w-3 h-3 animate-spin" /> : <IndianRupee className="w-3 h-3" />}
                                                                Pay {selectedEmpIds.size} Selected
                                                            </button>
                                                        ) : (
                                                            <span>Slip / Pay</span>
                                                        )}
                                                    </th>
                                                </tr>
                                                <tr className="bg-[#EEF2FF] dark:bg-[#1E3A8A]/18">
                                                    {/* Earnings sub-headers */}
                                                    <TH label="Basic" align="right" className="bg-emerald-50/10 dark:bg-emerald-950/10 text-emerald-700 dark:text-emerald-400" />
                                                    <TH label="HRA" align="right" className="bg-emerald-50/10 dark:bg-emerald-950/10 text-emerald-700 dark:text-emerald-400" />
                                                    <TH label="HRA (%)" align="center" className="bg-emerald-50/10 dark:bg-emerald-950/10 text-emerald-700 dark:text-emerald-400" />
                                                    <TH label="Days" align="center" className="bg-emerald-50/10 dark:bg-emerald-950/10 text-emerald-700 dark:text-emerald-400" />
                                                    <TH label="Amt (Days)" align="right" className="bg-emerald-50/10 dark:bg-emerald-950/10 text-emerald-700 dark:text-emerald-400" />
                                                    <TH label="HRA (Days)" align="right" className="bg-emerald-50/10 dark:bg-emerald-950/10 text-emerald-700 dark:text-emerald-400" />
                                                    <TH label="MA (Days)" align="right" className="bg-emerald-50/10 dark:bg-emerald-950/10 text-emerald-700 dark:text-emerald-400" />
                                                    <TH label="Arrear" align="right" className="bg-emerald-50/30 dark:bg-emerald-950/20 text-[#D97757] font-semibold" />
                                                    <TH label="Gross" align="right" className="bg-emerald-50/30 dark:bg-emerald-950/30 text-emerald-800 dark:text-emerald-300 font-bold" />

                                                    {/* Deductions sub-headers */}
                                                    <TH label="HRA Ded" align="right" className="bg-rose-50/10 dark:bg-rose-950/10 text-rose-700 dark:text-rose-400" />
                                                    <TH label="Medical" align="right" className="bg-rose-50/30 dark:bg-rose-950/20 text-[#D97757] font-semibold" />
                                                    <TH label="P-Tax" align="right" className="bg-rose-50/10 dark:bg-rose-950/10 text-rose-700 dark:text-rose-400" />
                                                    <TH label="TA" align="right" className="bg-rose-50/30 dark:bg-rose-950/20 text-[#D97757] font-semibold" />
                                                    <TH label="ID Card" align="right" className="bg-rose-50/30 dark:bg-rose-950/20 text-[#D97757] font-semibold" />
                                                    <TH label="Electr." align="right" className="bg-rose-50/30 dark:bg-rose-950/20 text-[#D97757] font-semibold" />
                                                    <TH label="Other" align="right" className="bg-rose-50/30 dark:bg-rose-950/20 text-[#D97757] font-semibold" />
                                                    <TH label="Total Ded" align="right" className="bg-rose-50/30 dark:bg-rose-950/30 text-rose-800 dark:text-rose-300 font-bold" />
                                                </tr>
                                            </thead>
                                            <tbody className="divide-y divide-zinc-100 dark:divide-zinc-800/80 text-sm">
                                                {displayedRecords.map((r, i) => {
                                                    const { inputs, isEdited, currentHRA } = getRowInputs(r.docName);
                                                    const isProcessed = processedEmployees.has(r.employee_id);
                                                    const isChecked = selectedEmpIds.has(r.employee_id);
                                                    const workingDays = calcWorkingDaysForPeriod(r.service_start_date || r.joining_date, r.term_completion_date, selectedYear, selectedMonth);
                                                    const proRataBasic = calcProRataBasic(inputs.basic, workingDays, daysInMonth);
                                                    const proRataHRA = Math.round((currentHRA / daysInMonth) * workingDays);
                                                    const proRataMedical = Math.round((r.medical_allowance / daysInMonth) * workingDays);
                                                    const grossPay = proRataBasic + proRataHRA + proRataMedical + inputs.arrear;
                                                    const pTax = ptaxOf(inputs, grossPay);
                                                    const hraDed = inputs.hraDeduction;
                                                    const totalDed = hraDed + inputs.medicalDeduction + pTax + inputs.ta + inputs.idCardCharge + inputs.electricityBill + inputs.otherDeduction;
                                                    const netPay = grossPay - totalDed;

                                                    return (
                                                        <tr key={r.docName || i} className={cn("transition-colors group", isConsultancyToResearchProject(r.project_no) && "[&>td]:!bg-[#8FB58A] dark:[&>td]:!bg-[#2F5D3A]/60 [&.group:hover>td]:!bg-[#7FA87A] dark:[&.group:hover>td]:!bg-[#2F5D3A]/80 shadow-[inset_6px_0_0_0_#1F4D2B] [&>td]:!text-zinc-950 [&_.text-zinc-400]:!text-zinc-800 [&_.text-zinc-500]:!text-zinc-900 [&_.text-zinc-600]:!text-zinc-900 dark:[&>td]:!text-zinc-100 dark:[&_.text-zinc-400]:!text-zinc-200 dark:[&_.text-zinc-500]:!text-zinc-200 dark:[&_.text-zinc-600]:!text-zinc-200", i % 2 === 0 ? "bg-white dark:bg-zinc-900" : "bg-slate-50/80 dark:bg-zinc-900/60", "hover:bg-blue-50/50 dark:hover:bg-[#27272A]", isChecked && "!bg-indigo-50/60 dark:!bg-indigo-950/20")}>
                                                            {/* Checkbox — shown on pending and termending tabs */}
                                                            {(activeTab === "pending" || activeTab === "termending") && (
                                                                <td className={cn("px-3 py-1 text-center border-r border-zinc-200 dark:border-zinc-800 sticky left-0 z-10 w-[44px] min-w-[44px]", i % 2 === 0 ? "bg-white dark:bg-zinc-900" : "bg-slate-50 dark:bg-zinc-900/80", "group-hover:!bg-blue-50/50 dark:group-hover:!bg-[#27272A]", isChecked && "!bg-indigo-50/60 dark:!bg-indigo-950/20")}>
                                                                    <input
                                                                        type="checkbox"
                                                                        checked={isChecked}
                                                                        onChange={e => {
                                                                            setSelectedEmpIds(prev => {
                                                                                const next = new Set(prev);
                                                                                if (e.target.checked) next.add(r.employee_id);
                                                                                else next.delete(r.employee_id);
                                                                                return next;
                                                                            });
                                                                        }}
                                                                        className="h-4 w-4 rounded border-zinc-300 text-[#4A6CF7] cursor-pointer"
                                                                    />
                                                                </td>
                                                            )}

                                                            {/* # */}
                                                            <td className={cn("px-3 py-1 text-xs font-semibold text-zinc-400 border-r border-zinc-200 dark:border-zinc-800 z-10 w-[48px] min-w-[48px]", (activeTab === "pending" || activeTab === "termending") ? "sticky left-[44px]" : "sticky left-0", i % 2 === 0 ? "bg-white dark:bg-zinc-900" : "bg-slate-50 dark:bg-zinc-900/80", "group-hover:!bg-blue-50/50 dark:group-hover:!bg-[#27272A]", isChecked && "!bg-indigo-50/60 dark:!bg-indigo-950/20")}>
                                                                <span className="flex items-center gap-1">
                                                                    {i + 1}
                                                                    {isApprovedResignation(r) && (
                                                                        <span
                                                                            title={`Resigned (approved)${resignedMap[r.employee_id]?.last_working_date || resignedMap[r.employee_id]?.resignation_date ? `: last working ${fmtDate(String(resignedMap[r.employee_id]?.last_working_date || resignedMap[r.employee_id]?.resignation_date))}` : ""}`}
                                                                            className="inline-flex h-[15px] min-w-[15px] items-center justify-center rounded bg-red-600 px-0.5 text-[9px] font-extrabold leading-none text-white"
                                                                        >
                                                                            R
                                                                        </span>
                                                                    )}
                                                                </span>
                                                            </td>

                                                            {/* Emp ID */}
                                                            <td className={cn("px-3 py-1 border-r border-zinc-200 dark:border-zinc-800 z-10 w-[120px] min-w-[120px]", (activeTab === "pending" || activeTab === "termending") ? "sticky left-[92px]" : "sticky left-[48px]", i % 2 === 0 ? "bg-white dark:bg-zinc-900" : "bg-slate-50 dark:bg-zinc-900/80", "group-hover:!bg-blue-50/50 dark:group-hover:!bg-[#27272A]", isChecked && "!bg-indigo-50/60 dark:!bg-indigo-950/20")}>
                                                                <button type="button" onClick={e => { e.stopPropagation(); setHistoryFor({ id: r.employee_id, name: r.first_name }); }} title="View full salary history" className="text-xs font-mono font-bold bg-zinc-100 dark:bg-zinc-800 text-zinc-700 dark:text-zinc-300 px-2 py-0.5 rounded border border-zinc-200/50 dark:border-zinc-700/50 hover:border-[#4A6CF7] hover:text-[#2563EB] dark:hover:text-[#A5B4FC]">
                                                                    {r.employee_id}
                                                                </button>
                                                            </td>

                                                            {/* Full Name */}
                                                            <td className={cn("px-3 py-1 border-r border-zinc-200 dark:border-zinc-800 z-10 w-[200px] min-w-[200px] shadow-[4px_0_8px_-3px_rgba(0,0,0,0.07)]", (activeTab === "pending" || activeTab === "termending") ? "sticky left-[212px]" : "sticky left-[168px]", i % 2 === 0 ? "bg-white dark:bg-zinc-900" : "bg-slate-50 dark:bg-zinc-900/80", "group-hover:!bg-blue-50/50 dark:group-hover:!bg-[#27272A]", isChecked && "!bg-indigo-50/60 dark:!bg-indigo-950/20")}>
                                                                <div className="flex items-center gap-2">
                                                                    <div className="w-7 h-7 rounded-full bg-gradient-to-br from-[#D97757]/20 to-orange-200/50 dark:from-[#D97757]/30 dark:to-orange-950/30 flex items-center justify-center shrink-0 border border-orange-500/10">
                                                                        <span className="text-[10px] font-bold text-[#D97757]">
                                                                            {r.first_name.charAt(0).toUpperCase()}
                                                                        </span>
                                                                    </div>
                                                                    <button type="button" onClick={e => { e.stopPropagation(); setHistoryFor({ id: r.employee_id, name: r.first_name }); }} title="View full salary history" className="text-sm font-semibold text-zinc-950 dark:text-zinc-100 whitespace-nowrap hover:text-[#2563EB] hover:underline">{r.first_name}</button>
                                                                </div>
                                                            </td>

                                                            <td className="px-3 py-1 text-xs text-zinc-500 dark:text-zinc-400 whitespace-nowrap">{r.email_id}</td>
                                                            <td className="px-3 py-1 text-xs font-medium text-zinc-600 dark:text-zinc-300 whitespace-nowrap">
                                                                {r.department && r.department !== "—" ? (
                                                                    <DepartmentName name={r.department} />
                                                                ) : (
                                                                    "—"
                                                                )}
                                                            </td>
                                                            <td className="px-3 py-1.5">
                                                                <span className="text-[10px] bg-blue-50 dark:bg-blue-950/30 text-blue-700 dark:text-blue-400 border border-blue-100 dark:border-blue-900/50 px-2.5 py-0.5 rounded-full whitespace-nowrap font-semibold">
                                                                    {r.designation}
                                                                </span>
                                                            </td>
                                                            <td className="px-3 py-1 text-xs text-zinc-500 dark:text-zinc-500 whitespace-nowrap">{fmtDate(r.joining_date)}</td>
                                                            <td className="px-3 py-1 text-xs text-zinc-500 dark:text-zinc-500 whitespace-nowrap font-mono">{r.term_completion_date ? fmtDate(r.term_completion_date) : "—"}</td>
                                                            <td className="px-3 py-1 text-xs text-zinc-500 dark:text-zinc-500 whitespace-nowrap font-mono">
                                                                {r.project_no || "—"}
                                                            </td>
                                                            <td className="px-3 py-1 text-xs whitespace-nowrap">
                                                                {(() => {
                                                                    const pNo = (r.project_no || "").trim();
                                                                    const schemeNo = pNo && schemeNumberMap[pNo] ? schemeNumberMap[pNo].trim() : "";
                                                                    return schemeNo ? (
                                                                        <span className="text-[10px] font-semibold bg-violet-50 dark:bg-violet-950/30 text-violet-700 dark:text-violet-400 border border-violet-100 dark:border-violet-900/50 px-2 py-0.5 rounded-full whitespace-nowrap">
                                                                            {schemeNo}
                                                                        </span>
                                                                    ) : (
                                                                        <span className="text-zinc-400">—</span>
                                                                    );
                                                                })()}
                                                            </td>
                                                            <td className="px-3 py-1 text-xs text-zinc-500 dark:text-zinc-500 whitespace-nowrap font-mono">{r.bank_account_number || "—"}</td>
                                                            <td className="px-3 py-1 text-xs text-zinc-500 dark:text-zinc-500 whitespace-nowrap font-mono">{r.ifsc_code || "—"}</td>
                                                            <td className="px-3 py-1 text-xs whitespace-nowrap">
                                                                {(() => {
                                                                    const summary = tenureSummaryMap[r.employee_id];
                                                                    const monthGap: SalaryGap | null = pendingBulkCommits[r.employee_id]?.salary_gap ?? null;
                                                                    const worked = summary ? null : calcMonthsWorked(r.joining_date, r.term_completion_date);
                                                                    return (
                                                                        <div className="flex flex-col gap-0.5">
                                                                            {summary && summary.total_gap_days > 0 ? (
                                                                                <span
                                                                                    title={summary.gap_ranges.map(g => `${g.from} to ${g.to} (${g.days}d)`).join(", ")}
                                                                                    className="text-[10px] font-semibold bg-amber-50 dark:bg-amber-950/30 text-amber-700 dark:text-amber-400 border border-amber-200/50 dark:border-amber-900/40 px-2 py-0.5 rounded-full w-fit"
                                                                                >
                                                                                    {summary.total_gap_days}d gap
                                                                                </span>
                                                                            ) : monthGap ? (
                                                                                <span
                                                                                    title={monthGap.gap_ranges.map(g => `${g.from} to ${g.to} (${g.days}d)`).join(", ")}
                                                                                    className="text-[10px] font-semibold bg-amber-50 dark:bg-amber-950/30 text-amber-700 dark:text-amber-400 border border-amber-200/50 dark:border-amber-900/40 px-2 py-0.5 rounded-full w-fit"
                                                                                >
                                                                                    {monthGap.gap_days}d gap this month
                                                                                </span>
                                                                            ) : (
                                                                                <span className="text-zinc-400">No gap</span>
                                                                            )}
                                                                            {summary ? (
                                                                                <span className="text-zinc-500 dark:text-zinc-400">{Math.min(Number(summary.total_months_worked) || 0, calcMonthsWorked(r.joining_date, r.term_completion_date)?.months ?? 0)}m worked</span>
                                                                            ) : worked && (
                                                                                <span className="text-zinc-500 dark:text-zinc-400">{worked.months}m {worked.days}d worked</span>
                                                                            )}
                                                                        </div>
                                                                    );
                                                                })()}
                                                            </td>
                                                            <td className="px-3 py-1 text-center whitespace-nowrap">
                                                                {(() => {
                                                                    if (!r.ps_hostel) return <span className="text-[10px] font-bold bg-zinc-100 dark:bg-zinc-800 text-zinc-500 dark:text-zinc-400 border border-zinc-200/50 dark:border-zinc-700/50 px-2 py-0.5 rounded-full">No</span>;
                                                                    const raw = String(r.ps_hostel).trim().toLowerCase();
                                                                    const isHostel = !(raw === "0" || raw === "no" || raw === "false" || raw === "");
                                                                    return isHostel
                                                                        ? <span className="text-[10px] font-bold bg-emerald-50 dark:bg-emerald-950/30 text-emerald-700 dark:text-emerald-400 border border-emerald-200/50 dark:border-emerald-900/40 px-2 py-0.5 rounded-full">Yes</span>
                                                                        : <span className="text-[10px] font-bold bg-zinc-100 dark:bg-zinc-800 text-zinc-500 dark:text-zinc-400 border border-zinc-200/50 dark:border-zinc-700/50 px-2 py-0.5 rounded-full">No</span>;
                                                                })()}
                                                            </td>

                                                            {/* Earnings values */}
                                                            {/* Basic Salary Input */}
                                                            <td className="px-2 py-0.5 bg-emerald-50/5 dark:bg-emerald-950/5 border-l border-zinc-100 dark:border-zinc-800">
                                                                <input
                                                                    type="number"
                                                                    value={inputs.basic || ""}
                                                                    onChange={e => handleInputChange(r.docName, "basic", parseInt(e.target.value, 10) || 0)}
                                                                    onWheel={e => e.currentTarget.blur()}
                                                                    className={cn(
                                                                        "w-24 px-2 py-0.5 text-xs text-right bg-white dark:bg-zinc-800 border rounded-md focus:ring-2 focus:ring-[#D97757]/30 focus:border-[#D97757] focus:outline-none transition-all tabular-nums",
                                                                        isEdited.basic
                                                                            ? "border-amber-400 dark:border-amber-600 bg-amber-50/20 dark:bg-amber-900/10 text-amber-900 dark:text-amber-200 font-bold"
                                                                            : "border-zinc-200 dark:border-zinc-700"
                                                                    )}
                                                                    placeholder="0"
                                                                    min="0"
                                                                    step="1"
                                                                />
                                                            </td>
                                                            <td className="px-3 py-1 text-right tabular-nums whitespace-nowrap bg-emerald-50/5 dark:bg-emerald-950/5">{fmt(currentHRA)}</td>
                                                            <td className="px-3 py-1 text-center tabular-nums whitespace-nowrap bg-emerald-50/5 dark:bg-emerald-950/5">
                                                                <span className="text-[10px] font-bold bg-violet-50 dark:bg-violet-950/30 text-violet-700 dark:text-violet-400 border border-violet-200/50 dark:border-violet-900/40 px-2 py-0.5 rounded-full">
                                                                    {r.hra_percent}%
                                                                </span>
                                                            </td>
                                                            <td className="px-3 py-1 text-center tabular-nums whitespace-nowrap bg-emerald-50/5 dark:bg-emerald-950/5">
                                                                <span className={cn(
                                                                    "text-xs font-bold px-2 py-0.5 rounded-full border",
                                                                    workingDays < daysInMonth
                                                                        ? "bg-amber-50 dark:bg-amber-950/20 text-amber-700 dark:text-amber-400 border-amber-200/50 dark:border-amber-900/40"
                                                                        : "bg-zinc-50 dark:bg-zinc-800 text-zinc-600 dark:text-zinc-400 border-zinc-200/50 dark:border-zinc-700/50"
                                                                )}>
                                                                    {workingDays} / {daysInMonth}
                                                                </span>
                                                            </td>
                                                            <td className="px-3 py-1 text-right tabular-nums whitespace-nowrap bg-emerald-50/5 dark:bg-emerald-950/5">
                                                                <span className={cn(workingDays < daysInMonth && "text-amber-600 dark:text-amber-400 font-semibold")}>
                                                                    {fmt(proRataBasic)}
                                                                </span>
                                                            </td>
                                                            <td className="px-3 py-1 text-right tabular-nums whitespace-nowrap bg-emerald-50/5 dark:bg-emerald-950/5">{fmt(proRataHRA)}</td>
                                                            <td className="px-3 py-1 text-right tabular-nums whitespace-nowrap bg-emerald-50/5 dark:bg-emerald-950/5">{fmt(proRataMedical)}</td>

                                                            {/* Arrear Input */}
                                                            <td className="px-2 py-0.5 bg-emerald-50/10 dark:bg-emerald-950/10 border-l border-zinc-100 dark:border-zinc-800">
                                                                <div className="relative flex items-center">
                                                                    <input
                                                                        type="number"
                                                                        value={inputs.arrear || ""}
                                                                        onChange={e => handleInputChange(r.docName, "arrear", parseInt(e.target.value, 10) || 0)}
                                                                        onWheel={e => e.currentTarget.blur()}
                                                                        className={cn(
                                                                            "w-24 px-2 py-0.5 text-xs text-right bg-white dark:bg-zinc-800 border rounded-md focus:ring-2 focus:ring-[#D97757]/30 focus:border-[#D97757] focus:outline-none transition-all tabular-nums",
                                                                            isEdited.arrear
                                                                                ? "border-amber-400 dark:border-amber-600 bg-amber-50/20 dark:bg-amber-900/10 text-amber-900 dark:text-amber-200 font-bold"
                                                                                : "border-zinc-200 dark:border-zinc-700"
                                                                        )}
                                                                        placeholder="0"
                                                                        min="0"
                                                                        step="1"
                                                                    />
                                                                </div>
                                                            </td>

                                                            {/* Gross Pay */}
                                                            <td className="px-3 py-1 text-right font-bold text-emerald-800 dark:text-emerald-400 bg-emerald-50/10 dark:bg-emerald-950/15 tabular-nums whitespace-nowrap border-l border-r border-zinc-200/50 dark:border-zinc-800/80">
                                                                {fmt(grossPay)}
                                                            </td>

                                                            {/* Deductions */}
                                                            {/* HRA Deduction Input */}
                                                            <td className="px-2 py-0.5 bg-red-50/10 dark:bg-red-950/10">
                                                                <input
                                                                    type="number"
                                                                    value={inputs.hraDeduction || ""}
                                                                    onChange={e => handleInputChange(r.docName, "hraDeduction", parseInt(e.target.value, 10) || 0)}
                                                                    onWheel={e => e.currentTarget.blur()}
                                                                    className={cn(
                                                                        "w-24 px-2 py-0.5 text-xs text-right bg-white dark:bg-zinc-800 border rounded-md focus:ring-2 focus:ring-[#D97757]/30 focus:border-[#D97757] focus:outline-none transition-all tabular-nums",
                                                                        isEdited.hraDeduction
                                                                            ? "border-amber-400 dark:border-amber-600 bg-amber-50/20 dark:bg-amber-900/10 text-amber-900 dark:text-amber-200 font-bold"
                                                                            : "border-zinc-200 dark:border-zinc-700"
                                                                    )}
                                                                    placeholder="0"
                                                                    min="0"
                                                                    step="1"
                                                                />
                                                            </td>

                                                            {/* Medical Deduction Input */}
                                                            <td className="px-2 py-0.5 bg-red-50/10 dark:bg-red-950/10">
                                                                <input
                                                                    type="number"
                                                                    value={inputs.medicalDeduction || ""}
                                                                    onChange={e => handleInputChange(r.docName, "medicalDeduction", parseInt(e.target.value, 10) || 0)}
                                                                    onWheel={e => e.currentTarget.blur()}
                                                                    className={cn(
                                                                        "w-24 px-2 py-0.5 text-xs text-right bg-white dark:bg-zinc-800 border rounded-md focus:ring-2 focus:ring-[#D97757]/30 focus:border-[#D97757] focus:outline-none transition-all tabular-nums",
                                                                        isEdited.medicalDeduction
                                                                            ? "border-amber-400 dark:border-amber-600 bg-amber-50/20 dark:bg-amber-900/10 text-amber-900 dark:text-amber-200 font-bold"
                                                                            : "border-zinc-200 dark:border-zinc-700"
                                                                    )}
                                                                    placeholder="0"
                                                                    min="0"
                                                                    step="1"
                                                                />
                                                            </td>
                                                            <td className="px-2 py-0.5 bg-red-50/10 dark:bg-red-950/10">
                                                                <div className="flex items-center gap-1">
                                                                    <input
                                                                        type="text"
                                                                        inputMode="numeric"
                                                                        value={pTax}
                                                                        onChange={e => {
                                                                            // Clearing the box, or typing nil / na / n/a / -, means "no P-Tax" (0);
                                                                            // it must not snap back to the slab amount while typing.
                                                                            const raw = e.target.value.trim();
                                                                            if (raw === "" || /^(nil|na|n\/a|-)$/i.test(raw)) {
                                                                                handleInputChange(r.docName, "pTax", 0);
                                                                                return;
                                                                            }
                                                                            if (!/^\d+$/.test(raw)) return;
                                                                            handleInputChange(r.docName, "pTax", parseInt(raw, 10));
                                                                        }}
                                                                        title="Calculated from the Assam P-Tax slab. Edit to override; clear it or type nil / NA / 0 for no P-Tax"
                                                                        className={cn(
                                                                            "w-20 px-2 py-0.5 text-xs text-right bg-white dark:bg-zinc-800 border rounded-md focus:ring-2 focus:ring-[#D97757]/30 focus:border-[#D97757] focus:outline-none transition-all tabular-nums",
                                                                            isEdited.pTax
                                                                                ? "border-amber-400 dark:border-amber-600 bg-amber-50/20 dark:bg-amber-900/10 text-amber-900 dark:text-amber-200 font-bold"
                                                                                : "border-zinc-200 dark:border-zinc-700"
                                                                        )}
                                                                    />
                                                                    {isEdited.pTax && (
                                                                        <button
                                                                            type="button"
                                                                            onClick={() => handleInputChange(r.docName, "pTax", "")}
                                                                            title="Reset to the calculated Assam P-Tax slab amount"
                                                                            className="flex h-6 w-6 shrink-0 items-center justify-center rounded text-zinc-400 hover:bg-zinc-100 hover:text-[#D97757] dark:hover:bg-zinc-700"
                                                                        >
                                                                            <RotateCcw className="h-3 w-3" />
                                                                        </button>
                                                                    )}
                                                                </div>
                                                            </td>

                                                            {/* TA Input */}
                                                            <td className="px-2 py-0.5 bg-red-50/10 dark:bg-red-950/10">
                                                                <input
                                                                    type="number"
                                                                    value={inputs.ta || ""}
                                                                    onChange={e => handleInputChange(r.docName, "ta", parseInt(e.target.value, 10) || 0)}
                                                                    onWheel={e => e.currentTarget.blur()}
                                                                    className={cn(
                                                                        "w-24 px-2 py-0.5 text-xs text-right bg-white dark:bg-zinc-800 border rounded-md focus:ring-2 focus:ring-[#D97757]/30 focus:border-[#D97757] focus:outline-none transition-all tabular-nums",
                                                                        isEdited.ta
                                                                            ? "border-amber-400 dark:border-amber-600 bg-amber-50/20 dark:bg-amber-900/10 text-amber-900 dark:text-amber-200 font-bold"
                                                                            : "border-zinc-200 dark:border-zinc-700"
                                                                    )}
                                                                    placeholder="0"
                                                                    min="0"
                                                                    step="1"
                                                                />
                                                            </td>

                                                            {/* ID Card Input */}
                                                            <td className="px-2 py-0.5 bg-red-50/10 dark:bg-red-950/10">
                                                                <input
                                                                    type="number"
                                                                    value={inputs.idCardCharge || ""}
                                                                    onChange={e => handleInputChange(r.docName, "idCardCharge", parseInt(e.target.value, 10) || 0)}
                                                                    onWheel={e => e.currentTarget.blur()}
                                                                    className={cn(
                                                                        "w-24 px-2 py-0.5 text-xs text-right bg-white dark:bg-zinc-800 border rounded-md focus:ring-2 focus:ring-[#D97757]/30 focus:border-[#D97757] focus:outline-none transition-all tabular-nums",
                                                                        isEdited.idCardCharge
                                                                            ? "border-amber-400 dark:border-amber-600 bg-amber-50/20 dark:bg-amber-900/10 text-amber-900 dark:text-amber-200 font-bold"
                                                                            : "border-zinc-200 dark:border-zinc-700"
                                                                    )}
                                                                    placeholder="0"
                                                                    min="0"
                                                                    step="1"
                                                                />
                                                            </td>

                                                            {/* Electricity Input */}
                                                            <td className="px-2 py-0.5 bg-red-50/10 dark:bg-red-950/10">
                                                                <input
                                                                    type="number"
                                                                    value={inputs.electricityBill || ""}
                                                                    onChange={e => handleInputChange(r.docName, "electricityBill", parseInt(e.target.value, 10) || 0)}
                                                                    onWheel={e => e.currentTarget.blur()}
                                                                    className={cn(
                                                                        "w-24 px-2 py-0.5 text-xs text-right bg-white dark:bg-zinc-800 border rounded-md focus:ring-2 focus:ring-[#D97757]/30 focus:border-[#D97757] focus:outline-none transition-all tabular-nums",
                                                                        isEdited.electricityBill
                                                                            ? "border-amber-400 dark:border-amber-600 bg-amber-50/20 dark:bg-amber-900/10 text-amber-900 dark:text-amber-200 font-bold"
                                                                            : "border-zinc-200 dark:border-zinc-700"
                                                                    )}
                                                                    placeholder="0"
                                                                    min="0"
                                                                    step="1"
                                                                />
                                                            </td>

                                                            {/* Other Deduction Input */}
                                                            <td className="px-2 py-0.5 bg-red-50/10 dark:bg-red-950/10">
                                                                <input
                                                                    type="number"
                                                                    value={inputs.otherDeduction || ""}
                                                                    onChange={e => handleInputChange(r.docName, "otherDeduction", parseInt(e.target.value, 10) || 0)}
                                                                    onWheel={e => e.currentTarget.blur()}
                                                                    className={cn(
                                                                        "w-24 px-2 py-0.5 text-xs text-right bg-white dark:bg-zinc-800 border rounded-md focus:ring-2 focus:ring-[#D97757]/30 focus:border-[#D97757] focus:outline-none transition-all tabular-nums",
                                                                        isEdited.otherDeduction
                                                                            ? "border-amber-400 dark:border-amber-600 bg-amber-50/20 dark:bg-amber-900/10 text-amber-900 dark:text-amber-200 font-bold"
                                                                            : "border-zinc-200 dark:border-zinc-700"
                                                                    )}
                                                                    placeholder="0"
                                                                    min="0"
                                                                    step="1"
                                                                />
                                                            </td>

                                                            {/* Total Deduction */}
                                                            <td className="px-3 py-1 text-right font-semibold text-rose-600 dark:text-rose-400 bg-red-50/10 dark:bg-red-950/15 tabular-nums whitespace-nowrap border-l border-r border-zinc-200/50 dark:border-zinc-800/80">
                                                                {fmt(totalDed)}
                                                            </td>

                                                            {/* Net Pay calculated */}
                                                            <td className="px-4 py-1.5 text-right font-bold text-amber-800 dark:text-amber-400 bg-amber-50/15 dark:bg-amber-950/10 border-l border-r border-zinc-200/80 dark:border-zinc-800/80 tabular-nums whitespace-nowrap">
                                                                {fmt(netPay)}
                                                            </td>

                                                            {/* Comments and Remarks */}
                                                            <td className="px-2 py-0.5">
                                                                <input
                                                                    type="text"
                                                                    value={inputs.comment}
                                                                    onChange={e => handleInputChange(r.docName, "comment", e.target.value)}
                                                                    maxLength={120}
                                                                    className={cn(
                                                                        "w-32 px-2 py-0.5 text-xs bg-white dark:bg-zinc-800 border rounded-md focus:ring-2 focus:ring-[#D97757]/30 focus:border-[#D97757] focus:outline-none transition-all",
                                                                        isEdited.comment ? "border-amber-400 bg-amber-50/10" : "border-zinc-200 dark:border-zinc-700"
                                                                    )}
                                                                    placeholder="Note..."
                                                                />
                                                                <CharLimitAlert value={inputs.comment} maxLength={120} className="mt-1 text-[10px]" />
                                                            </td>
                                                            <td className="px-2 py-0.5 border-r border-zinc-100 dark:border-zinc-800">
                                                                <input
                                                                    type="text"
                                                                    value={inputs.remarks}
                                                                    onChange={e => handleInputChange(r.docName, "remarks", e.target.value)}
                                                                    maxLength={120}
                                                                    className={cn(
                                                                        "w-32 px-2 py-0.5 text-xs bg-white dark:bg-zinc-800 border rounded-md focus:ring-2 focus:ring-[#D97757]/30 focus:border-[#D97757] focus:outline-none transition-all",
                                                                        isEdited.remarks ? "border-amber-400 bg-amber-50/10" : "border-zinc-200 dark:border-zinc-700"
                                                                    )}
                                                                    placeholder="Remarks..."
                                                                />
                                                                <CharLimitAlert value={inputs.remarks} maxLength={120} className="mt-1 text-[10px]" />
                                                            </td>

                                                            {/* Payslip Action Button */}
                                                            <td className="px-3 py-1 text-center bg-white group-hover:bg-blue-50/50 dark:bg-zinc-900 dark:group-hover:bg-[#27272A]">
                                                                <div className="flex items-center justify-center gap-1.5">
                                                                    <button
                                                                        onClick={() => setSelectedSlipRecord(r)}
                                                                        title="Generate Pay Slip"
                                                                        className="inline-flex items-center gap-1 px-2 py-1.5 rounded-lg border border-orange-200 dark:border-orange-900/50 bg-orange-50/40 dark:bg-orange-950/20 text-orange-600 dark:text-orange-400 hover:bg-[#D97757] hover:text-white dark:hover:bg-[#D97757] dark:hover:text-white transition-all shadow-sm active:scale-95 text-[10px] font-bold"
                                                                    >
                                                                        <Eye className="w-3 h-3" />
                                                                        Slip
                                                                    </button>
                                                                    {isProcessed && (
                                                                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg border border-emerald-300 dark:border-emerald-700/60 bg-emerald-50 dark:bg-emerald-950/30 text-emerald-700 dark:text-emerald-400 text-[10px] font-bold tracking-wide">
                                                                            <CheckCircle2 className="w-3 h-3" />
                                                                            Paid
                                                                        </span>
                                                                    )}
                                                                </div>
                                                            </td>
                                                        </tr>
                                                    );
                                                })}
                                            </tbody>

                                            {/* FOOTER */}
                                            <tfoot className="bg-zinc-50 dark:bg-zinc-955 sticky bottom-0 z-20 border-t-2 border-zinc-200 dark:border-zinc-700 font-bold text-xs uppercase tracking-wide">
                                                <tr className="bg-zinc-50 dark:bg-zinc-950">
                                                    {(activeTab === "pending" || activeTab === "termending") && (
                                                        <td className="px-3 py-4 bg-zinc-50 dark:bg-zinc-950 border-r border-zinc-200 dark:border-zinc-800 sticky left-0 z-30 w-[44px] min-w-[44px]"></td>
                                                    )}
                                                    <td className={cn("px-3 py-4 text-sm font-serif font-bold text-zinc-900 dark:text-white bg-zinc-50 dark:bg-zinc-950 border-r border-zinc-200 dark:border-zinc-800 z-30 w-[48px] min-w-[48px]", (activeTab === "pending" || activeTab === "termending") ? "sticky left-[44px]" : "sticky left-0")}></td>
                                                    <td className={cn("px-3 py-4 text-sm font-serif font-bold text-zinc-900 dark:text-white bg-zinc-50 dark:bg-zinc-950 border-r border-zinc-200 dark:border-zinc-800 z-30 w-[120px] min-w-[120px] whitespace-nowrap", (activeTab === "pending" || activeTab === "termending") ? "sticky left-[92px]" : "sticky left-[48px]")}>Total</td>
                                                    <td className={cn("px-3 py-4 text-sm font-serif font-bold text-zinc-900 dark:text-white bg-zinc-50 dark:bg-zinc-950 border-r border-zinc-200 dark:border-zinc-800 z-30 w-[200px] min-w-[200px] shadow-[4px_0_8px_-3px_rgba(0,0,0,0.1)] whitespace-nowrap", (activeTab === "pending" || activeTab === "termending") ? "sticky left-[212px]" : "sticky left-[168px]")}>({displayedRecords.length} Staff)</td>
                                                    <td colSpan={8} className="px-3 py-4 bg-zinc-50 dark:bg-zinc-950 border-r border-zinc-200 dark:border-zinc-800"></td>

                                                    {/* Earnings totals */}
                                                    <td className="px-3 py-4 text-right text-emerald-800 dark:text-emerald-400 tabular-nums whitespace-nowrap bg-emerald-50/10 dark:bg-emerald-950/10 border-l border-zinc-200 dark:border-zinc-800">{fmt(totalBasic)}</td>
                                                    <td className="px-3 py-4 text-right text-zinc-500 dark:text-zinc-400 tabular-nums whitespace-nowrap bg-emerald-50/10 dark:bg-emerald-950/10">{fmt(totalOriginalHRA)}</td>
                                                    <td className="px-3 py-4 text-center text-zinc-400 dark:text-zinc-500 tabular-nums whitespace-nowrap bg-emerald-50/10 dark:bg-emerald-950/10">—</td>
                                                    <td className="px-3 py-4 text-center text-zinc-600 dark:text-zinc-400 tabular-nums whitespace-nowrap bg-emerald-50/10 dark:bg-emerald-950/10">{totalWorkingDays}</td>
                                                    <td className="px-3 py-4 text-right text-emerald-800 dark:text-emerald-400 tabular-nums whitespace-nowrap bg-emerald-50/10 dark:bg-emerald-950/10">{fmt(totalProRataBasic)}</td>
                                                    <td className="px-3 py-4 text-right text-zinc-500 dark:text-zinc-400 tabular-nums whitespace-nowrap bg-emerald-50/10 dark:bg-emerald-950/10">{fmt(totalHRA)}</td>
                                                    <td className="px-3 py-4 text-right text-zinc-500 dark:text-zinc-400 tabular-nums whitespace-nowrap bg-emerald-50/10 dark:bg-emerald-950/10">{fmt(totalMedical)}</td>
                                                    <td className="px-3 py-4 text-right text-orange-600 dark:text-orange-400 tabular-nums whitespace-nowrap bg-emerald-50/10 dark:bg-emerald-950/15">{fmt(totalArrear)}</td>
                                                    <td className="px-3 py-4 text-right text-emerald-900 dark:text-emerald-300 bg-emerald-100/40 dark:bg-emerald-900/20 font-bold tabular-nums whitespace-nowrap border-l border-r border-zinc-200 dark:border-zinc-800">{fmt(totalEarnings)}</td>

                                                    {/* Deductions totals */}
                                                    <td className="px-3 py-4 text-right text-zinc-500 dark:text-zinc-400 tabular-nums whitespace-nowrap bg-rose-50/10 dark:bg-rose-950/10">{fmt(totalHRADed)}</td>
                                                    <td className="px-3 py-4 text-right text-orange-600 dark:text-orange-400 tabular-nums whitespace-nowrap bg-rose-50/15 dark:bg-rose-950/15">{fmt(totalMedicalDed)}</td>
                                                    <td className="px-3 py-4 text-right text-zinc-500 dark:text-zinc-400 tabular-nums whitespace-nowrap bg-rose-50/10 dark:bg-rose-950/10">{fmt(totalPTax)}</td>
                                                    <td className="px-3 py-4 text-right text-orange-600 dark:text-orange-400 tabular-nums whitespace-nowrap bg-rose-50/15 dark:bg-rose-950/15">{fmt(totalTA)}</td>
                                                    <td className="px-3 py-4 text-right text-orange-600 dark:text-orange-400 tabular-nums whitespace-nowrap bg-rose-50/15 dark:bg-rose-950/15">{fmt(totalIdCard)}</td>
                                                    <td className="px-3 py-4 text-right text-orange-600 dark:text-orange-400 tabular-nums whitespace-nowrap bg-rose-50/15 dark:bg-rose-950/15">{fmt(totalElectricity)}</td>
                                                    <td className="px-3 py-4 text-right text-orange-600 dark:text-orange-400 tabular-nums whitespace-nowrap bg-rose-50/15 dark:bg-rose-950/15">{fmt(totalOtherDeduct)}</td>
                                                    <td className="px-3 py-4 text-right text-rose-900 dark:text-rose-300 bg-rose-100/40 dark:bg-rose-900/20 font-bold tabular-nums whitespace-nowrap border-l border-r border-zinc-200 dark:border-zinc-800">{fmt(totalDeductions)}</td>

                                                    {/* Net payout total */}
                                                    <td className="px-4 py-4 text-right text-amber-900 dark:text-amber-300 bg-amber-100/50 dark:bg-amber-900/20 font-bold tabular-nums whitespace-nowrap border-l border-r border-zinc-250 dark:border-zinc-700">{fmt(totalNetPay)}</td>

                                                    <td colSpan={2} className="px-3 py-4 border-r border-zinc-200 dark:border-zinc-800"></td>
                                                    <td className="px-3 py-4 bg-zinc-50 dark:bg-zinc-950"></td>
                                                </tr>
                                            </tfoot>
                                        </table>
                                    </HScrollArea>
                                )}
                            </CardContent>
                        </Card>
                    </>
                )}

                {/* Unprepared Salary Cycle Alert Banner */}
                {!isLoading && !error && filtered.length > 0 && !isPrepared && (
                    <div className="mx-auto my-10 max-w-2xl overflow-hidden rounded-lg border border-[#E4E4E7] bg-white text-center shadow-sm dark:border-[#3F3F46] dark:bg-[#27272A]">
                        <div className="h-[3px] bg-gradient-to-r from-[#4A6CF7] via-[#2563EB] to-[#D97757]" />
                        <div className="flex flex-col items-center px-8 py-10">
                            <div className="mb-5 flex h-14 w-14 items-center justify-center rounded-xl border border-amber-200 bg-amber-50 text-amber-600 dark:border-amber-800/60 dark:bg-amber-950/20 dark:text-amber-400">
                                <CalendarClock className="h-7 w-7" />
                            </div>
                            <h2 className="text-[18px] font-extrabold tracking-normal text-[#3F3F46] dark:text-[#E4E4E7]">Salary Cycle Not Prepared</h2>
                            <p className="mt-3 max-w-md text-sm font-medium leading-relaxed text-[#71717A] dark:text-[#A1A1AA]">
                                The payroll register and pro-rata salary ledger for <strong className="text-[#3F3F46] dark:text-[#E4E4E7]">{MONTHS[selectedMonth].label} {selectedYear}</strong> have not been prepared or frozen yet.
                            </p>
                            <p className="mt-1.5 max-w-md text-xs font-medium text-[#71717A] dark:text-[#A1A1AA]">
                                Initialize and prepare payroll entries to view computed amounts and generate slips.
                            </p>
                            <button
                                onClick={async (e) => {
                                    const confirm = window.confirm(`Are you sure you want to initialize and prepare the salary sheet for ${MONTHS[selectedMonth].label} ${selectedYear}?`);
                                    if (!confirm) return;

                                    const btn = e.currentTarget as HTMLButtonElement;
                                    if (btn) {
                                        btn.disabled = true;
                                        btn.innerHTML = `<svg class="animate-spin -ml-1 mr-3 h-5 w-5 text-white inline-block" xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24"><circle class="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" stroke-width="4"></circle><path class="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"></path></svg> Initializing Payroll...`;
                                    }

                                    await new Promise(resolve => setTimeout(resolve, 1200));

                                    setPreparedCycles(prev => {
                                        const next = { ...prev, [cycleKey]: true };
                                        safeStorage.setItem("rnd_prepared_salary_cycles", JSON.stringify(next));
                                        return next;
                                    });
                                }}
                                className="mt-7 inline-flex h-10 items-center gap-2 rounded-lg bg-[#4A6CF7] px-4 text-sm font-semibold text-white shadow-sm transition-all hover:bg-[#3558E8] hover:shadow-md hover:shadow-[#4A6CF7]/25"
                            >
                                <Lock className="h-3.5 w-3.5" />
                                Prepare {MONTHS[selectedMonth].label} {selectedYear} Salary
                            </button>
                        </div>
                    </div>
                )}
            </main>

            {historyFor && (
                <SalaryHistoryModal employeeId={historyFor.id} employeeName={historyFor.name} onClose={() => setHistoryFor(null)} />
            )}

            {/* Salary Slip Modal Component — portalled to <body> so printing can drop the rest of the page entirely */}
            {selectedSlipRecord && createPortal(
                <div id="payslip-print-root" className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-black/50 p-4 backdrop-blur-sm">
                    <div className="relative my-4 flex max-h-[calc(100vh-2rem)] w-full max-w-4xl flex-col overflow-hidden rounded-2xl border border-[#E4E4E7] bg-white shadow-2xl animate-in fade-in zoom-in-95 duration-200 dark:border-[#3F3F46] dark:bg-[#27272A]">
                        <div className="h-[3px] bg-gradient-to-r from-[#4A6CF7] via-[#2563EB] to-[#D97757] print:hidden" />
                        {/* Control header bar - hidden during print */}
                        <div className="sticky top-0 z-30 flex flex-wrap items-center justify-between gap-3 border-b border-[#E4E4E7] bg-[#FAFAF9] px-6 py-4 print:hidden dark:border-[#3F3F46] dark:bg-[#27272A]">
                            <div className="flex min-w-0 items-center gap-2">
                                <IndianRupee className="h-5 w-5 text-[#D97757]" />
                                <h3 className="truncate font-bold text-[#3F3F46] dark:text-[#E4E4E7]">Salary Slip Statement</h3>
                            </div>
                            <div className="flex shrink-0 items-center gap-2">
                                <button
                                    onClick={() => window.print()}
                                    className="inline-flex h-9 items-center gap-2 rounded-lg bg-[#D97757] px-3 text-xs font-bold text-white shadow-sm transition-all hover:opacity-90"
                                >
                                    <Printer className="w-3.5 h-3.5" /> Print / Save PDF
                                </button>
                                <button
                                    type="button"
                                    aria-label="Close salary slip"
                                    onClick={() => setSelectedSlipRecord(null)}
                                    className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-[#E4E4E7] bg-white px-3 text-xs font-bold text-[#3F3F46] transition-all hover:bg-[#FAFAF9] dark:border-[#3F3F46] dark:bg-[#18181B] dark:text-[#E4E4E7] dark:hover:bg-[#3F3F46]"
                                >
                                    <X className="h-3.5 w-3.5" />
                                    Close
                                </button>
                            </div>
                        </div>

                        {/* Printable Area */}
                        <div id="print-payslip-area" className="overflow-y-auto bg-white p-5 font-sans text-zinc-900 md:p-6 print:m-0 print:overflow-visible print:p-0">
                            {/* CSS Rules inside the printable element to enforce styles */}
                            <style>{`
                                @page { size: A4 portrait; margin: 10mm; }
                                @media print {
                                    /* Remove everything except the slip from the layout (display:none, not visibility,
                                       otherwise the hidden register table still produces dozens of blank pages) */
                                    body > *:not(#payslip-print-root) {
                                        display: none !important;
                                    }
                                    html, body {
                                        height: auto !important;
                                        overflow: visible !important;
                                        background: #fff !important;
                                        margin: 0 !important;
                                        padding: 0 !important;
                                    }
                                    /* Unclip the modal wrappers so the slip flows onto the page normally */
                                    #payslip-print-root,
                                    #payslip-print-root > div {
                                        position: static !important;
                                        display: block !important;
                                        max-height: none !important;
                                        height: auto !important;
                                        overflow: visible !important;
                                        margin: 0 !important;
                                        padding: 0 !important;
                                        background: transparent !important;
                                        border: none !important;
                                        box-shadow: none !important;
                                        transform: none !important;
                                        animation: none !important;
                                        backdrop-filter: none !important;
                                    }
                                    #print-payslip-area {
                                        position: static !important;
                                        overflow: visible !important;
                                        width: 100% !important;
                                        margin: 0 !important;
                                        padding: 0 !important;
                                        background: #fff !important;
                                        color: #000 !important;
                                        -webkit-print-color-adjust: exact !important;
                                        print-color-adjust: exact !important;
                                        break-inside: avoid;
                                        page-break-inside: avoid;
                                    }
                                    .dark #print-payslip-area {
                                        background: #fff !important;
                                        color: #000 !important;
                                    }
                                }
                            `}</style>

                            {(() => {
                                const rec = selectedSlipRecord;
                                const { inputs, currentHRA } = getRowInputs(rec.docName);
                                const workingDays = calcWorkingDaysForPeriod(rec.service_start_date || rec.joining_date, rec.term_completion_date, selectedYear, selectedMonth);
                                const proRataBasic = calcProRataBasic(inputs.basic, workingDays, daysInMonth);
                                const proRataHRA = Math.round((currentHRA / daysInMonth) * workingDays);
                                const proRataMedical = Math.round((rec.medical_allowance / daysInMonth) * workingDays);
                                const grossPay = proRataBasic + proRataHRA + proRataMedical + inputs.arrear;
                                const pTax = ptaxOf(inputs, grossPay);
                                const hraDed = inputs.hraDeduction;
                                const totalDed = hraDed + inputs.medicalDeduction + pTax + inputs.ta + inputs.idCardCharge + inputs.electricityBill + inputs.otherDeduction;
                                const netPay = grossPay - totalDed;

                                const earnings: [string, number][] = [
                                    ["Pro-Rata Basic Salary", proRataBasic],
                                    ["House Rent Allowance (HRA)", proRataHRA],
                                    ["Medical Allowance", proRataMedical],
                                    ["Arrear", inputs.arrear],
                                ];
                                const deductions: [string, number][] = [
                                    ["Hostel Rent / Campus Accommodation", hraDed],
                                    ["Medical Deductions", inputs.medicalDeduction],
                                    ["Professional Tax (PTAX Assam)", pTax],
                                    ["Travel Allowance", inputs.ta],
                                    ["ID Card Charges", inputs.idCardCharge],
                                    ["Library Fine", 0],
                                    ["Electricity Bill", inputs.electricityBill],
                                    ["Other Deductions", inputs.otherDeduction],
                                ];
                                const rowCount = Math.max(earnings.length, deductions.length);
                                const info: [string, React.ReactNode][][] = [
                                    [["Employee Name", <b key="n">{rec.first_name}</b>], ["Employee ID", <b key="i" className="font-mono">{rec.employee_id}</b>]],
                                    [["Department", rec.department && rec.department !== "—" ? <DepartmentName name={rec.department} /> : "—"], ["Designation / Role", rec.designation || "—"]],
                                    [["Joining Date", fmtDate(rec.joining_date)], ["Worked Days", <b key="w">{workingDays} / {daysInMonth} Days</b>]],
                                    [["Bank Account Number", <span key="b" className="font-mono">{rec.bank_account_number || "—"}</span>], ["Payroll Month", `${MONTHS.find(m => m.value === selectedMonth)?.label} ${selectedYear}`]],
                                ];

                                return (
                                    <div className="text-[12px] leading-snug">
                                        {/* Letterhead */}
                                        <div className="flex items-center gap-3 border-b-2 border-zinc-800 pb-2">
                                            <img src={`${import.meta.env.BASE_URL}IITG_Large_Logo.gif`} alt="IITG Logo" className="h-12 w-12 shrink-0 object-contain" />
                                            <div className="flex-1 text-center">
                                                <h2 className="font-serif text-base font-bold uppercase tracking-wide text-zinc-950">Indian Institute of Technology Guwahati</h2>
                                                <h3 className="text-[11px] font-semibold uppercase tracking-[0.16em] text-zinc-700">Research & Development (R&D) Cell</h3>
                                            </div>
                                            <div className="h-12 w-12 shrink-0" aria-hidden />
                                        </div>

                                        {/* Title */}
                                        <div className="mt-2 grid grid-cols-3 items-center border-b border-zinc-800 pb-1.5">
                                            <span aria-hidden />
                                            <span className="text-center text-[13px] font-bold uppercase tracking-[0.2em]">Salary Slip</span>
                                            <span className="text-right text-[12px] font-semibold uppercase tracking-wider">
                                                {MONTHS.find(m => m.value === selectedMonth)?.label} {selectedYear}
                                            </span>
                                        </div>

                                        {/* Employee details */}
                                        <table className="mt-2 w-full border-collapse border border-zinc-300">
                                            <tbody>
                                                {info.map((pair, i) => (
                                                    <tr key={i} className="border-b border-zinc-300 last:border-b-0">
                                                        {pair.map(([k, v]) => (
                                                            <React.Fragment key={k}>
                                                                <td className="w-[19%] border-r border-zinc-300 px-2 py-1 font-medium text-zinc-600">{k}</td>
                                                                <td className="w-[31%] border-r border-zinc-300 px-2 py-1 last:border-r-0">{v}</td>
                                                            </React.Fragment>
                                                        ))}
                                                    </tr>
                                                ))}
                                            </tbody>
                                        </table>

                                        {/* Earnings | Deductions side by side */}
                                        <table className="mt-2 w-full border-collapse border border-zinc-400">
                                            <thead>
                                                <tr className="border-b border-zinc-400 bg-zinc-100" style={{ WebkitPrintColorAdjust: "exact", printColorAdjust: "exact" }}>
                                                    <th className="w-[32%] px-2 py-1 text-left text-[10.5px] font-bold uppercase tracking-wider">Earnings</th>
                                                    <th className="w-[18%] border-r border-zinc-400 px-2 py-1 text-right text-[10.5px] font-bold uppercase tracking-wider">Amount (₹)</th>
                                                    <th className="w-[32%] px-2 py-1 text-left text-[10.5px] font-bold uppercase tracking-wider">Deductions &amp; Deductibles</th>
                                                    <th className="w-[18%] px-2 py-1 text-right text-[10.5px] font-bold uppercase tracking-wider">Amount (₹)</th>
                                                </tr>
                                            </thead>
                                            <tbody>
                                                {Array.from({ length: rowCount }).map((_, i) => (
                                                    <tr key={i} className="border-b border-zinc-200">
                                                        <td className="px-2 py-1">{earnings[i]?.[0] ?? "\u00a0"}</td>
                                                        <td className="border-r border-zinc-400 px-2 py-1 text-right tabular-nums">{earnings[i] ? fmt(earnings[i][1]) : ""}</td>
                                                        <td className="px-2 py-1">{deductions[i]?.[0] ?? "\u00a0"}</td>
                                                        <td className="px-2 py-1 text-right tabular-nums">{deductions[i] ? fmt(deductions[i][1]) : ""}</td>
                                                    </tr>
                                                ))}
                                            </tbody>
                                            <tfoot>
                                                <tr className="border-t border-zinc-500 font-bold">
                                                    <td className="px-2 py-1.5">Gross Earnings Total</td>
                                                    <td className="border-r border-zinc-400 px-2 py-1.5 text-right tabular-nums">{fmt(grossPay)}</td>
                                                    <td className="px-2 py-1.5">Total Deductions</td>
                                                    <td className="px-2 py-1.5 text-right tabular-nums">{fmt(totalDed)}</td>
                                                </tr>
                                            </tfoot>
                                        </table>

                                        {/* Net pay */}
                                        <div className="mt-2 flex items-center justify-between gap-3 border border-zinc-800 px-3 py-2">
                                            <div className="min-w-0">
                                                <p className="text-[10px] font-bold uppercase tracking-wider text-zinc-500">Net Pay Credited to Account</p>
                                                <p className="text-[11.5px] font-semibold italic text-zinc-700">In Words: {numToWords(netPay)}</p>
                                            </div>
                                            <div className="shrink-0 text-right">
                                                <span className="block text-[10px] font-bold uppercase tracking-wider text-zinc-500">Net Disbursed</span>
                                                <span className="font-serif text-lg font-black tabular-nums tracking-tight text-zinc-950">{fmt(netPay)}</span>
                                            </div>
                                        </div>

                                        {(inputs.comment || inputs.remarks) && (
                                            <div className="mt-2 space-y-0.5 border border-dashed border-zinc-300 px-2 py-1.5 text-[11px] text-zinc-600">
                                                {inputs.comment && <p><span className="font-bold">Comment Note:</span> {inputs.comment}</p>}
                                                {inputs.remarks && <p><span className="font-bold">Remarks:</span> {inputs.remarks}</p>}
                                            </div>
                                        )}

                                        <p className="mt-3 border-t border-zinc-300 pt-1.5 text-[10px] text-zinc-500">
                                            This is a computer-generated salary statement and does not require a signature.
                                        </p>
                                    </div>
                                );
                            })()}
                        </div>
                    </div>
                </div>,
                document.body,
            )}

            {/* ── Scheme-wise BMR Entry Modal ── */}
            {bmrModalOpen && (() => {
                const schemeName = (() => {
                    if (selectedBulkRecords.length === 0) return "—";
                    const firstRecord = selectedBulkRecords[0];
                    const pNo = (firstRecord.project_no || "").trim();
                    return (pNo && schemeNumberMap[pNo] ? schemeNumberMap[pNo].trim() : "") || pNo || "—";
                })();
                const staffList = selectedBulkRecords;
                return (
                    <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/60 backdrop-blur-sm p-4" onClick={() => !bmrSubmitting && setBmrModalOpen(false)}>
                        <div
                            className="relative w-full max-w-lg overflow-hidden rounded-2xl border border-[#E4E4E7] bg-white shadow-2xl dark:border-[#3F3F46] dark:bg-[#1C1C1E] animate-in fade-in zoom-in-95 duration-200"
                            onClick={e => e.stopPropagation()}
                        >
                            {/* Color bar */}
                            <div className="h-[3px] bg-gradient-to-r from-emerald-400 via-emerald-500 to-[#D97757]" />

                            {/* Header */}
                            <div className="flex items-center justify-between border-b border-[#E4E4E7] bg-[#FAFAF9] px-6 py-4 dark:border-[#3F3F46] dark:bg-[#27272A]">
                                <div className="flex items-center gap-3">
                                    <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-emerald-50 text-emerald-600 dark:bg-emerald-950/30 dark:text-emerald-400 border border-emerald-200/50 dark:border-emerald-900/40">
                                        <IndianRupee className="h-4 w-4" />
                                    </div>
                                    <div>
                                        <h3 className="text-[15px] font-extrabold text-[#3F3F46] dark:text-[#E4E4E7]">Enter BMR Number</h3>
                                        <p className="text-[11px] font-medium text-[#71717A] dark:text-[#A1A1AA]">
                                            One BMR for all staff under scheme <span className="font-bold text-violet-600 dark:text-violet-400">{schemeName}</span>
                                        </p>
                                        <p className="mt-0.5 text-[11px] font-semibold text-emerald-700 dark:text-emerald-400">
                                            Salary for {new Date(selectedYear, selectedMonth, 1).toLocaleDateString("en-IN", { month: "long", year: "numeric" })}
                                        </p>
                                    </div>
                                </div>
                                {!bmrSubmitting && (
                                    <button onClick={() => { setBmrModalOpen(false); setSelectedBulkRecords([]); }} className="flex h-8 w-8 items-center justify-center rounded-lg border border-[#E4E4E7] text-[#71717A] hover:bg-zinc-100 dark:border-[#3F3F46] dark:hover:bg-zinc-800 transition-colors">
                                        <X className="h-4 w-4" />
                                    </button>
                                )}
                            </div>

                            {/* Staff list summary */}
                            <div className="max-h-52 overflow-y-auto px-6 py-4 space-y-2">
                                <p className="text-[11px] font-extrabold uppercase tracking-wider text-[#71717A] dark:text-[#A1A1AA] mb-2">
                                    {staffList.length} Staff Selected
                                </p>
                                {staffList.map((r, idx) => {
                                    const dim = getDaysInMonth(selectedYear, selectedMonth);
                                    const { inputs, currentHRA } = getRowInputs(r.docName);
                                    const wd = calcWorkingDaysForPeriod(r.service_start_date || r.joining_date, r.term_completion_date, selectedYear, selectedMonth);
                                    const prb = calcProRataBasic(inputs.basic, wd, dim);
                                    const proRataHRA = Math.round((currentHRA / dim) * wd);
                                    const proRataMedical = Math.round((r.medical_allowance / dim) * wd);
                                    const grossPay = prb + proRataHRA + proRataMedical + inputs.arrear;
                                    const salaryGap: SalaryGap | null = pendingBulkCommits[r.employee_id]?.salary_gap ?? null;
                                    return (
                                        <div key={r.employee_id} className="rounded-lg border border-[#E4E4E7] dark:border-[#3F3F46] bg-[#FAFAF9] dark:bg-[#27272A] px-3 py-2">
                                            <div className="flex items-center justify-between">
                                                <div className="flex items-center gap-2.5 min-w-0">
                                                    <span className="shrink-0 inline-flex h-5 w-5 items-center justify-center rounded-full bg-emerald-100 dark:bg-emerald-950/30 text-[9px] font-bold text-emerald-700 dark:text-emerald-400">{idx + 1}</span>
                                                    <div className="min-w-0">
                                                        <p className="text-[12px] font-semibold text-[#3F3F46] dark:text-[#E4E4E7] truncate">{r.first_name}</p>
                                                        <p className="text-[10px] font-mono text-[#71717A] dark:text-[#A1A1AA]">{r.employee_id}</p>
                                                    </div>
                                                </div>
                                                <span className="shrink-0 text-[12px] font-bold tabular-nums text-amber-700 dark:text-amber-400">
                                                    {fmt(grossPay)}
                                                </span>
                                            </div>

                                            {/* Calculation breakdown */}
                                            <div className="mt-2 rounded-md border border-dashed border-[#E4E4E7] dark:border-[#3F3F46] bg-white/60 dark:bg-black/10 px-2.5 py-1.5 text-[10.5px] text-[#52525B] dark:text-[#A1A1AA]">
                                                <div className="flex items-center justify-between">
                                                    <span>Working days</span>
                                                    <span className="font-mono font-semibold text-[#3F3F46] dark:text-[#E4E4E7]">{wd} / {dim}</span>
                                                </div>
                                                <div className="mt-1 flex items-center justify-between gap-2">
                                                    <span title={`Basic ÷ ${dim} days × ${wd} worked days`}>
                                                        Basic
                                                    </span>
                                                    <input
                                                        type="number"
                                                        value={inputs.basic || ""}
                                                        onChange={e => handleInputChange(r.docName, "basic", parseInt(e.target.value, 10) || 0)}
                                                        onWheel={e => e.currentTarget.blur()}
                                                        className="w-20 rounded border border-[#E4E4E7] dark:border-[#3F3F46] bg-white dark:bg-zinc-800 px-1.5 py-0.5 text-right font-mono text-[10.5px] focus:outline-none focus:ring-1 focus:ring-[#D97757]/40"
                                                        placeholder="0"
                                                        min="0"
                                                        step="1"
                                                    />
                                                </div>
                                                <div className="flex items-center justify-between">
                                                    <span>→ Basic (pro-rata)</span>
                                                    <span className="font-mono">{fmt(prb)}</span>
                                                </div>
                                                <div className="flex items-center justify-between">
                                                    <span title={`HRA ${fmt(currentHRA)} ÷ ${dim} days × ${wd} worked days`}>
                                                        HRA (pro-rata)
                                                    </span>
                                                    <span className="font-mono">{fmt(proRataHRA)}</span>
                                                </div>
                                                <div className="flex items-center justify-between">
                                                    <span title={`Medical allowance ${fmt(r.medical_allowance)} ÷ ${dim} days × ${wd} worked days`}>
                                                        Medical (pro-rata)
                                                    </span>
                                                    <span className="font-mono">{fmt(proRataMedical)}</span>
                                                </div>
                                                <div className="flex items-center justify-between gap-2">
                                                    <span>Arrear</span>
                                                    <input
                                                        type="number"
                                                        value={inputs.arrear || ""}
                                                        onChange={e => handleInputChange(r.docName, "arrear", parseInt(e.target.value, 10) || 0)}
                                                        onWheel={e => e.currentTarget.blur()}
                                                        className="w-20 rounded border border-[#E4E4E7] dark:border-[#3F3F46] bg-white dark:bg-zinc-800 px-1.5 py-0.5 text-right font-mono text-[10.5px] focus:outline-none focus:ring-1 focus:ring-[#D97757]/40"
                                                        placeholder="0"
                                                        min="0"
                                                        step="1"
                                                    />
                                                </div>
                                                <div className="mt-1 flex items-center justify-between border-t border-dashed border-[#E4E4E7] dark:border-[#3F3F46] pt-1 font-bold text-[#3F3F46] dark:text-[#E4E4E7]">
                                                    <span>Gross payout</span>
                                                    <span className="font-mono">{fmt(grossPay)}</span>
                                                </div>
                                            </div>
                                            {salaryGap && (
                                                <div className="mt-2 flex items-start gap-2 rounded-lg border border-amber-200/60 dark:border-amber-900/40 bg-amber-50/60 dark:bg-amber-950/10 px-2.5 py-2">
                                                    <Info className="h-3.5 w-3.5 shrink-0 mt-0.5 text-amber-600 dark:text-amber-400" />
                                                    <div className="min-w-0 text-[11px] text-[#52525B] dark:text-[#A1A1AA]">
                                                        <p>
                                                            <span className="font-bold text-amber-700 dark:text-amber-400">Tenure gap:</span>{" "}
                                                            {salaryGap.gap_ranges.map((g, gi) => (
                                                                <span key={gi}>
                                                                    {gi > 0 && ", "}
                                                                    {fmtDate(g.from)} – {fmtDate(g.to)} ({g.days}d)
                                                                </span>
                                                            ))}
                                                            {" "}unpaid this month. Payable {salaryGap.payable_days}/{salaryGap.total_days_in_month} days.
                                                        </p>
                                                        <p className="mt-1">
                                                            <span className="font-bold text-amber-700 dark:text-amber-400">Prorated basic (reference):</span>{" "}
                                                            {fmt(salaryGap.prorated_basic_salary)} — cross-check against the commit amount above before submitting.
                                                        </p>
                                                    </div>
                                                </div>
                                            )}
                                        </div>
                                    );
                                })}
                            </div>

                            {/* Total */}
                            {(() => {
                                const dim = getDaysInMonth(selectedYear, selectedMonth);
                                const selectedTotal = selectedBulkRecords.reduce((sum, r) => {
                                    const { inputs, currentHRA } = getRowInputs(r.docName);
                                    const wd = calcWorkingDaysForPeriod(r.service_start_date || r.joining_date, r.term_completion_date, selectedYear, selectedMonth);
                                    const prb = calcProRataBasic(inputs.basic, wd, dim);
                                    const proRataHRA = Math.round((currentHRA / dim) * wd);
                                    const proRataMedical = Math.round((r.medical_allowance / dim) * wd);
                                    const grossPay = prb + proRataHRA + proRataMedical + inputs.arrear;
                                    return sum + grossPay;
                                }, 0);
                                return (
                                    <div className="mx-6 flex items-center justify-between rounded-lg bg-emerald-50 dark:bg-emerald-950/20 border border-emerald-200/60 dark:border-emerald-900/40 px-4 py-2.5">
                                        <span className="text-[12px] font-bold text-emerald-800 dark:text-emerald-400">Total Gross Payout</span>
                                        <span className="text-[15px] font-extrabold tabular-nums text-emerald-900 dark:text-emerald-300">
                                            {fmt(selectedTotal)}
                                        </span>
                                    </div>
                                );
                            })()}

                            {/* BMR input */}
                            <div className="px-6 pt-4 pb-2">
                                <label className="block text-[11px] font-extrabold uppercase tracking-wider text-[#3F3F46] dark:text-[#E4E4E7] mb-1.5">
                                    BMR Number <span className="text-red-500">*</span>
                                </label>
                                <input
                                    type="text"
                                    value={bmrInput}
                                    onChange={e => { setBmrInput(e.target.value); setBmrError(null); }}
                                    onKeyDown={e => { if (e.key === "Enter" && !bmrSubmitting) handleBmrSubmit(); }}
                                    placeholder="Enter BMR number for this scheme..."
                                    autoFocus
                                    maxLength={FIELD_CHAR_LIMITS.Data}
                                    className="w-full rounded-lg border-2 border-[#E4E4E7] bg-white px-4 py-2.5 text-[13px] font-semibold text-[#3F3F46] outline-none placeholder:text-[#A1A1AA] focus:border-emerald-500 focus:ring-2 focus:ring-emerald-500/15 transition-all dark:border-[#3F3F46] dark:bg-[#27272A] dark:text-[#E4E4E7] dark:placeholder:text-[#71717A] dark:focus:border-emerald-500"
                                />
                                <CharLimitAlert value={bmrInput} maxLength={FIELD_CHAR_LIMITS.Data} className="mt-1.5" />
                                {bmrError && (
                                    <p className="mt-1.5 flex items-center gap-1 text-[11px] font-semibold text-red-600 dark:text-red-400">
                                        <AlertCircle className="h-3 w-3" /> {bmrError}
                                    </p>
                                )}
                            </div>

                            {/* Actions */}
                            <div className="flex items-center justify-end gap-3 border-t border-[#E4E4E7] dark:border-[#3F3F46] px-6 py-4">
                                <button
                                    onClick={() => { setBmrModalOpen(false); setSelectedBulkRecords([]); }}
                                    disabled={bmrSubmitting}
                                    className="inline-flex h-9 items-center gap-2 rounded-lg border border-[#E4E4E7] bg-white px-4 text-[12px] font-bold text-[#3F3F46] transition-all hover:bg-[#FAFAF9] disabled:opacity-50 dark:border-[#3F3F46] dark:bg-[#27272A] dark:text-[#D4D4D8]"
                                >
                                    Cancel
                                </button>
                                <button
                                    onClick={handleBmrSubmit}
                                    disabled={bmrSubmitting || !bmrInput.trim()}
                                    className="inline-flex h-9 items-center gap-2 rounded-lg bg-emerald-600 px-4 text-[12px] font-bold text-white shadow-sm transition-all hover:bg-emerald-700 disabled:cursor-not-allowed disabled:opacity-60"
                                >
                                    {bmrSubmitting ? (
                                        <><Loader2 className="h-3.5 w-3.5 animate-spin" /> Processing {staffList.length} salaries...</>
                                    ) : (
                                        <><CheckCircle2 className="h-3.5 w-3.5" /> Submit BMR &amp; Process All</>
                                    )}
                                </button>
                            </div>
                        </div>
                    </div>
                );
            })()}

            {/* ── Payment Results Modal — per-employee success/error/skipped outcomes ── */}
            {resultsModalOpen && (() => {
                const successCount = paymentResults.filter(o => o.status === "success").length;
                const errorCount = paymentResults.filter(o => o.status === "error").length;
                const skippedCount = paymentResults.filter(o => o.status === "skipped").length;
                return (
                    <div className="fixed inset-0 z-[70] flex items-center justify-center bg-black/60 backdrop-blur-sm p-4" onClick={() => setResultsModalOpen(false)}>
                        <div
                            className="relative w-full max-w-lg overflow-hidden rounded-2xl border border-[#E4E4E7] bg-white shadow-2xl dark:border-[#3F3F46] dark:bg-[#1C1C1E] animate-in fade-in zoom-in-95 duration-200"
                            onClick={e => e.stopPropagation()}
                        >
                            <div className={cn(
                                "h-[3px]",
                                errorCount > 0 ? "bg-gradient-to-r from-red-400 via-amber-400 to-emerald-400" : "bg-gradient-to-r from-emerald-400 via-emerald-500 to-emerald-600"
                            )} />

                            {/* Header */}
                            <div className="flex items-center justify-between border-b border-[#E4E4E7] bg-[#FAFAF9] px-6 py-4 dark:border-[#3F3F46] dark:bg-[#27272A]">
                                <div className="flex items-center gap-3">
                                    <div className={cn(
                                        "flex h-9 w-9 items-center justify-center rounded-xl border",
                                        errorCount > 0
                                            ? "bg-amber-50 text-amber-600 border-amber-200/50 dark:bg-amber-950/30 dark:text-amber-400 dark:border-amber-900/40"
                                            : "bg-emerald-50 text-emerald-600 border-emerald-200/50 dark:bg-emerald-950/30 dark:text-emerald-400 dark:border-emerald-900/40"
                                    )}>
                                        {errorCount > 0 ? <AlertCircle className="h-4 w-4" /> : <CheckCircle2 className="h-4 w-4" />}
                                    </div>
                                    <div>
                                        <h3 className="text-[15px] font-extrabold text-[#3F3F46] dark:text-[#E4E4E7]">Payment Results</h3>
                                        <p className="text-[11px] font-medium text-[#71717A] dark:text-[#A1A1AA]">
                                            <span className="font-bold text-emerald-600 dark:text-emerald-400">{successCount} succeeded</span>
                                            {errorCount > 0 && <> · <span className="font-bold text-red-600 dark:text-red-400">{errorCount} failed</span></>}
                                            {skippedCount > 0 && <> · <span className="font-bold text-amber-600 dark:text-amber-400">{skippedCount} skipped</span></>}
                                        </p>
                                    </div>
                                </div>
                                <button onClick={() => setResultsModalOpen(false)} className="flex h-8 w-8 items-center justify-center rounded-lg border border-[#E4E4E7] text-[#71717A] hover:bg-zinc-100 dark:border-[#3F3F46] dark:hover:bg-zinc-800 transition-colors">
                                    <X className="h-4 w-4" />
                                </button>
                            </div>

                            {/* Per-employee outcome list */}
                            <div className="max-h-96 overflow-y-auto px-6 py-4 space-y-2">
                                {paymentResults.length === 0 ? (
                                    <p className="text-center text-[12px] text-[#71717A] dark:text-[#A1A1AA] py-6">No results to show.</p>
                                ) : (
                                    paymentResults.map((o, idx) => {
                                        const style = o.status === "success"
                                            ? { icon: <CheckCircle2 className="h-4 w-4" />, border: "border-emerald-200/60 dark:border-emerald-900/40", bg: "bg-emerald-50/60 dark:bg-emerald-950/10", iconColor: "text-emerald-600 dark:text-emerald-400" }
                                            : o.status === "skipped"
                                                ? { icon: <Info className="h-4 w-4" />, border: "border-amber-200/60 dark:border-amber-900/40", bg: "bg-amber-50/60 dark:bg-amber-950/10", iconColor: "text-amber-600 dark:text-amber-400" }
                                                : { icon: <XCircle className="h-4 w-4" />, border: "border-red-200/60 dark:border-red-900/40", bg: "bg-red-50/60 dark:bg-red-950/10", iconColor: "text-red-600 dark:text-red-400" };
                                        return (
                                            <div key={`${o.employeeId}-${idx}`} className={cn("flex items-start gap-2.5 rounded-lg border px-3 py-2.5", style.border, style.bg)}>
                                                <span className={cn("shrink-0 mt-0.5", style.iconColor)}>{style.icon}</span>
                                                <div className="min-w-0 flex-1">
                                                    <div className="flex items-center justify-between gap-2">
                                                        <p className="text-[12px] font-semibold text-[#3F3F46] dark:text-[#E4E4E7] truncate">{o.name}</p>
                                                        <span className="shrink-0 text-[10px] font-mono text-[#71717A] dark:text-[#A1A1AA]">{o.employeeId}</span>
                                                    </div>
                                                    <p className="text-[11px] text-[#52525B] dark:text-[#A1A1AA] mt-0.5">{o.message}</p>
                                                </div>
                                            </div>
                                        );
                                    })
                                )}
                            </div>

                            {/* Actions */}
                            <div className="flex items-center justify-end gap-3 border-t border-[#E4E4E7] dark:border-[#3F3F46] px-6 py-4">
                                <button
                                    onClick={() => { setResultsModalOpen(false); setPaymentResults([]); }}
                                    className="inline-flex h-9 items-center gap-2 rounded-lg bg-emerald-600 px-4 text-[12px] font-bold text-white shadow-sm transition-all hover:bg-emerald-700"
                                >
                                    Close
                                </button>
                            </div>
                        </div>
                    </div>
                );
            })()}
        </div>
    );
};

export default SalaryModule;
