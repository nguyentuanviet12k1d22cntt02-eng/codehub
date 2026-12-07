import type { ReactNode } from 'react';
import type { LucideIcon } from 'lucide-react';

export function SectionHeader({
    icon: Icon,
    title,
    description,
    children,
}: {
    icon: LucideIcon;
    title: string;
    description: string;
    children?: ReactNode;
}) {
    return (
        <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
            <div className="flex min-w-0 flex-1 items-center gap-3">
                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-violet-50 text-violet-700 dark:bg-violet-500/10 dark:text-violet-300">
                    <Icon className="h-[18px] w-[18px]" aria-hidden="true" />
                </span>
                <div className="min-w-0">
                    <h3 className="text-sm font-extrabold text-text-primary">{title}</h3>
                    <p className="mt-1 text-[11px] text-text-tertiary">{description}</p>
                </div>
            </div>
            {children && <div className="w-full shrink-0 sm:w-auto">{children}</div>}
        </div>
    );
}

export function EmptyState({ message }: { message: string }) {
    return (
        <div className="mt-6 flex min-h-32 items-center justify-center rounded-2xl border border-dashed border-slate-200 bg-slate-50/70 px-5 text-center text-xs font-semibold text-text-tertiary dark:border-white/10 dark:bg-white/[0.025]">
            {message}
        </div>
    );
}
