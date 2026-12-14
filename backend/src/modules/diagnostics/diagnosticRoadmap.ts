/**
 * Quy tắc thuần cho lộ trình từ lượt chẩn đoán (spec lộ trình mục 6, A6–A7). Không truy cập DB.
 *
 * - A6: AI (RoadmapAdvisorAgent) chỉ được XẾP THỨ TỰ các bài học trong catalog và các mục luyện tập,
 *   kèm lý do. Backend kiểm tra lại: đủ và không trùng, không bịa mã, đúng tiên quyết. Không đạt thì
 *   dùng planRoadmap (luật theo điểm yếu) và chèn mục luyện tập sau các bài tiên quyết của nó.
 * - A7: kỹ năng của mục tiêu không có bài học trong catalog được thay bằng một mục "Luyện tập AI";
 *   mục này hoàn thành khi học viên qua một bài AI đã kiểm định của kỹ năng đó.
 */
import { getLanguageGraphConfig, type LanguageGraphConfig } from '../onboarding/onboardingConfig';
import type { CatalogLesson, LessonCatalog } from '../onboarding/lessonCatalog';
import { planRoadmap, type SkillSignal } from '../onboarding/roadmapPlanner';
import type { WeaknessProfile } from './diagnosticSession';
import type { PoolDifficulty } from './diagnosticPool';

/** Phiên bản chấm ghi trên PretestAttempt/PretestAssessment "cầu nối" tạo từ lượt chẩn đoán. */
export const DIAGNOSTIC_SCORING_VERSION = 'diagnostic-ai/1.0.0';

const LEVEL_MASTERY: Record<string, number> = { EASY: 0.7, MEDIUM: 0.85, HARD: 0.95 };

/** Tín hiệu kỹ năng cho planner, suy từ hồ sơ chẩn đoán (đã chấm bằng test). */
export function profileSignals(profile: WeaknessProfile): Record<string, SkillSignal & { status: 'PROFICIENT' | 'DEVELOPING' | 'NEEDS_FOUNDATION' }> {
    const signals: Record<string, SkillSignal & { status: 'PROFICIENT' | 'DEVELOPING' | 'NEEDS_FOUNDATION' }> = {};
    for (const skill of profile.skills) {
        const attempts = skill.attempts.length;
        const ratio = Math.max(0, ...skill.attempts.map(item => (item.totalCases ? item.passedCases / item.totalCases : 0)));
        const masteryScore = skill.status === 'STRONG' ? LEVEL_MASTERY[skill.demonstratedLevel ?? 'EASY'] ?? 0.7
            : skill.status === 'PARTIAL' ? 0.35 + 0.25 * ratio
            : 0.1 + 0.2 * ratio;
        signals[skill.skillId] = {
            masteryScore: Math.round(masteryScore * 1000) / 1000,
            confidence: Math.min(0.9, 0.4 + 0.2 * attempts),
            evidenceCount: attempts,
            status: skill.status === 'STRONG' ? 'PROFICIENT' : skill.status === 'PARTIAL' ? 'DEVELOPING' : 'NEEDS_FOUNDATION',
        };
    }
    return signals;
}

export interface PracticeOption { skillId: string; skillName: string; afterLessonIds: string[] }

/** Kỹ năng của mục tiêu không có bài học trong catalog; mỗi kỹ năng thành một mục luyện tập đặt sau bài của các kỹ năng tiên quyết. */
export function practiceOptions(graph: LanguageGraphConfig, goalId: string, catalog: LessonCatalog): PracticeOption[] {
    const goal = graph.goals.find(item => item.goalId === goalId);
    if (!goal) return [];
    const taught = new Set(catalog.lessons.map(lesson => lesson.primarySkillId));
    const byId = new Map(graph.skills.map(skill => [skill.id, skill]));
    const closure = (skillId: string) => {
        const found = new Set<string>();
        const stack = [...(byId.get(skillId)?.prerequisites ?? [])];
        while (stack.length) {
            const next = stack.pop()!;
            if (found.has(next)) continue;
            found.add(next);
            stack.push(...(byId.get(next)?.prerequisites ?? []));
        }
        return found;
    };
    return graph.skills
        .filter(skill => goal.moduleIds.includes(skill.moduleId) && !taught.has(skill.id))
        .map(skill => {
            const prerequisites = closure(skill.id);
            return { skillId: skill.id, skillName: skill.name,
                afterLessonIds: catalog.lessons.filter(lesson => prerequisites.has(lesson.primarySkillId)).map(lesson => lesson.lessonId) };
        });
}

/** Nội dung gửi RoadmapAdvisorAgent: chỉ bằng chứng tổng hợp, không có đề, code hay test. */
export function recommendationRequest(profile: WeaknessProfile, graph: LanguageGraphConfig, catalog: LessonCatalog, practice: PracticeOption[]) {
    const goal = graph.goals.find(item => item.goalId === profile.goalId);
    return {
        language: profile.language, goal_id: profile.goalId, goal_title: goal?.title ?? profile.goalId,
        skills: profile.skills.map(skill => ({ skill_id: skill.skillId, skill_name: skill.skillName, status: skill.status,
            demonstrated_level: skill.demonstratedLevel, error_categories: skill.errorCategories })),
        not_measured_skill_ids: profile.notMeasuredSkillIds,
        lessons: catalog.lessons.map(lesson => ({ lesson_id: lesson.lessonId, title: lesson.title, skill_id: lesson.primarySkillId,
            skill_name: skillName(graph, lesson.primarySkillId), prerequisite_lesson_ids: lesson.prerequisiteLessonIds })),
        practice: practice.map(option => ({ skill_id: option.skillId, skill_name: option.skillName, after_lesson_ids: option.afterLessonIds })),
    };
}

export type RoadmapEntry =
    | { kind: 'LESSON'; lesson: CatalogLesson; reason: string; weakness: number | null; confidence: number | null }
    | { kind: 'PRACTICE'; skillId: string; skillName: string; afterLessonIds: string[]; reason: string };

export interface OrderedRoadmap {
    engine: 'AI_ADVISOR' | 'RULE_BASED';
    summary: string;
    fallbackReason: string | null;
    entries: RoadmapEntry[];
}

const skillName = (graph: LanguageGraphConfig, skillId: string) => graph.skills.find(skill => skill.id === skillId)?.name ?? skillId;

/** Lý do hiển thị cho học viên: không được lộ mã kỹ năng, mã trạng thái hay mã loại lỗi nội bộ. */
export const INTERNAL_CODE = /\b(?:(?:PY|JS|CPP)-[A-Z]+(?:-[A-Z]+)*-\d+|STRONG|PARTIAL|WEAK|WRONG_OUTPUT|RUNTIME|SYNTAX|TIMEOUT|CONSTRAINT|NOT_MEASURED|EASY|MEDIUM|HARD)\b/;

const weaknessOf = (signals: Record<string, SkillSignal>, skillId: string) => {
    const signal = signals[skillId];
    return signal && signal.masteryScore !== null ? { weakness: (1 - signal.masteryScore) * signal.confidence, confidence: signal.confidence }
        : { weakness: null, confidence: null };
};

/**
 * Kiểm tra đề xuất của AI. Ném lỗi (mã ở đầu thông điệp) khi: thiếu/thừa/trùng bài hoặc mục luyện tập,
 * mã không có trong catalog, bài đứng trước tiên quyết, mục luyện tập đứng trước bài tiên quyết,
 * lý do rỗng/quá dài/có Markdown, hoặc thiếu tóm tắt.
 */
export function validateRecommendation(raw: any, catalog: LessonCatalog, practice: PracticeOption[], signals: Record<string, SkillSignal>): OrderedRoadmap {
    const fail = (code: string) => { throw new Error(`${code}: Đề xuất lộ trình của AI không hợp lệ.`); };
    if (!raw || raw.source !== 'AI' || !Array.isArray(raw.items)) fail('AI_ROADMAP_INVALID');
    const summary = String(raw.summary ?? '').trim();
    if (!summary || summary.length > 500 || summary.includes('```')) fail('AI_ROADMAP_SUMMARY_INVALID');
    const lessons = new Map(catalog.lessons.map(lesson => [lesson.lessonId, lesson]));
    const options = new Map(practice.map(option => [option.skillId, option]));
    const seenLessons = new Set<string>(), seenPractice = new Set<string>();
    const entries: RoadmapEntry[] = [];
    for (const item of raw.items) {
        const reason = String(item?.reason ?? '').trim();
        if (!reason || reason.length > 240 || reason.includes('```') || INTERNAL_CODE.test(reason)) fail('AI_ROADMAP_REASON_INVALID');
        if (item?.kind === 'LESSON') {
            const lesson = lessons.get(item.lesson_id);
            if (!lesson || seenLessons.has(lesson.lessonId)) fail('AI_ROADMAP_UNKNOWN_OR_DUPLICATE_LESSON');
            if (lesson!.prerequisiteLessonIds.some(id => lessons.has(id) && !seenLessons.has(id))) fail('AI_ROADMAP_PREREQUISITE_ORDER');
            seenLessons.add(lesson!.lessonId);
            entries.push({ kind: 'LESSON', lesson: lesson!, reason, ...weaknessOf(signals, lesson!.primarySkillId) });
        } else if (item?.kind === 'PRACTICE') {
            const option = options.get(item.skill_id);
            if (!option || seenPractice.has(option.skillId)) fail('AI_ROADMAP_UNKNOWN_OR_DUPLICATE_PRACTICE');
            if (option!.afterLessonIds.some(id => !seenLessons.has(id))) fail('AI_ROADMAP_PREREQUISITE_ORDER');
            seenPractice.add(option!.skillId);
            entries.push({ kind: 'PRACTICE', ...option!, reason });
        } else fail('AI_ROADMAP_KIND_INVALID');
    }
    if (seenLessons.size !== lessons.size || seenPractice.size !== options.size) fail('AI_ROADMAP_INCOMPLETE');
    return { engine: 'AI_ADVISOR', summary, fallbackReason: null, entries };
}

/** Lý do dự phòng theo đúng kết quả của kỹ năng: kỹ năng đã làm đúng không bị gọi là "cần củng cố". */
function statusReason(name: string, status: string | undefined): string {
    if (status === 'NEEDS_FOUNDATION') return `Bài chẩn đoán cho thấy kỹ năng «${name}» đang yếu, nên được ưu tiên củng cố.`;
    if (status === 'DEVELOPING') return `Bài chẩn đoán cho thấy kỹ năng «${name}» chưa vững, nên củng cố thêm.`;
    if (status === 'PROFICIENT') return `Bạn đã làm đúng bài chẩn đoán về «${name}»; bài này giúp ôn lại và làm nền cho bài sau.`;
    return `Kỹ năng «${name}» chưa được kiểm tra trong bài chẩn đoán; học theo thứ tự chương trình.`;
}

/** Thứ tự dự phòng: planRoadmap theo điểm yếu, mỗi mục luyện tập đứng ngay sau bài tiên quyết cuối cùng của nó. */
export function fallbackRoadmap(catalog: LessonCatalog, practice: PracticeOption[], signals: Record<string, SkillSignal>,
                                fallbackReason: string): OrderedRoadmap {
    const graph = getLanguageGraphConfig(catalog.language);
    const plan = planRoadmap(catalog.lessons, new Set(), signals);
    const entries: RoadmapEntry[] = plan.map(item => ({ kind: 'LESSON', lesson: item.lesson, weakness: item.weakness, confidence: item.confidence,
        reason: statusReason(skillName(graph, item.lesson.primarySkillId), (signals[item.lesson.primarySkillId] as { status?: string } | undefined)?.status) }));
    for (const option of practice) {
        const lastIndex = Math.max(-1, ...option.afterLessonIds.map(id => entries.findIndex(entry => entry.kind === 'LESSON' && entry.lesson.lessonId === id)));
        // Chèn sau bài tiên quyết cuối và sau các mục luyện tập đã chèn ở cùng chỗ (giữ thứ tự đồ thị).
        let at = lastIndex + 1;
        while (at < entries.length && entries[at].kind === 'PRACTICE') at++;
        entries.splice(at, 0, { kind: 'PRACTICE', ...option,
            reason: `Khoá học chưa có bài học cho kỹ năng ${option.skillName}; luyện tập bằng bài AI đã kiểm định.` });
    }
    return { engine: 'RULE_BASED', summary: 'Lộ trình xếp theo điểm yếu từ bài chẩn đoán và thứ tự chương trình.', fallbackReason, entries };
}

/** Độ khó bài luyện tập AI cho một kỹ năng: dễ nếu yếu hoặc chưa đo, vừa nếu đã đạt một phần trở lên. */
export function practiceDifficulty(profile: WeaknessProfile | null, skillId: string): PoolDifficulty {
    const status = profile?.skills.find(skill => skill.skillId === skillId)?.status;
    return status === 'PARTIAL' || status === 'STRONG' ? 'MEDIUM' : 'EASY';
}

export interface LessonCompletionProof { completedAt: Date; passedExerciseCount: number }

/**
 * Dòng roadmap_items cho lộ trình từ chẩn đoán. Mục đầu tiên chưa hoàn thành được mở (AVAILABLE); mọi mục
 * trước nó đã hoàn thành nên tiên quyết của nó đã đủ (thứ tự đã qua kiểm tra). Mục luyện tập không có lessonId.
 */
export function diagnosticRoadmapItems(ordered: OrderedRoadmap, completions: ReadonlyMap<string, LessonCompletionProof>,
                                       context: { assessmentId: string; sessionId: string; catalog: LessonCatalog;
                                           graph: LanguageGraphConfig; profile: WeaknessProfile }) {
    const { catalog, graph, profile } = context;
    const done = (entry: RoadmapEntry) => entry.kind === 'LESSON' && completions.has(entry.lesson.lessonId);
    const firstOpen = ordered.entries.findIndex(entry => !done(entry));
    if (firstOpen >= 0) {
        const entry = ordered.entries[firstOpen];
        const prerequisites = entry.kind === 'LESSON' ? entry.lesson.prerequisiteLessonIds : entry.afterLessonIds;
        if (!prerequisites.every(id => completions.has(id) || !catalog.lessons.some(lesson => lesson.lessonId === id)))
            throw new Error('ROADMAP_CONTRACT_VIOLATION: Mục mở đầu chưa đủ điều kiện tiên quyết.');
    }
    const common = {
        source: 'DIAGNOSTIC', engine: ordered.engine, fallback: ordered.fallbackReason, diagnosticSessionId: context.sessionId,
        assessmentId: context.assessmentId, policyVersion: catalog.policyVersion, mappingVersion: catalog.mappingVersion,
        graphVersion: catalog.graphVersion, effectivePolicy: ordered.engine === 'AI_ADVISOR' ? 'AI_ADVISOR' : 'WEAK_SKILL',
    };
    return ordered.entries.map((entry, index) => {
        const learningStatus = done(entry) ? 'COMPLETED' as const : index === firstOpen ? 'AVAILABLE' as const : 'LOCKED' as const;
        if (entry.kind === 'LESSON') {
            const proof = completions.get(entry.lesson.lessonId);
            return {
                orderIndex: index + 1, lessonId: entry.lesson.lessonId, skillId: entry.lesson.primarySkillId, title: entry.lesson.title,
                objective: `Củng cố kỹ năng «${skillName(graph, entry.lesson.primarySkillId)}» qua nội dung bài học đã phát hành.`, reason: entry.reason,
                prerequisiteSkillIds: [] as string[], estimatedMinutes: Math.max(1, entry.lesson.estimatedMinutes),
                learningStatus, contentStatus: 'READY' as const, contentId: entry.lesson.contentId,
                completedAt: proof?.completedAt ?? null,
                completionEvidence: proof ? { source: 'ALL_PASSED_SUBMISSIONS', lessonDbId: entry.lesson.contentId,
                    passedExerciseCount: proof.passedExerciseCount } : null,
                selectionEvidence: { ...common, kind: 'LESSON', contentSha256: entry.lesson.contentSha256, weakness: entry.weakness,
                    confidence: entry.confidence, prerequisiteLessonIds: entry.lesson.prerequisiteLessonIds },
            };
        }
        return {
            orderIndex: index + 1, lessonId: null, skillId: entry.skillId, title: `Luyện tập AI: ${entry.skillName}`,
            objective: `Giải đạt một bài luyện tập AI đã kiểm định về ${entry.skillName} (khoá học chưa có bài học cho kỹ năng này).`,
            reason: entry.reason, prerequisiteSkillIds: graph.skills.find(skill => skill.id === entry.skillId)?.prerequisites ?? [],
            estimatedMinutes: 20, learningStatus, contentStatus: 'PLANNED' as const, contentId: null,
            completedAt: null, completionEvidence: null,
            selectionEvidence: { ...common, kind: 'AI_PRACTICE', practiceDifficulty: practiceDifficulty(profile, entry.skillId),
                weakness: null, confidence: null, prerequisiteLessonIds: entry.afterLessonIds },
        };
    });
}

/** Chỉ số tổng hợp cho PretestAssessment "cầu nối" (để màn hình kết quả cũ vẫn đọc được). */
export function bridgeAssessment(profile: WeaknessProfile) {
    const signals = profileSignals(profile);
    const count = (status: string) => Object.values(signals).filter(signal => signal.status === status).length;
    return {
        totalScore: profile.summary.passed, maxPossibleScore: Math.max(profile.summary.graded, 0),
        evaluatedSkillsCount: profile.skills.length, proficientCount: count('PROFICIENT'), developingCount: count('DEVELOPING'),
        needsFoundationCount: count('NEEDS_FOUNDATION'), unknownCount: profile.notMeasuredSkillIds.length,
        summaryFeedback: `Đã chấm ${profile.summary.graded}/${profile.summary.totalItems} bài chẩn đoán AI bằng test trên máy chấm.`,
        rawAssessmentData: {
            source: 'DIAGNOSTIC',
            profile: { language: profile.language, goalId: profile.goalId, graphVersion: profile.graphVersion, skills: signals },
            diagnosticProfile: profile,
        },
    };
}
