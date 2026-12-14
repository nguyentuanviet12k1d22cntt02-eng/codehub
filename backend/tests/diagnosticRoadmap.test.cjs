// Lộ trình từ lượt chẩn đoán (spec lộ trình mục 6, A6–A7): AI xếp thứ tự, máy chủ kiểm tra, dự phòng theo luật,
// mục luyện tập AI cho kỹ năng chưa có bài học.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { execFileSync } = require('node:child_process');
const Module = require('node:module');
require('ts-node/register/transpile-only');

const originalLoad = Module._load;
Module._load = function (name, parent, isMain) {
  const resolved = Module._resolveFilename(name, parent);
  if (String(resolved).replace(/\\/g, '/').endsWith('/infrastructure/database/prisma.ts')) return { prisma: {} };
  return originalLoad.apply(this, arguments);
};
const rules = require('../src/modules/diagnostics/diagnosticRoadmap');
const { buildWeaknessProfile } = require('../src/modules/diagnostics/diagnosticSession');
const service = require('../src/modules/diagnostics/diagnosticRoadmapService');
const { PRACTICE_SCHEMA_STATEMENTS, ROADMAP_PRACTICE_MIGRATION, BRIDGE_CONSTRAINT_STATEMENTS, BRIDGE_COUNT_MIGRATION } = require('../src/modules/diagnostics/diagnosticRoadmapSchema');
const { getLanguageGraphConfig } = require('../src/modules/onboarding/onboardingConfig');
Module._load = originalLoad;

const PY = getLanguageGraphConfig('PYTHON');
const GOAL = 'GOAL_PY_DATA';

/** Catalog giả cho GOAL_PY_DATA: một bài cho mỗi kỹ năng có trong lesson_mappings, tiên quyết theo đồ thị. */
function fakeCatalog(withoutLessons = ['PY-LIST-03', 'PY-DICT-03']) {
  const goal = PY.goals.find(item => item.goalId === GOAL);
  const skills = PY.skills.filter(skill => goal.moduleIds.includes(skill.moduleId) && !withoutLessons.includes(skill.id));
  const lessonOf = id => `L-${id}`;
  const taught = new Set(skills.map(skill => skill.id));
  return {
    language: 'PYTHON', catalogVersion: 'test-catalog/1', mappingVersion: 'test-mapping/1', policyVersion: 'palnet-lesson-policy/1.0.0',
    graphVersion: PY.graphVersion, goalId: GOAL, catalogSha256: 'f'.repeat(64),
    lessons: skills.map((skill, index) => ({
      lessonId: lessonOf(skill.id), title: `Bài ${skill.name}`, primarySkillId: skill.id,
      prerequisiteLessonIds: skill.prerequisites.filter(id => taught.has(id)).map(lessonOf),
      contentSha256: 'a'.repeat(64), contentId: crypto.randomUUID(), estimatedMinutes: 15, curriculumOrder: index + 1,
    })),
  };
}

const graded = (position, skillId, status, difficulty = 'EASY', passedCases = status === 'PASSED' ? 2 : 0, errorCategory = status === 'PASSED' ? 'NONE' : 'WRONG_OUTPUT') => ({
  position, moduleId: PY.skills.find(skill => skill.id === skillId).moduleId, skillId, difficulty, status, passedCases, totalCases: 2, errorCategory,
});
const PROFILE_ITEMS = [
  graded(1, 'PY-BASICS-01', 'PASSED'), graded(2, 'PY-FLOW-01', 'FAILED', 'EASY', 0, 'RUNTIME'),
  graded(3, 'PY-LIST-01', 'FAILED', 'EASY', 0, 'WRONG_OUTPUT'), graded(4, 'PY-DICT-01', 'FAILED', 'EASY', 1),
  graded(5, 'PY-BASICS-03', 'PASSED', 'MEDIUM'), graded(6, 'PY-STRING-02', 'PASSED'),
];
const profile = buildWeaknessProfile({ language: 'PYTHON', goalId: GOAL, graph: PY, items: PROFILE_ITEMS });

/** Đề xuất "AI" hợp lệ: thứ tự topo, kỹ năng yếu sớm, mục luyện tập ngay khi đủ tiên quyết. */
function validAiReply(catalog, practice) {
  const order = rules.fallbackRoadmap(catalog, practice, rules.profileSignals(profile), 'x').entries;
  return { source: 'AI', summary: 'Bạn còn yếu list và vòng lặp; nên củng cố trước.', items: order.map(entry => entry.kind === 'LESSON'
    ? { kind: 'LESSON', lesson_id: entry.lesson.lessonId, reason: `AI: nên học «${entry.lesson.title}» để củng cố.` }
    : { kind: 'PRACTICE', skill_id: entry.skillId, reason: `AI: luyện tập «${entry.skillName}».` }) };
}

test('tín hiệu từ hồ sơ: STRONG > PARTIAL > WEAK, trong [0, 1], kèm số bằng chứng', () => {
  const signals = rules.profileSignals(profile);
  assert.ok(signals['PY-BASICS-03'].masteryScore > signals['PY-DICT-01'].masteryScore);
  assert.ok(signals['PY-DICT-01'].masteryScore > signals['PY-LIST-01'].masteryScore, 'qua một nửa test (PARTIAL) cao hơn trượt hẳn');
  for (const signal of Object.values(signals)) {
    assert.ok(signal.masteryScore >= 0 && signal.masteryScore <= 1 && signal.confidence <= 1 && signal.evidenceCount >= 1);
  }
  assert.equal(signals['PY-LIST-01'].status, 'NEEDS_FOUNDATION');
});

test('kỹ năng chưa có bài học thành mục luyện tập, đặt sau bài của các kỹ năng tiên quyết', () => {
  const catalog = fakeCatalog();
  const practice = rules.practiceOptions(PY, GOAL, catalog);
  assert.deepEqual(practice.map(option => option.skillId), ['PY-LIST-03', 'PY-DICT-03']);
  const list03 = practice[0];
  const prerequisite = PY.skills.find(skill => skill.id === 'PY-LIST-03').prerequisites;
  for (const id of prerequisite) assert.ok(list03.afterLessonIds.includes(`L-${id}`), id);
  // Catalog thật của GOAL_PY_BASICS dạy đủ 9 kỹ năng → không có mục luyện tập.
  const manifest = require('../src/infrastructure/data/pythonBasicsLessonCatalog.pilot.json');
  assert.deepEqual(rules.practiceOptions(PY, 'GOAL_PY_BASICS', { ...manifest, lessons: manifest.lessons }), []);
});

test('A6: đề xuất AI hợp lệ được dùng; bịa bài, trùng, thiếu, sai tiên quyết, lý do rỗng đều bị từ chối', async () => {
  const catalog = fakeCatalog();
  const practice = rules.practiceOptions(PY, GOAL, catalog);
  const signals = rules.profileSignals(profile);
  const good = validAiReply(catalog, practice);
  const ok = rules.validateRecommendation(good, catalog, practice, signals);
  assert.equal(ok.engine, 'AI_ADVISOR');
  assert.equal(ok.entries.length, catalog.lessons.length + practice.length);

  const mutate = change => { const copy = structuredClone(good); change(copy); return copy; };
  const firstWithPrerequisite = good.items.findIndex(item => item.kind === 'LESSON'
    && catalog.lessons.find(lesson => lesson.lessonId === item.lesson_id).prerequisiteLessonIds.length);
  const practiceIndex = good.items.findIndex(item => item.kind === 'PRACTICE');
  const cases = {
    AI_ROADMAP_UNKNOWN_OR_DUPLICATE_LESSON: [
      mutate(copy => { copy.items[0].lesson_id = 'L-KHONG-CO'; }),
      mutate(copy => { copy.items.splice(1, 0, structuredClone(copy.items[0])); }),
    ],
    AI_ROADMAP_UNKNOWN_OR_DUPLICATE_PRACTICE: [mutate(copy => { copy.items[practiceIndex].skill_id = 'PY-OOP-06'; })],
    AI_ROADMAP_INCOMPLETE: [mutate(copy => { copy.items.pop(); }), mutate(copy => { copy.items.splice(practiceIndex, 1); })],
    AI_ROADMAP_PREREQUISITE_ORDER: [
      mutate(copy => { const [item] = copy.items.splice(firstWithPrerequisite, 1); copy.items.unshift(item); }),
      mutate(copy => { const [item] = copy.items.splice(practiceIndex, 1); copy.items.unshift(item); }),
    ],
    AI_ROADMAP_REASON_INVALID: [mutate(copy => { copy.items[0].reason = ' '; }), mutate(copy => { copy.items[0].reason = '```py\nx\n```'; }),
      mutate(copy => { copy.items[0].reason = 'Kỹ năng PY-BASICS-01 cần củng cố.'; }), mutate(copy => { copy.items[0].reason = 'Đang ở trạng thái WEAK.'; }),
      mutate(copy => { copy.items[0].reason = 'Hay mắc lỗi WRONG_OUTPUT.'; })],
    AI_ROADMAP_KIND_INVALID: [mutate(copy => { copy.items[0].kind = 'QUIZ'; })],
    AI_ROADMAP_SUMMARY_INVALID: [mutate(copy => { copy.summary = ''; })],
    AI_ROADMAP_INVALID: [null, { source: 'EVIDENCE', items: [] }],
  };
  for (const [code, replies] of Object.entries(cases)) for (const reply of replies) {
    assert.throws(() => rules.validateRecommendation(reply, catalog, practice, signals), error => error.message.startsWith(code + ':'), code);
    // Dịch vụ không ném lỗi: rơi về planner theo luật và ghi lý do.
    const ordered = await service.orderRoadmap(profile, catalog, { recommend: async () => reply });
    assert.deepEqual([ordered.engine, ordered.fallbackReason], ['RULE_BASED', code]);
  }
  const down = await service.orderRoadmap(profile, catalog, { recommend: async () => { throw new Error('503'); } });
  assert.deepEqual([down.engine, down.fallbackReason], ['RULE_BASED', 'AI_ROADMAP_UNAVAILABLE']);
  const used = await service.orderRoadmap(profile, catalog, { recommend: async request => {
    // AI chỉ nhận bằng chứng tổng hợp, không có đề hay code.
    assert.deepEqual(Object.keys(request).sort(), ['goal_id', 'goal_title', 'language', 'lessons', 'not_measured_skill_ids', 'practice', 'skills']);
    return good;
  } });
  assert.equal(used.engine, 'AI_ADVISOR');
});

test('dự phòng theo luật: đúng tiên quyết, kỹ năng yếu được xếp sớm, mục luyện tập sau bài tiên quyết', () => {
  const catalog = fakeCatalog();
  const practice = rules.practiceOptions(PY, GOAL, catalog);
  const ordered = rules.fallbackRoadmap(catalog, practice, rules.profileSignals(profile), 'AI_ROADMAP_UNAVAILABLE');
  const position = new Map(ordered.entries.map((entry, index) => [entry.kind === 'LESSON' ? entry.lesson.lessonId : entry.skillId, index]));
  for (const entry of ordered.entries) {
    const before = entry.kind === 'LESSON' ? entry.lesson.prerequisiteLessonIds : entry.afterLessonIds;
    for (const id of before) assert.ok(position.get(id) < position.get(entry.kind === 'LESSON' ? entry.lesson.lessonId : entry.skillId), id);
  }
  // Lại đúng luật validateRecommendation khi biểu diễn thành đề xuất.
  assert.equal(rules.validateRecommendation(validAiReply(catalog, practice), catalog, practice, rules.profileSignals(profile)).entries.length, ordered.entries.length);
  // PY-FLOW-01 (yếu, lỗi RUNTIME) lên ngay sau tiên quyết của nó, trước kỹ năng chưa đo không phụ thuộc.
  assert.ok(position.get('L-PY-FLOW-01') < position.get('L-PY-BASICS-02'));
  assert.ok(position.get('PY-LIST-03') === position.get('L-PY-LIST-02') + 1, 'luyện tập ngay sau bài tiên quyết cuối');
});

test('migration.sql chứa đúng các câu lệnh tạo bảng bài luyện tập', () => {
  const sql = fs.readFileSync(path.resolve(__dirname, '../prisma/migrations', ROADMAP_PRACTICE_MIGRATION, 'migration.sql'), 'utf8').replace(/\r\n/g, '\n');
  for (const statement of PRACTICE_SCHEMA_STATEMENTS) assert.ok(sql.includes(statement + ';'), statement.slice(0, 60));
});

// ---------- Postgres thật (PGlite) với toàn bộ schema Prisma ----------

let schemaSql;
function prismaSchemaSql() {
  if (schemaSql !== undefined) return schemaSql;
  try {
    const cli = path.resolve(__dirname, '../node_modules/prisma/build/index.js');
    schemaSql = execFileSync(process.execPath, [cli, 'migrate', 'diff', '--from-empty', '--to-schema', 'prisma/schema.prisma', '--script'],
      { cwd: path.resolve(__dirname, '..'), encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'], timeout: 60000 });
  } catch { schemaSql = null; }
  return schemaSql;
}

async function setupDb() {
  const sql = prismaSchemaSql();
  if (!sql) return null;
  let PGlite;
  try { ({ PGlite } = await import('@electric-sql/pglite')); } catch { return null; }
  const pg = new PGlite();
  await pg.exec(sql);
  // Ràng buộc CHECK chỉ có trong migration (Prisma không biểu diễn), production có: phải nạp để bắt lỗi ghi dữ liệu.
  const hardening = fs.readFileSync(path.resolve(__dirname, '../prisma/migrations/20261004020000_stage1_data_layer_hardening/migration.sql'), 'utf8');
  const checks = hardening.split(/\r?\n/).filter(line => /ADD CONSTRAINT "[a-z_]+" CHECK/.test(line) && !line.includes('supported_language')); // SQL đã bỏ khỏi enum
  assert.ok(checks.some(line => line.includes('pretest_attempt_question_count')));
  for (const line of checks) await pg.exec(line);
  // Bảng chẩn đoán có CHECK và chỉ mục một phần mà Prisma không biểu diễn: để service tự tạo bản thật.
  await pg.exec('DROP TABLE roadmap_practice_attempts, diagnostic_submissions, diagnostic_session_items, diagnostic_sessions, ' +
    'diagnostic_pool_attempts, diagnostic_pool_items CASCADE');
  const adapter = client => ({
    query: async (text, ...args) => (await client.query(text, args)).rows,
    transaction: work => pg.transaction(tx => work(adapter(tx))),
  });
  return { pg, db: adapter(pg) };
}

const SECRET = { input: 'HIDDEN_INPUT_SECRET', expected: 'HIDDEN_EXPECTED_SECRET', solution: 'SOLUTION_SECRET_CODE' };
function artifact(skillId, difficulty) {
  return { exercise_id: crypto.randomUUID(), title: `${skillId} ${difficulty}`, language: 'python', concept_id: skillId, difficulty,
    problem_statement: `Đề ${skillId}`, starter_code: '# code', reference_solution: SECRET.solution, qc_status: 'VERIFIED',
    test_cases: [{ input: '1\n', expected_output: '1', is_hidden: false }, { input: SECRET.input, expected_output: SECRET.expected, is_hidden: true }] };
}
async function fakeGrade(art, code) {
  if (code === 'INFRA') return { passed: false, status: 'INFRA_ERROR', errors: ['SANDBOX_UNAVAILABLE'], test_results: [] };
  const passed = code === 'PASS';
  const results = art.test_cases.map((test, index) => ({ case_index: index + 1, is_hidden: test.is_hidden, input: test.input,
    expected: test.expected_output, actual: passed ? test.expected_output : 'sai', stderr: passed || !test.is_hidden ? '' : `lộ ${SECRET.expected}`,
    passed, executed: true, status: 'SUCCESS' }));
  return { passed, status: 'EXECUTED', test_results: results, errors: [] };
}

async function seedCompletedSession(pg, db, user) {
  const survey = crypto.randomUUID(), session = crypto.randomUUID();
  await pg.query("INSERT INTO users(id,username,email,password,updated_at) VALUES($1,$2,$3,'x',now())", [user, `u-${user}`, `${user}@test.local`]);
  await pg.query("INSERT INTO learner_surveys(id,user_id,language,goal_id,mcode_history,external_experience,self_assessment,hours_per_week,preferred_pace,updated_at) " +
    "VALUES($1,$2,'PYTHON',$3,'NONE','3_TO_12_MONTHS','{}','3_5','NORMAL',now())", [survey, user, GOAL]);
  const { ensureStorage } = require('../src/modules/diagnostics/diagnosticSessionService');
  await ensureStorage(db);
  await pg.query("INSERT INTO diagnostic_sessions(id,user_id,survey_id,language,goal_id,graph_version,status,plan,completed_at) " +
    "VALUES($1,$2,$3,'PYTHON',$4,$5,'COMPLETED','{}',now())", [session, user, survey, GOAL, PY.graphVersion]);
  for (const item of PROFILE_ITEMS) {
    await pg.query("INSERT INTO diagnostic_session_items(session_id,position,module_id,skill_id,difficulty,artifact,status,passed_cases,total_cases,error_category) " +
      'VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)', [session, item.position, item.moduleId, item.skillId, item.difficulty,
      JSON.stringify(artifact(item.skillId, item.difficulty)), item.status, item.passedCases, item.totalCases, item.errorCategory]);
  }
  return { survey, session };
}

async function insertPool(pg, skillId, difficulty) {
  const art = artifact(skillId, difficulty);
  art.artifact_hash = crypto.createHash('sha256').update(art.exercise_id).digest('hex');
  const rows = await pg.query("INSERT INTO diagnostic_pool_items(language,skill_id,difficulty,exercise_id,title,artifact,artifact_hash,qc_status,gate,generator_trace_id) " +
    "VALUES('PYTHON',$1,$2,$3,$4,$5,$6,'VERIFIED',$7,'t') RETURNING id",
    [skillId, difficulty, art.exercise_id, art.title, JSON.stringify(art), art.artifact_hash, JSON.stringify({ approved: true, artifact_hash: art.artifact_hash })]);
  return rows.rows[0].id;
}

test('A6–A7 trên Postgres: tạo lộ trình một lần qua assessment cầu nối, mở mục đầu, luyện tập AI hoàn thành mục', async t => {
  const env = await setupDb();
  if (!env) { t.skip('Không có Prisma CLI hoặc @electric-sql/pglite'); return; }
  const { pg, db } = env;
  const catalog = fakeCatalog();
  const practice = rules.practiceOptions(PY, GOAL, catalog);
  let aiCalls = 0;
  const firstLesson = catalog.lessons[0];
  const deps = {
    db, grade: fakeGrade, random: () => 0, background: () => {},
    guidance: async () => ({ tone: 'thinking', source: 'AI', title: 'Nhận xét AI', reason: 'Lý do.', hint: 'Gợi ý.' }),
    loadCatalog: async () => catalog,
    // Bài đầu tiên đã hoàn thành từ trước (có bằng chứng): mục đó COMPLETED, mục kế tiếp mở.
    completions: async () => new Map([[firstLesson.lessonId, { completedAt: new Date('2026-12-01T00:00:00Z'), passedExerciseCount: 3 }]]),
    recommend: async () => { aiCalls++; return validAiReply(catalog, practice); },
  };
  try {
    const user = crypto.randomUUID(), other = crypto.randomUUID();
    const { session } = await seedCompletedSession(pg, db, user);
    await pg.query("INSERT INTO users(id,username,email,password,updated_at) VALUES($1,'other','o@test.local','x',now())", [other]);

    await assert.rejects(service.createDiagnosticRoadmap(other, session, deps), e => e.code === 'DIAGNOSTIC_NOT_FOUND');
    const created = await service.createDiagnosticRoadmap(user, session, deps);
    assert.equal(created.created, true);
    assert.equal(created.engine, 'AI_ADVISOR');
    const again = await service.createDiagnosticRoadmap(user, session, deps);
    assert.deepEqual([again.roadmapId, again.created, aiCalls], [created.roadmapId, false, 1], 'gọi lại không tạo mới, không gọi AI lại');

    const [roadmap] = (await pg.query('SELECT r.*,s.scoring_version,s.raw_assessment_data,a.status::text AS attempt_status,a.idempotency_key ' +
      'FROM roadmaps r JOIN pretest_assessments s ON s.id=r.assessment_id JOIN pretest_attempts a ON a.id=s.attempt_id WHERE r.id=$1', [created.roadmapId])).rows;
    assert.deepEqual([roadmap.scoring_version, roadmap.attempt_status, roadmap.idempotency_key], [rules.DIAGNOSTIC_SCORING_VERSION, 'SUBMITTED', `diagnostic:${session}`]);
    // Định dạng hồ sơ mà roadmapRuntimeService.signalsFromAssessment đọc.
    const raw = roadmap.raw_assessment_data;
    assert.deepEqual([raw.profile.language, raw.profile.goalId, raw.profile.graphVersion], ['PYTHON', GOAL, PY.graphVersion]);
    assert.equal(raw.diagnosticSessionId, session);
    assert.ok(Object.values(raw.profile.skills).every(s => s.masteryScore >= 0 && s.masteryScore <= 1 && Number.isInteger(s.evidenceCount)));

    const items = (await pg.query('SELECT *,learning_status::text AS ls,content_status::text AS cs FROM roadmap_items WHERE roadmap_id=$1 ORDER BY order_index', [created.roadmapId])).rows;
    assert.equal(items.length, catalog.lessons.length + practice.length);
    assert.equal(roadmap.total_items, items.length);
    assert.equal(roadmap.completed_items, 1);
    assert.deepEqual(items.map(item => item.ls).slice(0, 3), ['COMPLETED', 'AVAILABLE', 'LOCKED']);
    assert.equal(items.filter(item => item.ls === 'AVAILABLE').length, 1);
    assert.ok(items.every(item => item.selection_evidence.source === 'DIAGNOSTIC' && item.selection_evidence.engine === 'AI_ADVISOR'));
    assert.ok(items[1].reason.startsWith('AI:'));
    const practiceItems = items.filter(item => item.lesson_id === null);
    assert.deepEqual(practiceItems.map(item => [item.skill_id, item.selection_evidence.kind, item.cs]),
      [['PY-LIST-03', 'AI_PRACTICE', 'PLANNED'], ['PY-DICT-03', 'AI_PRACTICE', 'PLANNED']]);

    // A7: mục còn khoá thì không làm được.
    const list03 = practiceItems[0];
    await assert.rejects(service.getRoadmapPractice(user, list03.id, deps), e => e.code === 'PRACTICE_LOCKED');
    await assert.rejects(service.getRoadmapPractice(other, list03.id, deps), e => e.code === 'PRACTICE_NOT_FOUND');
    await assert.rejects(service.getRoadmapPractice(user, items[1].id, deps), e => e.code === 'PRACTICE_NOT_FOUND', 'mục bài học không phải mục luyện tập');
    // Mở mục (giả lập sync đã đi tới đây). Kho chưa có bài → báo đang tạo.
    await pg.query("UPDATE roadmap_items SET learning_status='AVAILABLE' WHERE id=$1", [list03.id]);
    await assert.rejects(service.getRoadmapPractice(user, list03.id, deps), e => e.code === 'PRACTICE_NOT_READY');

    const wrongSkill = await insertPool(pg, 'PY-DICT-03', 'EASY');
    const poolId = await insertPool(pg, 'PY-LIST-03', 'EASY');
    const offered = await service.getRoadmapPractice(user, list03.id, deps);
    assert.equal(offered.exercise.poolItemId, poolId);
    assert.equal((await pg.query("SELECT content_status::text AS cs FROM roadmap_items WHERE id=$1", [list03.id])).rows[0].cs, 'READY');

    const submit = (code, poolItemId = poolId, submissionId = crypto.randomUUID()) =>
      service.submitRoadmapPractice(user, list03.id, { submissionId, poolItemId, code }, deps);
    await assert.rejects(submit('PASS', wrongSkill), e => e.code === 'PRACTICE_ITEM_MISMATCH', 'bài của kỹ năng khác không được tính');
    await assert.rejects(submit('INFRA'), e => e.code === 'GRADER_UNAVAILABLE');
    const failed = await submit('FAIL');
    assert.deepEqual([failed.completed, failed.grading.isPassed, failed.grading.guidance.source], [false, false, 'AI']);
    assert.equal((await service.practiceCompletions(user, [list03.id], db)).size, 0);
    const passed = await submit('PASS');
    assert.deepEqual([passed.completed, passed.roadmapId], [true, created.roadmapId]);
    const replay = await submit('PASS', poolId, passed.grading.submissionId);
    assert.deepEqual(replay.grading, passed.grading, 'gửi lại cùng mã: trả kết quả cũ');
    const proofs = await service.practiceCompletions(user, [list03.id, practiceItems[1].id], db);
    assert.deepEqual([...proofs.keys()], [list03.id]);
    assert.equal((await service.practiceCompletions(other, [list03.id], db)).size, 0, 'bằng chứng chỉ của chính học viên');
    assert.equal((await service.getRoadmapPractice(user, list03.id, deps)).status, 'COMPLETED');

    const everything = JSON.stringify({ offered, failed, passed });
    for (const secret of Object.values(SECRET)) assert.ok(!everything.includes(secret), `lộ ${secret}`);
  } finally { await pg.close(); }
});

test('AI lỗi: vẫn tạo lộ trình theo luật; lượt chưa xong hoặc mục tiêu chưa có catalog thì báo lỗi rõ', async t => {
  const env = await setupDb();
  if (!env) { t.skip('Không có Prisma CLI hoặc @electric-sql/pglite'); return; }
  const { pg, db } = env;
  const catalog = fakeCatalog();
  const deps = { db, grade: fakeGrade, random: () => 0, background: () => {}, guidance: async () => ({}),
    loadCatalog: async () => catalog, completions: async () => new Map(), recommend: async () => { throw new Error('timeout'); } };
  try {
    const user = crypto.randomUUID();
    const { session } = await seedCompletedSession(pg, db, user);
    await assert.rejects(service.createDiagnosticRoadmap(user, session, { ...deps,
      loadCatalog: async () => { throw new Error('ROADMAP_CATALOG_UNAVAILABLE: chưa có'); } }), e => e.code === 'ROADMAP_CATALOG_UNAVAILABLE');
    await pg.query("UPDATE diagnostic_sessions SET status='ACTIVE' WHERE id=$1", [session]);
    await assert.rejects(service.createDiagnosticRoadmap(user, session, deps), e => e.code === 'DIAGNOSTIC_NOT_COMPLETED');
    await pg.query("UPDATE diagnostic_sessions SET status='COMPLETED' WHERE id=$1", [session]);

    // Hai yêu cầu cùng lúc: đúng một lộ trình.
    const [a, b] = await Promise.all([service.createDiagnosticRoadmap(user, session, deps), service.createDiagnosticRoadmap(user, session, deps)]);
    assert.equal(a.roadmapId, b.roadmapId);
    assert.equal((await pg.query('SELECT count(*)::int AS n FROM roadmaps')).rows[0].n, 1);
    const created = a.created ? a : b;
    assert.deepEqual([created.engine, created.fallbackReason], ['RULE_BASED', 'AI_ROADMAP_UNAVAILABLE']);
    const items = (await pg.query('SELECT learning_status::text AS ls, selection_evidence FROM roadmap_items ORDER BY order_index')).rows;
    assert.equal(items[0].ls, 'AVAILABLE');
    assert.ok(items.every(item => item.selection_evidence.engine === 'RULE_BASED' && item.selection_evidence.fallback === 'AI_ROADMAP_UNAVAILABLE'));
  } finally { await pg.close(); }
});

test('ràng buộc số câu: chỉ nới cho bản ghi chẩn đoán, Pre-test vẫn phải 12–15 câu; migration chạy lại được', async t => {
  const migration = fs.readFileSync(path.resolve(__dirname, '../prisma/migrations', BRIDGE_COUNT_MIGRATION, 'migration.sql'), 'utf8').replace(/\r\n/g, '\n');
  for (const statement of BRIDGE_CONSTRAINT_STATEMENTS) assert.ok(migration.includes(statement + ';'));
  const env = await setupDb();
  if (!env) { t.skip('Không có Prisma CLI hoặc @electric-sql/pglite'); return; }
  const { pg } = env;
  try {
    for (const statement of [...BRIDGE_CONSTRAINT_STATEMENTS, ...BRIDGE_CONSTRAINT_STATEMENTS]) await pg.query(statement);
    const user = crypto.randomUUID(), survey = crypto.randomUUID();
    await pg.query("INSERT INTO users(id,username,email,password,updated_at) VALUES($1,'c','c@test.local','x',now())", [user]);
    await pg.query("INSERT INTO learner_surveys(id,user_id,language,goal_id,mcode_history,external_experience,self_assessment,hours_per_week,preferred_pace,updated_at) " +
      "VALUES($1,$2,'PYTHON',$3,'NONE','3_TO_12_MONTHS','{}','3_5','NORMAL',now())", [survey, user, GOAL]);
    const insert = (scoring, total) => pg.query('INSERT INTO pretest_attempts(id,user_id,survey_id,language,goal_id,graph_version,bank_version,scoring_version,status,' +
      'total_questions,started_at,expires_at,idempotency_key,updated_at) ' +
      "VALUES(gen_random_uuid(),$1,$2,'PYTHON',$3,'g','b',$4,'SUBMITTED',$5,now(),now(),$6,now())",
      [user, survey, GOAL, scoring, total, crypto.randomUUID()]);
    await insert('diagnostic-ai/1.0.0', 6);
    await assert.rejects(insert('pretest/1', 6), /pretest_attempt_question_count/);
  } finally { await pg.close(); }
});

test('lý do cho học viên dùng tên kỹ năng, không lộ mã nội bộ (cả dự phòng lẫn yêu cầu gửi AI)', () => {
  const catalog = fakeCatalog();
  const practice = rules.practiceOptions(PY, GOAL, catalog);
  const ordered = rules.fallbackRoadmap(catalog, practice, rules.profileSignals(profile), 'AI_ROADMAP_UNAVAILABLE');
  for (const entry of ordered.entries) assert.ok(!rules.INTERNAL_CODE.test(entry.reason), entry.reason);
  const items = rules.diagnosticRoadmapItems(ordered, new Map(), { assessmentId: crypto.randomUUID(), sessionId: crypto.randomUUID(), catalog, graph: PY, profile });
  for (const item of items) assert.ok(!rules.INTERNAL_CODE.test(item.objective) && !rules.INTERNAL_CODE.test(item.reason), item.objective + ' | ' + item.reason);
  const request = rules.recommendationRequest(profile, PY, catalog, practice);
  assert.ok(request.lessons.every(lesson => lesson.skill_name && lesson.skill_name !== lesson.skill_id));
});

test('lý do dự phòng đúng với kết quả từng kỹ năng: vững thì không bị gọi là cần củng cố', () => {
  const catalog = fakeCatalog();
  const practice = rules.practiceOptions(PY, GOAL, catalog);
  const ordered = rules.fallbackRoadmap(catalog, practice, rules.profileSignals(profile), 'AI_ROADMAP_UNAVAILABLE');
  const reasonOf = skillId => ordered.entries.find(entry => entry.kind === 'LESSON' && entry.lesson.primarySkillId === skillId).reason;
  assert.match(reasonOf('PY-BASICS-01'), /đã làm đúng/);      // PASSED
  assert.match(reasonOf('PY-FLOW-01'), /đang yếu/);           // FAILED
  assert.match(reasonOf('PY-BASICS-02'), /chưa được kiểm tra/); // không đo
  assert.doesNotMatch(reasonOf('PY-BASICS-01'), /củng cố/);
});
