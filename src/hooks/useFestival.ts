import { useEffect, useState } from "react";
import { getFestival, type Festival } from "@/lib/festivals";
import { startFestivalConfig, subscribeFestivalConfig } from "@/lib/festivalConfig";

/** The festival the app is dressed up for today, or null. Re-checked so a tab left open changes with the date. */
export function useFestival(): Festival | null {
    const [festival, setFestival] = useState(() => getFestival());

    useEffect(() => {
        const check = () => {
            const next = getFestival();
            setFestival((prev) => (JSON.stringify(prev) === JSON.stringify(next) ? prev : next));
        };
        startFestivalConfig();
        const unsubscribe = subscribeFestivalConfig(check);
        check();
        const timer = setInterval(check, 15000);
        document.addEventListener("visibilitychange", check);
        return () => {
            unsubscribe();
            clearInterval(timer);
            document.removeEventListener("visibilitychange", check);
        };
    }, []);

    return festival;
}
