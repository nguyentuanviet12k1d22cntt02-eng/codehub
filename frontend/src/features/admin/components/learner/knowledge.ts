import { DEVELOPING_FROM, MASTERED_FROM, type MasteryEvidence, type MasteryProfile, type SkillGraph } from './types';

export type SkillLevel = 'NEEDS_SUPPORT' | 'DEVELOPING' | 'MASTERED' | 'INSUFFICIENT_DATA' | 'UNOBSERVED';

/** Mức độ do backend tính (v5: "Đã vững" cần ≥ 3 bài); backend cũ không gửi thì suy từ ngưỡng. */
export function skillLevel(evidence: MasteryEvidence | null): SkillLevel {
    if (!evidence) return 'UNOBSERVED';
    if (evidence.level) return evidence.level;
    return evidence.mastery >= MASTERED_FROM ? 'MASTERED' : evidence.mastery >= DEVELOPING_FROM ? 'DEVELOPING' : 'NEEDS_SUPPORT';
}

/** Ghép đồ thị kỹ năng với bằng chứng của học viên. */
export function summarizeKnowledge(graph: SkillGraph, profile: MasteryProfile | undefined) {
    const evidence = profile?.evidence ?? {};
    const skills = graph.skills.map(skill => ({
        ...skill,
        evidence: evidence[skill.id] ?? null,
        mastery: evidence[skill.id]?.mastery ?? null,
        level: skillLevel(evidence[skill.id] ?? null),
    }));
    const observed = skills.filter(skill => skill.mastery !== null);
    const mastered = observed.filter(skill => skill.level === 'MASTERED').length;
    const developing = observed.filter(skill => skill.level === 'DEVELOPING').length;
    const insufficient = observed.filter(skill => skill.level === 'INSUFFICIENT_DATA').length;
    const modules = graph.modules.map(module => {
        const inModule = skills.filter(skill => skill.module_id === module.id);
        const seen = inModule.filter(skill => skill.mastery !== null);
        // Kỹ năng chưa đủ dữ liệu không kéo điểm trung bình của chặng.
        const rated = seen.filter(skill => skill.level !== 'INSUFFICIENT_DATA');
        return {
            id: module.id,
            name: module.name,
            total: inModule.length,
            observed: seen.length,
            average: rated.length ? rated.reduce((sum, skill) => sum + (skill.mastery ?? 0), 0) / rated.length : null,
        };
    });
    return {
        skills,
        modules,
        mastered,
        developing,
        insufficient,
        needsSupport: observed.length - mastered - developing - insufficient,
        unobserved: skills.length - observed.length,
        averageConfidence: observed.length
            ? observed.reduce((sum, skill) => sum + (skill.evidence?.confidence ?? 0), 0) / observed.length
            : null,
    };
}

export type KnowledgeSummary = ReturnType<typeof summarizeKnowledge>;
