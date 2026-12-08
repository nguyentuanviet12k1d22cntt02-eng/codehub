import { DEVELOPING_FROM, MASTERED_FROM, type MasteryProfile, type SkillGraph } from './types';

/** Ghép đồ thị kỹ năng với bằng chứng của học viên. */
export function summarizeKnowledge(graph: SkillGraph, profile: MasteryProfile | undefined) {
    const evidence = profile?.evidence ?? {};
    const skills = graph.skills.map(skill => ({
        ...skill,
        evidence: evidence[skill.id] ?? null,
        mastery: evidence[skill.id]?.mastery ?? null,
    }));
    const observed = skills.filter(skill => skill.mastery !== null);
    const mastered = observed.filter(skill => (skill.mastery ?? 0) >= MASTERED_FROM).length;
    const developing = observed.filter(skill => (skill.mastery ?? 0) >= DEVELOPING_FROM && (skill.mastery ?? 0) < MASTERED_FROM).length;
    const modules = graph.modules.map(module => {
        const inModule = skills.filter(skill => skill.module_id === module.id);
        const seen = inModule.filter(skill => skill.mastery !== null);
        return {
            id: module.id,
            name: module.name,
            total: inModule.length,
            observed: seen.length,
            average: seen.length ? seen.reduce((sum, skill) => sum + (skill.mastery ?? 0), 0) / seen.length : null,
        };
    });
    return {
        skills,
        modules,
        mastered,
        developing,
        needsSupport: observed.length - mastered - developing,
        unobserved: skills.length - observed.length,
        averageConfidence: observed.length
            ? observed.reduce((sum, skill) => sum + (skill.evidence?.confidence ?? 0), 0) / observed.length
            : null,
    };
}

export type KnowledgeSummary = ReturnType<typeof summarizeKnowledge>;
