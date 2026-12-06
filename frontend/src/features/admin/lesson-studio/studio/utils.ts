import type { BlockType, LessonBlock } from './types';

// ==========================================
// Languages
// ==========================================

export const SUPPORTED_LANGUAGES = ['Python', 'SQL', 'JavaScript', 'TypeScript', 'C++', 'Java', 'HTML', 'CSS', 'JSON', 'Bash', 'Text'];

const LANGUAGE_ALIASES: Record<string, string> = {
    '': 'Python',
    python: 'Python',
    py: 'Python',
    sql: 'SQL',
    tsql: 'SQL',
    js: 'JavaScript',
    javascript: 'JavaScript',
    ts: 'TypeScript',
    typescript: 'TypeScript',
    cpp: 'C++',
    'c++': 'C++',
    java: 'Java',
    html: 'HTML',
    css: 'CSS',
    json: 'JSON',
    bash: 'Bash',
    sh: 'Bash',
    shell: 'Bash',
    text: 'Text',
    txt: 'Text',
    plaintext: 'Text'
};

const LANGUAGE_FENCE_TAGS: Record<string, string> = {
    Python: 'python',
    SQL: 'sql',
    JavaScript: 'javascript',
    TypeScript: 'typescript',
    'C++': 'cpp',
    Java: 'java',
    HTML: 'html',
    CSS: 'css',
    JSON: 'json',
    Bash: 'bash',
    Text: 'text'
};

/** Display name for a fence tag; unknown tags are kept as written so they survive a save. */
export const languageFromFenceTag = (tag: string): string => {
    const key = (tag || '').trim();
    return LANGUAGE_ALIASES[key.toLowerCase()] ?? key;
};

const fenceInfoFor = (block: LessonBlock): string => {
    const language = block.language || 'Python';
    const original = block.fenceInfo;
    if (original !== undefined && languageFromFenceTag(original.split(/\s+/)[0] || '') === language) {
        return original;
    }
    return LANGUAGE_FENCE_TAGS[language] ?? language;
};

// ==========================================
// Default blocks
// ==========================================

export const createDefaultBlock = (type: BlockType, id: string): LessonBlock => {
    switch (type) {
        case 'heading':
            return {
                id,
                type: 'heading',
                headingLevel: 'H2',
                title: '1. Tiêu đề mục bài học',
                content: 'Nhập nội dung giải thích chi tiết cho mục này...'
            };
        case 'paragraph':
            return {
                id,
                type: 'paragraph',
                content: 'Nhập nội dung đoạn văn lý thuyết tại đây...'
            };
        case 'list':
            return {
                id,
                type: 'list',
                content: '* Mục danh sách thứ nhất\n* Mục danh sách thứ hai\n* Mục danh sách thứ ba'
            };
        case 'code':
            return {
                id,
                type: 'code',
                language: 'Python',
                showLineNumbers: true,
                allowCopy: true,
                theme: 'Dark',
                fontSize: '14px',
                content: '# Viết code minh họa tại đây\nprint("Hello, World!")'
            };
        case 'output':
        case 'table':
            return {
                id,
                type,
                title: type === 'table' ? 'Bảng dữ liệu' : 'Kết quả (Output)',
                tableHeaders: ['id', 'name', 'age'],
                tableRows: [
                    ['1', 'An', '20'],
                    ['2', 'Bình', '21']
                ],
                tableNote: 'Kết quả trả về 2 dòng.',
                content: ''
            };
        case 'sql_output':
            return {
                id,
                type: 'sql_output',
                title: 'Kết quả SQL',
                tableHeaders: ['id', 'student_name', 'score'],
                tableRows: [
                    ['101', 'Nguyễn Văn A', '9.5'],
                    ['102', 'Trần Thị B', '8.0']
                ],
                tableNote: 'Truy vấn trả về 2 dòng dữ liệu.',
                content: ''
            };
        case 'iframe':
            return {
                id,
                type: 'iframe',
                title: 'Iframe nhúng',
                content: '<iframe src="https://example.com" width="100%" height="300"></iframe>'
            };
        case 'explanation':
            return {
                id,
                type: 'explanation',
                title: 'Giải thích',
                calloutType: 'explanation',
                content: '* Ý 1: Điểm cốt lõi\n* Ý 2: Cú pháp cần nhớ\n* Ý 3: Mẹo thực hành'
            };
        case 'callout':
            return {
                id,
                type: 'callout',
                title: 'Lưu ý quan trọng',
                calloutType: 'warning',
                content: 'Đây là thông tin quan trọng cần chú ý khi thực hành.'
            };
        case 'note':
            return {
                id,
                type: 'note',
                title: 'Ghi chú thêm',
                calloutType: 'info',
                content: 'Ghi chú bổ sung kiến thức mở rộng.'
            };
        case 'exercise':
            return {
                id,
                type: 'exercise',
                title: 'Bài tập vận dụng',
                content: 'Mô tả yêu cầu bài tập cho học viên thực hành...',
                solutionCode: '# Lời giải mẫu\nprint("Xong")',
                isSolutionVisible: false
            };
        case 'quiz':
            return {
                id,
                type: 'quiz',
                title: 'Câu hỏi trắc nghiệm',
                content: 'Đâu là kiểu dữ liệu số nguyên trong Python?\n* [x] `int`\n* [ ] `float`\n* [ ] `str`\n* [ ] `bool`'
            };
        case 'theory':
            return {
                id,
                type: 'theory',
                title: 'Khái niệm lý thuyết',
                content: 'Phân tích lý thuyết và nguyên lý hoạt động chi tiết...'
            };
        case 'erd':
            return {
                id,
                type: 'erd',
                title: 'Sơ đồ quan hệ thực thể (ERD)',
                content: 'Mô tả quan hệ 1-N giữa bảng Students và Orders.'
            };
        case 'image':
            return {
                id,
                type: 'image',
                title: 'Hình ảnh minh họa',
                content: 'https://images.unsplash.com/photo-1526374965328-7f61d4dc18c5'
            };
        case 'video':
            return {
                id,
                type: 'video',
                title: 'Video bài giảng',
                content: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ'
            };
        case 'divider':
            return {
                id,
                type: 'divider',
                content: '---'
            };
        default:
            return {
                id,
                type,
                content: 'Nội dung khối mới...'
            };
    }
};

// ==========================================
// Studio metadata comments
// ==========================================
// What plain markdown cannot carry (block type, titles, block settings) is kept in an HTML comment
// right above the block: `<!-- studio: {...} -->`. Students never see comments. Blocks made of
// several markdown parts (heading with a description, exercise) are wrapped in
// `<!-- studio: {"type":...,"wrap":true} -->` ... `<!-- /studio -->` so they load back as one block.
// A bare `<!-- studio -->` only separates two paragraph blocks that would otherwise merge.

interface BlockMeta {
    type?: BlockType;
    wrap?: boolean;
    title?: string;
    theme?: 'Dark' | 'Light';
    fontSize?: string;
    htmlId?: string;
    internalNote?: string;
    showLineNumbers?: boolean;
    allowCopy?: boolean;
}

const META_LINE_RE = /^\s*<!--\s*studio(?::\s*(\{.*\}))?\s*-->\s*$/;
const META_END_RE = /^\s*<!--\s*\/studio\s*-->\s*$/;
const META_END = '<!-- /studio -->';

const SETTING_DEFAULTS = {
    theme: 'Dark',
    fontSize: '14px',
    htmlId: '',
    internalNote: '',
    showLineNumbers: true,
    allowCopy: true
} as const;

type SettingKey = keyof typeof SETTING_DEFAULTS;
const SETTING_KEYS = Object.keys(SETTING_DEFAULTS) as SettingKey[];
// Block and metadata objects viewed as a bag of settings, for copying settings between them by key
const settingsOf = (o: object) => o as Partial<Record<SettingKey, unknown>>;

const encodeMeta = (meta: BlockMeta): string => {
    const json = JSON.stringify(meta);
    // "--" may not appear inside an HTML comment; it can only occur inside JSON strings, so escape it there.
    return json === '{}' ? '<!-- studio -->' : `<!-- studio: ${json.replace(/--/g, '-\\u002d')} -->`;
};

const decodeMeta = (line: string): BlockMeta | null => {
    const match = META_LINE_RE.exec(line);
    if (!match) return null;
    if (!match[1]) return {};
    try {
        const parsed = JSON.parse(match[1]);
        return parsed && typeof parsed === 'object' ? parsed as BlockMeta : {};
    } catch {
        return {};
    }
};

const applyMeta = (block: LessonBlock, meta: BlockMeta) => {
    if (meta.type && meta.type !== block.type) {
        if (meta.type === 'video') {
            const link = /^\[(?:▶\s*)?([^\]]*)\]\((\S*)\)$/.exec(block.content.trim());
            if (link) {
                block.title = link[1];
                block.content = link[2];
            }
        }
        if (meta.type === 'image' && block.type !== 'image') {
            const image = /^!\[([^\]]*)\]\((\S*)\)$/.exec(block.content.trim());
            if (image) {
                block.title = image[1];
                block.content = image[2];
            }
        }
        block.type = meta.type;
    }
    if ('title' in meta) block.title = meta.title;
    for (const key of SETTING_KEYS) {
        if (key in meta) settingsOf(block)[key] = settingsOf(meta)[key];
    }
};

// ==========================================
// Markdown -> blocks
// ==========================================

export interface LessonFrame {
    /** Text before the first block (YAML frontmatter and blank lines), kept as loaded */
    prefix: string;
    /** Text after the last block, kept as loaded */
    suffix: string;
}

export interface ParsedLesson extends LessonFrame {
    blocks: LessonBlock[];
}

type EntryKind = 'para' | 'other';

interface Entry {
    block: LessonBlock;
    start: number;
    end: number;
    kind: EntryKind;
}

const isTableSeparator = (line: string): boolean => {
    const trimmed = line.trim();
    if (!trimmed.startsWith('|') || !trimmed.endsWith('|')) return false;
    const cols = splitTableRow(trimmed);
    return cols.length > 0 && cols.every(c => /^:?-+:?$/.test(c.trim()));
};

// Split "| a | b \| c |" into cells, honouring escaped pipes
const splitTableRow = (line: string): string[] => {
    let trimmed = line.trim();
    if (trimmed.startsWith('|')) trimmed = trimmed.substring(1);
    if (trimmed.endsWith('|') && !trimmed.endsWith('\\|')) trimmed = trimmed.substring(0, trimmed.length - 1);
    return trimmed.split(/(?<!\\)\|/);
};

const parseTableRow = (line: string): string[] =>
    splitTableRow(line).map(cell => cell.trim().replace(/\\\|/g, '|').replace(/<br\s*\/?>/gi, '\n'));

const parseTableAlignments = (line: string): ('left' | 'center' | 'right')[] =>
    splitTableRow(line).map(c => {
        const trimmed = c.trim();
        if (trimmed.startsWith(':') && trimmed.endsWith(':')) return 'center';
        if (trimmed.endsWith(':')) return 'right';
        return 'left';
    });

const CALLOUT_MARKERS: Record<string, NonNullable<LessonBlock['calloutType']>> = {
    NOTE: 'info',
    TIP: 'tip',
    WARNING: 'warning',
    IMPORTANT: 'important',
    CAUTION: 'caution'
};

const trimBlankLines = (text: string) => text.replace(/^(?:[ \t]*\r?\n)+/, '').replace(/\s+$/, '');

const headingLevelFor = (hashes: number): 'H1' | 'H2' | 'H3' => (hashes <= 1 ? 'H1' : hashes === 2 ? 'H2' : 'H3');

/** Parse the inside of a `<!-- studio: {"wrap":true} -->` ... `<!-- /studio -->` block */
const parseWrappedBlock = (meta: BlockMeta, inner: string[], id: string): LessonBlock => {
    const firstIdx = inner.findIndex(l => l.trim() !== '');
    const headingMatch = firstIdx >= 0 ? /^(#{1,6})\s+(.*)$/.exec(inner[firstIdx].trim()) : null;

    if (meta.type === 'exercise') {
        let rest = inner;
        let title = '';
        if (headingMatch) {
            title = headingMatch[2].trim();
            rest = inner.slice(firstIdx + 1);
        }
        const detailsIdx = rest.findIndex(l => l.includes('<details>'));
        const contentLines = detailsIdx >= 0 ? rest.slice(0, detailsIdx) : rest;
        let solutionCode = '';
        if (detailsIdx >= 0) {
            const solutionLines: string[] = [];
            let fence: string | null = null;
            for (const line of rest.slice(detailsIdx)) {
                const t = line.trim();
                if (fence) {
                    if (new RegExp(`^${fence[0] === '`' ? '`' : '~'}{${fence.length},}\\s*$`).test(t)) {
                        fence = null;
                        continue;
                    }
                    solutionLines.push(line);
                    continue;
                }
                const open = /^(`{3,}|~{3,})/.exec(t);
                if (open) fence = open[1];
            }
            solutionCode = solutionLines.join('\n');
        }
        const block: LessonBlock = {
            id,
            type: 'exercise',
            title,
            content: trimBlankLines(contentLines.join('\n')),
            solutionCode,
            isSolutionVisible: false
        };
        applyMeta(block, { ...meta, type: undefined, wrap: undefined });
        return block;
    }

    if (meta.type === 'heading' && headingMatch) {
        const block: LessonBlock = {
            id,
            type: 'heading',
            headingLevel: headingLevelFor(headingMatch[1].length),
            title: headingMatch[2].trim(),
            content: trimBlankLines(inner.slice(firstIdx + 1).join('\n'))
        };
        applyMeta(block, { ...meta, type: undefined, wrap: undefined });
        return block;
    }

    // Unknown wrapped type: parse the inside and keep its first block
    const innerBlocks = parseInternal(inner.join('\n'), '', false).entries.map(e => e.block);
    const block = innerBlocks[0] || { id, type: 'paragraph', content: inner.join('\n').trim() };
    block.id = id;
    applyMeta(block, { ...meta, wrap: undefined });
    return block;
};

const parseInternal = (markdown: string, lessonTitle: string, track: boolean) => {
    const source = markdown || '';
    const lines = source.split('\n');

    // YAML frontmatter: a leading "---" ... "---" block containing at least one "key: value" line
    let bodyStart = 0;
    let firstLine = 0;
    while (firstLine < lines.length && lines[firstLine].trim() === '') firstLine++;
    if (firstLine < lines.length && lines[firstLine].trim() === '---') {
        for (let j = firstLine + 1; j < lines.length; j++) {
            if (lines[j].trim() === '---') {
                const inner = lines.slice(firstLine + 1, j);
                if (inner.some(l => /^[A-Za-z_][\w-]*\s*:/.test(l.trim()))) bodyStart = j + 1;
                break;
            }
        }
    }

    const entries: Entry[] = [];
    let counter = 1;
    const nextId = () => `b-${counter++}`;
    let para: { start: number; end: number } | null = null;
    let pendingMeta: { meta: BlockMeta; line: number } | null = null;

    const push = (block: LessonBlock, start: number, end: number, kind: EntryKind = 'other') => {
        if (pendingMeta) {
            applyMeta(block, pendingMeta.meta);
            start = pendingMeta.line;
            pendingMeta = null;
        }
        entries.push({ block, start, end, kind });
    };

    const flushPara = () => {
        if (!para) return;
        const text = lines.slice(para.start, para.end + 1).join('\n').trim();
        const image = /^!\[([^\]]*)\]\((\S*)\)$/.exec(text);
        const block: LessonBlock = image
            ? { id: nextId(), type: 'image', title: image[1], content: image[2] }
            : { id: nextId(), type: 'paragraph', content: text };
        const { start, end } = para;
        para = null;
        push(block, start, end, 'para');
    };

    for (let i = bodyStart; i < lines.length; i++) {
        const line = lines[i];
        const trimmedLine = line.trim();

        // 0. STUDIO METADATA
        const meta = decodeMeta(line);
        if (meta) {
            flushPara();
            pendingMeta = null;
            if (meta.wrap) {
                let j = i + 1;
                while (j < lines.length && !META_END_RE.test(lines[j])) j++;
                const block = parseWrappedBlock(meta, lines.slice(i + 1, j), nextId());
                entries.push({ block, start: i, end: Math.min(j, lines.length - 1), kind: 'other' });
                i = j;
                continue;
            }
            pendingMeta = { meta, line: i };
            continue;
        }
        if (META_END_RE.test(line)) {
            flushPara();
            continue;
        }

        // 1. CODE BLOCK (```lang ... ```), closed by a fence of the same kind and at least the same length
        const fenceOpen = /^(`{3,}|~{3,})(.*)$/.exec(trimmedLine);
        if (fenceOpen && !(fenceOpen[1][0] === '`' && fenceOpen[2].includes('`'))) {
            flushPara();
            const fence = fenceOpen[1];
            const info = fenceOpen[2].trim();
            const closeRe = new RegExp(`^${fence[0] === '`' ? '`' : '~'}{${fence.length},}\\s*$`);
            const start = i;
            const codeLines: string[] = [];
            i++;
            while (i < lines.length && !closeRe.test(lines[i].trim())) {
                codeLines.push(lines[i]);
                i++;
            }
            push({
                id: nextId(),
                type: 'code',
                language: languageFromFenceTag(info.split(/\s+/)[0] || ''),
                fenceInfo: info,
                showLineNumbers: true,
                allowCopy: true,
                theme: 'Dark',
                fontSize: '14px',
                content: codeLines.join('\n')
            }, start, Math.min(i, lines.length - 1));
            continue;
        }

        // 2. EXERCISE WITH <details><summary>Xem đáp án</summary>
        if (trimmedLine.includes('<details>') && lines.slice(i).some(l => l.includes('Xem đáp án'))) {
            flushPara();
            const start = i;
            const exerciseLines: string[] = [];
            let solutionCode = '';
            let inSolutionCode = false;

            while (i < lines.length && !lines[i].includes('</details>')) {
                const cur = lines[i];
                if (cur.trim().startsWith('```')) {
                    inSolutionCode = !inSolutionCode;
                } else if (inSolutionCode) {
                    solutionCode += (solutionCode ? '\n' : '') + cur;
                } else if (!cur.includes('<details>') && !cur.includes('<summary>') && !cur.includes('</summary>')) {
                    exerciseLines.push(cur);
                }
                i++;
            }

            push({
                id: nextId(),
                type: 'exercise',
                title: 'Bài tập vận dụng',
                content: exerciseLines.join('\n').trim(),
                solutionCode: solutionCode.trim() || '# Lời giải mẫu',
                isSolutionVisible: false
            }, start, Math.min(i, lines.length - 1));
            continue;
        }

        // 3. MARKDOWN TABLE (| col1 | col2 |)
        if (trimmedLine.startsWith('|') && trimmedLine.endsWith('|') && i + 1 < lines.length && isTableSeparator(lines[i + 1])) {
            flushPara();
            const start = i;
            const headers = parseTableRow(trimmedLine);
            const alignments = parseTableAlignments(lines[i + 1]);
            i++; // skip separator line

            const rows: string[][] = [];
            while (i + 1 < lines.length && lines[i + 1].trim().startsWith('|') && lines[i + 1].trim().endsWith('|')) {
                i++;
                rows.push(parseTableRow(lines[i]));
            }

            // Optional note: an italic line right after the table, or after one blank line
            let tableNote = '';
            const isNoteLine = (l: string | undefined) => {
                const t = (l || '').trim();
                return t.length > 2 && t.startsWith('*') && t.endsWith('*') && !t.startsWith('**');
            };
            if (isNoteLine(lines[i + 1])) {
                i++;
                tableNote = lines[i].trim().replace(/^\*|\*$/g, '').trim();
            } else if ((lines[i + 1] || '').trim() === '' && isNoteLine(lines[i + 2]) && (lines[i + 3] || '').trim() === '') {
                i += 2;
                tableNote = lines[i].trim().replace(/^\*|\*$/g, '').trim();
            }

            push({
                id: nextId(),
                type: 'output',
                title: 'Kết quả (Output)',
                tableHeaders: headers,
                tableRows: rows.length > 0 ? rows : [headers.map(() => '')],
                tableNote: tableNote || undefined,
                tableAlignments: alignments,
                content: ''
            }, start, i);
            continue;
        }

        // 4. CALLOUT / EXPLANATION (> [!NOTE] or > ...)
        if (trimmedLine.startsWith('>')) {
            flushPara();
            const start = i;
            const calloutLines: string[] = [];
            let calloutTitle = 'Giải thích';
            let calloutType: NonNullable<LessonBlock['calloutType']> = 'explanation';
            let hasTitle = false;

            while (i < lines.length && (lines[i].trim().startsWith('>') || (lines[i].trim() === '' && i + 1 < lines.length && lines[i + 1].trim().startsWith('>')))) {
                if (lines[i].trim() === '') {
                    i++;
                    continue;
                }
                // Drop the ">" and one following space only, so nested list indentation survives
                const rawText = lines[i].replace(/^\s*>\s?/, '').replace(/\s+$/, '');
                const marker = /^\[!(\w+)\]\s*$/.exec(rawText.trim());
                if (marker && CALLOUT_MARKERS[marker[1].toUpperCase()] && calloutLines.length === 0) {
                    calloutType = CALLOUT_MARKERS[marker[1].toUpperCase()];
                } else if (rawText.trim().startsWith('**') && calloutLines.length === 0 && !hasTitle) {
                    const match = rawText.trim().match(/^\*\*([^*]+)\*\*(.*)/);
                    if (match) {
                        hasTitle = true;
                        calloutTitle = match[1].trim();
                        if (match[2].trim()) calloutLines.push(match[2].trim());
                    } else {
                        calloutLines.push(rawText);
                    }
                } else {
                    calloutLines.push(rawText);
                }
                i++;
            }
            i--; // step back since outer loop does i++

            push({
                id: nextId(),
                type: 'explanation',
                title: calloutTitle,
                calloutType,
                content: trimBlankLines(calloutLines.join('\n'))
            }, start, i);
            continue;
        }

        // 5. HEADINGS (# , ## , ### )
        const heading = /^(#{1,3})\s+(.*)$/.exec(trimmedLine);
        if (heading) {
            flushPara();
            push({
                id: nextId(),
                type: 'heading',
                headingLevel: headingLevelFor(heading[1].length),
                title: heading[2].trim(),
                content: ''
            }, i, i);
            continue;
        }

        // 6. DIVIDER (---, ***, ___)
        if (trimmedLine === '---' || trimmedLine === '***' || trimmedLine === '___') {
            flushPara();
            push({ id: nextId(), type: 'divider', content: '---' }, i, i);
            continue;
        }

        // 7. DEFAULT PARAGRAPH ACCUMULATION (paragraphs run across blank lines until another structure)
        if (trimmedLine !== '') {
            if (para) para.end = i;
            else para = { start: i, end: i };
        }
    }
    flushPara();

    // Frame: everything before the first block and after the last one, byte for byte
    let prefix = '';
    let suffix = '';
    if (entries.length > 0) {
        prefix = lines.slice(0, entries[0].start).map(l => `${l}\n`).join('');
        suffix = lines.slice(entries[entries.length - 1].end + 1).map(l => `\n${l}`).join('');
    } else if (source.trim()) {
        prefix = `${source.replace(/\s+$/, '')}\n\n`;
    }

    if (track) {
        entries.forEach((entry, idx) => {
            const prev = entries[idx - 1];
            entry.block.source = {
                raw: lines.slice(entry.start, entry.end + 1).join('\n'),
                serialized: serializeBlockChunk(entry.block),
                order: idx,
                gapBefore: prev ? `\n${lines.slice(prev.end + 1, entry.start).map(l => `${l}\n`).join('')}` : ''
            };
        });
    }

    if (entries.length === 0) {
        entries.push(
            {
                block: {
                    id: 'b-1',
                    type: 'heading',
                    headingLevel: 'H2',
                    title: lessonTitle || '1. Giới thiệu bài học',
                    content: 'Nhập nội dung giới thiệu bài học tại đây...'
                },
                start: 0,
                end: 0,
                kind: 'other'
            },
            {
                block: createDefaultBlock('code', 'b-2'),
                start: 0,
                end: 0,
                kind: 'other'
            }
        );
    }

    return { entries, prefix, suffix };
};

/** Parse lesson markdown into editor blocks plus the untouched text around them. */
export const parseLessonMarkdown = (markdown: string, lessonTitle: string): ParsedLesson => {
    const { entries, prefix, suffix } = parseInternal(markdown, lessonTitle, true);
    return { blocks: entries.map(e => e.block), prefix, suffix };
};

export const parseMarkdownToBlocks = (markdown: string, lessonTitle: string): LessonBlock[] =>
    parseLessonMarkdown(markdown, lessonTitle).blocks;

// ==========================================
// Blocks -> markdown
// ==========================================

const CALLOUT_MARKER_FOR: Partial<Record<NonNullable<LessonBlock['calloutType']>, string>> = {
    info: 'NOTE',
    tip: 'TIP',
    warning: 'WARNING',
    important: 'IMPORTANT',
    caution: 'CAUTION'
};

const fenceFor = (code: string) => {
    const longestRun = Math.max(0, ...(code.match(/`+/g) || []).map(run => run.length));
    return '`'.repeat(Math.max(3, longestRun + 1));
};

const tableCell = (cell: string) => (cell || '').replace(/\|/g, '\\|').replace(/\r?\n/g, '<br>');

/** Markdown for the block alone, without studio metadata */
const serializeBlockBody = (b: LessonBlock): string => {
    switch (b.type) {
        case 'heading': {
            const prefix = b.headingLevel === 'H1' ? '# ' : b.headingLevel === 'H3' ? '### ' : '## ';
            const content = (b.content || '').trim();
            return `${prefix}${b.title || ''}${content ? `\n\n${content}` : ''}`;
        }
        case 'code': {
            const fence = fenceFor(b.content || '');
            return `${fence}${fenceInfoFor(b)}\n${b.content || ''}\n${fence}`;
        }
        case 'callout':
        case 'explanation':
        case 'note': {
            const marker = CALLOUT_MARKER_FOR[b.calloutType || (b.type === 'callout' ? 'warning' : b.type === 'note' ? 'info' : 'explanation')];
            const lines = [
                ...(marker ? [`[!${marker}]`] : []),
                `**${b.title || 'Giải thích'}**`,
                ...(b.content || '').split('\n')
            ];
            return lines.map(l => (l.trim() ? `> ${l}` : '>')).join('\n');
        }
        case 'table':
        case 'output':
        case 'sql_output': {
            if (b.tableHeaders && b.tableHeaders.length > 0) {
                const headerLine = `| ${b.tableHeaders.map(tableCell).join(' | ')} |`;
                const alignments = b.tableAlignments || b.tableHeaders.map(() => 'left');
                const separatorLine = `| ${b.tableHeaders.map((_, idx) => {
                    const a = alignments[idx] || 'left';
                    if (a === 'center') return ':---:';
                    if (a === 'right') return '---:';
                    return ':---';
                }).join(' | ')} |`;
                const rowsLines = (b.tableRows && b.tableRows.length > 0)
                    ? b.tableRows.map(r => `| ${b.tableHeaders!.map((_, idx) => tableCell(r[idx] ?? '')).join(' | ')} |`).join('\n')
                    : `| ${b.tableHeaders.map(() => '').join(' | ')} |`;
                const noteText = b.tableNote ? `\n\n*${b.tableNote.replace(/\r?\n/g, ' ')}*` : '';
                return `${headerLine}\n${separatorLine}\n${rowsLines}${noteText}`;
            }
            return b.content || '';
        }
        case 'exercise': {
            const solution = b.solutionCode || '';
            const fence = fenceFor(solution);
            return `### ${b.title || 'Bài tập vận dụng'}\n${b.content || ''}${solution ? `\n\n<details><summary>Xem đáp án</summary>\n\n${fence}python\n${solution}\n${fence}\n</details>` : ''}`;
        }
        case 'divider':
            return '---';
        case 'image':
            return `![${(b.title || '').replace(/[[\]]/g, '')}](${(b.content || '').trim().replace(/\s/g, '%20')})`;
        case 'video':
            return `[▶ ${(b.title || 'Video bài giảng').replace(/[[\]]/g, '')}](${(b.content || '').trim().replace(/\s/g, '%20')})`;
        default:
            return b.content || '';
    }
};

const needsWrap = (b: LessonBlock) => b.type === 'exercise' || (b.type === 'heading' && Boolean((b.content || '').trim()));

const settingsMeta = (b: LessonBlock, inferred?: LessonBlock): BlockMeta => {
    const meta: BlockMeta = {};
    for (const key of SETTING_KEYS) {
        const current = settingsOf(b)[key] ?? SETTING_DEFAULTS[key];
        const parsed = (inferred ? settingsOf(inferred)[key] : undefined) ?? SETTING_DEFAULTS[key];
        if (current !== parsed) settingsOf(meta)[key] = current;
    }
    return meta;
};

/** Markdown for one block, with the studio metadata line it needs to load back identically */
const serializeBlockChunk = (b: LessonBlock): string => {
    const body = serializeBlockBody(b);
    if (needsWrap(b)) {
        const meta: BlockMeta = { type: b.type, wrap: true, ...settingsMeta(b) };
        if (b.type === 'exercise' && !b.title) meta.title = '';
        return `${encodeMeta(meta)}\n${body}\n${META_END}`;
    }
    const inferred = parseInternal(body, '', false).entries[0]?.block;
    const meta: BlockMeta = {};
    if (!inferred || inferred.type !== b.type) meta.type = b.type;
    if ((b.title ?? '') !== (inferred?.title ?? '')) meta.title = b.title ?? '';
    Object.assign(meta, settingsMeta(b, inferred));
    return Object.keys(meta).length > 0 ? `${encodeMeta(meta)}\n${body}` : body;
};

const countBlocks = (text: string) => parseInternal(text, '', false).entries.length;

/**
 * Serialize blocks back to lesson markdown. Blocks that were not edited are written exactly as they were
 * loaded, with their original spacing; the frontmatter and trailing text are kept as loaded.
 */
export const serializeLessonMarkdown = (blocks: LessonBlock[], frame: LessonFrame = { prefix: '', suffix: '' }): string => {
    let out = frame.prefix;
    let prevBlock: LessonBlock | null = null;
    let prevText = '';

    blocks.forEach((b, idx) => {
        const unchanged = Boolean(b.source) && serializeBlockChunk(b) === b.source!.serialized;
        let text = unchanged ? b.source!.raw : serializeBlockChunk(b);

        if (idx > 0) {
            const adjacent = prevBlock?.source && b.source && b.source.order === prevBlock.source.order + 1;
            const gap = adjacent ? b.source!.gapBefore : '\n\n';
            // Blocks that would merge on the next load (two paragraphs, two quotes...) get a separator
            if (!META_LINE_RE.test(text.split('\n')[0])
                && countBlocks(`${prevText}${gap}${text}`) < countBlocks(prevText) + countBlocks(text)) {
                text = `<!-- studio -->\n${text}`;
            }
            out += gap;
        }

        out += text;
        prevBlock = b;
        prevText = text;
    });

    return out + frame.suffix;
};

export const convertBlocksToMarkdown = (blocks: LessonBlock[], frame?: LessonFrame): string =>
    serializeLessonMarkdown(blocks, frame);
