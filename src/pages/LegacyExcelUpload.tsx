import React, { useMemo, useRef, useState } from "react";
import { useFrappeGetCall } from "frappe-react-sdk";
import { useDebounce } from "use-debounce";
import {
    AlertCircleIcon,
    CheckCircle2Icon,
    FileSpreadsheetIcon,
    FolderOpenIcon,
    HistoryIcon,
    Loader2,
    RefreshCwIcon,
    ReplaceIcon,
    SearchIcon,
    UploadCloudIcon,
    XIcon,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { FRAPPE_BASE_URL } from "@/utils/frappeUrl";

/**
 * Tools -> Legacy Excel Upload (R&D staff and System Managers).
 *
 * Writes an updated or newly found Proman / R&D OPS workbook into that system's PROJECT
 * tree on the server (`/home/prornd/pragati_EXCEL_migration/...` in production) through
 * `rndopsapp.legacy.upload_api`, which then queues the legacy index refresh so the file
 * shows up in Legacy Records and My Old Project Excel.
 */

const SYSTEMS = ["Proman", "R&D OPS"] as const;
type SourceSystem = (typeof SYSTEMS)[number];
type Mode = "replace" | "add";

const API = "rndopsapp.legacy.upload_api";
const EXCEL_EXTENSIONS = [".xls", ".xlsx", ".xlsm"];

interface UploadTargets {
    root: string;
    departments: { name: string; folders: string[] }[];
}

interface IndexedFile {
    file_name: string;
    rel_path: string;
    project_code: string;
    emp_id: number;
    department: string;
    folder: string;
}

interface Detected {
    kind: "project" | "pdf" | "none";
    project_code?: string;
    pdf_employee_id?: number;
}

interface UploadEntry {
    at: string;
    user: string;
    source_system: string;
    rel_path: string;
    size: number;
    replaced: string | null;
    backed_up: string[];
    detected: Detected;
    refresh_queued?: boolean;
}

interface UploadStatus {
    import_dir: string;
    roots: Record<string, string | null>;
    last_success: string | null;
    last_error: { at: string; message: string } | null;
    recent: UploadEntry[];
}

interface FileResult {
    name: string;
    ok: boolean;
    message: string;
    entry?: UploadEntry;
}

const cardClasses =
    "rounded-xl border border-[#E4E4E7] dark:border-[#3F3F46] bg-white dark:bg-[#27272A] shadow-sm";
const inputClasses =
    "h-9 w-full rounded-lg border border-[#D4D4D8] bg-white px-3 text-[13px] text-[#27272A] placeholder:text-[#A1A1AA] focus:border-[#4A6CF7] focus:outline-none focus:ring-2 focus:ring-[#4A6CF7]/20 dark:border-[#52525B] dark:bg-[#18181B] dark:text-[#E4E4E7]";
const labelClasses =
    "mb-1 block text-[11px] font-bold uppercase tracking-wide text-[#71717A] dark:text-[#A1A1AA]";

// Mirrors rndopsapp.legacy.importer: CODE_RE on the alphanumeric-only, uppercased name,
// then the PDF<emp_id> rule for Professional Development Fund workbooks.
const CODE_RE = /[A-Z0-9]{4}[A-Z]{3}[A-Z0-9]{4}\d{5}[A-Z0-9]{3,4}\d{3}/;
const PDF_RE = /(?<![A-Za-z])PDF(?![A-Za-z])/i;

const detectName = (fileName: string): Detected => {
    const code = fileName.replace(/[^A-Za-z0-9]/g, "").toUpperCase().match(CODE_RE);
    if (code) return { kind: "project", project_code: code[0] };
    if (PDF_RE.test(fileName)) {
        const numbers = fileName.replace(/\.[^.]+$/, "").match(/\d+/g);
        if (numbers) return { kind: "pdf", pdf_employee_id: Number(numbers[numbers.length - 1]) };
    }
    return { kind: "none" };
};

const DetectedBadge: React.FC<{ detected: Detected }> = ({ detected }) => {
    if (detected.kind === "project") {
        return (
            <span className="rounded-full bg-[#ECFDF5] px-2 py-0.5 font-mono text-[10px] font-bold text-[#047857] dark:bg-[#10B981]/10 dark:text-[#A7F3D0]">
                {detected.project_code}
            </span>
        );
    }
    if (detected.kind === "pdf") {
        return (
            <span className="rounded-full bg-[#EEF2FF] px-2 py-0.5 text-[10px] font-bold text-[#1E3A8A] dark:bg-[#4A6CF7]/15 dark:text-[#C7D2FE]">
                PDF account · emp {detected.pdf_employee_id}
            </span>
        );
    }
    return (
        <span className="rounded-full bg-[#FFFBEB] px-2 py-0.5 text-[10px] font-bold text-[#B45309] dark:bg-[#F59E0B]/10 dark:text-[#FCD34D]">
            no project number
        </span>
    );
};

const formatBytes = (bytes: number) => {
    if (bytes < 1024) return `${bytes} B`;
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
    return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
};

const formatWhen = (value?: string | null) => {
    if (!value) return "—";
    const parsed = new Date(value);
    if (Number.isNaN(parsed.getTime())) return value;
    return parsed.toLocaleString("en-IN", {
        day: "2-digit",
        month: "short",
        year: "numeric",
        hour: "2-digit",
        minute: "2-digit",
    });
};

/** The human-readable message out of a Frappe error response. */
const frappeError = (body: Record<string, unknown>, fallback: string) => {
    const serverMessages = body?._server_messages;
    if (typeof serverMessages === "string") {
        try {
            const messages = (JSON.parse(serverMessages) as string[]).map((raw) => {
                try {
                    return String((JSON.parse(raw) as { message?: string }).message ?? raw);
                } catch {
                    return raw;
                }
            });
            const text = messages.join(" ").replace(/<[^>]+>/g, "").trim();
            if (text) return text;
        } catch {
            // fall through
        }
    }
    if (typeof body?.exception === "string") {
        return body.exception.replace(/^[\w.]+:\s*/, "");
    }
    return fallback;
};

const uploadOne = async (
    file: File,
    fields: Record<string, string>,
): Promise<FileResult> => {
    const form = new FormData();
    form.append("file", file, file.name);
    Object.entries(fields).forEach(([key, value]) => form.append(key, value));

    const csrfToken = (window as Window & { csrf_token?: string }).csrf_token || "";
    try {
        const response = await fetch(`${FRAPPE_BASE_URL}/api/method/${API}.upload_legacy_excel`, {
            method: "POST",
            body: form,
            credentials: "include",
            headers: csrfToken ? { "X-Frappe-CSRF-Token": csrfToken } : undefined,
        });
        const body = (await response.json().catch(() => ({}))) as Record<string, unknown>;
        if (!response.ok) {
            return {
                name: file.name,
                ok: false,
                message: frappeError(body, `Upload failed (${response.status})`),
            };
        }
        const entry = body.message as UploadEntry;
        return { name: file.name, ok: true, message: entry.rel_path, entry };
    } catch {
        return { name: file.name, ok: false, message: "The server could not be reached." };
    }
};

const LegacyExcelUpload: React.FC = () => {
    const [system, setSystem] = useState<SourceSystem>("Proman");
    const [mode, setMode] = useState<Mode>("replace");

    // Replace mode
    const [query, setQuery] = useState("");
    const [debouncedQuery] = useDebounce(query.trim(), 350);
    const [selected, setSelected] = useState<IndexedFile | null>(null);

    // Add mode
    const [department, setDepartment] = useState("");
    const [employeeFolder, setEmployeeFolder] = useState("");
    const [overwrite, setOverwrite] = useState(false);

    const [files, setFiles] = useState<File[]>([]);
    const [isUploading, setIsUploading] = useState(false);
    const [results, setResults] = useState<FileResult[]>([]);
    const fileInputRef = useRef<HTMLInputElement>(null);

    const { data: targetsData, error: targetsError, isLoading: targetsLoading } = useFrappeGetCall<{
        message: UploadTargets;
    }>(`${API}.get_upload_targets`, { source_system: system });

    const { data: searchData, isLoading: searchLoading } = useFrappeGetCall<{
        message: IndexedFile[];
    }>(
        `${API}.search_legacy_files`,
        { source_system: system, query: debouncedQuery },
        mode === "replace" && debouncedQuery.length >= 2 ? undefined : null,
    );

    const {
        data: statusData,
        mutate: refreshStatus,
        isValidating: statusLoading,
    } = useFrappeGetCall<{ message: UploadStatus }>(`${API}.get_upload_status`);

    const targets = targetsData?.message;
    const status = statusData?.message;
    const searchResults = searchData?.message ?? [];
    const folders = useMemo(
        () => targets?.departments.find((item) => item.name === department)?.folders ?? [],
        [targets, department],
    );
    const isNewFolder = Boolean(employeeFolder.trim()) && !folders.includes(employeeFolder.trim());

    const resetSelection = () => {
        setSelected(null);
        setQuery("");
        setDepartment("");
        setEmployeeFolder("");
        setFiles([]);
        setResults([]);
    };

    const pickFiles = (list: FileList | null) => {
        if (!list) return;
        const picked = Array.from(list).filter((file) =>
            EXCEL_EXTENSIONS.some((ext) => file.name.toLowerCase().endsWith(ext)),
        );
        setFiles(mode === "replace" ? picked.slice(0, 1) : picked);
        setResults([]);
    };

    const ready =
        files.length > 0 &&
        !isUploading &&
        (mode === "replace" ? Boolean(selected) : Boolean(department && employeeFolder.trim()));

    const handleUpload = async () => {
        if (!ready) return;
        setIsUploading(true);
        setResults([]);

        const fields: Record<string, string> =
            mode === "replace" && selected
                ? { source_system: system, replace_rel_path: selected.rel_path }
                : {
                      source_system: system,
                      department,
                      employee_folder: employeeFolder.trim(),
                      overwrite: overwrite ? "1" : "0",
                  };

        // One at a time: each upload is small, and the server queues a single refresh for
        // the whole burst anyway.
        const done: FileResult[] = [];
        for (const file of files) {
            done.push(await uploadOne(file, fields));
            setResults([...done]);
        }

        setIsUploading(false);
        if (done.some((result) => result.ok)) {
            setFiles([]);
            setSelected(null);
            if (fileInputRef.current) fileInputRef.current.value = "";
            refreshStatus();
        }
    };

    const destination =
        mode === "replace"
            ? selected
                ? `${selected.department} / ${selected.folder}`
                : null
            : department && employeeFolder.trim()
              ? `${department} / ${employeeFolder.trim()}`
              : null;

    const tabClass = (active: boolean) =>
        cn(
            "flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-[12px] font-bold transition-colors",
            active
                ? "bg-[#4A6CF7] text-white"
                : "text-[#52525B] hover:bg-[#F4F4F5] dark:text-[#D4D4D8] dark:hover:bg-[#3F3F46]",
        );

    return (
        <div className="space-y-5 p-4 sm:p-6">
            <header>
                <h1 className="flex items-center gap-2 text-[18px] font-extrabold text-[#18181B] dark:text-[#E4E4E7]">
                    <UploadCloudIcon className="h-5 w-5 text-[#4A6CF7]" />
                    Legacy Excel Upload
                </h1>
                <p className="mt-1 text-[12px] font-medium text-[#71717A] dark:text-[#A1A1AA]">
                    Upload an updated or missing Proman / R&amp;D OPS project Excel. It is stored on
                    the server in the system&rsquo;s PROJECT folder and appears in Legacy Records and
                    My Old Project Excel once the legacy index has refreshed.
                </p>
            </header>

            <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_340px]">
                <section className={cn(cardClasses, "space-y-5 p-5")}>
                    {/* System */}
                    <div>
                        <span className={labelClasses}>Legacy system</span>
                        <div className="inline-flex gap-1 rounded-xl border border-[#E4E4E7] p-1 dark:border-[#3F3F46]">
                            {SYSTEMS.map((item) => (
                                <button
                                    key={item}
                                    type="button"
                                    onClick={() => {
                                        setSystem(item);
                                        resetSelection();
                                    }}
                                    className={tabClass(system === item)}
                                >
                                    {item}
                                </button>
                            ))}
                        </div>
                        {targets?.root && (
                            <p className="mt-1.5 flex items-center gap-1 font-mono text-[10px] text-[#A1A1AA]">
                                <FolderOpenIcon className="h-3 w-3" />
                                {targets.root}
                            </p>
                        )}
                    </div>

                    {targetsError ? (
                        <div className="flex items-start gap-2 rounded-lg border border-[#FECACA] bg-[#FEF2F2] p-3 text-[12px] font-medium text-[#B91C1C] dark:border-[#EF4444]/30 dark:bg-[#EF4444]/10 dark:text-[#FCA5A5]">
                            <AlertCircleIcon className="mt-0.5 h-4 w-4 flex-shrink-0" />
                            <span>
                                {(targetsError as { message?: string })?.message ||
                                    `${system} files cannot be uploaded on this server.`}
                            </span>
                        </div>
                    ) : (
                        <>
                            {/* Mode */}
                            <div>
                                <span className={labelClasses}>What are you uploading?</span>
                                <div className="inline-flex gap-1 rounded-xl border border-[#E4E4E7] p-1 dark:border-[#3F3F46]">
                                    <button
                                        type="button"
                                        onClick={() => {
                                            setMode("replace");
                                            resetSelection();
                                        }}
                                        className={tabClass(mode === "replace")}
                                    >
                                        <ReplaceIcon className="h-3.5 w-3.5" />
                                        Updated version of an existing file
                                    </button>
                                    <button
                                        type="button"
                                        onClick={() => {
                                            setMode("add");
                                            resetSelection();
                                        }}
                                        className={tabClass(mode === "add")}
                                    >
                                        <FileSpreadsheetIcon className="h-3.5 w-3.5" />
                                        New file
                                    </button>
                                </div>
                            </div>

                            {mode === "replace" ? (
                                <div>
                                    <label className={labelClasses} htmlFor="legacy-search">
                                        File to replace
                                    </label>
                                    {selected ? (
                                        <div className="flex items-start gap-2 rounded-lg border border-[#C7D2FE] bg-[#EEF2FF] p-3 dark:border-[#4A6CF7]/30 dark:bg-[#4A6CF7]/10">
                                            <FileSpreadsheetIcon className="mt-0.5 h-4 w-4 flex-shrink-0 text-[#059669]" />
                                            <div className="min-w-0 flex-1">
                                                <div className="break-words text-[13px] font-bold text-[#18181B] dark:text-[#E4E4E7]">
                                                    {selected.file_name}
                                                </div>
                                                <div className="mt-0.5 break-words text-[11px] text-[#71717A] dark:text-[#A1A1AA]">
                                                    {selected.department} / {selected.folder}
                                                </div>
                                            </div>
                                            <button
                                                type="button"
                                                onClick={() => setSelected(null)}
                                                aria-label="Choose another file"
                                                className="rounded-md p-1 text-[#71717A] hover:bg-white dark:hover:bg-[#27272A]"
                                            >
                                                <XIcon className="h-3.5 w-3.5" />
                                            </button>
                                        </div>
                                    ) : (
                                        <>
                                            <div className="relative">
                                                <SearchIcon className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#A1A1AA]" />
                                                <input
                                                    id="legacy-search"
                                                    value={query}
                                                    onChange={(event) => setQuery(event.target.value)}
                                                    placeholder="Search by file name, project number or employee ID…"
                                                    className={cn(inputClasses, "pl-9")}
                                                />
                                            </div>
                                            {debouncedQuery.length >= 2 && (
                                                <div className="mt-2 max-h-72 overflow-auto rounded-lg border border-[#E4E4E7] dark:border-[#3F3F46]">
                                                    {searchLoading ? (
                                                        <div className="flex items-center gap-2 p-3 text-[12px] text-[#71717A]">
                                                            <Loader2 className="h-3.5 w-3.5 animate-spin" />{" "}
                                                            Searching&hellip;
                                                        </div>
                                                    ) : searchResults.length === 0 ? (
                                                        <div className="p-3 text-[12px] text-[#71717A] dark:text-[#A1A1AA]">
                                                            No indexed {system} file matches &ldquo;
                                                            {debouncedQuery}&rdquo;. Use &ldquo;New file&rdquo;
                                                            to add it.
                                                        </div>
                                                    ) : (
                                                        searchResults.map((item) => (
                                                            <button
                                                                key={item.rel_path}
                                                                type="button"
                                                                onClick={() => setSelected(item)}
                                                                className="flex w-full items-start gap-2 border-b border-[#F4F4F5] px-3 py-2 text-left last:border-b-0 hover:bg-[#FAFAF9] dark:border-[#3F3F46] dark:hover:bg-[#18181B]"
                                                            >
                                                                <FileSpreadsheetIcon className="mt-0.5 h-3.5 w-3.5 flex-shrink-0 text-[#059669]" />
                                                                <div className="min-w-0">
                                                                    <div className="break-words text-[12px] font-semibold text-[#27272A] dark:text-[#E4E4E7]">
                                                                        {item.file_name}
                                                                    </div>
                                                                    <div className="break-words text-[10px] text-[#71717A] dark:text-[#A1A1AA]">
                                                                        {item.department} / {item.folder}
                                                                    </div>
                                                                </div>
                                                            </button>
                                                        ))
                                                    )}
                                                </div>
                                            )}
                                        </>
                                    )}
                                    <p className="mt-1.5 text-[11px] text-[#A1A1AA]">
                                        The new file goes into the same folder. The old file is moved
                                        to the upload history, so only the new version is shown.
                                    </p>
                                </div>
                            ) : (
                                <div className="grid gap-4 sm:grid-cols-2">
                                    <div>
                                        <label className={labelClasses} htmlFor="legacy-department">
                                            Department folder
                                        </label>
                                        <select
                                            id="legacy-department"
                                            value={department}
                                            disabled={targetsLoading}
                                            onChange={(event) => {
                                                setDepartment(event.target.value);
                                                setEmployeeFolder("");
                                            }}
                                            className={inputClasses}
                                        >
                                            <option value="">
                                                {targetsLoading ? "Loading…" : "Select department"}
                                            </option>
                                            {targets?.departments.map((item) => (
                                                <option key={item.name} value={item.name}>
                                                    {item.name}
                                                </option>
                                            ))}
                                        </select>
                                    </div>
                                    <div>
                                        <label className={labelClasses} htmlFor="legacy-folder">
                                            Employee folder
                                        </label>
                                        <input
                                            id="legacy-folder"
                                            list="legacy-folder-options"
                                            value={employeeFolder}
                                            disabled={!department}
                                            onChange={(event) => setEmployeeFolder(event.target.value)}
                                            placeholder={department ? "e.g. ADutta_222" : "Pick a department first"}
                                            className={inputClasses}
                                        />
                                        <datalist id="legacy-folder-options">
                                            {folders.map((folder) => (
                                                <option key={folder} value={folder} />
                                            ))}
                                        </datalist>
                                        {isNewFolder && (
                                            <p className="mt-1 text-[11px] font-medium text-[#B45309] dark:text-[#FCD34D]">
                                                New folder — must be INITIALS_EMPID.
                                            </p>
                                        )}
                                    </div>
                                    <label className="flex cursor-pointer items-center gap-2 text-[12px] font-semibold text-[#52525B] sm:col-span-2 dark:text-[#D4D4D8]">
                                        <input
                                            type="checkbox"
                                            checked={overwrite}
                                            onChange={(event) => setOverwrite(event.target.checked)}
                                            className="h-3.5 w-3.5 accent-[#4A6CF7]"
                                        />
                                        Overwrite a file with the same name in this folder (the old one
                                        is kept in the upload history)
                                    </label>
                                </div>
                            )}

                            {/* File picker */}
                            <div>
                                <span className={labelClasses}>
                                    Excel file{mode === "add" ? "s" : ""}
                                </span>
                                <label
                                    onDragOver={(event) => event.preventDefault()}
                                    onDrop={(event) => {
                                        event.preventDefault();
                                        pickFiles(event.dataTransfer.files);
                                    }}
                                    className="flex cursor-pointer flex-col items-center justify-center gap-1 rounded-xl border-2 border-dashed border-[#D4D4D8] bg-[#FAFAF9] p-5 text-center transition-colors hover:border-[#4A6CF7] dark:border-[#52525B] dark:bg-[#18181B]"
                                >
                                    <UploadCloudIcon className="h-6 w-6 text-[#A1A1AA]" />
                                    <span className="text-[12px] font-semibold text-[#52525B] dark:text-[#D4D4D8]">
                                        Drop {mode === "add" ? "files" : "a file"} here or click to choose
                                    </span>
                                    <span className="text-[10px] text-[#A1A1AA]">.xls, .xlsx, .xlsm · up to 25 MB</span>
                                    <input
                                        ref={fileInputRef}
                                        type="file"
                                        accept={EXCEL_EXTENSIONS.join(",")}
                                        multiple={mode === "add"}
                                        onChange={(event) => pickFiles(event.target.files)}
                                        className="hidden"
                                    />
                                </label>

                                {files.length > 0 && (
                                    <ul className="mt-2 space-y-1">
                                        {files.map((file) => {
                                            const detected = detectName(file.name);
                                            return (
                                                <li
                                                    key={file.name}
                                                    className="flex flex-wrap items-center gap-2 rounded-lg border border-[#E4E4E7] px-3 py-2 text-[12px] dark:border-[#3F3F46]"
                                                >
                                                    <FileSpreadsheetIcon className="h-3.5 w-3.5 text-[#059669]" />
                                                    <span className="min-w-0 flex-1 break-words font-semibold text-[#27272A] dark:text-[#E4E4E7]">
                                                        {file.name}
                                                    </span>
                                                    <span className="text-[10px] text-[#A1A1AA]">
                                                        {formatBytes(file.size)}
                                                    </span>
                                                    <DetectedBadge detected={detected} />
                                                </li>
                                            );
                                        })}
                                    </ul>
                                )}
                                {files.some((file) => detectName(file.name).kind === "none") && (
                                    <p className="mt-1.5 flex items-start gap-1 text-[11px] font-medium text-[#B45309] dark:text-[#FCD34D]">
                                        <AlertCircleIcon className="mt-0.5 h-3 w-3 flex-shrink-0" />
                                        No project number in the name: the file will be stored, but it
                                        will not be linked to any project. Rename it to include the
                                        project number (or PDF + employee ID) first.
                                    </p>
                                )}
                            </div>

                            <div className="flex flex-wrap items-center gap-3 border-t border-[#F4F4F5] pt-4 dark:border-[#3F3F46]">
                                <button
                                    type="button"
                                    onClick={handleUpload}
                                    disabled={!ready}
                                    className="flex h-9 items-center gap-2 rounded-lg bg-[#4A6CF7] px-4 text-[12px] font-bold text-white transition-colors hover:bg-[#3B5BDB] disabled:cursor-not-allowed disabled:opacity-50"
                                >
                                    {isUploading ? (
                                        <Loader2 className="h-4 w-4 animate-spin" />
                                    ) : (
                                        <UploadCloudIcon className="h-4 w-4" />
                                    )}
                                    {isUploading ? "Uploading…" : `Upload to ${system}`}
                                </button>
                                {destination && (
                                    <span className="break-words text-[11px] text-[#71717A] dark:text-[#A1A1AA]">
                                        → {destination}
                                    </span>
                                )}
                            </div>

                            {results.length > 0 && (
                                <ul className="space-y-1.5">
                                    {results.map((result, index) => (
                                        <li
                                            key={`${result.name}-${index}`}
                                            className={cn(
                                                "flex items-start gap-2 rounded-lg border p-3 text-[12px]",
                                                result.ok
                                                    ? "border-[#A7F3D0] bg-[#ECFDF5] text-[#065F46] dark:border-[#10B981]/30 dark:bg-[#10B981]/10 dark:text-[#A7F3D0]"
                                                    : "border-[#FECACA] bg-[#FEF2F2] text-[#B91C1C] dark:border-[#EF4444]/30 dark:bg-[#EF4444]/10 dark:text-[#FCA5A5]",
                                            )}
                                        >
                                            {result.ok ? (
                                                <CheckCircle2Icon className="mt-0.5 h-4 w-4 flex-shrink-0" />
                                            ) : (
                                                <AlertCircleIcon className="mt-0.5 h-4 w-4 flex-shrink-0" />
                                            )}
                                            <div className="min-w-0">
                                                <div className="break-words font-bold">{result.name}</div>
                                                <div className="break-words">
                                                    {result.ok
                                                        ? `Saved as ${result.message}${
                                                              result.entry?.backed_up.length
                                                                  ? " · previous version moved to history"
                                                                  : ""
                                                          }. ${
                                                              result.entry?.refresh_queued
                                                                  ? "Index refresh queued — it will appear in Legacy Project Excel in a few minutes."
                                                                  : "Index refresh could not be queued; it will run on the next 30-minute schedule."
                                                          }`
                                                        : result.message}
                                                </div>
                                            </div>
                                        </li>
                                    ))}
                                </ul>
                            )}
                        </>
                    )}
                </section>

                {/* Status + history */}
                <aside className="space-y-4">
                    <section className={cn(cardClasses, "p-4")}>
                        <div className="mb-3 flex items-center justify-between">
                            <h2 className="text-[12px] font-extrabold uppercase tracking-wide text-[#3F3F46] dark:text-[#D4D4D8]">
                                Legacy index
                            </h2>
                            <button
                                type="button"
                                onClick={() => refreshStatus()}
                                aria-label="Refresh status"
                                className="rounded-md p-1 text-[#71717A] hover:bg-[#F4F4F5] dark:hover:bg-[#3F3F46]"
                            >
                                <RefreshCwIcon className={cn("h-3.5 w-3.5", statusLoading && "animate-spin")} />
                            </button>
                        </div>
                        <dl className="space-y-2 text-[12px]">
                            <div>
                                <dt className="text-[10px] font-bold uppercase tracking-wide text-[#71717A]">
                                    Last refreshed
                                </dt>
                                <dd className="text-[#27272A] dark:text-[#E4E4E7]">
                                    {formatWhen(status?.last_success)}
                                </dd>
                            </div>
                            {status?.last_error && (
                                <div className="rounded-lg bg-[#FEF2F2] p-2 text-[11px] text-[#B91C1C] dark:bg-[#EF4444]/10 dark:text-[#FCA5A5]">
                                    Last refresh failed {formatWhen(status.last_error.at)}:{" "}
                                    {status.last_error.message}
                                </div>
                            )}
                            <p className="text-[11px] text-[#A1A1AA]">
                                Uploads queue a refresh straight away; it also runs every 30 minutes.
                            </p>
                        </dl>
                    </section>

                    <section className={cn(cardClasses, "p-4")}>
                        <h2 className="mb-3 flex items-center gap-1.5 text-[12px] font-extrabold uppercase tracking-wide text-[#3F3F46] dark:text-[#D4D4D8]">
                            <HistoryIcon className="h-3.5 w-3.5" />
                            Recent uploads
                        </h2>
                        {!status?.recent?.length ? (
                            <p className="text-[12px] text-[#A1A1AA]">No uploads yet.</p>
                        ) : (
                            <ul className="space-y-2">
                                {status.recent.map((entry, index) => (
                                    <li
                                        key={`${entry.at}-${entry.rel_path}-${index}`}
                                        className="border-b border-[#F4F4F5] pb-2 last:border-b-0 dark:border-[#3F3F46]"
                                    >
                                        <div className="break-words text-[12px] font-semibold text-[#27272A] dark:text-[#E4E4E7]">
                                            {entry.rel_path.split("/").pop()}
                                        </div>
                                        <div className="text-[10px] text-[#71717A] dark:text-[#A1A1AA]">
                                            {entry.source_system} · {formatWhen(entry.at)} · {entry.user}
                                            {entry.replaced ? " · replaced" : ""}
                                        </div>
                                    </li>
                                ))}
                            </ul>
                        )}
                    </section>
                </aside>
            </div>
        </div>
    );
};

export default LegacyExcelUpload;
