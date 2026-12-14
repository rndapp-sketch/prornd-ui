import { useNavigate } from "react-router-dom";
import { Banknote } from "lucide-react";
import { cn } from "@/lib/utils";

/**
 * Opens the Payments page's "Process Payment" modal for an application's commitment
 * (`/payments?pay=<application id>`), the same modal its Pay button opens there, with
 * particulars, earlier payments, partial payments and settlement nets. Used on the
 * application pages instead of a bare amount box, so every payment goes through it.
 */
export const ProcessPaymentButton = ({
    appId,
    disabled,
    className,
}: {
    /** The application's docname: its ledger commitment carries it as frapAppId. */
    appId: string;
    disabled?: boolean;
    className?: string;
}) => {
    const navigate = useNavigate();
    return (
        <button
            type="button"
            disabled={disabled || !appId}
            onClick={() => navigate(`/payments?pay=${encodeURIComponent(appId)}`)}
            className={cn(
                "w-full inline-flex items-center justify-center gap-2 rounded-lg bg-[#16A34A] px-4 py-2 text-sm font-bold text-white shadow-sm transition-colors hover:bg-[#15803D]",
                "disabled:opacity-50 disabled:cursor-not-allowed",
                className,
            )}
        >
            <Banknote className="h-4 w-4" />
            Process Payment
        </button>
    );
};
