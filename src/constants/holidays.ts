/**
 * Institute holidays shown on the header calendar, by year, as [month, day, name].
 * A trailing * means the date depends on moon sighting and may change.
 * Used alongside the Frappe Holiday List: a Frappe entry on the same date wins.
 */
const HOLIDAYS: Record<number, [number, number, string][]> = {
    2027: [
        [1, 14, "Magh Bihu / Pongal"],
        [1, 26, "Republic Day"],
        [3, 10, "Idu’l Fitr*"],
        [3, 23, "Holi"],
        [3, 26, "Good Friday"],
        [4, 14, "Vaisakhi / Vishu"],
        [4, 15, "Vaisakhadi / Bohag Bihu"],
        [4, 19, "Mahavir Jayanti"],
        [5, 17, "Idu’l Zuha (Bakrid)*"],
        [5, 20, "Buddha Purnima"],
        [6, 16, "Muharram*"],
        [8, 15, "Independence Day / Prophet Mohammad’s Birthday (Id-e-Milad)*"],
        [10, 2, "Mahatma Gandhi’s Birthday"],
        [10, 8, "Dussehra (Mahanavami)"],
        [10, 9, "Dussehra (Vijaya Dashmi)"],
        [10, 29, "Diwali (Deepavali)"],
        [11, 14, "Guru Nanak’s Birthday"],
        [12, 25, "Christmas"],
    ],
};

const pad = (n: number) => String(n).padStart(2, "0");

/** yyyy-MM-dd -> holiday name, for the given year (empty when the year has no list). */
export const staticHolidaysOf = (year: number): Map<string, string> =>
    new Map((HOLIDAYS[year] ?? []).map(([m, d, name]) => [`${year}-${pad(m)}-${pad(d)}`, name]));
