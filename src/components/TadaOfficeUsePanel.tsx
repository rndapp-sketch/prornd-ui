import React from "react";
import { Bus, Car, Bed, Utensils, Ticket, Route, Save, Loader2 } from "lucide-react";
import { cn } from "@/lib/utils";

const CHARGES: { name: string; label: string; icon: React.ElementType }[] = [
    { name: "railways_air_steamer_busfare", label: "Railways / Air / Steamer / Bus Fare", icon: Bus },
    { name: "road_mileage", label: "Road Mileage", icon: Route },
    { name: "local_conveyance", label: "Local Conveyance", icon: Car },
    { name: "food_charges", label: "Food Charges", icon: Utensils },
    { name: "cccommodation_charges", label: "Accommodation Charges", icon: Bed },
    { name: "registration_fee_other", label: "Registration Fee & Other", icon: Ticket },
];

const inr = (n: number) =>
    `₹${n.toLocaleString("en-IN", { minimumFractionDigits: Number.isInteger(n) ? 0 : 2, maximumFractionDigits: 2 })}`;
const num = (v: unknown) => parseFloat(String(v ?? "")) || 0;

interface Props {
    values: Record<string, any>;
    editable: boolean;
    onChange: (fieldname: string, value: any) => void;
    onSave: () => void;
    saving: boolean;
    dirty: boolean;
    neverSaved: boolean;
}

function AmountInput({ name, value, editable, onChange }: { name: string; value: any; editable: boolean; onChange: Props["onChange"] }) {
    if (!editable) {
        return <span className="text-sm font-semibold tabular-nums text-zinc-900 dark:text-zinc-100">{inr(num(value))}</span>;
    }
    return (
        <div className="flex w-32 items-center rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-900 px-2 focus-within:ring-2 focus-within:ring-[#D97757]/40">
            <span className="text-xs text-zinc-400">₹</span>
            <input
                inputMode="decimal"
                value={value ?? ""}
                onChange={(e) => onChange(name, e.target.value.replace(/[^\d.]/g, ""))}
                placeholder="0"
                className="w-full bg-transparent py-1.5 pl-1 text-right text-sm tabular-nums text-zinc-900 dark:text-zinc-100 focus:outline-none"
            />
        </div>
    );
}

export default function TadaOfficeUsePanel({ values, editable, onChange, onSave, saving, dirty, neverSaved }: Props) {
    const total = num(values.total_admissible_amount);
    const net = num(values.net_amount);
    const unsaved = dirty || neverSaved;

    return (
        <div className="overflow-hidden rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 shadow-sm">
            <div className="flex items-center justify-between gap-2 border-b border-zinc-200 dark:border-zinc-800 bg-[#D97757]/10 px-4 py-2.5">
                <h3 className="text-sm font-extrabold text-zinc-900 dark:text-zinc-100">For Office Use</h3>
                <span
                    className={cn(
                        "rounded-full px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide",
                        editable ? "bg-[#D97757] text-white" : "bg-zinc-200 text-zinc-600 dark:bg-zinc-700 dark:text-zinc-300",
                    )}
                >
                    {editable ? "Action required" : "Staff section"}
                </span>
            </div>

            <div className="space-y-4 p-4">
                <div>
                    <p className="mb-1 text-[10px] font-bold uppercase tracking-wider text-zinc-500">Admissible charges (INR)</p>
                    <ul className="divide-y divide-zinc-100 dark:divide-zinc-800">
                        {CHARGES.map(({ name, label, icon: Icon }) => (
                            <li key={name} className="flex items-center justify-between gap-3 py-1.5">
                                <span className="flex min-w-0 items-center gap-2 text-xs text-zinc-700 dark:text-zinc-300">
                                    <Icon className="h-3.5 w-3.5 shrink-0 text-zinc-400" />
                                    <span className="leading-tight">{label}</span>
                                </span>
                                <AmountInput name={name} value={values[name]} editable={editable} onChange={onChange} />
                            </li>
                        ))}
                    </ul>
                </div>

                <div className="rounded-lg bg-zinc-50 dark:bg-zinc-800/50 px-3 py-2">
                    <div className="flex items-center justify-between">
                        <span className="text-xs font-bold text-zinc-700 dark:text-zinc-200">Total Admissible Amount</span>
                        <span className="text-sm font-extrabold tabular-nums text-zinc-900 dark:text-zinc-100">{inr(total)}</span>
                    </div>
                    <div className="mt-2 flex items-center justify-between gap-3">
                        <span className="text-xs text-zinc-700 dark:text-zinc-300">Less: Advance Paid To Applicant</span>
                        <AmountInput name="less_advance_paid_to_applicant" value={values.less_advance_paid_to_applicant} editable={editable} onChange={onChange} />
                    </div>
                </div>

                <div
                    className={cn(
                        "flex items-center justify-between rounded-lg px-3 py-2.5",
                        net < 0 ? "bg-red-50 dark:bg-red-900/20" : "bg-emerald-50 dark:bg-emerald-900/20",
                    )}
                >
                    <div>
                        <p className="text-[10px] font-bold uppercase tracking-wider text-zinc-500">Net Amount</p>
                        {net < 0 && <p className="text-[10px] font-semibold text-red-600 dark:text-red-400">Recover from applicant</p>}
                    </div>
                    <span className={cn("text-xl font-extrabold tabular-nums", net < 0 ? "text-red-600 dark:text-red-400" : "text-emerald-700 dark:text-emerald-300")}>
                        {inr(net)}
                    </span>
                </div>

                {editable && (
                    <div className="space-y-1.5">
                        <button
                            onClick={onSave}
                            disabled={saving}
                            className="inline-flex h-9 w-full items-center justify-center gap-2 rounded-lg bg-[#D97757] px-5 text-xs font-bold uppercase tracking-wide text-white shadow-sm transition-all hover:bg-opacity-90 disabled:opacity-50"
                        >
                            {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
                            {saving ? "Saving..." : "Save Office Use Details"}
                        </button>
                        <p className={cn("text-center text-[11px] font-semibold", unsaved ? "text-red-600 dark:text-red-400" : "text-emerald-600 dark:text-emerald-400")}>
                            {dirty
                                ? "Unsaved changes — save before forwarding this settlement."
                                : neverSaved
                                    ? "Save these figures before forwarding this settlement."
                                    : "Saved."}
                        </p>
                    </div>
                )}
            </div>
        </div>
    );
}
