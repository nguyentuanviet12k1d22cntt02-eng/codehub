import { Mountain } from 'lucide-react';
import { EmptyNote, ReportPanel } from './ReportPanel';
import { formatPercent } from './learningTypes';
import type { LearningReport } from './learningTypes';

/** Pass rate with its 95% interval drawn on a 0–100 track. */
function IntervalBar({ low, high, rate }: { low: number; high: number; rate: number }) {
    const tone = high < 50 ? 'bg-rose-500' : rate < 50 ? 'bg-amber-500' : 'bg-emerald-500';
    return (
        <div className="relative h-2 w-full min-w-[72px] rounded-full bg-slate-100 dark:bg-white/[0.06]" aria-hidden="true">
            <div className={`absolute inset-y-0 rounded-full opacity-30 ${tone}`} style={{ left: `${low}%`, width: `${Math.max(1, high - low)}%` }} />
            <div className={`absolute top-1/2 h-3 w-3 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-white shadow dark:border-slate-900 ${tone}`} style={{ left: `${rate}%` }} />
        </div>
    );
}

/** Exercises with the lowest pass rates in the window, ranked by the upper end of their interval. */
export function HardestExercises({ hardest, range }: { hardest: LearningReport['hardest']; range: number }) {
    return (
        <ReportPanel
            title="Bài tập khó nhất"
            subtitle={`${range} ngày qua · chỉ xếp hạng bài có từ ${hardest.minLearners} học viên trở lên`}
            icon={Mountain}
            definition="Tỷ lệ đạt = số học viên đã đạt / số học viên đã nộp bài trong kỳ (bỏ bài đang chờ chấm). Thanh mờ là khoảng tin cậy 95% (Wilson); bài được xếp theo cận trên, nên một bài chỉ đứng đầu khi ngay cả trường hợp lạc quan nhất cũng thấp. Số lần nộp là trung vị số lần nộp đến khi đạt."
            aside={
                <span className="rounded-full bg-slate-100 px-2.5 py-1 text-[11px] font-bold text-text-secondary dark:bg-white/[0.06]">
                    {hardest.rankedExercises} bài đủ mẫu
                </span>
            }
        >
            {hardest.items.length === 0 ? (
                <EmptyNote>Chưa có bài nào đủ {hardest.minLearners} học viên trong kỳ này để xếp hạng.</EmptyNote>
            ) : (
                <div className="-mx-1 overflow-x-auto px-1">
                    <table className="w-full min-w-[460px] text-left text-xs">
                        <thead>
                            <tr className="border-b border-slate-100 text-[10px] font-extrabold uppercase tracking-[0.08em] text-text-tertiary dark:border-white/[0.06]">
                                <th scope="col" className="py-2 pr-3">Bài tập</th>
                                <th scope="col" className="px-2 py-2 text-right">Học viên</th>
                                <th scope="col" className="px-2 py-2 text-right">Tỷ lệ đạt</th>
                                <th scope="col" className="w-[26%] px-2 py-2" title="Khoảng tin cậy 95% (Wilson)">KTC 95%</th>
                                <th scope="col" className="py-2 pl-2 text-right">Lần nộp</th>
                            </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100 dark:divide-white/[0.06]">
                            {hardest.items.map((item) => (
                                <tr key={item.exerciseId}>
                                    <td className="max-w-[220px] py-2.5 pr-3">
                                        <p className="truncate font-bold text-text-primary" title={item.title}>{item.title}</p>
                                        <p className="truncate text-[11px] text-text-tertiary" title={`${item.courseTitle} · ${item.lessonTitle}`}>{item.lessonTitle}</p>
                                    </td>
                                    <td className="px-2 py-2.5 text-right font-semibold tabular-nums text-text-secondary">
                                        {item.passedLearners}/{item.learners}
                                    </td>
                                    <td className="px-2 py-2.5 text-right font-black tabular-nums text-text-primary">{formatPercent(item.passRate)}</td>
                                    <td className="px-2 py-2.5">
                                        <IntervalBar low={item.ciLow} high={item.ciHigh} rate={item.passRate} />
                                        <p className="mt-1 text-[10px] tabular-nums text-text-tertiary">{Math.round(item.ciLow)}–{Math.round(item.ciHigh)}%</p>
                                    </td>
                                    <td className="py-2.5 pl-2 text-right font-semibold tabular-nums text-text-secondary">
                                        {item.medianAttemptsToPass === null ? '—' : item.medianAttemptsToPass}
                                    </td>
                                </tr>
                            ))}
                        </tbody>
                    </table>
                </div>
            )}
            {hardest.belowMinSample > 0 && (
                <p className="mt-3 text-[11px] text-text-tertiary">
                    {hardest.belowMinSample} bài khác có dưới {hardest.minLearners} học viên nên chưa đủ cơ sở để đánh giá độ khó.
                </p>
            )}
        </ReportPanel>
    );
}
