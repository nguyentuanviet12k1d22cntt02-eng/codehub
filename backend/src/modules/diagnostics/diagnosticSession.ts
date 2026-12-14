/**
 * Quy tắc thuần của lượt chẩn đoán sau khảo sát (spec lộ trình mục 6, A3–A5). Không truy cập DB.
 *
 * - A3 Lập đề: mỗi module của mục tiêu lấy 1–2 kỹ năng gateway đã có bài trong kho; tổng 6–8 bài.
 *   Khảo sát được chấm thành điểm 0–100% (surveyScore) và quy ra một trong 10 bộ đề (band 1–10).
 *   Mỗi bộ đề là một tỉ lệ Dễ/Trung bình/Khó cố định (BAND_MIX): bộ 1 toàn bài dễ, bộ 10 gần như toàn bài khó.
 * - A4 Thích ứng: sau mỗi cặp bài đã chấm, đạt cả hai thì lên một bộ, điểm cặp dưới 40% thì xuống một bộ.
 *   Đúng/sai do test trên EC2 quyết định; loại lỗi suy ra từ kết quả chấm, không do LLM.
 * - A5 Hồ sơ điểm yếu: tổng hợp theo kỹ năng; không chứa test ẩn, output mong đợi hay lời giải.
 */
import { GATEWAYS } from '../onboarding/pretestBankGate';
import type { LanguageGraphConfig } from '../onboarding/onboardingConfig';
import type { SupportedLanguage } from '../../shared/types/roadmapContracts';
import { POOL_DIFFICULTIES, type PoolDifficulty } from './diagnosticPool';
import { isGraderFailure } from '../adaptive/practiceGuidance';
import { sandboxSyntax } from '../adaptive/practiceDiagnostics';

export const DIAGNOSTIC_PLAN_VERSION = 'diagnostic-plan/2.0.0';
export const DIAGNOSTIC_PROFILE_VERSION = 'diagnostic-profile/2.0.0';
export const MIN_DIAGNOSTIC_ITEMS = 6;
export const MAX_DIAGNOSTIC_ITEMS = 8;
/** Ít hơn chừng này kỹ năng có bài trong kho thì chưa mở chẩn đoán (học viên dùng Pre-test cũ). */
export const MIN_MEASURED_SKILLS = 3;

export interface DiagnosticSlot { position: number; moduleId: string; skillId: string }
export interface DiagnosticPlan {
    version: string;
    slots: DiagnosticSlot[];
    /** Chỉ dùng cho lượt cũ (plan 1.x, không có startBand): độ khó khởi điểm theo module. */
    startDifficulty: Record<string, PoolDifficulty>;
    /** Điểm khảo sát 0–100 và bộ đề khởi điểm 1–10 (plan 2.x). */
    surveyScore?: number;
    startBand?: number;
}

export interface SurveyInput {
    language: SupportedLanguage;
    goalId: string;
    selfAssessment: Record<string, number>;
    externalExperience: string;
}

const EXPERIENCED = new Set(['3_TO_12_MONTHS', 'OVER_1_YEAR']);

/** Tự đánh giá 1 "Chưa biết" → EASY; 2 "Biết lý thuyết" → EASY (MEDIUM nếu đã học ≥ 3 tháng); 3 "Đã tự viết code" → MEDIUM (HARD nếu ≥ 3 tháng). */
export function startDifficulty(selfLevel: number | undefined, externalExperience: string): PoolDifficulty {
    const experienced = EXPERIENCED.has(externalExperience);
    if (selfLevel === 3) return experienced ? 'HARD' : 'MEDIUM';
    if (selfLevel === 2) return experienced ? 'MEDIUM' : 'EASY';
    return 'EASY';
}

/** Tự đánh giá mỗi module: 1 "Chưa biết" = 0, 2 "Biết lý thuyết" = 0.5, 3 "Đã tự viết code" = 1. */
const SELF_CREDIT: Record<number, number> = { 1: 0, 2: 0.5, 3: 1 };
/** Kinh nghiệm học/làm ngoài nền tảng. */
const EXPERIENCE_CREDIT: Record<string, number> = { NONE: 0, LESS_THAN_3_MONTHS: 0.33, '3_TO_12_MONTHS': 0.67, OVER_1_YEAR: 1 };
export const SELF_WEIGHT = 0.7;
export const EXPERIENCE_WEIGHT = 0.3;
export const BAND_COUNT = 10;

/**
 * Điểm khảo sát 0–100: 70% là trung bình tự đánh giá trên các module của mục tiêu (module không trả lời tính 0),
 * 30% là kinh nghiệm.
 */
export function surveyScore(selfAssessment: Record<string, number>, externalExperience: string, moduleIds: string[]): number {
    const self = moduleIds.length ? moduleIds.reduce((sum, id) => sum + (SELF_CREDIT[selfAssessment[id]] ?? 0), 0) / moduleIds.length : 0;
    const experience = EXPERIENCE_CREDIT[externalExperience] ?? 0;
    return Math.round(100 * (SELF_WEIGHT * self + EXPERIENCE_WEIGHT * experience));
}

/** Bộ đề cho một điểm %: 0–10 → 1, 11–20 → 2, …, 91–100 → 10. */
export function bandFromScore(score: number): number {
    return Math.max(1, Math.min(BAND_COUNT, Math.ceil(score / 10)));
}

/** Tỉ lệ Dễ/Trung bình/Khó (%) của từng bộ đề, bộ 1 → 10. */
export const BAND_MIX: ReadonlyArray<Readonly<Record<PoolDifficulty, number>>> = [
    { EASY: 100, MEDIUM: 0, HARD: 0 }, { EASY: 85, MEDIUM: 15, HARD: 0 }, { EASY: 70, MEDIUM: 30, HARD: 0 },
    { EASY: 50, MEDIUM: 50, HARD: 0 }, { EASY: 30, MEDIUM: 60, HARD: 10 }, { EASY: 20, MEDIUM: 60, HARD: 20 },
    { EASY: 10, MEDIUM: 50, HARD: 40 }, { EASY: 0, MEDIUM: 50, HARD: 50 }, { EASY: 0, MEDIUM: 30, HARD: 70 },
    { EASY: 0, MEDIUM: 15, HARD: 85 },
];

/** Trọng số điểm của một bài theo độ khó. */
export const DIFFICULTY_WEIGHT: Record<PoolDifficulty, number> = { EASY: 1, MEDIUM: 2, HARD: 3 };

/**
 * Độ khó của bài thứ `index` (0-based) trong bộ `band`. Dãy tỉ lệ vàng rải đều các bài trong bộ nên mọi đề
 * dài 6–8 bài đều theo gần đúng tỉ lệ của bộ, và cùng một bộ luôn ra cùng một dãy (không ngẫu nhiên).
 */
export function bandDifficulty(band: number, index: number): PoolDifficulty {
    const mix = BAND_MIX[Math.max(1, Math.min(BAND_COUNT, band)) - 1];
    const u = ((index * 0.6180339887498949) % 1) * 100;
    if (u < mix.EASY) return 'EASY';
    if (u < mix.EASY + mix.MEDIUM) return 'MEDIUM';
    return 'HARD';
}

/** Điểm một bài: trọng số độ khó × tỉ lệ test đạt. */
export function itemCredit(item: Pick<GradedItem, 'difficulty' | 'passedCases' | 'totalCases'>): number {
    if (!item.difficulty || !item.totalCases) return 0;
    return DIFFICULTY_WEIGHT[item.difficulty] * (item.passedCases ?? 0) / item.totalCases;
}

export interface BandStep { afterPosition: number; from: number; to: number; pairScore: number }

/**
 * Bộ đề hiện tại: bắt đầu ở startBand; sau mỗi cặp bài đã chấm (theo thứ tự làm), đạt cả hai thì lên một bộ,
 * điểm cặp dưới 40% điểm tối đa của cặp thì xuống một bộ, còn lại giữ nguyên.
 */
export function currentBand(plan: Pick<DiagnosticPlan, 'startBand'>, items: GradedItem[]): { band: number; history: BandStep[] } {
    let band = plan.startBand ?? 1;
    const history: BandStep[] = [];
    const graded = items.filter(item => item.difficulty && (item.status === 'PASSED' || item.status === 'FAILED'))
        .sort((a, b) => a.position - b.position);
    for (let i = 0; i + 1 < graded.length; i += 2) {
        const pair = graded.slice(i, i + 2);
        const max = pair.reduce((sum, item) => sum + DIFFICULTY_WEIGHT[item.difficulty!], 0);
        const pairScore = pair.reduce((sum, item) => sum + itemCredit(item), 0) / max;
        const to = pair.every(item => item.status === 'PASSED') ? Math.min(BAND_COUNT, band + 1)
            : pairScore < 0.4 ? Math.max(1, band - 1) : band;
        history.push({ afterPosition: pair[1].position, from: band, to, pairScore: Math.round(pairScore * 100) / 100 });
        band = to;
    }
    return { band, history };
}

const step = (difficulty: PoolDifficulty, delta: number): PoolDifficulty =>
    POOL_DIFFICULTIES[Math.max(0, Math.min(POOL_DIFFICULTIES.length - 1, POOL_DIFFICULTIES.indexOf(difficulty) + delta))];

/** Độ khó bài kế tiếp cùng module sau một bài đã chấm. */
export function nextDifficulty(previous: PoolDifficulty, passed: boolean, passedCases: number, totalCases: number): PoolDifficulty {
    if (passed) return step(previous, 1);
    return totalCases > 0 && passedCases / totalCases >= 0.5 ? previous : step(previous, -1);
}

/**
 * Lập đề cho một khảo sát. `available` là các kỹ năng đang có ít nhất một bài ACTIVE trong kho.
 * Vòng 1 lấy gateway đầu của mỗi module, vòng 2 lấy gateway thứ hai; nếu vẫn dưới 6 bài thì lặp lại
 * kỹ năng của module (bài sau ở độ khó đã thích ứng). Bài xếp theo thứ tự module để đi từ nền tảng lên.
 */
export function planDiagnostic(survey: SurveyInput, graph: LanguageGraphConfig, available: Set<string>): DiagnosticPlan {
    const goal = graph.goals.find(item => item.goalId === survey.goalId);
    if (!goal) throw new Error('INVALID_GOAL_ID: Mục tiêu không thuộc đồ thị kỹ năng của ngôn ngữ này.');
    const skillModule = new Map(graph.skills.map(skill => [skill.id, skill.moduleId]));
    const modules = [...goal.moduleIds].sort((a, b) =>
        (graph.modules.find(m => m.id === a)?.orderIndex ?? 0) - (graph.modules.find(m => m.id === b)?.orderIndex ?? 0));
    const gatewaysByModule = new Map(modules.map(moduleId => [moduleId,
        GATEWAYS[survey.language].filter(skillId => skillModule.get(skillId) === moduleId && available.has(skillId))]));
    const target = Math.min(MAX_DIAGNOSTIC_ITEMS, Math.max(MIN_DIAGNOSTIC_ITEMS, modules.length * 2));
    const picked: Array<{ moduleId: string; skillId: string; round: number }> = [];
    const measurable = modules.filter(moduleId => gatewaysByModule.get(moduleId)!.length > 0);
    for (let round = 0; picked.length < target && measurable.length > 0 && round < 4; round++) {
        for (const moduleId of measurable) {
            if (picked.length >= target) break;
            const gateways = gatewaysByModule.get(moduleId)!;
            // Vòng 1–2 lấy kỹ năng chưa đo; từ vòng 3 mới lặp lại kỹ năng (khi tổng số gateway quá ít).
            if (round >= gateways.length && round < 2) continue;
            picked.push({ moduleId, skillId: gateways[round % gateways.length], round });
        }
    }
    const distinctSkills = new Set(picked.map(slot => slot.skillId));
    if (distinctSkills.size < MIN_MEASURED_SKILLS)
        throw new Error('DIAGNOSTIC_POOL_NOT_READY: Kho bài chẩn đoán chưa đủ bài cho mục tiêu này.');
    const ordered = picked.sort((a, b) => modules.indexOf(a.moduleId) - modules.indexOf(b.moduleId) || a.round - b.round);
    const score = surveyScore(survey.selfAssessment, survey.externalExperience, modules);
    return {
        version: DIAGNOSTIC_PLAN_VERSION,
        slots: ordered.map((slot, index) => ({ position: index + 1, moduleId: slot.moduleId, skillId: slot.skillId })),
        startDifficulty: Object.fromEntries(modules.map(moduleId =>
            [moduleId, startDifficulty(survey.selfAssessment[moduleId], survey.externalExperience)])),
        surveyScore: score,
        startBand: bandFromScore(score),
    };
}

export interface GradedItem {
    position: number; moduleId: string; skillId: string;
    difficulty: PoolDifficulty | null;
    status: 'PENDING' | 'PASSED' | 'FAILED' | 'SKIPPED';
    passedCases: number | null; totalCases: number | null;
    errorCategory: ErrorCategory | null;
}

/**
 * Độ khó cho ô ở vị trí `slot`. Plan 2.x: theo bộ đề hiện tại (đã thích ứng) và vị trí của ô.
 * Plan 1.x (lượt cũ): theo bài đã chấm gần nhất của cùng module, nếu chưa có thì theo khảo sát.
 */
export function difficultyForSlot(plan: DiagnosticPlan, slot: DiagnosticSlot, items: GradedItem[]): PoolDifficulty {
    if (plan.startBand) return bandDifficulty(currentBand(plan, items).band, slot.position - 1);
    const previous = items
        .filter(item => item.moduleId === slot.moduleId && item.position < slot.position && item.difficulty
            && (item.status === 'PASSED' || item.status === 'FAILED'))
        .sort((a, b) => b.position - a.position)[0];
    if (!previous) return plan.startDifficulty[slot.moduleId] ?? 'EASY';
    return nextDifficulty(previous.difficulty!, previous.status === 'PASSED', previous.passedCases ?? 0, previous.totalCases ?? 0);
}

export interface PoolCandidate {
    id: string; difficulty: PoolDifficulty; servedToUser: number;
    /** Bài của bộ đề soạn tay (đã kiểm trên máy chấm). */
    bank?: boolean;
    createdAt?: number;
}

/**
 * Chọn bài trong kho: đúng độ khó mong muốn, nếu không có thì bậc dưới, rồi bậc trên, rồi bậc còn lại.
 * Trong cùng độ khó: bài học viên ít gặp nhất (làm lại sẽ gặp bài khác), rồi bài của bộ đề soạn tay,
 * rồi bài cũ nhất, rồi theo id. Không ngẫu nhiên: cùng tình huống luôn ra cùng bài.
 */
export function pickPoolItem(candidates: PoolCandidate[], desired: PoolDifficulty): PoolCandidate | null {
    // Còn bài kho soạn tay (ở bất kỳ mức nào) thì chỉ chọn bài kho: lệch một mức độ khó vẫn tốt hơn đề AI thiếu dữ kiện.
    if (candidates.some(item => item.bank)) candidates = candidates.filter(item => item.bank);
    const index = POOL_DIFFICULTIES.indexOf(desired);
    const order = [index, index - 1, index + 1, index - 2, index + 2]
        .filter(i => i >= 0 && i < POOL_DIFFICULTIES.length).map(i => POOL_DIFFICULTIES[i]);
    for (const difficulty of order) {
        const level = candidates.filter(item => item.difficulty === difficulty);
        if (!level.length) continue;
        // Bài kho soạn tay luôn trước bài AI sinh (đề AI cũ có thể thiếu dữ kiện); trong cùng loại, bài người này ít gặp trước.
        return [...level].sort((a, b) => Number(b.bank ?? false) - Number(a.bank ?? false)
            || a.servedToUser - b.servedToUser
            || (a.createdAt ?? 0) - (b.createdAt ?? 0)
            || a.id.localeCompare(b.id))[0];
    }
    return null;
}

export type ErrorCategory = 'NONE' | 'SYNTAX' | 'CONSTRAINT' | 'RUNTIME' | 'TIMEOUT' | 'WRONG_OUTPUT';

export const ERROR_CATEGORY_LABELS: Record<ErrorCategory, string> = {
    NONE: 'Đạt', SYNTAX: 'Lỗi cú pháp', CONSTRAINT: 'Vi phạm yêu cầu của đề', RUNTIME: 'Lỗi khi chạy',
    TIMEOUT: 'Quá thời gian', WRONG_OUTPUT: 'Sai kết quả',
};

/** Loại lỗi suy ra từ kết quả chấm EC2 (gọi sau khi đã loại lỗi hạ tầng). */
export function errorCategory(code: string, result: any): ErrorCategory {
    if (result?.passed === true) return 'NONE';
    if (result?.status === 'CONSTRAINT_VIOLATION') return 'CONSTRAINT';
    if (sandboxSyntax(code, result)) return 'SYNTAX';
    const tests: any[] = Array.isArray(result?.test_results) ? result.test_results : [];
    if (tests.some(test => test?.status === 'TIMEOUT')) return 'TIMEOUT';
    if (tests.some(test => test?.status === 'RUNTIME_ERROR')) return 'RUNTIME';
    return 'WRONG_OUTPUT';
}

export function caseCounts(result: any): { passedCases: number; totalCases: number } {
    const tests: any[] = Array.isArray(result?.test_results) ? result.test_results : [];
    return { passedCases: tests.filter(test => test?.passed === true).length, totalCases: tests.length };
}

export { isGraderFailure };

export type SkillStatus = 'STRONG' | 'PARTIAL' | 'WEAK';

export interface ProfileFeedback { position: number; skillId: string; title: string; reason: string; hint: string; source: 'AI' | 'EVIDENCE' }

/**
 * Hồ sơ điểm yếu từ các bài đã chấm, theo độ khó cao nhất đã đạt của từng kỹ năng.
 * STRONG: đạt một bài mức Trung bình hoặc Khó. PARTIAL: chỉ đạt bài Dễ, hoặc chưa đạt bài nào nhưng qua ≥ 50% test.
 * WEAK: không đạt bài nào và qua dưới 50% test. Kỹ năng của mục tiêu không có bài nào là NOT_MEASURED.
 *
 * Điểm chẩn đoán (0–100): tổng điểm các bài (trọng số Dễ 1, Trung bình 2, Khó 3 nhân tỉ lệ test đạt)
 * chia cho điểm tối đa nếu mọi bài đều là bài Khó và đạt hết. Làm đúng toàn bài Dễ được khoảng 33%.
 */
export function buildWeaknessProfile(input: {
    language: SupportedLanguage; goalId: string; graph: LanguageGraphConfig; items: GradedItem[];
    feedback?: ProfileFeedback[]; plan?: Pick<DiagnosticPlan, 'surveyScore' | 'startBand'>;
}) {
    const { graph, items } = input;
    const goal = graph.goals.find(item => item.goalId === input.goalId);
    const skillName = (id: string) => graph.skills.find(skill => skill.id === id)?.name ?? id;
    const graded = items.filter(item => item.status === 'PASSED' || item.status === 'FAILED');
    const bySkill = new Map<string, GradedItem[]>();
    for (const item of graded) bySkill.set(item.skillId, [...(bySkill.get(item.skillId) ?? []), item]);
    const severity: Record<SkillStatus, number> = { WEAK: 0, PARTIAL: 1, STRONG: 2 };
    const skills = [...bySkill].map(([skillId, attempts]) => {
        const bestRatio = Math.max(...attempts.map(item => (item.totalCases ? (item.passedCases ?? 0) / item.totalCases : 0)));
        const passedLevels = attempts.filter(item => item.status === 'PASSED').map(item => POOL_DIFFICULTIES.indexOf(item.difficulty!));
        const highest = passedLevels.length ? Math.max(...passedLevels) : -1;
        const status: SkillStatus = highest >= POOL_DIFFICULTIES.indexOf('MEDIUM') ? 'STRONG'
            : highest >= 0 || bestRatio >= 0.5 ? 'PARTIAL' : 'WEAK';
        const errorCategories: Partial<Record<ErrorCategory, number>> = {};
        for (const item of attempts) if (item.errorCategory && item.errorCategory !== 'NONE')
            errorCategories[item.errorCategory] = (errorCategories[item.errorCategory] ?? 0) + 1;
        return {
            skillId, skillName: skillName(skillId), moduleId: attempts[0].moduleId, status,
            demonstratedLevel: highest >= 0 ? POOL_DIFFICULTIES[highest] : null,
            attempts: attempts.sort((a, b) => a.position - b.position).map(item => ({
                position: item.position, difficulty: item.difficulty, passed: item.status === 'PASSED',
                passedCases: item.passedCases ?? 0, totalCases: item.totalCases ?? 0, errorCategory: item.errorCategory,
            })),
            errorCategories,
        };
    }).sort((a, b) => severity[a.status] - severity[b.status]);
    const goalSkills = graph.skills.filter(skill => goal?.moduleIds.includes(skill.moduleId));
    const modules = (goal?.moduleIds ?? []).map(moduleId => {
        const measured = skills.filter(skill => skill.moduleId === moduleId);
        const status = !measured.length ? 'NOT_MEASURED'
            : measured.some(skill => skill.status === 'WEAK') ? 'WEAK'
            : measured.every(skill => skill.status === 'STRONG') ? 'STRONG' : 'PARTIAL';
        return { moduleId, name: graph.modules.find(m => m.id === moduleId)?.name ?? moduleId, status,
            measuredSkillIds: measured.map(skill => skill.skillId) };
    });
    const credit = graded.reduce((sum, item) => sum + itemCredit(item), 0);
    const band = input.plan?.startBand ? currentBand(input.plan, items) : null;
    const score = {
        diagnosticScore: graded.length ? Math.round(100 * credit / (DIFFICULTY_WEIGHT.HARD * graded.length)) : 0,
        surveyScore: input.plan?.surveyScore ?? null,
        startBand: input.plan?.startBand ?? null,
        finalBand: band?.band ?? null,
        bandHistory: band?.history ?? [],
    };
    return {
        version: DIAGNOSTIC_PROFILE_VERSION, language: input.language, goalId: input.goalId, graphVersion: graph.graphVersion,
        score,
        summary: {
            totalItems: items.length, graded: graded.length,
            passed: graded.filter(item => item.status === 'PASSED').length,
            failed: graded.filter(item => item.status === 'FAILED').length,
            skipped: items.filter(item => item.status === 'SKIPPED').length,
        },
        skills,
        weakSkillIds: skills.filter(skill => skill.status !== 'STRONG').map(skill => skill.skillId),
        strongSkillIds: skills.filter(skill => skill.status === 'STRONG').map(skill => skill.skillId),
        notMeasuredSkillIds: goalSkills.filter(skill => !bySkill.has(skill.id)).map(skill => skill.id),
        modules,
        feedback: input.feedback ?? [],
    };
}
export type WeaknessProfile = ReturnType<typeof buildWeaknessProfile>;

/** Đề hiển thị cho học viên: chỉ test công khai, không lời giải, không test ẩn. */
export function publicDiagnosticItem(item: { id: string; position: number; skillId: string; difficulty: string | null; artifact: any }, skillName: string) {
    const ex = item.artifact || {};
    // Máy chấm chặn theo spec_snapshot; đề do AI viết có thể không nhắc tới, nên luôn gửi kèm cho học viên.
    const constructs = (value: unknown) => (Array.isArray(value) ? value.filter((name): name is string => typeof name === 'string') : []);
    return {
        requiredConstructs: constructs(ex.spec_snapshot?.required_constructs),
        forbiddenConstructs: constructs(ex.spec_snapshot?.forbidden_constructs),
        itemId: item.id, position: item.position, skillId: item.skillId, skillName, difficulty: item.difficulty,
        title: String(ex.title || ''), problemDescription: String(ex.problem_statement || ''),
        starterCode: ex.starter_code ?? null, language: String(ex.language || '').toUpperCase(),
        testCases: (Array.isArray(ex.test_cases) ? ex.test_cases : []).filter((test: any) => !test.is_hidden)
            .map((test: any, index: number) => ({ id: `${item.id}-${index}`, input: test.input ?? JSON.stringify(test.arguments),
                expectedOutput: test.expected_output, isHidden: false })),
    };
}
