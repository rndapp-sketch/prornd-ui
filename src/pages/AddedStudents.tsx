import React from "react";
import { useFrappeGetCall } from "frappe-react-sdk";
import {
    GraduationCap,
    Plus,
    RefreshCw,
    ChevronLeft,
    ChevronRight,
    X,
    Mail,
    Calendar,
    FolderKanban,
    AlertCircle,
} from "lucide-react";
import { studentAPI } from "@/services/apiService";
import { AddStudentModal } from "@/components/AddStudentModal";

interface StudentDetail {
    student_id?: string;
    roll_no?: string;
    designation_or_program?: string;
    project_number?: string;
    project_no?: string;
    project_title?: string;
    dob?: string;
    gender?: string;
    [key: string]: unknown;
}

interface AddedStudentUser {
    name: string;
    student_details?: StudentDetail[];
    [key: string]: unknown;
}

interface AddedStudentsResponse {
    status: string;
    data: AddedStudentUser[];
    unlinked_student_details?: unknown[];
    total_count: number;
    has_more: boolean;
}

/** One row per (user, student_details entry) — a student can be linked to more than one project. */
interface FlatRow {
    email: string;
    detail: StudentDetail | null;
}

const PAGE_SIZE = 20;

const flatten = (users: AddedStudentUser[]): FlatRow[] =>
    users.flatMap((u) =>
        u.student_details && u.student_details.length > 0
            ? u.student_details.map((d) => ({ email: u.name, detail: d }))
            : [{ email: u.name, detail: null }],
    );

const Avatar: React.FC<{ email: string }> = ({ email }) => {
    const initials = email.split("@")[0]?.slice(0, 2).toUpperCase() || "ST";
    return (
        <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-[#4A6CF7] to-[#8B5CF6] text-[11px] font-bold text-white">
            {initials}
        </div>
    );
};

const DetailRow: React.FC<{ icon?: React.ReactNode; label: string; value?: React.ReactNode }> = ({ icon, label, value }) => (
    <div className="flex flex-col gap-0.5">
        <span className="flex items-center gap-1 text-[10px] font-semibold uppercase tracking-wide text-zinc-500 dark:text-zinc-400">
            {icon}
            {label}
        </span>
        <span className="text-[13px] font-medium text-[#18181B] dark:text-[#E4E4E7]">
            {value || "—"}
        </span>
    </div>
);

const StudentDetailsPanel: React.FC<{ row: FlatRow; onClose: () => void }> = ({ row, onClose }) => {
    const d = row.detail;
    return (
        <div className="fixed inset-0 z-[110] flex items-center justify-center p-4">
            <div className="absolute inset-0 bg-black/40 backdrop-blur-sm" onClick={onClose} />
            <div className="relative z-10 w-full max-w-lg max-h-[85vh] overflow-hidden flex flex-col rounded-2xl bg-white dark:bg-[#18181B] border border-[#E4E4E7] dark:border-[#3F3F46] shadow-2xl">
                <div className="flex items-center justify-between px-5 py-4 border-b border-[#E4E4E7] dark:border-[#3F3F46]">
                    <div className="flex items-center gap-2.5">
                        <Avatar email={row.email} />
                        <div>
                            <h2 className="text-[15px] font-bold text-[#18181B] dark:text-[#E4E4E7] leading-tight">
                                {d?.student_id || row.email}
                            </h2>
                            <p className="text-[11px] text-[#71717A] leading-tight">{row.email}</p>
                        </div>
                    </div>
                    <button
                        onClick={onClose}
                        className="p-1.5 rounded-lg text-[#71717A] hover:bg-[#F4F4F5] dark:hover:bg-[#27272A] hover:text-[#18181B] dark:hover:text-[#E4E4E7] transition-colors"
                    >
                        <X className="w-4 h-4" />
                    </button>
                </div>
                <div className="flex-1 overflow-y-auto px-5 py-4">
                    <div className="grid grid-cols-2 gap-x-4 gap-y-3.5">
                        <DetailRow icon={<Mail className="w-3 h-3" />} label="Email" value={row.email} />
                        <DetailRow label="Roll No" value={d?.roll_no} />
                        <DetailRow label="Designation / Program" value={d?.designation_or_program} />
                        <DetailRow label="Gender" value={d?.gender} />
                        <DetailRow icon={<Calendar className="w-3 h-3" />} label="Date of Birth" value={d?.dob} />
                        <DetailRow icon={<FolderKanban className="w-3 h-3" />} label="Project No" value={d?.project_no} />
                        <DetailRow label="Project Number (App ID)" value={d?.project_number} />
                        <DetailRow label="Project Title" value={d?.project_title} />
                    </div>
                    {!d && (
                        <div className="mt-3 flex items-start gap-2 rounded-lg bg-amber-50 dark:bg-amber-950/20 border border-amber-200 dark:border-amber-900/40 px-3 py-2.5 text-[12px] text-amber-700 dark:text-amber-400">
                            <AlertCircle className="w-4 h-4 flex-shrink-0 mt-0.5" />
                            <span>No project/student link found for this user yet.</span>
                        </div>
                    )}
                </div>
                <div className="flex items-center justify-end gap-2 px-5 py-3.5 border-t border-[#E4E4E7] dark:border-[#3F3F46]">
                    <button
                        onClick={onClose}
                        className="h-9 rounded-lg border border-[#E4E4E7] px-4 text-[12px] font-semibold text-[#3F3F46] hover:bg-[#F4F4F5] dark:border-[#3F3F46] dark:text-[#E4E4E7] dark:hover:bg-[#27272A]"
                    >
                        Close
                    </button>
                </div>
            </div>
        </div>
    );
};

export default function AddedStudents() {
    const [page, setPage] = React.useState(0);
    const [isAddOpen, setIsAddOpen] = React.useState(false);
    const [detailRow, setDetailRow] = React.useState<FlatRow | null>(null);

    const { data, isLoading, error, mutate } = useFrappeGetCall<{ message: AddedStudentsResponse }>(
        studentAPI.getUsersCreatedBy,
        { start: page * PAGE_SIZE, page_length: PAGE_SIZE },
    );

    const payload = data?.message;
    const rows = React.useMemo(() => flatten(payload?.data ?? []), [payload]);
    const totalCount = payload?.total_count ?? 0;
    const hasMore = payload?.has_more ?? false;
    const unlinkedCount = payload?.unlinked_student_details?.length ?? 0;
    const pageCount = Math.max(1, Math.ceil(totalCount / PAGE_SIZE));

    const handleAddSuccess = () => {
        setPage(0);
        void mutate();
    };

    return (
        <div className="min-h-screen bg-[#FAFAF9] dark:bg-[#18181B]">
            <main className="w-full space-y-3 p-0">
                <header className="flex flex-col gap-4 rounded-xl border border-zinc-200 bg-white px-4 py-2 shadow-sm dark:border-zinc-800 dark:bg-[#27272A] md:flex-row md:items-center md:justify-between">
                    <div className="flex items-center gap-4">
                        <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-gradient-to-br from-[#4A6CF7] to-[#8B5CF6] text-white shadow-sm">
                            <GraduationCap className="h-5 w-5" />
                        </div>
                        <div>
                            <h1 className="text-xl font-extrabold tracking-tight text-[#09090B] dark:text-white">Added Students</h1>
                            <p className="mt-0.5 text-sm font-medium text-zinc-600 dark:text-zinc-400">
                                Students you've registered under your projects.
                            </p>
                        </div>
                    </div>
                    <div className="flex items-center gap-2">
                        <button
                            type="button"
                            onClick={() => setIsAddOpen(true)}
                            className="inline-flex items-center justify-center gap-2 rounded-lg bg-[#4A6CF7] px-4 py-2 text-sm font-semibold text-white hover:bg-[#3B5AE0]"
                        >
                            <Plus className="h-4 w-4" /> Add Student
                        </button>
                        <button
                            type="button"
                            onClick={() => void mutate()}
                            className="inline-flex items-center justify-center gap-2 rounded-lg border border-zinc-300 bg-white px-4 py-2 text-sm font-semibold text-zinc-800 hover:bg-zinc-50 dark:border-zinc-700 dark:bg-transparent dark:text-zinc-200 dark:hover:bg-zinc-800"
                        >
                            <RefreshCw className={`h-4 w-4 ${isLoading ? "animate-spin" : ""}`} /> Refresh
                        </button>
                    </div>
                </header>

                {unlinkedCount > 0 && (
                    <div className="flex items-start gap-2 rounded-lg bg-amber-50 dark:bg-amber-950/20 border border-amber-200 dark:border-amber-900/40 px-3 py-2.5 text-[12px] text-amber-700 dark:text-amber-400">
                        <AlertCircle className="w-4 h-4 flex-shrink-0 mt-0.5" />
                        <span>{unlinkedCount} student detail record(s) aren't linked to a created user yet.</span>
                    </div>
                )}

                <div className="overflow-hidden rounded-lg border border-zinc-200 bg-white shadow-sm dark:border-zinc-800 dark:bg-[#27272A]">
                    <div className="flex items-center justify-between border-b border-zinc-200 px-3 py-2 dark:border-zinc-800">
                        <span className="text-sm font-semibold text-zinc-700 dark:text-zinc-300">
                            {totalCount} {totalCount === 1 ? "student" : "students"}
                        </span>
                    </div>

                    {error && (
                        <div className="m-4 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
                            {(error instanceof Error && error.message) || "Could not load students."}
                        </div>
                    )}

                    <div className="overflow-x-auto">
                        <table className="w-full border-collapse text-left">
                            <thead>
                                <tr className="border-b border-zinc-200 bg-zinc-50 dark:border-zinc-800 dark:bg-zinc-800/50">
                                    {["Student", "Roll No", "Designation / Program", "Project", ""].map((h, i) => (
                                        <th key={i} className="whitespace-nowrap px-3 py-2 text-[11px] font-extrabold uppercase tracking-wider text-zinc-700 dark:text-zinc-300">
                                            {h}
                                        </th>
                                    ))}
                                </tr>
                            </thead>
                            <tbody>
                                {isLoading ? (
                                    <tr>
                                        <td colSpan={5} className="py-16 text-center text-sm font-medium text-zinc-500">
                                            Loading…
                                        </td>
                                    </tr>
                                ) : rows.length === 0 ? (
                                    <tr>
                                        <td colSpan={5} className="py-16 text-center text-sm font-medium text-zinc-600">
                                            No students added yet.
                                        </td>
                                    </tr>
                                ) : (
                                    rows.map((r, idx) => (
                                        <tr
                                            key={`${r.email}-${r.detail?.project_no || idx}`}
                                            onClick={() => setDetailRow(r)}
                                            className="cursor-pointer border-b border-zinc-100 transition-colors hover:bg-blue-50/50 dark:border-zinc-800 dark:hover:bg-zinc-800/50"
                                        >
                                            <td className="px-3 py-1.5">
                                                <div className="flex items-center gap-2">
                                                    <Avatar email={r.email} />
                                                    <div className="min-w-0">
                                                        <p className="truncate text-[13px] font-bold leading-tight text-[#09090B] dark:text-white">
                                                            {r.detail?.student_id || r.email}
                                                        </p>
                                                        <p className="flex items-center gap-1 truncate text-[11px] font-medium leading-tight text-zinc-600 dark:text-zinc-400">
                                                            <Mail className="h-3 w-3" />
                                                            {r.email}
                                                        </p>
                                                    </div>
                                                </div>
                                            </td>
                                            <td className="whitespace-nowrap px-3 py-1.5 font-mono text-[12px] font-semibold text-blue-800 dark:text-blue-300">
                                                {r.detail?.roll_no || "—"}
                                            </td>
                                            <td className="px-3 py-1.5 text-[13px] font-medium text-zinc-800 dark:text-zinc-200">
                                                {r.detail?.designation_or_program || "—"}
                                            </td>
                                            <td className="px-3 py-1.5 text-[13px] font-medium text-zinc-800 dark:text-zinc-200">
                                                <span className="block truncate max-w-[220px]" title={r.detail?.project_title}>
                                                    {r.detail?.project_no || "—"}
                                                </span>
                                            </td>
                                            <td className="px-3 py-1.5 text-right">
                                                <span className="inline-flex items-center gap-0.5 text-[12px] font-bold text-[#4A6CF7]">
                                                    View <ChevronRight className="h-4 w-4" />
                                                </span>
                                            </td>
                                        </tr>
                                    ))
                                )}
                            </tbody>
                        </table>
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-3 border-t border-zinc-200 px-4 py-2 text-[13px] font-medium text-zinc-700 dark:border-zinc-800 dark:text-zinc-300">
                        <span>
                            Page {page + 1} of {pageCount}
                        </span>
                        <div className="flex items-center gap-2">
                            <button
                                type="button"
                                disabled={page === 0}
                                onClick={() => setPage((p) => Math.max(0, p - 1))}
                                className="inline-flex items-center gap-1 rounded-md border border-zinc-300 px-3 py-1 font-semibold hover:bg-zinc-50 disabled:opacity-40 dark:border-zinc-700 dark:hover:bg-zinc-800"
                            >
                                <ChevronLeft className="h-3.5 w-3.5" /> Previous
                            </button>
                            <button
                                type="button"
                                disabled={!hasMore}
                                onClick={() => setPage((p) => p + 1)}
                                className="inline-flex items-center gap-1 rounded-md border border-zinc-300 px-3 py-1 font-semibold hover:bg-zinc-50 disabled:opacity-40 dark:border-zinc-700 dark:hover:bg-zinc-800"
                            >
                                Next <ChevronRight className="h-3.5 w-3.5" />
                            </button>
                        </div>
                    </div>
                </div>
            </main>

            <AddStudentModal
                isOpen={isAddOpen}
                onClose={() => setIsAddOpen(false)}
                onSuccess={handleAddSuccess}
            />

            {detailRow && <StudentDetailsPanel row={detailRow} onClose={() => setDetailRow(null)} />}
        </div>
    );
}
