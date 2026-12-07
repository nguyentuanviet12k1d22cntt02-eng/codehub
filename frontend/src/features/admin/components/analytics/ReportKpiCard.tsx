import { ArrowDownRight, ArrowUpRight, Info, Minus } from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import { Sparkline } from './Sparkline';
import { SMALL_SAMPLE } from './reportTypes';

export type KpiTone = 'violet' | 'sky' | 'emerald' | 'amber' | 'indigo' | 'rose';

const TONES: Record<KpiTone, { chip: string; line: string }> = {
    violet: { chip: 'bg-violet-50 text-violet-600 dark:bg-violet-500/10 dark:text-violet-300', line: 'text-violet-500' },
    sky: { chip: 'bg-sky-50 text-sky-600 dark:bg-sky-500/10 dark:text-sky-300', line: 'text-sky-500' },
    emerald: { chip: 'bg-emerald-50 text-emerald-600 dark:bg-emerald-500/10 dark:text-emerald-300', line: 'text-emerald-500' },
    amber: { chip: 'bg-amber-50 text-amber-600 dark:bg-amber-500/10 dark:text-amber-300', line: 'text-amber-500' },
    indigo: { chip: 'bg-indigo-50 text-indigo-600 dark:bg-indigo-500/10 dark:text-indigo-300', line: 'text-indigo-500' },
    rose: { chip: 'bg-rose-50 text-rose-600 dark:bg-rose-500/10 dark:text-rose-300', line: 'text-rose-500' },
};

const numberFormatter = new Intl.NumberFormat('vi-VN', { maximumFractionDigits: 1 });

interface ReportKpiCardProps {
    label: string;
    icon: LucideIcon;
    tone: KpiTone;
    value: number | null;
    previous: number | null;
    /** Shown after the number, e.g. "%" or " phút". */
    unit?: string;
    /** Rates compare in percentage points; counts compare relatively. */
    deltaMode: 'relative' | 'points';
    /** Plain-language definition, shown in the info popover. */
    definition: string;
    /** Extra line under the value (breakdown, secondary metric). */
    detail?: string;
    /** Sample size behind a rate; small samples are flagged. */
    sampleSize?: number;
    previousSampleSize?: number;
    /** Turns a raw value into display text and unit (e.g. minutes into hours). */
    formatValue?: (value: number) => { text: string; unit: string };
    series: (number | null)[];
    seriesLabel: string;
    previousLabel: string;
}

function describeDelta(value: number | null, previous: number | null, mode: 'relative' | 'points') {
    if (value === null || previous === null) return { kind: 'none' as const, text: 'Chưa đủ dữ liệu để so sánh' };
    if (mode === 'points') {
        const diff = Math.round((value - previous) * 10) / 10;
        if (diff === 0) return { kind: 'flat' as const, text: 'Không đổi' };
        return { kind: diff > 0 ? ('up' as const) : ('down' as const), text: `${diff > 0 ? '+' : ''}${numberFormatter.format(diff)} điểm %` };
    }
    if (previous === 0) return value === 0 ? { kind: 'flat' as const, text: 'Không đổi' } : { kind: 'new' as const, text: 'Mới so với kỳ trước (0)' };
    const pct = Math.round(((value - previous) / previous) * 100);
    if (pct === 0) return { kind: 'flat' as const, text: 'Không đổi' };
    return { kind: pct > 0 ? ('up' as const) : ('down' as const), text: `${pct > 0 ? '+' : ''}${pct}%` };
}

/** KPI with its trend, the change versus the previous window, and how it is measured. */
export function ReportKpiCard({
    label, icon: Icon, tone, value, previous, unit = '', deltaMode, definition, detail, sampleSize, previousSampleSize, formatValue, series, seriesLabel, previousLabel,
}: ReportKpiCardProps) {
    const format = (raw: number) => formatValue?.(raw) ?? { text: numberFormatter.format(raw), unit };
    const shown = value === null ? null : format(value);
    const delta = describeDelta(value, previous, deltaMode);
    const tones = TONES[tone];
    const deltaClass = {
        up: 'bg-emerald-50 text-emerald-700 dark:bg-emerald-500/10 dark:text-emerald-300',
        down: 'bg-rose-50 text-rose-700 dark:bg-rose-500/10 dark:text-rose-300',
        flat: 'bg-slate-100 text-slate-600 dark:bg-white/[0.06] dark:text-slate-300',
        new: 'bg-sky-50 text-sky-700 dark:bg-sky-500/10 dark:text-sky-300',
        none: 'bg-slate-100 text-slate-500 dark:bg-white/[0.06] dark:text-slate-400',
    }[delta.kind];
    const DeltaIcon = delta.kind === 'up' ? ArrowUpRight : delta.kind === 'down' ? ArrowDownRight : Minus;
    const smallSample = sampleSize !== undefined && sampleSize > 0 && sampleSize < SMALL_SAMPLE;

    return (
        <article className="group/kpi relative flex h-full flex-col rounded-[24px] border border-slate-200/80 bg-white p-5 shadow-[0_18px_48px_-38px_rgba(15,23,42,0.45)] dark:border-white/10 dark:bg-bg-secondary">
            <div className="flex items-start justify-between gap-3">
                <div className="flex min-w-0 items-center gap-2.5">
                    <span className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl ${tones.chip}`}>
                        <Icon className="h-[18px] w-[18px]" aria-hidden="true" />
                    </span>
                    <h3 className="text-[13px] font-extrabold leading-5 text-text-primary">{label}</h3>
                </div>
                <span className="group/info relative shrink-0">
                    <button
                        type="button"
                        className="flex h-7 w-7 cursor-help items-center justify-center rounded-lg text-slate-400 transition hover:bg-slate-100 hover:text-slate-600 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-500 dark:hover:bg-white/[0.06] dark:hover:text-slate-200"
                        aria-label={`Định nghĩa: ${definition}`}
                    >
                        <Info className="h-4 w-4" aria-hidden="true" />
                    </button>
                    <span
                        role="tooltip"
                        aria-hidden="true"
                        className="pointer-events-none absolute right-0 top-8 z-20 w-64 rounded-2xl border border-slate-200 bg-white p-3 text-left text-xs leading-5 text-text-secondary opacity-0 shadow-xl transition-opacity duration-150 group-focus-within/info:opacity-100 group-hover/info:opacity-100 dark:border-white/10 dark:bg-slate-900"
                    >
                        <strong className="mb-1 block text-[11px] font-extrabold uppercase tracking-[0.1em] text-text-tertiary">Cách tính</strong>
                        {definition}
                    </span>
                </span>
            </div>

            <div className="mt-4 flex flex-wrap items-end gap-x-3 gap-y-1">
                <p className="text-[32px] font-black leading-none tracking-[-0.04em] text-text-primary tabular-nums">
                    {shown === null ? '—' : shown.text}
                    {shown?.unit && <span className="ml-0.5 text-lg font-extrabold text-text-secondary">{shown.unit}</span>}
                </p>
                <span className={`mb-0.5 inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-extrabold tabular-nums ${deltaClass}`} title={previousLabel}>
                    {(delta.kind === 'up' || delta.kind === 'down' || delta.kind === 'flat') && <DeltaIcon className="h-3.5 w-3.5" aria-hidden="true" />}
                    {delta.text}
                </span>
            </div>
            <p className="mt-1.5 text-xs text-text-tertiary">
                {previous === null ? 'Kỳ trước: chưa có dữ liệu' : `Kỳ trước: ${format(previous).text}${format(previous).unit}`}
                {detail && <span className="text-text-secondary"> · {detail}</span>}
            </p>

            <div className="mt-auto pt-4">
                <Sparkline values={series} colorClass={tones.line} label={seriesLabel} />
                {sampleSize !== undefined && (
                    <p className={`mt-2 text-[11px] font-semibold ${smallSample ? 'text-amber-600 dark:text-amber-300' : 'text-text-tertiary'}`}>
                        n = {numberFormatter.format(sampleSize)}
                        {previousSampleSize !== undefined && <span className="font-medium text-text-tertiary"> (kỳ trước n = {numberFormatter.format(previousSampleSize)})</span>}
                        {smallSample ? ' · mẫu nhỏ, nên thận trọng khi kết luận' : ''}
                    </p>
                )}
            </div>
        </article>
    );
}
