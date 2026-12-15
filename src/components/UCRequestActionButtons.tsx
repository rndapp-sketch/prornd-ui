import React, { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { withCancellationLock } from "./CancellationLock";
import { useFrappeGetCall, useFrappePostCall } from "frappe-react-sdk";
import { usePutBack } from "@/components/PutBack";
import { cn } from "@/lib/utils";
import { fileToBase64, ucRequestAPI } from "@/services/apiService";
import { DateInputDMY } from "@/components/ui/date-input-dmy";
import { AUDITED_UC, auditedActionForm, signatureActionForm, todayIso, type ActionForm, type CaRound } from "@/utils/auditedUc";
import { ChevronRight, ChevronDown, CheckCircle2, XCircle, Printer, Mail } from "lucide-react";
import { ErrorModal } from "./ErrorModal";
import { parseFrappeError } from "../utils/errorUtils";

// Workflow actions that confirm and print in one step. After the action
// succeeds the parent opens the print preview (onPrintAction).
export const UC_PRINT_ACTIONS = ["Verify & Print", "Print & Send to Registrar"];

const ACTION_NOTIFY_COMPLETE = "Send Notification & Complete";

// Actions whose comment is optional, with the note shown in their confirmation
const ACTION_NOTE: Record<string, string> = {
    "Verify & Print":
        "By confirming, you verify the details of this Utilization Certificate request. The print preview opens next.",
    "Print & Send to Registrar":
        "Confirm your approval, and that the UC is being printed and sent to the Registrar. It goes to the Dean after that. The print preview opens next.",
    [ACTION_NOTIFY_COMPLETE]:
        "The applicant is emailed that the signed UC is available, and the request is marked Completed.",
};

interface UCRequestActionButtonsProps {
    docname: string;
    /** The request, so its actions can ask for their date, file or reason. */
    doc?: { uc_type?: string; workflow_state?: string; ca_rounds?: CaRound[] };
    onActionComplete: () => void;
    onPrintAction?: (action: string) => void;
}

interface ActionInput { comment: string; date?: string; file?: File | null }

const CommentModal = ({
    form,
    isOpen,
    onClose,
    onSubmit,
    action,
    isLoading,
}: {
    form?: ActionForm;
    isOpen: boolean;
    onClose: () => void;
    onSubmit: (input: ActionInput) => void;
    action: string;
    isLoading: boolean;
}) => {
    const [comment, setComment] = useState("");
    const [date, setDate] = useState(todayIso());
    const [file, setFile] = useState<File | null>(null);
    const isPrintAction = UC_PRINT_ACTIONS.includes(action);
    const note = form?.note ?? ACTION_NOTE[action];
    const commentOptional = form ? form.reason === "optional" : !!note;
    const commentMissing = !commentOptional && comment.trim().length === 0;
    const incomplete = commentMissing || (!!form?.date && !date) || (!!form?.file?.required && !file);

    if (!isOpen) return null;

    return (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50">
            <div className="bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 p-6 rounded-xl shadow-lg w-full max-w-md">
                <h3 className="text-lg font-semibold text-zinc-900 dark:text-zinc-100 mb-1">
                    Confirm: {action}
                </h3>
                <p className="text-xs text-zinc-500 dark:text-zinc-400 mb-4">
                    {note ?? "A comment is required before confirming."}
                </p>
                {form?.date && (
                    <div className="mb-3">
                        <label className="block text-xs font-semibold text-zinc-600 dark:text-zinc-400 mb-1">{form.date}</label>
                        <DateInputDMY value={date} onChange={setDate}
                            className="w-full border border-zinc-300 dark:border-zinc-700 px-3 py-2 rounded-lg text-sm dark:bg-zinc-800 dark:text-zinc-100" />
                    </div>
                )}
                {form?.file && (
                    <div className="mb-3">
                        <label className="block text-xs font-semibold text-zinc-600 dark:text-zinc-400 mb-1">
                            {form.file.label}{form.file.required && <span className="text-red-500"> *</span>}
                        </label>
                        <input type="file" accept=".pdf,.png,.jpg,.jpeg,.doc,.docx,.xls,.xlsx"
                            onChange={(e) => setFile(e.target.files?.[0] ?? null)}
                            className="w-full text-sm border border-zinc-300 dark:border-zinc-700 rounded-lg px-2 py-1.5 dark:bg-zinc-800 dark:text-zinc-100" />
                    </div>
                )}
                <textarea
                    className="w-full border border-zinc-300 dark:border-zinc-700 p-3 rounded-lg text-sm mb-1 resize-none focus:outline-none focus:ring-2 focus:ring-[rgba(217,119,87,0.25)] focus:border-[#D97757] dark:bg-zinc-800 dark:text-zinc-100"
                    rows={4}
                    placeholder={commentOptional ? "Comment (optional)" : form ? "What needs correcting..." : "Enter your comment..."}
                    value={comment}
                    onChange={(e) => setComment(e.target.value)}
                />
                {commentMissing && <p className="text-xs text-red-500 mb-3">{form ? "Say what needs correcting." : "Comment is required."}</p>}
                <div className="flex justify-end gap-2 mt-3">
                    <button
                        onClick={onClose}
                        disabled={isLoading}
                        className="px-4 py-2 rounded-lg text-sm font-medium bg-zinc-100 dark:bg-zinc-800 hover:bg-zinc-200 dark:hover:bg-zinc-700 disabled:opacity-50"
                    >
                        Cancel
                    </button>
                    <button
                        onClick={() => onSubmit({ comment, date: form?.date ? date : undefined, file })}
                        disabled={isLoading || incomplete}
                        className="inline-flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-medium bg-[#D97757] hover:bg-[#c66a4e] text-white disabled:opacity-50"
                    >
                        {isPrintAction && <Printer className="w-4 h-4" />}
                        {isLoading
                            ? "Processing..."
                            : isPrintAction ? "Confirm & Print" : action === ACTION_NOTIFY_COMPLETE ? "Send & Complete" : "Confirm"}
                    </button>
                </div>
            </div>
        </div>
    );
};

// Same grouping/style convention as the other forms' header "Actions" dropdown
const categorise = (action: string) => {
    const a = action.toLowerCase();
    if (a.includes('reject')) return 'reject';
    // Steps back (Return to CA / Staff), even though "Send" and the like move forward
    if (a.startsWith('return')) return 'neutral';
    if (/forward|approve|submit|verify|send|complete|received/.test(a)) return 'forward';
    return 'neutral';
};

const itemStyle = (action: string) => {
    const cat = categorise(action);
    const icon = UC_PRINT_ACTIONS.includes(action) ? <Printer className="h-3.5 w-3.5" />
        : action === ACTION_NOTIFY_COMPLETE ? <Mail className="h-3.5 w-3.5" />
            : cat === 'forward' ? <CheckCircle2 className="h-3.5 w-3.5" />
                : cat === 'reject' ? <XCircle className="h-3.5 w-3.5" />
                    : <ChevronRight className="h-3.5 w-3.5" />;
    if (cat === 'forward') return { icon, cls: 'text-[#D97757] hover:bg-orange-50 dark:hover:bg-orange-900/20', iconCls: 'text-[#D97757]' };
    if (cat === 'reject') return { icon, cls: 'text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-900/20', iconCls: 'text-red-500' };
    return { icon, cls: 'text-zinc-600 dark:text-zinc-300 hover:bg-zinc-50 dark:hover:bg-zinc-700', iconCls: 'text-zinc-400 dark:text-zinc-500' };
};

const UCRequestActionButtons = ({ docname, doc, onActionComplete, onPrintAction }: UCRequestActionButtonsProps) => {
    const isAudited = doc?.uc_type === AUDITED_UC;
    const { data, isLoading: actionsLoading } = useFrappeGetCall<{ message: string[] }>(
        ucRequestAPI.getWorkflowActions,
        { docname },
    );
    const { call: performAction, loading: actionLoading } = useFrappePostCall(ucRequestAPI.performAction);
    const { call: addComment } = useFrappePostCall("rndopsapp.rndopsapp.api.add_project_comment");
    const putBack = usePutBack("UC Request", docname, onActionComplete);

    const [modalOpen, setModalOpen] = useState(false);
    const [selectedAction, setSelectedAction] = useState("");
    const [errorModal, setErrorModal] = useState<{ open: boolean; title: string; message: string }>({
        open: false, title: "Action Failed", message: "",
    });

    // Header dropdown, portalled so the page header's overflow can't clip it
    const [dropdownOpen, setDropdownOpen] = useState(false);
    const [dropdownPos, setDropdownPos] = useState({ top: 0, right: 0 });
    const toggleBtnRef = useRef<HTMLButtonElement>(null);
    const dropdownPortalRef = useRef<HTMLDivElement>(null);

    useEffect(() => {
        if (!dropdownOpen) return;
        const handleOutside = (e: MouseEvent) => {
            const target = e.target as Node;
            if (!toggleBtnRef.current?.contains(target) && !dropdownPortalRef.current?.contains(target)) {
                setDropdownOpen(false);
            }
        };
        document.addEventListener('mousedown', handleOutside);
        return () => document.removeEventListener('mousedown', handleOutside);
    }, [dropdownOpen]);

    const handleToggleDropdown = () => {
        if (!dropdownOpen && toggleBtnRef.current) {
            const rect = toggleBtnRef.current.getBoundingClientRect();
            setDropdownPos({ top: rect.bottom + window.scrollY + 4, right: window.innerWidth - rect.right });
        }
        setDropdownOpen((o) => !o);
    };

    const form = isAudited
        ? auditedActionForm(selectedAction, doc?.workflow_state || '', doc?.ca_rounds?.[doc.ca_rounds.length - 1])
        : signatureActionForm(selectedAction, doc?.workflow_state || '');
    const handleConfirmAction = async ({ comment, date, file }: ActionInput) => {
        try {
            // Saved with the step itself, not as a separate comment
            const withStep = isAudited || !!form;
            const data = withStep
                ? { data: JSON.stringify({ reason: comment.trim(), date, file: file ? await fileToBase64(file) : undefined }) }
                : {};
            const res: any = await performAction({ docname, action: selectedAction, ...data });
            if (res?.message?.status === "error") {
                setModalOpen(false);
                setErrorModal({ open: true, title: "Action Failed", message: parseFrappeError(res?.message) });
                return;
            }
            if (comment.trim() && !withStep) {
                try {
                    await addComment({ doctype: "UC Request", docname, content: `[${selectedAction}] ${comment.trim()}` });
                } catch { /* comment is best-effort */ }
            }
            setModalOpen(false);
            onActionComplete();
            if (UC_PRINT_ACTIONS.includes(selectedAction)) onPrintAction?.(selectedAction);
        } catch (error: any) {
            setModalOpen(false);
            setErrorModal({ open: true, title: "Action Failed", message: parseFrappeError(error) });
        }
    };

    const actions = data?.message ?? [];
    const canPutBack = putBack.hasPutBack && actions.length > 0;
    if (actionsLoading || !actions.length) return null;

    const groups = (['forward', 'neutral', 'reject'] as const)
        .map((cat) => actions.filter((a) => categorise(a) === cat))
        .filter((g) => g.length > 0);

    return (
        <>
            <button
                ref={toggleBtnRef}
                onClick={handleToggleDropdown}
                disabled={!!actionLoading}
                className={cn(
                    'inline-flex items-center gap-2 h-9 px-4 text-xs font-bold uppercase tracking-wide rounded-lg shadow-sm transition-all disabled:opacity-50',
                    dropdownOpen
                        ? 'bg-[#D97757] text-white border border-[#c66a4e]'
                        : 'bg-[#FFF7ED] dark:bg-[#D97757]/15 text-[#D97757] border border-[#D97757]/40 hover:bg-[#D97757] hover:text-white dark:hover:bg-[#D97757]/30',
                )}
            >
                {actionLoading ? 'Processing…' : 'Actions'}
                <ChevronDown className={cn('h-3.5 w-3.5 transition-transform duration-150', dropdownOpen && 'rotate-180')} />
            </button>
            {dropdownOpen && createPortal(
                <div
                    ref={dropdownPortalRef}
                    style={{ position: 'absolute', top: dropdownPos.top, right: dropdownPos.right, zIndex: 9999 }}
                    className="min-w-[230px] bg-white dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 rounded-xl shadow-2xl overflow-hidden"
                >
                    <div className="px-4 py-2 bg-zinc-50 dark:bg-zinc-900/60 border-b border-zinc-100 dark:border-zinc-700">
                        <span className="text-[10px] font-extrabold uppercase tracking-widest text-zinc-400 dark:text-zinc-500">
                            Workflow Actions
                        </span>
                    </div>
                    {groups.map((group, gi) => (
                        <React.Fragment key={gi}>
                            {gi > 0 && <div className="h-px bg-zinc-100 dark:bg-zinc-700 mx-3" />}
                            {group.map((action) => {
                                const { icon, cls, iconCls } = itemStyle(action);
                                return (
                                    <button
                                        key={action}
                                        onClick={() => { setDropdownOpen(false); setSelectedAction(action); setModalOpen(true); }}
                                        disabled={!!actionLoading}
                                        className={cn('w-full flex items-center gap-2.5 px-4 py-2.5 text-[12px] font-semibold text-left transition-colors', cls)}
                                    >
                                        <span className={iconCls}>{icon}</span>
                                        {action}
                                    </button>
                                );
                            })}
                        </React.Fragment>
                    ))}
                    {canPutBack && putBack.menu(() => setDropdownOpen(false), groups.length > 0)}
                </div>,
                document.body,
            )}
            {putBack.modal}
            <CommentModal
                key={`${doc?.workflow_state}-${doc?.ca_rounds?.length ?? 0}-${selectedAction}`}
                form={form}
                isOpen={modalOpen}
                onClose={() => setModalOpen(false)}
                onSubmit={handleConfirmAction}
                action={selectedAction}
                isLoading={!!actionLoading}
            />
            <ErrorModal
                open={errorModal.open}
                title={errorModal.title}
                message={errorModal.message}
                onClose={() => setErrorModal((prev) => ({ ...prev, open: false }))}
            />
        </>
    );
};

export default withCancellationLock(UCRequestActionButtons, "UC Request", (p) => p.docname);
