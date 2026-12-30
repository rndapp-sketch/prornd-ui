import { Fragment, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { withCancellationLock } from "./CancellationLock";
import { useFrappeGetCall, useFrappePostCall } from "frappe-react-sdk";
import { usePutBack, putBackLabel } from "@/components/PutBack";
import { cn } from "@/lib/utils";
import { loanRequestAPI } from "@/services/apiService";
import { ChevronDown, ChevronRight, CheckCircle2, XCircle } from "lucide-react";
import { ErrorModal } from "./ErrorModal";
import { parseFrappeError } from "../utils/errorUtils";

interface LoanRequestActionButtonsProps {
    docname: string;
    onActionComplete: () => void;
    onBeforeAction?: (action: string) => Promise<Record<string, any> | null>;
    /** Raised by a Co-PI, so its first level is the Co-PI and not the PI. */
    isCoPiLoan?: boolean;
}

// --- COMMENT MODAL (same pattern as other modules) ---
const CommentModal = ({
    isOpen,
    onClose,
    onSubmit,
    action,
    isLoading,
}: {
    isOpen: boolean;
    onClose: () => void;
    onSubmit: (comment: string) => void;
    action: string;
    isLoading: boolean;
}) => {
    const [comment, setComment] = useState("");

    if (!isOpen) return null;

    return (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50">
            <div className="bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 p-6 rounded-xl shadow-lg w-full max-w-md">
                <h3 className="text-lg font-semibold text-zinc-900 dark:text-zinc-100 mb-1">
                    Confirm: {action}
                </h3>
                <p className="text-xs text-zinc-500 dark:text-zinc-400 mb-4">
                    A comment is required before confirming.
                </p>
                <textarea
                    className="w-full border border-zinc-300 dark:border-zinc-700 p-3 rounded-lg text-sm mb-1 resize-none focus:outline-none focus:ring-2 focus:ring-[rgba(217,119,87,0.25)] focus:border-[#D97757] dark:bg-zinc-800 dark:text-zinc-100"
                    rows={4}
                    placeholder="Enter your comment..."
                    value={comment}
                    onChange={(e) => setComment(e.target.value)}
                />
                {comment.trim().length === 0 && (
                    <p className="text-xs text-red-500 mb-3">Comment is required.</p>
                )}
                <div className="flex justify-end gap-2 mt-3">
                    <button
                        onClick={onClose}
                        disabled={isLoading}
                        className="px-4 py-2 rounded-lg text-sm font-medium bg-zinc-100 dark:bg-zinc-800 hover:bg-zinc-200 dark:hover:bg-zinc-700 disabled:opacity-50"
                    >
                        Cancel
                    </button>
                    <button
                        onClick={() => onSubmit(comment)}
                        disabled={isLoading || comment.trim().length === 0}
                        className="px-4 py-2 rounded-lg text-sm font-medium bg-[#D97757] hover:bg-[#c66a4e] text-white disabled:opacity-50"
                    >
                        {isLoading ? "Processing..." : "Confirm"}
                    </button>
                </div>
            </div>
        </div>
    );
};

const categorise = (action: string) => {
    const a = action.toLowerCase();
    if (["forward", "approve", "submit", "deposit loan"].includes(a)) return "forward";
    if (a.includes("reject")) return "reject";
    return "neutral";
};

const ITEM_STYLE = {
    forward: {
        icon: <CheckCircle2 className="h-3.5 w-3.5" />,
        cls: "text-[#D97757] hover:bg-orange-50 dark:hover:bg-orange-900/20",
    },
    neutral: {
        icon: <ChevronRight className="h-3.5 w-3.5" />,
        cls: "text-[#3F3F46] dark:text-[#E4E4E7] hover:bg-zinc-50 dark:hover:bg-zinc-700",
    },
    reject: {
        icon: <XCircle className="h-3.5 w-3.5" />,
        cls: "text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-900/20",
    },
};

// A Co-PI's loan starts with the Co-PI, so sending it back to Draft is not "Put to PI".
const coPiLoanLabel = (state: string) => (state === "Draft" ? "Co-PI" : putBackLabel(state));

// --- MAIN COMPONENT ---
const LoanRequestActionButtons = ({
    docname,
    onActionComplete,
    onBeforeAction,
    isCoPiLoan = false,
}: LoanRequestActionButtonsProps) => {
    const { data, isLoading: actionsLoading } = useFrappeGetCall<{
        message: string[];
    }>(loanRequestAPI.getWorkflowActions, { docname });

    const { call: performAction, loading: actionLoading } = useFrappePostCall(
        loanRequestAPI.performAction,
    );

    const { call: addComment } = useFrappePostCall(
        'rndopsapp.rndopsapp.api.add_project_comment',
    );

    const putBack = usePutBack(
        "Loan Request", docname, onActionComplete, isCoPiLoan ? coPiLoanLabel : putBackLabel,
    );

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
        document.addEventListener("mousedown", handleOutside);
        return () => document.removeEventListener("mousedown", handleOutside);
    }, [dropdownOpen]);

    const handleToggleDropdown = () => {
        if (!dropdownOpen && toggleBtnRef.current) {
            const rect = toggleBtnRef.current.getBoundingClientRect();
            setDropdownPos({ top: rect.bottom + window.scrollY + 4, right: window.innerWidth - rect.right });
        }
        setDropdownOpen((o) => !o);
    };

    const [modalOpen, setModalOpen] = useState(false);
    const [selectedAction, setSelectedAction] = useState("");
    const [errorModal, setErrorModal] = useState<{ open: boolean; title: string; message: string }>({ open: false, title: "Action Failed", message: "" });

    const handleActionClick = (action: string) => {
        setDropdownOpen(false);
        setSelectedAction(action);
        setModalOpen(true);
    };

    const handleConfirmAction = async (comment: string) => {
        try {
            let extraArgs: Record<string, any> = {};
            if (onBeforeAction) {
                const result = await onBeforeAction(selectedAction);
                if (result === null) {
                    setModalOpen(false);
                    return;
                }
                extraArgs = result;
            }

            const res: any = await performAction({ docname, action: selectedAction, ...extraArgs });
            if (res?.message?.status === "error") {
                setModalOpen(false);
                setErrorModal({ open: true, title: "Action Failed", message: parseFrappeError(res?.message) });
                return;
            }
            // Log comment as activity if provided
            if (comment && comment.trim()) {
                try {
                    await addComment({
                        doctype: "Loan Request",
                        docname,
                        content: `[${selectedAction}] ${comment.trim()}`,
                    });
                } catch (commentError) {
                }
            }
            setModalOpen(false);
            onActionComplete();
        } catch (error: any) {
            setModalOpen(false);
            setErrorModal({ open: true, title: "Action Failed", message: parseFrappeError(error) });
        }
    };

    const actions = data?.message ?? [];
    // Put Back is only for users who can act on the current state
    const canPutBack = putBack.hasPutBack && actions.length > 0;
    if (actionsLoading || !actions.length) return null;

    // "Put to ..." covers the workflow's own Put Back and says where it goes
    const visibleActions = actions.filter((a) => !(canPutBack && /^put\s*back$/i.test(a)));
    const groups = (["forward", "neutral", "reject"] as const)
        .map((type) => ({ type, items: visibleActions.filter((a) => categorise(a) === type) }))
        .filter((g) => g.items.length > 0);

    return (
        <>
            <button
                ref={toggleBtnRef}
                onClick={handleToggleDropdown}
                disabled={!!actionLoading}
                className={cn(
                    "inline-flex items-center gap-2 h-9 px-4 text-xs font-bold uppercase tracking-wide rounded-lg shadow-sm transition-all disabled:opacity-50",
                    dropdownOpen
                        ? "bg-[#D97757] text-white border border-[#c66a4e]"
                        : "bg-[#FFF7ED] dark:bg-[#D97757]/15 text-[#D97757] border border-[#D97757]/40 hover:bg-[#D97757] hover:text-white dark:hover:bg-[#D97757]/30",
                )}
            >
                {actionLoading ? "Processing…" : "Actions"}
                <ChevronDown className={cn("h-3.5 w-3.5 transition-transform duration-150", dropdownOpen && "rotate-180")} />
            </button>

            {dropdownOpen && createPortal(
                <div
                    ref={dropdownPortalRef}
                    style={{ position: "absolute", top: dropdownPos.top, right: dropdownPos.right, zIndex: 9999 }}
                    className="min-w-[210px] bg-white dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 rounded-xl shadow-2xl overflow-hidden"
                >
                    <div className="px-4 py-2 bg-zinc-50 dark:bg-zinc-900/60 border-b border-zinc-100 dark:border-zinc-700">
                        <span className="text-[10px] font-extrabold uppercase tracking-widest text-zinc-400 dark:text-zinc-500">
                            Workflow Actions
                        </span>
                    </div>
                    {groups.map(({ type, items }, gi) => (
                        <Fragment key={type}>
                            {gi > 0 && <div className="h-px bg-zinc-100 dark:bg-zinc-700 mx-3" />}
                            {items.map((action) => (
                                <button
                                    key={action}
                                    onClick={() => handleActionClick(action)}
                                    className={cn(
                                        "w-full flex items-center gap-2.5 px-4 py-2.5 text-[12px] font-semibold text-left transition-colors",
                                        ITEM_STYLE[type].cls,
                                    )}
                                >
                                    {ITEM_STYLE[type].icon}
                                    {action}
                                </button>
                            ))}
                        </Fragment>
                    ))}
                    {canPutBack && putBack.menu(() => setDropdownOpen(false), groups.length > 0)}
                </div>,
                document.body,
            )}
            {putBack.modal}
            <CommentModal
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

export default withCancellationLock(LoanRequestActionButtons, "Loan Request", (p) => p.docname);
