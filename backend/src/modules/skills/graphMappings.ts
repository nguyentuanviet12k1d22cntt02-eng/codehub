/** Kỹ năng mặc định của một bài lấy từ đồ thị kỹ năng (mapping theo bài học / theo slug bài luyện tập). */

export const mappedSkillIds = (value: unknown, validSkills: Set<string>): string[] => {
    const values = Array.isArray(value) ? value : value ? [value] : [];
    return values.map(String).filter(id => validSkills.has(id));
};

export const graphSkillIds = (graph: any): Set<string> => new Set<string>((graph?.skills || []).map((skill: any) => String(skill.id)));

/** Bài trong khoá: theo mã bài học (nhiều kỹ năng trước), rồi tên bài học, rồi mã bài học. */
export function exerciseGraphSkills(graph: any, lesson: { lessonId?: string | null; title?: string | null } | null | undefined, validSkills: Set<string>): string[] {
    const lessonCode = lesson?.lessonId || '';
    const lessonTitle = lesson?.title || '';
    return mappedSkillIds(
        graph?.multi_skill_lesson_mappings?.[lessonCode] || graph?.lesson_title_mappings?.[lessonTitle] || graph?.lesson_mappings?.[lessonCode],
        validSkills,
    );
}

/** Bài luyện tập: theo slug. */
export function problemGraphSkills(graph: any, slug: string, validSkills: Set<string>): string[] {
    return mappedSkillIds(graph?.practice_problem_mappings?.[slug], validSkills);
}
