// A8 (spec lộ trình mục 6): catalog bài học cho mọi mục tiêu, sinh từ lesson_mappings và DB.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const Module = require('node:module');
require('ts-node/register/transpile-only');

const originalLoad = Module._load;
Module._load = function (name, parent, isMain) {
  const resolved = Module._resolveFilename(name, parent);
  if (String(resolved).replace(/\\/g, '/').endsWith('/infrastructure/database/prisma.ts')) return { prisma: {} };
  return originalLoad.apply(this, arguments);
};
const { LESSON_CATALOGS, validateCatalogManifest } = require('../src/modules/onboarding/lessonCatalog');
const { getLanguageGraphConfig } = require('../src/modules/onboarding/onboardingConfig');
const { planRoadmap } = require('../src/modules/onboarding/roadmapPlanner');
const { SKILLS_WITHOUT_LESSONS } = require('../src/modules/diagnostics/diagnosticPool');
const { practiceOptions } = require('../src/modules/diagnostics/diagnosticRoadmap');
Module._load = originalLoad;

const read = entry => JSON.parse(fs.readFileSync(path.resolve(__dirname, '../src/infrastructure/data', entry.file), 'utf8'));

test('10/10 mục tiêu có catalog hợp lệ, phủ đủ kỹ năng (kể cả kỹ năng chưa có bài học được liệt kê)', () => {
  const goals = ['PYTHON', 'JAVASCRIPT', 'CPP'].flatMap(language => getLanguageGraphConfig(language).goals.map(goal => `${language}:${goal.goalId}`));
  assert.equal(goals.length, 10);
  assert.deepEqual(LESSON_CATALOGS.map(entry => `${entry.language}:${entry.goalId}`).sort(), goals.sort());
  for (const entry of LESSON_CATALOGS) {
    const manifest = read(entry);
    assert.doesNotThrow(() => validateCatalogManifest(entry, manifest), entry.goalId);
    const graph = getLanguageGraphConfig(entry.language);
    const goal = graph.goals.find(item => item.goalId === entry.goalId);
    const goalSkills = graph.skills.filter(skill => goal.moduleIds.includes(skill.moduleId)).map(skill => skill.id);
    // Kỹ năng không có bài của catalog đúng bằng danh sách kho luyện tập AI dùng.
    assert.deepEqual([...(manifest.skillsWithoutLessons ?? [])].sort(),
      goalSkills.filter(id => SKILLS_WITHOUT_LESSONS[entry.language].includes(id)).sort(), entry.goalId);
    // Mỗi kỹ năng chưa có bài thành đúng một mục luyện tập; planner xếp đủ mọi bài.
    const lessons = manifest.lessons.map((lesson, index) => ({ ...lesson, contentId: lesson.lessonId, estimatedMinutes: 10, curriculumOrder: index + 1 }));
    const catalog = { ...manifest, catalogSha256: 'x', lessons };
    assert.equal(practiceOptions(graph, entry.goalId, catalog).length, (manifest.skillsWithoutLessons ?? []).length);
    const plan = planRoadmap(lessons, new Set(), {});
    assert.equal(plan.length, lessons.length);
    const seen = new Set();
    for (const item of plan) {
      assert.ok(item.lesson.prerequisiteLessonIds.every(id => seen.has(id)), `${entry.goalId} ${item.lesson.lessonId}`);
      seen.add(item.lesson.lessonId);
    }
  }
});

test('catalog sai bị từ chối: thiếu khai báo kỹ năng chưa có bài, khai báo thừa, thiếu bài tiên quyết', () => {
  const entry = LESSON_CATALOGS.find(item => item.goalId === 'GOAL_PY_FULL');
  const manifest = read(entry);
  const broken = change => { const copy = structuredClone(manifest); change(copy); return copy; };
  assert.throws(() => validateCatalogManifest(entry, broken(m => { m.skillsWithoutLessons.pop(); })), /Chưa phủ đủ/);
  assert.throws(() => validateCatalogManifest(entry, broken(m => { m.skillsWithoutLessons.push(m.lessons[0].primarySkillId); })), /Chưa phủ đủ/);
  const dependent = manifest.lessons.findIndex(lesson => lesson.prerequisiteLessonIds.length
    && manifest.lessons.find(other => other.lessonId === lesson.prerequisiteLessonIds[0]).primarySkillId !== lesson.primarySkillId);
  assert.throws(() => validateCatalogManifest(entry, broken(m => { m.lessons[dependent].prerequisiteLessonIds = []; })), /thiếu bài tiền đề/);
  assert.throws(() => validateCatalogManifest(entry, broken(m => { delete m.courseTitles; })), /không hợp lệ/);
});
