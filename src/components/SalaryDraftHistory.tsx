import React, { useEffect, useState } from "react";
import { History, Loader2 } from "lucide-react";

interface Save { by: string; at: string }
interface DraftHistory { saves: Save[]; last?: Save }

interface Props {
    baseUrl: string;
    /** "2026-12" */
    monthKey: string;
    category: "Research" | "Consultancy";
    /** Changes after every save, so the list reloads. */
    refreshKey?: string;
}

const formatWhen = (value: string) =>
    new Date(value.replace(" ", "T")).toLocaleString("en-IN", { day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" });

/** Who saved the month's salary draft, and when, for one category. */
const SalaryDraftHistory: React.FC<Props> = ({ baseUrl, monthKey, category, refreshKey }) => {
    const [state, setState] = useState<DraftHistory | "loading" | "error">("loading");

    useEffect(() => {
        let cancelled = false;
        setState("loading");
        (async () => {
            try {
                // Frappe returns the document together with its change log (needs "Track Changes" on the doctype).
                const res = await fetch(`${baseUrl}/api/method/frappe.desk.form.load.getdoc?doctype=Salary%20Draft&name=${monthKey}`, { credentials: "include", headers: { Accept: "application/json" } });
                if (res.status === 404) { // nothing saved for this month yet
                    if (!cancelled) setState({ saves: [] });
                    return;
                }
                if (!res.ok) throw new Error(`HTTP ${res.status}`);
                const body = await res.json();
                const field = `${category.toLowerCase()}_draft_data`;
                const saves: Save[] = (body?.docinfo?.versions ?? [])
                    .filter((v: any) => JSON.parse(v.data || "{}").changed?.some((c: any[]) => c[0] === field))
                    .map((v: any) => ({ by: v.owner, at: v.creation }))
                    .sort((a: Save, b: Save) => b.at.localeCompare(a.at));
                const doc = body?.docs?.[0];
                if (!cancelled) setState({ saves, last: doc?.modified ? { by: doc.modified_by, at: doc.modified } : undefined });
            } catch {
                if (!cancelled) setState("error");
            }
        })();
        return () => { cancelled = true; };
    }, [baseUrl, monthKey, category, refreshKey]);

    if (state === "loading") {
        return <div className="py-16 text-center"><Loader2 className="mx-auto h-8 w-8 animate-spin text-[#4A6CF7]" /></div>;
    }
    if (state === "error") {
        return <p className="py-16 text-center text-sm font-bold text-red-600">Could not load the save history.</p>;
    }

    // Without a change log only the document's last save is known, which covers both categories.
    const perCategory = state.saves.length > 0;
    const rows = perCategory ? state.saves : state.last ? [state.last] : [];

    if (rows.length === 0) {
        return (
            <div className="py-16 text-center">
                <History className="mx-auto mb-3 h-10 w-10 text-zinc-300 dark:text-zinc-600" />
                <p className="text-sm text-zinc-500">Nothing has been saved for this month yet.</p>
            </div>
        );
    }

    return (
        <div>
            {!perCategory && (
                <p className="border-b border-amber-200 bg-amber-50 px-4 py-2 text-xs font-medium text-amber-700 dark:border-amber-900/40 dark:bg-amber-950/20 dark:text-amber-400">
                    No {category.toLowerCase()} change log found. Showing the last save of this month's draft, which may be from either category.
                </p>
            )}
            <table className="w-full border-collapse text-left text-sm">
                <thead className="bg-[#E6EBD8] text-[10px] font-extrabold uppercase tracking-wider text-[#4A5A28] dark:bg-[#2A3320] dark:text-[#C5D2A3]">
                    <tr>
                        <th className="w-12 px-4 py-2">#</th>
                        <th className="px-4 py-2">Saved by</th>
                        <th className="px-4 py-2">Saved on</th>
                    </tr>
                </thead>
                <tbody>
                    {rows.map((save, i) => (
                        <tr key={`${save.at}-${i}`} className="border-b border-zinc-100 dark:border-zinc-800">
                            <td className="px-4 py-2 text-xs text-zinc-400">{i + 1}</td>
                            <td className="px-4 py-2 font-semibold text-zinc-800 dark:text-zinc-200">
                                {save.by}
                                {i === 0 && <span className="ml-2 rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] font-bold text-emerald-700 dark:bg-emerald-900/30 dark:text-emerald-300">Last save</span>}
                            </td>
                            <td className="px-4 py-2 tabular-nums text-zinc-600 dark:text-zinc-400">{formatWhen(save.at)}</td>
                        </tr>
                    ))}
                </tbody>
            </table>
        </div>
    );
};

export default SalaryDraftHistory;
