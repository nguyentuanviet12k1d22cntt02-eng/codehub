/**
 * Route key nội bộ phải có chữ ký; tự đăng ký chỉ tạo được học viên. Không cần DB thật.
 * Chạy: npm run build && node --test tests/internalKeysAndSignup.test.cjs
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const { createHmac } = require('node:crypto');
const express = require('express');

process.env.ADAPTIVE_INTERNAL_SECRET = 'unit-test-only';
process.env.JWT_SECRET = 'unit-test-only';
const { prisma } = require('../dist/infrastructure/database/prisma');
const email = require('../dist/infrastructure/email/emailService');
const { aiKeyInternalRouter } = require('../dist/modules/ai-keys/aiKey.routes');

test.after(() => prisma.$disconnect().catch(() => {}));

const stub = (t, model, methods) => {
  const original = prisma[model];
  Object.defineProperty(prisma, model, { value: methods, configurable: true, writable: true });
  t.after(() => Object.defineProperty(prisma, model, { value: original, configurable: true, writable: true }));
};
const sign = (body, secret = 'unit-test-only', time = Math.floor(Date.now() / 1000)) => ({
  'Content-Type': 'application/json',
  'X-Adaptive-Time': String(time),
  'X-Adaptive-Signature': createHmac('sha256', secret).update(time + '.' + body).digest('hex'),
});

test('route key nội bộ: không chữ ký hoặc chữ ký sai đều bị 401, không đọc DB', async t => {
  let reads = 0;
  stub(t, 'aIProviderKey', { findMany: async () => { reads += 1; return [{ id: '1', provider: 'GROQ', apiKey: 'fake-key' }]; } });
  const app = express();
  app.use('/api/internal/ai-keys', aiKeyInternalRouter);
  const server = app.listen(0);
  t.after(() => server.close());
  const url = `http://127.0.0.1:${server.address().port}/api/internal/ai-keys`;

  for (const [path, method] of [['/active', 'GET'], ['/logs', 'GET'], ['/report', 'POST'], ['/log', 'POST']]) {
    const res = await fetch(url + path, { method, headers: { 'Content-Type': 'application/json' }, body: method === 'POST' ? '{}' : undefined });
    assert.equal(res.status, 401, path);
  }
  assert.equal((await fetch(url + '/active', { headers: sign('', 'wrong') })).status, 401);
  assert.equal((await fetch(url + '/active', { headers: sign('', 'unit-test-only', 1000) })).status, 401);
  assert.equal(reads, 0);

  const ok = await fetch(url + '/active', { headers: sign('') });
  assert.equal(ok.status, 200);
  assert.deepEqual((await ok.json()).groqKeys, ['fake-key']);

  // POST: chữ ký phải khớp đúng nội dung gửi.
  const body = JSON.stringify({ success: true });
  const tampered = await fetch(url + '/report', { method: 'POST', headers: sign(body), body: JSON.stringify({ success: false }) });
  assert.equal(tampered.status, 401);
  const signed = await fetch(url + '/report', { method: 'POST', headers: sign(body), body });
  assert.notEqual(signed.status, 401);
});

test('tự đăng ký: TEACHER/ADMIN bị từ chối, bỏ trống role thành học viên', async t => {
  let otp; let created; let sent = 0;
  const original = email.sendVerificationOtp;
  email.sendVerificationOtp = async (_to, code) => { otp = code; sent += 1; return true; };
  t.after(() => { email.sendVerificationOtp = original; });
  stub(t, 'user', { findFirst: async () => null, create: async ({ data }) => { created = data; return data; } });
  // Controller đặt setInterval dọn OTP; thay tạm để tiến trình test thoát được.
  const interval = global.setInterval;
  global.setInterval = () => ({ unref() {} });
  const { register, verifyOtp } = require('../dist/modules/auth/authController');
  global.setInterval = interval;
  const res = () => ({ code: 0, status(c) { this.code = c; return this; }, json() { return this; } });
  const signup = async role => {
    const out = res();
    await register({ body: { username: 'user-signup', email: 'signup@test.local', password: 'unit-test-only', ...(role && { role }) } }, out);
    return out.code;
  };
  t.mock.method(console, 'error', () => {});

  assert.equal(await signup('TEACHER'), 400);
  assert.equal(await signup('ADMIN'), 400);
  assert.equal(sent, 0);
  assert.equal(await signup(), 200);
  const done = res();
  await verifyOtp({ body: { email: 'signup@test.local', otp } }, done);
  assert.equal(done.code, 201);
  assert.equal(created.role, 'STUDENT');
});
