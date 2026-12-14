// Bộ bài chẩn đoán soạn tay (diagnostic-bank-v1): cấu trúc, độ phủ và artifact đưa vào kho.
const test = require('node:test');
const assert = require('node:assert/strict');
const Module = require('node:module');
require('ts-node/register/transpile-only');

const originalLoad = Module._load;
Module._load = function (name, parent, isMain) {
  const resolved = Module._resolveFilename(name, parent);
  if (String(resolved).replace(/\\/g, '/').endsWith('/infrastructure/database/prisma.ts')) return { prisma: {} };
  return originalLoad.apply(this, arguments);
};
const bank = require('../src/modules/diagnostics/diagnosticBank');
const { GATEWAYS } = require('../src/modules/onboarding/pretestBankGate');
const { SKILLS_WITHOUT_LESSONS } = require('../src/modules/diagnostics/diagnosticPool');
const { draftSchema, specificationSchema } = require('../src/modules/adaptive/adaptive.contracts');
const { publicDiagnosticItem } = require('../src/modules/diagnostics/diagnosticSession');
const { getLanguageGraphConfig } = require('../src/modules/onboarding/onboardingConfig');
Module._load = originalLoad;

const LANGUAGES = ['PYTHON', 'JAVASCRIPT', 'CPP'];

for (const language of LANGUAGES) {
  test(`${language}: bộ bài đúng cấu trúc và phủ mọi kỹ năng gateway ở cả 3 mức`, () => {
    const data = bank.loadDiagnosticBank(language);
    assert.deepEqual(bank.bankErrors(data, language), []);
    const graph = getLanguageGraphConfig(language);
    const known = new Set(graph.skills.map(skill => skill.id));
    for (const item of data.items) assert.ok(known.has(item.skill), `${item.id}: kỹ năng không có trong đồ thị`);
    const have = new Set(data.items.map(item => `${item.skill}:${item.difficulty}`));
    for (const skill of GATEWAYS[language])
      for (const difficulty of ['EASY', 'MEDIUM', 'HARD']) assert.ok(have.has(`${skill}:${difficulty}`), `thiếu ${skill} ${difficulty}`);
    for (const skill of SKILLS_WITHOUT_LESSONS[language])
      for (const difficulty of ['EASY', 'MEDIUM']) assert.ok(have.has(`${skill}:${difficulty}`), `thiếu bài luyện tập ${skill} ${difficulty}`);
  });

  test(`${language}: artifact hợp lệ với máy chấm, ổn định, và đề công khai không lộ lời giải hay test ẩn`, () => {
    const data = bank.loadDiagnosticBank(language);
    const hashes = new Set();
    for (const item of data.items) {
      const pool = bank.bankPoolItem(language, item, 'Tên kỹ năng');
      assert.deepEqual(bank.bankPoolItem(language, item, 'Tên kỹ năng'), pool, `${item.id}: phải ổn định`);
      assert.match(pool.artifactHash, /^[a-f0-9]{64}$/);
      assert.equal(pool.gate.approved, true);
      assert.equal(pool.gate.artifact_hash, pool.artifactHash);
      assert.match(pool.exerciseId, /^[0-9a-f]{8}-[0-9a-f]{4}-5[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
      assert.ok(pool.traceId.startsWith(`${bank.BANK_TRACE_PREFIX}${item.id}:`));
      assert.ok(!hashes.has(pool.artifactHash)); hashes.add(pool.artifactHash);
      draftSchema.parse(pool.artifact);
      specificationSchema.parse(pool.artifact.spec_snapshot);
      const shown = publicDiagnosticItem({ id: 'x', position: 1, skillId: item.skill, difficulty: item.difficulty, artifact: pool.artifact }, 'Tên');
      assert.equal(shown.testCases.length, 2);
      const text = JSON.stringify(shown);
      assert.ok(!text.includes(item.solution), `${item.id}: lộ lời giải`);
      for (const hidden of item.tests.filter(t => t.hidden)) assert.ok(hidden.expected.length < 3 || !shown.testCases.some(t => t.expectedOutput === hidden.expected && t.input === hidden.input));
      assert.match(shown.problemDescription, /## Mô tả[\s\S]*## Input[\s\S]*## Output[\s\S]*## Ví dụ/);
    }
  });
}

test('bankErrors bắt các lỗi soạn bài thường gặp', () => {
  const data = bank.loadDiagnosticBank('PYTHON');
  const item = structuredClone(data.items[0]);
  const broken = { ...data, items: [
    { ...item, id: 'SAI' },
    { ...item, tests: item.tests.slice(0, 3) },
    { ...item, tests: item.tests.map(t => ({ ...t, boundary: false })) },
    { ...item, tests: item.tests.map(t => ({ ...t, expected: 'x' })) },
  ] };
  const errors = bank.bankErrors(broken, 'PYTHON').join('\n');
  for (const fragment of ['id phải là', 'cần 4-8 test', 'test biên', 'cùng kết quả', 'trùng id']) assert.ok(errors.includes(fragment), fragment);
  assert.ok(bank.bankErrors({ ...data, language: 'CPP' }, 'PYTHON').length > 0);
});
