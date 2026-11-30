import { safeStorage } from "@/lib/safeStorage";

/**
 * Which announcements a user has already opened. Kept per user in the browser (the same store the header bell
 * uses), and announced with a window event so the bell and the dashboard panel stay in step.
 */
const SEEN_KEY = "prornd_seen_announcements";
export const ANNOUNCEMENTS_SEEN_EVENT = "prornd-announcements-seen";

export const readSeenAnnouncements = (user: string): string[] => {
    try {
        const parsed = JSON.parse(safeStorage.getItem(`${SEEN_KEY}:${user}`) || "[]");
        return Array.isArray(parsed) ? parsed : [];
    } catch {
        return [];
    }
};

export const markAnnouncementSeen = (user: string, name: string): string[] => {
    const seen = readSeenAnnouncements(user);
    if (seen.includes(name)) return seen;
    const next = [...seen, name];
    safeStorage.setItem(`${SEEN_KEY}:${user}`, JSON.stringify(next));
    try {
        window.dispatchEvent(new Event(ANNOUNCEMENTS_SEEN_EVENT));
    } catch {
        /* not in a browser */
    }
    return next;
};
