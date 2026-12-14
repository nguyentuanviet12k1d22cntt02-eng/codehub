/**
 * Lượt chẩn đoán sau khảo sát (spec lộ trình mục 6, A3–A5): tạo lượt từ khảo sát, rút bài từ kho,
 * chấm trên EC2, chọn bài kế tiếp theo kết quả, và lập hồ sơ điểm yếu.
 *
 * Mọi truy cập DB đi qua `deps.db` (SQL có tham số), để test chạy cả luồng trên Postgres thật (PGlite).
 */
import { createHash } from 'crypto';
import { z } from 'zod';
import { prisma } from '../../infrastructure/database/prisma';
import { runExercise } from '../adaptive/adaptiveRunner';
import { publicCase } from '../adaptive/adaptiveEvidence';
import { evidencePracticeGuidance, requestPracticeGuidance, type PracticeGuidance } from '../adaptive/practiceGuidance';
import { getLanguageGraphConfig } from '../onboarding/onboardingConfig';
import { POOL_SCHEMA_STATEMENTS } from './diagnosticPoolSchema';
import { SESSION_SCHEMA_STATEMENTS } from './diagnosticSessionSchema';
import { poolConfigFromEnv, type PoolDifficulty } from './diagnosticPool';
import { GATEWAYS } from '../onboarding/pretestBankGate';
import {
    MIN_MEASURED_SKILLS, buildWeaknessProfile, caseCounts, difficultyForSlot, errorCategory, isGraderFailure, pickPoolItem, planDiagnostic,
    publicDiagnosticItem, type DiagnosticPlan, type GradedItem, type PoolCandidate, type ProfileFeedback,
} from './diagnosticSession';

export interface DiagnosticDb {
    query(sql: string, ...args: any[]): Promise<any[]>;
    transaction<T>(work: (tx: DiagnosticDb) => Promise<T>): Promise<T>;
}

export interface DiagnosticDeps {
    db: DiagnosticDb;
    /** Chấm trên EC2 Docker (runExercise). */
    grade(artifact: any, code: string): Promise<any>;
    /** Nhận xét AI cho bài chưa đạt; tự quay về nhận xét từ bằng chứng khi AI lỗi. */
    guidance(code: string, result: any, artifact: any): Promise<PracticeGuidance>;
    /** Việc chạy nền sau khi đã trả kết quả (nhận xét AI). Test có thể chờ. */
    background(work: Promise<unknown>): void;
    /** Đánh thức AI service (Render miễn phí ngủ sau ~15 phút) để nhận xét bài chưa đạt không bị quá giờ. */
    wakeAi?(): Promise<unknown>;
    random(): number;
}

const WAKE_INTERVAL_MS = 5 * 60 * 1000;
let lastWake = 0;
/** Gọi trang gốc của AI service, tối đa một lần mỗi 5 phút; lỗi bị bỏ qua (chỉ để đánh thức). */
export async function wakeAiService(now = Date.now()): Promise<void> {
    if (now - lastWake < WAKE_INTERVAL_MS) return;
    lastWake = now;
    await fetch((process.env.AI_SERVICE_URL || 'http://127.0.0.1:8000') + '/', { signal: AbortSignal.timeout(90_000) }).catch(() => undefined);
}

const prismaDb = (client: any): DiagnosticDb => ({
    query: (sql, ...args) => client.$queryRawUnsafe(sql, ...args),
    transaction: work => prisma.$transaction(tx => work(prismaDb(tx)), { timeout: 20000 }),
});

export const defaultDiagnosticDeps: DiagnosticDeps = {
    db: prismaDb(prisma),
    grade: (artifact, code) => runExercise(artifact, artifact.spec_snapshot, code),
    guidance: (code, result, artifact) => requestPracticeGuidance(code, result, { artifact }),
    background: work => { void work.catch(error => console.warn('[Diagnostics] Nhận xét AI lỗi:', error?.message || error)); },
    wakeAi: () => wakeAiService(),
    random: Math.random,
};

export class DiagnosticError extends Error {
    constructor(readonly code: string, readonly httpStatus: number, message: string) { super(message); this.name = 'DiagnosticError'; }
}

const storageReady = new WeakSet<DiagnosticDb>();
export async function ensureStorage(db: DiagnosticDb) {
    if (storageReady.has(db)) return;
    for (const statement of [...POOL_SCHEMA_STATEMENTS, ...SESSION_SCHEMA_STATEMENTS]) await db.query(statement);
    storageReady.add(db);
}

export const isUniqueViolation = (error: any) =>
    /23505|duplicate key value|Unique constraint failed/i.test(`${error?.code || ''} ${error?.meta?.code || ''} ${error?.message || ''}`);

export const poolCandidate = (row: any): PoolCandidate => ({
    id: String(row.id), difficulty: row.difficulty, servedToUser: Number(row.served),
    bank: row.bank === true, createdAt: row.created_at ? new Date(row.created_at).getTime() : 0,
});

const toGraded = (row: any): GradedItem => ({
    position: Number(row.position), moduleId: row.module_id, skillId: row.skill_id,
    difficulty: row.difficulty, status: row.status,
    passedCases: row.passed_cases === null ? null : Number(row.passed_cases),
    totalCases: row.total_cases === null ? null : Number(row.total_cases),
    errorCategory: row.error_category,
});

export async function loadOwnedSession(db: DiagnosticDb, userId: string, sessionId: string) {
    const rows = await db.query('SELECT * FROM diagnostic_sessions WHERE id=$1::uuid', sessionId);
    if (!rows[0] || rows[0].user_id !== userId) throw new DiagnosticError('DIAGNOSTIC_NOT_FOUND', 404, 'Không tìm thấy lượt chẩn đoán.');
    return rows[0];
}

const loadItems = (db: DiagnosticDb, sessionId: string) =>
    db.query('SELECT * FROM diagnostic_session_items WHERE session_id=$1::uuid ORDER BY position', sessionId);

/**
 * Tạo bài kế tiếp cho tới khi có một bài PENDING, hoặc hết đề thì đóng lượt và lưu hồ sơ.
 * Ô không còn bài nào trong kho (bài bị gỡ giữa chừng) được ghi SKIPPED rồi sang ô sau.
 */
async function advance(deps: DiagnosticDeps, session: any): Promise<void> {
    const plan: DiagnosticPlan = session.plan;
    for (let guard = 0; guard <= plan.slots.length; guard++) {
        const items = await loadItems(deps.db, session.id);
        if (items.some(item => item.status === 'PENDING')) return;
        const created = new Set(items.map(item => Number(item.position)));
        const slot = plan.slots.find(candidate => !created.has(candidate.position));
        if (!slot) {
            const graph = getLanguageGraphConfig(session.language);
            const profile = buildWeaknessProfile({ language: session.language, goalId: session.goal_id, graph, items: items.map(toGraded), plan });
            await deps.db.query("UPDATE diagnostic_sessions SET status='COMPLETED',profile=$2::jsonb,completed_at=now() WHERE id=$1::uuid AND status='ACTIVE'",
                session.id, JSON.stringify(profile));
            return;
        }
        const desired = difficultyForSlot(plan, slot, items.map(toGraded));
        const candidates = await deps.db.query(
            "SELECT p.id,p.difficulty,p.created_at,(p.generator_trace_id LIKE 'bank:%') AS bank," +
            '(SELECT count(*) FROM diagnostic_session_items i JOIN diagnostic_sessions s ON s.id=i.session_id ' +
            'WHERE i.pool_item_id=p.id AND s.user_id=$3::uuid)::int AS served FROM diagnostic_pool_items p ' +
            "WHERE p.language=$1 AND p.skill_id=$2 AND p.status='ACTIVE' AND NOT EXISTS " +
            '(SELECT 1 FROM diagnostic_session_items i WHERE i.session_id=$4::uuid AND i.pool_item_id=p.id)',
            session.language, slot.skillId, session.user_id, session.id);
        const pick = pickPoolItem(candidates.map(poolCandidate), desired);
        if (pick) {
            await deps.db.query(
                'INSERT INTO diagnostic_session_items(session_id,position,module_id,skill_id,difficulty,pool_item_id,artifact) ' +
                'SELECT $1::uuid,$2,$3,$4,difficulty,id,artifact FROM diagnostic_pool_items WHERE id=$5::uuid ON CONFLICT (session_id,position) DO NOTHING',
                session.id, slot.position, slot.moduleId, slot.skillId, pick.id);
        } else {
            await deps.db.query(
                "INSERT INTO diagnostic_session_items(session_id,position,module_id,skill_id,status) VALUES($1::uuid,$2,$3,$4,'SKIPPED') ON CONFLICT (session_id,position) DO NOTHING",
                session.id, slot.position, slot.moduleId, slot.skillId);
        }
    }
}

async function sessionView(deps: DiagnosticDeps, sessionId: string) {
    const session = (await deps.db.query('SELECT * FROM diagnostic_sessions WHERE id=$1::uuid', sessionId))[0];
    const items = await loadItems(deps.db, sessionId);
    const graph = getLanguageGraphConfig(session.language);
    const skillName = (id: string) => graph.skills.find(skill => skill.id === id)?.name ?? id;
    const plan: DiagnosticPlan = session.plan;
    const current = items.find(item => item.status === 'PENDING');
    return {
        id: session.id, surveyId: session.survey_id, status: session.status, language: session.language, goalId: session.goal_id,
        totalItems: plan.slots.length,
        gradedItems: items.filter(item => item.status === 'PASSED' || item.status === 'FAILED').length,
        progress: plan.slots.map(slot => {
            const item = items.find(row => Number(row.position) === slot.position);
            return { position: slot.position, moduleId: slot.moduleId, skillId: slot.skillId, skillName: skillName(slot.skillId),
                difficulty: item?.difficulty ?? null, status: item?.status ?? 'NOT_STARTED' };
        }),
        currentItem: current ? publicDiagnosticItem({ id: current.id, position: Number(current.position), skillId: current.skill_id,
            difficulty: current.difficulty, artifact: current.artifact }, skillName(current.skill_id)) : null,
        profileReady: session.status === 'COMPLETED',
    };
}
export type DiagnosticSessionView = Awaited<ReturnType<typeof sessionView>>;

/** A3: tạo (hoặc trả lại) lượt chẩn đoán của một khảo sát đã nộp. Cùng khảo sát gọi lại trả cùng lượt. */
/**
 * Kho đã đủ bài cho mục tiêu chưa (A9: trang chẩn đoán hiện tiến độ khi kho thiếu). Tính trên đúng planDiagnostic
 * với khảo sát trung tính, nên "ready" khớp với việc tạo lượt có thành công hay không.
 */
export async function diagnosticReadiness(language: string, goalId: string, deps: Pick<DiagnosticDeps, 'db'> = defaultDiagnosticDeps) {
    const normalized = String(language || '').toUpperCase();
    if (!(normalized in GATEWAYS)) throw new DiagnosticError('LANGUAGE_NOT_SUPPORTED', 400, 'Ngôn ngữ không được hỗ trợ.');
    const graph = getLanguageGraphConfig(normalized);
    const goal = graph.goals.find(item => item.goalId === goalId);
    if (!goal) throw new DiagnosticError('INVALID_GOAL_ID', 400, 'Mục tiêu không hợp lệ.');
    await ensureStorage(deps.db);
    const rows = await deps.db.query(
        "SELECT skill_id, count(*)::int AS items FROM diagnostic_pool_items WHERE language=$1 AND status='ACTIVE' GROUP BY skill_id", normalized);
    const counts = new Map(rows.map(row => [String(row.skill_id), Number(row.items)]));
    const moduleOf = new Map(graph.skills.map(skill => [skill.id, skill.moduleId]));
    const gateways = GATEWAYS[normalized as keyof typeof GATEWAYS].filter(id => goal.moduleIds.includes(moduleOf.get(id) ?? ''));
    let ready = true;
    try { planDiagnostic({ language: normalized as any, goalId, selfAssessment: {}, externalExperience: 'NONE' }, graph, new Set(counts.keys())); }
    catch { ready = false; }
    return {
        language: normalized, goalId, ready, minimumSkills: MIN_MEASURED_SKILLS,
        generationEnabled: poolConfigFromEnv().enabled,
        skills: gateways.map(skillId => ({ skillId, skillName: graph.skills.find(skill => skill.id === skillId)?.name ?? skillId,
            readyItems: counts.get(skillId) ?? 0 })),
    };
}

export async function createDiagnosticSession(userId: string, surveyId: string, deps: DiagnosticDeps = defaultDiagnosticDeps) {
    if (!z.string().uuid().safeParse(surveyId).success) throw new DiagnosticError('INVALID_SURVEY_ID', 400, 'Mã khảo sát không hợp lệ.');
    await ensureStorage(deps.db);
    const survey = (await deps.db.query(
        'SELECT id,user_id,language::text AS language,goal_id,self_assessment,external_experience,is_draft FROM learner_surveys WHERE id=$1::uuid', surveyId))[0];
    if (!survey) throw new DiagnosticError('SURVEY_NOT_FOUND', 404, 'Không tìm thấy bản khảo sát.');
    if (survey.user_id !== userId) throw new DiagnosticError('FORBIDDEN', 403, 'Bạn không có quyền dùng bản khảo sát này.');
    if (survey.is_draft) throw new DiagnosticError('SURVEY_IS_DRAFT', 409, 'Hãy hoàn tất khảo sát trước khi làm bài chẩn đoán.');
    if (deps.wakeAi) deps.background(deps.wakeAi());
    const existing = (await deps.db.query('SELECT id FROM diagnostic_sessions WHERE user_id=$1::uuid AND survey_id=$2::uuid', userId, surveyId))[0];
    if (existing) return sessionView(deps, existing.id);

    const graph = getLanguageGraphConfig(survey.language);
    const available = new Set((await deps.db.query(
        "SELECT DISTINCT skill_id FROM diagnostic_pool_items WHERE language=$1 AND status='ACTIVE'", survey.language)).map(row => String(row.skill_id)));
    let plan: DiagnosticPlan;
    try {
        plan = planDiagnostic({ language: survey.language, goalId: survey.goal_id,
            selfAssessment: survey.self_assessment || {}, externalExperience: survey.external_experience }, graph, available);
    } catch (error: any) {
        const code = String(error?.message || '').split(':')[0];
        if (code === 'DIAGNOSTIC_POOL_NOT_READY') throw new DiagnosticError(code, 409, 'Kho bài chẩn đoán chưa đủ bài cho mục tiêu này; hãy dùng Pre-test.');
        if (code === 'INVALID_GOAL_ID') throw new DiagnosticError(code, 400, 'Mục tiêu của khảo sát không còn hợp lệ.');
        throw error;
    }
    const inserted = await deps.db.query(
        'INSERT INTO diagnostic_sessions(user_id,survey_id,language,goal_id,graph_version,plan) VALUES($1::uuid,$2::uuid,$3,$4,$5,$6::jsonb) ' +
        'ON CONFLICT (user_id,survey_id) DO NOTHING RETURNING *',
        userId, surveyId, survey.language, survey.goal_id, graph.graphVersion, JSON.stringify(plan));
    const session = inserted[0] ?? (await deps.db.query('SELECT * FROM diagnostic_sessions WHERE user_id=$1::uuid AND survey_id=$2::uuid', userId, surveyId))[0];
    await advance(deps, session);
    return sessionView(deps, session.id);
}

export async function getDiagnosticSession(userId: string, sessionId: string, deps: DiagnosticDeps = defaultDiagnosticDeps) {
    if (!z.string().uuid().safeParse(sessionId).success) throw new DiagnosticError('DIAGNOSTIC_NOT_FOUND', 404, 'Không tìm thấy lượt chẩn đoán.');
    await ensureStorage(deps.db);
    const session = await loadOwnedSession(deps.db, userId, sessionId);
    if (session.status === 'ACTIVE') {
        if (deps.wakeAi) deps.background(deps.wakeAi());
        await advance(deps, session);
    }
    return sessionView(deps, sessionId);
}

/** Kết quả chấm cho học viên: test ẩn chỉ báo đạt/không, không lộ input, output mong đợi hay stderr. */
export function publicGradingResult(submissionId: string, code: string, result: any, category: string, artifact: any) {
    const results = (Array.isArray(result?.test_results) ? result.test_results : []).map((test: any) => {
        const safe = publicCase(test);
        return { ...safe, testCaseId: String(test.case_index),
            input: test.is_hidden ? 'Hidden' : test.input, expectedOutput: test.is_hidden ? 'Hidden' : test.expected,
            actualOutput: test.is_hidden ? (test.passed ? 'Passed' : 'Mismatch') : test.actual,
            errorMessage: test.is_hidden ? undefined : test.stderr };
    });
    const { passedCases, totalCases } = caseCounts(result);
    return { submissionId, isPassed: result?.passed === true, passedCases, totalCases,
        score: totalCases ? Math.round(passedCases / totalCases * 100) : 0, status: result?.status, errorCategory: category, results,
        guidance: evidencePracticeGuidance(code, result, { artifact }) };
}

const submitSchema = z.object({ submissionId: z.string().uuid(), itemId: z.string().uuid(), code: z.string().min(1).max(20000) });
/** Một lần chấm RUNNING im lặng lâu hơn thế này (backend khởi động lại) được coi là lỗi hạ tầng để nộp lại được. */
const STALE_RUNNING_MINUTES = 5;

/** A4: nộp bài đang làm, chấm trên EC2, rồi tạo bài kế tiếp theo kết quả. Mỗi bài chỉ được chấm một lần. */
export async function submitDiagnosticItem(userId: string, sessionId: string, body: unknown, deps: DiagnosticDeps = defaultDiagnosticDeps) {
    const parsed = submitSchema.safeParse(body);
    if (!parsed.success) throw new DiagnosticError('INVALID_SUBMISSION', 400, 'Bài nộp không hợp lệ.');
    const { submissionId, itemId, code } = parsed.data;
    await ensureStorage(deps.db);
    const session = await loadOwnedSession(deps.db, userId, sessionId);

    const previous = (await deps.db.query(
        'SELECT s.*,i.session_id,i.artifact FROM diagnostic_submissions s JOIN diagnostic_session_items i ON i.id=s.session_item_id WHERE s.id=$1::uuid', submissionId))[0];
    if (previous) {
        if (previous.user_id !== userId || previous.session_item_id !== itemId) throw new DiagnosticError('SUBMISSION_ID_CONFLICT', 409, 'Mã bài nộp đã được dùng cho bài khác.');
        if (previous.status === 'RUNNING') throw new DiagnosticError('SUBMISSION_IN_PROGRESS', 409, 'Bài nộp đang được chấm.');
        if (previous.status === 'INFRA_ERROR') throw new DiagnosticError('GRADER_UNAVAILABLE', 503, 'Máy chấm chưa sẵn sàng; hãy nộp lại.');
        return { grading: publicGradingResult(submissionId, previous.code, previous.result, previous.error_category, previous.artifact), session: await sessionView(deps, sessionId) };
    }
    if (session.status !== 'ACTIVE') throw new DiagnosticError('DIAGNOSTIC_COMPLETED', 409, 'Lượt chẩn đoán đã kết thúc.');
    const item = (await deps.db.query('SELECT * FROM diagnostic_session_items WHERE id=$1::uuid AND session_id=$2::uuid', itemId, sessionId))[0];
    if (!item) throw new DiagnosticError('ITEM_NOT_FOUND', 404, 'Bài không thuộc lượt chẩn đoán này.');
    if (item.status !== 'PENDING') throw new DiagnosticError('ITEM_ALREADY_GRADED', 409, 'Bài này đã được chấm.');

    await deps.db.query(
        "UPDATE diagnostic_submissions SET status='INFRA_ERROR',graded_at=now() WHERE session_item_id=$1::uuid AND status='RUNNING' " +
        "AND created_at < now() - ($2::text||' minutes')::interval", itemId, String(STALE_RUNNING_MINUTES));
    try {
        await deps.db.query("INSERT INTO diagnostic_submissions(id,session_item_id,user_id,code,code_hash,status) VALUES($1::uuid,$2::uuid,$3::uuid,$4,$5,'RUNNING')",
            submissionId, itemId, userId, code, createHash('sha256').update(code).digest('hex'));
    } catch (error) {
        if (isUniqueViolation(error)) throw new DiagnosticError('SUBMISSION_IN_PROGRESS', 409, 'Bài này đang được chấm hoặc đã chấm.');
        throw error;
    }

    let result: any;
    try { result = await deps.grade(item.artifact, code); }
    catch { result = { passed: false, status: 'INFRA_ERROR', errors: ['SANDBOX_UNAVAILABLE'], test_results: [] }; }
    if (isGraderFailure(result)) {
        await deps.db.query("UPDATE diagnostic_submissions SET status='INFRA_ERROR',result=$2::jsonb,graded_at=now() WHERE id=$1::uuid", submissionId, JSON.stringify(result));
        throw new DiagnosticError('GRADER_UNAVAILABLE', 503, 'Máy chấm chưa sẵn sàng; bài chưa bị tính, hãy nộp lại.');
    }
    const category = errorCategory(code, result);
    const { passedCases, totalCases } = caseCounts(result);
    const passed = result.passed === true;
    await deps.db.transaction(async tx => {
        await tx.query('UPDATE diagnostic_submissions SET status=$2,result=$3::jsonb,error_category=$4,graded_at=now() WHERE id=$1::uuid',
            submissionId, passed ? 'PASSED' : 'FAILED', JSON.stringify(result), category);
        await tx.query("UPDATE diagnostic_session_items SET status=$2,passed_cases=$3,total_cases=$4,error_category=$5,graded_at=now() WHERE id=$1::uuid AND status='PENDING'",
            itemId, passed ? 'PASSED' : 'FAILED', passedCases, totalCases, category);
    });
    if (!passed) deps.background(deps.guidance(code, result, item.artifact).then(guidance =>
        deps.db.query('UPDATE diagnostic_submissions SET guidance=$2::jsonb WHERE id=$1::uuid', submissionId, JSON.stringify(guidance))));
    await advance(deps, session);
    return { grading: publicGradingResult(submissionId, code, result, category, item.artifact), session: await sessionView(deps, sessionId) };
}

/** A5: hồ sơ điểm yếu của lượt đã xong, kèm nhận xét cho từng bài chưa đạt (AI nếu đã có, không thì từ bằng chứng). */
export async function getDiagnosticProfile(userId: string, sessionId: string, deps: DiagnosticDeps = defaultDiagnosticDeps) {
    if (!z.string().uuid().safeParse(sessionId).success) throw new DiagnosticError('DIAGNOSTIC_NOT_FOUND', 404, 'Không tìm thấy lượt chẩn đoán.');
    await ensureStorage(deps.db);
    const session = await loadOwnedSession(deps.db, userId, sessionId);
    if (session.status !== 'COMPLETED') throw new DiagnosticError('DIAGNOSTIC_NOT_COMPLETED', 409, 'Hãy làm hết các bài chẩn đoán trước.');
    const failed = await deps.db.query(
        "SELECT i.position,i.skill_id,i.artifact,s.code,s.result,s.guidance FROM diagnostic_submissions s JOIN diagnostic_session_items i ON i.id=s.session_item_id " +
        "WHERE i.session_id=$1::uuid AND s.status='FAILED' ORDER BY i.position", sessionId);
    const feedback: ProfileFeedback[] = failed.map(row => {
        const guidance: PracticeGuidance = row.guidance ?? evidencePracticeGuidance(row.code, row.result, { artifact: row.artifact });
        return { position: Number(row.position), skillId: row.skill_id, title: guidance.title, reason: guidance.reason,
            hint: guidance.hint, source: guidance.source };
    });
    const items = (await loadItems(deps.db, sessionId)).map(toGraded);
    return buildWeaknessProfile({ language: session.language, goalId: session.goal_id,
        graph: getLanguageGraphConfig(session.language), items, feedback, plan: session.plan });
}

export type { PoolDifficulty };
