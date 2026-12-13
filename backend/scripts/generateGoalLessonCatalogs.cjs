#!/usr/bin/env node
/**
 * A8 (spec lộ trình mục 6): sinh catalog bài học cho mọi mục tiêu (trừ bản thử nghiệm GOAL_PY_BASICS)
 * từ `lesson_mappings` của đồ thị kỹ năng và bản kê bài học đã phát hành trong DB.
 *
 *   node scripts/generateGoalLessonCatalogs.cjs <inventory.json>
 *
 * inventory.json: [{ title, status, lessons: [{ lessonId, title, sha, exercises }] }] theo thứ tự chương trình,
 * đọc từ DB bằng script chỉ đọc. Ghi src/infrastructure/data/lessonCatalogs/<GOAL>.json.
 *
 * Tiên quyết của một bài: bài liền trước của cùng kỹ năng, và bài cuối cùng của mỗi kỹ năng tiên quyết
 * (kỹ năng tiên quyết không có bài học được thay bằng tiên quyết của chính nó). Đồ thị không có vòng nên
 * catalog cũng không có vòng; validateCatalogManifest kiểm lại khi nạp.
 */
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.resolve(__dirname, '..');
require('ts-node/register/transpile-only');
const { getLanguageGraphConfig } = require('../src/modules/onboarding/onboardingConfig');
const DATA = path.join(ROOT, 'src/infrastructure/data');
const GRAPH_FILES = { PYTHON: 'pythonSkillGraph.json', JAVASCRIPT: 'javascriptSkillGraph.json', CPP: 'cppSkillGraph.json' };
const SLUG = { PYTHON: 'python', JAVASCRIPT: 'javascript', CPP: 'cpp' };
const SKIP = new Set(['GOAL_PY_BASICS']);
const MAPPING_VERSION = 'lesson-skill-mapping/2.0.0-graph';

function main() {
  const inventoryPath = process.argv[2];
  if (!inventoryPath) throw new Error('Thiếu đường dẫn inventory.json');
  const inventory = JSON.parse(fs.readFileSync(inventoryPath, 'utf8')).filter(course => course.status === 'PUBLISHED');
  const byLesson = new Map();
  inventory.forEach((course, courseIndex) => course.lessons.forEach((lesson, index) => {
    if (byLesson.has(lesson.lessonId)) throw new Error(`Bài ${lesson.lessonId} trùng trong DB`);
    byLesson.set(lesson.lessonId, { ...lesson, course: course.title, order: courseIndex * 10000 + index });
  }));
  fs.mkdirSync(path.join(DATA, 'lessonCatalogs'), { recursive: true });
  for (const [language, file] of Object.entries(GRAPH_FILES)) {
    const raw = JSON.parse(fs.readFileSync(path.join(DATA, file), 'utf8'));
    const graph = getLanguageGraphConfig(language);
    const skills = new Map(graph.skills.map(skill => [skill.id, skill]));
    for (const goal of graph.goals) {
      const goalId = goal.goalId;
      if (SKIP.has(goalId)) continue;
      const goalSkills = graph.skills.filter(skill => goal.moduleIds.includes(skill.moduleId)).map(skill => skill.id);
      const goalSet = new Set(goalSkills);
      const mapped = Object.entries(raw.lesson_mappings).filter(([, skillId]) => goalSet.has(skillId)).map(([lessonId, skillId]) => {
        const db = byLesson.get(lessonId);
        if (!db) throw new Error(`${goalId}: bài ${lessonId} không có trong DB`);
        if (!db.exercises) throw new Error(`${goalId}: bài ${lessonId} chưa có bài tập code`);
        return { lessonId, skillId, db };
      }).sort((a, b) => a.db.order - b.db.order);
      const taught = new Set(mapped.map(item => item.skillId));
      const without = goalSkills.filter(id => !taught.has(id));
      const lessonsOf = new Map();
      for (const item of mapped) lessonsOf.set(item.skillId, [...(lessonsOf.get(item.skillId) ?? []), item.lessonId]);
      const requiredSkills = id => (skills.get(id).prerequisites ?? []).flatMap(p => taught.has(p) ? [p] : requiredSkills(p));
      const lessons = mapped.map(item => {
        const sameSkill = lessonsOf.get(item.skillId);
        const previous = sameSkill.indexOf(item.lessonId) > 0 ? [sameSkill[sameSkill.indexOf(item.lessonId) - 1]] : [];
        const fromSkills = [...new Set(requiredSkills(item.skillId))].map(id => lessonsOf.get(id).at(-1));
        return { lessonId: item.lessonId, title: item.db.title, primarySkillId: item.skillId,
          prerequisiteLessonIds: [...new Set([...previous, ...fromSkills])], contentSha256: item.db.sha };
      });
      const courseTitles = [...new Set(mapped.map(item => item.db.course))];
      const manifest = {
        catalogVersion: `${SLUG[language]}-${goalId.toLowerCase().replace(/_/g, '-')}-lessons/1.0.0`,
        mappingVersion: MAPPING_VERSION, policyVersion: 'palnet-lesson-policy/1.0.0',
        language, goalId, graphVersion: graph.graphVersion, courseTitles, contentCheck: 'SHA256', skillsWithoutLessons: without,
        review: {
          reviewer: 'AI:CLAUDE-GENERATED-FROM-LESSON-MAPPINGS-2026-12-13',
          basis: 'Sinh tự động từ lesson_mappings của đồ thị kỹ năng và bài học đã phát hành trong DB (mã bài, tiêu đề, SHA-256 nội dung). Tiên quyết suy từ đồ thị kỹ năng. Chưa có người duyệt sư phạm.',
        },
        lessons,
      };
      fs.writeFileSync(path.join(DATA, 'lessonCatalogs', `${goalId}.json`), JSON.stringify(manifest, null, 2) + '\n');
      console.log(`${goalId}: ${lessons.length} bài, ${courseTitles.length} khoá, không có bài: ${without.join(',') || '-'}`);
    }
  }
}

main();
