import { Gauge, UserPlus } from 'lucide-react';
import { ReportPanel } from './ReportPanel';
import { HealthStat } from './AiHealth';
import { formatReportDay } from './reportTypes';
import { formatCount, formatPercent } from './learningTypes';
import { formatLatency } from './operationsTypes';
import type { OperationsReport } from './operationsTypes';

/** Is the grader keeping up, and how fast does learners' code run. */
export function GradingHealth({ grading, range }: { grading: OperationsReport['grading']; range: number }) {
    return (
        <ReportPanel
            title="Sức khỏe chấm bài"
            subtitle={`${range} ngày qua · bài khóa học và luyện tập của học viên`}
            icon={Gauge}
            definition={`Bài kẹt: bài vẫn ở trạng thái chờ chấm sau ${grading.stuckAfterMinutes} phút. Thời gian chạy là thời gian trung bình mỗi test case của bài đã chấm (P50 trung vị, P95 phân vị 95). Lỗi hạ tầng: lượt chấm thất bại do hệ thống, trên tổng lượt chạy/nộp thật.`}
        >
            <dl className="grid grid-cols-2 gap-3">
                <HealthStat label="Bài đã nộp" value={formatCount(grading.submissions)} />
                <HealthStat
                    label="Bài kẹt chờ chấm"
                    value={formatCount(grading.stuckPending)}
                    note={`quá ${grading.stuckAfterMinutes} phút`}
                    alert={grading.stuckPending > 0}
                />
                <HealthStat label="Thời gian chạy P50" value={formatLatency(grading.runtimeP50Ms)} note={`mỗi test · n = ${formatCount(grading.runtimeN)}`} />
                <HealthStat label="Thời gian chạy P95" value={formatLatency(grading.runtimeP95Ms)} note="mỗi test" />
                <HealthStat
                    label="Lỗi hạ tầng chấm"
                    value={formatPercent(grading.infraRate)}
                    note={`${formatCount(grading.infraErrors)} / ${formatCount(grading.interactions)} lượt`}
                    alert={grading.infraRate !== null && grading.infraRate >= 1}
                />
            </dl>
        </ReportPanel>
    );
}

/** New accounts per day in the window. */
export function SignupTrend({ signups, range }: { signups: OperationsReport['signups']; range: number }) {
    const max = Math.max(1, ...signups.series.map((day) => day.students + day.staff));
    const change = signups.previousStudents > 0
        ? Math.round(((signups.students - signups.previousStudents) / signups.previousStudents) * 100)
        : null;

    return (
        <ReportPanel
            title="Đăng ký mới"
            subtitle={`${range} ngày qua · tài khoản tạo mới`}
            icon={UserPlus}
            definition="Số tài khoản được tạo mỗi ngày (giờ Việt Nam). Nhân sự gồm giáo viên và quản trị viên. So sánh với kỳ liền trước chỉ tính học viên."
        >
            <div className="flex h-full flex-col">
            <div className="flex flex-wrap items-end gap-x-3 gap-y-1">
                <p className="text-[32px] font-black leading-none tracking-[-0.04em] text-text-primary tabular-nums">{formatCount(signups.students)}</p>
                <p className="pb-1 text-xs text-text-tertiary">
                    học viên · kỳ trước {formatCount(signups.previousStudents)}
                    {change !== null && <span className="font-bold text-text-secondary"> ({change > 0 ? '+' : ''}{change}%)</span>}
                    {signups.staff > 0 && <> · {formatCount(signups.staff)} nhân sự</>}
                </p>
            </div>
            <div className="mt-4 flex min-h-16 flex-1 items-end gap-[2px]" role="img" aria-label="Số tài khoản mới mỗi ngày">
                {signups.series.map((day) => (
                    <div key={day.date} className="flex h-full min-w-0 flex-1 flex-col justify-end" title={`${formatReportDay(day.date)}: ${day.students} học viên, ${day.staff} nhân sự`}>
                        <div className="w-full rounded-t-[3px] bg-sky-400" style={{ height: `${(day.staff / max) * 100}%` }} />
                        <div className={`w-full ${day.students + day.staff === 0 ? 'h-[2px] bg-slate-200 dark:bg-white/10' : 'bg-violet-500'}`} style={day.students + day.staff === 0 ? undefined : { height: `${(day.students / max) * 100}%` }} />
                    </div>
                ))}
            </div>
            <div className="mt-1.5 flex justify-between text-[10px] tabular-nums text-text-tertiary">
                <span>{signups.series[0] && formatReportDay(signups.series[0].date)}</span>
                <span>{signups.series.at(-1) && formatReportDay(signups.series.at(-1)!.date)}</span>
            </div>
            </div>
        </ReportPanel>
    );
}
