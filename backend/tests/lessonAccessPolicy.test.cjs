/**
 * Khoá bài tuần tự (spec .agent/specs/lesson-sequential-unlock-2026-12-06.md, mục 9).
 * Hàm thuần + gate/evaluator với Prisma giả: không cần DB, < 5 giây.
 * Chạy: npm run build && node --test tests/lessonAccessPolicy.test.cjs
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const { computeCourseAccess, legacyUnlockTargets } = require('../dist/modules/courses/lessonAccessPolicy');
const { judgeCompletion, QUIZ_PASS_THRESHOLD } = require('../dist/modules/courses/lessonCompletionPolicy');
const { prisma } = require('../dist/infrastructure/database/prisma');
const access = require('../dist/modules/courses/lessonAccess');
const { evaluateLessonCompletion } = require('../dist/modules/courses/lessonCompletion');

const lesson = (id, moduleId, extra = {}) => ({ id, lessonId: id, title: 'Bài ' + id, moduleId, isFree: false, ...extra });
// M1 = L1, L2, L3, LS-01.MP ; M2 = L4
const L = [lesson('L1', 'M1'), lesson('L2', 'M1'), lesson('L3', 'M1'), lesson('LS-01.MP', 'M1'), lesson('L4', 'M2')];
const none = new Set();
const run = (over = {}) => computeCourseAccess({ lessons: L, enabled: true, privileged: false, completed: none, unlocked: none, roadmap: none, ...over });

test('học viên mới chỉ mở bài đầu; bài sau khoá với blockedBy = bài đầu', () => {
  const { access: a, resumeLessonId } = run();
  assert.equal(resumeLessonId, 'L1');
  assert.deepEqual(a.get('L1'), { state: 'CURRENT', reason: 'PREFIX' });
  assert.equal(a.get('L2').state, 'LOCKED');
  assert.equal(a.get('L4').blockedBy.id, 'L1');
});

test('xong L1 thì L2 thành bài đang học, L3 vẫn khoá', () => {
  const { access: a, resumeLessonId } = run({ completed: new Set(['L1']) });
  assert.equal(a.get('L1').state, 'COMPLETED');
  assert.equal(a.get('L2').state, 'CURRENT');
  assert.equal(a.get('L3').state, 'LOCKED');
  assert.equal(resumeLessonId, 'L2');
});

test('bài miễn phí không được miễn khoá: vẫn phải học theo thứ tự', () => {
  const lessons = L.map(l => l.id === 'L2' ? { ...l, isFree: true } : l);
  assert.equal(run({ lessons }).access.get('L2').state, 'LOCKED');
  assert.equal(run({ lessons }).access.get('L2').blockedBy.id, 'L1');
  const a = run({ lessons, completed: new Set(['L2']) }).access;
  assert.equal(a.get('L3').state, 'LOCKED');
  assert.equal(a.get('L3').blockedBy.id, 'L1');
});

test('ngoại lệ: roadmap ACTIVE, quyền mở, admin/giáo viên, công tắc tắt', () => {
  assert.deepEqual(run({ roadmap: new Set(['L4']) }).access.get('L4'), { state: 'AVAILABLE', reason: 'ROADMAP' });
  assert.deepEqual(run({ unlocked: new Set(['L3']) }).access.get('L3'), { state: 'AVAILABLE', reason: 'UNLOCK_GRANT' });
  for (const over of [{ privileged: true }, { enabled: false }]) {
    const a = run(over).access;
    for (const l of L) assert.notEqual(a.get(l.id).state, 'LOCKED');
  }
  assert.equal(run({ privileged: true }).access.get('L3').reason, 'ROLE');
});

test('admin/giáo viên vẫn mở mọi bài nhưng biết bài nào học viên sẽ bị khoá', () => {
  const a = run({ privileged: true, completed: new Set(['L1']) }).access;
  assert.deepEqual(a.get('L2'), { state: 'CURRENT', reason: 'ROLE' }); // bài đang học: không bị khoá
  assert.equal(a.get('L3').state, 'AVAILABLE');
  assert.equal(a.get('L3').blockedBy.id, 'L2');
  assert.equal(a.get('LS-01.MP').blockedBy.id, 'L2');
  // Bài có ngoại lệ riêng (quyền mở) thì học viên cũng không bị khoá.
  assert.equal(run({ privileged: true, unlocked: new Set(['L3']) }).access.get('L3').blockedBy, undefined);
  // Công tắc tắt: không ai bị khoá nên không có gợi ý khoá.
  assert.equal(run({ privileged: true, enabled: false }).access.get('L3').blockedBy, undefined);
});

test('bài .MP không chặn bài sau và mở khi xong các bài trong module', () => {
  const before = run({ completed: new Set(['L1', 'L2']) }).access;
  assert.equal(before.get('LS-01.MP').state, 'LOCKED');
  assert.equal(before.get('LS-01.MP').blockedBy.id, 'L3');
  const after = run({ completed: new Set(['L1', 'L2', 'L3']) }).access;
  assert.deepEqual(after.get('LS-01.MP'), { state: 'AVAILABLE', reason: 'MODULE_PRACTICE' });
  assert.equal(after.get('L4').state, 'CURRENT');
});

test('học viên cũ có khoảng trống: backfill mở tới bài liền sau bài xa nhất', () => {
  const completed = new Set(['L1', 'L3']);
  const targets = legacyUnlockTargets(L, completed);
  assert.deepEqual(targets, ['L2', 'L4']);
  const a = run({ completed, unlocked: new Set(targets) }).access;
  assert.equal(a.get('L2').state, 'CURRENT');
  assert.equal(a.get('L4').reason, 'UNLOCK_GRANT');
  assert.deepEqual(legacyUnlockTargets(L, none), []);
});

test('khoá rỗng và khoá đã xong hết', () => {
  assert.equal(run({ lessons: [] }).resumeLessonId, null);
  assert.equal(run({ completed: new Set(['L1', 'L2', 'L3', 'L4']) }).resumeLessonId, null);
});

const facts = { isModulePractice: false, quizQuestionCount: 0, quizBestScore: null, exercises: [], readAt: null };
const ex = passed => passed.map((p, i) => ({ id: 'E' + i, title: 'Bài tập ' + i, passed: p }));

test('điều kiện hoàn thành: nội dung, bài tập, trắc nghiệm >= 70%, .MP', () => {
  assert.equal(QUIZ_PASS_THRESHOLD, 0.7);
  assert.equal(judgeCompletion(facts).met, false);
  assert.equal(judgeCompletion({ ...facts, readAt: new Date() }).met, true);
  assert.equal(judgeCompletion({ ...facts, exercises: ex([true, false]) }).met, false);
  assert.equal(judgeCompletion({ ...facts, exercises: ex([true, true]) }).met, true);
  assert.equal(judgeCompletion({ ...facts, quizQuestionCount: 5, quizBestScore: 0.6 }).met, false);
  assert.equal(judgeCompletion({ ...facts, quizQuestionCount: 5, quizBestScore: 0.7 }).met, true);
  const both = { ...facts, quizQuestionCount: 5, exercises: ex([true, true]) };
  assert.equal(judgeCompletion({ ...both, quizBestScore: 0.4 }).met, false);
  assert.equal(judgeCompletion({ ...both, quizBestScore: 1 }).met, true);
  assert.equal(judgeCompletion({ ...facts, isModulePractice: true, exercises: ex([true, false]) }).met, true);
});

// ---- gate + evaluator với Prisma giả ----
function stubPrisma(t, { flag = true, sequential = true, completed = [], unlocks = [], roadmap = [] } = {}) {
  const tree = [
    { id: 'M1', chapters: [{ lessons: L.filter(l => l.moduleId === 'M1').map(({ moduleId, ...rest }) => rest) }] },
    { id: 'M2', chapters: [{ lessons: L.filter(l => l.moduleId === 'M2').map(({ moduleId, ...rest }) => rest) }] },
  ];
  const stubs = {
    platformFeatureSetting: { findUnique: async () => (flag === null ? null : { isEnabled: flag }) },
    lesson: { findUnique: async ({ where }) => L.some(l => l.id === where.id) ? { id: where.id, chapter: { module: { course: { id: 'C1', sequentialUnlock: sequential } } } } : null },
    module: { findMany: async () => tree },
    lessonProgress: { findMany: async () => completed.map(lessonId => ({ lessonId })) },
    lessonUnlock: { findMany: async () => unlocks.map(lessonId => ({ lessonId })) },
    roadmapItem: { findMany: async () => roadmap.map(contentId => ({ contentId })) },
  };
  // Delegate của Prisma là proxy: thay cả delegate rồi trả lại sau test.
  for (const [model, methods] of Object.entries(stubs)) {
    const original = prisma[model];
    prisma[model] = methods;
    t.after(() => { prisma[model] = original; });
  }
}

test('gateLesson: 403 cho học viên, 401 cho khách, 200 khi tắt công tắc hoặc admin', async t => {
  access.__resetFlagCacheForTests?.();
  stubPrisma(t, { completed: ['L1'] });
  const student = await access.gateLesson('L3', { id: 'u1', role: 'STUDENT' });
  assert.equal(student.ok, false);
  assert.equal(student.status, 403);
  assert.equal(student.body.code, 'LESSON_LOCKED');
  assert.equal(student.body.blockedBy.id, 'L2');
  // thông báo không chứa chữ khiến interceptor axios đăng xuất người dùng
  assert.doesNotMatch(student.body.message.toLowerCase(), /token|hết hạn|xác thực|unauthorized/);
  const guest = await access.gateLesson('L2', null);
  assert.equal(guest.status, 401);
  assert.equal(guest.body.code, 'LOGIN_REQUIRED');
  assert.equal((await access.gateLesson('L1', null)).ok, true);
  assert.equal((await access.gateLesson('L3', { id: 'a', role: 'ADMIN' })).ok, true);
  assert.equal((await access.gateLesson('L2', { id: 'u1', role: 'STUDENT' })).ok, true);
});

test('gateLesson: khoá học chưa bật sequential_unlock thì không khoá', async t => {
  access.__resetFlagCacheForTests?.();
  stubPrisma(t, { sequential: false });
  assert.equal((await access.gateLesson('L4', { id: 'u1', role: 'STUDENT' })).ok, true);
});

function fakeDb({ exercises = [], passed = [], quizCount = 0, progress = null }) {
  const writes = [];
  return {
    writes,
    lesson: { findUnique: async () => ({ lessonId: 'LS-01.02', codingExercises: exercises, _count: { quizQuestions: quizCount } }) },
    submission: { findMany: async () => passed.map(exerciseId => ({ exerciseId })) },
    lessonProgress: {
      findUnique: async () => progress,
      upsert: async args => { writes.push(args); return {}; },
    },
  };
}

test('evaluateLessonCompletion: qua 1/2 bài tập chưa xong, không ghi gì', async () => {
  const db = fakeDb({ exercises: [{ id: 'E1', title: 'a' }, { id: 'E2', title: 'b' }], passed: ['E1'] });
  const result = await evaluateLessonCompletion('u1', 'L1', db);
  assert.equal(result.completed, false);
  assert.equal(result.requirements.exercises.passed, 1);
  assert.equal(db.writes.length, 0);
});

test('evaluateLessonCompletion: đủ bài tập + quiz thì ghi EVIDENCE', async () => {
  const db = fakeDb({ exercises: [{ id: 'E1', title: 'a' }], passed: ['E1'], quizCount: 5, progress: { isCompleted: false, quizBestScore: 0.8, readAt: null } });
  const result = await evaluateLessonCompletion('u1', 'L1', db);
  assert.equal(result.completed, true);
  assert.equal(result.source, 'EVIDENCE');
  assert.equal(db.writes[0].update.completionSource, 'EVIDENCE');
  assert.equal(db.writes[0].update.isCompleted, true);
});

test('evaluateLessonCompletion: bản ghi cũ đã xong được giữ (LEGACY), không hạ cờ', async () => {
  const db = fakeDb({ exercises: [{ id: 'E1', title: 'a' }, { id: 'E2', title: 'b' }], passed: ['E1'], progress: { isCompleted: true, completionSource: null, quizBestScore: null, readAt: null } });
  const result = await evaluateLessonCompletion('u1', 'L1', db);
  assert.equal(result.completed, true);
  assert.equal(result.source, 'LEGACY');
  assert.equal(db.writes.length, 0);
});

test.after(() => prisma.$disconnect().catch(() => {}));
