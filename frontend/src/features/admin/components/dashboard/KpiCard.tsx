import { useEffect, useRef, useState } from 'react';
import type { LucideIcon } from 'lucide-react';

const numberFormatter = new Intl.NumberFormat('vi-VN');

export type KpiTone = 'violet' | 'sky' | 'emerald' | 'amber';

export interface KpiSegment {
    label: string;
    value: number;
    /** Tailwind background class for the segment and its legend dot. */
    colorClass: string;
}

interface KpiCardProps {
    label: string;
    value: number;
    suffix?: string;
    hint: string;
    icon: LucideIcon;
    tone: KpiTone;
    /** Real breakdown of the value, drawn as a stacked bar. */
    segments?: KpiSegment[];
    /** When set, a progress ring (0–100) is drawn instead of the stacked bar. */
    ring?: number;
}

const TONES: Record<KpiTone, { tile: string; glow: string; ring: [string, string] }> = {
    violet: { tile: 'from-violet-500 to-indigo-600 shadow-violet-500/40', glow: 'bg-violet-400/20', ring: ['#8b5cf6', '#6366f1'] },
    sky: { tile: 'from-sky-400 to-blue-600 shadow-sky-500/40', glow: 'bg-sky-400/20', ring: ['#38bdf8', '#2563eb'] },
    emerald: { tile: 'from-emerald-400 to-teal-600 shadow-emerald-500/40', glow: 'bg-emerald-400/20', ring: ['#34d399', '#0d9488'] },
    amber: { tile: 'from-amber-400 to-orange-500 shadow-amber-500/40', glow: 'bg-amber-400/20', ring: ['#fbbf24', '#f97316'] },
};

function usePrefersReducedMotion() {
    const [reduced] = useState(() => window.matchMedia('(prefers-reduced-motion: reduce)').matches);
    return reduced;
}

/** Counts from the previous value up to `target` with an ease-out curve. */
function useCountUp(target: number, duration = 900) {
    const reduced = usePrefersReducedMotion();
    const [display, setDisplay] = useState(reduced ? target : 0);
    const shown = useRef(0);

    useEffect(() => {
        if (reduced) return;
        let frame = 0;
        const start = performance.now();
        const from = shown.current;
        const tick = (time: number) => {
            const progress = Math.min(1, (time - start) / duration);
            const eased = 1 - Math.pow(1 - progress, 3);
            shown.current = from + (target - from) * eased;
            setDisplay(shown.current);
            if (progress < 1) frame = requestAnimationFrame(tick);
        };
        frame = requestAnimationFrame(tick);
        return () => cancelAnimationFrame(frame);
    }, [duration, reduced, target]);

    return reduced ? target : display;
}

function ProgressRing({ percent, colors, id }: { percent: number; colors: [string, string]; id: string }) {
    const radius = 26;
    const circumference = 2 * Math.PI * radius;
    const clamped = Math.max(0, Math.min(100, percent));
    return (
        <svg viewBox="0 0 64 64" className="h-16 w-16 -rotate-90" aria-hidden="true">
            <defs>
                <linearGradient id={id} x1="0" y1="0" x2="1" y2="1">
                    <stop offset="0%" stopColor={colors[0]} />
                    <stop offset="100%" stopColor={colors[1]} />
                </linearGradient>
            </defs>
            <circle cx="32" cy="32" r={radius} fill="none" strokeWidth="7" className="stroke-slate-100 dark:stroke-white/10" />
            <circle
                cx="32"
                cy="32"
                r={radius}
                fill="none"
                stroke={`url(#${id})`}
                strokeWidth="7"
                strokeLinecap="round"
                strokeDasharray={circumference}
                strokeDashoffset={circumference * (1 - clamped / 100)}
                className="transition-[stroke-dashoffset] duration-1000 ease-out"
            />
        </svg>
    );
}

export function KpiCard({ label, value, suffix = '', hint, icon: Icon, tone, segments, ring }: KpiCardProps) {
    const animated = useCountUp(value);
    const palette = TONES[tone];
    const total = segments?.reduce((sum, segment) => sum + segment.value, 0) ?? 0;

    return (
        <article className="group relative h-full overflow-hidden rounded-[24px] border border-slate-200/70 bg-white/90 p-5 shadow-[0_18px_44px_-36px_rgba(15,23,42,0.55)] backdrop-blur transition duration-300 hover:-translate-y-1 hover:shadow-[0_26px_56px_-34px_rgba(79,70,229,0.45)] dark:border-white/10 dark:bg-bg-secondary/90">
            <span className={`absolute -right-10 -top-10 h-32 w-32 rounded-full blur-2xl transition-opacity duration-300 group-hover:opacity-100 ${palette.glow} opacity-60`} aria-hidden="true" />

            <div className="relative flex items-start justify-between gap-3">
                <div className="min-w-0">
                    <p className="text-[11px] font-extrabold uppercase tracking-[0.12em] text-text-tertiary">{label}</p>
                    <p className="mt-2 text-[34px] font-black leading-none tracking-[-0.05em] text-text-primary tabular-nums">
                        {numberFormatter.format(Math.round(animated))}
                        {suffix && <span className="ml-0.5 text-2xl">{suffix}</span>}
                    </p>
                    <p className="mt-2 truncate text-xs font-medium text-text-tertiary">{hint}</p>
                </div>

                {ring === undefined ? (
                    // A raised "block" tile: gradient face, inner highlight and a coloured drop shadow.
                    <span className={`relative flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-gradient-to-br text-white shadow-lg transition-transform duration-300 group-hover:-translate-y-0.5 group-hover:rotate-[-6deg] ${palette.tile}`}>
                        <span className="absolute inset-x-1.5 top-1 h-1/2 rounded-t-xl bg-white/25" aria-hidden="true" />
                        <Icon className="relative h-5 w-5" aria-hidden="true" />
                    </span>
                ) : (
                    <span className="relative flex h-16 w-16 shrink-0 items-center justify-center">
                        <ProgressRing percent={ring} colors={palette.ring} id={`kpi-ring-${tone}`} />
                        <Icon className="absolute h-5 w-5 text-amber-600 dark:text-amber-300" aria-hidden="true" />
                    </span>
                )}
            </div>

            {segments && total > 0 && (
                <div className="relative mt-4">
                    <div className="flex h-2 w-full gap-0.5 overflow-hidden rounded-full bg-slate-100 dark:bg-white/5" aria-hidden="true">
                        {segments.filter((segment) => segment.value > 0).map((segment) => (
                            <span
                                key={segment.label}
                                className={`h-full first:rounded-l-full last:rounded-r-full ${segment.colorClass}`}
                                style={{ width: `${(segment.value / total) * 100}%` }}
                            />
                        ))}
                    </div>
                    <ul className="mt-2.5 flex flex-wrap gap-x-3 gap-y-1">
                        {segments.map((segment) => (
                            <li key={segment.label} className="flex items-center gap-1.5 text-[11px] text-text-tertiary">
                                <span className={`h-2 w-2 rounded-full ${segment.colorClass}`} aria-hidden="true" />
                                {segment.label}
                                <strong className="font-bold text-text-secondary">{numberFormatter.format(segment.value)}</strong>
                            </li>
                        ))}
                    </ul>
                </div>
            )}
        </article>
    );
}
