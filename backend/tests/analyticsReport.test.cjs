// Báo cáo & Thống kê admin: chỉ số KPI theo khoảng 7/30/90 ngày (giờ Việt Nam), so với kỳ liền trước.
const test = require('node:test'), assert = require('node:assert/strict'), path = require('node:path');
process.env.TS_NODE_PROJECT = path.resolve(__dirname, '../tsconfig.json');
require('ts-node/register/transpile-only');
const { buildAnalyticsReport, reportWindows, isReportRange } = require('../src/modules/admin/analyticsReport');

const NOW = new Date('2026-12-07T09:00:00Z'); // 16:00 ngày 07/12 giờ Việt Nam
const at = (iso) => new Date(iso);
const empty = () => ({ events: [], courseSubmissions: [], priorPairs: new Set(), interactions: [] });

test('chỉ chấp nhận khoảng 7, 30, 90 ngày', () => {
  assert.equal(isReportRange(7), true);
  assert.equal(isReportRange(30), true);
  assert.equal(isReportRange(14), false);
});

test('kỳ hiện tại kết thúc hôm nay, kỳ trước nối liền ngay trước, cùng độ dài', () => {
  const { currentDays, previousDays } = reportWindows(7, NOW);
  assert.deepEqual([currentDays[0], currentDays.at(-1)], ['2026-12-01', '2026-12-07']);
  assert.deepEqual([previousDays[0], previousDays.at(-1)], ['2026-11-24', '2026-11-30']);
});

test('ngày được tính theo giờ Việt Nam: 17:30Z ngày 06/12 là ngày 07/12', () => {
  const input = empty();
  input.events.push({ userId: 'a', at: at('2026-12-06T17:30:00Z'), kind: 'course' });
  const report = buildAnalyticsReport(input, 7, NOW);
  assert.equal(report.series.at(-1).submissions, 1);
  assert.equal(report.series.at(-2).submissions, 0);
});

test('học viên hoạt động, trung bình mỗi ngày và độ gắn bó', () => {
  const input = empty();
  // a học 2 ngày, b học 1 ngày trong kỳ 7 ngày; c chỉ hoạt động ở kỳ trước.
  input.events.push(
    { userId: 'a', at: at('2026-12-02T03:00:00Z'), kind: 'course' },
    { userId: 'a', at: at('2026-12-03T03:00:00Z'), kind: 'lesson' },
    { userId: 'b', at: at('2026-12-03T04:00:00Z'), kind: 'practice' },
    { userId: 'c', at: at('2026-11-25T04:00:00Z'), kind: 'course' },
  );
  const { kpis } = buildAnalyticsReport(input, 7, NOW);
  assert.deepEqual(kpis.activeLearners, { value: 2, previous: 1 });
  assert.equal(kpis.avgDailyActive.value, 0.4); // 3 lượt học viên-ngày / 7 ngày
  assert.equal(kpis.stickiness.value, 21.4); // 0,43 / 2 học viên
  // Cập nhật tiến độ bài học tính là hoạt động nhưng không phải lượt nộp.
  assert.deepEqual({ value: kpis.submissions.value, course: kpis.submissions.course, practice: kpis.submissions.practice }, { value: 2, course: 1, practice: 1 });
});

test('tỷ lệ đạt ngay lần đầu chỉ xét lần nộp đầu tiên của mỗi học viên cho mỗi bài', () => {
  const input = empty();
  input.priorPairs.add('a|old'); // a đã từng nộp bài old trước kỳ, không còn là lần đầu
  input.courseSubmissions.push(
    { userId: 'a', exerciseId: 'x', status: 'FAILED', submittedAt: at('2026-12-02T03:00:00Z') },
    { userId: 'a', exerciseId: 'x', status: 'PASSED', submittedAt: at('2026-12-02T04:00:00Z') }, // lần 2, bỏ qua
    { userId: 'a', exerciseId: 'y', status: 'PASSED', submittedAt: at('2026-12-03T03:00:00Z') },
    { userId: 'a', exerciseId: 'old', status: 'PASSED', submittedAt: at('2026-12-03T05:00:00Z') },
    { userId: 'b', exerciseId: 'x', status: 'PENDING', submittedAt: at('2026-12-04T03:00:00Z') }, // chưa chấm
    { userId: 'b', exerciseId: 'x', status: 'PASSED', submittedAt: at('2026-12-04T05:00:00Z') }, // không phải lần đầu
    { userId: 'c', exerciseId: 'z', status: 'PASSED', submittedAt: at('2026-11-26T03:00:00Z') }, // kỳ trước
    { userId: 'c', exerciseId: 'z', status: 'FAILED', submittedAt: at('2026-12-05T03:00:00Z') }, // lần 2 ở kỳ này
  );
  const { kpis, series } = buildAnalyticsReport(input, 7, NOW);
  assert.deepEqual(kpis.firstAttemptPassRate, { value: 50, previous: 100, n: 2, previousN: 1 });
  assert.equal(series.find((day) => day.date === '2026-12-03').firstAttemptPasses, 1);
});

test('thời gian học trung vị theo học viên, bỏ qua bản ghi không có thời gian', () => {
  const input = empty();
  input.interactions.push(
    { userId: 'a', submittedAt: at('2026-12-02T03:00:00Z'), activeTimeSeconds: 600 },
    { userId: 'a', submittedAt: at('2026-12-03T03:00:00Z'), activeTimeSeconds: 600 },
    { userId: 'b', submittedAt: at('2026-12-03T03:00:00Z'), activeTimeSeconds: 120 },
    { userId: 'c', submittedAt: at('2026-12-03T03:00:00Z'), activeTimeSeconds: null },
  );
  const { kpis } = buildAnalyticsReport(input, 7, NOW);
  assert.deepEqual(kpis.medianActiveMinutes, { value: 11, previous: null, n: 2, previousN: 0 }); // trung vị của 20 và 2 phút
});

test('không có dữ liệu thì các tỷ lệ là null thay vì 0', () => {
  const { kpis, series } = buildAnalyticsReport(empty(), 30, NOW);
  assert.equal(series.length, 30);
  assert.equal(kpis.stickiness.value, null);
  assert.equal(kpis.firstAttemptPassRate.value, null);
  assert.equal(kpis.medianActiveMinutes.value, null);
});
