/**
 * CSV export of everything on the analytics page, one titled block per section.
 * Opens cleanly in Excel (UTF-8 BOM, CRLF, quoted cells).
 */
import type { AnalyticsReport } from './reportTypes';
import { FUNNEL_LABELS, ERROR_LABELS } from './learningTypes';
import type { LearningReport } from './learningTypes';
import { WEEKDAY_LABELS } from './operationsTypes';
import type { OperationsReport } from './operationsTypes';

/** Byte-order mark so Excel reads the file as UTF-8. */
const BOM = String.fromCharCode(0xfeff);

type Cell = string | number | null | undefined;

const quote = (cell: Cell) => {
    if (cell === null || cell === undefined) return '';
    const text = String(cell);
    return /[",\r\n;]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
};

export function buildReportCsv(report: AnalyticsReport | null, learning: LearningReport | null, operations: OperationsReport | null) {
    const rows: Cell[][] = [];
    const block = (title: string, header: Cell[], body: Cell[][]) => {
        if (rows.length > 0) rows.push([]);
        rows.push([`# ${title}`]);
        rows.push(header);
        body.forEach((row) => rows.push(row));
    };

    if (report) {
        rows.push(['Báo cáo & Thống kê', `Kỳ ${report.current.from} → ${report.current.to}`, `Kỳ trước ${report.previous.from} → ${report.previous.to}`, `Múi giờ ${report.timeZone}`, `Tạo lúc ${report.generatedAt}`]);
        const k = report.kpis;
        block('Chỉ số chính', ['Chỉ số', 'Kỳ này', 'Kỳ trước', 'n', 'n kỳ trước'], [
            ['Học viên hoạt động', k.activeLearners.value, k.activeLearners.previous],
            ['Trung bình học viên mỗi ngày', k.avgDailyActive.value, k.avgDailyActive.previous],
            ['Độ gắn bó (%)', k.stickiness.value, k.stickiness.previous],
            ['Lượt nộp bài', k.submissions.value, k.submissions.previous],
            ['  trong đó khóa học', k.submissions.course],
            ['  trong đó luyện tập', k.submissions.practice],
            ['Đạt ngay lần đầu (%)', k.firstAttemptPassRate.value, k.firstAttemptPassRate.previous, k.firstAttemptPassRate.n, k.firstAttemptPassRate.previousN],
            ['Thời gian học trung vị (phút)', k.medianActiveMinutes.value, k.medianActiveMinutes.previous, k.medianActiveMinutes.n, k.medianActiveMinutes.previousN],
        ]);
        block('Theo ngày', ['Ngày', 'Học viên hoạt động', 'Lượt nộp', 'Lần nộp đầu đã chấm', 'Lần nộp đầu đạt', 'Phút học'],
            report.series.map((day) => [day.date, day.activeLearners, day.submissions, day.firstAttempts, day.firstAttemptPasses, day.activeMinutes]));
    }

    if (learning) {
        block('Phễu học tập (toàn thời gian theo cặp học viên – khóa)', ['Bước', 'Số lượt'],
            learning.funnel.map((stage) => [FUNNEL_LABELS[stage.key].label, stage.count]));
        block('Giữ chân theo tuần (%)', ['Tuần bắt đầu', 'Học viên', ...(learning.cohorts[0]?.retention.map((_, i) => `T+${i}`) ?? [])],
            learning.cohorts.map((cohort) => [cohort.week, cohort.size, ...cohort.retention]));
        block('Bài tập khó nhất', ['Bài tập', 'Bài học', 'Khóa học', 'Học viên', 'Đã đạt', 'Tỷ lệ đạt (%)', 'KTC 95% thấp', 'KTC 95% cao', 'Trung vị lần nộp đến khi đạt'],
            learning.hardest.items.map((item) => [item.title, item.lessonTitle, item.courseTitle, item.learners, item.passedLearners, item.passRate, item.ciLow, item.ciHigh, item.medianAttemptsToPass]));
        block('Loại lỗi của học viên', ['Loại lỗi', 'Số lượt', 'Tỷ trọng (%)'], [
            ...learning.errors.byType.map((item) => [ERROR_LABELS[item.type]?.label ?? item.type, item.count, item.share]),
            ['Lỗi hạ tầng chấm (tách riêng)', learning.errors.infraErrors],
            ['Tỷ lệ lượt có dùng gợi ý (%)', learning.errors.withHintsShare],
        ]);
        block('So sánh khóa học', ['Khóa học', 'Cấp độ', 'Người tham gia', 'Đã ghi danh', 'Tiến độ TB (%)', 'Chứng chỉ', 'Hoạt động trong kỳ', 'Lượt nộp', 'Đã chấm', 'Tỷ lệ đạt (%)'],
            learning.courses.map((course) => [course.title, course.level, course.participants, course.enrolled, course.avgProgress, course.certified, course.activeLearners, course.submissions, course.gradedSubmissions, course.passRate]));
    }

    if (operations) {
        const ai = operations.ai;
        block('Sức khỏe AI', ['Chỉ số', 'Giá trị'], [
            ['Lượt gọi', ai.calls], ['Lượt gọi kỳ trước', ai.previousCalls],
            ['Tỷ lệ thành công (%)', ai.successRate], ['Tỷ lệ thành công kỳ trước (%)', ai.previousSuccessRate],
            ['Độ trễ P50 (ms)', ai.p50LatencyMs], ['Độ trễ P95 (ms)', ai.p95LatencyMs],
        ]);
        block('AI theo nhà cung cấp', ['Nhà cung cấp', 'Lượt', 'Lỗi', 'Tỷ lệ lỗi (%)', 'P95 (ms)'],
            ai.byProvider.map((row) => [row.provider, row.calls, row.failed, row.failureRate, row.p95LatencyMs]));
        const g = operations.grading;
        block('Sức khỏe chấm bài', ['Chỉ số', 'Giá trị'], [
            ['Bài đã nộp', g.submissions], [`Bài kẹt chờ chấm (> ${g.stuckAfterMinutes} phút)`, g.stuckPending],
            ['Thời gian chạy P50 mỗi test (ms)', g.runtimeP50Ms], ['Thời gian chạy P95 mỗi test (ms)', g.runtimeP95Ms],
            ['Lỗi hạ tầng chấm', g.infraErrors], ['Tỷ lệ lỗi hạ tầng (%)', g.infraRate],
        ]);
        block('Giờ học trong tuần (số hoạt động)', ['Thứ', ...Array.from({ length: 24 }, (_, h) => `${h}h`)],
            operations.heatmap.cells.map((hours, weekday) => [WEEKDAY_LABELS[weekday], ...hours]));
        block('Bảng xếp hạng', ['Hạng', 'Học viên', 'Bài đã giải', 'Ngày học', 'Lượt nộp', 'Tỷ lệ đạt (%)'],
            operations.leaderboard.map((row, index) => [index + 1, row.username, row.solved, row.activeDays, row.submissions, row.passRate]));
        block('Đăng ký mới theo ngày', ['Ngày', 'Học viên', 'Nhân sự'],
            operations.signups.series.map((day) => [day.date, day.students, day.staff]));
    }

    return `${BOM}${rows.map((row) => row.map(quote).join(',')).join('\r\n')}\r\n`;
}

export function downloadReportCsv(csv: string, range: number, to: string | undefined) {
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `bao-cao-${range}-ngay-${to ?? new Date().toISOString().slice(0, 10)}.csv`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
}
