const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const Module = require('node:module');
require('ts-node/register/transpile-only');

// Every database call goes through this stub; each test sets the tables it needs.
const db = {};
const originalLoad = Module._load;
Module._load = function (name, parent, isMain) {
  const resolved = Module._resolveFilename(name, parent);
  if (String(resolved).replace(/\\/g, '/').endsWith('/infrastructure/database/prisma.ts')) return { prisma: db };
  return originalLoad.apply(this, arguments);
};
const { LESSON_CATALOGS, findLessonCatalogEntry, validateCatalogManifest, loadLessonCatalog } = require('../src/modules/onboarding/lessonCatalog');
const { verifiedCompletions } = require('../src/modules/onboarding/roadmapCompletionEvidence');
const { roadmapRuntimeService } = require('../src/modules/onboarding/roadmapRuntimeService');
const { getLanguageGraphConfig } = require('../src/modules/onboarding/onboardingConfig');
Module._load = originalLoad;

const dataDir = path.resolve(__dirname, '../src/infrastructure/data');

/** One lesson per goal skill; a lesson depends on the lessons of its prerequisite skills. */
function syntheticManifest(language, goalId, mappingVersion) {
  const graph = getLanguageGraphConfig(language);
  const goal = graph.goals.find(item => item.goalId === goalId);
  const skills = graph.skills.filter(skill => goal.moduleIds.includes(skill.moduleId));
  return {
    catalogVersion: 'test/1.0.0', mappingVersion, policyVersion: 'palnet-lesson-policy/1.0.0',
    language, goalId, graphVersion: graph.graphVersion, courseTitle: 'Test course',
    lessons: skills.map(skill => ({
      lessonId: `L-${skill.id}`, title: skill.name, primarySkillId: skill.id,
      prerequisiteLessonIds: skill.prerequisites.map(id => `L-${id}`), contentSha256: 'a'.repeat(64),
    })),
  };
}

test('registry keeps the reviewed Python Basics catalog and its manifest bytes', () => {
  const entry = findLessonCatalogEntry('PYTHON', 'GOAL_PY_BASICS');
  assert.ok(entry);
  assert.equal(entry.file, 'pythonBasicsLessonCatalog.pilot.json');
  const manifest = JSON.parse(fs.readFileSync(path.join(dataDir, entry.file), 'utf8'));
  assert.doesNotThrow(() => validateCatalogManifest(entry, manifest));
  assert.equal(manifest.lessons.length, 26);
  assert.equal(new Set(LESSON_CATALOGS.map(item => `${item.language}/${item.goalId}`)).size, LESSON_CATALOGS.length);
});

test('every registered catalog manifest is valid against its skill graph', () => {
  for (const entry of LESSON_CATALOGS) {
    const manifest = JSON.parse(fs.readFileSync(path.join(dataDir, entry.file), 'utf8'));
    assert.doesNotThrow(() => validateCatalogManifest(entry, manifest), entry.goalId);
  }
});

test('the validator works for any goal, not only Python Basics', () => {
  for (const [language, goalId] of [['PYTHON', 'GOAL_PY_DATA'], ['JAVASCRIPT', 'GOAL_JS_BASICS'], ['CPP', 'GOAL_CPP_BASICS']]) {
    const entry = { language, goalId, file: 'unused.json', mappingVersion: 'test-mapping/1.0.0' };
    const manifest = syntheticManifest(language, goalId, entry.mappingVersion);
    assert.doesNotThrow(() => validateCatalogManifest(entry, manifest), goalId);

    const missingSkill = structuredClone(manifest);
    const dropped = missingSkill.lessons.pop();
    for (const lesson of missingSkill.lessons) {
      lesson.prerequisiteLessonIds = lesson.prerequisiteLessonIds.filter(id => id !== dropped.lessonId);
    }
    assert.throws(() => validateCatalogManifest(entry, missingSkill), /LESSON_CATALOG_INVALID/, goalId);

    assert.throws(() => validateCatalogManifest({ ...entry, goalId: 'GOAL_OTHER' }, manifest), /LESSON_CATALOG_INVALID/);
    assert.throws(() => validateCatalogManifest({ ...entry, mappingVersion: 'other' }, manifest), /LESSON_CATALOG_INVALID/);
  }
});

test('a lesson ordered before its prerequisite skill is rejected', () => {
  const entry = { language: 'PYTHON', goalId: 'GOAL_PY_DATA', file: 'unused.json', mappingVersion: 'm' };
  const manifest = syntheticManifest('PYTHON', 'GOAL_PY_DATA', 'm');
  const withPrerequisite = manifest.lessons.find(lesson => lesson.prerequisiteLessonIds.length > 0);
  withPrerequisite.prerequisiteLessonIds = [];
  assert.throws(() => validateCatalogManifest(entry, manifest), /thiếu bài tiền đề/);
});

// A8 đã có catalog cho mọi mục tiêu: gỡ tạm một mục khỏi registry để kiểm hành vi khi thiếu catalog.
async function withoutCatalog(goalId, work) {
  const { LESSON_CATALOGS } = require('../src/modules/onboarding/lessonCatalog');
  const index = LESSON_CATALOGS.findIndex(entry => entry.goalId === goalId);
  const [removed] = LESSON_CATALOGS.splice(index, 1);
  try { await work(); } finally { LESSON_CATALOGS.splice(index, 0, removed); }
}

test('a goal without a catalog is reported as unavailable before any database access', () => withoutCatalog('GOAL_JS_BASICS', async () => {
  assert.equal(findLessonCatalogEntry('JAVASCRIPT', 'GOAL_JS_BASICS'), null);
  await assert.rejects(() => loadLessonCatalog('JAVASCRIPT', 'GOAL_JS_BASICS'), /^Error: ROADMAP_CATALOG_UNAVAILABLE/);
}));

test('roadmap creation for a graded goal without a catalog returns ROADMAP_CATALOG_UNAVAILABLE', () => withoutCatalog('GOAL_JS_BASICS', async () => {
  const graph = getLanguageGraphConfig('JAVASCRIPT');
  db.pretestAssessment = {
    findUnique: async () => ({
      id: '11111111-1111-4111-8111-111111111111', userId: 'owner', language: 'JAVASCRIPT',
      goalId: 'GOAL_JS_BASICS', graphVersion: graph.graphVersion,
      attempt: { status: 'SUBMITTED', survey: { isDraft: false } }, roadmaps: [],
    }),
  };
  db.roadmap = { create: async () => { throw new Error('must not create'); } };
  await assert.rejects(
    () => roadmapRuntimeService.create('owner', '11111111-1111-4111-8111-111111111111'),
    /^Error: ROADMAP_CATALOG_UNAVAILABLE/,
  );
}));

test('lesson completion reads submissions of the catalog language', async () => {
  const seen = [];
  db.codingExercise = {
    findMany: async () => [{ id: 'e1', lessonId: 'c1' }, { id: 'e2', lessonId: 'c1' }, { id: 'e3', lessonId: 'c2' }],
  };
  db.submission = {
    findMany: async ({ where }) => {
      seen.push(where.language);
      return [
        { exerciseId: 'e1', submittedAt: new Date('2026-12-01T00:00:00Z') },
        { exerciseId: 'e2', submittedAt: new Date('2026-12-02T00:00:00Z') },
      ];
    },
  };
  const result = await verifiedCompletions('owner', {
    language: 'JAVASCRIPT',
    lessons: [{ lessonId: 'JS-1', contentId: 'c1' }, { lessonId: 'JS-2', contentId: 'c2' }],
  });
  assert.deepEqual(seen, ['JAVASCRIPT']);
  assert.deepEqual([...result.keys()], ['JS-1']);
  assert.equal(result.get('JS-1').passedExerciseCount, 2);
  assert.equal(result.get('JS-1').completedAt.toISOString(), '2026-12-02T00:00:00.000Z');
});
