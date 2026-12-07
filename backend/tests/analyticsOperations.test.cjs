// Báo cáo & Thống kê, bước 3: sức khỏe AI và chấm bài, giờ học trong tuần, bảng xếp hạng, đăng ký mới.
const test = require('node:test'), assert = require('node:assert/strict'), path = require('node:path');
process.env.TS_NODE_PROJECT = path.resolve(__dirname, '../tsconfig.json');
require('ts-node/register/transpile-only');
const { buildOperationsReport, percentile, weekdayHour } = require('../src/modules/admin/analyticsOperations');

const NOW = new Date('2026-12-07T09:00:00Z'); // thứ Hai 07/12, 16:00 giờ Việt Nam
const at = (iso) => new Date(iso);
const empty = () => ({ aiCalls: [], submissions: [], lessonActivity: [], interactions: [], students: [], signups: [] });

test('phân vị theo thứ hạng gần nhất', () => {
  assert.equal(percentile([], 95), null);
  assert.equal(percentile([10, 20, 30, 40], 50), 20);
  assert.equal(percentile(Array.from({ length: 20 }, (_, i) => i + 1), 95), 19);
});

test('thứ và giờ tính theo giờ Việt Nam, thứ Hai là 0', () => {
  assert.deepEqual(weekdayHour(at('2026-12-06T17:30:00Z')), [0, 0]); // 00:30 thứ Hai 07/12
  assert.deepEqual(weekdayHour(at('2026-12-06T16:59:00Z')), [6, 23]); // 23:59 Chủ nhật
});

test('sức khỏe AI: tỷ lệ thành công, độ trễ chỉ tính lượt thành công, mã lỗi', () => {
  const input = empty();
  input.aiCalls.push(
    { provider: 'GROQ', status: 'SUCCESS', statusCode: 200, latencyMs: 800, createdAt: at('2026-12-05T03:00:00Z') },
    { provider: 'GROQ', status: 'SUCCESS', statusCode: 200, latencyMs: 1200, createdAt: at('2026-12-05T03:00:00Z') },
    { provider: 'GEMINI', status: 'FAILED', statusCode: 429, latencyMs: 90000, createdAt: at('2026-12-06T03:00:00Z') },
    { provider: 'GEMINI', status: 'SUCCESS', statusCode: 200, latencyMs: 2000, createdAt: at('2026-11-26T03:00:00Z') }, // kỳ trước (24–30/11)
  );
  const { ai } = buildOperationsReport(input, 7, NOW);
  assert.equal(ai.calls, 3);
  assert.equal(ai.previousCalls, 1);
  assert.equal(ai.successRate, 66.7);
  assert.equal(ai.previousSuccessRate, 100);
  assert.equal(ai.p95LatencyMs, 1200); // lượt lỗi 90s không làm lệch độ trễ
  assert.deepEqual(ai.topErrors, [{ statusCode: 429, count: 1 }]);
  assert.deepEqual(ai.byProvider.map((row) => [row.provider, row.calls, row.failureRate]), [['GROQ', 2, 0], ['GEMINI', 1, 100]]);
});

test('chấm bài: bài kẹt chờ chấm quá 10 phút, thời gian chạy, lỗi hạ tầng', () => {
  const input = empty();
  input.submissions.push(
    { userId: 'a', itemId: 'e1', kind: 'course', status: 'PASSED', runtime: 12, submittedAt: at('2026-12-05T03:00:00Z') },
    { userId: 'a', itemId: 'e2', kind: 'course', status: 'PENDING', runtime: null, submittedAt: at('2026-12-07T08:00:00Z') }, // kẹt 60 phút
    { userId: 'b', itemId: 'p1', kind: 'practice', status: 'PENDING', runtime: null, submittedAt: at('2026-12-07T08:55:00Z') }, // mới 5 phút
  );
  input.interactions.push({ errorType: 'INFRA_ERROR', submittedAt: at('2026-12-05T03:00:00Z') }, { errorType: null, submittedAt: at('2026-12-05T03:00:00Z') });
  const { grading } = buildOperationsReport(input, 7, NOW);
  assert.deepEqual([grading.submissions, grading.stuckPending, grading.runtimeP50Ms, grading.runtimeN, grading.infraRate], [3, 1, 12, 1, 50]);
});

test('bản đồ giờ học và bảng xếp hạng theo số bài giải được trong kỳ', () => {
  const input = empty();
  input.students.push({ id: 'a', username: 'an' }, { id: 'b', username: 'binh' });
  input.submissions.push(
    { userId: 'a', itemId: 'e1', kind: 'course', status: 'PASSED', runtime: 10, submittedAt: at('2026-12-02T13:00:00Z') }, // 20:00 thứ Tư
    { userId: 'a', itemId: 'e1', kind: 'course', status: 'PASSED', runtime: 10, submittedAt: at('2026-12-02T13:10:00Z') }, // giải lại không tính thêm
    { userId: 'b', itemId: 'e1', kind: 'course', status: 'PASSED', runtime: 10, submittedAt: at('2026-12-03T02:00:00Z') },
    { userId: 'b', itemId: 'p1', kind: 'practice', status: 'PASSED', runtime: 10, submittedAt: at('2026-12-04T02:00:00Z') },
    { userId: 'b', itemId: 'p2', kind: 'practice', status: 'FAILED', runtime: 10, submittedAt: at('2026-12-04T02:30:00Z') },
  );
  input.lessonActivity.push({ userId: 'a', at: at('2026-12-02T13:30:00Z') });
  const { heatmap, leaderboard } = buildOperationsReport(input, 7, NOW);
  assert.equal(heatmap.cells[2][20], 3);
  assert.deepEqual(heatmap.peak, { weekday: 2, hour: 20, count: 3 });
  assert.deepEqual(leaderboard.map((row) => [row.username, row.solved, row.activeDays, row.submissions, row.passRate]), [
    ['binh', 2, 2, 3, 66.7],
    ['an', 1, 1, 2, 100],
  ]);
});

test('đăng ký mới tách học viên và nhân sự, so với kỳ trước', () => {
  const input = empty();
  input.signups.push(
    { role: 'STUDENT', createdAt: at('2026-12-05T03:00:00Z') },
    { role: 'TEACHER', createdAt: at('2026-12-05T03:00:00Z') },
    { role: 'STUDENT', createdAt: at('2026-11-25T03:00:00Z') },
  );
  const { signups } = buildOperationsReport(input, 7, NOW);
  assert.deepEqual([signups.students, signups.staff, signups.previousStudents, signups.series.length], [1, 1, 1, 7]);
});
