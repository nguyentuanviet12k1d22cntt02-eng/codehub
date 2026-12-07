import { useEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { adminApi } from '../services/adminApi';
import { DashboardLoader } from '../components/dashboard/DashboardLoader';
import { AnalyticsHeader } from '../components/analytics/AnalyticsHeader';
import { ReportKpis } from '../components/analytics/ReportKpis';
import type { AnalyticsReport, ReportRange } from '../components/analytics/reportTypes';
import { LearningFunnel } from '../components/analytics/LearningFunnel';
import { RetentionCohorts } from '../components/analytics/RetentionCohorts';
import { HardestExercises } from '../components/analytics/HardestExercises';
import { ErrorBreakdown } from '../components/analytics/ErrorBreakdown';
import { CourseComparison } from '../components/analytics/CourseComparison';
import type { LearningReport } from '../components/analytics/learningTypes';
import { StudyHeatmap } from '../components/analytics/StudyHeatmap';
import { Leaderboard } from '../components/analytics/Leaderboard';
import { AiHealth } from '../components/analytics/AiHealth';
import { GradingHealth, SignupTrend } from '../components/analytics/GradingHealth';
import type { OperationsReport } from '../components/analytics/operationsTypes';
import { buildReportCsv, downloadReportCsv } from '../components/analytics/reportExport';

/** A failing section should not hide the others, so each one degrades to null. */
function optional<T>(request: Promise<T>, name: string) {
    return request.catch((error: unknown) => {
        console.error(`Failed to load ${name}:`, error);
        return null;
    });
}

function SectionLabel({ eyebrow, title, children }: { eyebrow: string; title: string; children?: ReactNode }) {
    return (
        <div className="mt-2 flex flex-wrap items-end justify-between gap-2 border-b border-slate-200/80 pb-3 dark:border-white/10">
            <div>
                <p className="text-[10px] font-extrabold uppercase tracking-[0.18em] text-violet-600 dark:text-violet-300">{eyebrow}</p>
                <h2 className="mt-1 text-xl font-black tracking-[-0.03em] text-text-primary">{title}</h2>
            </div>
            {children && <p className="text-xs text-text-tertiary">{children}</p>}
        </div>
    );
}

export default function Analytics() {
    const [loading, setLoading] = useState(true);
    // The loader stays until its runner reaches the flag, even after the data arrived.
    const [revealed, setRevealed] = useState(false);
    const [refreshing, setRefreshing] = useState(false);
    const [range, setRange] = useState<ReportRange>(30);
    const [report, setReport] = useState<AnalyticsReport | null>(null);
    const [learning, setLearning] = useState<LearningReport | null>(null);
    const [operations, setOperations] = useState<OperationsReport | null>(null);
    const hasDataRef = useRef(false);

    const loadAnalytics = async (nextRange: ReportRange) => {
        const hasData = hasDataRef.current;
        try {
            if (hasData) setRefreshing(true);
            else setLoading(true);
            const [nextReport, nextLearning, nextOperations] = await Promise.all([
                optional<AnalyticsReport>(adminApi.getAnalyticsReport(nextRange), 'analytics report'),
                optional<LearningReport>(adminApi.getLearningAnalytics(nextRange), 'learning analytics'),
                optional<OperationsReport>(adminApi.getOperationsAnalytics(nextRange), 'operations analytics'),
            ]);
            setReport(nextReport);
            setLearning(nextLearning);
            setOperations(nextOperations);
            hasDataRef.current = true;
        } finally {
            setLoading(false);
            setRefreshing(false);
        }
    };

    useEffect(() => {
        // Fetch the report once when the page mounts.
        void loadAnalytics(30);
    }, []);

    const changeRange = (nextRange: ReportRange) => {
        if (nextRange === range) return;
        setRange(nextRange);
        void loadAnalytics(nextRange);
    };

    const exportCsv = () => downloadReportCsv(buildReportCsv(report, learning, operations), range, report?.current.to);

    if (loading || !revealed) {
        return (
            <DashboardLoader
                finished={!loading}
                onFinish={() => setRevealed(true)}
                eyebrow="Báo cáo học tập"
                title="Đang tổng hợp báo cáo"
            />
        );
    }

    const fade = `transition-opacity ${refreshing ? 'opacity-60' : ''}`;

    return (
        <div className="analytics-report mx-auto flex w-full max-w-[1480px] animate-fadeIn flex-col gap-6 text-left">
            <AnalyticsHeader
                range={range}
                onRangeChange={changeRange}
                onRefresh={() => void loadAnalytics(range)}
                refreshing={refreshing}
                report={report}
                onExportCsv={exportCsv}
                onPrint={() => window.print()}
            />

            {report ? (
                <div className={fade}>
                    <ReportKpis report={report} />
                </div>
            ) : (
                <p className="rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm font-semibold text-rose-700 dark:border-rose-500/20 dark:bg-rose-500/10 dark:text-rose-200">
                    Chưa tải được báo cáo. Hãy bấm Cập nhật để thử lại.
                </p>
            )}

            {learning && (
                <section className={`flex flex-col gap-6 ${fade}`} aria-label="Phân tích học tập">
                    <SectionLabel eyebrow="Học tập" title="Học viên tiến bộ thế nào">
                        Phễu và so sánh khóa tính toàn thời gian; các khối khác theo kỳ đã chọn
                    </SectionLabel>
                    <div className="grid grid-cols-1 gap-6 xl:grid-cols-12">
                        <div className="min-w-0 xl:col-span-5"><LearningFunnel funnel={learning.funnel} /></div>
                        <div className="min-w-0 xl:col-span-7"><RetentionCohorts cohorts={learning.cohorts} /></div>
                    </div>
                    <div className="grid grid-cols-1 gap-6 xl:grid-cols-12">
                        <div className="min-w-0 xl:col-span-7"><HardestExercises hardest={learning.hardest} range={learning.range} /></div>
                        <div className="min-w-0 xl:col-span-5"><ErrorBreakdown errors={learning.errors} range={learning.range} /></div>
                    </div>
                    <CourseComparison courses={learning.courses} range={learning.range} />
                </section>
            )}

            {operations && (
                <section className={`flex flex-col gap-6 ${fade}`} aria-label="Cộng đồng và vận hành">
                    <SectionLabel eyebrow="Cộng đồng" title="Học viên học khi nào, ai nổi bật, ai mới đến" />
                    <div className="grid grid-cols-1 gap-6 xl:grid-cols-12">
                        <div className="flex min-w-0 flex-col gap-6 xl:col-span-7 [&>.report-panel]:h-auto [&>.report-panel:last-child]:flex-1">
                            <StudyHeatmap heatmap={operations.heatmap} range={operations.range} />
                            <SignupTrend signups={operations.signups} range={operations.range} />
                        </div>
                        <div className="min-w-0 xl:col-span-5"><Leaderboard rows={operations.leaderboard} range={operations.range} /></div>
                    </div>

                    <SectionLabel eyebrow="Vận hành" title="Hệ thống có đang ổn không" />
                    <div className="grid grid-cols-1 gap-6 xl:grid-cols-12">
                        <div className="min-w-0 xl:col-span-7"><AiHealth ai={operations.ai} range={operations.range} /></div>
                        <div className="min-w-0 xl:col-span-5"><GradingHealth grading={operations.grading} range={operations.range} /></div>
                    </div>
                </section>
            )}
        </div>
    );
}
