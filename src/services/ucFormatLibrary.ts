/**
 * UC Format Library — shared types and helpers for the library page and the
 * "Documents to fill" card on a UC Request. Server: rndopsapp/uc_format_library.py.
 */

import { cn } from '@/lib/utils';
import { getFileUrl } from '@/utils/fileUtils';

export type UCFormatStatus = 'File only' | 'Ready' | 'Retired';
export type UCFormatKind = 'Word' | 'Excel' | 'PDF';

export interface UCFormat {
    name: string;
    title: string;
    agency: string;
    scheme: string | null;
    document_type: string;
    payment_mode: 'Any' | 'TSA' | 'RTGS';
    status: UCFormatStatus;
    format_kind: UCFormatKind;
    original_file_name: string;
    file_url: string;
    working_file_url: string | null;
    conversion_note: string | null;
    file_size: number;
    version: number;
    previous_version: string | null;
    superseded_by: string | null;
    source_link: string | null;
    notes: string | null;
    used_count: number;
    last_used_on: string | null;
    modified: string;
    owner: string;
}

export interface UCFilledDocumentRow {
    name: string;
    document_title: string;
    /** "CA Request": the letter asking the CA to audit (Audited UC), not part of the UC. */
    purpose?: 'UC' | 'CA Request' | null;
    source: 'Library' | 'PI Upload' | 'Staff Upload';
    uc_format_template: string | null;
    format_version: number | null;
    format_kind: UCFormatKind | null;
    source_file: string | null;
    fill_status: 'Not started' | 'In progress' | 'Verified';
    verified_by?: string | null;
    verified_on?: string | null;
    /** Latest verified copy's files (M3) */
    filled_file?: string | null;
    filled_pdf?: string | null;
    /** JSON VerifiedCopy[] */
    verified_copies?: string | null;
    idx?: number;
    /** JSON (utils/ucFill/types): DocMapping, FilledValues, HeadMapping */
    field_mapping?: string | null;
    filled_values?: string | null;
    head_mapping?: string | null;
}

/** One verified copy of a document (Copy 1, Copy 2, … after each Put Back). */
export interface VerifiedCopy {
    copy: number;
    on: string;
    by: string;
    pdf: string;
    file: string | null;
    values: Record<string, { value: string }>;
}

/** Fields whose value differs between two sets of values. */
export const changedFieldIds = (a: Record<string, { value: string }> = {}, b: Record<string, { value: string }> = {}) =>
    new Set([...Object.keys(a), ...Object.keys(b)].filter((id) => (a[id]?.value ?? '') !== (b[id]?.value ?? '')));

/** The UC Request fields the "Documents to fill" card reads. */
export interface UCRequestDocLike {
    name: string;
    funding_agency_name?: string | null;
    uc_format?: string | null;
    uc_attachments?: { document_type?: string; description?: string; attachment?: string }[];
    uc_documents?: UCFilledDocumentRow[];
}

/** The letter that asks the CA to audit an Audited UC. */
export const CA_REQUEST_DOCUMENT_TYPE = 'CA Audit Request';

export const UC_FORMAT_DOCUMENT_TYPES = [
    'UC',
    'UC - Recurring',
    'UC - Non-Recurring',
    'Statement of Expenditure',
    CA_REQUEST_DOCUMENT_TYPE,
    'Other',
] as const;

export const UC_FORMAT_PAYMENT_MODES = ['Any', 'TSA', 'RTGS'] as const;

export const ACCEPTED_FORMAT_FILES = '.docx,.doc,.xlsx,.xls,.pdf';

export interface UCFormatDetails {
    title: string;
    agency: string;
    scheme: string;
    document_type: string;
    payment_mode: string;
    source_link: string;
    notes: string;
}

export const emptyDetails = (title = '', agency = ''): UCFormatDetails => ({
    title, agency, scheme: '', document_type: 'UC', payment_mode: 'Any', source_link: '', notes: '',
});

export const detailsOf = (f: UCFormat): UCFormatDetails => ({
    title: f.title,
    agency: f.agency,
    scheme: f.scheme || '',
    document_type: f.document_type,
    payment_mode: f.payment_mode,
    source_link: f.source_link || '',
    notes: f.notes || '',
});

/** A best guess of the document type from a file name; Staff confirms it. */
export const guessDocumentType = (fileName: string): string => {
    const low = fileName.toLowerCase().replace(/[\s_]+/g, ' ');
    const uc = /utili[sz]ation|\buc\b/.test(low);
    const soe = /statement of (expenditure|accounts)|\bsoe\b/.test(low);
    if (/\baudit(ed)?\b|chartered accountant/.test(low)) return CA_REQUEST_DOCUMENT_TYPE;
    if (uc && soe) return 'UC';
    if (soe) return 'Statement of Expenditure';
    if (/non[ -]?recurring|\bnr\b/.test(low)) return 'UC - Non-Recurring';
    if (/\brecurring\b|\br\b/.test(low)) return 'UC - Recurring';
    if (uc) return 'UC';
    return 'Other';
};

export const fileTitle = (fileName: string) =>
    fileName.replace(/\.[^.]+$/, '').replace(/_/g, ' ').replace(/\s+/g, ' ').trim();

// SERB became ANRF: formats filed under either name belong to both
const AGENCY_ALIASES: Record<string, string[]> = { SERB: ['ANRF'], ANRF: ['SERB'] };

/**
 * Whether a library format's agency matches the project's funding agency, e.g. "SERB"
 * against "ANRF - (Anusandhan National Research Foundation)" or "DBT - Department of
 * Biotechnology". Compared as whole words, case-insensitively.
 */
export const agencyMatches = (formatAgency: string, projectAgency?: string | null): boolean => {
    if (!formatAgency || !projectAgency) return false;
    const words = new Set(projectAgency.toUpperCase().split(/[^A-Z0-9]+/).filter(Boolean));
    const wanted = formatAgency.toUpperCase();
    return [wanted, ...(AGENCY_ALIASES[wanted] || [])].some((a) => words.has(a));
};

export const formatBytes = (n: number) =>
    n >= 1024 * 1024 ? `${(n / (1024 * 1024)).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1024))} KB`;

// Button styles shared by the library page and the UC Request card
export const btn = 'inline-flex items-center gap-2 px-3 py-2 rounded-lg text-sm font-semibold transition-colors disabled:opacity-50';
export const primaryBtn = cn(btn, 'bg-[#D97757] text-white hover:bg-[#c66a4e]');
export const ghostBtn = cn(btn, 'border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-zinc-700 dark:text-zinc-300 hover:bg-zinc-50 dark:hover:bg-zinc-800');
export const iconBtn = 'p-1.5 rounded-md text-zinc-500 hover:text-[#D97757] hover:bg-[#D97757]/10 disabled:opacity-40 disabled:hover:bg-transparent';

export const downloadUrl = (url?: string | null) => (url ? `${getFileUrl(url)}&download=1` : '');
