import React, { useState, useEffect, useCallback } from 'react';
import { CancellationLockBanner, useCancellationLock } from "@/components/CancellationLock";
import { useParams, useNavigate } from 'react-router-dom';
import { useFrappePostCall } from 'frappe-react-sdk';
import { useUserRoles } from '@/components/UserRole';
import { useFrappeAuth } from 'frappe-react-sdk';
import { cn } from '@/lib/utils';
import {
    ArrowLeft, CheckCircle2, XCircle, Clock, AlertCircle, RefreshCwIcon,
    IndianRupeeIcon, Loader2, Landmark,
} from 'lucide-react';
import '@/pages/dashboards/projectStaffDashboard.css';
import { GlobalLoader } from '@/components/ui/global-loader';
import { loanSettlementAPI } from '@/services/apiService';
import { FloatingActivityLogButton } from '@/components/FloatingActivityLogButton';

const STATE_PENDING_STAFF = 'Pending Staff Processing';
const STATE_PROCESSED = 'Processed';
const STATE_REJECTED = 'Rejected';

const SETTLEMENT_MODES = ['Physical', 'PFMS', 'Offline', 'Online'];

interface LoanSettlementDoc {
    name: string;
    loan_reference?: string;
    ledger_loan_number?: number;
    project?: string;
    project_number?: string;
    settlement_type?: string;
    settlement_amount?: number;
    settlement_date?: string;
    settlement_mode?: string;
    remarks?: string;
    loan_amount_at_request?: number;
    outstanding_at_request?: number;
    fund_received_reference?: string;
    requested_by?: string;
    publish_status?: string;
    publish_error?: string;
    workflow_state?: string;
    current_outstanding?: number | null;
    current_loan_status?: string | null;
}

const FrappeCard = ({ title, children, className }: {
    title?: string;
    children: React.ReactNode;
    className?: string;
}) => (
    <div className={cn('psd-card !rounded-xl overflow-hidden', className)}>
        {title && (
            <div className="border-b border-l-[3px] border-b-[var(--psd-border)] border-l-[var(--psd-accent)] bg-[var(--psd-bg)] px-4 py-2">
                <h3 className="text-[12px] font-bold text-[var(--psd-heading)] uppercase tracking-wider">
                    {title}
                </h3>
            </div>
        )}
        <div className="p-4">{children}</div>
    </div>
);

const StateBadge = ({ state }: { state?: string }) => {
    const cls =
        state === STATE_PROCESSED
            ? 'bg-[var(--psd-approved-bg)] text-[#0A8A60] border-[var(--psd-approved)]/40 dark:text-emerald-300'
            : state === STATE_REJECTED
                ? 'bg-[var(--psd-returned-bg)] text-[#C02B3D] border-[var(--psd-returned)]/40 dark:text-rose-300'
                : 'bg-[var(--psd-review-bg)] text-[#B26A00] border-[var(--psd-review)]/40 dark:text-amber-300';
    return <span className={cn('px-2.5 py-0.5 text-[11px] font-bold rounded-full border', cls)}>{state || '-'}</span>;
};

const PublishBadge = ({ status }: { status?: string }) => {
    if (!status) return null;
    const map: Record<string, { cls: string; icon: React.ReactNode }> = {
        Published: {
            cls: 'bg-[var(--psd-approved-bg)] text-[#0A8A60] border-[var(--psd-approved)]/40 dark:text-emerald-300',
            icon: <CheckCircle2 className="w-3 h-3" />,
        },
        Failed: {
            cls: 'bg-[var(--psd-returned-bg)] text-[#C02B3D] border-[var(--psd-returned)]/40 dark:text-rose-300',
            icon: <XCircle className="w-3 h-3" />,
        },
        Pending: {
            cls: 'bg-[var(--psd-review-bg)] text-[#B26A00] border-[var(--psd-review)]/40 dark:text-amber-300',
            icon: <Clock className="w-3 h-3" />,
        },
    };
    const cfg = map[status] ?? map.Pending;
    return (
        <span className={cn('inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full border text-[11px] font-bold', cfg.cls)}>
            {cfg.icon}
            {status === 'Published' ? 'Sent to Accounts' : status === 'Failed' ? 'Not sent' : 'Not sent yet'}
        </span>
    );
};

const Row = ({ label, value, mono }: { label: string; value?: React.ReactNode; mono?: boolean }) => (
    <div className="flex justify-between items-start gap-4 py-1.5 border-b border-[var(--psd-border)] last:border-0">
        <span className="text-[11px] font-bold uppercase tracking-wide text-[var(--psd-muted)] shrink-0">{label}</span>
        <span className={cn(
            'text-[13px] font-semibold text-[var(--psd-heading)] text-right break-all',
            mono && 'font-mono text-xs',
        )}>
            {value ?? '-'}
        </span>
    </div>
);

const fmtAmount = (v?: number | null) =>
    v == null ? '-' : `₹ ${Number(v).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

const LoanSettlementDetails: React.FC = () => {
    const { id } = useParams<{ id: string }>();
    const navigate = useNavigate();
    const { currentUser } = useFrappeAuth();
    const { hasPending: cancellationPending } = useCancellationLock('Loan Settlement', id);
    const { roles } = useUserRoles(currentUser ?? null);

    const [doc, setDoc] = useState<LoanSettlementDoc | null>(null);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState<string | null>(null);
    const [submitting, setSubmitting] = useState(false);
    const [retrying, setRetrying] = useState(false);
    const [formError, setFormError] = useState<string | null>(null);

    const [settlementMode, setSettlementMode] = useState('');
    const [remarks, setRemarks] = useState('');

    const isRndStaff = roles.some(
        (r) => r === 'staff, RnD' || r === 'RnD Staff' || r === 'R&D Staff' || r === 'System Manager',
    );

    const { call: fetchDetails } = useFrappePostCall<{ message: { status: string; data: LoanSettlementDoc } }>(
        loanSettlementAPI.getDetails,
    );
    const { call: performAction } = useFrappePostCall<{ message: any }>(loanSettlementAPI.performAction);
    const { call: retryPublish } = useFrappePostCall<{ message: any }>(loanSettlementAPI.retryPublish);
    const { call: addComment } = useFrappePostCall(
        "rndopsapp.rndopsapp.api.add_project_comment",
    );

    const load = useCallback(async () => {
        if (!id) return;
        setLoading(true);
        try {
            const res = await fetchDetails({ docname: id });
            const data = res?.message?.data;
            if (data) {
                setDoc(data);
                setSettlementMode(data.settlement_mode || '');
                setRemarks(data.remarks || '');
                setError(null);
            } else {
                setError('Loan Settlement not found.');
            }
        } catch (err: any) {
            setError(err?.message || 'Failed to load Loan Settlement.');
        } finally {
            setLoading(false);
        }
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [id]);

    useEffect(() => {
        load();
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [id]);

    const workflowState = doc?.workflow_state || STATE_PENDING_STAFF;
    const canProcess = workflowState === STATE_PENDING_STAFF && isRndStaff && !cancellationPending;
    const showRetry = workflowState === STATE_PROCESSED && doc?.publish_status === 'Failed' && isRndStaff;

    const handleAction = async (action: 'Process' | 'Reject') => {
        setFormError(null);

        if (action === 'Process' && !settlementMode) {
            setFormError('Select a settlement mode before processing.');
            return;
        }

        if (!remarks.trim()) {
            setFormError('Please add a remark before proceeding.');
            return;
        }

        setSubmitting(true);
        try {
            const res = await performAction({
                docname: id,
                action,
                settlement_mode: action === 'Process' ? settlementMode : undefined,
                remarks,
            });
            if (res?.message?.status === 'error') {
                setFormError(res.message.message || 'Action failed.');
                return;
            }
            if (remarks.trim()) {
                try {
                    await addComment({
                        doctype: "Loan Settlement",
                        docname: id,
                        content: remarks.trim(),
                    });
                } catch {
                    // comment failure is non-fatal
                }
            }
            await load();
        } catch (err: any) {
            setFormError(err?.message || 'Action failed.');
        } finally {
            setSubmitting(false);
        }
    };

    const handleRetry = async () => {
        setFormError(null);
        setRetrying(true);
        try {
            const res = await retryPublish({ docname: id });
            if (res?.message?.status === 'error') {
                setFormError(res.message.message || 'Publish failed again.');
            }
            await load();
        } catch (err: any) {
            setFormError(err?.message || 'Publish retry failed.');
        } finally {
            setRetrying(false);
        }
    };

    if (loading) return <GlobalLoader isLoading={true} />;

    if (error || !doc) {
        return (
            <div className="psd-root flex h-screen items-center justify-center">
                <FrappeCard className="p-8 text-center">
                    <AlertCircle className="h-12 w-12 text-red-600 mx-auto mb-4" />
                    <h2 className="text-lg font-bold text-[var(--psd-heading)] mb-2">
                        Error Loading Loan Settlement
                    </h2>
                    <p className="text-[var(--psd-body)]">{error}</p>
                </FrappeCard>
            </div>
        );
    }

    return (
        <div className="psd-root min-h-screen">
            <main className="flex-1 p-0 w-full space-y-2.5">
                <header className="psd-hero relative flex flex-wrap items-center justify-between gap-3 overflow-hidden rounded-lg border-[2.5px] border-transparent [background:linear-gradient(var(--psd-surface),var(--psd-surface))_padding-box,linear-gradient(135deg,#6842D9,#4775E8,#0DA875,#F59E0B,#F47721)_border-box] px-3 py-2">
                    <div className="relative z-10 flex min-w-0 items-center gap-2.5">
                        <button
                            onClick={() => navigate(-1)}
                            title="Go Back"
                            aria-label="Go Back"
                            className="psd-focus grid size-8 shrink-0 place-items-center rounded-lg border border-[var(--psd-border)] bg-[var(--psd-surface)] text-[var(--psd-body)] transition-colors hover:border-[var(--psd-primary)] hover:text-[var(--psd-primary)]"
                        >
                            <ArrowLeft className="h-4 w-4" />
                        </button>
                        <div className="grid size-[30px] shrink-0 place-items-center rounded-lg bg-gradient-to-br from-[#6842D9] to-[#4775E8] text-white shadow-sm">
                            <Landmark className="size-4" strokeWidth={1.8} />
                        </div>
                        <div className="min-w-0">
                            <div className="flex flex-wrap items-center gap-2">
                                <span className="text-[10px] font-bold uppercase leading-none tracking-[0.16em] text-[var(--psd-body)]">Loan Settlement</span>
                                <StateBadge state={workflowState} />
                            </div>
                            <h1 className="mt-0.5 break-all font-mono text-[16px] font-bold leading-tight tracking-[-0.01em] text-[var(--psd-heading)]">{doc.name}</h1>
                        </div>
                    </div>
                    {doc.project_number && (
                        <span className="relative z-10 font-mono text-xs font-semibold text-[var(--psd-body)]">{doc.project_number}</span>
                    )}
                </header>
                <CancellationLockBanner doctype="Loan Settlement" name={id} />

                <div className="grid grid-cols-1 lg:grid-cols-3 gap-2.5">
                    {/* Settlement details */}
                    <div className="lg:col-span-2 space-y-2.5">
                        <FrappeCard title="Settlement Details">
                            <div className="space-y-1">
                                <Row label="Loan (Frappe)" value={doc.loan_reference} mono />
                                <Row label="Loan Number (Accounts)" value={doc.ledger_loan_number} mono />
                                <Row label="Project Number" value={doc.project_number} mono />
                                <Row
                                    label="Settlement Type"
                                    value={
                                        <span className={cn(
                                            'px-2 py-0.5 rounded text-[11px] font-bold',
                                            doc.settlement_type === 'Full'
                                                ? 'bg-[var(--psd-primary-light)] text-[var(--psd-primary)]'
                                                : 'bg-[var(--psd-info-bg)] text-[#2F5BC4] dark:text-blue-300',
                                        )}>
                                            {doc.settlement_type}
                                        </span>
                                    }
                                />
                                <Row
                                    label="Settlement Amount"
                                    value={<span className="text-[var(--psd-primary)] font-bold">{fmtAmount(doc.settlement_amount)}</span>}
                                />
                                <Row label="Settlement Date" value={doc.settlement_date} />
                                <Row label="Requested By" value={doc.requested_by} />
                                <Row label="Fund Received" value={doc.fund_received_reference} mono />
                            </div>
                        </FrappeCard>

                        <FrappeCard title="Loan Balance">
                            <div className="space-y-1">
                                <Row label="Loan Amount (at request)" value={fmtAmount(doc.loan_amount_at_request)} />
                                <Row label="Outstanding (at request)" value={fmtAmount(doc.outstanding_at_request)} />
                                <Row
                                    label="Outstanding (live, from Accounts)"
                                    value={
                                        doc.current_outstanding == null
                                            ? <span className="text-[var(--psd-muted)]">Unavailable</span>
                                            : fmtAmount(doc.current_outstanding)
                                    }
                                />
                                <Row label="Loan Status (live)" value={doc.current_loan_status || '-'} />
                            </div>
                        </FrappeCard>

                        {/* Staff processing block */}
                        {canProcess && (
                            <FrappeCard title="For Office Use — Process Settlement">
                                <div className="space-y-4">
                                    <div>
                                        <label className="block text-[11px] font-bold text-[var(--psd-body)] uppercase tracking-wide mb-1">
                                            Settlement Mode <span className="text-red-500">*</span>
                                        </label>
                                        <select
                                            value={settlementMode}
                                            onChange={(e) => setSettlementMode(e.target.value)}
                                            disabled={submitting}
                                            className="w-full px-3 py-2 border border-[var(--psd-border)] rounded-lg text-sm bg-[var(--psd-surface)] text-[var(--psd-heading)] focus:outline-none focus:ring-[3px] focus:ring-[var(--psd-primary)]/15 focus:border-[var(--psd-primary)]"
                                        >
                                            <option value="">— Select Settlement Mode —</option>
                                            {SETTLEMENT_MODES.map((m) => (
                                                <option key={m} value={m}>{m}</option>
                                            ))}
                                        </select>
                                    </div>

                                    <div>
                                        <label className="block text-[11px] font-bold text-[var(--psd-body)] uppercase tracking-wide mb-1">
                                            Remarks (required)
                                        </label>
                                        <textarea
                                            rows={3}
                                            value={remarks}
                                            onChange={(e) => setRemarks(e.target.value)}
                                            disabled={submitting}
                                            placeholder="Enter your remarks…"
                                            className="w-full px-3 py-2 border border-[var(--psd-border)] rounded-lg text-sm bg-[var(--psd-surface)] text-[var(--psd-heading)] focus:outline-none focus:ring-[3px] focus:ring-[var(--psd-primary)]/15 focus:border-[var(--psd-primary)] resize-none"
                                        />
                                    </div>

                                    {formError && (
                                        <div className="flex items-start gap-2 p-2.5 bg-[var(--psd-returned-bg)] border border-[var(--psd-returned)]/40 rounded-lg text-xs text-[#C02B3D] dark:text-rose-300">
                                            <AlertCircle className="w-4 h-4 flex-shrink-0 mt-0.5" />
                                            {formError}
                                        </div>
                                    )}

                                    <p className="text-[11.5px] text-[var(--psd-body)] leading-relaxed">
                                        Processing records the settlement and sends it to the Accounts service.
                                        This is the point at which the settlement is reported — a rejected
                                        settlement is never sent.
                                    </p>

                                    <div className="flex items-center gap-3">
                                        <button
                                            onClick={() => handleAction('Process')}
                                            disabled={submitting || !remarks.trim()}
                                            className="flex-1 flex items-center justify-center gap-2 bg-[var(--psd-primary)] hover:bg-[var(--psd-primary-hover)] text-white px-4 py-2.5 rounded-lg text-sm font-semibold transition-colors shadow-sm disabled:opacity-50 disabled:cursor-not-allowed"
                                        >
                                            {submitting ? <Loader2 className="w-4 h-4 animate-spin" /> : <CheckCircle2 className="w-4 h-4" />}
                                            {submitting ? 'Processing…' : 'Process Settlement'}
                                        </button>
                                        <button
                                            onClick={() => handleAction('Reject')}
                                            disabled={submitting || !remarks.trim()}
                                            className="flex items-center justify-center gap-2 border border-[var(--psd-returned)]/50 text-[var(--psd-returned)] hover:bg-[var(--psd-returned-bg)] px-4 py-2.5 rounded-lg text-sm font-semibold transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
                                        >
                                            <XCircle className="w-4 h-4" />
                                            Reject
                                        </button>
                                    </div>
                                </div>
                            </FrappeCard>
                        )}

                        {/* Already-processed read-only view */}
                        {!canProcess && (workflowState === STATE_PROCESSED || workflowState === STATE_REJECTED) && (
                            <FrappeCard title="For Office Use">
                                <div className="space-y-1">
                                    <Row label="Settlement Mode" value={doc.settlement_mode} />
                                    <Row label="Remarks" value={doc.remarks} />
                                </div>
                            </FrappeCard>
                        )}
                    </div>

                    {/* Sidebar */}
                    <aside className="space-y-2.5">
                        <div className="psd-card !rounded-xl p-4">
                            <h3 className="text-[12px] font-bold text-[var(--psd-heading)] uppercase tracking-wider mb-2.5">
                                Status
                            </h3>
                            <div className="space-y-3 text-sm">
                                <div className="flex justify-between items-center">
                                    <span className="text-[var(--psd-body)]">Workflow</span>
                                    <StateBadge state={workflowState} />
                                </div>
                                <div className="flex justify-between items-center">
                                    <span className="text-[var(--psd-body)]">Accounts</span>
                                    <PublishBadge status={doc.publish_status} />
                                </div>
                            </div>

                            {doc.publish_status === 'Failed' && (
                                <div className="mt-3 p-3 bg-[var(--psd-returned-bg)] border border-[var(--psd-returned)]/40 rounded-lg">
                                    <p className="text-[11px] font-bold text-[#C02B3D] dark:text-rose-300 mb-1">
                                        Could not send to Accounts
                                    </p>
                                    <p className="text-[11px] text-[#C02B3D] dark:text-rose-300 break-words leading-relaxed">
                                        {doc.publish_error || 'Unknown error — see Error Log.'}
                                    </p>
                                </div>
                            )}

                            {showRetry && (
                                <button
                                    onClick={handleRetry}
                                    disabled={retrying}
                                    className="mt-3 w-full flex items-center justify-center gap-2 bg-[var(--psd-primary)] hover:bg-[var(--psd-primary-hover)] text-white px-4 py-2 rounded-lg text-sm font-semibold transition-colors shadow-sm disabled:opacity-50"
                                >
                                    <RefreshCwIcon className={cn('w-4 h-4', retrying && 'animate-spin')} />
                                    {retrying ? 'Retrying…' : 'Retry Send to Accounts'}
                                </button>
                            )}

                            {showRetry && (
                                <p className="mt-2 text-[10.5px] text-[var(--psd-body)] leading-relaxed">
                                    Safe to retry — the Accounts service ignores duplicates, so this can never
                                    settle the loan twice.
                                </p>
                            )}
                        </div>

                        <div className="psd-card !rounded-xl p-4">
                            <h3 className="text-[12px] font-bold text-[var(--psd-heading)] uppercase tracking-wider mb-2.5 flex items-center gap-2">
                                <IndianRupeeIcon className="w-4 h-4 text-[var(--psd-primary)]" />
                                Amount
                            </h3>
                            <p className="text-2xl font-bold tabular-nums text-[var(--psd-primary)]">
                                {fmtAmount(doc.settlement_amount)}
                            </p>
                            <p className="text-[11.5px] text-[var(--psd-body)] mt-1">
                                {doc.settlement_type} settlement against loan {doc.loan_reference}
                            </p>
                        </div>
                    </aside>
                </div>
            </main>

            {id && <FloatingActivityLogButton doctype="Loan Settlement" docname={id} />}
        </div>
    );
};

export default LoanSettlementDetails;
