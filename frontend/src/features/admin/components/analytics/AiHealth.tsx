import { Bot } from 'lucide-react';
import { EmptyNote, ReportPanel } from './ReportPanel';
import { formatReportDay } from './reportTypes';
import { formatCount, formatPercent } from './learningTypes';
import { formatLatency, httpLabel } from './operationsTypes';
import type { OperationsReport } from './operationsTypes';

/** Failure rate tone: what an on-call admin should look at first. */
const failureTone = (rate: number) => (rate >= 30 ? 'bg-rose-500' : rate >= 10 ? 'bg-amber-500' : 'bg-emerald-500');

function Stat({ label, value, note, alert }: { label: string; value: string; note?: string; alert?: boolean }) {
    return (
        <div className={`rounded-2xl p-3 ${alert ? 'bg-rose-50 dark:bg-rose-500/10' : 'bg-slate-50 dark:bg-white/[0.04]'}`}>
            <dt className="text-[11px] font-bold text-text-tertiary">{label}</dt>
            <dd className={`mt-1 text-lg font-black tabular-nums ${alert ? 'text-rose-600 dark:text-rose-300' : 'text-text-primary'}`}>{value}</dd>
            {note && <dd className="text-[10px] text-text-tertiary">{note}</dd>}
        </div>
    );
}

/** Daily AI calls, failed part stacked on top, so outages stand out. */
function CallBars({ series }: { series: OperationsReport['ai']['series'] }) {
    const max = Math.max(1, ...series.map((day) => day.calls));
    return (
        <div>
            <div className="flex h-24 items-end gap-[2px]" role="img" aria-label="Số lượt gọi AI mỗi ngày, phần lỗi tô đỏ">
                {series.map((day) => (
                    <div
                        key={day.date}
                        className="flex h-full min-w-0 flex-1 flex-col justify-end"
                        title={`${formatReportDay(day.date)}: ${day.calls} lượt, ${day.failed} lỗi`}
                    >
                        <div className="w-full rounded-t-[3px] bg-rose-400/90" style={{ height: `${(day.failed / max) * 100}%` }} />
                        <div className="w-full bg-violet-400/80 dark:bg-violet-400/70" style={{ height: `${((day.calls - day.failed) / max) * 100}%` }} />
                    </div>
                ))}
            </div>
            <div className="mt-1.5 flex justify-between text-[10px] tabular-nums text-text-tertiary">
                <span>{series[0] && formatReportDay(series[0].date)}</span>
                <span className="flex items-center gap-3">
                    <span className="flex items-center gap-1"><span className="h-2 w-2 rounded-sm bg-violet-400" aria-hidden="true" />Thành công</span>
                    <span className="flex items-center gap-1"><span className="h-2 w-2 rounded-sm bg-rose-400" aria-hidden="true" />Lỗi</span>
                </span>
                <span>{series.at(-1) && formatReportDay(series.at(-1)!.date)}</span>
            </div>
        </div>
    );
}

/** Health of the AI providers behind the tutor and code review. */
export function AiHealth({ ai, range }: { ai: OperationsReport['ai']; range: number }) {
    const successDelta = ai.successRate !== null && ai.previousSuccessRate !== null
        ? Math.round((ai.successRate - ai.previousSuccessRate) * 10) / 10
        : null;

    return (
        <ReportPanel
            title="Sức khỏe AI"
            subtitle={`${range} ngày qua · mọi lượt gọi tới nhà cung cấp AI`}
            icon={Bot}
            definition="Mỗi lượt gọi tới nhà cung cấp AI (kể cả lượt thử lại sau khi lỗi) được ghi lại. Tỷ lệ thành công = lượt thành công / tổng lượt. Độ trễ chỉ tính lượt thành công, theo trung vị (P50) và phân vị 95 (P95: 95% lượt nhanh hơn mức này)."
        >
            {ai.calls === 0 ? (
                <EmptyNote>Không có lượt gọi AI nào trong kỳ này.</EmptyNote>
            ) : (
                <div className="flex flex-col gap-5">
                    <dl className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                        <Stat label="Lượt gọi" value={formatCount(ai.calls)} note={`kỳ trước ${formatCount(ai.previousCalls)}`} />
                        <Stat
                            label="Thành công"
                            value={formatPercent(ai.successRate)}
                            note={successDelta === null ? 'kỳ trước: —' : `${successDelta >= 0 ? '+' : ''}${formatCount(successDelta)} điểm % so với kỳ trước`}
                            alert={ai.successRate !== null && ai.successRate < 90}
                        />
                        <Stat label="Độ trễ P50" value={formatLatency(ai.p50LatencyMs)} />
                        <Stat label="Độ trễ P95" value={formatLatency(ai.p95LatencyMs)} alert={ai.p95LatencyMs !== null && ai.p95LatencyMs > 15000} />
                    </dl>

                    <CallBars series={ai.series} />

                    <div className="-mx-1 overflow-x-auto px-1">
                        <table className="w-full min-w-[420px] text-left text-xs">
                            <thead>
                                <tr className="border-b border-slate-100 text-[10px] font-extrabold uppercase tracking-[0.08em] text-text-tertiary dark:border-white/[0.06]">
                                    <th scope="col" className="py-2 pr-3">Nhà cung cấp</th>
                                    <th scope="col" className="px-2 py-2 text-right">Lượt</th>
                                    <th scope="col" className="w-[38%] px-2 py-2">Tỷ lệ lỗi</th>
                                    <th scope="col" className="py-2 pl-2 text-right">P95</th>
                                </tr>
                            </thead>
                            <tbody className="divide-y divide-slate-100 dark:divide-white/[0.06]">
                                {ai.byProvider.map((row) => (
                                    <tr key={row.provider}>
                                        <td className="py-2.5 pr-3 font-bold text-text-primary">{row.provider}</td>
                                        <td className="px-2 py-2.5 text-right font-semibold tabular-nums text-text-secondary">{formatCount(row.calls)}</td>
                                        <td className="px-2 py-2.5">
                                            <div className="flex items-center gap-2">
                                                <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-slate-100 dark:bg-white/[0.06]" aria-hidden="true">
                                                    <div className={`h-full rounded-full ${failureTone(row.failureRate)}`} style={{ width: `${row.failureRate}%` }} />
                                                </div>
                                                <span className="w-12 text-right font-black tabular-nums text-text-primary">{formatPercent(row.failureRate)}</span>
                                            </div>
                                        </td>
                                        <td className="py-2.5 pl-2 text-right font-semibold tabular-nums text-text-secondary">{formatLatency(row.p95LatencyMs)}</td>
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    </div>

                    {ai.topErrors.length > 0 && (
                        <div>
                            <p className="text-[11px] font-extrabold uppercase tracking-[0.08em] text-text-tertiary">Lỗi thường gặp</p>
                            <ul className="mt-2 flex flex-wrap gap-2">
                                {ai.topErrors.map((error) => (
                                    <li key={error.statusCode} className="rounded-xl border border-slate-200 px-2.5 py-1.5 text-xs dark:border-white/10">
                                        <strong className="font-black tabular-nums text-text-primary">{error.statusCode}</strong>
                                        <span className="ml-1.5 text-text-secondary">{httpLabel(error.statusCode)}</span>
                                        <span className="ml-1.5 tabular-nums text-text-tertiary">× {formatCount(error.count)}</span>
                                    </li>
                                ))}
                            </ul>
                        </div>
                    )}
                </div>
            )}
        </ReportPanel>
    );
}

export { Stat as HealthStat };
