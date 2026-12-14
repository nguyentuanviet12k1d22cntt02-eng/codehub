/**
 * Bộ bài chẩn đoán soạn tay (diagnostic-bank-v1). Mỗi ngôn ngữ một tệp JSON trong
 * infrastructure/data/diagnosticBank; kết quả mong đợi của mọi test đã được tính bằng
 * cách chạy lời giải mẫu. Module này đổi một bài trong bộ sang đúng định dạng artifact
 * của kho (diagnostic_pool_items) để rút đề, chấm và gợi ý dùng chung một đường đi.
 */
import { createHash } from 'crypto';
import { readFileSync } from 'fs';
import path from 'path';
import type { PoolDifficulty, PoolItemInput } from './diagnosticPool';
import type { SupportedLanguage } from '../../shared/types/roadmapContracts';

export const BANK_VERSION = 'diagnostic-bank-v1';
/** generator_trace_id của bài trong bộ: `bank:<id bài>:<12 ký tự đầu của hash>`. */
export const BANK_TRACE_PREFIX = 'bank:';

export interface BankTest {
    input?: string; arguments?: unknown[]; callStyle?: 'spread' | 'single';
    expected: string; hidden: boolean; boundary: boolean;
}
export interface BankItem {
    id: string; skill: string; difficulty: PoolDifficulty; title: string;
    description: string; inputFormat: string; outputFormat: string;
    starter: string; solution: string; pitfall: string; hint: string;
    mode: 'stdio' | 'function'; entrypoint?: string;
    constraints: string[]; required: string[]; forbidden: string[];
    tests: BankTest[];
}
export interface DiagnosticBank { bankVersion: string; language: string; items: BankItem[] }

const BANK_FILES: Record<SupportedLanguage, string> = { PYTHON: 'python', JAVASCRIPT: 'javascript', CPP: 'cpp' };
const ARTIFACT_LANGUAGE: Record<SupportedLanguage, string> = { PYTHON: 'python', JAVASCRIPT: 'javascript', CPP: 'cpp' };
const STARS: Record<PoolDifficulty, number> = { EASY: 1, MEDIUM: 2, HARD: 3 };

export function bankPath(language: SupportedLanguage): string {
    return path.join(__dirname, '..', '..', 'infrastructure', 'data', 'diagnosticBank', `${BANK_FILES[language]}.json`);
}

export function loadDiagnosticBank(language: SupportedLanguage): DiagnosticBank {
    return JSON.parse(readFileSync(bankPath(language), 'utf8'));
}

/** Các lỗi cấu trúc của bộ bài; rỗng khi hợp lệ. Dùng trong test và trước khi nạp. */
export function bankErrors(bank: DiagnosticBank, language: SupportedLanguage): string[] {
    const errors: string[] = [];
    if (bank.bankVersion !== BANK_VERSION) errors.push(`bankVersion phải là ${BANK_VERSION}`);
    if (bank.language !== language) errors.push(`language phải là ${language}`);
    const ids = new Set<string>();
    for (const item of bank.items || []) {
        const where = item.id || '(không id)';
        if (ids.has(item.id)) errors.push(`${where}: trùng id`);
        ids.add(item.id);
        if (item.id !== `${item.skill}-${item.difficulty?.[0]}`) errors.push(`${where}: id phải là <skill>-<E|M|H>`);
        if (!['EASY', 'MEDIUM', 'HARD'].includes(item.difficulty)) errors.push(`${where}: difficulty không hợp lệ`);
        for (const field of ['title', 'description', 'inputFormat', 'outputFormat', 'starter', 'solution'] as const)
            if (typeof item[field] !== 'string' || !item[field].trim()) errors.push(`${where}: thiếu ${field}`);
        if (language === 'CPP' && item.mode !== 'stdio') errors.push(`${where}: C++ chỉ chạy stdio`);
        if (item.mode === 'function' && !item.entrypoint) errors.push(`${where}: chế độ hàm cần entrypoint`);
        const tests = item.tests || [];
        if (tests.length < 4 || tests.length > 8) errors.push(`${where}: cần 4-8 test`);
        if (tests.filter(t => !t.hidden).length !== 2) errors.push(`${where}: cần đúng 2 test công khai`);
        if (!tests.some(t => t.boundary)) errors.push(`${where}: cần ít nhất một test biên`);
        if (new Set(tests.map(t => t.expected)).size < 2) errors.push(`${where}: mọi test cùng kết quả`);
        tests.forEach((t, i) => {
            if (item.mode === 'function' ? !Array.isArray(t.arguments) : typeof t.input !== 'string')
                errors.push(`${where}: test ${i + 1} sai dạng đầu vào`);
            if (typeof t.expected !== 'string') errors.push(`${where}: test ${i + 1} thiếu expected`);
        });
    }
    return errors;
}

function statement(item: BankItem): string {
    const examples = item.tests.filter(t => !t.hidden).map((t, i) => {
        const given = item.mode === 'function'
            ? `Gọi: \`${item.entrypoint}(${(t.arguments || []).map(a => JSON.stringify(a)).join(', ')})\``
            : `Input:\n\`\`\`\n${(t.input || '').replace(/\n$/, '')}\n\`\`\``;
        return `**Ví dụ ${i + 1}**\n\n${given}\n\nOutput:\n\`\`\`\n${t.expected}\n\`\`\``;
    });
    const parts = [`## Mô tả\n${item.description}`, `## Input\n${item.inputFormat}`, `## Output\n${item.outputFormat}`, `## Ví dụ\n${examples.join('\n\n')}`];
    if (item.constraints.length) parts.push(`## Ràng buộc\n${item.constraints.map(c => `- ${c}`).join('\n')}`);
    return parts.join('\n\n');
}

/** UUID ổn định từ id và hash: nạp lại cùng một bài không tạo bản mới. */
function stableUuid(seed: string): string {
    const hex = createHash('sha256').update(seed).digest('hex');
    return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-5${hex.slice(13, 16)}-${((parseInt(hex[16], 16) & 3) | 8).toString(16)}${hex.slice(17, 20)}-${hex.slice(20, 32)}`;
}

/** Đổi một bài trong bộ sang bài của kho (artifact, hash, gate) như bài do pipeline sinh. */
export function bankPoolItem(language: SupportedLanguage, item: BankItem, conceptName: string): PoolItemInput {
    const lang = ARTIFACT_LANGUAGE[language];
    const execution = item.mode === 'function'
        ? { mode: 'function', entrypoint: item.entrypoint!, comparator: 'json' }
        : { mode: 'stdio', entrypoint: 'main', comparator: 'text' };
    const content = {
        title: item.title, language: lang, concept_id: item.skill, concept_name: conceptName,
        difficulty: item.difficulty, difficulty_stars: STARS[item.difficulty], execution,
        problem_statement: statement(item), statement_format_version: 2,
        constraints: item.constraints, starter_code: item.starter, reference_solution: item.solution,
        common_pitfall_warning: item.pitfall, hints: item.hint ? { scaffold_1_conceptual: item.hint } : {},
        test_cases: item.tests.map(t => ({
            ...(item.mode === 'function' ? { arguments: t.arguments, call_style: t.callStyle || 'spread' } : { input: t.input }),
            expected_output: t.expected, is_hidden: t.hidden, category: t.boundary ? 'boundary' : 'normal',
            explanation: t.boundary ? 'Trường hợp biên.' : 'Trường hợp thường.',
        })),
        spec_snapshot: {
            mode: 'diagnostic', language: lang, execution, difficulty: item.difficulty, target_concept: item.skill,
            required_constructs: item.required, forbidden_constructs: item.forbidden,
        },
        source: BANK_VERSION, bank_item_id: item.id,
    };
    const artifactHash = createHash('sha256').update(JSON.stringify(content)).digest('hex');
    const traceId = `${BANK_TRACE_PREFIX}${item.id}:${artifactHash.slice(0, 12)}`;
    const exerciseId = stableUuid(`${BANK_VERSION}:${item.id}:${artifactHash}`);
    return {
        language, skillId: item.skill, difficulty: item.difficulty, exerciseId, title: item.title,
        artifact: { ...content, exercise_id: exerciseId, artifact_hash: artifactHash, trace_id: traceId, qc_status: 'VERIFIED' },
        artifactHash, traceId,
        gate: { approved: true, artifact_hash: artifactHash, reviewer: BANK_VERSION },
    };
}
