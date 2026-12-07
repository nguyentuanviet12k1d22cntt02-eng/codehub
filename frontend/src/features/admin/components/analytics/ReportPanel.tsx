import type { ReactNode } from 'react';
import { Info } from 'lucide-react';
import type { LucideIcon } from 'lucide-react';

interface ReportPanelProps {
    title: string;
    subtitle?: string;
    icon: LucideIcon;
    /** Plain-language definition of what the panel measures. */
    definition?: string;
    /** Right side of the header (a legend, a count). */
    aside?: ReactNode;
    className?: string;
    children: ReactNode;
}

/** Card frame shared by the analytics sections: title, how it is measured, content. */
export function ReportPanel({ title, subtitle, icon: Icon, definition, aside, className = '', children }: ReportPanelProps) {
    return (
        <section className={`report-panel relative flex h-full min-w-0 flex-col rounded-[24px] border border-slate-200/80 bg-white p-5 shadow-[0_18px_48px_-38px_rgba(15,23,42,0.45)] dark:border-white/10 dark:bg-bg-secondary sm:p-6 ${className}`}>
            <header className="flex flex-wrap items-start justify-between gap-3">
                <div className="flex min-w-0 items-start gap-3">
                    <span className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-violet-50 text-violet-600 dark:bg-violet-500/10 dark:text-violet-300">
                        <Icon className="h-[18px] w-[18px]" aria-hidden="true" />
                    </span>
                    <div className="min-w-0">
                        <h2 className="flex items-center gap-1.5 text-base font-black tracking-[-0.02em] text-text-primary">
                            {title}
                            {definition && (
                                <span className="group/info">
                                    <button
                                        type="button"
                                        className="flex h-6 w-6 cursor-help items-center justify-center rounded-lg text-slate-400 transition hover:bg-slate-100 hover:text-slate-600 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-500 dark:hover:bg-white/[0.06] dark:hover:text-slate-200"
                                        aria-label={`Cách tính: ${definition}`}
                                    >
                                        <Info className="h-3.5 w-3.5" aria-hidden="true" />
                                    </button>
                                    <span
                                        role="tooltip"
                                        aria-hidden="true"
                                        className="pointer-events-none absolute left-5 right-5 top-16 z-20 max-w-sm rounded-2xl sm:left-6 border border-slate-200 bg-white p-3 text-left text-xs font-medium leading-5 tracking-normal text-text-secondary opacity-0 shadow-xl transition-opacity duration-150 group-focus-within/info:opacity-100 group-hover/info:opacity-100 dark:border-white/10 dark:bg-slate-900"
                                    >
                                        <strong className="mb-1 block text-[11px] font-extrabold uppercase tracking-[0.1em] text-text-tertiary">Cách tính</strong>
                                        {definition}
                                    </span>
                                </span>
                            )}
                        </h2>
                        {subtitle && <p className="mt-0.5 text-xs leading-5 text-text-tertiary">{subtitle}</p>}
                    </div>
                </div>
                {aside}
            </header>
            <div className="mt-5 min-w-0 flex-1">{children}</div>
        </section>
    );
}

/** Quiet placeholder for a panel without data. */
export function EmptyNote({ children }: { children: ReactNode }) {
    return (
        <p className="flex h-full min-h-[120px] items-center justify-center rounded-2xl border border-dashed border-slate-200 px-4 py-6 text-center text-sm text-text-tertiary dark:border-white/10">
            {children}
        </p>
    );
}
