/**
 * API admin gắn kỹ năng cho bài (spec chấm kỹ năng pha C, C1).
 *   GET  /api/admin/item-skills?itemType=PRACTICE_PROBLEM&language=PYTHON[&itemIds=id1,id2]
 *   PUT  /api/admin/items/:itemType/:itemId/skills         { language, primary: [], secondary: [] }   (chỉ ADMIN)
 *   POST /api/admin/items/:itemType/:itemId/skills/suggest { language }
 */
import type { Request, Response } from 'express';
import { prisma } from '../../infrastructure/database/prisma';
import { getStoredSkillGraph, normalizeGraphLanguage } from '../../infrastructure/data/skillGraphStore';
import { usedSkillsByPair } from '../adaptive/skillDetector';
import { exerciseGraphSkills, graphSkillIds, problemGraphSkills } from './graphMappings';
import {
    getItemSkillTags, ITEM_TYPES, setItemSkillTags, SkillTagStorageMissing, validateItemSkills, type ItemType,
} from './itemSkillTags';

/** Kỹ năng nền có ở gần như mọi lời giải: không gợi ý làm kỹ năng phụ (pha B mục 10–11). */
const NOT_SUGGESTED = new Set(['PY-BASICS-01', 'PY-BASICS-02', 'PY-BASICS-03']);
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const itemTypeOf = (value: unknown): ItemType | null =>
    ITEM_TYPES.includes(String(value).toUpperCase() as ItemType) ? String(value).toUpperCase() as ItemType : null;

const graphFor = (language: string) => getStoredSkillGraph(language)?.data ?? null;

const codeFor = (codes: unknown, language: string): string | null => {
    if (!codes || typeof codes !== 'object') return null;
    const map = codes as Record<string, unknown>;
    const value = map[language] ?? map[language.toLowerCase()];
    return typeof value === 'string' ? value : null;
};

async function loadItem(itemType: ItemType, itemId: string, language: string) {
    if (itemType === 'PRACTICE_PROBLEM') {
        const problem = await prisma.practiceProblem.findUnique({
            where: { id: itemId },
            select: { id: true, slug: true, title: true, starterCodes: true, solutionCodes: true },
        });
        if (!problem) return null;
        return {
            title: problem.title,
            graphSkills: (graph: any, valid: Set<string>) => problemGraphSkills(graph, problem.slug, valid),
            solution: codeFor(problem.solutionCodes, language),
            starter: codeFor(problem.starterCodes, language),
        };
    }
    const exercise = await prisma.codingExercise.findUnique({
        where: { id: itemId },
        select: { id: true, title: true, starterCode: true, solutionCode: true, lesson: { select: { lessonId: true, title: true } } },
    });
    if (!exercise) return null;
    return {
        title: exercise.title,
        graphSkills: (graph: any, valid: Set<string>) => exerciseGraphSkills(graph, exercise.lesson, valid),
        solution: exercise.solutionCode,
        starter: exercise.starterCode,
    };
}

/** Nhãn của mọi bài một loại, kèm kỹ năng mặc định từ đồ thị để admin thấy bài nào đang được tính. */
export const listItemSkills = async (req: Request, res: Response) => {
    const itemType = itemTypeOf(req.query.itemType);
    if (!itemType) return res.status(400).json({ message: 'itemType phải là COURSE_EXERCISE hoặc PRACTICE_PROBLEM' });
    const language = normalizeGraphLanguage(String(req.query.language || 'PYTHON'));
    const itemIds = req.query.itemIds === undefined ? undefined : String(req.query.itemIds).split(',').map(id => id.trim()).filter(Boolean);
    if (itemIds && (itemIds.length > 500 || itemIds.some(id => !UUID.test(id)))) return res.status(400).json({ message: 'itemIds không hợp lệ' });
    try {
        const graph = graphFor(language);
        const valid = graphSkillIds(graph);
        const { available, tags } = await getItemSkillTags(itemType, language, itemIds);
        const graphDefaults: Record<string, string[]> = {};
        const where = itemIds ? { id: { in: itemIds } } : {};
        if (itemType === 'PRACTICE_PROBLEM') {
            const problems = await prisma.practiceProblem.findMany({ where, select: { id: true, slug: true } });
            for (const problem of problems) {
                const skills = problemGraphSkills(graph, problem.slug, valid);
                if (skills.length) graphDefaults[problem.id] = skills;
            }
        } else {
            const exercises = await prisma.codingExercise.findMany({ where, select: { id: true, lesson: { select: { lessonId: true, title: true } } } });
            for (const exercise of exercises) {
                const skills = exerciseGraphSkills(graph, exercise.lesson, valid);
                if (skills.length) graphDefaults[exercise.id] = skills;
            }
        }
        res.json({
            language,
            available,
            tags: Object.fromEntries([...tags].map(([key, entry]) => [key.slice(itemType.length + 1), { primary: entry.primary, secondary: entry.secondary }])),
            graphDefaults,
            skills: (graph?.skills || []).map((skill: any) => ({ id: String(skill.id), name: String(skill.name || skill.concept_name || skill.id), module_id: skill.module_id ?? null })),
        });
    } catch (error) {
        console.error('[itemSkills] list', error);
        res.status(500).json({ message: 'Lỗi khi đọc kỹ năng của bài' });
    }
};

export const updateItemSkills = async (req: Request, res: Response) => {
    const itemType = itemTypeOf(req.params.itemType);
    const itemId = String(req.params.itemId || '');
    if (!itemType || !UUID.test(itemId)) return res.status(400).json({ message: 'Bài không hợp lệ' });
    const language = normalizeGraphLanguage(String(req.body?.language || 'PYTHON'));
    const graph = graphFor(language);
    if (!graph) return res.status(400).json({ message: `Chưa có đồ thị kỹ năng cho ${language}` });
    const checked = validateItemSkills(req.body || {}, graphSkillIds(graph));
    if ('error' in checked) return res.status(400).json({ message: checked.error });
    try {
        if (!(await loadItem(itemType, itemId, language))) return res.status(404).json({ message: 'Không tìm thấy bài' });
        await setItemSkillTags(itemType, itemId, language, checked.value, (req as any).user?.id ?? null);
        res.json({ itemType, itemId, language, ...checked.value });
    } catch (error) {
        if (error instanceof SkillTagStorageMissing) return res.status(503).json({ message: error.message });
        console.error('[itemSkills] update', error);
        res.status(500).json({ message: 'Lỗi khi lưu kỹ năng của bài' });
    }
};

/** Gợi ý để admin duyệt, không lưu gì. Chỉ Python có phát hiện từ lời giải mẫu. */
export const suggestItemSkills = async (req: Request, res: Response) => {
    const itemType = itemTypeOf(req.params.itemType);
    const itemId = String(req.params.itemId || '');
    if (!itemType || !UUID.test(itemId)) return res.status(400).json({ message: 'Bài không hợp lệ' });
    const language = normalizeGraphLanguage(String(req.body?.language || 'PYTHON'));
    try {
        const item = await loadItem(itemType, itemId, language);
        if (!item) return res.status(404).json({ message: 'Không tìm thấy bài' });
        const graph = graphFor(language);
        const valid = graphSkillIds(graph);
        const primary = item.graphSkills(graph, valid);
        let secondary: string[] = [];
        let note: string | null = null;
        if (language !== 'PYTHON') note = 'Chỉ gợi ý được kỹ năng phụ cho Python.';
        else if (!item.solution) note = 'Bài chưa có lời giải mẫu Python.';
        else {
            const [detected] = await usedSkillsByPair([{ code: item.solution, starter: item.starter }]);
            if (detected === null) note = 'Không phân tích được lời giải mẫu (lỗi cú pháp hoặc máy chủ không có Python).';
            secondary = (detected || []).filter(skill => valid.has(skill) && !primary.includes(skill) && !NOT_SUGGESTED.has(skill));
        }
        res.json({ itemType, itemId, language, primary, secondary, note });
    } catch (error) {
        console.error('[itemSkills] suggest', error);
        res.status(500).json({ message: 'Lỗi khi gợi ý kỹ năng' });
    }
};
