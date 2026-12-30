import { useEffect, useRef, useState } from "react";
import {
    addMonths, eachDayOfInterval, endOfMonth, endOfWeek, format, isSameDay, isSameMonth,
    startOfMonth, startOfWeek, subMonths,
} from "date-fns";
import { useFrappeGetDoc, useFrappeGetDocList } from "frappe-react-sdk";
import { CalendarDays, ChevronLeft, ChevronRight } from "lucide-react";
import { cn } from "@/lib/utils";
import { staticHolidaysOf } from "@/constants/holidays";

const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

const iconButton =
    "h-8 w-8 flex items-center justify-center text-[#71717A] hover:text-[#D97757] hover:bg-[#D97757]/10 dark:text-[#71717A] dark:hover:text-[#E88B6A] dark:hover:bg-[#D97757]/10 transition-all rounded-lg border border-transparent hover:border-[#D97757]/20";

const days_inMonth = (holidays: Map<string, string>, month: Date) =>
    [...holidays.entries()].filter(([d]) => d.startsWith(format(month, "yyyy-MM"))).sort(([a], [b]) => a.localeCompare(b));

type HolidayRow = { holiday_date: string; description?: string; weekly_off?: 0 | 1 };

/**
 * Holidays of the Frappe Holiday List that covers the month being viewed (date -> description).
 * Weekly offs inside the list are skipped: only named holidays are marked. Nothing is fetched until
 * the calendar is open, and a user without read access to Holiday List still sees the built-in list (src/constants/holidays.ts).
 */
function useHolidays(month: Date, enabled: boolean): Map<string, string> {
    const first = format(startOfMonth(month), "yyyy-MM-dd");
    const last = format(endOfMonth(month), "yyyy-MM-dd");
    const { data: lists } = useFrappeGetDocList<{ name: string }>(
        "Holiday List",
        {
            fields: ["name"],
            filters: [["from_date", "<=", last], ["to_date", ">=", first]],
            orderBy: { field: "modified", order: "desc" },
            limit: 1,
        },
        enabled ? undefined : null,
    );
    const listName = lists?.[0]?.name;
    const { data: doc } = useFrappeGetDoc<{ holidays?: HolidayRow[] }>("Holiday List", listName ?? "", listName ? undefined : null);
    const map = staticHolidaysOf(month.getFullYear());
    (doc?.holidays ?? []).forEach(h => { if (!h.weekly_off) map.set(h.holiday_date, h.description || "Holiday"); });
    return map;
}

/** Header calendar for every signed-in user: today highlighted, month navigation, click a day to select it. */
export function HeaderCalendar() {
    const [open, setOpen] = useState(false);
    const [month, setMonth] = useState(() => new Date());
    const [selected, setSelected] = useState<Date | null>(null);
    const [tab, setTab] = useState<"calendar" | "holidays">("calendar");
    const rootRef = useRef<HTMLDivElement>(null);

    useEffect(() => {
        if (!open) return;
        const onPointerDown = (e: PointerEvent) => {
            if (!rootRef.current?.contains(e.target as Node)) setOpen(false);
        };
        const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") setOpen(false); };
        document.addEventListener("pointerdown", onPointerDown);
        document.addEventListener("keydown", onKey);
        return () => {
            document.removeEventListener("pointerdown", onPointerDown);
            document.removeEventListener("keydown", onKey);
        };
    }, [open]);

    const today = new Date();
    const holidays = useHolidays(month, open);
    const monthHolidays = days_inMonth(holidays, month);
    const year = month.getFullYear();
    const yearHolidays = [...holidays.entries()].filter(([d]) => d.startsWith(`${year}-`)).sort(([a], [b]) => a.localeCompare(b));
    const todayKey = format(today, "yyyy-MM-dd");
    const days = eachDayOfInterval({ start: startOfWeek(startOfMonth(month)), end: endOfWeek(endOfMonth(month)) });

    const toggle = () => {
        if (!open) { setMonth(new Date()); setSelected(null); setTab("calendar"); }
        setOpen(o => !o);
    };

    return (
        <div ref={rootRef} className="relative">
            <button type="button" onClick={toggle} className={iconButton} title="Calendar" aria-label="Calendar" aria-expanded={open}>
                <CalendarDays className="h-4 w-4" />
            </button>

            {open && (
                <div
                    role="dialog"
                    aria-label="Calendar"
                    className="absolute right-0 top-10 z-50 w-72 rounded-xl border border-[#E4E4E7] bg-white p-3 shadow-xl dark:border-[#3F3F46] dark:bg-[#27272A]"
                >
                    <div role="tablist" className="mb-3 grid grid-cols-2 gap-1 rounded-lg bg-[#F4F4F5] p-1 text-xs font-bold dark:bg-[#18181B]">
                        {([["calendar", "Calendar"], ["holidays", "Holidays"]] as const).map(([key, label]) => (
                            <button
                                key={key}
                                type="button"
                                role="tab"
                                aria-selected={tab === key}
                                onClick={() => setTab(key)}
                                className={cn(
                                    "rounded-md py-1.5 transition-colors",
                                    tab === key ? "bg-white text-[#D97757] shadow-sm dark:bg-[#27272A]" : "text-[#71717A] hover:text-[#3F3F46] dark:hover:text-[#E4E4E7]",
                                )}
                            >
                                {label}
                            </button>
                        ))}
                    </div>

                    {tab === "holidays" ? (
                        <div>
                            <div className="mb-2 flex items-center justify-between">
                                <button type="button" onClick={() => setMonth(m => subMonths(m, 12))} aria-label="Previous year" className={iconButton}>
                                    <ChevronLeft className="h-4 w-4" />
                                </button>
                                <span className="text-sm font-bold text-[#3F3F46] dark:text-[#E4E4E7]">Holidays {year}</span>
                                <button type="button" onClick={() => setMonth(m => addMonths(m, 12))} aria-label="Next year" className={iconButton}>
                                    <ChevronRight className="h-4 w-4" />
                                </button>
                            </div>
                            {yearHolidays.length === 0 ? (
                                <p className="py-6 text-center text-xs text-[#71717A] dark:text-[#A1A1AA]">No holidays listed for {year}.</p>
                            ) : (
                                <ul className="max-h-80 divide-y divide-[#E4E4E7] overflow-y-auto dark:divide-[#3F3F46]">
                                    {yearHolidays.map(([date, name]) => (
                                        <li key={date} className={cn("flex items-start gap-2 py-1.5 text-xs", date < todayKey && "opacity-50")}>
                                            <span className="w-16 shrink-0">
                                                <span className="block font-bold text-red-600 dark:text-red-400">{format(new Date(`${date}T00:00:00`), "d MMM")}</span>
                                                <span className="block text-[10px] text-[#A1A1AA]">{format(new Date(`${date}T00:00:00`), "EEEE")}</span>
                                            </span>
                                            <span className="min-w-0 flex-1 text-[#3F3F46] dark:text-[#E4E4E7]">{name}</span>
                                        </li>
                                    ))}
                                </ul>
                            )}
                        </div>
                    ) : (<>
                    <div className="mb-2 flex items-center justify-between">
                        <button type="button" onClick={() => setMonth(m => subMonths(m, 1))} aria-label="Previous month" className={iconButton}>
                            <ChevronLeft className="h-4 w-4" />
                        </button>
                        <span className="text-sm font-bold text-[#3F3F46] dark:text-[#E4E4E7]">{format(month, "MMMM yyyy")}</span>
                        <button type="button" onClick={() => setMonth(m => addMonths(m, 1))} aria-label="Next month" className={iconButton}>
                            <ChevronRight className="h-4 w-4" />
                        </button>
                    </div>

                    <div className="grid grid-cols-7 text-center text-[10px] font-bold uppercase text-[#A1A1AA]">
                        {WEEKDAYS.map((d, i) => <span key={d} className={cn("py-1", i === 0 && "text-red-500 dark:text-red-400")}>{d}</span>)}
                    </div>
                    <div className="grid grid-cols-7 gap-y-0.5 text-center">
                        {days.map(day => {
                            const isToday = isSameDay(day, today);
                            const isSelected = !!selected && isSameDay(day, selected);
                            const holiday = holidays.get(format(day, "yyyy-MM-dd"));
                            const isSunday = day.getDay() === 0;
                            return (
                                <button
                                    key={day.toISOString()}
                                    type="button"
                                    onClick={() => setSelected(day)}
                                    aria-label={`${format(day, "EEEE, d MMMM yyyy")}${holiday ? `, holiday: ${holiday}` : ""}`}
                                    title={holiday}
                                    aria-current={isToday ? "date" : undefined}
                                    className={cn(
                                        "mx-auto flex h-8 w-8 items-center justify-center rounded-lg text-xs transition-colors",
                                        isSameMonth(day, month) ? "text-[#3F3F46] dark:text-[#E4E4E7]" : "text-[#A1A1AA] dark:text-[#71717A]",
                                        // Sundays: red text only; named holidays also get the red background below
                                        isSunday && (isSameMonth(day, month) ? "font-semibold !text-red-600 dark:!text-red-400" : "!text-red-300 dark:!text-red-900"),
                                        "hover:bg-[#D97757]/10",
                                        holiday && "bg-red-50 font-bold text-red-600 hover:bg-red-100 dark:bg-red-950/30 dark:text-red-400",
                                        isToday && "font-bold ring-1 ring-[#D97757]",
                                        isSelected && "bg-[#D97757] font-bold text-white hover:bg-[#D97757]",
                                    )}
                                >
                                    {format(day, "d")}
                                </button>
                            );
                        })}
                    </div>

                    {monthHolidays.length > 0 && (
                        <ul className="mt-2 space-y-1 border-t border-[#E4E4E7] pt-2 dark:border-[#3F3F46]">
                            {monthHolidays.map(([date, name]) => (
                                <li key={date} className="flex items-center gap-2 text-xs">
                                    <span className="h-2 w-2 shrink-0 rounded-full bg-red-500" />
                                    <span className="w-14 shrink-0 font-bold text-red-600 dark:text-red-400">{format(new Date(`${date}T00:00:00`), "d MMM")}</span>
                                    <span className="truncate text-[#3F3F46] dark:text-[#E4E4E7]" title={name}>{name}</span>
                                </li>
                            ))}
                        </ul>
                    )}

                    <div className="mt-2 flex items-center justify-between border-t border-[#E4E4E7] pt-2 text-xs dark:border-[#3F3F46]">
                        <span className="font-medium text-[#71717A] dark:text-[#A1A1AA]">
                            {format(selected ?? today, "EEE, d MMM yyyy")}
                        </span>
                        <button
                            type="button"
                            onClick={() => { setMonth(new Date()); setSelected(new Date()); }}
                            className="rounded-md px-2 py-1 font-bold text-[#D97757] hover:bg-[#D97757]/10"
                        >
                            Today
                        </button>
                    </div>
                    </>)}
                </div>
            )}
        </div>
    );
}
