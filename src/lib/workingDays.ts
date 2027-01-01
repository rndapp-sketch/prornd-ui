/** Working days of the institute. Days are handled as UTC midnights standing for a date in India. */

export const DAY_MS = 86400000;

/**
 * Institute holiday list, one entry per year: "month:day,day,...;" with weekends included, exactly as in
 * the holidays table. Each year, paste the new list here. A year or month that is not listed falls back
 * to Saturdays and Sundays.
 */
const HOLIDAYS: Record<number, string> = {
    2027: `
        1:2,3,9,10,14,16,17,23,24,26,30,31;
        2:6,7,13,14,20,21,27,28;
        3:6,7,10,13,14,20,21,23,26,27,28;
        4:3,4,10,11,14,15,17,18,19,24,25;
        5:1,2,8,9,15,16,17,20,22,23,29,30;
        6:5,6,12,13,16,19,20,26,27;
        7:3,4,10,11,17,18,24,25,31;
        8:1,7,8,14,15,21,22,28,29;
        9:4,5,11,12,18,19,25,26;
        10:2,3,8,9,10,16,17,23,24,29,30,31;
        11:6,7,13,14,20,21,27,28;
        12:4,5,11,12,18,19,25,26;`,
};

const isWorkingDay = (day: number): boolean => {
    const d = new Date(day);
    const month = (HOLIDAYS[d.getUTCFullYear()] ?? "")
        .replace(/\s/g, "")
        .split(";")
        .find((m) => m.startsWith(`${d.getUTCMonth() + 1}:`));
    if (month) return !month.split(":")[1].split(",").includes(String(d.getUTCDate()));
    return d.getUTCDay() !== 0 && d.getUTCDay() !== 6;
};

export const firstWorkingDay = (year: number): number => {
    let day = Date.UTC(year, 0, 1);
    while (!isWorkingDay(day)) day += DAY_MS;
    return day;
};

export const lastWorkingDay = (year: number): number => {
    let day = Date.UTC(year, 11, 31);
    while (!isWorkingDay(day)) day -= DAY_MS;
    return day;
};

/** The date and hour in India at this moment, whatever time zone the computer is set to. */
export const indiaNow = (now: Date = new Date()) => {
    const ist = new Date(now.getTime() + 330 * 60 * 1000);
    const year = ist.getUTCFullYear();
    return { year, today: Date.UTC(year, ist.getUTCMonth(), ist.getUTCDate()), hour: ist.getUTCHours(), month: ist.getUTCMonth() };
};
