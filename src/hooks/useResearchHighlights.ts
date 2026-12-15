import { useCallback, useMemo } from "react";
import { useFrappeGetCall } from "frappe-react-sdk";
import { researchHighlightAPI } from "@/services/apiService";

export interface ResearchHighlight {
    name: string;
    project_no?: string;
    project_number?: string;
    project_title?: string;
    title?: string;
    select_color_to_highlight?: string;
    project_category?: string;
    description?: string;
}

export const DEFAULT_HIGHLIGHT_COLOR = "#28a745";

export const normalizeProjectNo = (v?: string | null) => String(v || "").trim().toUpperCase();

export const highlightProjectNo = (h: ResearchHighlight) => String(h.project_no || h.project_number || "").trim();

/** All highlight records, plus a lookup by project number. */
export function useResearchHighlights() {
    const { data, error, isLoading, mutate } = useFrappeGetCall<{ message: ResearchHighlight[] | { data?: ResearchHighlight[]; status?: string; message?: string } }>(
        researchHighlightAPI.list,
        undefined,
        "research-highlights",
    );

    const highlights = useMemo<ResearchHighlight[]>(() => {
        const msg = data?.message;
        if (Array.isArray(msg)) return msg;
        return Array.isArray(msg?.data) ? msg.data : [];
    }, [data]);

    const byProjectNo = useMemo(() => {
        const map: Record<string, ResearchHighlight> = {};
        highlights.forEach(h => {
            const no = normalizeProjectNo(highlightProjectNo(h));
            if (no) map[no] = { ...h, select_color_to_highlight: h.select_color_to_highlight || DEFAULT_HIGHLIGHT_COLOR };
        });
        return map;
    }, [highlights]);

    const highlightOf = useCallback((projectNo?: string | null): ResearchHighlight | undefined =>
        byProjectNo[normalizeProjectNo(projectNo)], [byProjectNo]);

    return { highlights, highlightOf, error, isLoading, mutate };
}
