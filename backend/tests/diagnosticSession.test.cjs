// Lượt chẩn đoán sau khảo sát (spec lộ trình mục 6, A3–A5).
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const Module = require('node:module');
require('ts-node/register/transpile-only');

const originalLoad = Module._load;
Module._load = function (name, parent, isMain) {
  const resolved = Module._resolveFilename(name, parent);
  if (String(resolved).replace(/\\/g, '/').endsWith('/infrastructure/database/prisma.ts')) return { prisma: {} };
  return originalLoad.apply(this, arguments);
};
const rules = require('../src/modules/diagnostics/diagnosticSession');
const service = require('../src/modules/diagnostics/diagnosticSessionService');
const { SESSION_SCHEMA_STATEMENTS, DIAGNOSTIC_SESSIONS_MIGRATION } = require('../src/modules/diagnostics/diagnosticSessionSchema');
const { getLanguageGraphConfig } = require('../src/modules/onboarding/onboardingConfig');
Module._load = originalLoad;

const PY = getLanguageGraphConfig('PYTHON');
const JS = getLanguageGraphConfig('JAVASCRIPT');
const allSkills = graph => new Set(graph.skills.map(skill => skill.id));

test('độ khó khởi điểm theo tự đánh giá và kinh nghiệm; thích ứng lên/giữ/hạ theo kết quả', () => {
  assert.equal(rules.startDifficulty(1, 'OVER_1_YEAR'), 'EASY');
  assert.equal(rules.startDifficulty(2, 'NONE'), 'EASY');
  assert.equal(rules.startDifficulty(2, '3_TO_12_MONTHS'), 'MEDIUM');
  assert.equal(rules.startDifficulty(3, 'LESS_THAN_3_MONTHS'), 'MEDIUM');
  assert.equal(rules.startDifficulty(3, 'OVER_1_YEAR'), 'HARD');
  assert.equal(rules.startDifficulty(undefined, 'NONE'), 'EASY');
  assert.equal(rules.nextDifficulty('EASY', true, 3, 3), 'MEDIUM');
  assert.equal(rules.nextDifficulty('HARD', true, 3, 3), 'HARD');
  assert.equal(rules.nextDifficulty('MEDIUM', false, 2, 4), 'MEDIUM');
  assert.equal(rules.nextDifficulty('MEDIUM', false, 1, 4), 'EASY');
  assert.equal(rules.nextDifficulty('EASY', false, 0, 4), 'EASY');
});

test('khảo sát → điểm %: 70% tự đánh giá, 30% kinh nghiệm; điểm → 1 trong 10 bộ đề', () => {
  const mods = ['A', 'B'];
  assert.equal(rules.surveyScore({}, 'NONE', mods), 0);
  assert.equal(rules.surveyScore({ A: 3, B: 3 }, 'OVER_1_YEAR', mods), 100);
  assert.equal(rules.surveyScore({ A: 2, B: 2 }, 'NONE', mods), 35);
  assert.equal(rules.surveyScore({ A: 1, B: 3 }, '3_TO_12_MONTHS', mods), 55);
  assert.equal(rules.surveyScore({ A: 3 }, 'LESS_THAN_3_MONTHS', mods), 45, 'module không trả lời tính 0');
  assert.equal(rules.surveyScore({ A: 9 }, 'KHAC', mods), 0, 'giá trị lạ tính 0');
  assert.deepEqual([0, 1, 10, 11, 35, 55, 90, 91, 100].map(rules.bandFromScore), [1, 1, 1, 2, 4, 6, 9, 10, 10]);
});

test('10 bộ đề: tỉ lệ Dễ/TB/Khó tăng dần, độ khó theo vị trí cố định', () => {
  assert.equal(rules.BAND_MIX.length, 10);
  for (const mix of rules.BAND_MIX) assert.equal(mix.EASY + mix.MEDIUM + mix.HARD, 100);
  const mean = band => rules.BAND_MIX[band - 1].MEDIUM + 2 * rules.BAND_MIX[band - 1].HARD;
  for (let band = 2; band <= 10; band++) assert.ok(mean(band) > mean(band - 1), `bộ ${band} phải khó hơn bộ ${band - 1}`);
  const seq = band => Array.from({ length: 8 }, (_, i) => rules.bandDifficulty(band, i));
  assert.deepEqual(seq(1), Array(8).fill('EASY'));
  assert.ok(!seq(10).includes('EASY'));
  assert.ok(seq(10).filter(d => d === 'HARD').length >= 6);
  assert.deepEqual(seq(4), seq(4), 'cùng bộ ra cùng dãy');
  const counts = seq(6).reduce((acc, d) => ({ ...acc, [d]: (acc[d] || 0) + 1 }), {});
  assert.ok(counts.EASY >= 1 && counts.MEDIUM >= 3 && counts.HARD >= 1, JSON.stringify(counts));
});

test('thích ứng theo cặp bài: đạt cả hai thì lên bộ, điểm cặp < 40% thì xuống bộ', () => {
  const g = (position, difficulty, passed, total = 4) => ({ position, moduleId: 'M', skillId: 'S', difficulty,
    status: passed === total ? 'PASSED' : 'FAILED', passedCases: passed, totalCases: total, errorCategory: null });
  assert.equal(rules.currentBand({ startBand: 5 }, [g(1, 'EASY', 4)]).band, 5, 'chưa đủ cặp');
  assert.equal(rules.currentBand({ startBand: 5 }, [g(1, 'EASY', 4), g(2, 'MEDIUM', 4)]).band, 6);
  assert.equal(rules.currentBand({ startBand: 5 }, [g(1, 'EASY', 4), g(2, 'MEDIUM', 0)]).band, 4, '1/3 < 40%');
  assert.equal(rules.currentBand({ startBand: 5 }, [g(1, 'EASY', 4), g(2, 'MEDIUM', 2)]).band, 5, '2/3 giữ nguyên');
  assert.equal(rules.currentBand({ startBand: 10 }, [g(1, 'HARD', 4), g(2, 'HARD', 4)]).band, 10);
  assert.equal(rules.currentBand({ startBand: 1 }, [g(1, 'EASY', 0), g(2, 'EASY', 0)]).band, 1);
  const { history } = rules.currentBand({ startBand: 3 }, [g(2, 'EASY', 4), g(1, 'EASY', 4), g(3, 'MEDIUM', 0), g(4, 'EASY', 0)]);
  assert.deepEqual(history.map(h => [h.afterPosition, h.from, h.to]), [[2, 3, 4], [4, 4, 3]]);
  const plan = { startBand: 1, slots: [], startDifficulty: {} };
  assert.equal(rules.difficultyForSlot(plan, { position: 3, moduleId: 'M', skillId: 'S' }, []), 'EASY');
  // Plan cũ (không có startBand) vẫn dùng luật theo module.
  const legacy = { slots: [], startDifficulty: { M: 'MEDIUM' } };
  assert.equal(rules.difficultyForSlot(legacy, { position: 1, moduleId: 'M', skillId: 'S' }, []), 'MEDIUM');
});

test('lập đề: mỗi module có bài, 6–8 bài, kỹ năng chưa đo được ưu tiên trước khi lặp lại', () => {
  const survey = goalId => ({ language: 'PYTHON', goalId, selfAssessment: {}, externalExperience: 'NONE' });
  const basics = rules.planDiagnostic(survey('GOAL_PY_BASICS'), PY, allSkills(PY));
  assert.deepEqual(basics.slots.map(slot => slot.skillId),
    ['PY-BASICS-01', 'PY-BASICS-03', 'PY-STRING-02', 'PY-FLOW-01', 'PY-FLOW-03', 'PY-FLOW-01']);
  const full = rules.planDiagnostic(survey('GOAL_PY_FULL'), PY, allSkills(PY));
  assert.equal(full.slots.length, 8);
  assert.equal(new Set(full.slots.map(slot => slot.skillId)).size, 8);
  assert.deepEqual(new Set(full.slots.map(slot => slot.moduleId)), new Set(PY.goals.find(g => g.goalId === 'GOAL_PY_FULL').moduleIds));
  for (const goal of JS.goals) {
    const plan = rules.planDiagnostic({ ...survey(goal.goalId), language: 'JAVASCRIPT' }, JS, allSkills(JS));
    assert.ok(plan.slots.length >= 6 && plan.slots.length <= 8, goal.goalId);
    assert.deepEqual(plan.slots.map(slot => slot.position), plan.slots.map((_, i) => i + 1));
  }
  // Chỉ dùng kỹ năng có bài trong kho; thiếu kho thì báo chưa sẵn sàng.
  const partial = rules.planDiagnostic(survey('GOAL_PY_BASICS'), PY, new Set(['PY-BASICS-01', 'PY-FLOW-01', 'PY-FLOW-03']));
  assert.ok(partial.slots.every(slot => ['PY-BASICS-01', 'PY-FLOW-01', 'PY-FLOW-03'].includes(slot.skillId)));
  assert.throws(() => rules.planDiagnostic(survey('GOAL_PY_BASICS'), PY, new Set(['PY-BASICS-01'])), /DIAGNOSTIC_POOL_NOT_READY/);
});

test('chọn bài: đúng độ khó, thiếu thì bậc dưới rồi bậc trên; ưu tiên bài học viên chưa gặp', () => {
  const item = (id, difficulty, servedToUser = 0) => ({ id, difficulty, servedToUser });
  assert.equal(rules.pickPoolItem([item('e', 'EASY'), item('m', 'MEDIUM')], 'MEDIUM').id, 'm');
  assert.equal(rules.pickPoolItem([item('e', 'EASY'), item('h', 'HARD')], 'MEDIUM').id, 'e');
  assert.equal(rules.pickPoolItem([item('h', 'HARD')], 'EASY').id, 'h');
  assert.equal(rules.pickPoolItem([item('a', 'EASY', 2), item('b', 'EASY', 0)], 'EASY').id, 'b');
  assert.equal(rules.pickPoolItem([], 'EASY'), null);
  // Cùng số lần gặp: bài soạn tay trước, rồi bài cũ nhất; luôn cùng kết quả.
  const ai = { id: 'ai', difficulty: 'EASY', servedToUser: 0, bank: false, createdAt: 1 };
  const bank = { id: 'bank', difficulty: 'EASY', servedToUser: 0, bank: true, createdAt: 5 };
  assert.equal(rules.pickPoolItem([ai, bank], 'EASY').id, 'bank');
  assert.equal(rules.pickPoolItem([{ ...bank, servedToUser: 1 }, ai], 'EASY').id, 'bank', 'bài kho vẫn trước bài AI kể cả khi đã gặp');
  const bank2 = { id: 'bank2', difficulty: 'EASY', servedToUser: 0, bank: true, createdAt: 9 };
  assert.equal(rules.pickPoolItem([{ ...bank, servedToUser: 1 }, bank2, ai], 'EASY').id, 'bank2', 'làm lại thì gặp bài kho khác nếu có');
  const bankMedium = { id: 'bankM', difficulty: 'MEDIUM', servedToUser: 0, bank: true, createdAt: 2 };
  assert.equal(rules.pickPoolItem([ai, bankMedium], 'EASY').id, 'bankM', 'còn bài kho mức khác thì không dùng bài AI');
  assert.equal(rules.pickPoolItem([ai], 'EASY').id, 'ai', 'hết bài kho mới dùng bài AI');
  assert.equal(rules.pickPoolItem([{ ...ai, id: 'z', createdAt: 9 }, ai], 'EASY').id, 'ai');
});

test('loại lỗi suy ra từ kết quả chấm', () => {
  const run = (status, extra = {}) => ({ passed: false, status: 'EXECUTED', test_results: [{ passed: false, status, is_hidden: false, stderr: '', ...extra }] });
  assert.equal(rules.errorCategory('x', { passed: true, test_results: [] }), 'NONE');
  assert.equal(rules.errorCategory('x', { passed: false, status: 'CONSTRAINT_VIOLATION', test_results: [] }), 'CONSTRAINT');
  assert.equal(rules.errorCategory('print(', run('RUNTIME_ERROR', { stderr: '  File "<submission>", line 1\n    print(\n         ^\nSyntaxError: \'(\' was never closed' })), 'SYNTAX');
  assert.equal(rules.errorCategory('x', run('TIMEOUT')), 'TIMEOUT');
  assert.equal(rules.errorCategory('x', run('RUNTIME_ERROR', { stderr: 'ZeroDivisionError: division by zero' })), 'RUNTIME');
  assert.equal(rules.errorCategory('x', run('SUCCESS')), 'WRONG_OUTPUT');
});

test('migration.sql chứa đúng các câu lệnh tạo bảng lượt chẩn đoán', () => {
  const sql = fs.readFileSync(path.resolve(__dirname, '../prisma/migrations', DIAGNOSTIC_SESSIONS_MIGRATION, 'migration.sql'), 'utf8').replace(/\r\n/g, '\n');
  for (const statement of SESSION_SCHEMA_STATEMENTS) assert.ok(sql.includes(statement + ';'), statement.slice(0, 60));
});

// ---------- Luồng đầy đủ trên Postgres thật (PGlite) ----------
const SECRET = { input: 'HIDDEN_INPUT_SECRET', expected: 'HIDDEN_EXPECTED_SECRET', solution: 'SOLUTION_SECRET_CODE' };

function artifact(skillId, difficulty) {
  return { exercise_id: crypto.randomUUID(), title: `${skillId} ${difficulty}`, language: 'python', concept_id: skillId, difficulty,
    problem_statement: `Đề ${skillId}`, starter_code: '# code', reference_solution: SECRET.solution, qc_status: 'VERIFIED',
    test_cases: [{ input: '1\n', expected_output: '1', is_hidden: false }, { input: SECRET.input, expected_output: SECRET.expected, is_hidden: true }] };
}

/** Máy chấm giả: hành vi theo nội dung code. */
async function fakeGrade(art, code) {
  if (code === 'INFRA') return { passed: false, status: 'INFRA_ERROR', errors: ['SANDBOX_UNAVAILABLE'], test_results: [] };
  const [publicTest, hiddenTest] = art.test_cases;
  const caseResult = (test, index, passed, status = 'SUCCESS', stderr = '') => ({ case_index: index + 1, is_hidden: test.is_hidden,
    input: test.input, expected: test.expected_output, actual: passed ? test.expected_output : 'sai', stderr, passed, executed: true, status });
  const results = code === 'PASS' ? [caseResult(publicTest, 0, true), caseResult(hiddenTest, 1, true)]
    : code === 'HALF' ? [caseResult(publicTest, 0, true), caseResult(hiddenTest, 1, false, 'SUCCESS', `lộ ${SECRET.expected}`)]
    : code === 'CRASH' ? [caseResult(publicTest, 0, false, 'RUNTIME_ERROR', 'ZeroDivisionError'), caseResult(hiddenTest, 1, false, 'RUNTIME_ERROR', 'ZeroDivisionError')]
    : [caseResult(publicTest, 0, false), caseResult(hiddenTest, 1, false)];
  return { passed: results.every(r => r.passed), status: 'EXECUTED', test_results: results, errors: [] };
}

async function setupDb() {
  const { PGlite } = await import('@electric-sql/pglite');
  const pg = new PGlite();
  await pg.exec('CREATE TABLE users (id uuid PRIMARY KEY)');
  await pg.exec('CREATE TABLE learner_surveys (id uuid PRIMARY KEY, user_id uuid NOT NULL, language text NOT NULL, goal_id text NOT NULL, ' +
    'self_assessment jsonb NOT NULL, external_experience text NOT NULL, is_draft boolean NOT NULL DEFAULT false)');
  const adapter = client => ({
    query: async (sql, ...args) => (await client.query(sql, args)).rows,
    transaction: work => pg.transaction(tx => work(adapter(tx))),
  });
  return { pg, db: adapter(pg) };
}

test('luồng chẩn đoán đầy đủ: tạo lượt, chấm, thích ứng độ khó, hồ sơ điểm yếu không lộ đề ẩn', async t => {
  let env;
  try { env = await setupDb(); } catch { t.skip('Không có @electric-sql/pglite'); return; }
  const { pg, db } = env;
  const pending = [];
  let wakes = 0;
  const deps = { db, grade: fakeGrade, random: () => 0, background: work => pending.push(work), wakeAi: async () => { wakes++; },
    guidance: async () => ({ tone: 'thinking', source: 'AI', title: 'Nhận xét AI', reason: 'Lý do.', hint: 'Gợi ý.' }) };
  try {
    const user = crypto.randomUUID(), other = crypto.randomUUID(), survey = crypto.randomUUID();
    await pg.query('INSERT INTO users(id) VALUES($1),($2)', [user, other]);
    await pg.query("INSERT INTO learner_surveys VALUES($1,$2,'PYTHON','GOAL_PY_BASICS',$3,'3_TO_12_MONTHS',false)",
      [survey, user, JSON.stringify({ 'MOD-BASICS': 1, 'MOD-FLOW': 3 })]);

    // Kho trống → chưa mở chẩn đoán (bảng được service tự tạo).
    await assert.rejects(service.createDiagnosticSession(user, survey, deps), e => e.code === 'DIAGNOSTIC_POOL_NOT_READY');

    const insertPool = (skillId, difficulty) => {
      const art = artifact(skillId, difficulty);
      art.artifact_hash = crypto.createHash('sha256').update(art.exercise_id).digest('hex');
      return pg.query("INSERT INTO diagnostic_pool_items(language,skill_id,difficulty,exercise_id,title,artifact,artifact_hash,qc_status,gate,generator_trace_id) " +
        "VALUES('PYTHON',$1,$2,$3,$4,$5,$6,'VERIFIED',$7,'t')",
        [skillId, difficulty, art.exercise_id, art.title, JSON.stringify(art), art.artifact_hash, JSON.stringify({ approved: true, artifact_hash: art.artifact_hash })]);
    };
    for (const skill of ['PY-BASICS-01', 'PY-BASICS-03', 'PY-STRING-02', 'PY-FLOW-01', 'PY-FLOW-03'])
      for (const difficulty of ['EASY', 'MEDIUM', 'HARD']) await insertPool(skill, difficulty);
    const wakesBefore = wakes;

    await assert.rejects(service.createDiagnosticSession(other, survey, deps), e => e.code === 'FORBIDDEN');
    let view = await service.createDiagnosticSession(user, survey, deps);
    assert.equal((await service.createDiagnosticSession(user, survey, deps)).id, view.id, 'cùng khảo sát trả cùng lượt');
    assert.ok(wakes > wakesBefore, 'mở lượt chẩn đoán phải đánh thức AI service');
    assert.equal(view.totalItems, 6);
    const plan = (await db.query('SELECT plan FROM diagnostic_sessions WHERE id=$1', view.id))[0].plan;
    assert.deepEqual([plan.surveyScore, plan.startBand], [55, 6], 'tự đánh giá (0 + 1)/2, kinh nghiệm 3–12 tháng');
    assert.deepEqual([view.currentItem.skillId, view.currentItem.difficulty], ['PY-BASICS-01', 'EASY']);
    await assert.rejects(service.getDiagnosticSession(other, view.id, deps), e => e.code === 'DIAGNOSTIC_NOT_FOUND');

    const responses = [];
    const submit = async (code, submissionId = crypto.randomUUID(), itemId = view.currentItem.itemId) => {
      const out = await service.submitDiagnosticItem(user, view.id, { submissionId, itemId, code }, deps);
      responses.push(out); view = out.session; return out;
    };
    const first = await submit('PASS');
    assert.equal(first.grading.isPassed, true);
    // Gửi lại cùng mã bài nộp: trả lại kết quả cũ, không chấm lại.
    const firstItemId = (await db.query('SELECT id FROM diagnostic_session_items WHERE position=1'))[0].id;
    const replay = await service.submitDiagnosticItem(user, view.id, { submissionId: first.grading.submissionId, itemId: firstItemId, code: 'PASS' }, deps);
    assert.deepEqual(replay.grading, first.grading);
    await assert.rejects(service.submitDiagnosticItem(user, view.id, { submissionId: first.grading.submissionId, itemId: crypto.randomUUID(), code: 'PASS' }, deps),
      e => e.code === 'SUBMISSION_ID_CONFLICT');
    await assert.rejects(service.submitDiagnosticItem(user, view.id, { submissionId: crypto.randomUUID(), itemId: firstItemId, code: 'PASS' }, deps),
      e => e.code === 'ITEM_ALREADY_GRADED');

    assert.deepEqual([view.currentItem.skillId, view.currentItem.difficulty], ['PY-BASICS-03', 'MEDIUM'], 'bộ 6, bài thứ 2');
    await submit('FAIL');
    // Cặp 1: 1/3 điểm < 40% → xuống bộ 5.
    assert.deepEqual([view.currentItem.skillId, view.currentItem.difficulty], ['PY-STRING-02', 'EASY']);
    const half = await submit('HALF');
    assert.equal(half.grading.errorCategory, 'WRONG_OUTPUT');
    assert.deepEqual([view.currentItem.skillId, view.currentItem.difficulty], ['PY-FLOW-01', 'MEDIUM']);

    // Máy chấm lỗi: không tính bài, nộp lại được.
    await assert.rejects(submit('INFRA'), e => e.code === 'GRADER_UNAVAILABLE');
    assert.equal(view.currentItem.position, 4);
    const crash = await submit('CRASH');
    assert.equal(crash.grading.errorCategory, 'RUNTIME');
    // Cặp 2: 0.5/3 điểm → xuống bộ 4 (Dễ/TB 50/50).
    assert.deepEqual([view.currentItem.skillId, view.currentItem.difficulty], ['PY-FLOW-03', 'EASY']);
    await submit('PASS');
    // Ô 6 lặp PY-FLOW-01: bài ở ô 4 đã dùng nên lấy bài khác.
    const used = (await db.query("SELECT pool_item_id FROM diagnostic_session_items WHERE position=4"))[0].pool_item_id;
    assert.deepEqual([view.currentItem.skillId, view.currentItem.difficulty], ['PY-FLOW-01', 'EASY']);
    assert.notEqual((await db.query("SELECT pool_item_id FROM diagnostic_session_items WHERE position=6"))[0].pool_item_id, used);
    await submit('PASS');
    assert.equal(view.status, 'COMPLETED');
    assert.equal(view.currentItem, null);
    await assert.rejects(submit('PASS', crypto.randomUUID(), crypto.randomUUID()), e => e.code === 'DIAGNOSTIC_COMPLETED');

    await Promise.all(pending);
    const profile = await service.getDiagnosticProfile(user, view.id, deps);
    const status = Object.fromEntries(profile.skills.map(skill => [skill.skillId, skill.status]));
    // Chỉ đạt bài Dễ → PARTIAL; STRONG cần đạt bài mức Trung bình trở lên.
    assert.deepEqual(status, { 'PY-BASICS-01': 'PARTIAL', 'PY-BASICS-03': 'WEAK', 'PY-STRING-02': 'PARTIAL', 'PY-FLOW-01': 'PARTIAL', 'PY-FLOW-03': 'PARTIAL' });
    assert.equal(profile.weakSkillIds[0], 'PY-BASICS-03', 'yếu nhất đứng đầu');
    assert.deepEqual(profile.skills.find(s => s.skillId === 'PY-FLOW-01').errorCategories, { RUNTIME: 1 });
    assert.equal(profile.skills.find(s => s.skillId === 'PY-FLOW-01').demonstratedLevel, 'EASY');
    // Điểm: (1 + 0 + 0.5 + 0 + 1 + 1) / (3 × 6) = 19%; cặp 3 đạt cả hai → bộ 5.
    assert.deepEqual({ ...profile.score, bandHistory: profile.score.bandHistory.map(h => h.to) },
      { diagnosticScore: 19, surveyScore: 55, startBand: 6, finalBand: 5, bandHistory: [5, 4, 5] });
    assert.deepEqual(profile.summary, { totalItems: 6, graded: 6, passed: 3, failed: 3, skipped: 0 });
    assert.ok(profile.notMeasuredSkillIds.includes('PY-BASICS-02'));
    assert.equal(profile.feedback.length, 3);
    assert.ok(profile.feedback.every(item => item.source === 'AI'));
    const stored = (await db.query('SELECT profile FROM diagnostic_sessions WHERE id=$1', view.id))[0].profile;
    assert.deepEqual(stored.weakSkillIds, profile.weakSkillIds);

    const everything = JSON.stringify({ responses, profile, view });
    for (const secret of Object.values(SECRET)) assert.ok(!everything.includes(secret), `lộ ${secret}`);
  } finally { await pg.close(); }
});

test('khảo sát nháp hoặc của người khác không tạo được lượt; bài không có trong kho thì bỏ qua (SKIPPED)', async t => {
  let env;
  try { env = await setupDb(); } catch { t.skip('Không có @electric-sql/pglite'); return; }
  const { pg, db } = env;
  const deps = { db, grade: fakeGrade, random: () => 0, background: () => {}, guidance: async () => ({}) };
  try {
    const user = crypto.randomUUID(), draft = crypto.randomUUID(), survey = crypto.randomUUID();
    await pg.query('INSERT INTO users(id) VALUES($1)', [user]);
    await pg.query("INSERT INTO learner_surveys VALUES($1,$2,'PYTHON','GOAL_PY_BASICS','{}','NONE',true),($3,$2,'PYTHON','GOAL_PY_BASICS','{}','NONE',false)", [draft, user, survey]);
    await assert.rejects(service.createDiagnosticSession(user, draft, deps), e => e.code === 'SURVEY_IS_DRAFT');
    await assert.rejects(service.createDiagnosticSession(user, crypto.randomUUID(), deps), e => e.code === 'SURVEY_NOT_FOUND');
    for (const skill of ['PY-BASICS-01', 'PY-FLOW-01', 'PY-FLOW-03']) {
      const art = artifact(skill, 'EASY');
      art.artifact_hash = crypto.createHash('sha256').update(art.exercise_id).digest('hex');
      await pg.query("INSERT INTO diagnostic_pool_items(language,skill_id,difficulty,exercise_id,title,artifact,artifact_hash,qc_status,gate,generator_trace_id) " +
        "VALUES('PYTHON',$1,'EASY',$2,$3,$4,$5,'VERIFIED',$6,'t')",
        [skill, art.exercise_id, art.title, JSON.stringify(art), art.artifact_hash, JSON.stringify({ approved: true, artifact_hash: art.artifact_hash })]);
    }
    let view = await service.createDiagnosticSession(user, survey, deps);
    // Mỗi kỹ năng chỉ có 1 bài: ô lặp lại cùng kỹ năng không còn bài mới → SKIPPED, lượt vẫn kết thúc được.
    while (view.currentItem) view = (await service.submitDiagnosticItem(user, view.id,
      { submissionId: crypto.randomUUID(), itemId: view.currentItem.itemId, code: 'PASS' }, deps)).session;
    assert.equal(view.status, 'COMPLETED');
    assert.ok(view.progress.some(slot => slot.status === 'SKIPPED'));
    const profile = await service.getDiagnosticProfile(user, view.id, deps);
    assert.equal(profile.summary.graded + profile.summary.skipped, view.totalItems);
  } finally { await pg.close(); }
});

test('kho sẵn sàng: đếm bài theo gateway của mục tiêu, "ready" khớp với việc lập đề được', async t => {
  let env;
  try { env = await setupDb(); } catch { t.skip('Không có @electric-sql/pglite'); return; }
  const { pg, db } = env;
  try {
    let readiness = await service.diagnosticReadiness('python', 'GOAL_PY_BASICS', { db });
    assert.equal(readiness.ready, false);
    assert.ok(readiness.skills.length >= 3 && readiness.skills.every(skill => skill.readyItems === 0));
    const insert = skillId => {
      const art = artifact(skillId, 'EASY');
      art.artifact_hash = crypto.createHash('sha256').update(art.exercise_id).digest('hex');
      return pg.query("INSERT INTO diagnostic_pool_items(language,skill_id,difficulty,exercise_id,title,artifact,artifact_hash,qc_status,gate,generator_trace_id) " +
        "VALUES('PYTHON',$1,'EASY',$2,$3,$4,$5,'VERIFIED',$6,'t')",
        [skillId, art.exercise_id, art.title, JSON.stringify(art), art.artifact_hash, JSON.stringify({ approved: true, artifact_hash: art.artifact_hash })]);
    };
    await insert('PY-BASICS-01'); await insert('PY-BASICS-03');
    readiness = await service.diagnosticReadiness('PYTHON', 'GOAL_PY_BASICS', { db });
    assert.equal(readiness.ready, false, '2 kỹ năng < tối thiểu 3');
    await insert('PY-FLOW-01');
    readiness = await service.diagnosticReadiness('PYTHON', 'GOAL_PY_BASICS', { db });
    assert.equal(readiness.ready, true);
    assert.equal(readiness.skills.find(skill => skill.skillId === 'PY-FLOW-01').readyItems, 1);
    // Gateway của mục tiêu khác không được tính.
    assert.ok(!readiness.skills.some(skill => skill.skillId === 'PY-LIST-01'));
    await assert.rejects(service.diagnosticReadiness('RUBY', 'GOAL_PY_BASICS', { db }), e => e.code === 'LANGUAGE_NOT_SUPPORTED');
    await assert.rejects(service.diagnosticReadiness('PYTHON', 'GOAL_X', { db }), e => e.code === 'INVALID_GOAL_ID');
  } finally { await pg.close(); }
});

test('đề gửi cho học viên nêu rõ cấu trúc bị cấm hoặc bắt buộc theo spec chấm, không lộ lời giải', () => {
  const { publicDiagnosticItem } = require('../src/modules/diagnostics/diagnosticSession');
  const view = publicDiagnosticItem({ id: 'i', position: 1, skillId: 'PY-DICT-01', difficulty: 'EASY', artifact: {
    title: 't', problem_statement: 'đề', language: 'python', reference_solution: 'SECRET', test_cases: [],
    spec_snapshot: { forbidden_constructs: ['for', 'while'], required_constructs: ['dict'] } } }, 'Dict');
  assert.deepEqual(view.forbiddenConstructs, ['for', 'while']);
  assert.deepEqual(view.requiredConstructs, ['dict']);
  assert.ok(!JSON.stringify(view).includes('SECRET'));
});

test('wakeAiService gọi AI service tối đa một lần mỗi 5 phút và bỏ qua lỗi', async () => {
  const calls = [];
  const realFetch = global.fetch;
  global.fetch = async url => { calls.push(String(url)); throw new Error('ngủ'); };
  try {
    const t0 = 1e15;
    await service.wakeAiService(t0);
    await service.wakeAiService(t0 + 60_000);
    await service.wakeAiService(t0 + 5 * 60_000 + 1);
    assert.equal(calls.length, 2);
    assert.ok(calls[0].endsWith('/'));
  } finally { global.fetch = realFetch; }
});
