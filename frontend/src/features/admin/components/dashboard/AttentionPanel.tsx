import { Link } from 'react-router-dom';
import { ArrowRight, BellRing, BookOpenCheck, CircleCheckBig, CircleX, Hourglass, MoonStar, UserPlus } from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import { SectionHeader } from './SectionHeader';
import { dashboardCardClass } from './dashboardStyles';
import type { AttentionItem, AttentionKind, AttentionTone } from './attentionItems';

const KIND_ICON: Record<AttentionKind, LucideIcon> = {
    failed: CircleX,
    pending: Hourglass,
    weakCourse: BookOpenCheck,
    quietDays: MoonStar,
    noSignups: UserPlus,
};

const TONE: Record<AttentionTone, { chip: string; bar: string; cta: string }> = {
    rose: {
        chip: 'bg-rose-50 text-rose-600 dark:bg-rose-500/10 dark:text-rose-300',
        bar: 'from-rose-400 to-rose-600',
        cta: 'text-rose-600 dark:text-rose-300',
    },
    amber: {
        chip: 'bg-amber-50 text-amber-600 dark:bg-amber-500/10 dark:text-amber-300',
        bar: 'from-amber-300 to-amber-500',
        cta: 'text-amber-700 dark:text-amber-300',
    },
    violet: {
        chip: 'bg-violet-50 text-violet-600 dark:bg-violet-500/10 dark:text-violet-300',
        bar: 'from-violet-400 to-indigo-600',
        cta: 'text-violet-700 dark:text-violet-300',
    },
    sky: {
        chip: 'bg-sky-50 text-sky-600 dark:bg-sky-500/10 dark:text-sky-300',
        bar: 'from-sky-300 to-sky-500',
        cta: 'text-sky-700 dark:text-sky-300',
    },
};

/** Up to three follow-ups derived from the dashboard numbers, each linking to the page that resolves it. */
export function AttentionPanel({ items }: { items: AttentionItem[] }) {
    return (
        <article className={dashboardCardClass}>
            <SectionHeader icon={BellRing} title="Cần chú ý" description="Gợi ý việc nên làm, tính từ số liệu hiện tại">
                {items.length > 0 && (
                    <span className="inline-flex rounded-full bg-slate-100 px-3 py-1 text-[11px] font-extrabold text-slate-600 dark:bg-white/[0.06] dark:text-slate-300">
                        {items.length} việc
                    </span>
                )}
            </SectionHeader>

            {items.length === 0 ? (
                <div className="mt-5 flex items-center gap-3 rounded-2xl bg-emerald-50 px-4 py-4 text-sm font-semibold text-emerald-800 dark:bg-emerald-500/10 dark:text-emerald-200">
                    <CircleCheckBig className="h-5 w-5 shrink-0" aria-hidden="true" />
                    Không có việc gì cần xử lý gấp. Mọi chỉ số đều ổn.
                </div>
            ) : (
                <ul className="mt-5 grid grid-cols-1 gap-3 lg:grid-cols-3">
                    {items.map((item) => {
                        const Icon = KIND_ICON[item.kind];
                        const tone = TONE[item.tone];
                        return (
                            <li key={item.kind} className="min-w-0">
                                <Link
                                    to={item.to}
                                    className="group relative flex h-full flex-col overflow-hidden rounded-2xl border border-slate-200/80 bg-slate-50/60 p-4 pl-5 transition hover:-translate-y-0.5 hover:border-slate-300 hover:bg-white hover:shadow-[0_14px_32px_-22px_rgba(15,23,42,0.5)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-500 dark:border-white/10 dark:bg-white/[0.03] dark:hover:bg-white/[0.06]"
                                >
                                    <span className={`absolute inset-y-0 left-0 w-1 bg-gradient-to-b ${tone.bar}`} aria-hidden="true" />
                                    <div className="flex items-start gap-3">
                                        <span className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl ${tone.chip}`}>
                                            <Icon className="h-[18px] w-[18px]" aria-hidden="true" />
                                        </span>
                                        <div className="min-w-0">
                                            <p className="text-sm font-extrabold leading-5 text-text-primary [overflow-wrap:anywhere]">{item.title}</p>
                                            <p className="mt-1 text-xs leading-5 text-text-secondary">{item.detail}</p>
                                        </div>
                                    </div>
                                    <span className={`mt-auto flex items-center gap-1 pt-3 text-xs font-bold ${tone.cta}`}>
                                        {item.cta}
                                        <ArrowRight className="h-3.5 w-3.5 transition-transform group-hover:translate-x-0.5" aria-hidden="true" />
                                    </span>
                                </Link>
                            </li>
                        );
                    })}
                </ul>
            )}
        </article>
    );
}
