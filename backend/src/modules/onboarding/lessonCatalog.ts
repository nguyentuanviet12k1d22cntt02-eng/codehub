import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import { prisma } from '../../infrastructure/database/prisma';
import { SupportedLanguage } from '../../shared/types/roadmapContracts';
import { getLanguageGraphConfig } from './onboardingConfig';

export interface CatalogLesson {
  lessonId: string;
  title: string;
  primarySkillId: string;
  prerequisiteLessonIds: string[];
  contentSha256: string;
  contentId: string;
  estimatedMinutes: number;
  curriculumOrder: number;
}

export interface LessonCatalog {
  language: SupportedLanguage;
  catalogVersion: string;
  mappingVersion: string;
  policyVersion: string;
  graphVersion: string;
  goalId: string;
  catalogSha256: string;
  lessons: CatalogLesson[];
}

/** One reviewed lesson-to-skill mapping per learning goal. A goal without an
 * entry has no roadmap yet; its pre-test result is kept but no roadmap is made. */
export interface LessonCatalogEntry {
  language: SupportedLanguage;
  goalId: string;
  file: string;
  mappingVersion: string;
}

export const LESSON_POLICY_VERSION = 'palnet-lesson-policy/1.0.0';
export const GENERATED_MAPPING_VERSION = 'lesson-skill-mapping/2.0.0-graph';

export const LESSON_CATALOGS: readonly LessonCatalogEntry[] = [
  {
    language: 'PYTHON', goalId: 'GOAL_PY_BASICS', file: 'pythonBasicsLessonCatalog.pilot.json',
    mappingVersion: 'lesson-skill-mapping/1.0.0-py-basics-pilot',
  },
  // A8: sinh từ lesson_mappings của đồ thị và DB (scripts/generateGoalLessonCatalogs.cjs), khoá bằng SHA-256 nội dung.
  ...([
    ['PYTHON', 'GOAL_PY_DATA'], ['PYTHON', 'GOAL_PY_FOUNDATION'], ['PYTHON', 'GOAL_PY_FULL'],
    ['JAVASCRIPT', 'GOAL_JS_BASICS'], ['JAVASCRIPT', 'GOAL_JS_PRACTICAL'], ['JAVASCRIPT', 'GOAL_JS_FULL'],
    ['CPP', 'GOAL_CPP_BASICS'], ['CPP', 'GOAL_CPP_DATA'], ['CPP', 'GOAL_CPP_FULL'],
  ] as const).map(([language, goalId]) => ({
    language, goalId, file: `lessonCatalogs/${goalId}.json`, mappingVersion: GENERATED_MAPPING_VERSION,
  })),
];

export function findLessonCatalogEntry(language: string, goalId: string,
                                       entries: readonly LessonCatalogEntry[] = LESSON_CATALOGS): LessonCatalogEntry | null {
  return entries.find(entry => entry.language === language && entry.goalId === goalId) ?? null;
}

interface CatalogManifest {
  catalogVersion: string; mappingVersion: string; policyVersion: string;
  language: string; goalId: string; graphVersion: string;
  /** Catalog thử nghiệm: một khoá. Catalog sinh (A8): mục tiêu có thể trải qua nhiều khoá (cơ bản + nâng cao). */
  courseTitle?: string; courseTitles?: string[];
  /** Kỹ năng của mục tiêu không có bài học (lộ trình dùng mục luyện tập AI). Phải liệt kê rõ. */
  skillsWithoutLessons?: string[];
  /** FRONT_MATTER (mặc định, catalog thử nghiệm): nội dung mở đầu bằng lessonId/title và ≥ 1000 ký tự.
   * SHA256: chỉ khoá bằng mã băm nội dung (nội dung JS và Python từ chương 5 không có front matter). */
  contentCheck?: 'FRONT_MATTER' | 'SHA256';
  lessons: Array<Omit<CatalogLesson, 'contentId' | 'estimatedMinutes' | 'curriculumOrder'>>;
}

const courseTitlesOf = (manifest: CatalogManifest) => manifest.courseTitles ?? (manifest.courseTitle ? [manifest.courseTitle] : []);

function sha(value: string): string { return crypto.createHash('sha256').update(value).digest('hex'); }

function readManifest(file: string): string {
  const compiled = path.join(__dirname, '../../infrastructure/data', file);
  const filename = fs.existsSync(compiled)
    ? compiled : path.resolve(__dirname, '../../../src/infrastructure/data', file);
  if (!fs.existsSync(filename)) throw new Error(`LESSON_CATALOG_UNAVAILABLE: Thiếu tệp catalog ${file}.`);
  return fs.readFileSync(filename, 'utf8');
}

/** Checks a manifest against the skill graph without touching the database:
 * scope and versions, unique lessons, prerequisites inside the catalog, full
 * coverage of the goal's skills, and lesson order that respects skill prerequisites. */
export function validateCatalogManifest(entry: LessonCatalogEntry, manifest: CatalogManifest): void {
  const graph = getLanguageGraphConfig(entry.language);
  const goal = graph.goals.find(item => item.goalId === entry.goalId);
  if (manifest.language !== entry.language || manifest.goalId !== entry.goalId
    || manifest.graphVersion !== graph.graphVersion || !goal
    || manifest.policyVersion !== LESSON_POLICY_VERSION
    || manifest.mappingVersion !== entry.mappingVersion
    || courseTitlesOf(manifest).length === 0 || courseTitlesOf(manifest).some(title => typeof title !== 'string' || !title.trim())
    || !Array.isArray(manifest.lessons) || manifest.lessons.length === 0) {
    throw new Error('LESSON_CATALOG_INVALID: Phiên bản hoặc phạm vi catalog không hợp lệ.');
  }
  const goalSkills = new Set(graph.skills.filter(skill => goal.moduleIds.includes(skill.moduleId)).map(skill => skill.id));
  const ids = new Set(manifest.lessons.map(item => item.lessonId));
  if (ids.size !== manifest.lessons.length
    || manifest.lessons.some(item => !goalSkills.has(item.primarySkillId)
      || !/^[a-f0-9]{64}$/.test(item.contentSha256)
      || item.prerequisiteLessonIds.some(id => !ids.has(id) || id === item.lessonId))) {
    throw new Error('LESSON_CATALOG_INVALID: Mapping kỹ năng hoặc điều kiện tiên quyết không hợp lệ.');
  }
  const without = new Set(manifest.skillsWithoutLessons ?? []);
  const taught = new Set(manifest.lessons.map(item => item.primarySkillId));
  if ([...without].some(id => !goalSkills.has(id) || taught.has(id)) || taught.size + without.size !== goalSkills.size) {
    throw new Error(`LESSON_CATALOG_INVALID: Chưa phủ đủ kỹ năng của mục tiêu ${entry.goalId}.`);
  }
  const mapping = new Map(manifest.lessons.map(item => [item.lessonId, item]));
  const skillsById = new Map(graph.skills.map(skill => [skill.id, skill]));
  const ancestors = new Map<string, Set<string>>();
  const visiting = new Set<string>();
  function ancestorSkills(lessonId: string): Set<string> {
    if (ancestors.has(lessonId)) return ancestors.get(lessonId)!;
    if (visiting.has(lessonId)) throw new Error('LESSON_CATALOG_INVALID: Điều kiện tiên quyết tạo vòng.');
    visiting.add(lessonId);
    const result = new Set<string>();
    for (const prerequisiteId of mapping.get(lessonId)!.prerequisiteLessonIds) {
      const prerequisite = mapping.get(prerequisiteId)!;
      result.add(prerequisite.primarySkillId);
      for (const skillId of ancestorSkills(prerequisiteId)) result.add(skillId);
    }
    visiting.delete(lessonId);
    ancestors.set(lessonId, result);
    return result;
  }
  // Kỹ năng tiên quyết không có bài học được thay bằng các tiên quyết của chính nó.
  const requiredSkills = (skillId: string): string[] => (skillsById.get(skillId)?.prerequisites ?? [])
    .flatMap(id => without.has(id) ? requiredSkills(id) : [id]);
  for (const item of manifest.lessons) {
    const required = requiredSkills(item.primarySkillId);
    const covered = ancestorSkills(item.lessonId);
    if (required.some(skillId => !covered.has(skillId))) {
      throw new Error(`LESSON_CATALOG_INVALID: ${item.lessonId} thiếu bài tiền đề của kỹ năng.`);
    }
  }
}

/** Loads the reviewed catalog of one goal and binds it to published lessons.
 * A lesson whose content changed after review stays closed (fail closed). */
export async function loadLessonCatalog(language: string, goalId: string): Promise<LessonCatalog> {
  const entry = findLessonCatalogEntry(language, goalId);
  if (!entry) {
    throw new Error(`ROADMAP_CATALOG_UNAVAILABLE: Mục tiêu ${goalId} chưa có catalog bài học cho lộ trình.`);
  }
  const raw = readManifest(entry.file);
  const manifest = JSON.parse(raw) as CatalogManifest;
  validateCatalogManifest(entry, manifest);
  const titles = courseTitlesOf(manifest);
  const courses = await prisma.course.findMany({
    where: { title: { in: titles }, status: 'PUBLISHED' },
    include: { modules: { include: { chapters: { include: { lessons: true } } } } },
  });
  if (courses.length !== titles.length || new Set(courses.map(course => course.title)).size !== titles.length) {
    throw new Error('LESSON_CATALOG_UNAVAILABLE: Không tìm thấy đúng các khóa học đã phát hành của catalog.');
  }
  const dbLessons = courses.flatMap(course => course.modules.flatMap(module => module.chapters.flatMap(chapter => chapter.lessons)));
  const frontMatter = (manifest.contentCheck ?? 'FRONT_MATTER') === 'FRONT_MATTER';
  const byId = new Map<string, typeof dbLessons>();
  for (const lesson of dbLessons) {
    const group = byId.get(lesson.lessonId ?? '') ?? [];
    group.push(lesson);
    byId.set(lesson.lessonId ?? '', group);
  }
  const lessons = manifest.lessons.map((item, index) => {
    const matched = byId.get(item.lessonId) ?? [];
    if (matched.length !== 1) throw new Error(`LESSON_CATALOG_UNAVAILABLE: Bài ${item.lessonId} thiếu hoặc trùng.`);
    const db = matched[0];
    const normalized = (db.content ?? '').replace(/\r\n/g, '\n');
    if (db.title !== item.title || sha(db.content ?? '') !== item.contentSha256
      || (frontMatter && normalized.length < 1000)
      || (frontMatter && !normalized.startsWith(`---\nlessonId: "${item.lessonId}"\ntitle: "${item.title}"`))) {
      throw new Error(`LESSON_CONTENT_REVIEW_REQUIRED: Nội dung ${item.lessonId} đã khác bản catalog được duyệt.`);
    }
    return {
      ...item, contentId: db.id, estimatedMinutes: db.durationMinutes ?? 30,
      curriculumOrder: index + 1,
    };
  });
  const exercises = await prisma.codingExercise.findMany({
    where: { lessonId: { in: lessons.map(item => item.contentId) } },
    select: { lessonId: true },
  });
  const lessonsWithExercises = new Set(exercises.map(item => item.lessonId));
  if (lessons.some(item => !lessonsWithExercises.has(item.contentId))) {
    throw new Error('LESSON_CATALOG_UNAVAILABLE: Có bài trong catalog chưa có bài tập code để xác nhận hoàn thành.');
  }
  return {
    language: entry.language,
    catalogVersion: manifest.catalogVersion, mappingVersion: manifest.mappingVersion,
    policyVersion: manifest.policyVersion, graphVersion: manifest.graphVersion,
    goalId: manifest.goalId, catalogSha256: sha(raw), lessons,
  };
}
