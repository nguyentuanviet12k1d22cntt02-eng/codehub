import type { BlockType, LessonBlock } from './types';

// Vietnamese names of the block types, shared by the block cards, the structure bar and the settings panel
export const BLOCK_LABELS: Record<BlockType, string> = {
    heading: 'Tiêu đề',
    paragraph: 'Đoạn văn',
    list: 'Danh sách',
    callout: 'Lưu ý',
    note: 'Ghi chú',
    divider: 'Đường phân cách',
    code: 'Khối mã',
    output: 'Kết quả (Output)',
    sql_output: 'Kết quả SQL',
    explanation: 'Giải thích',
    exercise: 'Bài tập (Exercise)',
    quiz: 'Trắc nghiệm',
    theory: 'Lý thuyết',
    table: 'Bảng (Table)',
    erd: 'Sơ đồ ERD',
    image: 'Hình ảnh',
    video: 'Video',
    iframe: 'Iframe nhúng'
};

const BLOCK_ICONS: Partial<Record<BlockType, string>> = {
    heading: 'H',
    paragraph: '¶',
    list: '•',
    code: '</>',
    output: '▶',
    sql_output: '▶',
    table: '▦',
    explanation: '💡',
    callout: '💡',
    note: '📝',
    exercise: '✎',
    quiz: '?',
    image: '🖼',
    video: '▶',
    divider: '—'
};

/** Short name of a block for lists such as the structure bar: "H2 Tiêu đề", "Khối mã (Python)"... */
export const blockDisplayName = (block: Pick<LessonBlock, 'type' | 'headingLevel' | 'language'>): string => {
    const label = BLOCK_LABELS[block.type] || block.type;
    if (block.type === 'heading') return `${block.headingLevel || 'H2'} ${label}`;
    if (block.type === 'code') return `${label} (${block.language || 'Python'})`;
    return label;
};

export const blockIcon = (type: BlockType): string => BLOCK_ICONS[type] || '▢';

/** Fold Vietnamese diacritics and case, so a search for "bang" finds "Bảng" */
export const foldForSearch = (text: string): string =>
    (text || '')
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .replace(/đ/g, 'd')
        .replace(/Đ/g, 'D')
        .toLowerCase();
