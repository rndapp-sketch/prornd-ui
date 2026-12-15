/**
 * Audited UC: its stages after the Dean's first approval, and what each action asks for.
 * The other UC types share its Registrar and Dean steps (signatureActionForm).
 * The CA and the Registrar do not log in; Staff (or the PI, for the CA) records what was
 * sent and what came back. Server: doctype/uc_request/audited_uc.py.
 */

export const AUDITED_UC = 'Audited UC';

export const CA_DISPATCH = 'Pending CA Audit Dispatch';
export const CA_OUT = 'Sent to CA (Offline)';
export const CA_CHECK = 'Pending CA Copy Check';
export const CA_PI_CHECK = 'Pending PI Check of CA Copy';
export const CA_SIGN = 'Sent to CA for Signature (Offline)';
export const HOS_FINAL = 'Pending HoS Final Approval';
export const REGISTRAR_OUT = 'Sent to Registrar (Offline)';
export const DEAN_FINAL = 'Pending Dean Final Approval';
/** An Audited UC's first approval by the Dean; the only one, after the Registrar, for the other types. */
export const DEAN_APPROVAL = 'Pending Dean Approval';

/** Stages repeated in every round with the CA. */
export const CA_ROUND_STAGES = [CA_OUT, CA_CHECK, CA_PI_CHECK];
/** Stages whose papers are with someone who does not log in. */
export const AUDITED_OFFLINE = [CA_OUT, CA_SIGN, REGISTRAR_OUT];

export const AUDITED_STAGES = [
    'Draft', 'Pending Staff Review', 'Pending HoS Approval', DEAN_APPROVAL, CA_DISPATCH,
    CA_OUT, CA_CHECK, CA_PI_CHECK, CA_SIGN, HOS_FINAL, REGISTRAR_OUT, DEAN_FINAL,
    'Pending Send Notification', 'Completed',
];

export interface CaRound {
    name: string;
    round_no: number;
    sent_on?: string | null;
    sent_by?: string | null;
    received_on?: string | null;
    received_by?: string | null;
    ca_copy?: string | null;
    result?: 'With CA' | 'Being checked' | 'Returned to Staff' | 'Returned to CA' | 'Finalized' | 'Signed' | null;
    result_by?: string | null;
    result_on?: string | null;
    return_reason?: string | null;
    return_file?: string | null;
    signed_on?: string | null;
    signed_by?: string | null;
    signed_copy?: string | null;
}

export interface ActionForm {
    note: string;
    /** Label of the date asked for (defaults to today). */
    date?: string;
    file?: { label: string; required: boolean };
    reason: 'required' | 'optional';
}

const CORRECTION_FILE = { label: 'Marked-up file (optional)', required: false };
const FINAL_RETURN = 'The PI must verify the UC again before it comes back for final approval.';

/** What an Audited UC action asks for, or undefined when a comment is enough. */
export const auditedActionForm = (action: string, state: string, lastRound?: CaRound): ActionForm | undefined => {
    switch (action) {
        case 'Send to CA':
            return { note: 'Confirm that the request letter and papers have been sent to the CA.', date: 'Sent on', reason: 'optional' };
        case 'Received from CA':
            return { note: 'Upload the audited UC the CA sent. Staff checks it next, then the PI.', date: 'Received on', file: { label: 'Audited UC from the CA', required: true }, reason: 'optional' };
        case 'Forward to PI':
            return { note: 'The PI is emailed to check this copy.', reason: 'optional' };
        case 'Return to CA':
            return { note: 'Tell the CA what to correct. Pragati records it as a new round but does not contact the CA.', date: 'Sent on', file: CORRECTION_FILE, reason: 'required' };
        case 'Verify & Finalize':
            return { note: 'By confirming, you verify that this audited UC is correct and final. It then goes to the CA for signature.', reason: 'optional' };
        case 'Signed Copy Received from CA':
            return {
                note: lastRound?.signed_copy
                    ? 'The CA has already signed this copy. Upload a new one only if it was signed again.'
                    : 'Upload the copy signed by the CA. It goes to the HoS next.',
                date: 'Received on',
                file: { label: lastRound?.signed_copy ? 'New signed copy (optional)' : 'Copy signed by the CA', required: !lastRound?.signed_copy },
                reason: 'optional',
            };
        case 'Print & Send to Registrar':
            return { note: 'Confirm your final approval, and that the UC is being printed and sent to the Registrar. The print preview opens next.', reason: 'optional' };
        case 'Received from Registrar':
            return { note: 'Confirm that the UC is back from the Registrar. It goes to the Dean for final approval.', date: 'Received on', reason: 'optional' };
        case 'Return to Staff':
            return { note: state === CA_PI_CHECK ? 'Say what is wrong. Staff can answer, or send it to the CA.' : `Say what is wrong. ${FINAL_RETURN}`, file: CORRECTION_FILE, reason: 'required' };
        case 'Returned with Query':
            return { note: `Enter the Registrar's query. ${FINAL_RETURN}`, file: CORRECTION_FILE, reason: 'required' };
        case 'Approve':
            return state === DEAN_FINAL ? { note: 'Confirm your final approval of the audited UC.', reason: 'optional' } : undefined;
        default:
            return undefined;
    }
};

/** The Registrar and Dean steps of a Revised, Intermediate or Final UC; undefined for its other actions. */
export const signatureActionForm = (action: string, state: string): ActionForm | undefined => {
    const back = 'It goes back to Staff for correction, and the PI and the HoS must approve it again.';
    switch (action) {
        case 'Received from Registrar':
            return { note: 'Confirm that the UC is back from the Registrar. It goes to the Dean for approval.', date: 'Received on', reason: 'optional' };
        case 'Returned with Query':
            return { note: `Enter the Registrar's query. ${back}`, reason: 'required' };
        case 'Return to Staff':
            return { note: `Say what is wrong. ${back}`, reason: 'required' };
        case 'Approve':
            return state === DEAN_APPROVAL ? { note: 'Confirm your approval of the UC. Staff then uploads the signed copy and notifies the applicant.', reason: 'optional' } : undefined;
        default:
            return undefined;
    }
};

export const fmtDay = (v?: string | null) =>
    v ? new Date(v).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' }) : '—';

/** "today", "1 day", "6 days" since an ISO date. */
export const daysSince = (v?: string | null): string => {
    if (!v) return '';
    const [y, m, d] = v.slice(0, 10).split('-').map(Number);
    const now = new Date();
    const n = Math.round((Date.UTC(now.getFullYear(), now.getMonth(), now.getDate()) - Date.UTC(y, m - 1, d)) / 86400000);
    return n <= 0 ? 'today' : `${n} day${n === 1 ? '' : 's'}`;
};

/** Today as YYYY-MM-DD in local time. */
export const todayIso = () => {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};
