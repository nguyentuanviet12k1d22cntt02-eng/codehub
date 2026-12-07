import { CalendarCheck2, Clock3, FileCode2, Magnet, Target, UsersRound } from 'lucide-react';
import { ReportKpiCard } from './ReportKpiCard';
import { formatReportDay } from './reportTypes';
import type { AnalyticsReport } from './reportTypes';

const numberFormatter = new Intl.NumberFormat('vi-VN');
const decimalFormatter = new Intl.NumberFormat('vi-VN', { maximumFractionDigits: 1 });

/** Durations read better in hours once they pass two hours. */
function formatMinutes(minutes: number) {
    return minutes >= 120
        ? { text: decimalFormatter.format(minutes / 60), unit: ' giờ' }
        : { text: decimalFormatter.format(minutes), unit: ' phút' };
}

/** The six headline KPIs of the report, each compared with the previous window. */
export function ReportKpis({ report }: { report: AnalyticsReport }) {
    const { kpis, series } = report;
    const previousLabel = `Kỳ trước: ${formatReportDay(report.previous.from)} – ${formatReportDay(report.previous.to)}`;
    const days = `${report.range} ngày`;

    return (
        <section className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3" aria-label="Chỉ số chính">
            <ReportKpiCard
                label="Học viên hoạt động"
                icon={UsersRound}
                tone="violet"
                value={kpis.activeLearners.value}
                previous={kpis.activeLearners.previous}
                deltaMode="relative"
                definition="Số học viên (vai trò Học viên) có ít nhất một lượt nộp bài trong khóa học, nộp bài luyện tập hoặc cập nhật tiến độ bài học trong kỳ."
                series={series.map((day) => day.activeLearners)}
                seriesLabel={`Học viên hoạt động mỗi ngày trong ${days}`}
                previousLabel={previousLabel}
            />
            <ReportKpiCard
                label="Hoạt động mỗi ngày (TB)"
                icon={CalendarCheck2}
                tone="sky"
                value={kpis.avgDailyActive.value}
                previous={kpis.avgDailyActive.previous}
                deltaMode="relative"
                unit=" HV"
                definition="Trung bình số học viên hoạt động trong một ngày, tính trên tất cả các ngày của kỳ (kể cả ngày không ai học)."
                series={series.map((day) => day.activeLearners)}
                seriesLabel={`Học viên hoạt động mỗi ngày trong ${days}`}
                previousLabel={previousLabel}
            />
            <ReportKpiCard
                label="Độ gắn bó"
                icon={Magnet}
                tone="indigo"
                value={kpis.stickiness.value}
                previous={kpis.stickiness.previous}
                unit="%"
                deltaMode="points"
                definition="Hoạt động mỗi ngày (TB) chia cho số học viên hoạt động trong kỳ. Với kỳ 30 ngày, đây chính là tỷ lệ DAU/MAU: càng cao, học viên càng quay lại thường xuyên."
                detail={kpis.activeLearners.value ? `${numberFormatter.format(kpis.avgDailyActive.value ?? 0)} / ${numberFormatter.format(kpis.activeLearners.value)} học viên` : undefined}
                series={series.map((day) => (kpis.activeLearners.value ? (day.activeLearners / kpis.activeLearners.value) * 100 : null))}
                seriesLabel={`Tỷ lệ học viên quay lại mỗi ngày trong ${days}`}
                previousLabel={previousLabel}
            />
            <ReportKpiCard
                label="Lượt nộp bài"
                icon={FileCode2}
                tone="emerald"
                value={kpis.submissions.value}
                previous={kpis.submissions.previous}
                deltaMode="relative"
                definition="Tổng lượt nộp bài tập trong khóa học và bài luyện tập của học viên trong kỳ, tính cả lần nộp lại."
                detail={`${numberFormatter.format(kpis.submissions.course)} khóa học · ${numberFormatter.format(kpis.submissions.practice)} luyện tập`}
                series={series.map((day) => day.submissions)}
                seriesLabel={`Lượt nộp bài mỗi ngày trong ${days}`}
                previousLabel={previousLabel}
            />
            <ReportKpiCard
                label="Đạt ngay lần đầu"
                icon={Target}
                tone="amber"
                value={kpis.firstAttemptPassRate.value}
                previous={kpis.firstAttemptPassRate.previous}
                unit="%"
                deltaMode="points"
                definition="Xét lần nộp đầu tiên của mỗi học viên cho mỗi bài tập khóa học, nếu lần đó rơi vào kỳ: tỷ lệ đạt ngay ở lần nộp ấy. Bài đang chờ chấm không tính."
                sampleSize={kpis.firstAttemptPassRate.n}
                previousSampleSize={kpis.firstAttemptPassRate.previousN}
                series={series.map((day) => (day.firstAttempts > 0 ? (day.firstAttemptPasses / day.firstAttempts) * 100 : null))}
                seriesLabel={`Tỷ lệ đạt ngay lần đầu theo ngày trong ${days}`}
                previousLabel={previousLabel}
            />
            <ReportKpiCard
                label="Thời gian học trung vị"
                icon={Clock3}
                tone="rose"
                value={kpis.medianActiveMinutes.value}
                previous={kpis.medianActiveMinutes.previous}
                formatValue={formatMinutes}
                deltaMode="relative"
                definition="Cộng thời gian làm bài có ghi nhận của từng học viên trong kỳ, rồi lấy trung vị giữa các học viên. Chỉ dùng dữ liệu thật (không tính dữ liệu mô phỏng)."
                sampleSize={kpis.medianActiveMinutes.n}
                previousSampleSize={kpis.medianActiveMinutes.previousN}
                series={series.map((day) => day.activeMinutes)}
                seriesLabel={`Tổng phút làm bài mỗi ngày trong ${days}`}
                previousLabel={previousLabel}
            />
        </section>
    );
}
