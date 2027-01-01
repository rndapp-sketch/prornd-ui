import { useFrappeGetCall, useFrappeGetDocList } from "frappe-react-sdk";
import { UC_REQUEST_ENABLED } from "@/config/features";
import {
    selectionCommitteeReportAPI, icssAPI, indentGeneralFormAPI, travelAPI,
    disbursalOfHonorariumAPI, ucRequestAPI, topUpFellowshipAPI,
} from "@/services/apiService";

export interface PendingSplit {
    research: number;
    consultancy: number;
    /** Pending, but the project number is missing or is neither Research nor Consultancy */
    others: number;
    total: number;
}

const NONE: PendingSplit = { research: 0, consultancy: 0, others: 0, total: 0 };

type Row = Record<string, any>;
type ListResponse = { message?: { data?: Row[] } };

/** Project number like "2627R-0225-CLEG0985SENT": the letter ending the first segment is the type. */
const typeOf = (projectNo?: string): "research" | "consultancy" | "others" => {
    const prefix = String(projectNo || "").trim().split("-")[0];
    const t = prefix.charAt(prefix.length - 1).toUpperCase();
    return t === "R" ? "research" : t === "C" ? "consultancy" : "others";
};

const split = (projectNos: (string | undefined)[]): PendingSplit => {
    const out = { research: 0, consultancy: 0, others: 0, total: projectNos.length };
    projectNos.forEach(p => { out[typeOf(p)]++; });
    return out;
};

const rowsOf = (d?: ListResponse) => d?.message?.data ?? [];

/**
 * Documents still waiting for a signed PDF, split by project type, for the two upload pages:
 *  - Upload Director PDF: the same six modules as the page, counting only those with no signed PDF yet
 *  - Faculty Admission PDF Upload: Top Up Fellowships with no faculty admission PDF yet
 * Pass enabled = false (anyone but staff, RnD) and nothing is fetched.
 */
export function usePendingPdfUploads(enabled: boolean): { director: PendingSplit; facultyAdmission: PendingSplit } {
    const key = enabled ? undefined : null;
    const { data: scr } = useFrappeGetCall<ListResponse>(selectionCommitteeReportAPI.getPendingDirectorUploads, {}, key);
    const { data: icss } = useFrappeGetCall<ListResponse>(icssAPI.getPendingDirectorUploads, {}, key);
    const { data: igf } = useFrappeGetCall<ListResponse>(indentGeneralFormAPI.getPendingDirectorUploads, {}, key);
    const { data: travel } = useFrappeGetCall<ListResponse>(travelAPI.getPendingDirectorUploads, {}, key);
    const { data: honorarium } = useFrappeGetCall<ListResponse>(disbursalOfHonorariumAPI.getPendingDirectorUploads, {}, key);
    const { data: uc } = useFrappeGetCall<ListResponse>(ucRequestAPI.getPendingDirectorUploads, {}, enabled && UC_REQUEST_ENABLED ? undefined : null);
    const { data: faculty } = useFrappeGetCall<ListResponse>(topUpFellowshipAPI.getPendingFacultyAdmissionUploads, {}, key);

    const facultyPending = rowsOf(faculty).filter(d => !String(d.faculty_admission_pdf || "").trim());
    // The faculty admission list does not carry the project number, so read it from the documents.
    const { data: projectRows } = useFrappeGetDocList<Row>(
        "Top Up Fellowship",
        {
            fields: ["name", "project_no", "project_number", "project_code"],
            filters: [["name", "in", facultyPending.map(d => d.name)]],
            limit: 0,
        },
        enabled && facultyPending.length > 0 ? undefined : null,
    );

    if (!enabled) return { director: NONE, facultyAdmission: NONE };

    const pendingDirector = (rows: Row[], projectNo: (d: Row) => string | undefined) =>
        rows.filter(d => !String(d.director_signed_pdf || "").trim()).map(projectNo);

    const director = split([
        ...pendingDirector(rowsOf(scr), d => d.project_number || d.project_no || d.project_code),
        ...pendingDirector(rowsOf(icss), d => d.project_no || d.project_code || d.project_number),
        ...pendingDirector(rowsOf(igf), d => d.igf_project_code),
        ...pendingDirector(rowsOf(travel), d => d.travel_project_number),
        ...pendingDirector(rowsOf(honorarium), d => d.project_no || d.project_number),
        ...pendingDirector(rowsOf(uc), d => d.project_no),
    ]);

    const byName = new Map((projectRows ?? []).map(r => [r.name, r]));
    const facultyAdmission = split(facultyPending.map(d => {
        const r = byName.get(d.name);
        return d.project_no || d.project_number || r?.project_no || r?.project_number || d.project_code || r?.project_code;
    }));

    return { director, facultyAdmission };
}
