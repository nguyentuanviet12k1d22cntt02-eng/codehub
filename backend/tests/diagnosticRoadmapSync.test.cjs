// Đồng bộ lộ trình từ chẩn đoán (spec lộ trình mục 6, A6–A7): giữ thứ tự đã kiểm tra, mục luyện tập AI hoàn thành
// bằng lần nộp PASSED, mục kế tiếp chỉ mở khi đủ tiên quyết. Prisma giả trong bộ nhớ.
const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const Module = require('node:module');
require('ts-node/register/transpile-only');

const state = { roadmap: null, assessment: null, lessonProofs: new Map(), practiceRows: [], catalog: null };
const clone = value => structuredClone(value);
const roadmapView = () => ({ ...clone(state.roadmap), items: clone(state.roadmap.items).sort((a, b) => a.orderIndex - b.orderIndex) });
const findItem = id => state.roadmap.items.find(item => item.id === id);
const tx = {
  $queryRaw: async () => [{ acquired: 1 }],
  roadmap: {
    findUniqueOrThrow: async () => roadmapView(),
    update: async ({ data }) => { Object.assign(state.roadmap, data); return roadmapView(); },
  },
  roadmapItem: {
    updateMany: async ({ where, data }) => {
      for (const item of state.roadmap.items) if (where.learningStatus.in.includes(item.learningStatus)) Object.assign(item, data);
    },
    update: async ({ where, data }) => Object.assign(findItem(where.id), data),
  },
};
const fakePrisma = {
  ...tx,
  roadmap: { findUnique: async () => (state.roadmap ? roadmapView() : null) },
  pretestAssessment: {
    findUniqueOrThrow: async () => clone(state.assessment),
    findUnique: async () => ({ ...clone(state.assessment), attempt: { status: 'SUBMITTED', survey: { isDraft: false } }, roadmaps: [] }),
  },
  $transaction: async work => work(tx),
  $queryRawUnsafe: async (sql, userId, ids) => {
    if (!/SELECT DISTINCT ON/.test(sql)) return [];
    return state.practiceRows.filter(row => row.user_id === userId && ids.includes(row.roadmap_item_id));
  },
};

const originalLoad = Module._load;
Module._load = function (name, parent, isMain) {
  const resolved = String(Module._resolveFilename(name, parent)).replace(/\\/g, '/');
  if (resolved.endsWith('/infrastructure/database/prisma.ts')) return { prisma: fakePrisma };
  const real = originalLoad.apply(this, arguments);
  if (resolved.endsWith('/onboarding/lessonCatalog.ts')) return { ...real, loadLessonCatalog: async () => state.catalog };
  if (resolved.endsWith('/onboarding/roadmapCompletionEvidence.ts')) return { ...real, verifiedCompletions: async () => new Map(state.lessonProofs) };
  if (resolved.endsWith('/onboarding/palnetRuntimeClient.ts')) return { ...real, getPalnetAdvice: async () => undefined };
  return real;
};
const { roadmapRuntimeService } = require('../src/modules/onboarding/roadmapRuntimeService');
const rules = require('../src/modules/diagnostics/diagnosticRoadmap');
const { buildWeaknessProfile } = require('../src/modules/diagnostics/diagnosticSession');
const { getLanguageGraphConfig } = require('../src/modules/onboarding/onboardingConfig');
Module._load = originalLoad;

const PY = getLanguageGraphConfig('PYTHON');
const USER = crypto.randomUUID();
const lesson = (lessonId, skillId, prerequisiteLessonIds = []) => ({ lessonId, title: `Bài ${lessonId}`, primarySkillId: skillId, prerequisiteLessonIds,
  contentSha256: 'a'.repeat(64), contentId: crypto.randomUUID(), estimatedMinutes: 10, curriculumOrder: 1 });

function seed() {
  const catalog = { language: 'PYTHON', catalogVersion: 'c/1', mappingVersion: 'm/1', policyVersion: 'p/1', graphVersion: PY.graphVersion,
    goalId: 'GOAL_PY_DATA', catalogSha256: 'f'.repeat(64),
    lessons: [lesson('A', 'PY-LIST-01'), lesson('B', 'PY-LIST-02', ['A']), lesson('C', 'PY-DICT-01', ['A'])] };
  const [A, B, C] = catalog.lessons;
  const ordered = { engine: 'AI_ADVISOR', summary: 's', fallbackReason: null, entries: [
    { kind: 'LESSON', lesson: A, reason: 'AI: a', weakness: 0.5, confidence: 0.6 },
    { kind: 'LESSON', lesson: B, reason: 'AI: b', weakness: null, confidence: null },
    { kind: 'PRACTICE', skillId: 'PY-LIST-03', skillName: 'List comprehension', afterLessonIds: ['A', 'B'], reason: 'AI: p' },
    { kind: 'LESSON', lesson: C, reason: 'AI: c', weakness: null, confidence: null },
  ] };
  const profile = buildWeaknessProfile({ language: 'PYTHON', goalId: 'GOAL_PY_DATA', graph: PY, items: [
    { position: 1, moduleId: 'MOD-COLLECTIONS', skillId: 'PY-LIST-01', difficulty: 'EASY', status: 'FAILED', passedCases: 0, totalCases: 2, errorCategory: 'WRONG_OUTPUT' }] });
  const assessmentId = crypto.randomUUID();
  const proofs = new Map([['A', { completedAt: new Date('2026-12-01T00:00:00Z'), passedExerciseCount: 2 }]]);
  const items = rules.diagnosticRoadmapItems(ordered, proofs, { assessmentId, sessionId: crypto.randomUUID(), catalog, graph: PY, profile })
    .map(item => ({ ...item, id: crypto.randomUUID(), startedAt: null, theoryCompleted: false, quizScore: null, practicalPassed: false }));
  state.catalog = catalog;
  state.lessonProofs = proofs;
  state.practiceRows = [];
  state.assessment = { id: assessmentId, userId: USER, language: 'PYTHON', goalId: 'GOAL_PY_DATA', graphVersion: PY.graphVersion,
    scoringVersion: rules.DIAGNOSTIC_SCORING_VERSION, rawAssessmentData: rules.bridgeAssessment(profile).rawAssessmentData };
  state.roadmap = { id: crypto.randomUUID(), userId: USER, assessmentId, language: 'PYTHON', goalId: 'GOAL_PY_DATA',
    graphVersion: catalog.graphVersion, profileVersion: 'x', policyVersion: catalog.policyVersion, mappingVersion: catalog.mappingVersion,
    catalogVersion: catalog.catalogVersion, catalogSha256: catalog.catalogSha256, title: 't', description: 'd', status: 'ACTIVE',
    totalItems: items.length, completedItems: 1, items };
  return state.roadmap;
}

const statuses = dto => dto.items.map(item => `${item.lessonId ?? item.skillId}:${item.learningStatus}`);

test('mục luyện tập chỉ mở khi đủ bài tiên quyết, hoàn thành bằng lần nộp PASSED, thứ tự AI giữ nguyên', async () => {
  const roadmap = seed();
  let dto = await roadmapRuntimeService.sync(USER, roadmap.id);
  assert.deepEqual(statuses(dto), ['A:COMPLETED', 'B:AVAILABLE', 'PY-LIST-03:LOCKED', 'C:LOCKED']);
  assert.equal(dto.items[2].itemKind, 'AI_PRACTICE');
  assert.equal(dto.items[0].itemKind, 'LESSON');
  assert.equal(dto.items[0].recommendation.engine, 'AI_ADVISOR');

  // Xong B (C cũng đủ tiên quyết) → vẫn đi theo thứ tự AI: mở mục luyện tập, không nhảy sang C.
  state.lessonProofs.set('B', { completedAt: new Date(), passedExerciseCount: 1 });
  dto = await roadmapRuntimeService.sync(USER, roadmap.id);
  assert.deepEqual(statuses(dto), ['A:COMPLETED', 'B:COMPLETED', 'PY-LIST-03:AVAILABLE', 'C:LOCKED']);
  assert.equal(dto.completedItems, 2);

  // Bằng chứng của người khác hoặc của mục khác không được tính.
  const practiceId = dto.items[2].id;
  state.practiceRows.push({ user_id: crypto.randomUUID(), roadmap_item_id: practiceId, id: crypto.randomUUID(), pool_item_id: 'p', graded_at: new Date() });
  dto = await roadmapRuntimeService.sync(USER, roadmap.id);
  assert.equal(dto.items[2].learningStatus, 'AVAILABLE');

  const attemptId = crypto.randomUUID();
  state.practiceRows.push({ user_id: USER, roadmap_item_id: practiceId, id: attemptId, pool_item_id: 'pool-1', graded_at: new Date() });
  dto = await roadmapRuntimeService.sync(USER, roadmap.id);
  assert.deepEqual(statuses(dto), ['A:COMPLETED', 'B:COMPLETED', 'PY-LIST-03:COMPLETED', 'C:AVAILABLE']);
  assert.deepEqual(findItem(practiceId).completionEvidence, { source: 'AI_PRACTICE_PASSED', attemptId, poolItemId: 'pool-1' });
  assert.equal(dto.items[2].practicalPassed, true);
  assert.equal(dto.completedItems, 3);

  state.lessonProofs.set('C', { completedAt: new Date(), passedExerciseCount: 1 });
  dto = await roadmapRuntimeService.sync(USER, roadmap.id);
  assert.deepEqual([dto.status, dto.completedItems, dto.totalItems], ['COMPLETED', 4, 4]);
});

test('kết quả chẩn đoán không tạo lộ trình qua đường Pre-test', async () => {
  seed();
  await assert.rejects(roadmapRuntimeService.create(USER, state.assessment.id), /DIAGNOSTIC_ROADMAP_REQUIRED/);
});
