import { ChevronDown, ClipboardCheck } from 'lucide-react';
import { SectionHeader } from './SectionHeader';
import { dashboardCardClass } from './dashboardStyles';

const numberFormatter = new Intl.NumberFormat('vi-VN');

interface CourseOption {
    id: string;
    title: string;
}

/** Per-course submission counts, as returned by the dashboard stats API. */
export interface CourseStats extends CourseOption {
    stats: { total: number; passed: number; failed: number; pending: number };
}

interface SubmissionQualityProps {
    courses: CourseOption[];
    selectedCourseId: string;
    onSelectCourse: (id: string) => void;
    passed: number;
    failed: number;
    pending: number;
}

const SIZE = 180;
const RADIUS = 70;
const STROKE = 14;
const CIRCUMFERENCE = 2 * Math.PI * RADIUS;
/** Visual gap between segments, in px along the circle. */
const GAP = 6;

const SEGMENTS = [
    { key: 'passed', label: 'Đạt', from: '#34d399', to: '#059669', dot: 'from-emerald-400 to-emerald-600' },
    { key: 'failed', label: 'Chưa đạt', from: '#fda4af', to: '#f43f5e', dot: 'from-rose-300 to-rose-500' },
    { key: 'pending', label: 'Đang chờ', from: '#fcd34d', to: '#f59e0b', dot: 'from-amber-300 to-amber-500' },
] as const;

/** Thin segmented donut + three stat tiles: share of passed, failed and pending submissions. */
export function SubmissionQuality({ courses, selectedCourseId, onSelectCourse, passed, failed, pending }: SubmissionQualityProps) {
    const values = { passed, failed, pending };
    const total = passed + failed + pending;
    const percent = (value: number) => (total > 0 ? Math.round((value / total) * 100) : 0);
    const visible = SEGMENTS.filter((segment) => values[segment.key] > 0);
    const gap = visible.length > 1 ? GAP : 0;

    // Each arc starts where the previous ones end (cumulative length along the circle).
    const lengths = visible.map((segment) => (values[segment.key] / total) * CIRCUMFERENCE);
    const arcs = visible.map((segment, index) => ({
        ...segment,
        dash: Math.max(0.01, lengths[index] - gap),
        offset: lengths.slice(0, index).reduce((sum, length) => sum + length, 0) + gap / 2,
    }));

    return (
        <article className={`${dashboardCardClass} flex h-full flex-col`}>
            <SectionHeader icon={ClipboardCheck} title="Chất lượng bài nộp" description="Phân bổ theo trạng thái chấm" />

            <label className="relative mt-4 block">
                <span className="sr-only">Lọc thống kê theo khóa học</span>
                <select
                    value={selectedCourseId}
                    onChange={(event) => onSelectCourse(event.target.value)}
                    className="h-10 w-full cursor-pointer appearance-none truncate rounded-full border border-slate-200 bg-slate-50 pl-4 pr-9 text-xs font-semibold text-slate-700 outline-none transition hover:border-violet-300 focus-visible:border-violet-500 focus-visible:ring-2 focus-visible:ring-violet-500/20 dark:border-white/10 dark:bg-white/[0.04] dark:text-text-primary"
                >
                    <option value="all">Tất cả khóa học</option>
                    {courses.map((course) => (
                        <option key={course.id} value={course.id}>{course.title}</option>
                    ))}
                </select>
                <ChevronDown className="pointer-events-none absolute right-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" aria-hidden="true" />
            </label>

            <div className="relative mx-auto mt-6 h-[180px] w-[180px]">
                <svg viewBox={`0 0 ${SIZE} ${SIZE}`} className="h-full w-full -rotate-90" role="img" aria-label={`Đạt ${percent(passed)}%, chưa đạt ${percent(failed)}%, đang chờ ${percent(pending)}% trên ${total} lượt nộp`}>
                    <defs>
                        {SEGMENTS.map((segment) => (
                            <linearGradient key={segment.key} id={`quality-${segment.key}`} x1="0" y1="0" x2="1" y2="1">
                                <stop offset="0%" stopColor={segment.from} />
                                <stop offset="100%" stopColor={segment.to} />
                            </linearGradient>
                        ))}
                    </defs>
                    <circle cx={SIZE / 2} cy={SIZE / 2} r={RADIUS} fill="none" strokeWidth={STROKE} className="stroke-slate-100 dark:stroke-white/[0.06]" />
                    {arcs.map((arc) => (
                        <circle
                            key={arc.key}
                            cx={SIZE / 2}
                            cy={SIZE / 2}
                            r={RADIUS}
                            fill="none"
                            stroke={`url(#quality-${arc.key})`}
                            strokeWidth={STROKE}
                            strokeLinecap="round"
                            strokeDasharray={`${arc.dash} ${CIRCUMFERENCE}`}
                            strokeDashoffset={-arc.offset}
                            className="transition-[stroke-dasharray] duration-700"
                        />
                    ))}
                </svg>
                <div className="absolute inset-0 flex flex-col items-center justify-center">
                    <span className="text-[38px] font-black leading-none tracking-[-0.05em] text-text-primary">{percent(passed)}<span className="text-xl">%</span></span>
                    <span className="mt-1.5 text-[11px] font-semibold text-text-tertiary">tỷ lệ đạt</span>
                </div>
            </div>

            <dl className="mt-6 grid grid-cols-3 gap-2">
                {SEGMENTS.map((segment) => (
                    <div key={segment.key} className="rounded-2xl bg-slate-50 px-3 py-3 dark:bg-white/[0.04]">
                        <dt className="flex items-center gap-1.5 text-[11px] font-semibold text-text-tertiary">
                            <span className={`h-2 w-2 shrink-0 rounded-full bg-gradient-to-br ${segment.dot}`} aria-hidden="true" />
                            <span className="truncate">{segment.label}</span>
                        </dt>
                        <dd className="mt-1.5 text-base font-black tabular-nums tracking-[-0.03em] text-text-primary">{numberFormatter.format(values[segment.key])}</dd>
                        <dd className="text-[11px] font-semibold tabular-nums text-text-tertiary">{percent(values[segment.key])}%</dd>
                    </div>
                ))}
            </dl>

            <p className="mt-auto pt-5 text-center text-[11px] text-text-tertiary">
                Tổng <strong className="text-text-primary">{numberFormatter.format(total)}</strong> lượt nộp trong phạm vi đang chọn
            </p>
        </article>
    );
}
