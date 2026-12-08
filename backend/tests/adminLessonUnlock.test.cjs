/**
 * Admin/giáo viên mở khoá bài cho học viên (spec khoá bài tuần tự, mục 12).
 * Prisma giả, không cần DB, < 5 giây.
 * Chạy: npm run build && node --test tests/adminLessonUnlock.test.cjs
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const { prisma } = require('../dist/infrastructure/database/prisma');
const access = require('../dist/modules/courses/lessonAccess');
const admin = require('../dist/modules/admin/lessonUnlockAdmin');

const U = '11111111-1111-4111-8111-111111111111';
const ADMIN_ID = '22222222-2222-4222-8222-222222222222';
const C = '33333333-3333-4333-8333-333333333333';
const id = n => `44444444-4444-4444-8444-00000000000${n}`;
const L = [
  { id: id(1), lessonId: 'LS-01.01', title: 'Bài 1', isFree: true },
  { id: id(2), lessonId: 'LS-01.02', title: 'Bài 2', isFree: true },
  { id: id(3), lessonId: 'LS-01.03', title: 'Bài 3', isFree: true },
  { id: id(4), lessonId: 'LS-01.MP', title: 'Luyện tập', isFree: true },
];

function stub(t, { completed = [], unlocks = [], lessonCount = null } = {}) {
  const state = { unlocks: unlocks.map(u => ({ ...u })), created: [], deleted: [] };
  const stubs = {
    platformFeatureSetting: { findUnique: async () => ({ isEnabled: true }) },
    user: {
      findUnique: async ({ where }) => (where.id === U ? { id: U, username: 'hocvien', role: 'STUDENT' } : null),
      findMany: async ({ where }) => where.id.in.map(uid => ({ id: uid, username: uid === ADMIN_ID ? 'quantri' : 'khac' })),
    },
    course: { findMany: async () => [{ id: C, title: 'Python', sequentialUnlock: true }] },
    module: {
      findMany: async ({ select }) => (select.chapters
        ? [{ id: 'M1', chapters: [{ lessons: L }] }]
        : [{ id: 'M1', title: 'Module 1' }]),
    },
    lessonProgress: {
      findFirst: async () => null,
      findMany: async () => completed.map(lessonId => ({ lessonId })),
    },
    lessonUnlock: {
      findMany: async () => state.unlocks,
      createMany: async ({ data, skipDuplicates }) => {
        assert.equal(skipDuplicates, true);
        const fresh = data.filter(row => !state.unlocks.some(u => u.lessonId === row.lessonId));
        state.created.push(...fresh);
        state.unlocks.push(...fresh.map(row => ({ ...row, createdAt: new Date() })));
        return { count: fresh.length };
      },
      deleteMany: async ({ where }) => {
        state.deleted.push(where);
        const before = state.unlocks.length;
        state.unlocks = state.unlocks.filter(u => !(u.lessonId === where.lessonId));
        return { count: before - state.unlocks.length };
      },
    },
    lesson: {
      count: async ({ where }) => (lessonCount ?? where.id.in.filter(x => L.some(l => l.id === x)).length),
      findUnique: async ({ where }) => (L.some(l => l.id === where.id)
        ? { id: where.id, chapter: { module: { course: { id: C, sequentialUnlock: true } } } } : null),
    },
    roadmapItem: { findMany: async () => [] },
  };
  for (const [model, methods] of Object.entries(stubs)) {
    const original = prisma[model];
    prisma[model] = methods;
    t.after(() => { prisma[model] = original; });
  }
  access.__resetFlagCacheForTests();
  return state;
}

function call(handler, { params = {}, query = {}, body = {}, user = { id: ADMIN_ID, role: 'ADMIN' } } = {}) {
  return new Promise(resolve => {
    const res = {
      statusCode: 200,
      status(code) { this.statusCode = code; return this; },
      json(payload) { resolve({ status: this.statusCode, body: payload }); return this; },
    };
    handler({ params, query, body, user }, res);
  });
}

test('xem trạng thái bài của học viên: khoá đúng bài, kèm người cấp quyền', async t => {
  stub(t, {
    completed: [id(1)],
    unlocks: [{ lessonId: id(3), reason: 'ADMIN_GRANT', grantedBy: ADMIN_ID, createdAt: new Date('2026-12-08') }],
  });
  const { status, body } = await call(admin.getLearnerLessonAccess, { params: { id: U } });
  assert.equal(status, 200);
  assert.equal(body.courseId, C);
  assert.equal(body.enabled, true);
  const byCode = Object.fromEntries(body.lessons.map(l => [l.lessonId, l]));
  assert.equal(byCode['LS-01.01'].completed, true);
  assert.equal(byCode['LS-01.02'].access.state, 'CURRENT');
  assert.equal(byCode['LS-01.03'].access.reason, 'UNLOCK_GRANT');
  assert.equal(byCode['LS-01.03'].grant.grantedBy.username, 'quantri');
  assert.equal(byCode['LS-01.MP'].access.state, 'LOCKED');
  assert.equal(byCode['LS-01.MP'].isModulePractice, true);
  assert.equal(byCode['LS-01.01'].moduleTitle, 'Module 1');
});

test('mở khoá: ghi ADMIN_GRANT với người thao tác, bỏ qua dòng đã có', async t => {
  const state = stub(t, { unlocks: [{ lessonId: id(2), reason: 'LEGACY_PROGRESS', grantedBy: null, createdAt: new Date() }] });
  const res = await call(admin.grantLessonUnlocks, { params: { id: U }, body: { lessonIds: [id(2), id(3), id(3)] } });
  assert.equal(res.status, 201);
  assert.equal(res.body.created, 1);
  assert.deepEqual(state.created, [{ userId: U, lessonId: id(3), reason: 'ADMIN_GRANT', grantedBy: ADMIN_ID }]);
  // Sau khi mở, bài 3 vào được; bài sau nó vẫn theo quy tắc tiền tố.
  access.__resetFlagCacheForTests();
  const gate = await access.gateLesson(id(3), { id: U, role: 'STUDENT' });
  assert.equal(gate.ok, true);
});

test('mở khoá: từ chối dữ liệu sai, học viên hay bài không tồn tại', async t => {
  stub(t);
  const bad = async (params, body) => (await call(admin.grantLessonUnlocks, { params, body })).status;
  assert.equal(await bad({ id: U }, {}), 400);
  assert.equal(await bad({ id: U }, { lessonIds: [] }), 400);
  assert.equal(await bad({ id: U }, { lessonIds: ['LS-01.02'] }), 400);
  assert.equal(await bad({ id: U }, { lessonIds: [id(2), 5] }), 400);
  assert.equal(await bad({ id: 'abc' }, { lessonIds: [id(2)] }), 400);
  assert.equal(await bad({ id: U }, { lessonIds: Array.from({ length: 201 }, (_, i) => `44444444-4444-4444-8444-${String(i).padStart(12, '0')}`) }), 400);
  assert.equal(await bad({ id: '99999999-9999-4999-8999-999999999999' }, { lessonIds: [id(2)] }), 404);
  assert.equal(await bad({ id: U }, { lessonIds: ['44444444-4444-4444-8444-999999999999'] }), 404);
});

test('thu hồi: xoá quyền mở của đúng học viên và bài', async t => {
  const state = stub(t, { unlocks: [{ lessonId: id(3), reason: 'ADMIN_GRANT', grantedBy: ADMIN_ID, createdAt: new Date() }] });
  const res = await call(admin.revokeLessonUnlock, { params: { id: U, lessonId: id(3) } });
  assert.deepEqual(res.body, { removed: 1 });
  assert.deepEqual(state.deleted, [{ userId: U, lessonId: id(3) }]);
  assert.equal((await call(admin.revokeLessonUnlock, { params: { id: U, lessonId: 'x' } })).status, 400);
});

test.after(() => prisma.$disconnect().catch(() => {}));
