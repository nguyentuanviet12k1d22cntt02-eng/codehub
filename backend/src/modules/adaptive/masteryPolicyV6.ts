/**
 * evidence_policy_v6 — pha B: một bài, nhiều kỹ năng.
 * Spec: .agent/specs/skill-mastery-scoring-phase-b-2026-12-11.md
 *
 * Mỗi bài cho bằng chứng tới ba vai trò:
 *   PRIMARY  kỹ năng ánh xạ của bài          w = 1,0  cộng/trừ hai chiều (như v5)
 *   USED     kỹ năng AST thấy trong lời giải  w = 0,3  điểm = 1 − phạt lỗi runtime quy về kỹ năng đó
 *   PREREQ   tiên quyết trực tiếp của PRIMARY w = 0,2  chỉ cộng (α), không trừ
 * Pha C (spec skill-mastery-scoring-phase-c-2026-12-11.md): người soạn gắn kỹ năng cho bài.
 *   Nhãn PRIMARY thay mapping của đồ thị (do controller làm).
 *   DECLARED kỹ năng phụ người soạn khai báo   w = 0,5  như USED, nhưng không cần bộ phát hiện thấy
 *
 * Kỹ năng chưa từng là kỹ năng chính của bài nào và tổng trọng số < 1 (ít hơn một bài thường)
 * có mức INSUFFICIENT_DATA ("Chưa đủ dữ liệu") thay vì DEVELOPING mặc định của prior 0,5.
 */
import {
    difficultyWeight, failurePenalty, levelOf,
    type Attempt, type EvidenceSource, type MasteryLevel,
} from './masteryPolicyV5';

export type SkillRole = 'PRIMARY' | 'DECLARED' | 'USED' | 'PREREQ';

export const ROLE_WEIGHT: Record<SkillRole, number> = { PRIMARY: 1, DECLARED: .5, USED: .3, PREREQ: .2 };
/**
 * Kỹ năng nền xuất hiện ở gần như mọi lời giải nên mỗi lần dùng chứng minh rất ít:
 * BASICS-01 (phép gán, print), BASICS-02 (int()/str()/float()), BASICS-03 (toán tử).
 * Đo trên dữ liệu thật 2026-12-11: mỗi học viên dùng 10 / 6,5 / 6,9 bài. Kỹ năng khác dùng ROLE_WEIGHT.USED.
 */
export const USED_WEIGHT_BY_SKILL: Record<string, number> = { 'PY-BASICS-01': .1, 'PY-BASICS-02': .1, 'PY-BASICS-03': .1 };

export function roleWeight(role: SkillRole, skill: string): number {
    return role === 'USED' ? USED_WEIGHT_BY_SKILL[skill] ?? ROLE_WEIGHT.USED : ROLE_WEIGHT[role];
}
/** Kỹ năng chỉ có bằng chứng phụ cần tổng trọng số ít nhất bằng một bài MEDIUM mới được xếp mức. */
export const MIN_SIDE_EVIDENCE_WEIGHT = 1;

export type MasteryLevelV6 = MasteryLevel | 'INSUFFICIENT_DATA';

export function levelOfV6(mastery: number, items: number, itemsPrimary: number, evidenceWeight: number): MasteryLevelV6 {
    if (itemsPrimary === 0 && evidenceWeight < MIN_SIDE_EVIDENCE_WEIGHT) return 'INSUFFICIENT_DATA';
    return levelOf(mastery, items);
}
const MAX_PENALTY = .7;
const UNSOLVED_CAP = .5;

export interface AttemptV6 extends Attempt {
    /** Tên ngoại lệ (KeyError…) của lượt RUNTIME_ERROR, nếu đọc được. */
    exception?: string | null;
    /**
     * Kỹ năng gắn cho từng test trượt (mảng rỗng = test không gắn nhãn), theo testCaseId trong testOutcomes.
     * null/undefined khi lượt nộp không ghi testCaseId (lượt cũ) (spec pha C, C3).
     */
    failedTestSkills?: string[][] | null;
}

export interface ExerciseGroupV6 {
    concepts: string[];
    difficulty: string;
    source: 'COURSE_SANDBOX' | 'ADAPTIVE_SANDBOX';
    attempts: AttemptV6[];
    /** Kỹ năng phát hiện trong lời giải đạt đầu tiên (đã trừ code mẫu); null/undefined khi không phân tích được. */
    usedSkills?: string[] | null;
    /** Kỹ năng phụ người soạn khai báo (item_skill_tags role SECONDARY). */
    declaredSkills?: string[];
}

export interface PolicyContextV6 {
    prerequisites: (skillId: string) => string[];
    errorMappings: Record<string, string[]>;
    validSkills: Set<string>;
}

export interface RoleItem {
    skill: string;
    role: SkillRole;
    score: number;
    counted: number;
    failedBeforePass: number;
    passed: boolean;
    lastAt: Date | string;
    difficulty: string;
    source: 'COURSE_SANDBOX' | 'ADAPTIVE_SANDBOX';
}

export interface EvidenceProfileV6 {
    mastery: number;
    confidence: number;
    attempts: number;
    passed: number;
    failed: number;
    evidence_weight: number;
    passed_evidence: number;
    failed_evidence: number;
    source: EvidenceSource;
    last_assessed_at: Date | string | null;
    items: number;
    items_passed: number;
    items_primary: number;
    items_used: number;
    items_declared: number;
    prereq_credits: number;
    level: MasteryLevelV6;
}

const round4 = (value: number) => Math.round(value * 10000) / 10000;
const time = (value: Date | string) => new Date(value).getTime();

/** Tên ngoại lệ cuối cùng trong thông báo lỗi (dòng cuối traceback). */
/**
 * Kỹ năng phụ nhận phạt của một lượt sai; mảng rỗng = phạt vào kỹ năng chính.
 * 1. Theo test trượt (C3), khi có ít nhất một test trượt được gắn nhãn: còn test trượt không nhãn,
 *    hoặc nhãn chứa kỹ năng chính ⇒ kỹ năng chính; không thì phần giao với kỹ năng phụ (DECLARED ∪ USED).
 * 2. Không thì theo tên ngoại lệ của lượt RUNTIME_ERROR (pha B), cùng quy tắc.
 */
export function routeFailure(attempt: AttemptV6, primary: Set<string>, declared: Set<string>, used: Set<string>,
    errorMappings: Record<string, string[]>): string[] {
    const side = (skills: string[]) => (skills.some(skill => primary.has(skill)) ? [] : skills.filter(skill => declared.has(skill) || used.has(skill)));
    const tests = attempt.failedTestSkills;
    if (tests && tests.some(skills => skills.length)) {
        if (tests.some(skills => !skills.length)) return [];
        return side([...new Set(tests.flat())]);
    }
    const mapped = attempt.errorType === 'RUNTIME_ERROR' && attempt.exception ? errorMappings[attempt.exception] || [] : [];
    return side(mapped);
}

export function exceptionName(summary: string | null | undefined): string | null {
    const matches = String(summary || '').match(/\b[A-Z][A-Za-z]*(?:Error|Exception)\b/g);
    return matches ? matches[matches.length - 1] : null;
}

/** Chấm một bài cho mọi kỹ năng liên quan. Trả [] khi bài không có lượt nào được tính. */
export function scoreExerciseRoles(group: ExerciseGroupV6, context: PolicyContextV6): RoleItem[] {
    const usable = group.attempts
        .filter(item => (item.status === 'PASSED' || item.status === 'FAILED') && item.errorType !== 'INFRA_ERROR')
        .sort((left, right) => time(left.at) - time(right.at));
    if (!usable.length || !group.concepts.length) return [];

    const primary = new Set(group.concepts);
    const passedIndex = usable.findIndex(item => item.status === 'PASSED');
    const passed = passedIndex >= 0;
    const counted = passed ? usable.slice(0, passedIndex + 1) : usable;
    const lastAt = counted[counted.length - 1].at;
    // Kỹ năng phụ chỉ có khi bài đã đạt (lời giải đạt mới được phân tích).
    const declared = new Set(passed ? (group.declaredSkills || []).filter(skill => context.validSkills.has(skill) && !primary.has(skill)) : []);
    const used = new Set(passed ? (group.usedSkills || []).filter(skill => context.validSkills.has(skill) && !primary.has(skill) && !declared.has(skill)) : []);

    let primaryPenalty = 0;
    let best = 0;
    const usedPenalty = new Map<string, number>();
    for (const attempt of counted) {
        if (attempt.status === 'PASSED') break;
        const penalty = failurePenalty(attempt.errorType);
        const routed = routeFailure(attempt, primary, declared, used, context.errorMappings);
        if (routed.length) {
            routed.forEach(skill => usedPenalty.set(skill, (usedPenalty.get(skill) || 0) + penalty));
        } else {
            primaryPenalty += penalty;
        }
        const total = Number(attempt.testsTotal);
        const ok = Number(attempt.testsPassed);
        if (Number.isFinite(total) && total > 0 && Number.isFinite(ok)) best = Math.max(best, Math.min(1, Math.max(0, ok / total)));
    }

    const primaryPass = 1 - Math.min(MAX_PENALTY, primaryPenalty);
    const primaryScore = round4(passed ? primaryPass : UNSOLVED_CAP * best * primaryPass);
    const base = { counted: counted.length, failedBeforePass: counted.length - (passed ? 1 : 0), passed, lastAt, difficulty: group.difficulty, source: group.source };
    const items: RoleItem[] = [...primary].map(skill => ({ ...base, skill, role: 'PRIMARY', score: primaryScore }));
    if (!passed) return items;

    const sideScore = (skill: string) => round4(1 - Math.min(MAX_PENALTY, usedPenalty.get(skill) || 0));
    for (const skill of declared) items.push({ ...base, skill, role: 'DECLARED', score: sideScore(skill) });
    for (const skill of used) items.push({ ...base, skill, role: 'USED', score: sideScore(skill) });
    const prerequisites = new Set([...primary].flatMap(skill => context.prerequisites(skill)));
    for (const skill of prerequisites) {
        if (primary.has(skill) || declared.has(skill) || used.has(skill) || !context.validSkills.has(skill)) continue;
        items.push({ ...base, skill, role: 'PREREQ', score: primaryScore });
    }
    return items;
}

/** Cộng dồn các vai trò của một kỹ năng theo mô hình Beta. */
export function aggregateSkillV6(items: RoleItem[]): EvidenceProfileV6 | null {
    if (!items.length) return null;
    let alphaEvidence = 0;
    let betaEvidence = 0;
    let weight = 0;
    let attempts = 0;
    let passed = 0;
    let failed = 0;
    let itemsPrimary = 0;
    let itemsUsed = 0;
    let itemsDeclared = 0;
    let itemsPassed = 0;
    let prereqCredits = 0;
    let lastAt: Date | string | null = null;
    const sources = new Set<RoleItem['source']>();
    for (const item of items) {
        const w = difficultyWeight(item.difficulty) * roleWeight(item.role, item.skill);
        if (item.role === 'PREREQ') {
            // Chỉ cộng: hiểu tiên quyết được suy ra từ bài đạt, không bao giờ kéo điểm xuống.
            alphaEvidence += w * item.score;
            weight += w * item.score;
            prereqCredits += 1;
        } else {
            alphaEvidence += w * item.score;
            betaEvidence += w * (1 - item.score);
            weight += w;
            if (item.role === 'PRIMARY') {
                itemsPrimary += 1;
                attempts += item.counted;
                passed += item.passed ? 1 : 0;
                failed += item.failedBeforePass;
            } else if (item.role === 'DECLARED') {
                itemsDeclared += 1;
            } else {
                itemsUsed += 1;
            }
            itemsPassed += item.passed ? 1 : 0;
        }
        sources.add(item.source);
        if (lastAt === null || time(item.lastAt) > time(lastAt)) lastAt = item.lastAt;
    }
    const alpha = 1 + alphaEvidence;
    const beta = 1 + betaEvidence;
    const mastery = round4(alpha / (alpha + beta));
    const itemCount = itemsPrimary + itemsDeclared + itemsUsed;
    return {
        mastery,
        confidence: round4(1 - Math.exp(-weight / 3)),
        attempts,
        passed,
        failed,
        evidence_weight: round4(weight),
        passed_evidence: round4(alphaEvidence),
        failed_evidence: round4(betaEvidence),
        source: sources.size > 1 ? 'MIXED_VERIFIED' : [...sources][0],
        last_assessed_at: lastAt,
        items: itemCount,
        items_passed: itemsPassed,
        items_primary: itemsPrimary,
        items_used: itemsUsed,
        items_declared: itemsDeclared,
        prereq_credits: prereqCredits,
        level: levelOfV6(mastery, itemCount, itemsPrimary, round4(weight)),
    };
}

/** Chấm mọi bài rồi gom theo kỹ năng. `items` là số bài có ít nhất một lượt được tính. */
export function evidenceFromGroupsV6(groups: Iterable<ExerciseGroupV6>, context: PolicyContextV6) {
    const bySkill = new Map<string, RoleItem[]>();
    let items = 0;
    for (const group of groups) {
        const scored = scoreExerciseRoles(group, context);
        if (!scored.length) continue;
        items += 1;
        for (const item of scored) {
            const list = bySkill.get(item.skill) ?? [];
            list.push(item);
            bySkill.set(item.skill, list);
        }
    }
    const evidence: Record<string, EvidenceProfileV6> = {};
    for (const [skill, list] of bySkill) {
        const profile = aggregateSkillV6(list);
        if (profile) evidence[skill] = profile;
    }
    return { evidence, items };
}
