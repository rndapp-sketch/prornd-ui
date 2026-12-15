import React from "react";
import { useFrappeGetCall } from "frappe-react-sdk";
import { leaveModuleAPI } from "@/services/apiService";

interface BalancePayload {
    el: number;
    cl: number;
    emp_id?: string;
    username?: string;
    leave_type?: string;
    days_applied?: number;
    balance_before?: number;
    balance_after?: number;
}

/**
 * The applicant's leave position, shown to every approver in the chain.
 *
 * The deduction happens when the applicant submits, so the stored figure is
 * already the post-application balance. Showing before / applied / after makes
 * the effect of this particular request explicit rather than leaving an
 * approver to work it out.
 */
export const ApplicantLeaveBalance: React.FC<{ docname?: string }> = ({ docname }) => {
    const { data } = useFrappeGetCall<{ message: BalancePayload | null }>(
        leaveModuleAPI.getApplicantBalance,
        { docname },
        docname ? undefined : null,
    );

    const b = data?.message;
    if (!b) return null;

    const type = b.leave_type === "EL" ? "Earned Leave" : "Casual Leave";
    const applied = b.days_applied ?? 0;
    const before = b.balance_before ?? 0;
    const after = b.balance_after ?? 0;

    const Stat = ({ label, value, color }: { label: string; value: React.ReactNode; color: string }) => (
        <div
            className="min-w-[120px] flex-1 rounded-lg border border-[var(--psd-border,#E4E4E7)] border-l-[3px] bg-[var(--psd-bg,#FAFAF9)] px-3 py-2"
            style={{ borderLeftColor: color }}
        >
            <p className="truncate text-[10px] font-bold uppercase tracking-wider text-[var(--psd-body,#52525B)]">{label}</p>
            <p className="text-[20px] font-bold leading-tight tabular-nums text-[var(--psd-heading,#18181B)]">{value}</p>
        </div>
    );

    return (
        <div className="psd-card !rounded-xl overflow-hidden rounded-xl border border-[var(--psd-border,#E4E4E7)] bg-[var(--psd-surface,#fff)]">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--psd-border,#E4E4E7)] border-l-[3px] border-l-[var(--psd-accent,#F47721)] bg-[var(--psd-bg,#FAFAF9)] px-3.5 py-2">
                <p className="text-[12px] font-bold uppercase tracking-wide text-[var(--psd-heading,#18181B)]">
                    Applicant&rsquo;s leave balance
                </p>
                {b.emp_id && (
                    <span className="text-[11px] text-[var(--psd-muted,#71717A)]">
                        {b.username ? `${b.username} · ` : ""}
                        {b.emp_id}
                    </span>
                )}
            </div>

            <div className="p-3">
                {applied > 0 ? (
                    <div className="flex flex-wrap gap-2.5">
                        <Stat label={`${type} before`} value={before} color="#6842D9" />
                        <Stat label="Applied for" value={`− ${applied}`} color="#F47721" />
                        <Stat label={`${type} after`} value={after} color="#0DA875" />
                    </div>
                ) : (
                    <div className="flex flex-wrap gap-2.5">
                        <Stat label="Casual Leave" value={b.cl ?? 0} color="#6842D9" />
                        <Stat label="Earned Leave" value={b.el ?? 0} color="#0DA875" />
                    </div>
                )}

                {applied > 0 && (
                    <p className="mt-2.5 text-[11px] text-[var(--psd-muted,#71717A)]">
                        Deducted when the application was submitted — the balance after already
                        reflects this request.
                    </p>
                )}
            </div>
        </div>
    );
};
