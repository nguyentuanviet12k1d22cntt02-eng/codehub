import { Bug, Lightbulb, ServerCrash } from 'lucide-react';
import { EmptyNote, ReportPanel } from './ReportPanel';
import { ERROR_LABELS, formatCount, formatPercent } from './learningTypes';
import type { LearningReport } from './learningTypes';

const labelOf = (type: string) => ERROR_LABELS[type] ?? { label: type, color: '#94a3b8' };

/** Which mistakes learners make, separate from failures of the grading system itself. */
export function ErrorBreakdown({ errors, range }: { errors: LearningReport['errors']; range: number }) {
    return (
        <ReportPanel
            title="Loại lỗi của học viên"
            subtitle={`${range} ngày qua · ${formatCount(errors.interactions)} lượt chạy/nộp được ghi nhận`}
            icon={Bug}
            definition="Phân loại lỗi trong các lượt chạy và nộp bài thật của học viên (không tính dữ liệu mô phỏng). Lỗi hạ tầng chấm bài là lỗi của hệ thống, không phải của học viên, nên được tách riêng."
        >
            {errors.total === 0 ? (
                <EmptyNote>Không có lỗi nào được ghi nhận trong kỳ này.</EmptyNote>
            ) : (
                <>
                    <div className="flex h-3 overflow-hidden rounded-full bg-slate-100 dark:bg-white/[0.06]" role="img" aria-label="Tỷ trọng các loại lỗi">
                        {errors.byType.map((item) => (
                            <div key={item.type} style={{ width: `${item.share}%`, backgroundColor: labelOf(item.type).color }} title={`${labelOf(item.type).label}: ${formatPercent(item.share)}`} />
                        ))}
                    </div>
                    <ul className="mt-4 flex flex-col gap-2.5">
                        {errors.byType.map((item) => (
                            <li key={item.type} className="flex items-center justify-between gap-3 text-[13px]">
                                <span className="flex min-w-0 items-center gap-2">
                                    <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ backgroundColor: labelOf(item.type).color }} aria-hidden="true" />
                                    <span className="truncate font-semibold text-text-primary">{labelOf(item.type).label}</span>
                                </span>
                                <span className="shrink-0 tabular-nums">
                                    <strong className="font-black text-text-primary">{formatPercent(item.share)}</strong>
                                    <span className="ml-2 text-xs text-text-tertiary">{formatCount(item.count)} lượt</span>
                                </span>
                            </li>
                        ))}
                    </ul>
                </>
            )}

            <dl className="mt-5 grid grid-cols-2 gap-3 border-t border-slate-100 pt-4 dark:border-white/[0.06]">
                <div className="rounded-2xl bg-slate-50 p-3 dark:bg-white/[0.04]">
                    <dt className="flex items-center gap-1.5 text-[11px] font-bold text-text-tertiary">
                        <Lightbulb className="h-3.5 w-3.5 text-amber-500" aria-hidden="true" /> Có dùng gợi ý
                    </dt>
                    <dd className="mt-1 text-lg font-black tabular-nums text-text-primary">{formatPercent(errors.withHintsShare)}</dd>
                    <dd className="text-[10px] text-text-tertiary">trên tổng số lượt</dd>
                </div>
                <div className={`rounded-2xl p-3 ${errors.infraErrors > 0 ? 'bg-rose-50 dark:bg-rose-500/10' : 'bg-slate-50 dark:bg-white/[0.04]'}`}>
                    <dt className="flex items-center gap-1.5 text-[11px] font-bold text-text-tertiary">
                        <ServerCrash className={`h-3.5 w-3.5 ${errors.infraErrors > 0 ? 'text-rose-500' : 'text-slate-400'}`} aria-hidden="true" /> Lỗi hạ tầng chấm
                    </dt>
                    <dd className={`mt-1 text-lg font-black tabular-nums ${errors.infraErrors > 0 ? 'text-rose-600 dark:text-rose-300' : 'text-text-primary'}`}>
                        {formatCount(errors.infraErrors)}
                    </dd>
                    <dd className="text-[10px] text-text-tertiary">không tính vào lỗi học viên</dd>
                </div>
            </dl>
        </ReportPanel>
    );
}
