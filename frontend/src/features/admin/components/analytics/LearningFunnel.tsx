import { Filter } from 'lucide-react';
import { EmptyNote, ReportPanel } from './ReportPanel';
import { FUNNEL_LABELS, formatCount, formatPercent } from './learningTypes';
import type { LearningReport } from './learningTypes';

const BAR_SHADES = ['bg-violet-600', 'bg-violet-500', 'bg-violet-400', 'bg-indigo-400', 'bg-emerald-500'];

/** Learner–course pairs moving from joining a course to its certificate (all time). */
export function LearningFunnel({ funnel }: { funnel: LearningReport['funnel'] }) {
    const top = funnel[0]?.count ?? 0;
    const pct = (part: number, whole: number) => (whole > 0 ? Math.round((part / whole) * 1000) / 10 : null);

    return (
        <ReportPanel
            title="Phễu học tập"
            subtitle="Tính trên toàn bộ thời gian, mỗi cặp học viên – khóa học là một lượt"
            icon={Filter}
            definition="Mỗi học viên được tính riêng cho từng khóa họ tham gia (đã ghi danh hoặc đã học/nộp bài trong khóa). Tỷ lệ chuyển đổi so với bước liền trước; tỷ lệ bên dưới thanh so với bước đầu tiên."
        >
            {top === 0 ? (
                <EmptyNote>Chưa có học viên nào tham gia khóa học.</EmptyNote>
            ) : (
                <ol className="flex flex-col gap-3.5">
                    {funnel.map((stage, index) => {
                        const meta = FUNNEL_LABELS[stage.key];
                        const ofTop = pct(stage.count, top) ?? 0;
                        const fromPrevious = index > 0 ? pct(stage.count, funnel[index - 1].count) : null;
                        return (
                            <li key={stage.key}>
                                <div className="flex items-baseline justify-between gap-3">
                                    <span className="min-w-0 text-[13px] font-bold text-text-primary" title={meta.hint}>
                                        {meta.label}
                                    </span>
                                    <span className="flex shrink-0 items-baseline gap-2 tabular-nums">
                                        {index > 0 && (
                                            <span className="text-[11px] font-semibold text-text-tertiary" title="Chuyển đổi từ bước trước">
                                                ↳ {formatPercent(fromPrevious)}
                                            </span>
                                        )}
                                        <strong className="text-sm font-black text-text-primary">{formatCount(stage.count)}</strong>
                                    </span>
                                </div>
                                <div className="mt-1.5 h-2.5 overflow-hidden rounded-full bg-slate-100 dark:bg-white/[0.06]" aria-hidden="true">
                                    <div
                                        className={`h-full rounded-full ${BAR_SHADES[index] ?? 'bg-violet-400'} transition-[width] duration-500`}
                                        style={{ width: `${Math.max(stage.count > 0 ? 1.5 : 0, ofTop)}%` }}
                                    />
                                </div>
                                <p className="mt-1 text-[11px] text-text-tertiary">{meta.hint} · {formatPercent(ofTop)} tổng</p>
                            </li>
                        );
                    })}
                </ol>
            )}
        </ReportPanel>
    );
}
