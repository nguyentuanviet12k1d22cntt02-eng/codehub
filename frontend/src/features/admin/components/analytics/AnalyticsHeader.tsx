import { CalendarRange, Download, Printer, RefreshCw } from 'lucide-react';
import { REPORT_RANGES, formatReportDay } from './reportTypes';
import type { AnalyticsReport, ReportRange } from './reportTypes';

interface AnalyticsHeaderProps {
    range: ReportRange;
    onRangeChange: (range: ReportRange) => void;
    onRefresh: () => void;
    refreshing: boolean;
    report: AnalyticsReport | null;
    onExportCsv: () => void;
    onPrint: () => void;
}

const SECONDARY_BUTTON = 'inline-flex min-h-11 cursor-pointer items-center gap-2 rounded-2xl border border-slate-200 bg-white px-4 text-xs font-extrabold text-slate-700 shadow-sm transition hover:border-violet-300 hover:text-violet-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-500 disabled:cursor-not-allowed disabled:opacity-50 dark:border-white/10 dark:bg-bg-secondary dark:text-slate-200';

/** Title, the time window shared by the whole page, and when the numbers were computed. */
export function AnalyticsHeader({ range, onRangeChange, onRefresh, refreshing, report, onExportCsv, onPrint }: AnalyticsHeaderProps) {
    const updatedAt = report ? new Date(report.generatedAt).toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' }) : null;

    return (
        <header className="flex flex-col gap-5 lg:flex-row lg:items-end lg:justify-between">
            <div className="min-w-0">
                <p className="text-[10px] font-extrabold uppercase tracking-[0.18em] text-violet-600 dark:text-violet-300">Báo cáo học tập</p>
                <h1 className="mt-2 text-[28px] font-black leading-tight tracking-[-0.04em] text-text-primary sm:text-[32px]">Báo cáo &amp; Thống kê</h1>
                {report ? (
                    <p className="mt-2 flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-text-secondary">
                        <CalendarRange className="h-4 w-4 text-text-tertiary" aria-hidden="true" />
                        <span>
                            <strong className="font-bold text-text-primary">{formatReportDay(report.current.from)} – {formatReportDay(report.current.to)}</strong>
                            {' '}so với {formatReportDay(report.previous.from)} – {formatReportDay(report.previous.to)}
                        </span>
                        <span className="text-text-tertiary">· giờ Việt Nam · cập nhật lúc {updatedAt}</span>
                    </p>
                ) : (
                    <p className="mt-2 text-sm text-text-secondary">Theo dõi mức độ tham gia và kết quả học tập của học viên.</p>
                )}
            </div>

            <div className="flex flex-wrap items-center gap-2.5 print:hidden">
                <div role="radiogroup" aria-label="Khoảng thời gian" className="inline-flex rounded-2xl border border-slate-200 bg-white p-1 shadow-sm dark:border-white/10 dark:bg-bg-secondary">
                    {REPORT_RANGES.map((option) => {
                        const active = option.value === range;
                        return (
                            <button
                                key={option.value}
                                type="button"
                                role="radio"
                                aria-checked={active}
                                onClick={() => onRangeChange(option.value)}
                                className={`min-h-9 cursor-pointer rounded-xl px-3.5 text-xs font-extrabold transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-500 ${active
                                    ? 'bg-gradient-to-r from-violet-600 to-indigo-600 text-white shadow-[0_8px_20px_-10px_rgba(79,70,229,0.8)]'
                                    : 'text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-white/[0.06]'
                                    }`}
                            >
                                {option.label}
                            </button>
                        );
                    })}
                </div>
                <button
                    type="button"
                    onClick={onRefresh}
                    disabled={refreshing}
                    className="inline-flex min-h-11 cursor-pointer items-center gap-2 rounded-2xl border border-slate-200 bg-white px-4 text-xs font-extrabold text-slate-700 shadow-sm transition hover:border-violet-300 hover:text-violet-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-500 disabled:cursor-wait disabled:opacity-70 dark:border-white/10 dark:bg-bg-secondary dark:text-slate-200"
                >
                    <RefreshCw className={`h-4 w-4 ${refreshing ? 'animate-spin' : ''}`} aria-hidden="true" />
                    {refreshing ? 'Đang cập nhật…' : 'Cập nhật'}
                </button>
                <button
                    type="button"
                    onClick={onExportCsv}
                    disabled={!report}
                    className={SECONDARY_BUTTON}
                    title="Tải toàn bộ số liệu trên trang dưới dạng CSV (mở được bằng Excel)"
                >
                    <Download className="h-4 w-4" aria-hidden="true" />
                    CSV
                </button>
                <button
                    type="button"
                    onClick={onPrint}
                    disabled={!report}
                    className={SECONDARY_BUTTON}
                    title="In báo cáo hoặc lưu thành PDF"
                >
                    <Printer className="h-4 w-4" aria-hidden="true" />
                    In / PDF
                </button>
            </div>
        </header>
    );
}
