/**
 * The festival themes set up in the backend (DocType "Festival Theme"): what is on, when, what it says
 * and draws. The last copy received is kept in the browser. Until the backend has ever answered, the
 * app uses its built-in calendar (festivals.ts).
 */
import { frappeUrl } from "@/utils/frappeUrl";

export type ElementName =
    | "Greeting card"
    | "Card scene"
    | "Login scene"
    | "Login greeting"
    | "Garland"
    | "Profile picture ornament"
    | "Falling pieces"
    | "Fireworks"
    | "Accent colours"
    | "Farewell popup"
    | "Reminder badge";

export type Motion = "Still" | "Sway" | "Float" | "Walk across" | "Walk there and back";

export interface ThemeElement {
    element: ElementName;
    /** An uploaded picture ("/files/..."), or "" for the built-in drawing. */
    picture: string;
    motion: Motion;
    /** Height of a scene picture, as a percentage of the scene. */
    size: number;
}

export interface Theme {
    name: string;
    design: string;
    priority: number;
    greeting: string;
    local_greeting: string;
    local_script: string;
    message: string;
    background_start: string;
    background_end: string;
    text_color: string;
    windows: { start: string; end: string }[];
    /** Only the decorations that are switched on. */
    elements: ThemeElement[];
}

export interface FestivalConfig {
    version: 1;
    themes: Theme[];
}

const METHOD = "/api/method/rndopsapp.rndopsapp.doctype.festival_theme.festival_theme.get_festival_themes";
const STORE_KEY = "pragati-festival-config";
const REFRESH_MS = 10 * 60 * 1000;
/** A copy older than this means the backend has stopped answering: go back to the built-in calendar. */
const KEEP_MS = 30 * 24 * 60 * 60 * 1000;

/** The address of an uploaded picture ("/files/..."). */
export const pictureUrl = (path: string) => frappeUrl(path.split("/").map(encodeURIComponent).join("/"));

const isList = (value: unknown) => Array.isArray(value) && value.every(Boolean);

const isConfig = (value: unknown): value is FestivalConfig => {
    const config = value as FestivalConfig | null;
    return config?.version === 1 && isList(config.themes) && config.themes.every((t) => isList(t.windows) && isList(t.elements));
};

const readStored = (): FestivalConfig | null => {
    try {
        const stored = JSON.parse(localStorage.getItem(STORE_KEY) ?? "null") as { savedAt: number; config: unknown } | null;
        return stored && Date.now() - stored.savedAt < KEEP_MS && isConfig(stored.config) ? stored.config : null;
    } catch {
        return null;
    }
};

let config = readStored();
let fetchedAt = 0;
let started = false;
const listeners = new Set<() => void>();

export const getFestivalConfig = () => config;

export const subscribeFestivalConfig = (listener: () => void) => {
    listeners.add(listener);
    return () => {
        listeners.delete(listener);
    };
};

const refresh = async () => {
    fetchedAt = Date.now();
    try {
        const response = await fetch(frappeUrl(METHOD), { credentials: "include", headers: { Accept: "application/json" } });
        if (!response.ok) return; // not deployed yet, or down: keep what we have
        const next: unknown = (await response.json()).message;
        if (!isConfig(next)) return;
        try {
            localStorage.setItem(STORE_KEY, JSON.stringify({ savedAt: Date.now(), config: next }));
        } catch {
            /* storage blocked: fetched again on the next page load */
        }
        if (JSON.stringify(next) === JSON.stringify(config)) return;
        config = next;
        listeners.forEach((listener) => listener());
    } catch {
        /* offline, or not JSON: keep what we have */
    }
};

/** Fetches the themes now, and again every ten minutes and when the tab is looked at again. Safe to call often. */
export const startFestivalConfig = () => {
    if (started) return;
    started = true;
    void refresh();
    setInterval(() => void refresh(), REFRESH_MS);
    document.addEventListener("visibilitychange", () => {
        if (document.visibilityState === "visible" && Date.now() - fetchedAt > 60 * 1000) void refresh();
    });
};
