/**
 * Ghi tài khoản qua /api/admin chỉ dành cho ADMIN; giáo viên vẫn giữ quyền mở khoá bài.
 * Chạy router thật qua HTTP, Prisma giả, không cần DB, < 5 giây.
 * Chạy: npm run build && node --test tests/adminAccountAuthz.test.cjs
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');

process.env.DATABASE_URL = process.env.DATABASE_URL || 'postgresql://unused@127.0.0.1:1/unused'; // prisma chỉ được nạp, không kết nối
process.env.JWT_SECRET = crypto.randomBytes(32).toString('hex');

const express = require('express');
const jwt = require('jsonwebtoken');
const { prisma } = require('../dist/infrastructure/database/prisma');
const adminRoutes = require('../dist/modules/admin/adminRoutes').default;

const ID = {
  ADMIN: '11111111-1111-4111-8111-111111111111',
  TEACHER: '22222222-2222-4222-8222-222222222222',
  STUDENT: '33333333-3333-4333-8333-333333333333',
};
const TARGET = '44444444-4444-4444-8444-444444444444';
const LESSON = '55555555-5555-4555-8555-555555555555';

const ACCOUNT_WRITES = [
  { method: 'POST', path: '/users', body: { username: 'moi', email: 'moi@example.test', password: 'mat-khau-thu', role: 'ADMIN' }, ok: 201, write: 'create' },
  { method: 'PUT', path: `/users/${TARGET}`, body: { role: 'ADMIN' }, ok: 200, write: 'update' },
  { method: 'DELETE', path: `/users/${TARGET}`, ok: 200, write: 'delete' },
  { method: 'POST', path: `/users/${TARGET}/reset-password`, body: { newPassword: 'mat-khau-thu' }, ok: 200, write: 'update' },
];

async function setup(t) {
  const writes = [];
  const stubs = {
    user: {
      findUnique: async ({ where }) => {
        const role = Object.keys(ID).find(key => ID[key] === where.id);
        if (role) return { id: where.id, username: role.toLowerCase(), role };
        return where.id === TARGET ? { id: TARGET, username: 'dich', role: 'STUDENT' } : null;
      },
      findFirst: async () => null,
      create: async ({ data }) => { writes.push('create'); return { id: TARGET, ...data }; },
      update: async ({ data }) => { writes.push('update'); return { id: TARGET, ...data }; },
      delete: async () => { writes.push('delete'); return { id: TARGET }; },
    },
    lesson: { count: async () => 1 },
    lessonUnlock: {
      createMany: async () => ({ count: 1 }),
      deleteMany: async () => ({ count: 1 }),
    },
    course: { findMany: async () => [] },
    lessonProgress: { findFirst: async () => null },
  };
  for (const [model, methods] of Object.entries(stubs)) {
    const original = prisma[model];
    prisma[model] = methods;
    t.after(() => { prisma[model] = original; });
  }

  const app = express();
  app.use(express.json());
  app.use('/api/admin', adminRoutes);
  const server = app.listen(0, '127.0.0.1');
  await new Promise(resolve => server.once('listening', resolve));
  t.after(() => new Promise(resolve => server.close(resolve)));

  const call = async (role, { method, path, body }, claimedRole = role) => {
    const token = jwt.sign({ id: ID[role], role: claimedRole }, process.env.JWT_SECRET);
    const response = await fetch(`http://127.0.0.1:${server.address().port}/api/admin${path}`, {
      method,
      headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' },
      body: body ? JSON.stringify(body) : undefined,
    });
    return { status: response.status, body: await response.json() };
  };
  return { call, writes };
}

test('giáo viên bị 403 ở cả 4 thao tác ghi tài khoản, không có lệnh ghi nào chạy', async t => {
  const { call, writes } = await setup(t);
  for (const request of ACCOUNT_WRITES) {
    const label = `${request.method} ${request.path}`;
    const { status, body } = await call('TEACHER', request);
    assert.equal(status, 403, label);
    // Interceptor ở frontend đăng xuất người dùng nếu thông báo chứa các chữ này.
    assert.doesNotMatch(body.message.toLowerCase(), /token|hết hạn|xác thực|unauthorized/, label);
  }
  assert.deepEqual(writes, []);
});

test('giáo viên không tự nâng quyền được, kể cả khi token ghi role ADMIN hay đổi cách viết đường dẫn', async t => {
  const { call, writes } = await setup(t);
  const selfPromote = { method: 'PUT', path: `/users/${ID.TEACHER}`, body: { role: 'ADMIN' } };
  assert.equal((await call('TEACHER', selfPromote)).status, 403);
  assert.equal((await call('TEACHER', selfPromote, 'ADMIN')).status, 403);
  assert.equal((await call('TEACHER', { ...selfPromote, path: `/USERS/${ID.TEACHER}/` })).status, 403);
  assert.deepEqual(writes, []);
});

test('admin vẫn tạo, sửa, xoá và đặt lại mật khẩu được', async t => {
  const { call, writes } = await setup(t);
  for (const request of ACCOUNT_WRITES) {
    const { status } = await call('ADMIN', request);
    assert.equal(status, request.ok, `${request.method} ${request.path}`);
  }
  assert.deepEqual(writes, ACCOUNT_WRITES.map(request => request.write));
});

test('học viên vẫn bị chặn như trước', async t => {
  const { call, writes } = await setup(t);
  for (const request of ACCOUNT_WRITES) {
    assert.equal((await call('STUDENT', request)).status, 403, `${request.method} ${request.path}`);
  }
  assert.deepEqual(writes, []);
});

test('giáo viên giữ nguyên quyền xem, mở và thu hồi khoá bài', async t => {
  const { call } = await setup(t);
  const view = await call('TEACHER', { method: 'GET', path: `/users/${TARGET}/lesson-access` });
  assert.equal(view.status, 404); // đã vào tới handler: dữ liệu giả không có khoá học
  assert.equal(view.body.message, 'Không tìm thấy khoá học');
  const grant = await call('TEACHER', { method: 'POST', path: `/users/${TARGET}/lesson-unlocks`, body: { lessonIds: [LESSON] } });
  assert.equal(grant.status, 201);
  const revoke = await call('TEACHER', { method: 'DELETE', path: `/users/${TARGET}/lesson-unlocks/${LESSON}` });
  assert.equal(revoke.status, 200);
});
