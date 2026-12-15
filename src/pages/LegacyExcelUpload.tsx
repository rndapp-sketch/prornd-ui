import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Link } from "react-router-dom";
import { useFrappeGetCall } from "frappe-react-sdk";
import { useDebounce } from "use-debounce";
import {
    AlertCircleIcon,
    ArrowLeftIcon,
    ArrowRightIcon,
    ArrowUpIcon,
    CheckCircle2Icon,
    ChevronRightIcon,
    DownloadIcon,
    FileSpreadsheetIcon,
    FolderIcon,
    FolderOpenIcon,
    FolderPlusIcon,
    HardDriveIcon,
    HistoryIcon,
    Loader2,
    PencilIcon,
    RefreshCwIcon,
    SearchIcon,
    Trash2Icon,
    UploadCloudIcon,
    XIcon,
} from "lucide-react";
import { PageHeader } from "@/components/common/PageHeader";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { cn } from "@/lib/utils";
import { FRAPPE_BASE_URL } from "@/utils/frappeUrl";

/**
 * Tools -> Legacy Excel Explorer (staff, RnD and System Manager).
 *
 * A Windows-Explorer-style view of the Proman / R&D OPS project Excel trees on the server
 * (`/home/prornd/pragati_EXCEL_migration/...` in production) -- the same folders staff
 * used to manage over RDP. Browse, create department / employee folders, upload, download
 * and delete; every file change queues the legacy index refresh so Legacy Records and My
 * Old Project Excel follow. Backed by `rndopsapp.legacy.upload_api`.
 */

const SYSTEMS = ["Proman", "R&D OPS"] as const;
type SourceSystem = (typeof SYSTEMS)[number];

const API = "rndopsapp.legacy.upload_api";
const EXCEL_EXTENSIONS = [".xls", ".xlsx", ".xlsm"];

interface Detected {
    kind: "project" | "pdf" | "none";
    project_code?: string;
    pdf_employee_id?: number;
}

/** A Pragati project a legacy file feeds: migrated (mapping) or PDF account (pdf). */
interface PragatiLink {
    registration: string;
    project_no: string | null;
    via: "mapping" | "pdf";
}

interface Entry {
    name: string;
    type: "folder" | "file";
    modified: string;
    size?: number;
    items?: number;
    detected?: Detected;
    pragati?: PragatiLink[];
    /** Folder created in this tool -- the only kind that may be renamed. */
    renamable?: boolean;
}

interface Listing {
    root: string;
    path: string;
    depth: number;
    can_upload: boolean;
    new_folder: "department" | "employee" | null;
    entries: Entry[];
    hidden_count: number;
}

interface SearchHit {
    file_name: string;
    rel_path: string;
    folder: string;
    pragati?: PragatiLink[];
}

interface LogEntry {
    at: string;
    user: string;
    action?: "upload" | "create_folder" | "delete_file" | "delete_folder" | "rename_folder";
    source_system: string;
    rel_path: string;
    replaced?: boolean | string | null;
}

interface UploadStatus {
    last_success: string | null;
    last_error: { at: string; message: string } | null;
    recent: LogEntry[];
}

interface Transfer {
    id: number;
    name: string;
    state: "waiting" | "uploading" | "done" | "skipped" | "error";
    message?: string;
}

type SortKey = "name" | "modified" | "type" | "size" | "pragati";

const DEPARTMENT_RE = /^[A-Za-z0-9][A-Za-z0-9 &().,'-]{1,99}$/;
const EMPLOYEE_FOLDER_RE = /^[A-Za-z][A-Za-z0-9. ]{0,40}_[A-Za-z0-9]{1,20}$/;

// Pragati tokens (docs/ui-design/claudeui.md, docs/compact-layout.md, KafkaMessages.tsx).
const BORDER = "border border-[#E4E4E7] dark:border-[#3F3F46]";
const cardClasses = `rounded-xl bg-white shadow-sm dark:bg-[#27272A] ${BORDER}`;
const LABEL = "text-[10px] font-extrabold uppercase tracking-wider text-[#71717A] dark:text-[#A1A1AA]";
const toolButton = "h-8 gap-1.5 px-2.5 text-[12px] font-semibold";
const iconButton =
    "flex h-8 w-8 items-center justify-center rounded-md text-[#52525B] transition-colors hover:bg-zinc-100 disabled:cursor-not-allowed disabled:opacity-30 dark:text-[#D4D4D8] dark:hover:bg-zinc-800";
// Compact table: navy-on-indigo header, zebra rows, indigo hover.
// Name | Date modified | (Type) | Size | (Links to) | Pragati project -- the bracketed
// columns only from lg up.
const GRID =
    "grid grid-cols-[minmax(0,1fr)_140px_90px_210px] lg:grid-cols-[minmax(0,1fr)_140px_190px_90px_150px_210px]";
const CELL = "px-3 py-2 border-r border-[#F4F4F5] last:border-r-0 dark:border-[#3F3F46]";

const joinPath = (...parts: string[]) => parts.filter(Boolean).join("/");
const parentOf = (path: string) => path.split("/").slice(0, -1).join("/");

const fileType = (name: string) => {
    const lower = name.toLowerCase();
    if (lower.endsWith(".xlsx")) return "Microsoft Excel Worksheet";
    if (lower.endsWith(".xlsm")) return "Microsoft Excel Macro-Enabled Worksheet";
    return "Microsoft Excel 97-2003 Worksheet";
};

const formatKb = (bytes?: number) =>
    bytes === undefined ? "" : `${Math.max(1, Math.ceil(bytes / 1024)).toLocaleString("en-IN")} KB`;

const formatWhen = (value?: string | null) => {
    if (!value) return "—";
    const parsed = new Date(value);
    if (Number.isNaN(parsed.getTime())) return value;
    return parsed.toLocaleString("en-IN", {
        day: "2-digit",
        month: "2-digit",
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
            const text = (JSON.parse(serverMessages) as string[])
                .map((raw) => {
                    try {
                        return String((JSON.parse(raw) as { message?: string }).message ?? raw);
                    } catch {
                        return raw;
                    }
                })
                .join(" ")
                .replace(/<[^>]+>/g, "")
                .trim();
            if (text) return text;
        } catch {
            // fall through
        }
    }
    if (typeof body?.exception === "string") return body.exception.replace(/^[\w.]+:\s*/, "");
    return fallback;
};

/** POST a whitelisted method as multipart form data; resolves to `message` or throws. */
const postForm = async <T,>(method: string, fields: Record<string, string | Blob>): Promise<T> => {
    const form = new FormData();
    Object.entries(fields).forEach(([key, value]) =>
        value instanceof File ? form.append(key, value, value.name) : form.append(key, value),
    );
    const csrfToken = (window as Window & { csrf_token?: string }).csrf_token || "";
    let response: Response;
    try {
        response = await fetch(`${FRAPPE_BASE_URL}/api/method/${API}.${method}`, {
            method: "POST",
            body: form,
            credentials: "include",
            headers: csrfToken ? { "X-Frappe-CSRF-Token": csrfToken } : undefined,
        });
    } catch {
        throw new Error("The server could not be reached.");
    }
    const body = (await response.json().catch(() => ({}))) as Record<string, unknown>;
    if (!response.ok) throw new Error(frappeError(body, `Request failed (${response.status})`));
    return body.message as T;
};

const LinkBadge: React.FC<{ detected?: Detected }> = ({ detected }) => {
    if (!detected) return null;
    // Same pill tones as the Message Log status pills.
    const pill = "inline-block max-w-full truncate rounded-full px-2 py-0.5 text-[10px] font-bold";
    if (detected.kind === "project") {
        return (
            <span
                className={cn(pill, "bg-emerald-50 font-mono text-emerald-700 dark:bg-emerald-900/30 dark:text-emerald-300")}
                title="Project number found in the file name"
            >
                {detected.project_code}
            </span>
        );
    }
    if (detected.kind === "pdf") {
        return (
            <span className={cn(pill, "bg-blue-50 text-blue-700 dark:bg-blue-900/30 dark:text-blue-300")}>
                PDF · emp {detected.pdf_employee_id}
            </span>
        );
    }
    return (
        <span
            className={cn(pill, "bg-amber-50 text-amber-700 dark:bg-amber-900/30 dark:text-amber-300")}
            title="No project number in the name: stored, but not linked to any project"
        >
            Not linked
        </span>
    );
};

/** Pragati project number + Ref (Project Registration name), linking to the project page. */
const PragatiProjects: React.FC<{ links?: PragatiLink[]; compact?: boolean }> = ({ links, compact }) => {
    if (!links?.length) {
        return compact ? null : <span className="text-[11px] text-[#A1A1AA]">—</span>;
    }
    return (
        <div className="min-w-0 space-y-1">
            {links.map((link) => (
                <Link
                    key={`${link.via}-${link.registration}`}
                    to={`/project-details-overview/${encodeURIComponent(link.registration)}`}
                    onClick={(event) => event.stopPropagation()}
                    onDoubleClick={(event) => event.stopPropagation()}
                    title={`${link.via === "pdf" ? "PDF project" : "Migrated to Pragati"} — open project`}
                    className="group block min-w-0 leading-tight"
                >
                    <span className="block truncate font-mono text-[11px] font-bold text-[#1E3A8A] group-hover:underline dark:text-[#C7D2FE]">
                        {link.project_no || "—"}
                    </span>
                    <span className="block truncate text-[10px] text-[#71717A] dark:text-[#A1A1AA]">
                        Ref {link.registration}
                        {link.via === "pdf" ? " · PDF" : ""}
                    </span>
                </Link>
            ))}
        </div>
    );
};

const ACTION_LABEL: Record<string, string> = {
    upload: "Uploaded",
    create_folder: "New folder",
    delete_file: "Deleted",
    delete_folder: "Removed folder",
    rename_folder: "Renamed folder",
};

const LegacyExcelUpload: React.FC = () => {
    const [system, setSystem] = useState<SourceSystem>("Proman");
    const [path, setPath] = useState("");
    const [back, setBack] = useState<string[]>([]);
    const [forward, setForward] = useState<string[]>([]);
    const [selected, setSelected] = useState<string | null>(null);
    const [sort, setSort] = useState<{ key: SortKey; asc: boolean }>({ key: "name", asc: true });

    const [menu, setMenu] = useState<{ x: number; y: number; entry: Entry | null } | null>(null);
    const [newFolder, setNewFolder] = useState<string | null>(null);
    const [newFolderError, setNewFolderError] = useState<string | null>(null);
    const [renaming, setRenaming] = useState<{ name: string; value: string; error: string | null } | null>(
        null,
    );
    const [busy, setBusy] = useState(false);
    const [notice, setNotice] = useState<{ ok: boolean; text: string } | null>(null);
    const [confirmDelete, setConfirmDelete] = useState<Entry | null>(null);
    const [conflict, setConflict] = useState<{
        name: string;
        resolve: (choice: { replace: boolean; all: boolean }) => void;
    } | null>(null);
    const [conflictAll, setConflictAll] = useState(false);
    const [transfers, setTransfers] = useState<Transfer[]>([]);
    const [isDragging, setIsDragging] = useState(false);

    const [query, setQuery] = useState("");
    const [debouncedQuery] = useDebounce(query.trim(), 300);
    const [searchOpen, setSearchOpen] = useState(false);

    const fileInputRef = useRef<HTMLInputElement>(null);
    const listRef = useRef<HTMLDivElement>(null);
    const transferId = useRef(0);

    const {
        data: listingData,
        error: listingError,
        isLoading: listingLoading,
        isValidating: listingValidating,
        mutate: reloadListing,
    } = useFrappeGetCall<{ message: Listing }>(`${API}.browse`, { source_system: system, path });

    const { data: departmentsData, mutate: reloadDepartments } = useFrappeGetCall<{
        message: string[];
    }>(`${API}.list_departments`, { source_system: system });

    const { data: statusData, mutate: reloadStatus } = useFrappeGetCall<{ message: UploadStatus }>(
        `${API}.get_upload_status`,
    );

    const { data: searchData, isLoading: searchLoading } = useFrappeGetCall<{
        message: SearchHit[];
    }>(
        `${API}.search_legacy_files`,
        { source_system: system, query: debouncedQuery },
        debouncedQuery.length >= 2 ? undefined : null,
    );

    const listing = listingData?.message;
    const status = statusData?.message;
    const departments = departmentsData?.message ?? [];
    const segments = path ? path.split("/") : [];

    const entries = useMemo(() => {
        const list = [...(listing?.entries ?? [])];
        const factor = sort.asc ? 1 : -1;
        list.sort((a, b) => {
            // Folders first, as Explorer does, whatever the column.
            if (a.type !== b.type) return a.type === "folder" ? -1 : 1;
            let diff = 0;
            if (sort.key === "modified") diff = a.modified.localeCompare(b.modified);
            else if (sort.key === "size") diff = (a.size ?? a.items ?? 0) - (b.size ?? b.items ?? 0);
            else if (sort.key === "type") diff = (a.type === "file" ? fileType(a.name) : "").localeCompare(
                b.type === "file" ? fileType(b.name) : "",
            );
            else if (sort.key === "pragati")
                diff = (a.pragati?.[0]?.project_no ?? "~").localeCompare(b.pragati?.[0]?.project_no ?? "~");
            if (diff === 0) diff = a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: "base" });
            return diff * factor;
        });
        return list;
    }, [listing, sort]);

    const selectedEntry = entries.find((entry) => entry.name === selected) ?? null;

    // ------------------------------------------------------------------ navigation

    const navigate = useCallback(
        (target: string, options: { keepForward?: boolean; select?: string } = {}) => {
            if (target === path) {
                if (options.select) setSelected(options.select);
                return;
            }
            setBack((history) => [...history, path]);
            if (!options.keepForward) setForward([]);
            setPath(target);
            setSelected(options.select ?? null);
            setNewFolder(null);
            setRenaming(null);
            setMenu(null);
        },
        [path],
    );

    const goBack = () => {
        const previous = back[back.length - 1];
        if (previous === undefined) return;
        setBack(back.slice(0, -1));
        setForward([path, ...forward]);
        setPath(previous);
        setSelected(null);
    };

    const goForward = () => {
        const next = forward[0];
        if (next === undefined) return;
        setForward(forward.slice(1));
        setBack([...back, path]);
        setPath(next);
        setSelected(null);
    };

    const switchSystem = (next: SourceSystem) => {
        if (next === system) return;
        setSystem(next);
        setPath("");
        setBack([]);
        setForward([]);
        setSelected(null);
        setNewFolder(null);
        setQuery("");
    };

    const refreshAll = () => {
        reloadListing();
        reloadDepartments();
        reloadStatus();
    };

    // ------------------------------------------------------------------ actions

    const downloadUrl = (name: string) =>
        `${FRAPPE_BASE_URL}/api/method/${API}.download_file?${new URLSearchParams({
            source_system: system,
            rel_path: joinPath(path, name),
        })}`;

    const download = (entry: Entry) => {
        const link = document.createElement("a");
        link.href = downloadUrl(entry.name);
        link.download = entry.name;
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
    };

    const open = (entry: Entry) => {
        if (entry.type === "folder") navigate(joinPath(path, entry.name));
        else download(entry);
    };

    const startNewFolder = () => {
        if (!listing?.new_folder) return;
        setNewFolder("");
        setNewFolderError(null);
        setMenu(null);
    };

    /** Same rules as the server; `currentName` is the folder being renamed, if any. */
    const validateFolderName = (name: string, currentName?: string) => {
        if (!name.trim()) return "Type a name";
        if (listing?.new_folder === "department" && !DEPARTMENT_RE.test(name.trim()))
            return "Letters, digits, spaces and & ( ) . , ' - only";
        if (listing?.new_folder === "employee" && !EMPLOYEE_FOLDER_RE.test(name.trim()))
            return "Must be INITIALS_EMPID, e.g. ADutta_222";
        if (
            entries.some(
                (entry) =>
                    entry.name !== currentName && entry.name.toLowerCase() === name.trim().toLowerCase(),
            )
        )
            return "A folder with this name already exists";
        return null;
    };

    const startRename = (entry: Entry | null) => {
        setMenu(null);
        if (!entry || entry.type !== "folder" || !entry.renamable) return;
        setNewFolder(null);
        setSelected(entry.name);
        setRenaming({ name: entry.name, value: entry.name, error: null });
    };

    const submitRename = async () => {
        if (!renaming) return;
        const value = renaming.value.trim();
        if (value === renaming.name) {
            setRenaming(null);
            return;
        }
        const problem = validateFolderName(value, renaming.name);
        if (problem) {
            setRenaming({ ...renaming, error: problem });
            return;
        }
        setBusy(true);
        try {
            const result = await postForm<LogEntry & { refresh_queued?: boolean }>("rename_folder", {
                source_system: system,
                rel_path: joinPath(path, renaming.name),
                new_name: value,
            });
            const renamed = result.rel_path.split("/").pop() ?? value;
            setRenaming(null);
            setSelected(renamed);
            setNotice({
                ok: true,
                text: `Renamed ${renaming.name} to ${renamed}${
                    result.refresh_queued ? " — index refresh queued for the files inside" : ""
                }`,
            });
            reloadListing();
            reloadStatus();
            if (!path) reloadDepartments();
        } catch (error) {
            setRenaming({ ...renaming, error: (error as Error).message });
        } finally {
            setBusy(false);
        }
    };

    const createFolder = async () => {
        if (newFolder === null) return;
        const problem = validateFolderName(newFolder);
        if (problem) {
            setNewFolderError(problem);
            return;
        }
        setBusy(true);
        try {
            const result = await postForm<LogEntry>("create_folder", {
                source_system: system,
                path,
                name: newFolder.trim(),
            });
            setNewFolder(null);
            const created = result.rel_path.split("/").pop() ?? newFolder.trim();
            setSelected(created);
            setNotice({ ok: true, text: `Created folder ${created}` });
            reloadListing();
            reloadStatus();
            if (!path) reloadDepartments();
        } catch (error) {
            setNewFolderError((error as Error).message);
        } finally {
            setBusy(false);
        }
    };

    const deleteEntry = async (entry: Entry) => {
        setConfirmDelete(null);
        setBusy(true);
        try {
            await postForm(entry.type === "folder" ? "delete_folder" : "delete_file", {
                source_system: system,
                rel_path: joinPath(path, entry.name),
            });
            setSelected(null);
            setNotice({
                ok: true,
                text:
                    entry.type === "folder"
                        ? `Removed folder ${entry.name}`
                        : `Deleted ${entry.name} (kept in upload history)`,
            });
            reloadListing();
            reloadStatus();
            if (!path) reloadDepartments();
        } catch (error) {
            setNotice({ ok: false, text: (error as Error).message });
        } finally {
            setBusy(false);
        }
    };

    const askConflict = (name: string) =>
        new Promise<{ replace: boolean; all: boolean }>((resolve) => {
            setConflictAll(false);
            setConflict({ name, resolve });
        });

    const uploadFiles = async (list: FileList | File[]) => {
        if (!listing?.can_upload) {
            setNotice({
                ok: false,
                text: "Open an employee folder (Department ▸ INITIALS_EMPID) to upload files into it.",
            });
            return;
        }
        const all = Array.from(list);
        const files = all.filter((file) =>
            EXCEL_EXTENSIONS.some((ext) => file.name.toLowerCase().endsWith(ext)),
        );
        if (files.length < all.length) {
            setNotice({
                ok: false,
                text: `${all.length - files.length} file(s) skipped: only .xls, .xlsx and .xlsm can be uploaded.`,
            });
        }
        if (!files.length) return;

        const batch: Transfer[] = files.map((file) => ({
            id: ++transferId.current,
            name: file.name,
            state: "waiting",
        }));
        setTransfers((current) => [...batch, ...current].slice(0, 30));
        const update = (id: number, patch: Partial<Transfer>) =>
            setTransfers((current) => current.map((item) => (item.id === id ? { ...item, ...patch } : item)));

        const existing = new Set(entries.filter((entry) => entry.type === "file").map((entry) => entry.name));
        let decisionForAll: boolean | null = null;
        const target = path;
        setBusy(true);

        for (let index = 0; index < files.length; index += 1) {
            const file = files[index];
            const { id } = batch[index];
            let overwrite = false;

            if (existing.has(file.name)) {
                if (decisionForAll === null) {
                    const choice = await askConflict(file.name);
                    setConflict(null);
                    overwrite = choice.replace;
                    if (choice.all) decisionForAll = choice.replace;
                } else {
                    overwrite = decisionForAll;
                }
                if (!overwrite) {
                    update(id, { state: "skipped", message: "Skipped — a file with this name exists" });
                    continue;
                }
            }

            update(id, { state: "uploading" });
            try {
                const result = await postForm<LogEntry & { refresh_queued?: boolean }>(
                    "upload_legacy_excel",
                    {
                        source_system: system,
                        path: target,
                        overwrite: overwrite ? "1" : "0",
                        file,
                    },
                );
                existing.add(file.name);
                update(id, {
                    state: "done",
                    message: result.replaced ? "Replaced (old copy kept in history)" : "Uploaded",
                });
            } catch (error) {
                update(id, { state: "error", message: (error as Error).message });
            }
        }

        setBusy(false);
        reloadListing();
        reloadStatus();
    };

    // ------------------------------------------------------------------ keyboard / menus

    useEffect(() => {
        const close = () => setMenu(null);
        window.addEventListener("click", close);
        window.addEventListener("scroll", close, true);
        return () => {
            window.removeEventListener("click", close);
            window.removeEventListener("scroll", close, true);
        };
    }, []);

    useEffect(() => {
        if (!notice) return;
        const timer = window.setTimeout(() => setNotice(null), 6000);
        return () => window.clearTimeout(timer);
    }, [notice]);

    const onListKeyDown = (event: React.KeyboardEvent) => {
        if (newFolder !== null || renaming) return;
        if (event.key === "F2") {
            event.preventDefault();
            startRename(selectedEntry);
            return;
        }
        const index = entries.findIndex((entry) => entry.name === selected);
        if (event.key === "ArrowDown" || event.key === "ArrowUp") {
            event.preventDefault();
            const next =
                event.key === "ArrowDown" ? Math.min(entries.length - 1, index + 1) : Math.max(0, index - 1);
            if (entries[next]) setSelected(entries[next].name);
        } else if (event.key === "Enter" && selectedEntry) {
            open(selectedEntry);
        } else if (event.key === "Backspace" && path) {
            event.preventDefault();
            navigate(parentOf(path));
        } else if (event.key === "Delete" && selectedEntry) {
            setConfirmDelete(selectedEntry);
        } else if (event.key === "F5") {
            event.preventDefault();
            refreshAll();
        }
    };

    const sortHeader = (key: SortKey, label: string, className?: string) => (
        <button
            type="button"
            onClick={() => setSort((current) => ({ key, asc: current.key === key ? !current.asc : true }))}
            className={cn(
                "flex items-center gap-1 border-r border-[#C7D2FE] px-3 py-2 text-left text-[11px] font-bold uppercase tracking-wide text-[#1E3A8A] hover:bg-[#E0E7FF] dark:border-[#4A6CF7]/30 dark:text-[#C7D2FE] dark:hover:bg-[#4A6CF7]/20",
                className,
            )}
        >
            {label}
            {sort.key === key && <span className="text-[9px]">{sort.asc ? "▲" : "▼"}</span>}
        </button>
    );

    const searchHits = searchData?.message ?? [];
    const newFolderPlaceholder =
        listing?.new_folder === "department" ? "NEW DEPARTMENT NAME" : "INITIALS_EMPID, e.g. ADutta_222";

    // ------------------------------------------------------------------ render

    return (
        <div className="space-y-3">
            <PageHeader title="Legacy Excel Explorer">
                <div className="inline-flex rounded-lg bg-zinc-100 p-0.5 dark:bg-zinc-800">
                    {SYSTEMS.map((item) => (
                        <button
                            key={item}
                            type="button"
                            onClick={() => switchSystem(item)}
                            className={cn(
                                "flex items-center gap-1.5 rounded-md px-4 py-1.5 text-xs font-bold transition-colors",
                                system === item
                                    ? "bg-white text-zinc-900 shadow-sm dark:bg-zinc-600 dark:text-white"
                                    : "text-zinc-500 hover:text-zinc-800 dark:hover:text-zinc-200",
                            )}
                        >
                            <HardDriveIcon className="h-3.5 w-3.5" />
                            {item}
                        </button>
                    ))}
                </div>
            </PageHeader>
            <p className="-mt-1 px-1 text-[12px] text-[#71717A] dark:text-[#A1A1AA]">
                The Proman and R&amp;D OPS project Excel folders on the server. Changes appear in Legacy
                Records and My Old Project Excel after the index refresh.
            </p>

            <section className={cn(cardClasses, "overflow-hidden")}>
                {/* Address bar */}
                <div className="flex flex-wrap items-center gap-1 border-b border-[#E4E4E7] bg-[#FAFAF9] px-2 py-1.5 dark:border-[#3F3F46] dark:bg-[#18181B]">
                    <button type="button" className={iconButton} onClick={goBack} disabled={!back.length} title="Back">
                        <ArrowLeftIcon className="h-4 w-4" />
                    </button>
                    <button type="button" className={iconButton} onClick={goForward} disabled={!forward.length} title="Forward">
                        <ArrowRightIcon className="h-4 w-4" />
                    </button>
                    <button
                        type="button"
                        className={iconButton}
                        onClick={() => navigate(parentOf(path))}
                        disabled={!path}
                        title="Up (Backspace)"
                    >
                        <ArrowUpIcon className="h-4 w-4" />
                    </button>
                    <button type="button" className={iconButton} onClick={refreshAll} title="Refresh (F5)">
                        <RefreshCwIcon className={cn("h-4 w-4", listingValidating && "animate-spin")} />
                    </button>

                    <nav className="flex min-w-0 flex-1 flex-wrap items-center gap-0.5 rounded-md border border-[#E4E4E7] bg-white px-2 py-1 text-[12px] dark:border-[#3F3F46] dark:bg-[#27272A]">
                        <button
                            type="button"
                            onClick={() => navigate("")}
                            className="flex items-center gap-1 rounded px-1 font-semibold text-[#3F3F46] hover:bg-[#EEF2FF] dark:text-[#D4D4D8] dark:hover:bg-[#3F3F46]"
                        >
                            <HardDriveIcon className="h-3.5 w-3.5 text-[#71717A]" />
                            {system}
                        </button>
                        <ChevronRightIcon className="h-3 w-3 text-[#A1A1AA]" />
                        <button
                            type="button"
                            onClick={() => navigate("")}
                            className="rounded px-1 text-[#3F3F46] hover:bg-[#EEF2FF] dark:text-[#D4D4D8] dark:hover:bg-[#3F3F46]"
                        >
                            PROJECT
                        </button>
                        {segments.map((segment, index) => (
                            <React.Fragment key={`${segment}-${index}`}>
                                <ChevronRightIcon className="h-3 w-3 text-[#A1A1AA]" />
                                <button
                                    type="button"
                                    onClick={() => navigate(segments.slice(0, index + 1).join("/"))}
                                    className="rounded px-1 text-[#3F3F46] hover:bg-[#EEF2FF] dark:text-[#D4D4D8] dark:hover:bg-[#3F3F46]"
                                >
                                    {segment}
                                </button>
                            </React.Fragment>
                        ))}
                    </nav>

                    <div className="relative w-full sm:w-64">
                        <SearchIcon className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#A1A1AA]" />
                        <input
                            value={query}
                            onChange={(event) => {
                                setQuery(event.target.value);
                                setSearchOpen(true);
                            }}
                            onFocus={() => setSearchOpen(true)}
                            onBlur={() => window.setTimeout(() => setSearchOpen(false), 150)}
                            onKeyDown={(event) => event.key === "Escape" && setQuery("")}
                            placeholder={`Search ${system}`}
                            className="h-8 w-full rounded-md border border-[#E4E4E7] bg-white pl-8 pr-2 text-[12px] text-[#27272A] placeholder:text-[#A1A1AA] focus:border-[#4A6CF7] focus:outline-none dark:border-[#3F3F46] dark:bg-[#27272A] dark:text-[#E4E4E7]"
                        />
                        {searchOpen && debouncedQuery.length >= 2 && (
                            <div className="absolute right-0 z-30 mt-1 max-h-80 w-[min(28rem,90vw)] overflow-auto rounded-lg border border-[#E4E4E7] bg-white shadow-lg dark:border-[#3F3F46] dark:bg-[#27272A]">
                                {searchLoading ? (
                                    <div className="flex items-center gap-2 p-3 text-[12px] text-[#71717A]">
                                        <Loader2 className="h-3.5 w-3.5 animate-spin" /> Searching&hellip;
                                    </div>
                                ) : searchHits.length === 0 ? (
                                    <div className="p-3 text-[12px] text-[#71717A] dark:text-[#A1A1AA]">
                                        No indexed file matches. Newly uploaded files are searchable after the
                                        index refresh.
                                    </div>
                                ) : (
                                    searchHits.map((hit) => (
                                        <button
                                            key={hit.rel_path}
                                            type="button"
                                            onMouseDown={(event) => event.preventDefault()}
                                            onClick={() => {
                                                navigate(hit.folder, { select: hit.file_name });
                                                setSearchOpen(false);
                                            }}
                                            className="flex w-full items-start gap-2 border-b border-[#F4F4F5] px-3 py-2 text-left last:border-b-0 hover:bg-[#EEF2FF] dark:border-[#3F3F46] dark:hover:bg-[#3F3F46]"
                                        >
                                            <FileSpreadsheetIcon className="mt-0.5 h-3.5 w-3.5 flex-shrink-0 text-[#059669]" />
                                            <span className="min-w-0">
                                                <span className="block break-words text-[12px] font-semibold text-[#27272A] dark:text-[#E4E4E7]">
                                                    {hit.file_name}
                                                </span>
                                                <span className="block break-words text-[10px] text-[#71717A] dark:text-[#A1A1AA]">
                                                    {hit.folder.replace(/\//g, " ▸ ")}
                                                </span>
                                                {hit.pragati?.map((link) => (
                                                    <span
                                                        key={`${link.via}-${link.registration}`}
                                                        className="mt-0.5 block font-mono text-[10px] font-bold text-[#1E3A8A] dark:text-[#C7D2FE]"
                                                    >
                                                        {link.project_no || "—"}{" "}
                                                        <span className="font-sans font-normal text-[#71717A]">
                                                            · Ref {link.registration}
                                                        </span>
                                                    </span>
                                                ))}
                                            </span>
                                        </button>
                                    ))
                                )}
                            </div>
                        )}
                    </div>
                </div>

                {/* Command bar */}
                <div className="flex flex-wrap items-center gap-1 border-b border-[#E4E4E7] px-2 py-1.5 dark:border-[#3F3F46]">
                    <Button
                        type="button"
                        size="sm"
                        className={toolButton}
                        onClick={() => fileInputRef.current?.click()}
                        disabled={!listing?.can_upload || busy}
                        title={listing?.can_upload ? "Upload Excel files here" : "Open an employee folder to upload"}
                    >
                        <UploadCloudIcon className="h-4 w-4" />
                        Upload
                    </Button>
                    <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        className={toolButton}
                        onClick={startNewFolder}
                        disabled={!listing?.new_folder || busy}
                        title={
                            listing?.new_folder
                                ? `New ${listing.new_folder} folder`
                                : "Folders go two levels deep: Department, then INITIALS_EMPID"
                        }
                    >
                        <FolderPlusIcon className="h-4 w-4 text-[#D97706]" />
                        New {listing?.new_folder === "department" ? "department" : "folder"}
                    </Button>
                    <span className="mx-1 h-5 w-px bg-[#E4E4E7] dark:bg-[#3F3F46]" />
                    <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        className={toolButton}
                        onClick={() => selectedEntry && open(selectedEntry)}
                        disabled={!selectedEntry}
                    >
                        {selectedEntry?.type === "file" ? (
                            <DownloadIcon className="h-4 w-4" />
                        ) : (
                            <FolderOpenIcon className="h-4 w-4" />
                        )}
                        {selectedEntry?.type === "file" ? "Download" : "Open"}
                    </Button>
                    <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        className={toolButton}
                        onClick={() => startRename(selectedEntry)}
                        disabled={!selectedEntry?.renamable || busy}
                        title={
                            selectedEntry?.type === "folder" && !selectedEntry.renamable
                                ? "Only folders created here can be renamed"
                                : "Rename folder (F2)"
                        }
                    >
                        <PencilIcon className="h-4 w-4" />
                        Rename
                    </Button>
                    <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        className={cn(toolButton, "text-red-600 hover:text-red-700 dark:text-red-400")}
                        onClick={() => selectedEntry && setConfirmDelete(selectedEntry)}
                        disabled={!selectedEntry || busy}
                    >
                        <Trash2Icon className="h-4 w-4" />
                        Delete
                    </Button>
                    <input
                        ref={fileInputRef}
                        type="file"
                        multiple
                        accept={EXCEL_EXTENSIONS.join(",")}
                        className="hidden"
                        onChange={(event) => {
                            if (event.target.files) uploadFiles(event.target.files);
                            event.target.value = "";
                        }}
                    />
                    {busy && <Loader2 className="ml-1 h-4 w-4 animate-spin text-[#71717A]" />}
                </div>

                {/* Where to drag and drop -- changes with the folder level */}
                {listing && (
                    <div
                        className={cn(
                            "flex items-start gap-2 border-b px-3 py-2 text-[12px]",
                            listing.can_upload
                                ? "border-dashed border-[#C7D2FE] bg-[#EEF2FF] text-[#1E3A8A] dark:border-[#4A6CF7]/30 dark:bg-[#4A6CF7]/10 dark:text-[#C7D2FE]"
                                : "border-[#FDE68A] bg-[#FFFBEB] text-[#92400E] dark:border-[#F59E0B]/30 dark:bg-[#F59E0B]/10 dark:text-[#FCD34D]",
                        )}
                    >
                        <UploadCloudIcon className="mt-0.5 h-4 w-4 flex-shrink-0" />
                        {listing.can_upload ? (
                            <span>
                                <b>Drag and drop</b> Excel files (.xls, .xlsx, .xlsm) from your computer anywhere
                                onto the <b>file list below</b> to upload them into{" "}
                                <b>{segments.join(" ▸ ")}</b> — or click <b>Upload</b>.
                            </span>
                        ) : listing.new_folder === "employee" ? (
                            <span>
                                To upload, <b>double-click an employee folder</b> (INITIALS_EMPID) below — or create
                                one with <b>New folder</b> — then drag and drop the Excel files onto its file list.
                            </span>
                        ) : (
                            <span>
                                To upload, open a <b>department</b>, then an <b>employee folder</b> (INITIALS_EMPID),
                                then drag and drop the Excel files onto its file list. Use <b>New department</b> for a
                                department that is not listed yet.
                            </span>
                        )}
                    </div>
                )}

                <div className="flex h-[62vh] min-h-[380px]">
                    {/* Navigation pane */}
                    <aside className="hidden w-60 flex-shrink-0 space-y-0.5 overflow-y-auto border-r border-[#E4E4E7] bg-[#FAFAF9] p-1.5 md:block dark:border-[#3F3F46] dark:bg-[#18181B]">
                        <p className={cn(LABEL, "px-2 pb-1 pt-1")}>Departments</p>
                        <button
                            type="button"
                            onClick={() => navigate("")}
                            className={cn(
                                "flex w-full items-center gap-1.5 rounded-md px-2 py-1.5 text-left text-[12px] font-semibold transition-colors",
                                path === ""
                                    ? "bg-[#E4E4E7] text-zinc-900 dark:bg-[#3F3F46] dark:text-white"
                                    : "text-zinc-600 hover:bg-[#EBEBEA] dark:text-[#D4D4D8] dark:hover:bg-[#27272A]",
                            )}
                        >
                            <HardDriveIcon className="h-3.5 w-3.5 flex-shrink-0" />
                            PROJECT
                        </button>
                        {departments.map((department) => {
                            const active = segments[0] === department;
                            return (
                                <button
                                    key={department}
                                    type="button"
                                    onClick={() => navigate(department)}
                                    title={department}
                                    className={cn(
                                        "flex w-full items-center gap-1.5 rounded-md py-1.5 pl-5 pr-2 text-left text-[11px] transition-colors",
                                        active
                                            ? "bg-[#E4E4E7] font-semibold text-zinc-900 dark:bg-[#3F3F46] dark:text-white"
                                            : "text-zinc-600 hover:bg-[#EBEBEA] dark:text-[#D4D4D8] dark:hover:bg-[#27272A]",
                                    )}
                                >
                                    {active ? (
                                        <FolderOpenIcon className="h-3.5 w-3.5 flex-shrink-0 text-[#D97706]" />
                                    ) : (
                                        <FolderIcon className="h-3.5 w-3.5 flex-shrink-0 text-[#D97706]" />
                                    )}
                                    <span className="truncate">{department}</span>
                                </button>
                            );
                        })}
                    </aside>

                    {/* Content pane */}
                    <div
                        ref={listRef}
                        tabIndex={0}
                        onKeyDown={onListKeyDown}
                        onClick={() => setSelected(null)}
                        onContextMenu={(event) => {
                            event.preventDefault();
                            setMenu({ x: event.clientX, y: event.clientY, entry: null });
                        }}
                        onDragOver={(event) => {
                            event.preventDefault();
                            if (!isDragging) setIsDragging(true);
                        }}
                        onDragLeave={(event) => {
                            if (!event.currentTarget.contains(event.relatedTarget as Node)) setIsDragging(false);
                        }}
                        onDrop={(event) => {
                            event.preventDefault();
                            setIsDragging(false);
                            uploadFiles(event.dataTransfer.files);
                        }}
                        className="relative min-w-0 flex-1 overflow-auto outline-none"
                    >
                        <div className={cn(GRID, "sticky top-0 z-10 border-b border-[#C7D2FE] bg-[#EEF2FF] dark:border-[#4A6CF7]/30 dark:bg-[#1E293B]")}>
                            {sortHeader("name", "Name")}
                            {sortHeader("modified", "Date modified")}
                            {sortHeader("type", "Type", "hidden lg:flex")}
                            {sortHeader("size", "Size", "justify-end")}
                            <span className="hidden border-r border-[#C7D2FE] px-3 py-2 text-[11px] font-bold uppercase tracking-wide text-[#1E3A8A] lg:block dark:border-[#4A6CF7]/30 dark:text-[#C7D2FE]">
                                Old project no.
                            </span>
                            {sortHeader("pragati", "Pragati project / Ref", "border-r-0")}
                        </div>

                        {newFolder !== null && (
                            <div
                                className={cn(GRID, "items-center border-b border-[#C7D2FE] bg-[#EEF2FF] dark:border-[#4A6CF7]/30 dark:bg-[#4A6CF7]/15")}
                                onClick={(event) => event.stopPropagation()}
                            >
                                <div className="col-span-full flex flex-wrap items-center gap-2 px-3 py-1.5">
                                    <FolderIcon className="h-4 w-4 flex-shrink-0 fill-[#FCD34D] text-[#D97706]" />
                                    <input
                                        autoFocus
                                        value={newFolder}
                                        onChange={(event) => {
                                            setNewFolder(event.target.value);
                                            setNewFolderError(null);
                                        }}
                                        onKeyDown={(event) => {
                                            if (event.key === "Enter") createFolder();
                                            if (event.key === "Escape") setNewFolder(null);
                                        }}
                                        placeholder={newFolderPlaceholder}
                                        className={cn(
                                            BORDER,
                                            "h-8 min-w-[14rem] flex-1 rounded-lg bg-white px-3 text-[13px] text-[#3F3F46] outline-none focus:border-zinc-500 focus:ring-2 focus:ring-zinc-400/25 dark:bg-[#18181B] dark:text-[#E4E4E7]",
                                        )}
                                    />
                                    <Button type="button" size="sm" className="h-8 px-3 text-[12px]" onClick={createFolder} disabled={busy}>
                                        Create
                                    </Button>
                                    <Button
                                        type="button"
                                        variant="outline"
                                        size="sm"
                                        className="h-8 px-3 text-[12px]"
                                        onClick={() => setNewFolder(null)}
                                    >
                                        Cancel
                                    </Button>
                                    {newFolderError && (
                                        <span className="basis-full pl-6 text-[11px] font-medium text-[#B91C1C] dark:text-[#FCA5A5]">
                                            {newFolderError}
                                        </span>
                                    )}
                                </div>
                            </div>
                        )}

                        {listingLoading ? (
                            <div className="flex items-center gap-2 p-6 text-[12px] text-[#71717A]">
                                <Loader2 className="h-4 w-4 animate-spin" /> Loading&hellip;
                            </div>
                        ) : listingError ? (
                            <div className="flex items-start gap-2 p-6 text-[12px] text-[#B91C1C] dark:text-[#FCA5A5]">
                                <AlertCircleIcon className="mt-0.5 h-4 w-4 flex-shrink-0" />
                                {(listingError as { message?: string })?.message ||
                                    `${system} files are not available on this server.`}
                            </div>
                        ) : entries.length === 0 && newFolder === null ? (
                            listing?.can_upload ? (
                                <button
                                    type="button"
                                    onClick={(event) => {
                                        event.stopPropagation();
                                        fileInputRef.current?.click();
                                    }}
                                    className="m-4 flex w-[calc(100%-2rem)] flex-col items-center justify-center gap-2 rounded-lg border-2 border-dashed border-[#C7D2FE] bg-[#FAFAF9] p-10 text-center transition-colors hover:border-[#4A6CF7] hover:bg-[#EEF2FF] dark:border-[#4A6CF7]/30 dark:bg-[#18181B]"
                                >
                                    <UploadCloudIcon className="h-8 w-8 text-[#4A6CF7]" />
                                    <span className="text-[13px] font-bold text-[#3F3F46] dark:text-[#E4E4E7]">
                                        Drag and drop Excel files here
                                    </span>
                                    <span className="text-[11px] text-[#71717A] dark:text-[#A1A1AA]">
                                        This folder is empty · or click to choose files · .xls, .xlsx, .xlsm up to 25 MB
                                    </span>
                                </button>
                            ) : (
                                <div className="flex flex-col items-center justify-center gap-2 p-10 text-center text-[12px] text-[#A1A1AA]">
                                    <FolderOpenIcon className="h-8 w-8" />
                                    This folder is empty.
                                </div>
                            )
                        ) : (
                            entries.map((entry) => {
                                const isSelected = entry.name === selected;
                                return (
                                    <div
                                        key={entry.name}
                                        role="row"
                                        aria-selected={isSelected}
                                        onClick={(event) => {
                                            event.stopPropagation();
                                            setSelected(entry.name);
                                            listRef.current?.focus();
                                        }}
                                        onDoubleClick={() => open(entry)}
                                        onContextMenu={(event) => {
                                            event.preventDefault();
                                            event.stopPropagation();
                                            setSelected(entry.name);
                                            setMenu({ x: event.clientX, y: event.clientY, entry });
                                        }}
                                        className={cn(
                                            GRID,
                                            "cursor-default select-none items-stretch border-b border-[#F4F4F5] text-[12px] transition-colors dark:border-[#3F3F46]",
                                            isSelected
                                                ? "bg-[#E0E7FF] shadow-[inset_3px_0_0_#4A6CF7] dark:bg-[#4A6CF7]/25"
                                                : "even:bg-[#FAFAFA] hover:bg-[#EEF2FF] dark:even:bg-[#27272A]/60 dark:hover:bg-[#4A6CF7]/10",
                                        )}
                                    >
                                        <div className={cn(CELL, "flex min-w-0 items-center gap-2")}>
                                            {entry.type === "folder" ? (
                                                <FolderIcon className="h-4 w-4 flex-shrink-0 fill-[#FCD34D] text-[#D97706]" />
                                            ) : (
                                                <FileSpreadsheetIcon className="h-4 w-4 flex-shrink-0 text-[#059669]" />
                                            )}
                                            {renaming?.name === entry.name ? (
                                                <div
                                                    className="flex min-w-0 flex-1 flex-col"
                                                    onClick={(event) => event.stopPropagation()}
                                                    onDoubleClick={(event) => event.stopPropagation()}
                                                >
                                                    <input
                                                        autoFocus
                                                        value={renaming.value}
                                                        onFocus={(event) => event.target.select()}
                                                        onChange={(event) =>
                                                            setRenaming({ ...renaming, value: event.target.value, error: null })
                                                        }
                                                        onKeyDown={(event) => {
                                                            event.stopPropagation();
                                                            if (event.key === "Enter") submitRename();
                                                            if (event.key === "Escape") setRenaming(null);
                                                        }}
                                                        onBlur={() => {
                                                            // Like Explorer: clicking away keeps the old name.
                                                            if (!busy) window.setTimeout(() => setRenaming(null), 150);
                                                        }}
                                                        className="h-7 w-full rounded border border-[#4A6CF7] bg-white px-2 text-[12px] font-semibold text-[#3F3F46] outline-none ring-2 ring-[#4A6CF7]/20 dark:bg-[#18181B] dark:text-[#E4E4E7]"
                                                    />
                                                    <span
                                                        className={cn(
                                                            "mt-0.5 text-[10px]",
                                                            renaming.error ? "text-red-600 dark:text-red-400" : "text-[#A1A1AA]",
                                                        )}
                                                    >
                                                        {renaming.error ?? "Enter to rename · Esc to cancel"}
                                                    </span>
                                                </div>
                                            ) : (
                                                <>
                                                    <span
                                                        className={cn(
                                                            "truncate text-[#3F3F46] dark:text-[#E4E4E7]",
                                                            entry.type === "folder" && "font-semibold",
                                                        )}
                                                        title={entry.name}
                                                    >
                                                        {entry.name}
                                                    </span>
                                                    {entry.renamable && (
                                                        <span
                                                            className="flex-shrink-0 rounded-full bg-emerald-50 px-1.5 py-px text-[9px] font-bold uppercase tracking-wide text-emerald-700 dark:bg-emerald-900/30 dark:text-emerald-300"
                                                            title="Created in Legacy Excel Explorer — can be renamed (F2)"
                                                        >
                                                            New
                                                        </span>
                                                    )}
                                                </>
                                            )}
                                        </div>
                                        <span className={cn(CELL, "tabular-nums text-[#71717A] dark:text-[#A1A1AA]")}>
                                            {formatWhen(entry.modified)}
                                        </span>
                                        <span className={cn(CELL, "hidden truncate text-[#71717A] lg:block dark:text-[#A1A1AA]")}>
                                            {entry.type === "folder" ? "File folder" : fileType(entry.name)}
                                        </span>
                                        <span className={cn(CELL, "text-right tabular-nums text-[#71717A] dark:text-[#A1A1AA]")}>
                                            {entry.type === "folder"
                                                ? `${entry.items ?? 0} item${entry.items === 1 ? "" : "s"}`
                                                : formatKb(entry.size)}
                                        </span>
                                        <span className={cn(CELL, "hidden min-w-0 lg:block")}>
                                            <LinkBadge detected={entry.detected} />
                                        </span>
                                        <span className={cn(CELL, "min-w-0")}>
                                            {entry.type === "file" && <PragatiProjects links={entry.pragati} />}
                                        </span>
                                    </div>
                                );
                            })
                        )}

                        {isDragging && (
                            <div
                                className={cn(
                                    "pointer-events-none absolute inset-0 z-20 flex items-center justify-center border-2 border-dashed text-[13px] font-bold",
                                    listing?.can_upload
                                        ? "border-[#4A6CF7] bg-[#EEF2FF]/80 text-[#1E3A8A] dark:bg-[#4A6CF7]/20 dark:text-[#C7D2FE]"
                                        : "border-[#F59E0B] bg-[#FFFBEB]/80 text-[#B45309] dark:bg-[#F59E0B]/15 dark:text-[#FCD34D]",
                                )}
                            >
                                {listing?.can_upload
                                    ? `Drop to upload into ${segments[segments.length - 1]}`
                                    : "Open an employee folder (Department ▸ INITIALS_EMPID) to upload"}
                            </div>
                        )}
                    </div>
                </div>

                {/* Status bar */}
                <div className="flex flex-wrap items-center gap-x-4 gap-y-1 border-t border-[#E4E4E7] bg-[#FAFAF9] px-3 py-1 text-[11px] text-[#71717A] dark:border-[#3F3F46] dark:bg-[#18181B] dark:text-[#A1A1AA]">
                    <span>
                        {entries.length} item{entries.length === 1 ? "" : "s"}
                    </span>
                    {selectedEntry && <span>1 item selected</span>}
                    {Boolean(listing?.hidden_count) && (
                        <span>{listing?.hidden_count} non-Excel file(s) not shown</span>
                    )}
                    <span className="ml-auto">
                        {listing?.can_upload
                            ? "Drag Excel files here or use Upload"
                            : listing?.new_folder === "employee"
                              ? "Open or create an INITIALS_EMPID folder to upload"
                              : "Open a department"}
                    </span>
                </div>
            </section>

            {notice && (
                <div
                    className={cn(
                        "flex items-start gap-2 rounded-lg border p-3 text-[12px] font-medium",
                        notice.ok
                            ? "border-[#A7F3D0] bg-[#ECFDF5] text-[#065F46] dark:border-[#10B981]/30 dark:bg-[#10B981]/10 dark:text-[#A7F3D0]"
                            : "border-[#FECACA] bg-[#FEF2F2] text-[#B91C1C] dark:border-[#EF4444]/30 dark:bg-[#EF4444]/10 dark:text-[#FCA5A5]",
                    )}
                >
                    {notice.ok ? (
                        <CheckCircle2Icon className="mt-0.5 h-4 w-4 flex-shrink-0" />
                    ) : (
                        <AlertCircleIcon className="mt-0.5 h-4 w-4 flex-shrink-0" />
                    )}
                    <span className="flex-1">{notice.text}</span>
                    <button type="button" onClick={() => setNotice(null)} aria-label="Dismiss">
                        <XIcon className="h-3.5 w-3.5" />
                    </button>
                </div>
            )}

            <div className="grid gap-3 lg:grid-cols-3">
                {/* Transfers */}
                <section className={cn(cardClasses, "px-3 py-2.5")}>
                    <div className="mb-2 flex items-center justify-between">
                        <h2 className={LABEL}>
                            Uploads
                        </h2>
                        {transfers.length > 0 && !busy && (
                            <button
                                type="button"
                                onClick={() => setTransfers([])}
                                className="text-[11px] font-semibold text-[#71717A] hover:text-[#18181B] dark:hover:text-[#E4E4E7]"
                            >
                                Clear
                            </button>
                        )}
                    </div>
                    {transfers.length === 0 ? (
                        <p className="text-[12px] text-[#A1A1AA]">Nothing uploaded in this session.</p>
                    ) : (
                        <ul className="max-h-60 space-y-1.5 overflow-auto">
                            {transfers.map((item) => (
                                <li key={item.id} className="flex items-start gap-2 text-[12px]">
                                    {item.state === "uploading" || item.state === "waiting" ? (
                                        <Loader2 className="mt-0.5 h-3.5 w-3.5 flex-shrink-0 animate-spin text-[#4A6CF7]" />
                                    ) : item.state === "done" ? (
                                        <CheckCircle2Icon className="mt-0.5 h-3.5 w-3.5 flex-shrink-0 text-[#059669]" />
                                    ) : (
                                        <AlertCircleIcon
                                            className={cn(
                                                "mt-0.5 h-3.5 w-3.5 flex-shrink-0",
                                                item.state === "skipped" ? "text-[#D97706]" : "text-[#DC2626]",
                                            )}
                                        />
                                    )}
                                    <span className="min-w-0">
                                        <span className="block break-words font-semibold text-[#27272A] dark:text-[#E4E4E7]">
                                            {item.name}
                                        </span>
                                        <span className="block break-words text-[11px] text-[#71717A] dark:text-[#A1A1AA]">
                                            {item.state === "waiting"
                                                ? "Waiting…"
                                                : item.state === "uploading"
                                                  ? "Uploading…"
                                                  : item.message}
                                        </span>
                                    </span>
                                </li>
                            ))}
                        </ul>
                    )}
                </section>

                {/* Index status */}
                <section className={cn(cardClasses, "px-3 py-2.5")}>
                    <h2 className={cn(LABEL, "mb-2")}>
                        Legacy index
                    </h2>
                    <div className={LABEL}>Last refreshed</div>
                    <div className="text-[13px] text-[#27272A] dark:text-[#E4E4E7]">
                        {formatWhen(status?.last_success)}
                    </div>
                    {status?.last_error && (
                        <div className="mt-2 rounded-lg bg-[#FEF2F2] p-2 text-[11px] text-[#B91C1C] dark:bg-[#EF4444]/10 dark:text-[#FCA5A5]">
                            Last refresh failed {formatWhen(status.last_error.at)}: {status.last_error.message}
                        </div>
                    )}
                    <p className="mt-2 text-[11px] text-[#A1A1AA]">
                        Each upload or delete queues a refresh straight away; it also runs every 30 minutes.
                        Files show in Legacy Project Excel once it has run.
                    </p>
                </section>

                {/* Recent changes */}
                <section className={cn(cardClasses, "px-3 py-2.5")}>
                    <h2 className={cn(LABEL, "mb-2 flex items-center gap-1.5")}>
                        <HistoryIcon className="h-3.5 w-3.5" />
                        Recent changes
                    </h2>
                    {!status?.recent?.length ? (
                        <p className="text-[12px] text-[#A1A1AA]">No changes yet.</p>
                    ) : (
                        <ul className="max-h-60 space-y-1.5 overflow-auto">
                            {status.recent.map((entry, index) => (
                                <li
                                    key={`${entry.at}-${entry.rel_path}-${index}`}
                                    className="border-b border-[#F4F4F5] pb-1.5 last:border-b-0 dark:border-[#3F3F46]"
                                >
                                    <button
                                        type="button"
                                        onClick={() => {
                                            if (entry.source_system !== system) switchSystem(entry.source_system as SourceSystem);
                                            const isFile =
                                                entry.action === "upload" ||
                                                entry.action === "delete_file" ||
                                                entry.action === "delete_folder" ||
                                                !entry.action;
                                            navigate(isFile ? parentOf(entry.rel_path) : entry.rel_path, {
                                                select: isFile ? entry.rel_path.split("/").pop() : undefined,
                                            });
                                        }}
                                        className="block w-full text-left"
                                    >
                                        <span className="block break-words text-[12px] font-semibold text-[#27272A] hover:text-[#4A6CF7] dark:text-[#E4E4E7]">
                                            {entry.rel_path.split("/").pop()}
                                        </span>
                                        <span className="block text-[10px] text-[#71717A] dark:text-[#A1A1AA]">
                                            {ACTION_LABEL[entry.action ?? "upload"]}
                                            {entry.replaced ? " (replaced)" : ""} · {entry.source_system} ·{" "}
                                            {formatWhen(entry.at)} · {entry.user}
                                        </span>
                                    </button>
                                </li>
                            ))}
                        </ul>
                    )}
                </section>
            </div>

            {/* Context menu (portal, like the Actions dropdown, so no parent can clip it) */}
            {menu && createPortal(
                <div
                    style={{
                        top: Math.min(menu.y, window.innerHeight - 140),
                        left: Math.min(menu.x, window.innerWidth - 200),
                    }}
                    onClick={(event) => event.stopPropagation()}
                    className="fixed z-50 min-w-[180px] rounded-lg border border-[#E4E4E7] bg-white py-1 text-[12px] shadow-lg dark:border-[#3F3F46] dark:bg-[#27272A]"
                >
                    {menu.entry ? (
                        <>
                            <MenuItem
                                icon={menu.entry.type === "file" ? DownloadIcon : FolderOpenIcon}
                                label={menu.entry.type === "file" ? "Download" : "Open"}
                                onClick={() => {
                                    open(menu.entry!);
                                    setMenu(null);
                                }}
                            />
                            {menu.entry.type === "folder" && (
                                <MenuItem
                                    icon={PencilIcon}
                                    label={menu.entry.renamable ? "Rename" : "Rename (only new folders)"}
                                    disabled={!menu.entry.renamable}
                                    onClick={() => startRename(menu.entry)}
                                />
                            )}
                            <MenuItem
                                icon={Trash2Icon}
                                label="Delete"
                                danger
                                onClick={() => {
                                    setConfirmDelete(menu.entry);
                                    setMenu(null);
                                }}
                            />
                        </>
                    ) : (
                        <>
                            <MenuItem
                                icon={FolderPlusIcon}
                                label={listing?.new_folder === "department" ? "New department" : "New folder"}
                                disabled={!listing?.new_folder}
                                onClick={startNewFolder}
                            />
                            <MenuItem
                                icon={UploadCloudIcon}
                                label="Upload files…"
                                disabled={!listing?.can_upload}
                                onClick={() => {
                                    fileInputRef.current?.click();
                                    setMenu(null);
                                }}
                            />
                            <MenuItem
                                icon={RefreshCwIcon}
                                label="Refresh"
                                onClick={() => {
                                    refreshAll();
                                    setMenu(null);
                                }}
                            />
                        </>
                    )}
                </div>,
                document.body,
            )}

            {/* Delete confirmation */}
            {confirmDelete && (
                <Dialog
                    title={confirmDelete.type === "folder" ? "Delete folder" : "Delete file"}
                    onClose={() => setConfirmDelete(null)}
                >
                    <p className="text-[13px] text-[#3F3F46] dark:text-[#D4D4D8]">
                        {confirmDelete.type === "folder" ? (
                            <>
                                Delete the folder <b>{confirmDelete.name}</b>? Only empty folders can be
                                deleted.
                            </>
                        ) : (
                            <>
                                Delete <b>{confirmDelete.name}</b>? It is removed from Legacy Project Excel
                                but kept in the upload history on the server.
                            </>
                        )}
                    </p>
                    <div className="mt-4 flex justify-end gap-2">
                        <Button type="button" variant="outline" size="sm" onClick={() => setConfirmDelete(null)}>
                            Cancel
                        </Button>
                        <Button
                            type="button"
                            variant="destructive"
                            size="sm"
                            autoFocus
                            onClick={() => deleteEntry(confirmDelete)}
                        >
                            <Trash2Icon className="mr-1.5 h-4 w-4" />
                            Delete
                        </Button>
                    </div>
                </Dialog>
            )}

            {/* Same-name conflict */}
            {conflict && (
                <Dialog title="Replace or skip file" onClose={() => conflict.resolve({ replace: false, all: false })}>
                    <p className="text-[13px] text-[#3F3F46] dark:text-[#D4D4D8]">
                        The destination already has a file named <b>{conflict.name}</b>.
                    </p>
                    <label className="mt-3 flex cursor-pointer items-center gap-2 text-[12px] text-[#52525B] dark:text-[#D4D4D8]">
                        <Checkbox
                            checked={conflictAll}
                            onCheckedChange={(checked) => setConflictAll(checked === true)}
                        />
                        Do this for all remaining conflicts
                    </label>
                    <div className="mt-4 flex flex-col gap-2">
                        <Button
                            type="button"
                            size="sm"
                            autoFocus
                            className="justify-start gap-2"
                            onClick={() => conflict.resolve({ replace: true, all: conflictAll })}
                        >
                            <CheckCircle2Icon className="h-4 w-4" />
                            Replace the file (old copy kept in history)
                        </Button>
                        <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            className="justify-start gap-2"
                            onClick={() => conflict.resolve({ replace: false, all: conflictAll })}
                        >
                            <XIcon className="h-4 w-4" />
                            Skip this file
                        </Button>
                    </div>
                </Dialog>
            )}
        </div>
    );
};

const MenuItem: React.FC<{
    icon: React.ElementType;
    label: string;
    onClick: () => void;
    disabled?: boolean;
    danger?: boolean;
}> = ({ icon: Icon, label, onClick, disabled, danger }) => (
    <button
        type="button"
        onClick={onClick}
        disabled={disabled}
        className={cn(
            "flex w-full items-center gap-2 px-3 py-1.5 text-left transition-colors hover:bg-zinc-50 disabled:cursor-not-allowed disabled:opacity-40 dark:hover:bg-zinc-800",
            danger ? "text-red-600 dark:text-red-400" : "text-[#3F3F46] dark:text-[#E4E4E7]",
        )}
    >
        <Icon className="h-3.5 w-3.5" />
        {label}
    </button>
);

/** Small confirmation modal: portal to body, Escape closes, PageHeader-style accent bar. */
const Dialog: React.FC<{ title: string; onClose: () => void; children: React.ReactNode }> = ({
    title,
    onClose,
    children,
}) => {
    useEffect(() => {
        const onKey = (event: KeyboardEvent) => {
            if (event.key === "Escape") onClose();
        };
        window.addEventListener("keydown", onKey);
        return () => window.removeEventListener("keydown", onKey);
    }, [onClose]);

    return createPortal(
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
            <div className="w-full max-w-md overflow-hidden rounded-lg border border-[#E4E4E7] bg-white shadow-xl dark:border-[#3F3F46] dark:bg-[#27272A]">
                <div className="h-[3px] bg-gradient-to-r from-[#2563EB] via-[#4A6CF7] to-transparent" />
                <div className="p-4">
                    <div className="mb-3 flex items-center justify-between">
                        <h3 className="text-[15px] font-extrabold tracking-[-0.01em] text-[#3F3F46] dark:text-[#E4E4E7]">
                            {title}
                        </h3>
                        <button
                            type="button"
                            onClick={onClose}
                            aria-label="Close"
                            className="rounded-md p-1 text-[#71717A] hover:bg-zinc-100 dark:hover:bg-zinc-800"
                        >
                            <XIcon className="h-4 w-4" />
                        </button>
                    </div>
                    {children}
                </div>
            </div>
        </div>,
        document.body,
    );
};

export default LegacyExcelUpload;
