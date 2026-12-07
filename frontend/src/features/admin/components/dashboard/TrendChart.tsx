import { useMemo, useState } from 'react';
import { CalendarRange } from 'lucide-react';
import { EmptyState, SectionHeader } from './SectionHeader';
import { dashboardCardClass } from './dashboardStyles';

export interface DailyActivity {
    /** yyyy-mm-dd in Vietnam time. */
    date: string;
    submissions: number;
    passed: number;
    newUsers: number;
}

const numberFormatter = new Intl.NumberFormat('vi-VN');
const WIDTH = 720;
const HEIGHT = 240;
const PAD = { top: 16, right: 12, bottom: 30, left: 36 };

function niceMax(value: number) {
    if (value <= 4) return 4;
    const magnitude = 10 ** Math.floor(Math.log10(value));
    const step = [1, 2, 2.5, 5, 10].find((factor) => factor * magnitude * 4 >= value) ?? 10;
    return step * magnitude * 4;
}

function formatDay(date: string, options: Intl.DateTimeFormatOptions) {
    // Noon UTC keeps the calendar day stable in any viewer time zone.
    return new Date(`${date}T12:00:00Z`).toLocaleDateString('vi-VN', options);
}

export function TrendChart({ days }: { days?: DailyActivity[] }) {
    const [hovered, setHovered] = useState<number | null>(null);

    const summary = useMemo(() => {
        const list = days ?? [];
        const submissions = list.reduce((sum, day) => sum + day.submissions, 0);
        const passed = list.reduce((sum, day) => sum + day.passed, 0);
        return {
            submissions,
            passRate: submissions > 0 ? Math.round((passed / submissions) * 100) : 0,
            activeDays: list.filter((day) => day.submissions > 0).length,
            newUsers: list.reduce((sum, day) => sum + day.newUsers, 0),
            max: niceMax(Math.max(0, ...list.map((day) => day.submissions))),
        };
    }, [days]);

    const header = (
        <SectionHeader icon={CalendarRange} title="Hoạt động 14 ngày qua" description="Lượt nộp bài mỗi ngày, tách phần đạt và chưa đạt" />
    );

    if (!days) {
        return (
            <article className={dashboardCardClass}>
                {header}
                <EmptyState message="Máy chủ chưa trả dữ liệu theo ngày. Cần cập nhật backend để xem xu hướng." />
            </article>
        );
    }

    const plotWidth = WIDTH - PAD.left - PAD.right;
    const plotHeight = HEIGHT - PAD.top - PAD.bottom;
    const slot = plotWidth / days.length;
    const barWidth = Math.min(30, slot * 0.58);
    const y = (value: number) => PAD.top + plotHeight - (value / summary.max) * plotHeight;
    const ticks = [0, 0.25, 0.5, 0.75, 1].map((fraction) => Math.round(summary.max * fraction));
    const active = hovered === null ? null : days[hovered];

    const stats = [
        { label: 'Lượt nộp', value: numberFormatter.format(summary.submissions) },
        { label: 'Tỷ lệ đạt', value: `${summary.passRate}%` },
        { label: 'Ngày hoạt động', value: `${summary.activeDays}/${days.length}` },
        { label: 'Tài khoản mới', value: numberFormatter.format(summary.newUsers) },
    ];

    return (
        <article className={dashboardCardClass}>
            {header}

            <dl className="mt-5 grid grid-cols-2 gap-3 sm:grid-cols-4">
                {stats.map((stat) => (
                    <div key={stat.label} className="rounded-2xl bg-slate-50 px-4 py-3 dark:bg-white/[0.04]">
                        <dt className="text-[10px] font-extrabold uppercase tracking-[0.12em] text-text-tertiary">{stat.label}</dt>
                        <dd className="mt-1 text-xl font-black tracking-[-0.03em] text-text-primary tabular-nums">{stat.value}</dd>
                    </div>
                ))}
            </dl>

            {summary.submissions === 0 ? (
                <EmptyState message="Chưa có lượt nộp bài nào trong 14 ngày qua." />
            ) : (
                <div className="relative mt-5">
                    <svg viewBox={`0 0 ${WIDTH} ${HEIGHT}`} className="h-auto w-full" role="img" aria-label={`Biểu đồ lượt nộp 14 ngày: tổng ${summary.submissions} lượt, đạt ${summary.passRate}%`}>
                        {ticks.map((tick) => (
                            <g key={tick}>
                                <line x1={PAD.left} x2={WIDTH - PAD.right} y1={y(tick)} y2={y(tick)} className="stroke-slate-100 dark:stroke-white/[0.06]" strokeDasharray={tick === 0 ? undefined : '4 6'} />
                                <text x={PAD.left - 8} y={y(tick) + 4} textAnchor="end" className="fill-slate-400 text-[11px] font-semibold dark:fill-slate-500">{tick}</text>
                            </g>
                        ))}

                        {days.map((day, index) => {
                            const cx = PAD.left + slot * index + slot / 2;
                            const isToday = index === days.length - 1;
                            const dimmed = hovered !== null && hovered !== index;
                            return (
                                <g key={day.date} opacity={dimmed ? 0.45 : 1} className="transition-opacity">
                                    {hovered === index && (
                                        <rect x={cx - slot / 2 + 2} y={PAD.top} width={slot - 4} height={plotHeight} rx={10} className="fill-violet-50 dark:fill-white/[0.04]" />
                                    )}
                                    {day.submissions === 0 ? (
                                        <rect x={cx - barWidth / 2} y={y(0) - 3} width={barWidth} height={3} rx={1.5} className="fill-slate-200 dark:fill-white/10" />
                                    ) : (
                                        <>
                                            <rect x={cx - barWidth / 2} y={y(day.submissions)} width={barWidth} height={y(0) - y(day.submissions)} rx={7} fill="url(#trend-failed)" />
                                            {day.passed > 0 && (
                                                <rect x={cx - barWidth / 2} y={y(day.passed)} width={barWidth} height={y(0) - y(day.passed)} rx={7} fill="url(#trend-passed)" />
                                            )}
                                            <text x={cx} y={y(day.submissions) - 7} textAnchor="middle" className="fill-slate-700 text-[11px] font-extrabold dark:fill-slate-200">{day.submissions}</text>
                                        </>
                                    )}
                                    {(index % 2 === 1 || isToday) && (
                                        <text x={cx} y={HEIGHT - 8} textAnchor="middle" className={`text-[11px] font-semibold ${isToday ? 'fill-violet-600 dark:fill-violet-300' : 'fill-slate-400 dark:fill-slate-500'}`}>
                                            {isToday ? 'Hôm nay' : formatDay(day.date, { day: '2-digit', month: '2-digit' })}
                                        </text>
                                    )}
                                    <rect
                                        x={cx - slot / 2}
                                        y={PAD.top}
                                        width={slot}
                                        height={plotHeight + PAD.bottom}
                                        fill="transparent"
                                        onMouseEnter={() => setHovered(index)}
                                        onMouseLeave={() => setHovered(null)}
                                    />
                                </g>
                            );
                        })}

                        <defs>
                            <linearGradient id="trend-passed" x1="0" y1="0" x2="0" y2="1">
                                <stop offset="0%" stopColor="#34d399" />
                                <stop offset="100%" stopColor="#059669" />
                            </linearGradient>
                            <linearGradient id="trend-failed" x1="0" y1="0" x2="0" y2="1">
                                <stop offset="0%" stopColor="#c4b5fd" />
                                <stop offset="100%" stopColor="#8b5cf6" />
                            </linearGradient>
                        </defs>
                    </svg>

                    {active && hovered !== null && (
                        <div
                            className="pointer-events-none absolute top-2 z-10 w-48 -translate-x-1/2 rounded-2xl border border-slate-200 bg-white/95 p-3 text-xs shadow-xl backdrop-blur dark:border-white/10 dark:bg-slate-900/95"
                            style={{ left: `${Math.min(85, Math.max(15, ((PAD.left + slot * hovered + slot / 2) / WIDTH) * 100))}%` }}
                        >
                            <p className="font-extrabold capitalize text-text-primary">{formatDay(active.date, { weekday: 'long', day: '2-digit', month: '2-digit' })}</p>
                            <ul className="mt-2 space-y-1 text-text-secondary">
                                <li className="flex justify-between"><span>Lượt nộp</span><strong className="text-text-primary">{active.submissions}</strong></li>
                                <li className="flex justify-between"><span className="flex items-center gap-1.5"><span className="h-2 w-2 rounded-full bg-emerald-500" />Đạt</span><strong className="text-text-primary">{active.passed}</strong></li>
                                <li className="flex justify-between"><span className="flex items-center gap-1.5"><span className="h-2 w-2 rounded-full bg-violet-400" />Chưa đạt / chờ</span><strong className="text-text-primary">{active.submissions - active.passed}</strong></li>
                                <li className="flex justify-between"><span>Tài khoản mới</span><strong className="text-text-primary">{active.newUsers}</strong></li>
                            </ul>
                        </div>
                    )}

                    <div className="mt-3 flex flex-wrap gap-4 text-[11px] font-semibold text-text-tertiary">
                        <span className="flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-full bg-emerald-500" />Đạt</span>
                        <span className="flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-full bg-violet-400" />Chưa đạt hoặc đang chờ</span>
                    </div>
                </div>
            )}
        </article>
    );
}
