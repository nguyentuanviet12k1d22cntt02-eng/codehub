import { Repeat } from 'lucide-react';
import { EmptyNote, ReportPanel } from './ReportPanel';
import { formatReportDay } from './reportTypes';
import { formatPercent } from './learningTypes';
import type { CohortRow } from './learningTypes';

function cellStyle(value: number) {
    // Violet ramp; stays readable on both light and dark backgrounds.
    const alpha = 0.08 + (value / 100) * 0.82;
    return { backgroundColor: `rgba(124, 58, 237, ${alpha.toFixed(3)})`, color: value >= 45 ? '#fff' : undefined };
}

/** Weekly cohorts by first activity and the share still active in each later week. */
export function RetentionCohorts({ cohorts }: { cohorts: CohortRow[] }) {
    const weeks = cohorts[0]?.retention.length ?? 0;
    const hasLearners = cohorts.some((cohort) => cohort.size > 0);

    return (
        <ReportPanel
            title="Giữ chân theo nhóm tuần"
            subtitle="Nhóm theo tuần hoạt động đầu tiên (thứ Hai – Chủ nhật, giờ Việt Nam)"
            icon={Repeat}
            definition="Mỗi hàng là nhóm học viên có hoạt động đầu tiên (học bài hoặc nộp bài) trong tuần đó. Ô T+k là phần trăm của nhóm còn hoạt động ở tuần thứ k sau tuần đầu. T+0 luôn là 100%. Ô trống là tuần chưa tới."
        >
            {!hasLearners ? (
                <EmptyNote>Không có học viên mới trong {cohorts.length} tuần gần đây.</EmptyNote>
            ) : (
                <div className="-mx-1 overflow-x-auto px-1 pb-1">
                    <table className="w-full min-w-[460px] border-separate border-spacing-[3px] text-center text-[11px] tabular-nums">
                        <caption className="sr-only">Tỷ lệ giữ chân học viên theo tuần</caption>
                        <thead>
                            <tr className="text-[10px] font-extrabold uppercase tracking-[0.08em] text-text-tertiary">
                                <th scope="col" className="px-2 py-1 text-left">Tuần đầu</th>
                                <th scope="col" className="px-1 py-1 text-right" title="Số học viên trong nhóm">HV</th>
                                {Array.from({ length: weeks }, (_, offset) => (
                                    <th key={offset} scope="col" className="px-1 py-1">T+{offset}</th>
                                ))}
                            </tr>
                        </thead>
                        <tbody>
                            {cohorts.map((cohort) => (
                                <tr key={cohort.week} className={cohort.size === 0 ? 'opacity-50' : ''}>
                                    <th scope="row" className="whitespace-nowrap px-2 py-1 text-left text-xs font-bold text-text-primary">
                                        {formatReportDay(cohort.week)}
                                    </th>
                                    <td className="px-1 py-1 text-right text-xs font-bold text-text-secondary">{cohort.size}</td>
                                    {cohort.retention.map((value, offset) => (
                                        <td
                                            key={offset}
                                            className={`h-8 min-w-[36px] rounded-lg font-bold ${value === null ? 'bg-transparent' : 'text-text-primary'}`}
                                            style={value === null || cohort.size === 0 ? undefined : cellStyle(value)}
                                            title={value === null ? undefined : `Tuần ${formatReportDay(cohort.week)}, T+${offset}: ${formatPercent(value)} của ${cohort.size} học viên`}
                                        >
                                            {value === null || cohort.size === 0 ? '' : `${Math.round(value)}%`}
                                        </td>
                                    ))}
                                </tr>
                            ))}
                        </tbody>
                    </table>
                </div>
            )}
        </ReportPanel>
    );
}
