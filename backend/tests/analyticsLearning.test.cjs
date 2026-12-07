// Phân tích học tập (Báo cáo & Thống kê, bước 2): phễu, cohort theo tuần, bài khó nhất, loại lỗi, so sánh khóa học.
const test = require('node:test'), assert = require('node:assert/strict'), path = require('node:path');
process.env.TS_NODE_PROJECT = path.resolve(__dirname, '../tsconfig.json');
require('ts-node/register/transpile-only');
const { buildLearningReport, wilsonInterval, weekOf, MIN_EXERCISE_LEARNERS } = require('../src/modules/admin/analyticsLearning');

const NOW = new Date('2026-12-07T09:00:00Z'); // thứ Hai 07/12, 16:00 giờ Việt Nam
const at = (iso) => new Date(iso);
const course = {
  id: 'c1', title: 'Python cơ bản', level: 'BASIC',
  lessonIds: ['l1', 'l2', 'l3', 'l4'],
  exercises: [{ id: 'e1', title: 'In ra màn hình', lessonTitle: 'Bài 1' }, { id: 'e2', title: 'Vòng lặp', lessonTitle: 'Bài 2' }],
};
const empty = () => ({
  courses: [course], enrollments: [], lessonProgress: [], certificates: [], attemptedPairs: [],
  submissions: [], activity: [], firstActivity: [], interactions: [],
});

test('khoảng tin cậy Wilson: mẫu nhỏ thì khoảng rộng, mẫu lớn thì hẹp quanh tỷ lệ', () => {
  const small = wilsonInterval(0, 3);
  assert.equal(Math.round(small.low), 0);
  assert.ok(small.high > 50, 'chỉ 3 lượt thì chưa thể kết luận bài khó');
  const large = wilsonInterval(50, 100);
  assert.ok(large.low > 39 && large.high < 61);
});

test('tuần bắt đầu từ thứ Hai theo giờ Việt Nam', () => {
  assert.equal(weekOf('2026-12-07'), '2026-12-07'); // thứ Hai
  assert.equal(weekOf('2026-12-06'), '2026-11-30'); // Chủ nhật thuộc tuần trước
});

test('phễu tính trên từng lượt ghi danh: bắt đầu, nửa khóa, hoàn thành, chứng chỉ', () => {
  const input = empty();
  input.enrollments.push({ userId: 'a', courseId: 'c1' }, { userId: 'b', courseId: 'c1' }, { userId: 'c', courseId: 'c1' }, { userId: 'd', courseId: 'c1' });
  // a xong cả 4 bài và có chứng chỉ; b xong 2/4; c chỉ nộp bài tập; d chưa làm gì.
  ['l1', 'l2', 'l3', 'l4'].forEach((lessonId) => input.lessonProgress.push({ userId: 'a', lessonId, isCompleted: true }));
  input.lessonProgress.push({ userId: 'b', lessonId: 'l1', isCompleted: true }, { userId: 'b', lessonId: 'l2', isCompleted: true }, { userId: 'b', lessonId: 'l3', isCompleted: false });
  input.attemptedPairs.push({ userId: 'c', exerciseId: 'e1' });
  input.certificates.push({ userId: 'a', courseId: 'c1' });
  // e học bài l1 mà không bấm ghi danh: vẫn là người tham gia khóa.
  input.lessonProgress.push({ userId: 'e', lessonId: 'l1', isCompleted: true });
  const { funnel, courses } = buildLearningReport(input, 30, NOW);
  assert.deepEqual(Object.fromEntries(funnel.map((stage) => [stage.key, stage.count])), { joined: 5, started: 4, halfway: 2, completed: 1, certified: 1 });
  assert.deepEqual([courses[0].enrolled, courses[0].participants], [4, 5]);
  assert.equal(courses[0].avgProgress, 35); // (100 + 50 + 0 + 0 + 25) / 5
});

test('cohort theo tuần hoạt động đầu tiên; tuần chưa tới là null', () => {
  const input = empty();
  input.firstActivity.push({ userId: 'a', at: at('2026-11-24T03:00:00Z') }, { userId: 'b', at: at('2026-11-25T03:00:00Z') });
  input.activity.push(
    { userId: 'a', at: at('2026-11-24T03:00:00Z') }, { userId: 'b', at: at('2026-11-25T03:00:00Z') },
    { userId: 'a', at: at('2026-12-01T03:00:00Z') }, // a quay lại tuần sau
  );
  const { cohorts } = buildLearningReport(input, 30, NOW);
  const row = cohorts.find((cohort) => cohort.week === '2026-11-23') // 24/11 là thứ Ba;
  assert.equal(row.size, 2);
  assert.deepEqual(row.retention.slice(0, 4), [100, 50, 0, null]);
  assert.equal(cohorts.length, 8);
});

test('bài khó nhất chỉ xếp hạng khi đủ học viên, đếm số lần nộp đến khi đạt', () => {
  const input = empty();
  for (let index = 0; index < MIN_EXERCISE_LEARNERS; index += 1) {
    const userId = `u${index}`;
    input.submissions.push({ userId, exerciseId: 'e1', status: 'FAILED', submittedAt: at('2026-12-02T03:00:00Z') });
    if (index < 2) input.submissions.push({ userId, exerciseId: 'e1', status: 'PASSED', submittedAt: at('2026-12-02T04:00:00Z') });
  }
  input.submissions.push({ userId: 'x', exerciseId: 'e2', status: 'FAILED', submittedAt: at('2026-12-02T03:00:00Z') });
  const { hardest } = buildLearningReport(input, 30, NOW);
  assert.equal(hardest.rankedExercises, 1);
  assert.equal(hardest.belowMinSample, 1);
  const [item] = hardest.items;
  assert.deepEqual([item.exerciseId, item.learners, item.passedLearners, item.passRate, item.medianAttemptsToPass], ['e1', 5, 2, 40, 2]);
  assert.ok(item.ciLow < 40 && item.ciHigh > 40);
});

test('loại lỗi của học viên tách riêng lỗi hạ tầng; tỷ lệ dùng gợi ý', () => {
  const input = empty();
  input.interactions.push(
    { errorType: 'WRONG_OUTPUT', hintCount: 0, submittedAt: at('2026-12-02T03:00:00Z') },
    { errorType: 'WRONG_OUTPUT', hintCount: 1, submittedAt: at('2026-12-02T03:00:00Z') },
    { errorType: 'SYNTAX_ERROR', hintCount: 0, submittedAt: at('2026-12-02T03:00:00Z') },
    { errorType: 'INFRA_ERROR', hintCount: 0, submittedAt: at('2026-12-02T03:00:00Z') },
    { errorType: null, hintCount: 2, submittedAt: at('2026-12-02T03:00:00Z') },
  );
  const { errors } = buildLearningReport(input, 30, NOW);
  assert.equal(errors.total, 3);
  assert.equal(errors.infraErrors, 1);
  assert.deepEqual(errors.byType[0], { type: 'WRONG_OUTPUT', count: 2, share: 66.7 });
  assert.equal(errors.withHintsShare, 40);
});

test('so sánh khóa học dùng lượt nộp trong kỳ, bỏ bài đang chờ chấm khỏi tỷ lệ đạt', () => {
  const input = empty();
  input.submissions.push(
    { userId: 'a', exerciseId: 'e1', status: 'PASSED', submittedAt: at('2026-12-02T03:00:00Z') },
    { userId: 'b', exerciseId: 'e2', status: 'FAILED', submittedAt: at('2026-12-02T03:00:00Z') },
    { userId: 'b', exerciseId: 'e2', status: 'PENDING', submittedAt: at('2026-12-02T04:00:00Z') },
    { userId: 'z', exerciseId: 'e1', status: 'PASSED', submittedAt: at('2026-10-01T03:00:00Z') }, // ngoài kỳ 30 ngày
  );
  const [row] = buildLearningReport(input, 30, NOW).courses;
  assert.deepEqual([row.activeLearners, row.submissions, row.gradedSubmissions, row.passRate], [2, 3, 2, 50]);
});
