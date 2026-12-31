import React, { useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useFrappeGetCall } from "frappe-react-sdk";
import {
    AlertCircleIcon,
    ArrowLeftIcon,
    ArchiveIcon,
    ChevronDownIcon,
    ChevronRightIcon,
    FileSpreadsheetIcon,
    FolderKanban,
    IndianRupee,
    Loader2,
    SearchIcon,
    XIcon,
} from "lucide-react";
import { cn } from "@/lib/utils";
import "@/pages/dashboards/projectStaffDashboard.css";
import LegacyWorkbookViewer from "@/components/LegacyWorkbookViewer";
import type { LegacyFile } from "@/components/LegacyWorkbookViewer";

interface LegacyProject {
    refNum: string | null;
    projectNumber: string;
    empId: string | number | null;
    projectTitle: string | null;
    piName?: string | null;
    piEmail?: string | null;
    coPIName?: string | null;
    coPIEmailId?: string | null;
    projectScheme?: string | null;
    sanctionLetterNo?: string | null;
    sanctionLetterDate?: string | null;
    projectCategory?: string | null;
    otherProjectCategory?: string | null;
    projectType?: string | null;
    department?: string | null;
    departmentInitials?: string | null;
    fundingAgency?: string | null;
    verdictDate?: string | null;
    completionDate?: string | null;
    totalSanctionedAmount?: string | number | null;
    projectStatus?: string | null;
    has_metadata: boolean;
    files: LegacyFile[];
}

interface LegacySystem {
    source_system: string;
    db_configured: boolean;
    db_error: string | null;
    project_count: number;
    file_count: number;
    projects: LegacyProject[];
}

interface MyLegacyProjectsResponse {
    employee_id: number | null;
    systems: LegacySystem[];
}

const cardClasses = "psd-card !rounded-xl";

const formatDate = (value?: string | null) => {
    if (!value) return "";
    const parsed = new Date(value.replace(" ", "T"));
    if (Number.isNaN(parsed.getTime())) return value;
    return parsed.toLocaleDateString("en-IN", {
        day: "2-digit",
        month: "short",
        year: "numeric",
    });
};

const formatAmount = (value?: string | number | null) => {
    if (value === null || value === undefined || value === "") return "";
    const amount = typeof value === "number" ? value : Number(value);
    if (Number.isNaN(amount)) return String(value);
    return amount.toLocaleString("en-IN", {
        style: "currency",
        currency: "INR",
        maximumFractionDigits: 0,
    });
};

const Badge = ({ children }: { children: React.ReactNode }) => (
    <span className="rounded-full border border-[var(--psd-primary)]/35 bg-[var(--psd-primary-light)] px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-[var(--psd-primary)]">
        {children}
    </span>
);

const SummaryCard = ({
    icon: Icon,
    label,
    value,
    note,
    compact,
}: {
    icon: React.ElementType;
    label: string;
    value: number | string;
    note?: string;
    compact?: boolean;
}) => (
    <div className={cn(cardClasses, "flex items-center gap-3 p-4")}>
        <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-[var(--psd-primary-light)] text-[var(--psd-primary)]">
            <Icon className="h-5 w-5" />
        </div>
        <div className="min-w-0">
            <div
                className={cn(
                    "font-extrabold text-[var(--psd-heading)]",
                    // Currency totals run long — give them a smaller size so a crore-scale
                    // figure still fits the card next to the plain counts.
                    compact ? "text-[15px]" : "text-[20px]",
                )}
            >
                {value}
            </div>
            <div className="text-[11px] font-bold uppercase tracking-wide text-[var(--psd-body)]">
                {label}
            </div>
            {note && (
                <div className="mt-0.5 text-[10px] font-medium text-[var(--psd-muted)]">{note}</div>
            )}
        </div>
    </div>
);

/** Sanctioned amounts added up; a project without one counts as nothing. */
const sanctionedTotal = (projects: LegacyProject[]) =>
    projects.reduce((sum, project) => {
        const amount = Number(project.totalSanctionedAmount);
        return Number.isFinite(amount) ? sum + amount : sum;
    }, 0);

/** A category filter showing its sanctioned total. A bucket with no amounts says so, not ₹0. */
const CategoryCard = ({
    label,
    projects,
    selected,
    onClick,
}: {
    label: string;
    projects: LegacyProject[];
    selected: boolean;
    onClick: () => void;
}) => {
    const total = sanctionedTotal(projects);

    return (
        <button
            type="button"
            onClick={onClick}
            aria-pressed={selected}
            className={cn(
                "flex flex-col justify-between gap-2 rounded-xl border-2 p-3 text-left shadow-sm transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--psd-primary)]/50",
                selected
                    ? "border-[var(--psd-primary)] bg-[var(--psd-primary-light)]"
                    : "border-[var(--psd-border)] bg-[var(--psd-surface)] hover:border-[var(--psd-primary)]",
            )}
        >
            <span className="flex items-start justify-between gap-2">
                <span className="text-[12px] font-bold text-[var(--psd-heading)]">
                    {label}
                </span>
                <span
                    className={cn(
                        "shrink-0 rounded-full px-2 py-0.5 text-[11px] font-bold",
                        selected
                            ? "bg-[var(--psd-primary)] text-white"
                            : "bg-[var(--psd-bg)] text-[var(--psd-body)]",
                    )}
                >
                    {projects.length} {projects.length === 1 ? "project" : "projects"}
                </span>
            </span>
            {total > 0 ? (
                <span className="text-[19px] font-extrabold tabular-nums text-[#0A8A60] dark:text-emerald-300">
                    {formatAmount(total)}
                </span>
            ) : (
                <span className="text-[13px] font-semibold text-[var(--psd-body)]">
                    No amount recorded
                </span>
            )}
        </button>
    );
};

/**
 * Total sanctioned value of this system's *approved* projects.
 *
 * Only projects carrying database metadata can contribute — a file-only project has no
 * amount at all — so a system whose database is unreachable reports null rather than a
 * misleading zero.
 */
const approvedTotal = (system: LegacySystem) => {
    const approved = system.projects.filter(
        (project) =>
            project.has_metadata &&
            String(project.projectStatus || "").trim().toLowerCase() === "approved",
    );

    if (!system.db_configured || system.db_error) return null;

    return { total: sanctionedTotal(approved), count: approved.length };
};

/**
 * The buckets legacy projects are grouped into, in display order.
 *
 * Both legacy systems store the category as loosely-typed text in `projectCategory`:
 * the dropdown values ("Consultancy_D", "Consultancy_E", "Consultancy_T",
 * "Consultancy", "Research projects", "Start-UpGrant", "Training", "Shorttermcourse")
 * plus a long tail of free text ("Workshop", "Meeting", "CSR", ...) that goes to Others.
 */
const CATEGORIES = [
    { key: "consultancy_d", label: "Consultancy – Type D" },
    { key: "consultancy_e", label: "Consultancy – Type E" },
    { key: "consultancy_t", label: "Consultancy – Type T" },
    { key: "consultancy", label: "Consultancy (General)" },
    { key: "research", label: "Research Projects" },
    { key: "startup", label: "Start-up Grant" },
    { key: "training", label: "Training & Short-term Courses" },
    { key: "pdf", label: "Professional Development Fund (PDF)" },
    { key: "others", label: "Others" },
] as const;

type CategoryKey = (typeof CATEGORIES)[number]["key"];

const CATEGORY_LABEL = Object.fromEntries(
    CATEGORIES.map((category) => [category.key, category.label]),
) as Record<CategoryKey, string>;

// projectCategory, lowercased with spaces, hyphens and underscores removed.
const CATEGORY_BY_VALUE: Record<string, CategoryKey> = {
    consultancyd: "consultancy_d",
    consultancye: "consultancy_e",
    consultancyt: "consultancy_t",
    consultancy: "consultancy",
    researchprojects: "research",
    researchproject: "research",
    startupgrant: "startup",
    training: "training",
    shorttermcourse: "training",
    professionaldevelopmentfund: "pdf",
};

// File-only projects have no database row, so no projectCategory. The project number
// still carries a 3-letter type code at offset 4; use it where it maps to exactly one
// bucket. ICN is deliberately absent: it covers Consultancy D, E and T alike.
const CATEGORY_BY_TYPE_CODE: Record<string, CategoryKey> = {
    CNL: "consultancy",
    SPN: "research",
    SUG: "startup",
    STC: "training",
};

const categoryOf = (project: LegacyProject): CategoryKey => {
    // A PI's legacy PDF workbooks are indexed under the synthetic number PDF<empId>.
    if (/^PDF\d+$/i.test(project.projectNumber || "")) return "pdf";

    const value = (project.projectCategory || "").toLowerCase().replace(/[\s_-]+/g, "");
    if (value && value !== "select") return CATEGORY_BY_VALUE[value] ?? "others";

    const typeCode = (project.projectNumber || "").toUpperCase().slice(4, 7);
    return CATEGORY_BY_TYPE_CODE[typeCode] ?? "others";
};

/** Every field a user might remember a project by, flattened into one lowercase string. */
const searchableText = (project: LegacyProject) =>
    [
        CATEGORY_LABEL[categoryOf(project)],
        project.projectTitle,
        project.projectNumber,
        project.refNum,
        project.piName,
        project.piEmail,
        project.coPIName,
        project.coPIEmailId,
        project.department,
        project.departmentInitials,
        project.fundingAgency,
        project.projectType,
        project.projectCategory,
        project.otherProjectCategory,
        project.projectScheme,
        project.sanctionLetterNo,
        project.projectStatus,
        ...project.files.map((file) => file.file_name),
    ]
        .filter((value) => value !== null && value !== undefined && value !== "")
        .join(" ")
        .toLowerCase();

/** Every search term must appear somewhere, in any order ("dst 2015" finds both). */
const matchesSearch = (project: LegacyProject, terms: string[]) => {
    if (terms.length === 0) return true;
    const text = searchableText(project);
    return terms.every((term) => text.includes(term));
};

const EmptyState = ({ label }: { label: string }) => (
    <div className="flex min-h-28 flex-col items-center justify-center rounded-lg border border-dashed border-[var(--psd-border)] bg-[var(--psd-bg)] p-4 text-center">
        <ArchiveIcon className="mb-2 h-5 w-5 text-[var(--psd-muted)]" />
        <p className="text-[12px] font-medium text-[var(--psd-body)]">{label}</p>
    </div>
);

const DetailItem = ({ label, value }: { label: string; value?: React.ReactNode }) => {
    if (!value) return null;
    return (
        <div className="min-w-0">
            <div className="text-[10px] font-bold uppercase tracking-wide text-[var(--psd-body)]">
                {label}
            </div>
            <div className="mt-0.5 break-words text-[12px] text-[var(--psd-heading)]">
                {value}
            </div>
        </div>
    );
};

const ProjectRow: React.FC<{ project: LegacyProject; sourceSystem: string }> = ({
    project,
    sourceSystem,
}) => {
    const [isOpen, setIsOpen] = useState(false);
    const Chevron = isOpen ? ChevronDownIcon : ChevronRightIcon;

    return (
        <div className={cn(cardClasses, "overflow-hidden")}>
            <button
                type="button"
                onClick={() => setIsOpen((open) => !open)}
                className="flex w-full items-start gap-3 px-4 py-3 text-left transition-colors hover:bg-[var(--psd-primary-light)]/40"
            >
                <Chevron className="mt-0.5 h-4 w-4 flex-shrink-0 text-[var(--psd-body)]" />
                <div className="min-w-0 flex-1">
                    <div className="text-[13px] font-extrabold text-[var(--psd-heading)]">
                        {project.projectTitle || (
                            <span className="text-[var(--psd-body)]">
                                Untitled legacy project
                            </span>
                        )}
                    </div>
                    <div className="mt-1 flex flex-wrap items-center gap-1.5">
                        <span className="font-mono text-[11px] font-bold text-[var(--psd-primary)]">
                            {project.projectNumber}
                        </span>
                        {project.projectStatus && <Badge>{project.projectStatus}</Badge>}
                        {!project.has_metadata && <Badge>file only</Badge>}
                        <span className="flex items-center gap-1 text-[11px] font-semibold text-[var(--psd-body)]">
                            <FileSpreadsheetIcon className="h-3 w-3 text-[#059669]" />
                            {project.files.length}
                        </span>
                    </div>
                </div>
                {project.totalSanctionedAmount ? (
                    <div className="flex-shrink-0 text-[12px] font-bold text-[#0A8A60] dark:text-emerald-300">
                        {formatAmount(project.totalSanctionedAmount)}
                    </div>
                ) : null}
            </button>

            {isOpen && (
                <div className="space-y-3 border-t border-[#E4E4E7] p-4 dark:border-[#3F3F46]">
                    {project.has_metadata && (
                        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
                            <DetailItem label="PI" value={project.piName} />
                            <DetailItem label="PI Email" value={project.piEmail} />
                            <DetailItem label="Co-PI" value={project.coPIName} />
                            <DetailItem label="Department" value={project.department} />
                            <DetailItem label="Funding Agency" value={project.fundingAgency} />
                            <DetailItem label="Agency Type" value={project.projectType} />
                            <DetailItem
                                label="Category"
                                value={project.projectCategory || project.otherProjectCategory}
                            />
                            <DetailItem label="Scheme" value={project.projectScheme} />
                            <DetailItem
                                label="Sanction Letter"
                                value={
                                    project.sanctionLetterNo
                                        ? `${project.sanctionLetterNo}${
                                              project.sanctionLetterDate
                                                  ? ` · ${formatDate(project.sanctionLetterDate)}`
                                                  : ""
                                          }`
                                        : formatDate(project.sanctionLetterDate)
                                }
                            />
                            <DetailItem label="Sanctioned On" value={formatDate(project.verdictDate)} />
                            <DetailItem label="Completion" value={formatDate(project.completionDate)} />
                            <DetailItem label="Old Ref No" value={project.refNum} />
                        </div>
                    )}

                    {project.files.length === 0 ? (
                        <EmptyState label="No Excel file was indexed for this project." />
                    ) : (
                        <LegacyWorkbookViewer
                            files={project.files}
                            source={{ kind: "user", sourceSystem }}
                            showLedgerFigures
                        />
                    )}
                </div>
            )}
        </div>
    );
};

const MyLegacyProjects: React.FC = () => {
    const { data, error, isLoading } = useFrappeGetCall<{ message: MyLegacyProjectsResponse }>(
        "rndopsapp.legacy.my_api.get_my_legacy_projects",
    );

    const navigate = useNavigate();
    const payload = data?.message;
    const systems = useMemo(() => payload?.systems ?? [], [payload]);
    const [activeSystem, setActiveSystem] = useState<string>("");
    // Most legacy projects have no scanned Excel at all. This page is about the Excels,
    // so lead with those — but keep the rest one click away rather than hiding them.
    const [onlyWithFiles, setOnlyWithFiles] = useState(true);
    const [query, setQuery] = useState("");
    const [activeCategory, setActiveCategory] = useState<CategoryKey | "all">("all");
    const terms = useMemo(
        () => query.trim().toLowerCase().split(/\s+/).filter(Boolean),
        [query],
    );

    useEffect(() => {
        if (systems.length && !systems.some((system) => system.source_system === activeSystem)) {
            // Open on whichever system actually has Excel files, since that is what the
            // page is for; fall back to one with projects, then to the first tab.
            const withFiles = systems.find((system) => system.file_count > 0);
            const withProjects = systems.find((system) => system.project_count > 0);
            setActiveSystem((withFiles ?? withProjects ?? systems[0]).source_system);
        }
    }, [systems, activeSystem]);

    const active = systems.find((system) => system.source_system === activeSystem);

    if (isLoading) {
        return (
            <div className="flex items-center gap-2 p-6 text-sm text-[var(--psd-body)]">
                <Loader2 className="h-4 w-4 animate-spin" /> Loading your legacy projects&hellip;
            </div>
        );
    }

    if (error) {
        return (
            <div className="flex items-start gap-2 p-6 text-sm text-[#B91C1C] dark:text-[#FCA5A5]">
                <AlertCircleIcon className="mt-0.5 h-4 w-4 flex-shrink-0" />
                <span>
                    {(error as { message?: string })?.message ||
                        "Your legacy projects could not be loaded."}
                </span>
            </div>
        );
    }

    const totalProjects = systems.reduce((sum, system) => sum + system.project_count, 0);
    const totalFiles = systems.reduce((sum, system) => sum + system.file_count, 0);
    const approvedBySystem = systems.map((system) => ({
        system,
        approved: approvedTotal(system),
    }));
    // No asterisk anywhere means the footnote explaining it has nothing to attach to.
    const showAmountFootnote = approvedBySystem.some((entry) => entry.approved !== null);

    return (
        <div className="psd-root min-h-screen w-full space-y-2.5 pb-4 font-sans">
            <header className="psd-hero relative flex items-center justify-between gap-3 overflow-hidden rounded-lg border-[2.5px] border-transparent [background:linear-gradient(var(--psd-surface),var(--psd-surface))_padding-box,linear-gradient(135deg,#6842D9,#4775E8,#0DA875,#F59E0B,#F47721)_border-box] px-3 py-2">
                <div className="relative z-10 flex min-w-0 items-center gap-2.5">
                    <button
                        type="button"
                        onClick={() => navigate(-1)}
                        aria-label="Go back"
                        className="psd-focus grid size-8 shrink-0 place-items-center rounded-lg border border-[var(--psd-border)] bg-[var(--psd-surface)] text-[var(--psd-body)] transition-colors hover:border-[var(--psd-primary)] hover:text-[var(--psd-primary)]"
                    >
                        <ArrowLeftIcon className="h-3.5 w-3.5" />
                    </button>
                    <div className="grid size-[30px] shrink-0 place-items-center rounded-lg bg-gradient-to-br from-[#6842D9] to-[#4775E8] text-white shadow-sm">
                        <ArchiveIcon className="size-4" strokeWidth={1.8} />
                    </div>
                    <div className="min-w-0">
                        <div className="text-[10px] font-bold uppercase leading-none tracking-[0.16em] text-[var(--psd-body)]">
                            Legacy Records
                        </div>
                        <h1 className="mt-0.5 font-sans text-[16px] font-bold leading-tight tracking-[-0.01em] text-[var(--psd-heading)]">
                            My Old Project Excel
                        </h1>
                    </div>
                </div>
                <p className="relative z-10 hidden text-xs text-[var(--psd-body)] md:block">
                    Projects you ran in Proman and R&amp;D OPS before Pragati, matched to you by
                    employee ID
                    {payload?.employee_id ? ` (${payload.employee_id})` : ""}.
                </p>
            </header>

            <section className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                <SummaryCard icon={FolderKanban} label="Legacy Projects" value={totalProjects} />
                <SummaryCard icon={FileSpreadsheetIcon} label="Excel Files" value={totalFiles} />
                {approvedBySystem.map(({ system, approved }) => {
                    return (
                        <SummaryCard
                            key={system.source_system}
                            icon={IndianRupee}
                            label={`${system.source_system} Approved`}
                            value={
                                approved ? `${formatAmount(approved.total) || "₹0"} *` : "—"
                            }
                            note={
                                approved
                                    ? `${approved.count} approved ${
                                          approved.count === 1 ? "project" : "projects"
                                      }`
                                    : "details unavailable"
                            }
                            compact
                        />
                    );
                })}
            </section>

            {showAmountFootnote && (
                <p className="-mt-2 text-[11px] font-medium text-[var(--psd-body)]">
                    * Total of the listed titled projects only. Records found as a file but
                    with no matching entry in the legacy database carry no sanctioned amount,
                    so they are not counted.
                </p>
            )}

            {totalProjects === 0 ? (
                <div className={cn(cardClasses, "p-5")}>
                    <EmptyState
                        label={
                            payload?.employee_id
                                ? "No legacy projects were found for your employee ID."
                                : "Your Pragati profile has no numeric employee ID, so legacy projects cannot be matched to you."
                        }
                    />
                </div>
            ) : (
                <>
                    <div className="relative">
                        <SearchIcon className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--psd-muted)]" />
                        <input
                            type="text"
                            value={query}
                            onChange={(event) => setQuery(event.target.value)}
                            onKeyDown={(event) => {
                                if (event.key === "Escape") setQuery("");
                            }}
                            placeholder="Search by title, project no., PI, agency, department, sanction letter, file name…"
                            aria-label="Search legacy projects"
                            className="h-10 w-full rounded-lg border border-[var(--psd-border)] bg-[var(--psd-surface)] pl-9 pr-9 text-[13px] text-[var(--psd-heading)] placeholder:text-[var(--psd-muted)] focus:border-[var(--psd-primary)] focus:outline-none focus:ring-2 focus:ring-[var(--psd-primary)]/20 text-[var(--psd-heading)]"
                        />
                        {query && (
                            <button
                                type="button"
                                onClick={() => setQuery("")}
                                aria-label="Clear search"
                                className="absolute right-2 top-1/2 flex h-6 w-6 -translate-y-1/2 items-center justify-center rounded-md text-[var(--psd-body)] hover:bg-[var(--psd-bg)] hover:text-[var(--psd-heading)]"
                            >
                                <XIcon className="h-3.5 w-3.5" />
                            </button>
                        )}
                    </div>

                    <div role="tablist" className="flex flex-wrap items-center gap-1.5">
                        {systems.map((system) => {
                            const on = system.source_system === activeSystem;
                            return (
                                <button
                                    key={system.source_system}
                                    type="button"
                                    role="tab"
                                    aria-selected={on}
                                    onClick={() => {
                                        setActiveSystem(system.source_system);
                                        setActiveCategory("all");
                                    }}
                                    className={cn(
                                        "psd-focus flex h-9 items-center gap-2 rounded-full border px-3.5 text-[12.5px] font-bold transition-all duration-200",
                                        on
                                            ? "border-transparent bg-[var(--psd-primary)] text-white shadow-sm"
                                            : "border-[var(--psd-border)] bg-[var(--psd-surface)] text-[var(--psd-body)] hover:border-[var(--psd-primary)] hover:text-[var(--psd-primary)]",
                                    )}
                                >
                                    {system.source_system}
                                    <span
                                        className={cn(
                                            "rounded-full px-1.5 text-[11px] leading-[18px] tabular-nums",
                                            on ? "bg-white/25" : "bg-[var(--psd-bg)]",
                                        )}
                                    >
                                        {terms.length > 0
                                            ? `${system.projects.filter((p) => matchesSearch(p, terms)).length} matching`
                                            : `${system.project_count} projects · ${system.file_count} files`}
                                    </span>
                                </button>
                            );
                        })}
                    </div>

                    {active && (
                        <section className="space-y-3">
                            {active.db_error && (
                                <div className="flex items-start gap-2 rounded-xl border border-[#FDE68A] bg-[#FFFBEB]/70 p-3 text-[12px] font-medium text-[#B45309] dark:border-[#F59E0B]/30 dark:bg-[#F59E0B]/10 dark:text-[#FCD34D]">
                                    <AlertCircleIcon className="mt-0.5 h-4 w-4 flex-shrink-0" />
                                    <span>
                                        Project details are unavailable for {active.source_system} —
                                        the files below are still listed, but without titles or
                                        amounts. ({active.db_error})
                                    </span>
                                </div>
                            )}

                            {(() => {
                                const matching = active.projects.filter((p) =>
                                    matchesSearch(p, terms),
                                );
                                const withFiles = matching.filter((p) => p.files.length > 0);
                                const hiddenCount = matching.length - withFiles.length;
                                // A search is a deliberate lookup: show every match, Excel or
                                // not, so the checkbox can never hide what the user asked for.
                                const isSearching = terms.length > 0;
                                const visible = isSearching || !onlyWithFiles ? matching : withFiles;

                                const presentCategories = new Set(visible.map(categoryOf));

                                const shown =
                                    activeCategory === "all"
                                        ? visible
                                        : visible.filter((p) => categoryOf(p) === activeCategory);

                                const groups = CATEGORIES.map((category) => ({
                                    ...category,
                                    projects: shown.filter((p) => categoryOf(p) === category.key),
                                })).filter((group) => group.projects.length > 0);

                                // Only categories present in the current view get a card, plus
                                // the selected one so it can always be switched off again.
                                const cards = CATEGORIES.filter(
                                    (category) =>
                                        presentCategories.has(category.key) ||
                                        category.key === activeCategory,
                                );

                                let emptyLabel = `No ${active.source_system} projects with an Excel file were found for you.`;
                                if (activeCategory !== "all" && visible.length > 0) {
                                    emptyLabel = `No ${CATEGORY_LABEL[activeCategory]} projects here.`;
                                } else if (isSearching) {
                                    emptyLabel = `No ${active.source_system} projects match "${query.trim()}".`;
                                }

                                return (
                                    <>
                                        {!isSearching && hiddenCount > 0 && (
                                            <label className="flex cursor-pointer items-center gap-2 text-[12px] font-semibold text-[var(--psd-body)]">
                                                <input
                                                    type="checkbox"
                                                    checked={onlyWithFiles}
                                                    onChange={(event) =>
                                                        setOnlyWithFiles(event.target.checked)
                                                    }
                                                    className="h-3.5 w-3.5 accent-[var(--psd-primary)]"
                                                />
                                                Only show projects with an Excel file
                                                <span className="text-[var(--psd-muted)]">
                                                    ({hiddenCount} without)
                                                </span>
                                            </label>
                                        )}

                                        {visible.length > 0 && (
                                            <div className="space-y-2">
                                                <p className="text-[12px] font-semibold text-[var(--psd-body)]">
                                                    Total sanctioned amount by category
                                                    <span className="font-medium text-[var(--psd-body)]">
                                                        {" "}
                                                        · select a card to filter the list
                                                    </span>
                                                </p>
                                                <div className="grid grid-cols-[repeat(auto-fill,minmax(220px,1fr))] gap-3">
                                                    <CategoryCard
                                                        label="All categories"
                                                        projects={visible}
                                                        selected={activeCategory === "all"}
                                                        onClick={() => setActiveCategory("all")}
                                                    />
                                                    {cards.map((category) => (
                                                        <CategoryCard
                                                            key={category.key}
                                                            label={category.label}
                                                            projects={visible.filter(
                                                                (p) => categoryOf(p) === category.key,
                                                            )}
                                                            selected={activeCategory === category.key}
                                                            onClick={() =>
                                                                setActiveCategory(
                                                                    activeCategory === category.key
                                                                        ? "all"
                                                                        : category.key,
                                                                )
                                                            }
                                                        />
                                                    ))}
                                                </div>
                                            </div>
                                        )}

                                        {isSearching && shown.length > 0 && (
                                            <p className="text-[11px] font-semibold text-[var(--psd-body)]">
                                                {shown.length} matching{" "}
                                                {shown.length === 1 ? "project" : "projects"}
                                            </p>
                                        )}

                                        {shown.length === 0 ? (
                                            <div className={cn(cardClasses, "p-5")}>
                                                <EmptyState label={emptyLabel} />
                                            </div>
                                        ) : (
                                            groups.map((group) => (
                                                <div key={group.key} className="space-y-2">
                                                    <h2 className="font-sans flex items-center gap-2 pt-2 text-[12px] font-extrabold uppercase tracking-wide text-[var(--psd-heading)]">
                                                        {group.label}
                                                        <span className="rounded-full bg-[var(--psd-primary-light)] px-2 py-0.5 text-[10px] text-[var(--psd-primary)]">
                                                            {group.projects.length}
                                                        </span>
                                                    </h2>
                                                    {group.projects.map((project) => (
                                                        <ProjectRow
                                                            key={`${active.source_system}:${project.projectNumber}:${project.refNum ?? ""}`}
                                                            project={project}
                                                            sourceSystem={active.source_system}
                                                        />
                                                    ))}
                                                </div>
                                            ))
                                        )}
                                    </>
                                );
                            })()}
                        </section>
                    )}
                </>
            )}
        </div>
    );
};

export default MyLegacyProjects;
