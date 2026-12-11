import { useCallback, useEffect, useState } from 'react';
import { adminApi, type ItemType } from '../../services/adminApi';
import { graphLanguage, isSavedTestCaseId } from './skillLanguage';

export interface TestCaseSkills {
    /** null khi chưa tải xong, lỗi tải, hoặc ngôn ngữ chưa có đồ thị. */
    skills: { id: string; name: string }[] | null;
    tags: Record<string, string[]>;
    /** false: DB chưa áp migration test_case_skill_tags. */
    available: boolean;
    failed: boolean;
    language: string | null;
    save: (testCaseId: string, skills: string[]) => Promise<void>;
}

/**
 * Nhãn kỹ năng của các test case trong một bài (spec chấm kỹ năng pha C, C3): bài trong khoá (Lesson Studio)
 * hoặc bài luyện tập (Kho bài tập). Tải danh sách kỹ năng của đồ thị và nhãn của mọi test đã lưu trong một lượt;
 * lưu từng test ngay khi đổi.
 */
export function useTestCaseSkills(itemType: ItemType, itemId: string | undefined, testCaseIds: (string | undefined)[], lessonLanguage: string): TestCaseSkills {
    const language = graphLanguage(lessonLanguage);
    const ids = testCaseIds.filter(isSavedTestCaseId);
    const idsKey = ids.join(',');
    const [state, setState] = useState<{ key: string; skills: TestCaseSkills['skills']; tags: Record<string, string[]>; available: boolean; failed: boolean }>(
        { key: '', skills: null, tags: {}, available: true, failed: false });
    const requestKey = `${itemType}|${itemId}|${language}|${idsKey}`;

    useEffect(() => {
        if (!itemId || !isSavedTestCaseId(itemId) || !language || !idsKey) return;
        let active = true;
        Promise.all([
            adminApi.getItemSkills(itemType, language, [itemId]),
            adminApi.getTestCaseSkills(idsKey.split(',')),
        ]).then(([listing, testTags]) => {
            if (active) setState({ key: requestKey, skills: listing.skills, tags: testTags.tags, available: testTags.available, failed: false });
        }).catch(() => {
            if (active) setState({ key: requestKey, skills: null, tags: {}, available: true, failed: true });
        });
        return () => { active = false; };
    }, [itemType, itemId, language, idsKey, requestKey]);

    const save = useCallback(async (testCaseId: string, skills: string[]) => {
        if (!language) return;
        const saved = await adminApi.updateTestCaseSkills(testCaseId, language, skills);
        setState(current => ({ ...current, tags: { ...current.tags, [testCaseId]: saved.skills } }));
    }, [language]);

    const current = state.key === requestKey;
    return {
        skills: current ? state.skills : null,
        tags: current ? state.tags : {},
        available: current ? state.available : true,
        failed: current && state.failed,
        language,
        save,
    };
}
