// Số liệu trang Tổng quan admin: xu hướng 14 ngày, gom lượt nộp, lượt đạt và tài khoản mới theo ngày giờ Việt Nam.
const test = require('node:test'), assert = require('node:assert/strict'), path = require('node:path');
process.env.TS_NODE_PROJECT = path.resolve(__dirname, '../tsconfig.json');
process.env.DATABASE_URL = 'postgresql://unused@127.0.0.1:1/unused'; // prisma chỉ được nạp, không kết nối
require('ts-node/register/transpile-only');
const { buildDailyActivity } = require('../src/modules/admin/adminController');

const NOW = new Date('2026-12-07T09:00:00Z'); // 16:00 giờ Việt Nam

test('trả về đủ 14 ngày, cũ nhất trước, ngày cuối là hôm nay theo giờ Việt Nam', () => {
  const days = buildDailyActivity([], [], NOW);
  assert.equal(days.length, 14);
  assert.equal(days[0].date, '2026-11-24');
  assert.equal(days[13].date, '2026-12-07');
  assert.ok(days.every(day => day.submissions === 0 && day.passed === 0 && day.newUsers === 0));
});

test('đếm lượt nộp, lượt đạt và tài khoản mới vào đúng ngày', () => {
  const days = buildDailyActivity(
    [
      { submittedAt: new Date('2026-12-07T01:00:00Z'), status: 'PASSED' },
      { submittedAt: new Date('2026-12-07T02:00:00Z'), status: 'FAILED' },
      { submittedAt: new Date('2026-12-05T10:00:00Z'), status: 'PASSED' },
    ],
    [{ createdAt: new Date('2026-12-06T03:00:00Z') }],
    NOW,
  );
  const byDate = Object.fromEntries(days.map(day => [day.date, day]));
  assert.deepEqual(byDate['2026-12-07'], { date: '2026-12-07', submissions: 2, passed: 1, newUsers: 0 });
  assert.deepEqual(byDate['2026-12-05'], { date: '2026-12-05', submissions: 1, passed: 1, newUsers: 0 });
  assert.equal(byDate['2026-12-06'].newUsers, 1);
});

test('dùng ranh giới ngày giờ Việt Nam, không phải UTC', () => {
  // 18:30 UTC ngày 06/12 = 01:30 sáng 07/12 ở Việt Nam.
  const days = buildDailyActivity([{ submittedAt: new Date('2026-12-06T18:30:00Z'), status: 'PASSED' }], [], NOW);
  assert.equal(days[13].submissions, 1);
  assert.equal(days[12].submissions, 0);
});

test('bỏ qua dữ liệu nằm ngoài cửa sổ 14 ngày', () => {
  const days = buildDailyActivity([{ submittedAt: new Date('2026-11-01T05:00:00Z'), status: 'PASSED' }], [], NOW);
  assert.equal(days.reduce((sum, day) => sum + day.submissions, 0), 0);
});

