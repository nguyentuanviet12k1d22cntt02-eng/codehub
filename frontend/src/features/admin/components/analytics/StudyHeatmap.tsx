import { Clock3 } from 'lucide-react';
import { EmptyNote, ReportPanel } from './ReportPanel';
import { formatCount } from './learningTypes';
import { WEEKDAY_LABELS, WEEKDAY_SHORT } from './operationsTypes';
import type { OperationsReport } from './operationsTypes';

const HOURS = Array.from({ length: 24 }, (_, hour) => hour);

/** When learners study: activity by weekday and hour, Vietnam time. */
export function StudyHeatmap({ heatmap, range }: { heatmap: OperationsReport['heatmap']; range: number }) {
    const max = Math.max(1, ...heatmap.cells.flat());
    const peak = heatmap.peak;

    return (
        <ReportPanel
            title="Giờ học trong tuần"
            subtitle={`${range} ngày qua · lượt nộp bài và cập nhật bài học, giờ Việt Nam`}
            icon={Clock3}
            definition="Mỗi ô đếm số hoạt động của học viên (nộp bài khóa học, luyện tập, cập nhật tiến độ bài học) theo thứ trong tuần và giờ trong ngày. Ô càng đậm càng nhiều hoạt động. Hữu ích để chọn giờ gửi thông báo hoặc giờ bảo trì."
            aside={peak && (
                <span className="rounded-full bg-violet-50 px-2.5 py-1 text-[11px] font-bold text-violet-700 dark:bg-violet-500/10 dark:text-violet-200">
                    Cao điểm: {WEEKDAY_LABELS[peak.weekday]}, {peak.hour}h–{peak.hour + 1}h
                </span>
            )}
        >
            {heatmap.total === 0 ? (
                <EmptyNote>Chưa có hoạt động nào trong kỳ này.</EmptyNote>
            ) : (
                <div className="-mx-1 overflow-x-auto px-1 pb-1">
                    <div className="grid min-w-[440px] grid-cols-[24px_repeat(24,minmax(0,1fr))] gap-[3px]" role="table" aria-label="Số hoạt động theo thứ và giờ">
                        <div role="row" className="contents">
                            <span role="columnheader" />
                            {HOURS.map((hour) => (
                                <span key={hour} role="columnheader" className="text-center text-[9px] font-bold tabular-nums text-text-tertiary">
                                    {hour % 3 === 0 ? hour : ''}
                                </span>
                            ))}
                        </div>
                        {heatmap.cells.map((hours, weekday) => (
                            <div key={weekday} role="row" className="contents">
                                <span role="rowheader" className="flex items-center text-[10px] font-extrabold text-text-tertiary">{WEEKDAY_SHORT[weekday]}</span>
                                {hours.map((count, hour) => (
                                    <span
                                        key={hour}
                                        role="cell"
                                        className={`aspect-square rounded-[4px] ${count === 0 ? 'bg-slate-100 dark:bg-white/[0.04]' : ''}`}
                                        style={count === 0 ? undefined : { backgroundColor: `rgba(124, 58, 237, ${(0.15 + (count / max) * 0.85).toFixed(3)})` }}
                                        title={`${WEEKDAY_LABELS[weekday]}, ${hour}h–${hour + 1}h: ${count} hoạt động`}
                                        aria-label={`${WEEKDAY_LABELS[weekday]} ${hour} giờ: ${count}`}
                                    />
                                ))}
                            </div>
                        ))}
                    </div>
                    <div className="mt-3 flex items-center justify-end gap-2 text-[10px] text-text-tertiary">
                        <span>Ít</span>
                        {[0.15, 0.36, 0.58, 0.79, 1].map((alpha) => (
                            <span key={alpha} className="h-2.5 w-2.5 rounded-[3px]" style={{ backgroundColor: `rgba(124, 58, 237, ${alpha})` }} aria-hidden="true" />
                        ))}
                        <span>Nhiều</span>
                        <span className="ml-2">· tổng {formatCount(heatmap.total)} hoạt động</span>
                    </div>
                </div>
            )}
        </ReportPanel>
    );
}
