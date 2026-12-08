/**
 * Tổng quan học viên (spec thiết kế lại hồ sơ, pha 2). Hàm thuần, không cần DB.
 * Chạy: npm run build && node --test tests/adminLearnerOverview.test.cjs
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const { buildLearnerOverview } = require('../dist/modules/admin/learnerOverviewPolicy');

const NOW = new Date('2026-12-08T10:00:00Z');
const ago = days => new Date(NOW.getTime() - days * 86_400_000);
const lesson = (id, code) => ({ id, lessonId: code, title: 'Bài ' + id, moduleId: 'm', isFree: false });
const courses = [
  { id: 'py', title: 'Python', lessons: [lesson('l1', 'LS-01.01'), lesson('l2', 'LS-01.02'), lesson('mp', 'LS-01.MP')] },
  { id: 'js', title: 'JS', lessons: [lesson('j1', 'JS-01.01')] },
];
const exercises = [{ id: 'e2', title: 'Tổng dãy số', lessonId: 'l2' }, { id: 'ej', title: 'Chào', lessonId: 'j1' }];
const base = { role: 'STUDENT', joinedAt: ago(100), attempts: [], progress: [], courses: [], exercises };
const build = over => buildLearnerOverview({ ...base, ...over }, NOW);
const tries = (n, status, exerciseId, days = 0) => Array.from({ length: n }, () => ({ status, exerciseId, at: ago(days) }));

test('tiến độ từng khoá bỏ bài .MP, khoá hoạt động gần nhất xếp trước', () => {
  const o = build({
    courses,
    progress: [{ lessonId: 'l1', isCompleted: true, updatedAt: ago(5) }, { lessonId: 'j1', isCompleted: false, updatedAt: ago(1) }],
  });
  assert.deepEqual(o.courses.map(c => c.courseId), ['js', 'py']);
  const py = o.courses[1];
  assert.equal(py.completed, 1);
  assert.equal(py.required, 2);
  assert.deepEqual(py.nextLesson, { id: 'l2', title: 'Bài l2' });
});

test('lượt nộp và biểu đồ 30 ngày theo giờ Việt Nam', () => {
  const o = build({
    attempts: [
      { status: 'PASSED', at: new Date('2026-12-07T18:00:00Z') }, // 01:00 ngày 08 giờ VN
      { status: 'FAILED', at: new Date('2026-12-07T16:00:00Z') }, // 23:00 ngày 07 giờ VN
      { status: 'PENDING', at: ago(0) },
      { status: 'PASSED', at: ago(45) },
    ],
  });
  assert.deepEqual(o.submissions, { passed: 2, failed: 1, pending: 1 });
  assert.equal(o.daily.length, 30);
  assert.deepEqual(o.daily[29], { date: '2026-12-08', passed: 1, failed: 0 });
  assert.deepEqual(o.daily[28], { date: '2026-12-07', passed: 0, failed: 1 });
  assert.equal(o.daily.reduce((s, d) => s + d.passed + d.failed, 0), 2); // lượt cũ hơn 30 ngày không vào biểu đồ
  assert.equal(o.streakDays, 2);
});

test('mắc kẹt: sai ≥5 lần, chưa đạt, bài chưa xong, trong 30 ngày', () => {
  const stuck = o => o.alerts.filter(a => a.type === 'STUCK');
  const o = build({ courses, attempts: tries(6, 'FAILED', 'e2', 1) });
  assert.equal(stuck(o).length, 1);
  assert.equal(stuck(o)[0].failedAttempts, 6);
  assert.equal(stuck(o)[0].lessonTitle, 'Bài l2');
  assert.equal(stuck(o)[0].exerciseTitle, 'Tổng dãy số');
  assert.equal(stuck(o)[0].courseId, 'py');
  assert.equal(stuck(build({ courses, attempts: tries(4, 'FAILED', 'e2') })).length, 0);
  assert.equal(stuck(build({ courses, attempts: [...tries(6, 'FAILED', 'e2'), ...tries(1, 'PASSED', 'e2')] })).length, 0);
  assert.equal(stuck(build({ courses, attempts: tries(6, 'FAILED', 'e2', 40) })).length, 0);
  assert.equal(stuck(build({ courses, attempts: tries(6, 'FAILED', 'e2'), progress: [{ lessonId: 'l2', isCompleted: true, updatedAt: ago(0) }] })).length, 0);
});

test('lâu không học: chỉ học viên, từ 7 ngày; chưa từng học thì days=null', () => {
  const idle = o => o.alerts.find(a => a.type === 'INACTIVE');
  assert.equal(idle(build({ attempts: tries(1, 'PASSED', undefined, 6) })), undefined);
  assert.equal(idle(build({ attempts: tries(1, 'PASSED', undefined, 9) })).days, 9);
  assert.equal(idle(build({})).days, null);
  assert.equal(idle(build({ joinedAt: ago(2) })), undefined);
  assert.equal(idle(build({ role: 'TEACHER' })), undefined);
});
