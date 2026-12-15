/**
 * Quy tắc thuần cho lộ trình từ lượt chẩn đoán (spec lộ trình mục 6, A6–A7). Không truy cập DB.
 *
 * - A6: thứ tự lộ trình do luật quyết định (planRoadmap theo điểm yếu, đúng tiên quyết; mục luyện tập chèn sau
 *   các bài tiên quyết của nó), nên lộ trình có ngay. AI (RoadmapCommentaryAgent) chỉ viết tóm tắt và lý do cho
 *   từng kỹ năng, chạy nền sau khi lộ trình đã ghi; lý do mẫu (templateReason) hiển thị trong lúc chờ và khi AI lỗi.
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
export type ProfileSignal = SkillSignal & { status: 'PROFICIENT' | 'DEVELOPING' | 'NEEDS_FOUNDATION'; level?: PoolDifficulty | null };

export function profileSignals(profile: WeaknessProfile): Record<string, ProfileSignal> {
    const signals: Record<string, ProfileSignal> = {};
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
            level: skill.demonstratedLevel,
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

/** Vì sao một kỹ năng được tính là đã qua: tự làm đúng bài chẩn đoán, hoặc là kỹ năng nền của một kỹ năng như vậy. */
export type SkillProof =
    | { basis: 'DEMONSTRATED'; level: PoolDifficulty | null }
    | { basis: 'INFERRED'; viaSkillId: string };

export type RoadmapEntry =
    | { kind: 'LESSON'; lesson: CatalogLesson; reason: string; weakness: number | null; confidence: number | null; proven?: SkillProof }
    | { kind: 'PRACTICE'; skillId: string; skillName: string; afterLessonIds: string[]; reason: string; proven?: SkillProof };

export interface OrderedRoadmap {
    /** Lộ trình cũ có thể là AI_ADVISOR (AI xếp thứ tự); lộ trình mới luôn RULE_BASED. */
    engine: 'AI_ADVISOR' | 'RULE_BASED';
    summary: string;
    fallbackReason: string | null;
    entries: RoadmapEntry[];
}

const skillName = (graph: LanguageGraphConfig, skillId: string) => graph.skills.find(skill => skill.id === skillId)?.name ?? skillId;

/** Lý do hiển thị cho học viên: không được lộ mã kỹ năng, mã trạng thái hay mã loại lỗi nội bộ. */
export const INTERNAL_CODE = /\b(?:(?:PY|JS|CPP)-[A-Z]+(?:-[A-Z]+)*-\d+|STRONG|PARTIAL|WEAK|WRONG_OUTPUT|RUNTIME|SYNTAX|TIMEOUT|CONSTRAINT|NOT_MEASURED|EASY|MEDIUM|HARD)\b/;

const LEVEL_LABEL: Record<PoolDifficulty, string> = { EASY: 'Dễ', MEDIUM: 'Vừa', HARD: 'Khó' };

/**
 * Lý do mẫu theo đúng kết quả của kỹ năng (kỹ năng đã làm đúng không bị gọi là "cần củng cố"). Bài đầu của kỹ năng
 * nêu kết quả chẩn đoán; các bài sau của cùng kỹ năng chỉ nói là phần tiếp theo, để lộ trình không lặp một câu.
 */
export function templateReason(name: string, signal: Pick<ProfileSignal, 'status' | 'level'> | undefined, part = 1, parts = 1): string {
    if (part > 1) return `Phần tiếp theo của kỹ năng «${name}» (bài ${part}/${parts}).`;
    const status = signal?.status;
    if (status === 'NEEDS_FOUNDATION') return `Bài chẩn đoán về «${name}» chưa đạt, nên học kỹ phần này trước.`;
    if (status === 'DEVELOPING' && signal?.level) return `Bạn đã làm đúng bài mức ${LEVEL_LABEL[signal.level]} về «${name}»; bài này giúp bạn lên được mức khó hơn.`;
    if (status === 'DEVELOPING') return `Bài chẩn đoán về «${name}» mới đúng một phần, nên củng cố thêm.`;
    if (status === 'PROFICIENT') return `Bạn đã làm đúng bài chẩn đoán mức ${LEVEL_LABEL[signal?.level ?? 'MEDIUM']} về «${name}»; bài này giúp ôn nhanh và làm nền cho bài sau.`;
    return `Kỹ năng «${name}» chưa được kiểm tra trong bài chẩn đoán; học theo thứ tự chương trình.`;
}

/**
 * Kỹ năng được tính là đã qua, không bắt học lại:
 * - DEMONSTRATED: làm đúng bài chẩn đoán mức Vừa hoặc Khó (trạng thái PROFICIENT);
 * - INFERRED: kỹ năng chưa đo nằm trong chuỗi tiên quyết (trực tiếp hay gián tiếp) của một kỹ năng DEMONSTRATED —
 *   làm đúng kỹ năng nâng cao thì đã dùng được kỹ năng nền của nó.
 * Kỹ năng đã đo mà chưa vững (DEVELOPING, NEEDS_FOUNDATION) không bao giờ được suy ra là đã qua.
 */
export function provenSkills(graph: LanguageGraphConfig, signals: Record<string, SkillSignal>): Map<string, SkillProof> {
    const proven = new Map<string, SkillProof>();
    const byId = new Map(graph.skills.map(skill => [skill.id, skill]));
    const status = (skillId: string) => (signals[skillId] as ProfileSignal | undefined)?.status;
    const demonstrated = graph.skills.filter(skill => status(skill.id) === 'PROFICIENT');
    for (const skill of demonstrated) proven.set(skill.id, { basis: 'DEMONSTRATED', level: (signals[skill.id] as ProfileSignal).level ?? null });
    for (const skill of demonstrated) {
        const stack = [...skill.prerequisites];
        const visited = new Set<string>();
        while (stack.length) {
            const next = stack.pop()!;
            if (visited.has(next)) continue;
            visited.add(next);
            if (!signals[next] && !proven.has(next)) proven.set(next, { basis: 'INFERRED', viaSkillId: skill.id });
            stack.push(...(byId.get(next)?.prerequisites ?? []));
        }
    }
    return proven;
}

/** Lý do cho mục được tính là đã qua (mục vẫn mở để ôn lại). */
export function provenReason(name: string, proof: SkillProof, graph: LanguageGraphConfig): string {
    if (proof.basis === 'DEMONSTRATED')
        return `Bạn đã làm đúng bài chẩn đoán${proof.level ? ` mức ${LEVEL_LABEL[proof.level]}` : ''} về «${name}» nên phần này được tính là đã qua; có thể mở lại để ôn.`;
    return `Bạn đã làm đúng «${skillName(graph, proof.viaSkillId)}», kỹ năng cần nền «${name}», nên phần này được tính là đã qua; có thể mở lại để ôn.`;
}

/**
 * Thứ tự lộ trình:
 * 1. Bài và mục luyện tập của kỹ năng đã qua (provenSkills) đứng đầu, theo thứ tự chương trình, và được đánh dấu hoàn thành.
 * 2. Phần còn lại: planRoadmap theo điểm yếu (chưa đạt → đạt một phần → chưa đo), luôn đúng tiên quyết;
 *    mỗi mục luyện tập đứng ngay sau bài tiên quyết cuối cùng của nó.
 */
export function ruleRoadmap(catalog: LessonCatalog, practice: PracticeOption[], signals: Record<string, SkillSignal>): OrderedRoadmap {
    const graph = getLanguageGraphConfig(catalog.language);
    const proven = provenSkills(graph, signals);
    const graphOrder = new Map(graph.skills.map((skill, index) => [skill.id, index]));
    const provenLessons = catalog.lessons.filter(lesson => proven.has(lesson.primarySkillId))
        .sort((a, b) => a.curriculumOrder - b.curriculumOrder || a.lessonId.localeCompare(b.lessonId));
    const head: RoadmapEntry[] = provenLessons.map(lesson => {
        const proof = proven.get(lesson.primarySkillId)!;
        return { kind: 'LESSON', lesson, weakness: null, confidence: null, proven: proof,
            reason: provenReason(skillName(graph, lesson.primarySkillId), proof, graph) };
    });
    const plan = planRoadmap(catalog.lessons, new Set(provenLessons.map(lesson => lesson.lessonId)), signals);
    const parts = new Map<string, number>();
    for (const item of plan) parts.set(item.lesson.primarySkillId, (parts.get(item.lesson.primarySkillId) ?? 0) + 1);
    const seen = new Map<string, number>();
    const entries: RoadmapEntry[] = plan.map(item => {
        const skillId = item.lesson.primarySkillId;
        seen.set(skillId, (seen.get(skillId) ?? 0) + 1);
        return { kind: 'LESSON', lesson: item.lesson, weakness: item.weakness, confidence: item.confidence,
            reason: templateReason(skillName(graph, skillId), signals[skillId] as ProfileSignal | undefined, seen.get(skillId), parts.get(skillId)) };
    });
    for (const option of practice) {
        const proof = proven.get(option.skillId);
        if (proof) {
            head.push({ kind: 'PRACTICE', ...option, proven: proof, reason: provenReason(option.skillName, proof, graph) });
            continue;
        }
        const lastIndex = Math.max(-1, ...option.afterLessonIds.map(id => entries.findIndex(entry => entry.kind === 'LESSON' && entry.lesson.lessonId === id)));
        // Không sớm hơn kỹ năng đứng trước nó trong chương trình: khi mọi bài tiên quyết đã qua (nằm ở phần đầu),
        // mục luyện tập không được nhảy lên trước các bài cơ bản còn phải học.
        const order = graphOrder.get(option.skillId) ?? Number.MAX_SAFE_INTEGER;
        const laterIndex = entries.findIndex(entry => entry.kind === 'LESSON' && (graphOrder.get(entry.lesson.primarySkillId) ?? -1) > order);
        // Chèn sau bài tiên quyết cuối và sau các mục luyện tập đã chèn ở cùng chỗ (giữ thứ tự đồ thị).
        let at = Math.max(lastIndex + 1, laterIndex < 0 ? entries.length : laterIndex);
        while (at < entries.length && entries[at].kind === 'PRACTICE') at++;
        entries.splice(at, 0, { kind: 'PRACTICE', ...option,
            reason: `Khoá học chưa có bài học cho kỹ năng ${option.skillName}; luyện tập bằng bài AI đã kiểm định.` });
    }
    return { engine: 'RULE_BASED', summary: 'Lộ trình xếp theo điểm yếu từ bài chẩn đoán và thứ tự chương trình.', fallbackReason: null,
        entries: [...head, ...entries] };
}

/** Một kỹ năng trong lộ trình (theo thứ tự xuất hiện) để AI viết lý do; chỉ bằng chứng tổng hợp, không có đề hay code. */
export function commentaryRequest(profile: WeaknessProfile, graph: LanguageGraphConfig, ordered: OrderedRoadmap) {
    const goal = graph.goals.find(item => item.goalId === profile.goalId);
    const units = new Map<string, { skill_id: string; skill_name: string; status: string; demonstrated_level: PoolDifficulty | null;
        error_categories: Record<string, number>; lessons: string[]; practice: boolean }>();
    for (const entry of ordered.entries) {
        // Mục đã qua có lý do cố định; AI chỉ viết cho phần còn phải học.
        if (entry.proven) continue;
        const skillId = entry.kind === 'LESSON' ? entry.lesson.primarySkillId : entry.skillId;
        if (!units.has(skillId)) {
            const skill = profile.skills.find(item => item.skillId === skillId);
            units.set(skillId, { skill_id: skillId, skill_name: skillName(graph, skillId), status: skill?.status ?? 'NOT_MEASURED',
                demonstrated_level: skill?.demonstratedLevel ?? null, error_categories: skill?.errorCategories ?? {}, lessons: [], practice: false });
        }
        const unit = units.get(skillId)!;
        if (entry.kind === 'LESSON') unit.lessons.push(entry.lesson.title); else unit.practice = true;
    }
    return { language: profile.language, goal_title: goal?.title ?? profile.goalId,
        diagnostic_score: profile.score?.diagnosticScore ?? null, units: [...units.values()] };
}

export interface RoadmapCommentary { summary: string; reasons: Map<string, string> }

const plainText = (value: unknown, max: number) => {
    const text = String(value ?? '').trim();
    return text && text.length <= max && !text.includes('```') && !INTERNAL_CODE.test(text) ? text : null;
};

/** Lý do nói ngược kết quả chấm của kỹ năng (vd. kỹ năng "chưa vững" bị gọi là "đang yếu"). */
const CONTRADICTS: Record<string, RegExp> = {
    STRONG: /đang yếu|chưa vững|chưa đạt|chưa được kiểm tra/i,
    PARTIAL: /đang yếu|đã vững|chưa được kiểm tra/i,
    WEAK: /đã vững|đã làm đúng|chưa được kiểm tra/i,
    NOT_MEASURED: /đang yếu|đã vững|chưa vững|làm đúng|làm sai|chưa đạt/i,
};

/**
 * Kiểm tra nhận xét AI. Tóm tắt phải dùng được; lý do không dùng được (rỗng, quá dài, Markdown, lộ mã nội bộ,
 * kỹ năng lạ, nói ngược kết quả chấm) bị bỏ và giữ lý do mẫu. Dưới một nửa kỹ năng có lý do dùng được thì từ chối cả nhận xét.
 */
export function validateCommentary(raw: any, units: Array<{ skill_id: string; status: string }>): RoadmapCommentary {
    const summary = plainText(raw?.summary, 500);
    if (!summary || !Array.isArray(raw?.reasons)) throw new Error('AI_COMMENTARY_INVALID: Nhận xét lộ trình của AI không hợp lệ.');
    const status = new Map(units.map(unit => [unit.skill_id, unit.status]));
    const reasons = new Map<string, string>();
    for (const item of raw.reasons) {
        const reason = plainText(item?.reason, 240);
        const expected = status.get(item?.skill_id);
        if (reason && expected && !reasons.has(item.skill_id) && !CONTRADICTS[expected]?.test(reason)) reasons.set(item.skill_id, reason);
    }
    if (reasons.size * 2 < units.length) throw new Error('AI_COMMENTARY_INCOMPLETE: Nhận xét lộ trình của AI thiếu quá nhiều kỹ năng.');
    return { summary, reasons };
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
    const provenLessonIds = new Set(ordered.entries.flatMap(entry => entry.kind === 'LESSON' && entry.proven ? [entry.lesson.lessonId] : []));
    const lessonDone = (lessonId: string) => completions.has(lessonId) || provenLessonIds.has(lessonId);
    const done = (entry: RoadmapEntry) => !!entry.proven || (entry.kind === 'LESSON' && completions.has(entry.lesson.lessonId));
    const firstOpen = ordered.entries.findIndex(entry => !done(entry));
    // Thời điểm ghi nhận cho mục được tính là đã qua nhờ bài chẩn đoán (không có bài làm thật của bài học).
    const provenAt = new Date();
    const provenEvidence = (proof: SkillProof) => ({ source: 'DIAGNOSTIC_PROVEN', diagnosticSessionId: context.sessionId, basis: proof.basis,
        ...(proof.basis === 'DEMONSTRATED' ? { level: proof.level } : { viaSkillId: proof.viaSkillId }) });
    if (firstOpen >= 0) {
        const entry = ordered.entries[firstOpen];
        const prerequisites = entry.kind === 'LESSON' ? entry.lesson.prerequisiteLessonIds : entry.afterLessonIds;
        if (!prerequisites.every(id => lessonDone(id) || !catalog.lessons.some(lesson => lesson.lessonId === id)))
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
                completedAt: proof?.completedAt ?? (entry.proven ? provenAt : null),
                completionEvidence: proof ? { source: 'ALL_PASSED_SUBMISSIONS', lessonDbId: entry.lesson.contentId,
                    passedExerciseCount: proof.passedExerciseCount } : entry.proven ? provenEvidence(entry.proven) : null,
                selectionEvidence: { ...common, kind: 'LESSON', ...(entry.proven ? { proven: entry.proven.basis } : {}),
                    contentSha256: entry.lesson.contentSha256, weakness: entry.weakness,
                    confidence: entry.confidence, prerequisiteLessonIds: entry.lesson.prerequisiteLessonIds },
            };
        }
        return {
            orderIndex: index + 1, lessonId: null, skillId: entry.skillId, title: `Luyện tập AI: ${entry.skillName}`,
            objective: `Giải đạt một bài luyện tập AI đã kiểm định về ${entry.skillName} (khoá học chưa có bài học cho kỹ năng này).`,
            reason: entry.reason, prerequisiteSkillIds: graph.skills.find(skill => skill.id === entry.skillId)?.prerequisites ?? [],
            estimatedMinutes: 20, learningStatus, contentStatus: 'PLANNED' as const, contentId: null,
            completedAt: entry.proven ? provenAt : null, completionEvidence: entry.proven ? provenEvidence(entry.proven) : null,
            selectionEvidence: { ...common, kind: 'AI_PRACTICE', ...(entry.proven ? { proven: entry.proven.basis } : {}), practiceDifficulty: practiceDifficulty(profile, entry.skillId),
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
        summaryFeedback: `Đã chấm ${profile.summary.graded}/${profile.summary.totalItems} bài chẩn đoán bằng test trên máy chấm.`,
        rawAssessmentData: {
            source: 'DIAGNOSTIC',
            profile: { language: profile.language, goalId: profile.goalId, graphVersion: profile.graphVersion, skills: signals },
            diagnosticProfile: profile,
        },
    };
}
