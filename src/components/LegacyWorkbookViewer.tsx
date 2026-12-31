import React, { useEffect, useState } from "react";
import { useFrappeGetCall } from "frappe-react-sdk";
import {
    AlertCircleIcon,
    DownloadIcon,
    FileSpreadsheetIcon,
    Loader2Icon,
} from "lucide-react";
import LegacyLedgerFigures from "@/components/LegacyLedgerFigures";
import { cn } from "@/lib/utils";
import { frappeUrl } from "@/utils/frappeUrl";

export interface LegacyFile {
    file_name: string;
    rel_path: string;
    file_ext: string;
    source_system?: string;
}

/**
 * Dropdown label for a file. The same workbook name sometimes sits in two folders (a PI's
 * PDF sheet filed twice), so a duplicated name gets its parent folder appended.
 */
const fileLabel = (file: LegacyFile, files: LegacyFile[]) => {
    const duplicated = files.filter((other) => other.file_name === file.file_name).length > 1;
    if (!duplicated) return file.file_name;
    const parts = file.rel_path.split("/");
    return `${file.file_name} — ${parts.slice(0, -1).join(" / ")}`;
};

interface LegacySheet {
    name: string;
    rows: (string | number | boolean | null)[][];
    truncated: boolean;
    column_count: number;
}

export interface LegacyFileData {
    file_name: string;
    source_system: string;
    size: number;
    sheets: LegacySheet[];
}

/**
 * Which set of endpoints to read a workbook through.
 *
 * "project" is the Legacy Records tab: the file is reached via a Project Registration
 * the user can already see. "user" is the My Old Project Excel page: the file is
 * reached via the caller's own employee id, with no Pragati project involved. The two
 * are separate endpoints because they are separate permission checks — the viewer
 * itself is identical either way.
 */
export type LegacySource =
    | { kind: "project"; docname: string }
    | { kind: "user"; sourceSystem: string };

const SHEET_METHOD = {
    project: "rndopsapp.legacy.api.get_legacy_file_data",
    user: "rndopsapp.legacy.my_api.get_my_legacy_file_data",
} as const;

const DOWNLOAD_METHOD = {
    project: "rndopsapp.legacy.api.download_legacy_file",
    user: "rndopsapp.legacy.my_api.download_my_legacy_file",
} as const;

const sourceParams = (source: LegacySource, relPath: string): Record<string, string> =>
    source.kind === "project"
        ? { docname: source.docname, rel_path: relPath }
        : { source_system: source.sourceSystem, rel_path: relPath };

// Through the Frappe prefix (/bk-api): the site root belongs to the SPA, not Frappe.
const buildDownloadUrl = (source: LegacySource, relPath: string) => {
    const params = new URLSearchParams(sourceParams(source, relPath));
    return frappeUrl(`/api/method/${DOWNLOAD_METHOD[source.kind]}?${params}`);
};

const formatBytes = (bytes: number) => {
    if (bytes < 1024) return `${bytes} B`;
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
    return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
};

const formatCell = (value: string | number | boolean | null) => {
    if (value === null || value === undefined) return "";
    if (typeof value === "boolean") return value ? "TRUE" : "FALSE";
    return String(value);
};

/**
 * File picker + sheet tabs + cell grid for a set of legacy Excel files.
 *
 * Owns its own selection and sheet fetch so both call sites stay a one-liner; the only
 * thing that varies between them is `source`.
 */
const LegacyWorkbookViewer: React.FC<{
    files: LegacyFile[];
    source: LegacySource;
    /** Show the amounts per budget head above the grid. Needs a .psd-root page. */
    showLedgerFigures?: boolean;
}> = ({ files, source, showLedgerFigures = false }) => {
    const [selectedPath, setSelectedPath] = useState<string>("");
    const [activeSheet, setActiveSheet] = useState(0);
    const [isDownloading, setIsDownloading] = useState(false);

    useEffect(() => {
        if (files.length && !files.some((file) => file.rel_path === selectedPath)) {
            setSelectedPath(files[0].rel_path);
        }
    }, [files, selectedPath]);

    useEffect(() => setActiveSheet(0), [selectedPath]);

    const {
        data: sheetData,
        error: sheetError,
        isLoading: isSheetLoading,
    } = useFrappeGetCall<{ message: LegacyFileData }>(
        SHEET_METHOD[source.kind],
        selectedPath ? sourceParams(source, selectedPath) : undefined,
        selectedPath ? undefined : null,
    );

    const selectedFile = files.find((file) => file.rel_path === selectedPath);
    const workbook = sheetData?.message;
    const sheet = workbook?.sheets?.[activeSheet];

    const handleDownload = async () => {
        if (!selectedFile || isDownloading) return;
        setIsDownloading(true);
        try {
            const response = await fetch(buildDownloadUrl(source, selectedFile.rel_path), {
                method: "GET",
                headers: { Accept: "*/*" },
                credentials: "include",
            });
            if (!response.ok) throw new Error(`${response.status} ${response.statusText}`);

            const blob = await response.blob();
            const url = window.URL.createObjectURL(blob);
            const link = document.createElement("a");
            link.href = url;
            link.download = selectedFile.file_name;
            link.style.display = "none";
            document.body.appendChild(link);
            link.click();
            document.body.removeChild(link);
            window.URL.revokeObjectURL(url);
        } catch {
            alert("Could not download this file. The legacy file server may be unreachable.");
        } finally {
            setIsDownloading(false);
        }
    };

    if (files.length === 0) return null;

    return (
        <div className="overflow-hidden rounded-xl border border-[#D4D4D8] dark:border-[#52525B]">
            <div className="flex flex-wrap items-center gap-2 border-b border-[#D4D4D8] bg-[#FAFAF9] p-2 dark:border-[#52525B] dark:bg-[#27272A]">
                {files.length > 1 ? (
                    <select
                        value={selectedPath}
                        onChange={(event) => setSelectedPath(event.target.value)}
                        className="h-8 min-w-0 max-w-full flex-1 rounded-lg border border-[#D4D4D8] bg-white px-2 text-xs font-medium text-[#27272A] dark:border-[#52525B] dark:bg-[#18181B] dark:text-[#E4E4E7]"
                    >
                        {files.map((file) => (
                            <option key={file.rel_path} value={file.rel_path}>
                                {fileLabel(file, files)}
                            </option>
                        ))}
                    </select>
                ) : (
                    <div className="flex min-w-0 flex-1 items-center gap-1.5 text-xs font-bold text-[#27272A] dark:text-[#E4E4E7]">
                        <FileSpreadsheetIcon className="h-3.5 w-3.5 flex-shrink-0 text-[#059669]" />
                        <span className="truncate">{selectedFile?.file_name}</span>
                    </div>
                )}

                {workbook && (
                    <span className="text-[10px] font-medium text-[#71717A] dark:text-[#A1A1AA]">
                        {formatBytes(workbook.size)}
                    </span>
                )}

                <button
                    onClick={handleDownload}
                    disabled={isDownloading || !selectedFile}
                    className="flex h-8 flex-shrink-0 items-center gap-1.5 rounded-lg border border-[#A7F3D0] bg-[#ECFDF5] px-2.5 text-[11px] font-bold uppercase tracking-wide text-[#047857] transition-colors hover:bg-[#D1FAE5] disabled:opacity-50 dark:border-[#10B981]/30 dark:bg-[#10B981]/10 dark:text-[#A7F3D0]"
                >
                    {isDownloading ? (
                        <Loader2Icon className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                        <DownloadIcon className="h-3.5 w-3.5" />
                    )}
                    Download
                </button>
            </div>

            {showLedgerFigures && workbook && !isSheetLoading && !sheetError && (
                <LegacyLedgerFigures key={selectedPath} sheets={workbook.sheets} />
            )}

            {workbook && workbook.sheets.length > 1 && (
                <div className="flex gap-1 overflow-x-auto border-b border-[#D4D4D8] bg-white p-1.5 dark:border-[#52525B] dark:bg-[#18181B]">
                    {workbook.sheets.map((item, index) => (
                        <button
                            key={item.name}
                            onClick={() => setActiveSheet(index)}
                            className={cn(
                                "flex-shrink-0 rounded-md border px-2.5 py-1 text-[11px] font-bold transition-colors",
                                index === activeSheet
                                    ? "border-[#059669] bg-[#059669] text-white"
                                    : "border-[#D4D4D8] bg-white text-[#52525B] hover:bg-[#F4F4F5] dark:border-[#3F3F46] dark:bg-[#27272A] dark:text-[#D4D4D8]",
                            )}
                        >
                            {item.name}
                        </button>
                    ))}
                </div>
            )}

            {isSheetLoading && (
                <div className="flex items-center gap-2 p-6 text-sm text-[#71717A] dark:text-[#A1A1AA]">
                    <Loader2Icon className="h-4 w-4 animate-spin" /> Reading sheet&hellip;
                </div>
            )}

            {sheetError && (
                <div className="flex items-start gap-2 p-6 text-sm text-[#B91C1C] dark:text-[#FCA5A5]">
                    <AlertCircleIcon className="mt-0.5 h-4 w-4 flex-shrink-0" />
                    <span>
                        {(sheetError as { message?: string })?.message ||
                            "This sheet could not be read. Try downloading it instead."}
                    </span>
                </div>
            )}

            {sheet && !isSheetLoading && !sheetError && (
                <>
                    <div className="max-h-[75vh] overflow-auto">
                        <table className="w-full border-collapse text-xs">
                            <tbody>
                                {sheet.rows.map((row, rowIndex) => (
                                    <tr
                                        key={rowIndex}
                                        className={cn(
                                            rowIndex % 2 === 1 &&
                                            "bg-[#FAFAF9] dark:bg-[#27272A]/50",
                                        )}
                                    >
                                        <td className="sticky left-0 z-10 w-10 border border-[#E4E4E7] bg-[#F4F4F5] px-1.5 py-1 text-center text-[10px] font-bold text-[#A1A1AA] dark:border-[#3F3F46] dark:bg-[#27272A]">
                                            {rowIndex + 1}
                                        </td>
                                        {row.map((cell, cellIndex) => (
                                            <td
                                                key={cellIndex}
                                                className="max-w-[260px] whitespace-pre-wrap break-words border border-[#E4E4E7] px-2 py-1 align-top text-[#27272A] dark:border-[#3F3F46] dark:text-[#E4E4E7]"
                                            >
                                                {formatCell(cell)}
                                            </td>
                                        ))}
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    </div>

                    {sheet.truncated && (
                        <div className="border-t border-[#D4D4D8] bg-[#FFFBEB] px-3 py-2 text-[11px] font-medium text-[#B45309] dark:border-[#52525B] dark:bg-[#F59E0B]/10 dark:text-[#FCD34D]">
                            Showing the first {sheet.rows.length} rows only &mdash; download
                            the file to see the rest.
                        </div>
                    )}
                </>
            )}
        </div>
    );
};

export default LegacyWorkbookViewer;
