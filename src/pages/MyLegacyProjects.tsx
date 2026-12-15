import React, { useEffect, useMemo, useState } from "react";
import { useFrappeGetCall } from "frappe-react-sdk";
import {
    AlertCircleIcon,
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

const cardClasses =
    "rounded-xl border border-[#E4E4E7] dark:border-[#3F3F46] bg-white dark:bg-[#27272A] shadow-sm";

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
    <span className="rounded-full border border-[#C7D2FE] bg-[#EEF2FF] px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-[#1E3A8A] dark:border-[#4A6CF7]/30 dark:bg-[#4A6CF7]/15 dark:text-[#C7D2FE]">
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
        <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-[#EEF2FF] text-[#4A6CF7] dark:bg-[#4A6CF7]/15 dark:text-[#93C5FD]">
            <Icon className="h-5 w-5" />
        </div>
        <div className="min-w-0">
            <div
                className={cn(
                    "font-extrabold text-[#18181B] dark:text-[#E4E4E7]",
                    // Currency totals run long — give them a smaller size so a crore-scale
                    // figure still fits the card next to the plain counts.
                    compact ? "text-[15px]" : "text-[20px]",
                )}
            >
                {value}
            </div>
            <div className="text-[11px] font-bold uppercase tracking-wide text-[#71717A] dark:text-[#A1A1AA]">
                {label}
            </div>
            {note && (
                <div className="mt-0.5 text-[10px] font-medium text-[#A1A1AA]">{note}</div>
            )}
        </div>
    </div>
);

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

    const total = approved.reduce((sum, project) => {
        const amount = Number(project.totalSanctionedAmount);
        return Number.isFinite(amount) ? sum + amount : sum;
    }, 0);

    return { total, count: approved.length };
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
    { key: "pdf", label: "Professional Development Fund" },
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
    <div className="flex min-h-28 flex-col items-center justify-center rounded-lg border border-dashed border-[#D4D4D8] bg-[#FAFAF9] p-4 text-center dark:border-[#52525B] dark:bg-[#18181B]">
        <ArchiveIcon className="mb-2 h-5 w-5 text-[#A1A1AA]" />
        <p className="text-[12px] font-medium text-[#71717A] dark:text-[#A1A1AA]">{label}</p>
    </div>
);

const DetailItem = ({ label, value }: { label: string; value?: React.ReactNode }) => {
    if (!value) return null;
    return (
        <div className="min-w-0">
            <div className="text-[10px] font-bold uppercase tracking-wide text-[#71717A] dark:text-[#A1A1AA]">
                {label}
            </div>
            <div className="mt-0.5 break-words text-[12px] text-[#27272A] dark:text-[#E4E4E7]">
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
                className="flex w-full items-start gap-3 px-4 py-3 text-left transition-colors hover:bg-[#FAFAF9] dark:hover:bg-[#18181B]"
            >
                <Chevron className="mt-0.5 h-4 w-4 flex-shrink-0 text-[#71717A]" />
                <div className="min-w-0 flex-1">
                    <div className="text-[13px] font-extrabold text-[#18181B] dark:text-[#E4E4E7]">
                        {project.projectTitle || (
                            <span className="text-[#71717A] dark:text-[#A1A1AA]">
                                Untitled legacy project
                            </span>
                        )}
                    </div>
                    <div className="mt-1 flex flex-wrap items-center gap-1.5">
                        <span className="font-mono text-[11px] font-bold text-[#4A6CF7]">
                            {project.projectNumber}
                        </span>
                        {project.projectStatus && <Badge>{project.projectStatus}</Badge>}
                        {!project.has_metadata && <Badge>file only</Badge>}
                        <span className="flex items-center gap-1 text-[11px] font-semibold text-[#71717A] dark:text-[#A1A1AA]">
                            <FileSpreadsheetIcon className="h-3 w-3 text-[#059669]" />
                            {project.files.length}
                        </span>
                    </div>
                </div>
                {project.totalSanctionedAmount ? (
                    <div className="flex-shrink-0 text-[12px] font-bold text-[#047857] dark:text-[#A7F3D0]">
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
            <div className="flex items-center gap-2 p-6 text-sm text-[#71717A] dark:text-[#A1A1AA]">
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
        <div className="space-y-5 p-4 sm:p-6">
            <header>
                <h1 className="flex items-center gap-2 text-[18px] font-extrabold text-[#18181B] dark:text-[#E4E4E7]">
                    <ArchiveIcon className="h-5 w-5 text-[#B45309] dark:text-[#FCD34D]" />
                    My Old Project Excel
                </h1>
                <p className="mt-1 text-[12px] font-medium text-[#71717A] dark:text-[#A1A1AA]">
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
                <p className="-mt-2 text-[11px] font-medium text-[#71717A] dark:text-[#A1A1AA]">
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
                        <SearchIcon className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#A1A1AA]" />
                        <input
                            type="text"
                            value={query}
                            onChange={(event) => setQuery(event.target.value)}
                            onKeyDown={(event) => {
                                if (event.key === "Escape") setQuery("");
                            }}
                            placeholder="Search by title, project no., PI, agency, department, sanction letter, file name…"
                            aria-label="Search legacy projects"
                            className="h-10 w-full rounded-lg border border-[#D4D4D8] bg-white pl-9 pr-9 text-[13px] text-[#27272A] placeholder:text-[#A1A1AA] focus:border-[#4A6CF7] focus:outline-none focus:ring-2 focus:ring-[#4A6CF7]/20 dark:border-[#52525B] dark:bg-[#18181B] dark:text-[#E4E4E7]"
                        />
                        {query && (
                            <button
                                type="button"
                                onClick={() => setQuery("")}
                                aria-label="Clear search"
                                className="absolute right-2 top-1/2 flex h-6 w-6 -translate-y-1/2 items-center justify-center rounded-md text-[#71717A] hover:bg-[#F4F4F5] hover:text-[#18181B] dark:hover:bg-[#27272A] dark:hover:text-[#E4E4E7]"
                            >
                                <XIcon className="h-3.5 w-3.5" />
                            </button>
                        )}
                    </div>

                    <div className="flex gap-1 border-b border-[#E4E4E7] dark:border-[#3F3F46]">
                        {systems.map((system) => (
                            <button
                                key={system.source_system}
                                type="button"
                                onClick={() => {
                                    setActiveSystem(system.source_system);
                                    setActiveCategory("all");
                                }}
                                className={cn(
                                    "px-3 py-2 text-[12px] font-bold transition-colors",
                                    system.source_system === activeSystem
                                        ? "border-b-2 border-[#4A6CF7] text-[#4A6CF7]"
                                        : "text-[#71717A] hover:text-[#18181B] dark:text-[#A1A1AA] dark:hover:text-[#E4E4E7]",
                                )}
                            >
                                {system.source_system}{" "}
                                {terms.length > 0
                                    ? `(${system.projects.filter((p) => matchesSearch(p, terms)).length} matching)`
                                    : `(${system.project_count} projects · ${system.file_count} files)`}
                            </button>
                        ))}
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

                                const categoryCounts = new Map<CategoryKey, number>();
                                visible.forEach((project) => {
                                    const key = categoryOf(project);
                                    categoryCounts.set(key, (categoryCounts.get(key) ?? 0) + 1);
                                });

                                const shown =
                                    activeCategory === "all"
                                        ? visible
                                        : visible.filter((p) => categoryOf(p) === activeCategory);

                                const groups = CATEGORIES.map((category) => ({
                                    ...category,
                                    projects: shown.filter((p) => categoryOf(p) === category.key),
                                })).filter((group) => group.projects.length > 0);

                                // Only categories present in the current view get a chip, plus
                                // the selected one so it can always be switched off again.
                                const chips = CATEGORIES.filter(
                                    (category) =>
                                        categoryCounts.has(category.key) ||
                                        category.key === activeCategory,
                                );

                                let emptyLabel = `No ${active.source_system} projects with an Excel file were found for you.`;
                                if (activeCategory !== "all" && visible.length > 0) {
                                    emptyLabel = `No ${CATEGORY_LABEL[activeCategory]} projects here.`;
                                } else if (isSearching) {
                                    emptyLabel = `No ${active.source_system} projects match "${query.trim()}".`;
                                }

                                const chipClass = (selected: boolean) =>
                                    cn(
                                        "flex items-center gap-1.5 rounded-full border px-3 py-1 text-[11px] font-bold transition-colors",
                                        selected
                                            ? "border-[#4A6CF7] bg-[#4A6CF7] text-white"
                                            : "border-[#D4D4D8] bg-white text-[#52525B] hover:bg-[#F4F4F5] dark:border-[#3F3F46] dark:bg-[#27272A] dark:text-[#D4D4D8] dark:hover:bg-[#3F3F46]",
                                    );

                                return (
                                    <>
                                        {!isSearching && hiddenCount > 0 && (
                                            <label className="flex cursor-pointer items-center gap-2 text-[12px] font-semibold text-[#71717A] dark:text-[#A1A1AA]">
                                                <input
                                                    type="checkbox"
                                                    checked={onlyWithFiles}
                                                    onChange={(event) =>
                                                        setOnlyWithFiles(event.target.checked)
                                                    }
                                                    className="h-3.5 w-3.5 accent-[#4A6CF7]"
                                                />
                                                Only show projects with an Excel file
                                                <span className="text-[#A1A1AA]">
                                                    ({hiddenCount} without)
                                                </span>
                                            </label>
                                        )}

                                        {visible.length > 0 && (
                                            <div className="flex flex-wrap gap-1.5">
                                                <button
                                                    type="button"
                                                    onClick={() => setActiveCategory("all")}
                                                    className={chipClass(activeCategory === "all")}
                                                >
                                                    All
                                                    <span className="opacity-70">{visible.length}</span>
                                                </button>
                                                {chips.map((category) => (
                                                    <button
                                                        key={category.key}
                                                        type="button"
                                                        onClick={() =>
                                                            setActiveCategory(
                                                                activeCategory === category.key
                                                                    ? "all"
                                                                    : category.key,
                                                            )
                                                        }
                                                        className={chipClass(
                                                            activeCategory === category.key,
                                                        )}
                                                    >
                                                        {category.label}
                                                        <span className="opacity-70">
                                                            {categoryCounts.get(category.key) ?? 0}
                                                        </span>
                                                    </button>
                                                ))}
                                            </div>
                                        )}

                                        {isSearching && shown.length > 0 && (
                                            <p className="text-[11px] font-semibold text-[#71717A] dark:text-[#A1A1AA]">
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
                                                    <h2 className="flex items-center gap-2 pt-2 text-[12px] font-extrabold uppercase tracking-wide text-[#3F3F46] dark:text-[#D4D4D8]">
                                                        {group.label}
                                                        <span className="rounded-full bg-[#F4F4F5] px-2 py-0.5 text-[10px] text-[#71717A] dark:bg-[#3F3F46] dark:text-[#A1A1AA]">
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
