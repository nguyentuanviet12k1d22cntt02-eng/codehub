import { useId } from 'react';

interface SparklineProps {
    /** One value per day; null marks a day without data (the line skips it). */
    values: (number | null)[];
    /** Tailwind text colour class; the line and fill use currentColor. */
    colorClass: string;
    label: string;
}

const WIDTH = 160;
const HEIGHT = 40;
const PAD = 3;

/** Minimal trend line for a KPI card: area under a smooth-ish polyline, last point marked. */
export function Sparkline({ values, colorClass, label }: SparklineProps) {
    const gradientId = useId();
    const points = values
        .map((value, index) => (value === null ? null : { index, value }))
        .filter((point): point is { index: number; value: number } => point !== null);

    if (points.length < 2 || points.every((point) => point.value === 0)) {
        return (
            <div className="flex h-10 items-center" role="img" aria-label={`${label}: chưa đủ dữ liệu để vẽ xu hướng`}>
                <span className="h-px w-full border-t border-dashed border-slate-200 dark:border-white/10" />
            </div>
        );
    }

    const max = Math.max(...points.map((point) => point.value));
    const min = Math.min(0, ...points.map((point) => point.value));
    const x = (index: number) => PAD + (index / Math.max(1, values.length - 1)) * (WIDTH - PAD * 2);
    const y = (value: number) => HEIGHT - PAD - ((value - min) / (max - min || 1)) * (HEIGHT - PAD * 2);
    const line = points.map((point) => `${x(point.index).toFixed(1)},${y(point.value).toFixed(1)}`).join(' ');
    const area = `${x(points[0].index).toFixed(1)},${HEIGHT} ${line} ${x(points[points.length - 1].index).toFixed(1)},${HEIGHT}`;
    const last = points[points.length - 1];

    return (
        <svg viewBox={`0 0 ${WIDTH} ${HEIGHT}`} preserveAspectRatio="none" className={`h-10 w-full overflow-visible ${colorClass}`} role="img" aria-label={label}>
            <defs>
                <linearGradient id={gradientId} x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="currentColor" stopOpacity="0.22" />
                    <stop offset="100%" stopColor="currentColor" stopOpacity="0" />
                </linearGradient>
            </defs>
            <polygon points={area} fill={`url(#${gradientId})`} />
            <polyline points={line} fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" strokeLinecap="round" vectorEffect="non-scaling-stroke" />
            <circle cx={x(last.index)} cy={y(last.value)} r="2.6" fill="currentColor" vectorEffect="non-scaling-stroke" />
        </svg>
    );
}
