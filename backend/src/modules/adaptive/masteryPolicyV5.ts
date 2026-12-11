/**
 * evidence_policy_v5 — chấm mức nắm vững kỹ năng theo từng BÀI, không theo từng lượt nộp.
 * Spec: .agent/specs/skill-mastery-scoring-phase-a-2026-12-11.md
 *
 * Hàm thuần, không đụng DB:
 *   scoreExercise  gộp mọi lượt nộp của một bài thành một điểm bài s ∈ [0, 1]
 *   aggregateSkill cộng dồn các điểm bài của một kỹ năng theo mô hình Beta (hũ đạt / hũ chưa đạt)
 */

export type MasteryPolicyVersion = 'v4' | 'v5' | 'v6';
export type EvidenceSource = 'COURSE_SANDBOX' | 'ADAPTIVE_SANDBOX' | 'MIXED_VERIFIED';
export type MasteryLevel = 'MASTERED' | 'DEVELOPING' | 'NEEDS_SUPPORT';
export type LearnerProfile = 'NEW' | 'STRUGGLING' | 'AVERAGE' | 'EXCELLENT';

export const MASTERED_FROM = .75;
export const DEVELOPING_FROM = .5;
/** "Đã vững" cần bằng chứng từ ít nhất chừng này bài khác nhau. */
export const MASTERED_MIN_ITEMS = 3;

/** Lỗi cú pháp/biên dịch là lỗi gõ, phạt nhẹ hơn lỗi logic. */
const LIGHT_PENALTY = .05;
const DEFAULT_PENALTY = .1;
/** Đạt sau rất nhiều lần sai còn 0,3 điểm: đủ thấp để học viên chật vật trên nhiều bài hiện "Cần hỗ trợ". */
const MAX_PENALTY = .7;
const LIGHT_ERRORS = new Set(['SYNTAX_ERROR', 'COMPILE_ERROR']);
/** Bài chưa từng đạt: nửa điểm theo tỉ lệ test đạt tốt nhất, nhân với hệ số phạt của các lượt sai. */
const UNSOLVED_CAP = .5;
const DIFFICULTY_WEIGHT: Record<string, number> = { EASY: .8, MEDIUM: 1, HARD: 1.2, CHALLENGE: 1.4 };

export interface Attempt {
    status: string;
    errorType?: string | null;
    testsPassed?: number | null;
    testsTotal?: number | null;
    at: Date | string;
}

export interface ExerciseScore {
    score: number;
    /** Lượt được tính: tới và gồm lần đạt đầu tiên. */
    counted: number;
    failedBeforePass: number;
    passed: boolean;
    lastAt: Date | string;
}

export interface ScoredItem extends ExerciseScore {
    difficulty: string;
    source: 'COURSE_SANDBOX' | 'ADAPTIVE_SANDBOX';
}

export interface EvidenceProfileV5 {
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
    level: MasteryLevel;
}

const round4 = (value: number) => Math.round(value * 10000) / 10000;
const time = (value: Date | string) => new Date(value).getTime();

export function masteryPolicyVersion(value: string | undefined = process.env.MASTERY_POLICY_VERSION): MasteryPolicyVersion {
    const normalized = String(value || '').trim().toLowerCase();
    return normalized === 'v5' || normalized === 'v6' ? normalized : 'v4';
}

export function difficultyWeight(difficulty: string | null | undefined): number {
    return DIFFICULTY_WEIGHT[String(difficulty || 'MEDIUM').toUpperCase()] ?? 1;
}

export function failurePenalty(errorType: string | null | undefined): number {
    return LIGHT_ERRORS.has(String(errorType || '')) ? LIGHT_PENALTY : DEFAULT_PENALTY;
}

/** Gộp các lượt nộp của một bài. Trả null khi không có lượt nào đủ điều kiện tính. */
export function scoreExercise(attempts: Attempt[]): ExerciseScore | null {
    const usable = attempts
        .filter(item => (item.status === 'PASSED' || item.status === 'FAILED') && item.errorType !== 'INFRA_ERROR')
        .sort((left, right) => time(left.at) - time(right.at));
    if (!usable.length) return null;

    let penalty = 0;
    let best = 0;
    let counted = 0;
    let failedBeforePass = 0;
    let passed = false;
    let lastAt = usable[0].at;
    for (const attempt of usable) {
        counted += 1;
        lastAt = attempt.at;
        if (attempt.status === 'PASSED') {
            passed = true;
            break;
        }
        failedBeforePass += 1;
        penalty += failurePenalty(attempt.errorType);
        const total = Number(attempt.testsTotal);
        const ok = Number(attempt.testsPassed);
        if (Number.isFinite(total) && total > 0 && Number.isFinite(ok)) {
            best = Math.max(best, Math.min(1, Math.max(0, ok / total)));
        }
    }
    // Chưa đạt luôn thấp hơn điểm sẽ có nếu đạt ngay lượt sau, nên bỏ cuộc không bao giờ lợi hơn làm tiếp.
    const passScore = 1 - Math.min(MAX_PENALTY, penalty);
    const score = passed ? passScore : UNSOLVED_CAP * best * passScore;
    return { score: round4(score), counted, failedBeforePass, passed, lastAt };
}

export function levelOf(mastery: number, items: number): MasteryLevel {
    if (mastery >= MASTERED_FROM && items >= MASTERED_MIN_ITEMS) return 'MASTERED';
    return mastery >= DEVELOPING_FROM ? 'DEVELOPING' : 'NEEDS_SUPPORT';
}

/** Cộng dồn các bài của một kỹ năng: α = 1 + Σ w·s, β = 1 + Σ w·(1 − s), mastery = α / (α + β). */
export function aggregateSkill(items: ScoredItem[]): EvidenceProfileV5 | null {
    if (!items.length) return null;
    let passedEvidence = 0;
    let failedEvidence = 0;
    let weight = 0;
    let attempts = 0;
    let passed = 0;
    let failed = 0;
    let itemsPassed = 0;
    let lastAt: Date | string | null = null;
    const sources = new Set(items.map(item => item.source));
    for (const item of items) {
        const w = difficultyWeight(item.difficulty);
        weight += w;
        passedEvidence += w * item.score;
        failedEvidence += w * (1 - item.score);
        attempts += item.counted;
        passed += item.passed ? 1 : 0;
        failed += item.failedBeforePass;
        itemsPassed += item.passed ? 1 : 0;
        if (lastAt === null || time(item.lastAt) > time(lastAt)) lastAt = item.lastAt;
    }
    const alpha = 1 + passedEvidence;
    const beta = 1 + failedEvidence;
    const mastery = round4(alpha / (alpha + beta));
    return {
        mastery,
        confidence: round4(1 - Math.exp(-weight / 3)),
        attempts,
        passed,
        failed,
        evidence_weight: round4(weight),
        passed_evidence: round4(passedEvidence),
        failed_evidence: round4(failedEvidence),
        source: sources.size > 1 ? 'MIXED_VERIFIED' : items[0].source,
        last_assessed_at: lastAt,
        items: items.length,
        items_passed: itemsPassed,
        level: levelOf(mastery, items.length),
    };
}

/** Một bài (khoá học, luyện tập hoặc adaptive) cùng mọi lượt nộp của nó và các kỹ năng bài gắn với. */
export interface ExerciseGroup {
    concepts: string[];
    difficulty: string;
    source: 'COURSE_SANDBOX' | 'ADAPTIVE_SANDBOX';
    attempts: Attempt[];
}

/** Chấm từng bài rồi cộng dồn theo kỹ năng. `items` là số bài có ít nhất một lượt được tính. */
export function evidenceFromGroups(groups: Iterable<ExerciseGroup>): { evidence: Record<string, EvidenceProfileV5>; items: number } {
    const bySkill = new Map<string, ScoredItem[]>();
    let items = 0;
    for (const group of groups) {
        const scored = scoreExercise(group.attempts);
        if (!scored || !group.concepts.length) continue;
        items += 1;
        for (const concept of new Set(group.concepts)) {
            const list = bySkill.get(concept) ?? [];
            list.push({ ...scored, difficulty: group.difficulty, source: group.source });
            bySkill.set(concept, list);
        }
    }
    const evidence: Record<string, EvidenceProfileV5> = {};
    for (const [concept, list] of bySkill) {
        const profile = aggregateSkill(list);
        if (profile) evidence[concept] = profile;
    }
    return { evidence, items };
}

/** Nhãn hồ sơ theo mức nắm vững tổng thể (trung bình có trọng số W) và số bài. */
export function profileOf(overall: number | null, itemsTotal: number): LearnerProfile {
    if (overall === null) return 'NEW';
    if (overall >= MASTERED_FROM && itemsTotal >= 5) return 'EXCELLENT';
    if (overall < DEVELOPING_FROM && itemsTotal >= 3) return 'STRUGGLING';
    return 'AVERAGE';
}
