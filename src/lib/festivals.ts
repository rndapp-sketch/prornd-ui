import { DAY_MS, firstWorkingDay, indiaNow, lastWorkingDay } from "./workingDays";
import { getFestivalConfig, type ElementName, type Theme, type ThemeElement } from "./festivalConfig";

/**
 * Which festival the app is dressed up for, and its colours and words.
 * The drawings are in src/components/festival/FestivalDecor.tsx.
 *
 * The backend (DocType "Festival Theme") decides what is on once it has answered; the calendar in this
 * file is what the app goes by until then.
 *
 * To preview on any date, open the app with ?festival=<id>, e.g. ?festival=diwali, or
 * ?festival=farewell for the year-end message (it stays for that browser tab; ?festival=off ends it).
 */
export type FestivalId = "new-year" | "magh-bihu" | "republic-day" | "holi" | "bohag-bihu" | "independence-day" | "diwali" | "christmas";

/** The decorations that are switched on. A scene may have several rows, one for each uploaded picture. */
export type Elements = Partial<Record<ElementName, ThemeElement[]>>;

export interface Festival {
    /** Which built-in drawings to use; "custom" has none of its own. */
    id: FestivalId | "custom";
    /** Tells one celebration from another, for "hide this greeting": the theme's name and the day it starts. */
    key: string;
    elements: Elements;
    year: number;
    greeting: string;
    /** The greeting in Assamese or Hindi, with the app's font class for that script. */
    local: { text: string; className: "assamese-text" | "hindi-text" };
    message: string;
    /** Banner background, and the text colour that is readable on it. */
    background: string;
    ink: string;
    /** Thin accent lines (header, sidebar). */
    accent: string;
    /** Ring around profile pictures: top, right, bottom, left. */
    ring: string;
}

/**
 * Holi and Diwali follow the lunar calendar, so their dates are listed ("MM-DD"). 2027 is from the
 * institute's holiday list; when a later list is published and differs, correct the date here.
 */
const HOLI: Record<number, string> = {
    2027: "03-23", 2028: "03-11", 2029: "03-01", 2030: "03-20", 2031: "03-09",
    2032: "03-27", 2033: "03-16", 2034: "03-05", 2035: "03-24",
};
const DIWALI: Record<number, string> = {
    2027: "10-29", 2028: "10-17", 2029: "11-05", 2030: "10-26", 2031: "11-14",
    2032: "11-02", 2033: "10-22", 2034: "11-10", 2035: "10-30",
};

/**
 * The day itself, how many days earlier the decorations go up, and how many days longer they stay.
 * Two days for the fixed national dates, so they are seen on a working day even when they fall on a Sunday.
 */
const CALENDAR: { id: FestivalId; day: (year: number) => string | undefined; before: number; after?: (year: number) => number }[] = [
    // until the first working day of the year is over
    { id: "new-year", day: () => "01-01", before: 0, after: (y) => (firstWorkingDay(y) - Date.UTC(y, 0, 1)) / DAY_MS },
    { id: "magh-bihu", day: () => "01-14", before: 1 },
    { id: "republic-day", day: () => "01-26", before: 2 },
    { id: "holi", day: (y) => HOLI[y], before: 1 },
    { id: "bohag-bihu", day: () => "04-15", before: 1 },
    { id: "independence-day", day: () => "08-15", before: 2 },
    { id: "diwali", day: (y) => DIWALI[y], before: 1, after: () => 1 },
    { id: "christmas", day: () => "12-25", before: 2 },
];

const ordinal = (n: number) => {
    const teen = n % 100 >= 11 && n % 100 <= 13;
    return n + (teen ? "th" : (["th", "st", "nd", "rd"][n % 10] ?? "th"));
};

type Look = Omit<Festival, "key" | "elements">;

/** The built-in words and colours. */
const describe = (id: Festival["id"], year: number): Look => {
    switch (id) {
        case "custom":
            return {
                id, year,
                greeting: "Greetings",
                local: { text: "", className: "hindi-text" },
                message: "",
                background: "linear-gradient(100deg,#312e81 0%,#1d4ed8 100%)",
                ink: "#ffffff",
                accent: "linear-gradient(to right,#4f46e5,#2563eb,#4f46e5)",
                ring: "#4f46e5 #2563eb #4f46e5 #2563eb",
            };
        case "new-year":
            return {
                id, year,
                greeting: `Happy New Year ${year}`,
                local: { text: "नव वर्ष की शुभकामनाएँ", className: "hindi-text" },
                message: "New ideas, new projects, new milestones. Wishing you a wonderful year ahead.",
                background: "linear-gradient(100deg,#0b1040 0%,#2e1065 55%,#831843 100%)",
                ink: "#ffffff",
                accent: "linear-gradient(to right,#facc15,#ec4899,#8b5cf6,#22d3ee,#facc15)",
                ring: "#facc15 #ec4899 #8b5cf6 #22d3ee",
            };
        case "magh-bihu":
            return {
                id, year,
                greeting: "Happy Magh Bihu",
                local: { text: "ভোগালী বিহুৰ শুভেচ্ছা", className: "assamese-text" },
                message: "May the warmth of the meji bring you good health, good food and good company.",
                background: "linear-gradient(100deg,#1e1b4b 0%,#4c1d3d 45%,#9a3412 100%)",
                ink: "#fff7ed",
                accent: "linear-gradient(to right,#b91c1c,#f97316,#facc15,#f97316,#b91c1c)",
                ring: "#f97316 #facc15 #b91c1c #facc15",
            };
        case "republic-day":
            return {
                id, year,
                greeting: `Happy ${ordinal(year - 1949)} Republic Day`,
                local: { text: "गणतंत्र दिवस की शुभकामनाएँ", className: "hindi-text" },
                message: "Honouring the Constitution and its promise of justice, liberty, equality and fraternity.",
                background: "linear-gradient(100deg,#0b1a4a 0%,#1a3a8f 60%,#b45309 100%)",
                ink: "#ffffff",
                accent: "linear-gradient(to right,#1a3a8f,#ff9933,#ffffff,#138808,#1a3a8f)",
                ring: "#ff9933 #1a3a8f #138808 #1a3a8f",
            };
        case "holi":
            return {
                id, year,
                greeting: "Happy Holi",
                local: { text: "होली की शुभकामनाएँ", className: "hindi-text" },
                message: "May your days be as bright as the colours in the air.",
                background: "linear-gradient(100deg,#be185d 0%,#7e22ce 50%,#0e7490 100%)",
                ink: "#ffffff",
                accent: "linear-gradient(to right,#ec4899,#f59e0b,#22c55e,#06b6d4,#8b5cf6,#ec4899)",
                ring: "#ec4899 #f59e0b #22c55e #06b6d4",
            };
        case "bohag-bihu":
            return {
                id, year,
                greeting: "Happy Bohag Bihu",
                local: { text: "ৰঙালী বিহুৰ শুভেচ্ছা", className: "assamese-text" },
                message: "Wishing you a new year full of music, dance and fresh beginnings.",
                background: "linear-gradient(100deg,#fffdf7 0%,#fff4e6 60%,#ffe4e6 100%)",
                ink: "#9f1239",
                accent: "linear-gradient(to right,#be123c,#f8fafc,#be123c,#f8fafc,#be123c)",
                ring: "#be123c #fecdd3 #be123c #fecdd3",
            };
        case "independence-day":
            return {
                id, year,
                greeting: `Happy ${ordinal(year - 1946)} Independence Day`,
                local: { text: "स्वतंत्रता दिवस की शुभकामनाएँ", className: "hindi-text" },
                message: "Saluting the freedom to think, to question and to discover.",
                background: "linear-gradient(100deg,#ffe0bd 0%,#ffffff 50%,#cdeccb 100%)",
                ink: "#1e2a6b",
                accent: "linear-gradient(to right,#ff9933 33%,#ffffff 33% 66%,#138808 66%)",
                ring: "#ff9933 #ffffff #138808 #ffffff",
            };
        case "diwali":
            return {
                id, year,
                greeting: "Happy Diwali",
                local: { text: "शुभ दीपावली", className: "hindi-text" },
                message: "May every lamp you light bring knowledge, peace and prosperity.",
                background: "linear-gradient(100deg,#2e1065 0%,#701a4b 50%,#9a3412 100%)",
                ink: "#fff7e0",
                accent: "linear-gradient(to right,#f59e0b,#dc2626,#fbbf24,#c026d3,#f59e0b)",
                ring: "#fbbf24 #f97316 #dc2626 #f97316",
            };
        case "christmas":
            return {
                id, year,
                greeting: "Merry Christmas",
                local: { text: "क्रिसमस की शुभकामनाएँ", className: "hindi-text" },
                message: "Wishing you and your family peace, warmth and joy this season.",
                background: "linear-gradient(100deg,#052e2b 0%,#14532d 55%,#991b1b 100%)",
                ink: "#ffffff",
                accent: "linear-gradient(to right,#dc2626,#16a34a,#facc15,#16a34a,#dc2626)",
                ring: "#dc2626 #16a34a #dc2626 #16a34a",
            };
    }
};

const PREVIEW_KEY = "pragati-festival-preview";

const preview = (): string | null => {
    let asked: string | null = null;
    try {
        asked = new URLSearchParams(window.location.search).get("festival");
        if (asked) sessionStorage.setItem(PREVIEW_KEY, asked);
        return asked ?? sessionStorage.getItem(PREVIEW_KEY);
    } catch {
        return asked; // storage blocked: the preview lasts as long as the address has it
    }
};

/** Looking at a festival with ?festival=..., when nothing about it should be remembered. */
export const isPreviewing = () => {
    const asked = preview();
    return asked !== null && asked !== "off";
};

const BUILT_IN_ELEMENTS: ElementName[] = [
    "Greeting card", "Card scene", "Login scene", "Login greeting", "Garland",
    "Profile picture ornament", "Falling pieces", "Accent colours",
];

const plain = (element: ElementName): ThemeElement => ({ element, picture: "", motion: "Still", size: 80 });

const FAREWELL_DESIGN = "Year-End Farewell";

const DESIGN_IDS: Record<string, Festival["id"]> = {
    "New Year": "new-year",
    "Magh Bihu": "magh-bihu",
    "Republic Day": "republic-day",
    Holi: "holi",
    "Bohag Bihu": "bohag-bihu",
    "Independence Day": "independence-day",
    Diwali: "diwali",
    Christmas: "christmas",
};

/** The date ("YYYY-MM-DD") in India that a moment falls on. */
const indiaDate = (at: number) => new Date(indiaNow(new Date(at)).today).toISOString().slice(0, 10);

const builtIn = (id: FestivalId, year: number): Festival => {
    const names = id === "new-year" ? [...BUILT_IN_ELEMENTS, "Fireworks" as const] : BUILT_IN_ELEMENTS;
    const { day, before } = CALENDAR.find((f) => f.id === id)!;
    const date = day(year);
    // the same key as the backend's theme of this name, so a greeting that was hidden stays hidden
    const name = Object.keys(DESIGN_IDS).find((design) => DESIGN_IDS[design] === id);
    const starts = date ? indiaDate(Date.parse(`${year}-${date}T00:00:00Z`) - before * DAY_MS) : year;
    return { ...describe(id, year), key: `${name}-${starts}`, elements: Object.fromEntries(names.map((n) => [n, [plain(n)]])) };
};

/** The year before the first Independence Day or Republic Day, so that {nth} counts from it. */
const NTH_FROM: Record<string, number> = { "independence-day": 1946, "republic-day": 1949 };

/** {year}, {old_year} and {nth} (which Independence or Republic Day it is) in a text typed in the backend. */
const fill = (text: string, year: number, id?: string) =>
    text
        .replaceAll("{year}", String(year))
        .replaceAll("{old_year}", String(year - 1))
        .replaceAll("{nth}", ordinal(year - (NTH_FROM[id ?? ""] ?? 1946)));

const group = (rows: ThemeElement[]): Elements => {
    const elements: Elements = {};
    rows.forEach((row) => (elements[row.element] ??= []).push(row));
    return elements;
};

type Period = Theme["windows"][number];

/** A theme as it looks in the given period; `fallbackYear` is for a theme that has no period left. */
const fromTheme = (theme: Theme, period: Period | undefined, fallbackYear: number): Festival => {
    const id = DESIGN_IDS[theme.design] ?? "custom";
    // New Year is named after the year it runs into, even when its period begins on 31 December
    const year = period ? indiaNow(new Date(id === "new-year" ? period.end : period.start)).year : fallbackYear;
    const look = describe(id, year);
    const from = theme.background_start || theme.background_end;
    const to = theme.background_end || from;
    return {
        ...look,
        key: `${theme.name}-${period ? indiaDate(Date.parse(period.start)) : year}`,
        elements: group(theme.elements),
        greeting: theme.greeting ? fill(theme.greeting, year, id) : look.greeting,
        local: theme.local_greeting
            ? { text: fill(theme.local_greeting, year, id), className: theme.local_script === "Assamese" ? "assamese-text" : "hindi-text" }
            : look.local,
        message: theme.message ? fill(theme.message, year, id) : look.message,
        ink: theme.text_color || look.ink,
        ...(from && {
            background: `linear-gradient(100deg,${from} 0%,${to} 100%)`,
            accent: `linear-gradient(to right,${from},${to},${from})`,
            ring: `${from} ${to} ${from} ${to}`,
        }),
    };
};

/** The theme that is on at this moment: the highest priority, then the one that started last. */
const current = (themes: Theme[], now: Date) => {
    const at = now.getTime();
    return themes
        .flatMap((theme) =>
            theme.windows
                .filter((w) => Date.parse(w.start) <= at && at <= Date.parse(w.end))
                .map((period) => ({ theme, period }))
        )
        .sort((a, b) => b.theme.priority - a.theme.priority || Date.parse(b.period.start) - Date.parse(a.period.start))[0];
};

/** The festival being celebrated on the given date (in India), or null. */
export const getFestival = (now: Date = new Date()): Festival | null => {
    const { year, today, month } = indiaNow(now);
    const asked = preview();
    const known = CALENDAR.find((f) => f.id === asked);
    const config = getFestivalConfig();
    // previewed at the end of a year, a January festival means the coming one
    const previewYear = known?.day(year)?.startsWith("01-") && month === 11 ? year + 1 : year;

    if (config) {
        const themes = config.themes.filter((t) => t.design !== FAREWELL_DESIGN);
        const previewed = asked ? themes.find((t) => DESIGN_IDS[t.design] === asked || t.name === asked) : undefined;
        if (previewed) return fromTheme(previewed, previewed.windows[0], previewYear);
        // previewing a festival that has been switched off shows nothing, as it will on the day
        if (known) return null;
        const on = current(themes, now);
        return on ? fromTheme(on.theme, on.period, year) : null;
    }

    if (known) return builtIn(known.id, previewYear);

    const found = CALENDAR.find(({ day, before, after }) => {
        const date = day(year);
        if (!date) return false;
        const on = Date.parse(`${year}-${date}T00:00:00Z`);
        return today >= on - before * DAY_MS && today <= on + (after?.(year) ?? 0) * DAY_MS;
    });
    return found ? builtIn(found.id, year) : null;
};

export interface Farewell {
    /** The day the message starts, for "already read". */
    key: string;
    /** The new year being looked forward to. */
    year: number;
    heading: string;
    paragraphs: string[];
    /** Missing when switched off in the backend. */
    popup?: ThemeElement;
    badge?: ThemeElement;
}

const FAREWELL_HOUR = 17;
const FAREWELL_HEADING = "That's a wrap on {old_year}!";
const FAREWELL_MESSAGE = [
    "It is past 5:00 PM. Please complete the work in hand, save your files and shut down your computer before you leave.",
    "Before the year ends, pause for a moment to celebrate how far you have come, and set your resolutions for {year}.",
    "Thank you for every file moved, every project supported and every deadline met. Wishing you and your family a joyful and safe New Year celebration.",
    "Let us meet again in {year}, refreshed, recharged and ready for new ideas. See you next year!",
].join("\n");

const farewell = (key: string, year: number, heading: string, message: string, popup?: ThemeElement, badge?: ThemeElement): Farewell => ({
    key,
    year,
    heading: fill(heading || FAREWELL_HEADING, year),
    paragraphs: fill(message || FAREWELL_MESSAGE, year).split("\n").map((line) => line.trim()).filter(Boolean),
    popup,
    badge,
});

/**
 * The year-end message: from 17:00 on the last working day until midnight on 31 December, unless the
 * backend says otherwise. Null the rest of the year.
 */
export const getFarewell = (now: Date = new Date()): Farewell | null => {
    const { year, today, hour } = indiaNow(now);
    const previewing = isFarewellPreview();
    const config = getFestivalConfig();

    if (config) {
        const themes = config.themes.filter((t) => t.design === FAREWELL_DESIGN);
        const on = previewing
            ? themes[0] && { theme: themes[0], period: themes[0].windows.at(0) }
            : current(themes, now);
        if (!on) return null;
        const elements = group(on.theme.elements);
        const start = on.period && Date.parse(on.period.start);
        return farewell(
            start ? indiaDate(start) : String(year),
            (start ? indiaNow(new Date(start)).year : year) + 1,
            on.theme.greeting,
            on.theme.message,
            elements["Farewell popup"]?.[0],
            elements["Reminder badge"]?.[0]
        );
    }

    const last = lastWorkingDay(year);
    if (!previewing && (today < last || (today === last && hour < FAREWELL_HOUR))) return null;
    return farewell(indiaDate(last), year + 1, "", "", plain("Farewell popup"), plain("Reminder badge"));
};

export const isFarewellPreview = () => preview() === "farewell";
