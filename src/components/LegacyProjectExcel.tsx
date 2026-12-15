import React, { useMemo } from "react";
import { AlertCircleIcon, ArchiveIcon, Loader2Icon } from "lucide-react";
import LegacyWorkbookViewer from "@/components/LegacyWorkbookViewer";
import { useLegacyFiles } from "@/hooks/useLegacyFiles";

const DetailItem: React.FC<{ label: string; value?: React.ReactNode }> = ({ label, value }) => (
    <div className="min-w-0">
        <div className="text-[10px] font-bold uppercase tracking-wide text-[#71717A] dark:text-[#A1A1AA]">
            {label}
        </div>
        <div className="mt-0.5 text-sm text-[#27272A] dark:text-[#E4E4E7] break-words">
            {value || <span className="text-[#A1A1AA]">&mdash;</span>}
        </div>
    </div>
);

const LegacyProjectExcel: React.FC<{ docname: string }> = ({ docname }) => {
    const { data, error, isLoading } = useLegacyFiles(docname);
    const payload = data?.message;
    const files = useMemo(() => payload?.files ?? [], [payload]);

    if (isLoading) {
        return (
            <div className="flex items-center gap-2 p-6 text-sm text-[#71717A] dark:text-[#A1A1AA]">
                <Loader2Icon className="h-4 w-4 animate-spin" /> Loading legacy record&hellip;
            </div>
        );
    }

    if (error || !payload?.has_mapping) {
        return (
            <div className="flex items-start gap-2 p-6 text-sm text-[#71717A] dark:text-[#A1A1AA]">
                <AlertCircleIcon className="mt-0.5 h-4 w-4 flex-shrink-0" />
                <span>No legacy record is linked to this project.</span>
            </div>
        );
    }

    const mapping = payload.mapping;

    if (mapping?.kind === "pdf") {
        return (
            <div className="space-y-4 p-1">
                <div className="rounded-xl border border-[#FDE68A] bg-[#FFFBEB]/70 p-4 dark:border-[#F59E0B]/30 dark:bg-[#F59E0B]/10">
                    <div className="mb-3 flex items-center gap-2">
                        <ArchiveIcon className="h-4 w-4 text-[#B45309] dark:text-[#FCD34D]" />
                        <h3 className="text-[11px] font-bold uppercase tracking-wide text-[#B45309] dark:text-[#FCD34D]">
                            Old PDF account from {mapping.source_system}
                        </h3>
                    </div>
                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
                        <DetailItem label="Old PDF Account" value={mapping.old_project_number} />
                        <DetailItem label="Fund" value={mapping.old_project_title} />
                        <DetailItem
                            label="Excel Files"
                            value={`${files.length} ${files.length === 1 ? "workbook" : "workbooks"}`}
                        />
                    </div>
                    <p className="mt-3 text-[11px] font-medium text-[#92400E] dark:text-[#FCD34D]/80">
                        Matched by employee ID from the legacy PDF workbook name.
                    </p>
                </div>

                <LegacyWorkbookViewer files={files} source={{ kind: "project", docname }} />
            </div>
        );
    }

    return (
        <div className="space-y-4 p-1">
            <div className="rounded-xl border border-[#FDE68A] bg-[#FFFBEB]/70 p-4 dark:border-[#F59E0B]/30 dark:bg-[#F59E0B]/10">
                <div className="mb-3 flex items-center gap-2">
                    <ArchiveIcon className="h-4 w-4 text-[#B45309] dark:text-[#FCD34D]" />
                    <h3 className="text-[11px] font-bold uppercase tracking-wide text-[#B45309] dark:text-[#FCD34D]">
                        Migrated from {mapping?.source_system}
                    </h3>
                </div>
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
                    <DetailItem label="Old Project Number" value={mapping?.old_project_number} />
                    <DetailItem
                        label="Old PI"
                        value={
                            mapping?.old_pi_name
                                ? mapping.old_pi_email
                                    ? `${mapping.old_pi_name} (${mapping.old_pi_email})`
                                    : mapping.old_pi_name
                                : undefined
                        }
                    />
                    <DetailItem label="Status" value={mapping?.old_status} />
                    <div className="sm:col-span-2 lg:col-span-4">
                        <DetailItem label="Old Project Title" value={mapping?.old_project_title} />
                    </div>
                </div>
            </div>

            {files.length === 0 ? (
                <div className="flex items-start gap-2 rounded-xl border border-[#D4D4D8] p-6 text-sm text-[#71717A] dark:border-[#52525B] dark:text-[#A1A1AA]">
                    <AlertCircleIcon className="mt-0.5 h-4 w-4 flex-shrink-0" />
                    <span>
                        This project was migrated from {mapping?.source_system}, but no legacy Excel
                        sheet was found for it on the file server.
                    </span>
                </div>
            ) : (
                <LegacyWorkbookViewer files={files} source={{ kind: "project", docname }} />
            )}
        </div>
    );
};

export default LegacyProjectExcel;
