/**
 * Quy tắc thuần của kho bài chẩn đoán do AI sinh (spec lộ trình mục 6, A1–A2), không truy cập DB,
 * để từng quy tắc test được riêng. diagnosticPoolRepository.ts làm I/O, diagnosticPoolWorker.ts điều phối.
 *
 * Một "ô" là (ngôn ngữ, kỹ năng gateway, độ khó). Job nạp kho lấp mỗi ô tới POOL_TARGET_PER_CELL bài,
 * theo thứ tự: mọi ô có 1 bài trước (EASY → MEDIUM → HARD), rồi mới lên 2 bài.
 */
import { GATEWAYS } from '../onboarding/pretestBankGate';
import type { SupportedLanguage } from '../../shared/types/roadmapContracts';

export const POOL_LANGUAGES: SupportedLanguage[] = ['PYTHON', 'JAVASCRIPT', 'CPP'];
export const POOL_DIFFICULTIES = ['EASY', 'MEDIUM', 'HARD'] as const;
export type PoolDifficulty = typeof POOL_DIFFICULTIES[number];

/** Mã ngôn ngữ mà ai-service dùng trong đồ thị và artifact. */
export const AI_LANGUAGE: Record<SupportedLanguage, string> = { PYTHON: 'python', JAVASCRIPT: 'javascript', CPP: 'cpp' };
const LANGUAGE_NAMES: Record<SupportedLanguage, string> = { PYTHON: 'Python', JAVASCRIPT: 'JavaScript', CPP: 'C++' };

export interface PoolCell { language: SupportedLanguage; skillId: string; difficulty: PoolDifficulty }

/**
 * Kỹ năng không có bài học nào trong khoá (không có trong lesson_mappings của đồ thị). Lộ trình dùng
 * bài luyện tập AI cho các kỹ năng này (A7); ai-service chỉ sinh bài cho chúng khi có cờ pool_without_lesson
 * và lấy mô tả, mục tiêu học tập trong đồ thị làm nguồn. Test đối chiếu danh sách với tệp đồ thị.
 */
export const SKILLS_WITHOUT_LESSONS: Record<SupportedLanguage, readonly string[]> = {
    PYTHON: ['PY-LIST-03', 'PY-DICT-03', 'PY-FUNC-03', 'PY-FUNC-05', 'PY-FUNC-06', 'PY-EXC-02', 'PY-OOP-04', 'PY-OOP-05', 'PY-OOP-06'],
    JAVASCRIPT: [],
    CPP: [],
};
/** Bài luyện tập cho kỹ năng chưa có bài học chỉ ở mức dễ và vừa (học viên chưa được học lý thuyết). */
export const PRACTICE_DIFFICULTIES: readonly PoolDifficulty[] = ['EASY', 'MEDIUM'];
export const withoutLesson = (cell: Pick<PoolCell, 'language' | 'skillId'>) => SKILLS_WITHOUT_LESSONS[cell.language].includes(cell.skillId);
export const cellKey = (cell: Pick<PoolCell, 'language' | 'skillId' | 'difficulty'>) =>
    `${cell.language}:${cell.skillId}:${cell.difficulty}`;

export interface PoolConfig {
    enabled: boolean;
    targetPerCell: number;
    /** Số lần gọi pipeline thật (không tính lần bị AI service từ chối vì bận) trong 24 giờ. */
    dailyLimit: number;
    /** Ô thất bại liên tiếp chừng này lần thì tạm khoá (mở lại khi các lần lỗi ra khỏi cửa sổ ATTEMPT_WINDOW_MS). */
    maxConsecutiveFailures: number;
}

const positiveInt = (raw: string | undefined, fallback: number, max: number) => {
    const value = Number(raw);
    return Number.isInteger(value) && value >= 1 ? Math.min(value, max) : fallback;
};

/** Mặc định TẮT: job chỉ chạy khi DIAGNOSTIC_POOL_WORKER=on, vì mỗi bài tốn nhiều lượt gọi LLM. */
export function poolConfigFromEnv(env: NodeJS.ProcessEnv = process.env): PoolConfig {
    return {
        enabled: env.DIAGNOSTIC_POOL_WORKER === 'on',
        targetPerCell: positiveInt(env.DIAGNOSTIC_POOL_TARGET_PER_CELL, 2, 5),
        dailyLimit: positiveInt(env.DIAGNOSTIC_POOL_DAILY_LIMIT, 30, 500),
        maxConsecutiveFailures: 3,
    };
}

/**
 * Mọi ô theo thứ tự ưu tiên: trước hết ô gateway cho đề chẩn đoán (độ khó dễ trước, ngôn ngữ, thứ tự gateway),
 * sau đó ô luyện tập cho kỹ năng chưa có bài học (EASY, MEDIUM), không lặp ô đã có.
 */
export function poolCells(): PoolCell[] {
    const cells: PoolCell[] = [];
    const seen = new Set<string>();
    const add = (cell: PoolCell) => { if (!seen.has(cellKey(cell))) { seen.add(cellKey(cell)); cells.push(cell); } };
    for (const difficulty of POOL_DIFFICULTIES)
        for (const language of POOL_LANGUAGES)
            for (const skillId of GATEWAYS[language]) add({ language, skillId, difficulty });
    for (const difficulty of PRACTICE_DIFFICULTIES)
        for (const language of POOL_LANGUAGES)
            for (const skillId of SKILLS_WITHOUT_LESSONS[language]) add({ language, skillId, difficulty });
    return cells;
}

/** Các lần thử cũ hơn cửa sổ này không còn tính vào chuỗi lỗi của ô. */
export const ATTEMPT_WINDOW_MS = 7 * 24 * 60 * 60 * 1000;
/** Một lần RUNNING im lặng lâu hơn thế này là mồ côi (backend khởi động lại giữa chừng). */
export const ORPHAN_ATTEMPT_MS = 10 * 60 * 1000;
/** AI service vừa báo bận (429) thì cả job nghỉ chừng này để nhường học viên. */
export const BUSY_PAUSE_MS = 5 * 60 * 1000;

export function failureBackoffMs(consecutiveFailures: number): number {
    if (consecutiveFailures <= 0) return 0;
    return Math.min(6 * 60 * 60 * 1000, 10 * 60 * 1000 * 2 ** (consecutiveFailures - 1));
}

export interface CellState { active: number; running: boolean; consecutiveFailures: number; lastFailureAt: number | null }
const EMPTY_STATE: CellState = { active: 0, running: false, consecutiveFailures: 0, lastFailureAt: null };

export interface ItemCountRow { language: string; skill_id: string; difficulty: string; active: number | string | bigint }
export interface AttemptRow { language: string; skill_id: string; difficulty: string; status: string; created_at: Date | string }

/** Trạng thái từng ô từ số bài ACTIVE và các lần thử gần đây (bỏ qua DEFERRED: AI service bận, chưa tốn LLM). */
export function cellStates(items: ItemCountRow[], attempts: AttemptRow[]): Map<string, CellState> {
    const states = new Map<string, CellState>();
    const get = (row: { language: string; skill_id: string; difficulty: string }) => {
        const key = cellKey({ language: row.language as SupportedLanguage, skillId: row.skill_id, difficulty: row.difficulty as PoolDifficulty });
        if (!states.has(key)) states.set(key, { ...EMPTY_STATE });
        return states.get(key)!;
    };
    for (const row of items) get(row).active += Number(row.active);
    const newestFirst = [...attempts].sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime());
    const streakClosed = new Set<CellState>();
    for (const row of newestFirst) {
        const state = get(row);
        if (row.status === 'RUNNING') { state.running = true; continue; }
        if (row.status === 'DEFERRED' || streakClosed.has(state)) continue;
        if (row.status === 'FAILED') {
            state.consecutiveFailures += 1;
            state.lastFailureAt ??= new Date(row.created_at).getTime();
        } else streakClosed.add(state);
    }
    return states;
}

/** Ô kế tiếp cần sinh, hoặc null khi mọi ô đủ bài, đang chạy, đang chờ lùi thời gian hay bị khoá. */
export function nextPoolCell(cells: PoolCell[], states: Map<string, CellState>, config: PoolConfig, now: number): PoolCell | null {
    for (let round = 1; round <= config.targetPerCell; round++) {
        for (const cell of cells) {
            const state = states.get(cellKey(cell)) ?? EMPTY_STATE;
            if (state.running || state.active >= round) continue;
            if (state.consecutiveFailures >= config.maxConsecutiveFailures) continue;
            if (state.lastFailureAt !== null && now - state.lastFailureAt < failureBackoffMs(state.consecutiveFailures)) continue;
            return cell;
        }
    }
    return null;
}

export type PoolDecision =
    | { kind: 'disabled' | 'tutor-off' | 'sandbox-off' | 'daily-limit' | 'busy-pause' | 'idle' }
    | { kind: 'generate'; cell: PoolCell };

export interface PoolSnapshot {
    items: ItemCountRow[];
    attempts: AttemptRow[];
    /** Lần gọi pipeline thật (RUNNING/SUCCEEDED/FAILED) trong 24 giờ qua. */
    usedToday: number;
    lastDeferredAt: Date | string | null;
}

export function decidePoolAction(input: {
    config: PoolConfig; tutorEnabled: boolean; sandboxReady: boolean; snapshot: PoolSnapshot; now: number;
}): PoolDecision {
    const { config, snapshot, now } = input;
    if (!config.enabled) return { kind: 'disabled' };
    if (!input.tutorEnabled) return { kind: 'tutor-off' };
    if (!input.sandboxReady) return { kind: 'sandbox-off' };
    if (snapshot.usedToday >= config.dailyLimit) return { kind: 'daily-limit' };
    if (snapshot.lastDeferredAt && now - new Date(snapshot.lastDeferredAt).getTime() < BUSY_PAUSE_MS) return { kind: 'busy-pause' };
    const cell = nextPoolCell(poolCells(), cellStates(snapshot.items, snapshot.attempts), config, now);
    return cell ? { kind: 'generate', cell } : { kind: 'idle' };
}

/** Yêu cầu gửi pipeline: chế độ kho (pool_generation) cố định kỹ năng và độ khó, không gắn học viên nào. */
export function poolPipelineRequest(cell: PoolCell, traceId: string, skillName: string, avoidTitles: string[], sandboxConfigured: boolean) {
    const language = AI_LANGUAGE[cell.language];
    const avoid = avoidTitles.length ? ` Tránh trùng các bài đã có: ${avoidTitles.slice(0, 10).join('; ')}.` : '';
    return {
        user_id: 'diagnostic-pool', session_id: null, trace_id: traceId,
        messages: [{ sender: 'USER', content: `Tạo 1 bài thực hành chẩn đoán về ${skillName} bằng ${LANGUAGE_NAMES[cell.language]}, độ khó ${cell.difficulty}.${avoid}` }],
        language, target_concept_id: cell.skillId,
        learner_context: { pool_generation: true, pool_difficulty: cell.difficulty, pool_without_lesson: withoutLesson(cell),
            language, language_source: 'request',
            states: {}, recent_exercises: [], sandbox_configured: sandboxConfigured },
        run_attempt: 1, sequence_offset: 0, review_mode: false,
    };
}

export class PoolRejection extends Error {
    constructor(readonly code: string, message: string) { super(message); this.name = 'PoolRejection'; }
}

export interface PoolItemInput {
    language: SupportedLanguage; skillId: string; difficulty: PoolDifficulty;
    exerciseId: string; title: string; artifact: any; artifactHash: string; gate: any; traceId: string;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const SHA256 = /^[a-f0-9]{64}$/;

/**
 * Bài từ báo cáo pipeline, chỉ khi báo cáo chứng minh bài đã qua toàn bộ kiểm định:
 * SUCCEEDED, PublicationGate approved cho đúng artifact_hash, VERIFIED, đúng ô đã yêu cầu,
 * có test ẩn. Ngược lại ném PoolRejection; không có bài nào vào kho.
 */
export function poolItemFromReport(report: any, cell: PoolCell, traceId: string): PoolItemInput {
    const reject = (code: string, message: string) => { throw new PoolRejection(code, message); };
    if (!report || report.trace_id !== traceId) reject('TRACE_MISMATCH', 'Báo cáo không thuộc lần sinh này.');
    if (report.status !== 'SUCCEEDED' || !report.exercise) reject(report?.error?.code || 'PIPELINE_NOT_SUCCEEDED', 'Pipeline không tạo được bài đã kiểm định.');
    const exercise = report.exercise;
    const gate = (report.agent_traces || []).find((step: any) => step?.agent === 'PublicationGate' && step.status === 'SUCCEEDED');
    if (!gate || gate.output?.approved !== true) reject('PUBLICATION_GATE_MISSING', 'Thiếu PublicationGate đã duyệt.');
    if (!SHA256.test(String(exercise.artifact_hash)) || gate.output.artifact_hash !== exercise.artifact_hash)
        reject('ARTIFACT_HASH_MISMATCH', 'PublicationGate không khớp bài được trả về.');
    if (exercise.qc_status !== 'VERIFIED') reject('NOT_VERIFIED', 'Bài chưa ở trạng thái VERIFIED.');
    if (String(exercise.language).toLowerCase() !== AI_LANGUAGE[cell.language] || exercise.concept_id !== cell.skillId
        || exercise.difficulty !== cell.difficulty) reject('CELL_MISMATCH', 'Bài không đúng ngôn ngữ, kỹ năng hoặc độ khó đã yêu cầu.');
    if (!UUID.test(String(exercise.exercise_id)) || !String(exercise.title || '').trim()) reject('ARTIFACT_INVALID', 'Bài thiếu mã hoặc tiêu đề.');
    const tests = Array.isArray(exercise.test_cases) ? exercise.test_cases : [];
    if (!tests.some((test: any) => test?.is_hidden === true) || !String(exercise.reference_solution || '').trim())
        reject('ARTIFACT_INVALID', 'Bài thiếu test ẩn hoặc lời giải mẫu.');
    return {
        language: cell.language, skillId: cell.skillId, difficulty: cell.difficulty,
        exerciseId: exercise.exercise_id, title: String(exercise.title).trim(), artifact: exercise,
        artifactHash: exercise.artifact_hash, gate: gate.output, traceId,
    };
}

/** Kết quả ghi vào diagnostic_pool_attempts cho một báo cáo không tạo được bài. */
export function failedAttemptCode(error: unknown): string {
    if (error instanceof PoolRejection) return error.code;
    const name = (error as any)?.name === 'AbortError' ? 'RUN_DEADLINE_EXCEEDED' : String((error as any)?.message || 'POOL_GENERATION_FAILED');
    return name.slice(0, 120);
}
