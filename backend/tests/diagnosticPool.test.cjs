// Kho bài chẩn đoán do AI sinh (spec lộ trình mục 6, A1–A2).
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const Module = require('node:module');
require('ts-node/register/transpile-only');

// Worker và repository import prisma; test không dùng DB thật.
const originalLoad = Module._load;
Module._load = function (name, parent, isMain) {
  const resolved = Module._resolveFilename(name, parent);
  if (String(resolved).replace(/\\/g, '/').endsWith('/infrastructure/database/prisma.ts')) return { prisma: {} };
  return originalLoad.apply(this, arguments);
};
const pool = require('../src/modules/diagnostics/diagnosticPool');
const { POOL_SCHEMA_STATEMENTS, DIAGNOSTIC_POOL_MIGRATION } = require('../src/modules/diagnostics/diagnosticPoolSchema');
const { runDiagnosticPoolTick } = require('../src/modules/diagnostics/diagnosticPoolWorker');
const { GATEWAYS } = require('../src/modules/onboarding/pretestBankGate');
const { getLanguageGraphConfig } = require('../src/modules/onboarding/onboardingConfig');
Module._load = originalLoad;

const ON = { enabled: true, targetPerCell: 2, dailyLimit: 30, maxConsecutiveFailures: 3 };
const NOW = Date.parse('2026-12-13T12:00:00Z');
const emptySnapshot = () => ({ items: [], attempts: [], usedToday: 0, lastDeferredAt: null });

/** Báo cáo pipeline hợp lệ cho một ô, giống cấu trúc ai-service trả về. */
function verifiedReport(cell, traceId, overrides = {}) {
  const exercise = {
    exercise_id: crypto.randomUUID(), title: `Bài ${cell.skillId} ${cell.difficulty}`,
    language: pool.AI_LANGUAGE[cell.language], concept_id: cell.skillId, difficulty: cell.difficulty,
    qc_status: 'VERIFIED', reference_solution: 'print(1)', problem_statement: 'In 1.',
    test_cases: [{ input: '', expected_output: '1\n', is_hidden: false }, { input: '', expected_output: '1\n', is_hidden: true }],
    ...overrides.exercise,
  };
  exercise.artifact_hash = overrides.artifactHash ?? crypto.createHash('sha256').update(exercise.exercise_id).digest('hex');
  return {
    trace_id: traceId, status: 'SUCCEEDED', exercise,
    agent_traces: overrides.agentTraces ?? [{ agent: 'PublicationGate', status: 'SUCCEEDED',
      output: { approved: true, artifact_hash: exercise.artifact_hash, critic_score: 0.9 } }],
    ...overrides.report,
  };
}

test('mọi ô: gateway 3 ngôn ngữ × 12 kỹ năng × 3 độ khó, rồi ô luyện tập cho kỹ năng chưa có bài học', () => {
  const cells = pool.poolCells();
  // PY-OOP-04 vừa là gateway vừa chưa có bài học: ô EASY/MEDIUM của nó không bị lặp.
  assert.equal(cells.length, 3 * 12 * 3 + (9 - 1) * 2);
  assert.ok(cells.slice(108).every(cell => pool.withoutLesson(cell) && ['EASY', 'MEDIUM'].includes(cell.difficulty)));
  for (const [language, file] of [['PYTHON', 'pythonSkillGraph.json'], ['JAVASCRIPT', 'javascriptSkillGraph.json'], ['CPP', 'cppSkillGraph.json']]) {
    const raw = JSON.parse(fs.readFileSync(path.resolve(__dirname, '../src/infrastructure/data', file), 'utf8'));
    const mapped = new Set(Object.values(raw.lesson_mappings || {}));
    assert.deepEqual([...pool.SKILLS_WITHOUT_LESSONS[language]].sort(), raw.skills.map(s => s.id).filter(id => !mapped.has(id)).sort(), language);
  }
  assert.equal(new Set(cells.map(pool.cellKey)).size, cells.length);
  for (const language of pool.POOL_LANGUAGES) {
    const skills = new Set(getLanguageGraphConfig(language).skills.map(skill => skill.id));
    for (const skillId of GATEWAYS[language]) assert.ok(skills.has(skillId), `${language} ${skillId}`);
  }
  // Dễ trước: toàn bộ ô EASY đứng trước MEDIUM.
  assert.ok(cells.slice(0, 36).every(cell => cell.difficulty === 'EASY'));
});

test('job mặc định TẮT và giới hạn cấu hình được kẹp trong khoảng an toàn', () => {
  assert.equal(pool.poolConfigFromEnv({}).enabled, false);
  assert.deepEqual(pool.poolConfigFromEnv({}), { enabled: false, targetPerCell: 2, dailyLimit: 30, maxConsecutiveFailures: 3 });
  const custom = pool.poolConfigFromEnv({ DIAGNOSTIC_POOL_WORKER: 'on', DIAGNOSTIC_POOL_DAILY_LIMIT: '9999', DIAGNOSTIC_POOL_TARGET_PER_CELL: 'x' });
  assert.deepEqual([custom.enabled, custom.dailyLimit, custom.targetPerCell], [true, 500, 2]);
});

test('chọn ô: lấp mỗi ô 1 bài trước khi lên 2, bỏ qua ô đang chạy, đang lùi thời gian hoặc bị khoá', () => {
  const cells = pool.poolCells();
  const [first, second, third] = cells;
  const row = (cell, extra) => ({ language: cell.language, skill_id: cell.skillId, difficulty: cell.difficulty, ...extra });
  assert.deepEqual(pool.nextPoolCell(cells, new Map(), ON, NOW), first);

  // Ô 1 đã có 1 bài, ô 2 đang chạy, ô 3 vừa lỗi 1 lần (chờ 10 phút) → sang ô 4.
  const states = pool.cellStates([row(first, { active: 1 })], [
    row(second, { status: 'RUNNING', created_at: new Date(NOW - 1000) }),
    row(third, { status: 'FAILED', created_at: new Date(NOW - 60 * 1000) }),
  ]);
  assert.deepEqual(pool.nextPoolCell(cells, states, ON, NOW), cells[3]);
  // Hết thời gian lùi thì ô 3 được thử lại.
  assert.deepEqual(pool.nextPoolCell(cells, states, ON, NOW + 11 * 60 * 1000), third);

  // Lỗi 3 lần liên tiếp thì khoá; một lần thành công ở giữa cắt chuỗi lỗi; DEFERRED không tính.
  const failedAt = minutes => row(third, { status: 'FAILED', created_at: new Date(NOW - minutes * 60 * 1000) });
  const blocked = pool.cellStates([], [failedAt(500), failedAt(600), failedAt(700)]);
  assert.equal(blocked.get(pool.cellKey(third)).consecutiveFailures, 3);
  const reset = pool.cellStates([], [failedAt(500), row(third, { status: 'DEFERRED', created_at: new Date(NOW - 550 * 60000) }),
    row(third, { status: 'SUCCEEDED', created_at: new Date(NOW - 560 * 60000) }), failedAt(600), failedAt(700)]);
  assert.equal(reset.get(pool.cellKey(third)).consecutiveFailures, 1);
  const allFull = pool.cellStates(cells.map(cell => row(cell, { active: 2 })), []);
  assert.equal(pool.nextPoolCell(cells, allFull, ON, NOW), null);
  assert.equal(pool.failureBackoffMs(20), 6 * 60 * 60 * 1000);
});

test('quyết định nhịp: tắt, AI Tutor tắt, thiếu EC2, hết hạn mức ngày, vừa bị báo bận', () => {
  const base = { config: ON, tutorEnabled: true, sandboxReady: true, snapshot: emptySnapshot(), now: NOW };
  assert.equal(pool.decidePoolAction({ ...base, config: { ...ON, enabled: false } }).kind, 'disabled');
  assert.equal(pool.decidePoolAction({ ...base, tutorEnabled: false }).kind, 'tutor-off');
  assert.equal(pool.decidePoolAction({ ...base, sandboxReady: false }).kind, 'sandbox-off');
  assert.equal(pool.decidePoolAction({ ...base, snapshot: { ...emptySnapshot(), usedToday: 30 } }).kind, 'daily-limit');
  assert.equal(pool.decidePoolAction({ ...base, snapshot: { ...emptySnapshot(), lastDeferredAt: new Date(NOW - 60000) } }).kind, 'busy-pause');
  assert.equal(pool.decidePoolAction({ ...base, snapshot: { ...emptySnapshot(), lastDeferredAt: new Date(NOW - 6 * 60000) } }).kind, 'generate');
});

test('yêu cầu gửi pipeline ở chế độ kho: đúng kỹ năng, độ khó, không gắn học viên', () => {
  const cell = { language: 'JAVASCRIPT', skillId: 'JS-LOOP-01', difficulty: 'MEDIUM' };
  const request = pool.poolPipelineRequest(cell, 'pool_t1', 'Vòng lặp', ['Bài A'], true);
  assert.equal(request.language, 'javascript');
  assert.equal(request.target_concept_id, 'JS-LOOP-01');
  assert.deepEqual([request.learner_context.pool_generation, request.learner_context.pool_difficulty], [true, 'MEDIUM']);
  assert.deepEqual(request.learner_context.states, {});
  assert.equal(request.learner_context.pool_without_lesson, false);
  assert.equal(pool.poolPipelineRequest({ language: 'PYTHON', skillId: 'PY-LIST-03', difficulty: 'EASY' }, 'p', 'x', [], true)
    .learner_context.pool_without_lesson, true);
  assert.match(request.messages[0].content, /Tránh trùng các bài đã có: Bài A/);
});

test('chỉ bài có PublicationGate duyệt đúng artifact và đúng ô mới vào được kho', () => {
  const cell = { language: 'PYTHON', skillId: 'PY-LIST-01', difficulty: 'EASY' };
  const item = pool.poolItemFromReport(verifiedReport(cell, 't1'), cell, 't1');
  assert.deepEqual([item.skillId, item.difficulty, item.gate.approved], ['PY-LIST-01', 'EASY', true]);

  const rejects = (report, code) => assert.throws(() => pool.poolItemFromReport(report, cell, 't1'),
    error => error instanceof pool.PoolRejection && error.code === code);
  rejects(verifiedReport(cell, 't1', { agentTraces: [] }), 'PUBLICATION_GATE_MISSING');
  rejects(verifiedReport(cell, 't1', { agentTraces: [{ agent: 'PublicationGate', status: 'SUCCEEDED', output: { approved: false } }] }), 'PUBLICATION_GATE_MISSING');
  rejects(verifiedReport(cell, 't1', { agentTraces: [{ agent: 'PublicationGate', status: 'SUCCEEDED', output: { approved: true, artifact_hash: 'b'.repeat(64) } }] }), 'ARTIFACT_HASH_MISMATCH');
  rejects(verifiedReport(cell, 't1', { exercise: { qc_status: 'PENDING' } }), 'NOT_VERIFIED');
  rejects(verifiedReport(cell, 't1', { exercise: { difficulty: 'HARD' } }), 'CELL_MISMATCH');
  rejects(verifiedReport(cell, 't1', { exercise: { concept_id: 'PY-LIST-02' } }), 'CELL_MISMATCH');
  rejects(verifiedReport(cell, 't1', { exercise: { test_cases: [{ input: '', expected_output: '1', is_hidden: false }] } }), 'ARTIFACT_INVALID');
  rejects(verifiedReport(cell, 'khác'), 'TRACE_MISMATCH');
  rejects({ trace_id: 't1', status: 'FAILED', exercise: null, error: { code: 'REPAIR_LIMIT_REACHED' } }, 'REPAIR_LIMIT_REACHED');
});

/** Repository giả trong bộ nhớ, đủ để chạy job từ đầu tới cuối. */
function fakeRepo() {
  const state = { items: [], attempts: [] };
  return {
    state,
    async ensurePoolStorage() { return true; },
    async sweepOrphanAttempts() { return 0; },
    async loadPoolSnapshot() {
      const counts = new Map();
      for (const item of state.items) counts.set(item.key, (counts.get(item.key) || 0) + 1);
      return {
        items: [...counts].map(([key, active]) => { const [language, skill_id, difficulty] = key.split(':'); return { language, skill_id, difficulty, active }; }),
        attempts: state.attempts.map(a => ({ language: a.cell.language, skill_id: a.cell.skillId, difficulty: a.cell.difficulty, status: a.status, created_at: a.createdAt })),
        usedToday: state.attempts.filter(a => a.status !== 'DEFERRED').length,
        lastDeferredAt: state.attempts.filter(a => a.status === 'DEFERRED').map(a => a.createdAt).pop() || null,
      };
    },
    async startAttempt(cell, traceId) {
      if (state.attempts.some(a => a.status === 'RUNNING' && pool.cellKey(a.cell) === pool.cellKey(cell))) return false;
      state.attempts.push({ traceId, cell, status: 'RUNNING', createdAt: new Date(NOW) });
      return true;
    },
    async finishAttempt(traceId, status, errorCode, poolItemId = null) {
      Object.assign(state.attempts.find(a => a.traceId === traceId), { status, errorCode, poolItemId });
    },
    async insertPoolItem(item) {
      if (state.items.some(existing => existing.artifactHash === item.artifactHash)) return null;
      const id = crypto.randomUUID();
      state.items.push({ ...item, id, key: pool.cellKey(item) });
      return id;
    },
    async activeTitles(cell) { return state.items.filter(item => item.skillId === cell.skillId).map(item => item.title); },
  };
}

let traceCounter = 0;
function deps(repo, callPipeline, config = ON) {
  return { config: () => config, tutorEnabled: async () => true, sandboxReady: () => true, now: () => NOW,
    newTraceId: () => `pool_${++traceCounter}`, skillName: cell => cell.skillId, callPipeline, repo };
}

test('job: bài đạt vào kho, lần chạy lại sang ô kế tiếp chứ không sinh trùng ô đã đủ', async () => {
  const repo = fakeRepo();
  const requests = [];
  const call = async request => { requests.push(request);
    const cell = pool.poolCells().find(c => c.skillId === request.target_concept_id && c.difficulty === request.learner_context.pool_difficulty);
    return { kind: 'report', report: verifiedReport(cell, request.trace_id) }; };
  const first = await runDiagnosticPoolTick(deps(repo, call, { ...ON, targetPerCell: 1 }));
  const second = await runDiagnosticPoolTick(deps(repo, call, { ...ON, targetPerCell: 1 }));
  assert.deepEqual([first.outcome, second.outcome], ['added', 'added']);
  assert.notDeepEqual(first.cell, second.cell);
  assert.equal(repo.state.items.length, 2);
  assert.deepEqual(repo.state.attempts.map(a => a.status), ['SUCCEEDED', 'SUCCEEDED']);
  assert.notEqual(requests[0].trace_id, requests[1].trace_id);
});

test('job: bài lỗi hoặc thiếu PublicationGate không vào kho; AI bận thì ghi DEFERRED và nghỉ', async () => {
  const repo = fakeRepo();
  const failed = await runDiagnosticPoolTick(deps(repo, async request => ({ kind: 'report',
    report: { trace_id: request.trace_id, status: 'FAILED', exercise: null, error: { code: 'REPAIR_LIMIT_REACHED' } } })));
  assert.deepEqual([failed.outcome, failed.errorCode], ['failed', 'REPAIR_LIMIT_REACHED']);
  const noGate = await runDiagnosticPoolTick(deps(repo, async request => {
    const cell = pool.poolCells().find(c => c.skillId === request.target_concept_id && c.difficulty === request.learner_context.pool_difficulty);
    return { kind: 'report', report: verifiedReport(cell, request.trace_id, { agentTraces: [] }) }; }));
  assert.deepEqual([noGate.outcome, noGate.errorCode], ['failed', 'PUBLICATION_GATE_MISSING']);
  const crashed = await runDiagnosticPoolTick(deps(repo, async () => { throw new Error('AI_SERVICE_HTTP_502'); }));
  assert.deepEqual([crashed.outcome, crashed.errorCode], ['failed', 'AI_SERVICE_HTTP_502']);
  assert.equal(repo.state.items.length, 0);

  const busy = await runDiagnosticPoolTick(deps(repo, async () => ({ kind: 'busy' })));
  assert.equal(busy.outcome, 'deferred');
  const paused = await runDiagnosticPoolTick(deps(repo, async () => { throw new Error('không được gọi'); }));
  assert.equal(paused.outcome, 'busy-pause');
});

test('job: hết hạn mức ngày thì không gọi pipeline', async () => {
  const repo = fakeRepo();
  const call = async () => { throw new Error('không được gọi'); };
  for (let i = 0; i < 2; i++) repo.state.attempts.push({ traceId: `x${i}`, cell: pool.poolCells()[i], status: 'FAILED', createdAt: new Date(NOW - 3600e3) });
  assert.equal((await runDiagnosticPoolTick(deps(repo, call, { ...ON, dailyLimit: 2 }))).outcome, 'daily-limit');
  assert.equal((await runDiagnosticPoolTick(deps(repo, call, { ...ON, enabled: false }))).outcome, 'disabled');
});

test('migration.sql chứa đúng các câu lệnh tạo bảng mà job chạy khi khởi động', () => {
  const file = path.resolve(__dirname, '../prisma/migrations', DIAGNOSTIC_POOL_MIGRATION, 'migration.sql');
  const sql = fs.readFileSync(file, 'utf8').replace(/\r\n/g, '\n');
  for (const statement of POOL_SCHEMA_STATEMENTS) assert.ok(sql.includes(statement.replace(/\r\n/g, '\n') + ';'), statement.slice(0, 60));
});

test('ràng buộc DB (PGlite): bài thiếu PublicationGate, chưa VERIFIED hay sai hash bị từ chối; một RUNNING mỗi ô', async t => {
  let PGlite;
  try { ({ PGlite } = await import('@electric-sql/pglite')); } catch { t.skip('Không có @electric-sql/pglite'); return; }
  const db = new PGlite();
  try {
    for (const statement of POOL_SCHEMA_STATEMENTS) await db.exec(statement);
    for (const statement of POOL_SCHEMA_STATEMENTS) await db.exec(statement); // chạy lại không lỗi
    const hash = 'c'.repeat(64);
    const insert = (gate, qc = 'VERIFIED', h = hash) => db.query(
      'INSERT INTO diagnostic_pool_items(language,skill_id,difficulty,exercise_id,title,artifact,artifact_hash,qc_status,gate,generator_trace_id) ' +
      "VALUES('PYTHON','PY-LIST-01','EASY',$1,'Bài','{}'::jsonb,$2,$3,$4::jsonb,'t')", [crypto.randomUUID(), h, qc, JSON.stringify(gate)]);
    await assert.rejects(insert({}), /check/i);
    await assert.rejects(insert({ approved: false, artifact_hash: hash }), /check/i);
    await assert.rejects(insert({ approved: true, artifact_hash: 'd'.repeat(64) }), /check/i);
    await assert.rejects(insert({ approved: true, artifact_hash: hash }, 'PENDING'), /check/i);
    await insert({ approved: true, artifact_hash: hash });
    await assert.rejects(insert({ approved: true, artifact_hash: hash }), /duplicate|unique/i);

    const attempt = id => db.query("INSERT INTO diagnostic_pool_attempts(trace_id,language,skill_id,difficulty,status) VALUES($1,'PYTHON','PY-LIST-01','EASY','RUNNING')", [id]);
    await attempt('a1');
    await assert.rejects(attempt('a2'), /duplicate|unique/i);
    await db.query("UPDATE diagnostic_pool_attempts SET status='FAILED' WHERE trace_id='a1'");
    await attempt('a3');
  } finally { await db.close(); }
});
