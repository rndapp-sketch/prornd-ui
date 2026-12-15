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
                    <div className="flex gap-1 border-b border-[#E4E4E7] dark:border-[#3F3F46]">
                        {systems.map((system) => (
                            <button
                                key={system.source_system}
                                type="button"
                                onClick={() => setActiveSystem(system.source_system)}
                                className={cn(
                                    "px-3 py-2 text-[12px] font-bold transition-colors",
                                    system.source_system === activeSystem
                                        ? "border-b-2 border-[#4A6CF7] text-[#4A6CF7]"
                                        : "text-[#71717A] hover:text-[#18181B] dark:text-[#A1A1AA] dark:hover:text-[#E4E4E7]",
                                )}
                            >
                                {system.source_system} ({system.project_count} projects ·{" "}
                                {system.file_count} files)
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
                                const withFiles = active.projects.filter((p) => p.files.length > 0);
                                const hiddenCount = active.projects.length - withFiles.length;
                                const shown = onlyWithFiles ? withFiles : active.projects;

                                return (
                                    <>
                                        {hiddenCount > 0 && (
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

                                        {shown.length === 0 ? (
                                            <div className={cn(cardClasses, "p-5")}>
                                                <EmptyState
                                                    label={`No ${active.source_system} projects with an Excel file were found for you.`}
                                                />
                                            </div>
                                        ) : (
                                            shown.map((project) => (
                                                <ProjectRow
                                                    key={`${active.source_system}:${project.projectNumber}:${project.refNum ?? ""}`}
                                                    project={project}
                                                    sourceSystem={active.source_system}
                                                />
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
