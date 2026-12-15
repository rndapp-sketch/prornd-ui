import React from 'react';
import { useNavigate } from 'react-router-dom';
import { ArrowLeftIcon } from 'lucide-react';
import { cn } from '@/lib/utils';

interface PageHeaderProps {
    title: string;
    projectNumber?: string;
    projectName?: string;
    status?: string;
    showBack?: boolean;
    /** Where Back goes when there is no in-app history (page opened directly / in a new tab). */
    backFallback?: string;
    children?: React.ReactNode;
    className?: string;
    /** "psd" = the compact dashboard-style hero (needs a .psd-root ancestor). */
    variant?: 'default' | 'psd';
}

export const PageHeader: React.FC<PageHeaderProps> = ({
    title,
    projectNumber,
    projectName,
    status,
    showBack = true,
    backFallback = '/',
    children,
    className,
    variant = 'default',
}) => {
    const navigate = useNavigate();
    const handleBack = () => {
        // react-router stores the entry index in history.state; 0 means nothing to go back to.
        if ((window.history.state?.idx ?? 0) > 0) navigate(-1);
        else navigate(backFallback);
    };

    const getStatusStyle = (s: string) => {
        const lower = s?.toLowerCase() || "";
        if (lower === 'approved' || lower === 'completed' || lower === 'submitted' || lower.includes('open'))
            return 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/30 dark:text-emerald-400';
        if (lower === 'pending' || lower.includes('review') || lower.includes('process') || lower.includes('approval'))
            return 'bg-amber-50 text-amber-700 dark:bg-amber-950/30 dark:text-amber-400';
        if (lower === 'rejected' || lower === 'cancelled' || lower.includes('reject'))
            return 'bg-red-50 text-red-700 dark:bg-red-950/30 dark:text-red-400';
        if (lower === 'draft')
            return 'bg-zinc-100 text-zinc-600 dark:bg-zinc-800 dark:text-zinc-400';
        if (lower.includes('forward') || lower.includes('endorse'))
            return 'bg-violet-50 text-violet-700 dark:bg-violet-950/30 dark:text-violet-400';
        return 'bg-blue-50 text-blue-700 dark:bg-blue-950/30 dark:text-blue-400';
    };

    const getStatusDot = (s: string) => {
        const lower = s?.toLowerCase() || "";
        if (lower === 'approved' || lower === 'completed' || lower === 'submitted' || lower.includes('open')) return 'bg-emerald-500';
        if (lower === 'pending' || lower.includes('review') || lower.includes('process') || lower.includes('approval')) return 'bg-amber-500';
        if (lower === 'rejected' || lower === 'cancelled') return 'bg-red-500';
        if (lower === 'draft') return 'bg-zinc-400';
        if (lower.includes('forward') || lower.includes('endorse')) return 'bg-violet-500';
        return 'bg-blue-500';
    };

    if (variant === 'psd') {
        const lower = (status || '').toLowerCase();
        const tone = lower.includes('reject') || lower.includes('cancel') || lower.includes('return')
            ? 'bg-[var(--psd-returned-bg)] text-[var(--psd-returned)] border-[var(--psd-returned)]/35'
            : lower.includes('approved') || lower.includes('complete') || lower.includes('submitted')
                ? 'bg-[var(--psd-approved-bg)] text-[var(--psd-approved)] border-[var(--psd-approved)]/35'
                : lower === 'draft'
                    ? 'bg-[var(--psd-info-bg)] text-[var(--psd-info)] border-[var(--psd-info)]/35'
                    : 'bg-[var(--psd-review-bg)] text-[var(--psd-review)] border-[var(--psd-review)]/35';
        return (
            <header className={cn(
                "psd-hero relative mb-2.5 flex flex-wrap items-center justify-between gap-3 overflow-hidden rounded-lg border-[2.5px] border-transparent [background:linear-gradient(var(--psd-surface),var(--psd-surface))_padding-box,linear-gradient(135deg,#6842D9,#4775E8,#0DA875,#F59E0B,#F47721)_border-box] px-3 py-2",
                className,
            )}>
                <div className="flex min-w-0 items-center gap-2.5">
                    {showBack && (
                        <button
                            onClick={handleBack}
                            title="Go Back"
                            aria-label="Back"
                            className="psd-focus grid size-8 shrink-0 place-items-center rounded-lg border border-[var(--psd-border)] bg-[var(--psd-surface)] text-[var(--psd-body)] transition-colors hover:border-[var(--psd-primary)] hover:text-[var(--psd-primary)]"
                        >
                            <ArrowLeftIcon className="h-3.5 w-3.5" />
                        </button>
                    )}
                    <div className="min-w-0">
                        <div className="truncate text-[10px] font-bold uppercase leading-none tracking-[0.16em] text-[var(--psd-body)]">
                            {projectName || 'Pending task'}{projectNumber ? ` · ${projectNumber}` : ''}
                        </div>
                        <div className="mt-0.5 flex flex-wrap items-center gap-2">
                            <h1 className="truncate font-sans text-[16px] font-bold leading-tight tracking-[-0.01em] text-[var(--psd-heading)]">{title}</h1>
                            {status && (
                                <span className={cn('inline-flex items-center rounded-md border px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide', tone)}>
                                    {status}
                                </span>
                            )}
                        </div>
                    </div>
                </div>
                {children && <div className="flex flex-wrap items-center gap-2">{children}</div>}
            </header>
        );
    }

    return (
        <header className={cn(
            "mb-3 bg-white dark:bg-[#27272A] border border-[#E4E4E7] dark:border-[#3F3F46] rounded-lg shadow-sm overflow-hidden",
            className
        )}>
            {/* Top accent bar */}
            <div className="h-[3px] bg-gradient-to-r from-[#2563EB] via-[#4A6CF7] to-transparent" />

            <div className="px-4 py-2.5">
                <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
                    <div className="flex items-start gap-3.5">
                        {showBack && (
                            <button
                                onClick={handleBack}
                                className="mt-0.5 p-2 rounded-xl border-[1.5px] border-[#E4E4E7] dark:border-[#3F3F46] bg-[#FAFAF9] dark:bg-[#27272A] hover:bg-[#EFF6FF] dark:hover:bg-[#2563EB]/10 hover:border-[#2563EB]/40 transition-all duration-150 flex-shrink-0 shadow-sm"
                                title="Go Back"
                            >
                                <ArrowLeftIcon className="h-4 w-4 text-[#2563EB] dark:text-[#60A5FA]" />
                            </button>
                        )}
                        <div>
                            <div className="flex items-center gap-3 flex-wrap">
                                <h1 className="text-[18px] font-extrabold tracking-[-0.02em] text-[#3F3F46] dark:text-[#E4E4E7] leading-tight">
                                    {title}
                                </h1>
                                {status && (
                                    <span className={cn(
                                        "inline-flex items-center gap-1.5 px-2.5 py-0.5 text-[9px] font-bold rounded-full uppercase tracking-widest",
                                        getStatusStyle(status)
                                    )}>
                                        <span className={cn("w-[5px] h-[5px] rounded-full flex-shrink-0", getStatusDot(status))} />
                                        {status}
                                    </span>
                                )}
                            </div>

                            {(projectName || projectNumber) ? (
                                <div className="mt-0.5 flex flex-wrap items-center gap-x-3 gap-y-1">
                                    {projectName && (
                                        <span className="text-[13px] font-medium text-[#71717A] dark:text-[#A1A1AA]">{projectName}</span>
                                    )}
                                    {projectName && projectNumber && (
                                        <span className="text-[#D4D4D8] dark:text-[#52525B] text-sm">·</span>
                                    )}
                                    {projectNumber && (
                                        <span className="inline-flex items-center gap-1 text-[11px] font-mono font-bold bg-[#EFF6FF] dark:bg-[#2563EB]/10 px-2.5 py-0.5 rounded-lg text-[#2563EB] dark:text-[#60A5FA] border border-[#2563EB]/20 dark:border-[#2563EB]/20 tracking-tight">
                                            {projectNumber}
                                        </span>
                                    )}
                                </div>
                            ) : (
                                <p className="text-[#71717A] dark:text-[#A1A1AA] mt-0.5 text-[12px] font-medium">
                                    Fill in the details below and save.
                                </p>
                            )}
                        </div>
                    </div>

                    {children && (
                        <div className="flex items-center gap-2.5 flex-wrap self-end md:self-center">
                            {children}
                        </div>
                    )}
                </div>
            </div>
        </header>
    );
};
