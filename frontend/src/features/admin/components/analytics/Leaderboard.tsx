import { Trophy } from 'lucide-react';
import { EmptyNote, ReportPanel } from './ReportPanel';
import { formatCount, formatPercent } from './learningTypes';
import type { LeaderboardRow } from './operationsTypes';

const MEDALS = [
    'bg-amber-100 text-amber-700 dark:bg-amber-400/15 dark:text-amber-200',
    'bg-slate-200 text-slate-700 dark:bg-slate-400/15 dark:text-slate-200',
    'bg-orange-100 text-orange-700 dark:bg-orange-400/15 dark:text-orange-200',
];

/** Learners who solved the most distinct exercises in the window. */
export function Leaderboard({ rows, range }: { rows: LeaderboardRow[]; range: number }) {
    const top = Math.max(1, ...rows.map((row) => row.solved));

    return (
        <ReportPanel
            title="Bảng xếp hạng"
            subtitle={`${range} ngày qua · theo số bài khác nhau đã giải đúng`}
            icon={Trophy}
            definition="Bài đã giải = số bài khóa học và bài luyện tập khác nhau có ít nhất một lần nộp đạt trong kỳ (giải lại một bài không tính thêm). Hòa điểm thì xếp theo số ngày học, rồi ít lượt nộp hơn. Tỷ lệ đạt = lượt đạt / lượt đã chấm."
        >
            {rows.length === 0 ? (
                <EmptyNote>Chưa có học viên nào hoạt động trong kỳ này.</EmptyNote>
            ) : (
                <ol className="flex flex-col gap-1.5">
                    {rows.map((row, index) => (
                        <li key={row.userId} className="flex items-center gap-3 rounded-2xl px-2 py-2 transition hover:bg-slate-50 dark:hover:bg-white/[0.04]">
                            <span className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-[11px] font-black tabular-nums ${MEDALS[index] ?? 'bg-slate-100 text-text-tertiary dark:bg-white/[0.06]'}`}>
                                {index + 1}
                            </span>
                            <div className="min-w-0 flex-1">
                                <div className="flex items-baseline justify-between gap-2">
                                    <span className="truncate text-[13px] font-bold text-text-primary">{row.username}</span>
                                    <span className="shrink-0 text-[13px] font-black tabular-nums text-text-primary">
                                        {formatCount(row.solved)} <span className="text-[11px] font-semibold text-text-tertiary">bài</span>
                                    </span>
                                </div>
                                <div className="mt-1 h-1 overflow-hidden rounded-full bg-slate-100 dark:bg-white/[0.06]" aria-hidden="true">
                                    <div className="h-full rounded-full bg-gradient-to-r from-violet-500 to-indigo-500" style={{ width: `${(row.solved / top) * 100}%` }} />
                                </div>
                                <p className="mt-1 text-[10px] tabular-nums text-text-tertiary">
                                    {formatCount(row.activeDays)} ngày học · {formatCount(row.submissions)} lượt nộp · đạt {formatPercent(row.passRate)}
                                </p>
                            </div>
                        </li>
                    ))}
                </ol>
            )}
        </ReportPanel>
    );
}
