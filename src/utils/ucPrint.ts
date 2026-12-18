import ucTemplateRaw from "@/pages/printformat/uc_request_format.html?raw";
import { withFrappeBase } from "@/utils/frappeUrl";
import { buildActivityLog } from "@/utils/loanRequestPrint";
import { ToWords } from "to-words";
import { ucPeriodLabel } from "@/utils/ucPeriod";

const ucTemplate = withFrappeBase(ucTemplateRaw);
const toWords = new ToWords({ localeCode: "en-IN", converterOptions: { ignoreDecimal: false } });

// Fixed attach fields of a UC Request. prev_uc / uc_format predate the
// uc_attachments table and are only set on older requests.
const LEGACY_ATTACH_FIELDS = [
    { field: "prev_uc", label: "Previous UC" },
    { field: "uc_format", label: "UC Format" },
];
const OFFICE_ATTACH_FIELDS = [
    { field: "staff_prepared_uc", label: "UC Prepared by R&D Office" },
    { field: "registrar_signed_uc", label: "Signed UC (Returned Offline)" },
];

const hasFile = (v: unknown): v is string => typeof v === "string" && !!v.trim();

/** Every document of a UC Request, in print order (applicant's, then R&D Office's). */
export const getUcAttachments = (data: Record<string, any>) => [
    ...LEGACY_ATTACH_FIELDS.filter(({ field }) => hasFile(data[field])).map(({ field, label }) => ({ label, url: data[field] as string })),
    ...((data.uc_attachments || []) as any[])
        .filter((row) => hasFile(row.attachment))
        .map((row) => ({
            label: [row.document_type || "Document", row.description].filter(Boolean).join(" — "),
            url: row.attachment as string,
        })),
    // The filled UC documents (M3). Once their combined PDF is the "UC Prepared by R&D
    // Office" file it already holds every document, so they are not added twice.
    ...(hasFile(data.staff_prepared_uc) && /\/combined\//.test(data.staff_prepared_uc)
        ? []
        : ((data.uc_documents || []) as any[])
            .filter((row) => hasFile(row.filled_pdf) && row.purpose !== "CA Request")
            .map((row) => ({ label: `Filled: ${row.document_title}`, url: row.filled_pdf as string }))),
    ...OFFICE_ATTACH_FIELDS.filter(({ field }) => hasFile(data[field])).map(({ field, label }) => ({
        label: field === "staff_prepared_uc" && /\/combined\//.test(data[field]) ? "UC Documents (filled, all)" : label,
        url: data[field] as string,
    })),
];

/** The papers for the CA (Audited UC): the letter first, then the form and the documents. */
export const getCaPacket = (data: Record<string, any>) => {
    const row = ((data.uc_documents || []) as any[]).find((r) => r.purpose === "CA Request");
    const letter = row ? (row.fill_status === "Verified" ? row.filled_pdf : null) : data.ca_request_letter;
    return [
        ...(hasFile(letter) ? [{ label: "Letter to the CA", url: letter, first: true }] : []),
        ...getUcAttachments(data),
    ];
};

const esc = (v: any) =>
    String(v ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);

const orDash = (v: any) => (v ? esc(v) : "-");

const fmtDate = (v: any) =>
    v ? new Date(v).toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" }) : "-";

const fmtDateTime = (v: any) =>
    v
        ? new Date(v).toLocaleString("en-IN", {
              day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit", hour12: true,
          })
        : "-";

const fmtRupee = (v: any) =>
    `₹ ${(Number(v) || 0).toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

const amountInWords = (v: any) => {
    const n = Number(v);
    if (!n) return "-";
    try { return toWords.convert(n); } catch { return "-"; }
};

function buildDocumentsTable(data: Record<string, any>): string {
    const docs = getUcAttachments(data);
    const rows = docs.length
        ? docs.map((d, idx) => `
        <tr>
            <td style="text-align:center;">${idx + 1}</td>
            <td>${esc(d.label)}</td>
            <td>${esc(decodeURIComponent(d.url.split("/").pop() || ""))}</td>
        </tr>`).join("")
        : `<tr><td colspan="3" style="text-align:center;color:#888;font-style:italic;">No documents uploaded.</td></tr>`;

    return `
    <table class="breakup-table">
        <thead>
            <tr>
                <th style="width:6%;">#</th>
                <th style="width:40%;">Document</th>
                <th>File</th>
            </tr>
        </thead>
        <tbody>${rows}</tbody>
    </table>`;
}

/** Audited UC: each approval and offline step that has happened, one row each. */
function auditedRows(data: Record<string, any>): string {
    const rounds = (data.ca_rounds || []) as any[];
    const last = rounds[rounds.length - 1];
    const rows: [string, string, string, string][] = [];
    if (data.hos_approved_on) rows.push(["Audit approved by HoS", orDash(data.hos_approved_by), "On", fmtDateTime(data.hos_approved_on)]);
    if (data.dean_approved_on) rows.push(["Audit approved by Dean", orDash(data.dean_approved_by), "On", fmtDateTime(data.dean_approved_on)]);
    if (last) rows.push(["First sent to CA", fmtDate(rounds[0].sent_on), "CA rounds", String(rounds.length)]);
    if (last?.signed_on) rows.push(["Signed copy from CA", fmtDate(last.signed_on), "", ""]);
    if (data.hos_final_on) rows.push(["Final approval by HoS", orDash(data.hos_final_by), "On", fmtDateTime(data.hos_final_on)]);
    if (data.hos_printed_on) rows.push(["Sent to Registrar", fmtDate(data.hos_printed_on), "Received back", data.registrar_received_on ? fmtDate(data.registrar_received_on) : "Awaited"]);
    if (data.dean_final_on) rows.push(["Final approval by Dean", orDash(data.dean_final_by), "On", fmtDateTime(data.dean_final_on)]);
    return rows.map(([a, b, c, d]) => `<tr><td class="label">${a}</td><td>${b}</td><td class="label">${c}</td><td>${d}</td></tr>`).join("");
}

/** Print HTML for a UC Request. `activityEl` is the hidden ActivityLog container. */
export function generateUcHtml(
    data: Record<string, any>,
    resolvedDeptName = "",
    activityEl: HTMLElement | null = null,
): string {
    const { html: activityHtml, count: activityCount } = buildActivityLog(activityEl);

    const commentsSection = data.uc_comment_if_any
        ? `<div class="section-title">Comments</div><div class="remarks">${esc(data.uc_comment_if_any)}</div>`
        : "";

    // Registrar and Dean: shown once the UC has been sent out
    const registrarRow = data.uc_type === "Audited UC" ? auditedRows(data) : data.hos_printed_on
        ? `<tr>
                <td class="label">Sent to Registrar On</td>
                <td>${fmtDateTime(data.hos_printed_on)}</td>
                ${data.registrar_received_on
                    ? `<td class="label">Received Back</td><td>${fmtDate(data.registrar_received_on)}</td>`
                    : `<td class="label">Signed Copy</td><td>${data.registrar_signed_uc ? "Received" : "Awaited"}</td>`}
           </tr>${data.dean_final_on ? `<tr>
                <td class="label">Approved by Dean</td><td>${orDash(data.dean_final_by)}</td>
                <td class="label">On</td><td>${fmtDateTime(data.dean_final_on)}</td>
           </tr>` : ""}`
        : "";

    const currentTime = new Date().toLocaleString("en-IN", {
        day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit", hour12: true,
    });

    return ucTemplate
        .replace(/\{\{DOC_REF\}\}/g,          esc(data.name))
        .replace("{{WORKFLOW_STATE}}",         esc(data.workflow_state || "Draft"))
        .replace("{{DATE}}",                   fmtDate(data.creation))
        .replace("{{PROJECT_NUMBER}}",         orDash(data.project_no))
        .replace("{{PROJECT_TITLE}}",          orDash(data.project_title))
        .replace("{{PI_NAME}}",                orDash(data.principal_investigator_name))
        .replace("{{PI_WEBMAIL}}",             orDash(data.pi_webmail))
        .replace("{{DEPARTMENT}}",             orDash(resolvedDeptName || data.implementation_department))
        .replace("{{FUNDING_AGENCY}}",         orDash(data.funding_agency_name))
        .replace("{{SCHEME}}",                 orDash(data.funding_agency_scheme))
        .replace("{{SANCTION_LETTER_NO}}",     orDash(data.sanctioned_letter_no))
        .replace("{{SANCTION_LETTER_DATE}}",   fmtDate(data.sanctioned_letter_date))
        .replace("{{START_DATE}}",             fmtDate(data.prj_start_date))
        .replace("{{END_DATE}}",               fmtDate(data.prj_end_date))
        .replace("{{APPLICANT_NAME}}",         orDash(data.pi_name || data.principal_investigator_name))
        .replace("{{UC_TYPE}}",                orDash(data.uc_type))
        .replace("{{UC_PERIOD}}",              orDash(ucPeriodLabel(data)))
        .replace("{{SANCTION_AMOUNT}}",        fmtRupee(data.total_sanction_amount))
        .replace("{{AMOUNT_IN_WORDS}}",        amountInWords(data.total_sanction_amount))
        .replace("{{DOCUMENTS_TABLE}}",        buildDocumentsTable(data))
        .replace("{{COMMENTS_SECTION}}",       commentsSection)
        .replace("{{PI_VERIFIED_BY}}",         orDash(data.pi_verified_by))
        .replace("{{PI_VERIFIED_ON}}",         fmtDateTime(data.pi_verified_on))
        .replace("{{REGISTRAR_ROW}}",          registrarRow)
        .replace("{{ACTIVITY_COUNT}}",         String(activityCount))
        .replace("{{ACTIVITY_LOG_SECTION}}",   activityHtml)
        .replace("{{CURRENT_TIME}}",           currentTime);
}
