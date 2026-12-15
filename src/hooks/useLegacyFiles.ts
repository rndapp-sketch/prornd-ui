import { useFrappeGetCall } from "frappe-react-sdk";
import type { LegacyFile } from "@/components/LegacyWorkbookViewer";

export type { LegacyFile };

/** Shape of `rndopsapp.legacy.api.get_legacy_files`. */
export interface LegacyMapping {
    // "pdf": no migration mapping, just the PI's legacy Professional Development Fund
    // workbooks, matched on the PDF project's employee id. Absent from older backends.
    kind?: "project" | "pdf";
    source_system: string;
    old_project_number: string;
    old_project_title: string;
    old_pi_name: string;
    // Not returned by rndopsapp.legacy.api yet; shown next to the name once it is.
    old_pi_email?: string;
    old_status: string;
    match_method?: string;
    last_imported_on?: string;
}

export interface LegacyFilesResponse {
    has_mapping: boolean;
    mapping?: LegacyMapping;
    files: LegacyFile[];
}

/**
 * The legacy (Proman / R&D OPS) record mapped to one Project Registration.
 *
 * Called both by ProjectDetailsOverview (to decide whether the Legacy Records tab is shown
 * at all) and by LegacyProjectExcel; SWR dedupes the two, so the tab costs no extra request.
 */
export const useLegacyFiles = (docname?: string) =>
    useFrappeGetCall<{ message: LegacyFilesResponse }>(
        "rndopsapp.legacy.api.get_legacy_files",
        { docname },
        docname ? undefined : null,
    );
