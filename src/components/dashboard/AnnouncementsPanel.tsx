import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { useFrappeGetCall } from "frappe-react-sdk";
import { format } from "date-fns";
import { CalendarIcon, ClockIcon, MegaphoneIcon, XIcon } from "lucide-react";
import { cn } from "@/lib/utils";
import { ANNOUNCEMENTS_SEEN_EVENT, markAnnouncementSeen, readSeenAnnouncements } from "@/utils/announcementSeen";
import "@/pages/dashboards/projectStaffDashboard.css";

interface Announcement {
    name: string;
    title: string;
    message: string;
    start_date: string;
    end_date: string;
}

const formatWhen = (value?: string) => {
    if (!value) return "";
    const date = new Date(value.replace(" ", "T"));
    return Number.isNaN(date.getTime()) ? value : format(date, "dd MMM yyyy, hh:mm a");
};

/**
 * Announcements on a dashboard: the same visible announcements as the header bell. Opening one shows it in
 * full and marks it as read (the unread dot clears here and on the bell).
 */
export function AnnouncementsPanel({ user }: { user: string }) {
    const { data, isLoading } = useFrappeGetCall<{ message: Announcement[] }>(
        "rndopsapp.rndopsapp.doctype.announcement_pragati.announcement_pragati.get_visible_announcements",
        undefined,
        user ? `announcements-${user}` : null,
        // Loaded once per visit; a page refresh loads it again (no refetch on focus or on a timer)
        { revalidateOnFocus: false, revalidateOnReconnect: false, revalidateIfStale: false, dedupingInterval: 10 * 60 * 1000, keepPreviousData: true },
    );
    const announcements = data?.message ?? [];

    const [seen, setSeen] = useState<string[]>(() => readSeenAnnouncements(user));
    const [selected, setSelected] = useState<Announcement | null>(null);

    useEffect(() => {
        const refresh = () => setSeen(readSeenAnnouncements(user));
        refresh();
        window.addEventListener(ANNOUNCEMENTS_SEEN_EVENT, refresh);
        return () => window.removeEventListener(ANNOUNCEMENTS_SEEN_EVENT, refresh);
    }, [user]);

    const unread = announcements.filter((a) => !seen.includes(a.name)).length;

    const open = (a: Announcement) => {
        setSelected(a);
        setSeen(markAnnouncementSeen(user, a.name));
    };

    return (
        <>
            <div className="psd-card !rounded-xl overflow-hidden">
                <div className="flex items-center justify-between gap-2 border-x-[3px] border-b border-x-[var(--psd-approved)] border-b-[var(--psd-approved)]/30 bg-[linear-gradient(90deg,var(--psd-approved-bg),var(--psd-surface))] px-3.5 py-2">
                    <div className="flex items-center gap-2.5">
                        <div className="flex h-6 w-6 items-center justify-center rounded-lg bg-[var(--psd-approved)]/15">
                            <MegaphoneIcon className="h-3.5 w-3.5 text-[var(--psd-approved)]" />
                        </div>
                        <span className="text-[13px] font-bold text-[#0A8A60] dark:text-emerald-300">Announcements</span>
                    </div>
                    {unread > 0 && (
                        <span className="rounded-full bg-[var(--psd-approved)] px-2 py-0.5 text-[10px] font-bold text-white">{unread} new</span>
                    )}
                </div>
                <div className="max-h-[460px] min-h-[300px] overflow-y-auto">
                    {isLoading ? (
                        <p className="p-4 text-[12px] text-[var(--psd-body)]">Loading announcements…</p>
                    ) : announcements.length === 0 ? (
                        <div className="flex flex-col items-center py-8 text-[var(--psd-muted)]">
                            <MegaphoneIcon className="mb-2 h-7 w-7 opacity-40" />
                            <p className="text-[12.5px] font-medium">No announcements right now</p>
                        </div>
                    ) : (
                        <ul className="divide-y divide-[var(--psd-border)]">
                            {announcements.map((a) => {
                                const isNew = !seen.includes(a.name);
                                return (
                                    <li key={a.name}>
                                        <button
                                            type="button"
                                            onClick={() => open(a)}
                                            className="psd-focus flex w-full items-start gap-2.5 px-3.5 py-2.5 text-left transition-colors hover:bg-[var(--psd-approved-bg)]"
                                        >
                                            <span className={cn("mt-1.5 size-2 shrink-0 rounded-full", isNew ? "bg-[var(--psd-approved)]" : "bg-[var(--psd-border)]")} aria-hidden />
                                            <span className="min-w-0 flex-1">
                                                <span className={cn("block text-[12.5px] leading-snug text-[var(--psd-heading)]", isNew ? "font-bold" : "font-medium")}>{a.title}</span>
                                                <span className="mt-0.5 block text-[10.5px] text-[var(--psd-muted)]">{formatWhen(a.start_date)}</span>
                                            </span>
                                            {isNew && <span className="shrink-0 self-center rounded bg-[var(--psd-approved-bg)] px-1.5 py-px text-[9.5px] font-bold uppercase tracking-wide text-[#0A8A60] dark:text-emerald-300">New</span>}
                                        </button>
                                    </li>
                                );
                            })}
                        </ul>
                    )}
                </div>
            </div>

            {selected &&
                createPortal(
                    <div className="fixed inset-0 z-[10050] flex items-center justify-center bg-black/50 p-4 backdrop-blur-sm" onClick={() => setSelected(null)}>
                        <div
                            role="dialog"
                            aria-modal="true"
                            aria-label={selected.title}
                            className="psd-root flex max-h-[85vh] w-full max-w-xl flex-col overflow-hidden rounded-xl border border-[var(--psd-border)] shadow-2xl"
                            style={{ background: "var(--psd-surface)" }}
                            onClick={(e) => e.stopPropagation()}
                        >
                            <div className="m-2 flex items-start justify-between gap-3 rounded-lg border-[2.5px] border-transparent px-3.5 py-2.5 [background:linear-gradient(var(--psd-surface),var(--psd-surface))_padding-box,linear-gradient(135deg,#6842D9,#4775E8,#0DA875,#F59E0B,#F47721)_border-box]">
                                <div className="flex min-w-0 items-start gap-2.5">
                                    <div className="grid size-9 shrink-0 place-items-center rounded-lg bg-gradient-to-br from-[#6842D9] to-[#4775E8] text-white">
                                        <MegaphoneIcon className="h-4 w-4" />
                                    </div>
                                    <div className="min-w-0">
                                        <div className="text-[10px] font-bold uppercase tracking-[0.16em] text-[var(--psd-body)]">Announcement</div>
                                        <h2 className="text-[16px] font-bold leading-tight text-[var(--psd-heading)]">{selected.title}</h2>
                                    </div>
                                </div>
                                <button type="button" onClick={() => setSelected(null)} aria-label="Close" className="rounded-md p-1 text-[var(--psd-muted)] hover:bg-[var(--psd-bg)] hover:text-[var(--psd-heading)]">
                                    <XIcon className="h-4 w-4" />
                                </button>
                            </div>
                            <div className="flex flex-wrap items-center gap-2 px-4 pb-2 text-[11px] font-semibold">
                                <span className="inline-flex items-center gap-1 rounded-full bg-[var(--psd-bg)] px-2.5 py-1 text-[var(--psd-body)]">
                                    <CalendarIcon className="h-3 w-3" /> From {formatWhen(selected.start_date)}
                                </span>
                                <span className="inline-flex items-center gap-1 rounded-full bg-[var(--psd-bg)] px-2.5 py-1 text-[var(--psd-body)]">
                                    <ClockIcon className="h-3 w-3" /> Until {formatWhen(selected.end_date)}
                                </span>
                            </div>
                            <div className="flex-1 overflow-y-auto px-4 pb-4">
                                <div className="rounded-lg border border-[var(--psd-border)] bg-[var(--psd-surface)] p-4">
                                    <div className="announcement-body" dangerouslySetInnerHTML={{ __html: selected.message }} />
                                </div>
                            </div>
                            <div className="flex items-center justify-end border-t border-[var(--psd-border)] bg-[var(--psd-bg)] px-4 py-3">
                                <button
                                    type="button"
                                    onClick={() => setSelected(null)}
                                    className="h-9 rounded-lg bg-[var(--psd-approved)] px-5 text-[13px] font-bold text-white shadow-sm transition-all hover:brightness-95"
                                >
                                    Got it
                                </button>
                            </div>
                        </div>
                    </div>,
                    document.body,
                )}
        </>
    );
}
