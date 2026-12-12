/**
 * Kỹ năng do người soạn gắn cho từng bài (spec chấm kỹ năng pha C, C1).
 * SQL thô để chạy được khi DB production chưa áp migration 20261211120000_item_skill_tags:
 * khi bảng chưa có, đọc trả về rỗng và ghi báo lỗi rõ ràng.
 */
import { prisma } from '../../infrastructure/database/prisma';

export type ItemType = 'COURSE_EXERCISE' | 'PRACTICE_PROBLEM';
export const ITEM_TYPES: ItemType[] = ['COURSE_EXERCISE', 'PRACTICE_PROBLEM'];

export interface ItemSkills {
    primary: string[];
    secondary: string[];
}

export const ITEM_TAGS_MIGRATION = '20261211120000_item_skill_tags';
export const TEST_CASE_TAGS_MIGRATION = '20261211150000_test_case_skill_tags';

export class SkillTagStorageMissing extends Error {
    constructor(table = 'item_skill_tags', migration = ITEM_TAGS_MIGRATION) {
        super(`Bảng ${table} chưa có trên DB này: cần áp migration ${migration}.`);
    }
}

/** Bảng chưa tạo: Postgres 42P01, qua Prisma raw thường là P2010 kèm mã đó trong thông điệp. */
export function isMissingTable(error: any): boolean {
    const text = `${error?.code ?? ''} ${error?.meta?.code ?? ''} ${error?.message ?? ''}`;
    return /42P01|P2021|skill_tags" does not exist|relation "(item|test_case)_skill_tags"/.test(text);
}

const normalizeLanguage = (language: string) => String(language || 'PYTHON').toUpperCase();

/** Khoá trong Map nhãn: hai loại bài nằm ở hai bảng nên phải kèm loại bài. */
export const tagKey = (itemType: ItemType, itemId: string) => `${itemType}:${itemId}`;

/**
 * Nhãn kỹ năng của các bài theo loại và ngôn ngữ, khoá bằng tagKey(loại, id). `available = false` khi bảng chưa có.
 * Bỏ qua `itemIds` để lấy mọi bài của loại đó.
 */
export async function getItemSkillTags(itemType: ItemType | null, language: string, itemIds?: string[]):
    Promise<{ available: boolean; tags: Map<string, ItemSkills & { itemType: ItemType }> }> {
    const tags = new Map<string, ItemSkills & { itemType: ItemType }>();
    if (itemIds && !itemIds.length) return { available: true, tags };
    const params: unknown[] = [normalizeLanguage(language)];
    let query = 'SELECT item_type, item_id::text AS item_id, skill_id, role FROM item_skill_tags WHERE language = $1';
    if (itemType) {
        params.push(itemType);
        query += ` AND item_type = $${params.length}`;
    }
    if (itemIds) {
        params.push(itemIds);
        query += ` AND item_id = ANY($${params.length}::uuid[])`;
    }
    query += ' ORDER BY item_type, item_id, role, skill_id';
    let rows: { item_type: ItemType; item_id: string; skill_id: string; role: string }[];
    try {
        rows = await prisma.$queryRawUnsafe(query, ...params);
    } catch (error) {
        if (isMissingTable(error)) return { available: false, tags };
        throw error;
    }
    for (const row of rows) {
        const key = tagKey(row.item_type, row.item_id);
        const entry = tags.get(key) ?? { itemType: row.item_type, primary: [], secondary: [] };
        (row.role === 'PRIMARY' ? entry.primary : entry.secondary).push(row.skill_id);
        tags.set(key, entry);
    }
    return { available: true, tags };
}

/** Kiểm tra và chuẩn hoá nhãn trước khi ghi. Trả thông điệp lỗi hoặc null. */
export function validateItemSkills(input: { primary?: unknown; secondary?: unknown }, validSkills: Set<string>): { value: ItemSkills } | { error: string } {
    const list = (value: unknown, field: string) => {
        if (value === undefined || value === null) return [];
        if (!Array.isArray(value) || value.some(item => typeof item !== 'string')) throw new Error(`${field} phải là danh sách mã kỹ năng`);
        return [...new Set(value.map(item => String(item).trim()).filter(Boolean))];
    };
    try {
        const primary = list(input.primary, 'primary');
        const secondary = list(input.secondary, 'secondary').filter(skill => !primary.includes(skill));
        const unknown = [...primary, ...secondary].filter(skill => !validSkills.has(skill));
        if (unknown.length) return { error: `Kỹ năng không có trong đồ thị: ${unknown.join(', ')}` };
        if (!primary.length && secondary.length) return { error: 'Cần ít nhất một kỹ năng chính khi có kỹ năng phụ' };
        if (primary.length > 3) return { error: 'Tối đa 3 kỹ năng chính' };
        if (secondary.length > 8) return { error: 'Tối đa 8 kỹ năng phụ' };
        return { value: { primary, secondary } };
    } catch (error) {
        return { error: (error as Error).message };
    }
}

/** Thay toàn bộ nhãn của một bài (rỗng cả hai = xoá nhãn, quay về mapping theo đồ thị). */
export async function setItemSkillTags(itemType: ItemType, itemId: string, language: string, skills: ItemSkills, updatedBy: string | null) {
    const lang = normalizeLanguage(language);
    try {
        await prisma.$transaction(async tx => {
            await tx.$executeRawUnsafe(
                'DELETE FROM item_skill_tags WHERE item_type = $1 AND item_id = $2::uuid AND language = $3',
                itemType, itemId, lang,
            );
            const rows = [
                ...skills.primary.map(skill => [skill, 'PRIMARY']),
                ...skills.secondary.map(skill => [skill, 'SECONDARY']),
            ];
            for (const [skill, role] of rows) {
                await tx.$executeRawUnsafe(
                    'INSERT INTO item_skill_tags (item_type, item_id, language, skill_id, role, updated_by) VALUES ($1, $2::uuid, $3, $4, $5, $6::uuid)',
                    itemType, itemId, lang, skill, role, updatedBy,
                );
            }
        });
    } catch (error) {
        if (isMissingTable(error)) throw new SkillTagStorageMissing();
        throw error;
    }
}

/** Xoá nhãn khi xoá bài (bảng không có khoá ngoại vì hai loại bài nằm ở hai bảng). */
export async function deleteItemSkillTags(itemType: ItemType, itemId: string) {
    try {
        await prisma.$executeRawUnsafe('DELETE FROM item_skill_tags WHERE item_type = $1 AND item_id = $2::uuid', itemType, itemId);
    } catch (error) {
        if (!isMissingTable(error)) throw error;
    }
}

// ============ Nhãn kỹ năng của test case (spec pha C, C3) ============
// test_case_id là id trong test_cases / practice_test_cases, hoặc "<exerciseId>:extra:<n>" cho test bổ sung.

/** Số kỹ năng tối đa của một test case. */
export const MAX_TEST_CASE_SKILLS = 3;

/** Nhãn kỹ năng theo test case. Bỏ qua `testCaseIds` để lấy hết (bảng nhỏ). `available = false` khi bảng chưa có. */
export async function getTestCaseSkillTags(testCaseIds?: string[]): Promise<{ available: boolean; tags: Map<string, string[]> }> {
    const tags = new Map<string, string[]>();
    if (testCaseIds && !testCaseIds.length) return { available: true, tags };
    let rows: { test_case_id: string; skill_id: string }[];
    try {
        rows = testCaseIds
            ? await prisma.$queryRawUnsafe('SELECT test_case_id, skill_id FROM test_case_skill_tags WHERE test_case_id = ANY($1::text[]) ORDER BY test_case_id, skill_id', testCaseIds)
            : await prisma.$queryRawUnsafe('SELECT test_case_id, skill_id FROM test_case_skill_tags ORDER BY test_case_id, skill_id');
    } catch (error) {
        if (isMissingTable(error)) return { available: false, tags };
        throw error;
    }
    for (const row of rows) tags.set(row.test_case_id, [...(tags.get(row.test_case_id) || []), row.skill_id]);
    return { available: true, tags };
}

/** Thay toàn bộ nhãn của một test case (rỗng = xoá). */
export async function setTestCaseSkillTags(testCaseId: string, skills: string[], updatedBy: string | null) {
    try {
        await prisma.$transaction(async tx => {
            await tx.$executeRawUnsafe('DELETE FROM test_case_skill_tags WHERE test_case_id = $1', testCaseId);
            for (const skill of skills) {
                await tx.$executeRawUnsafe(
                    'INSERT INTO test_case_skill_tags (test_case_id, skill_id, updated_by) VALUES ($1, $2, $3::uuid)',
                    testCaseId, skill, updatedBy,
                );
            }
        });
    } catch (error) {
        if (isMissingTable(error)) throw new SkillTagStorageMissing('test_case_skill_tags', TEST_CASE_TAGS_MIGRATION);
        throw error;
    }
}

/** Xoá nhãn khi xoá test case hoặc cả bài (không có khoá ngoại). */
export async function deleteTestCaseSkillTags(testCaseIds: string[]) {
    if (!testCaseIds.length) return;
    try {
        await prisma.$executeRawUnsafe('DELETE FROM test_case_skill_tags WHERE test_case_id = ANY($1::text[])', testCaseIds);
    } catch (error) {
        if (!isMissingTable(error)) throw error;
    }
}
