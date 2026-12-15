/**
 * Lộ trình từ lượt chẩn đoán (spec lộ trình mục 6, A6–A7).
 *
 * A6: hồ sơ điểm yếu → thứ tự theo luật (ruleRoadmap: điểm yếu trước, đúng tiên quyết), ghi ngay với lý do mẫu.
 * Sau đó AI (ai-service RoadmapCommentaryAgent) viết tóm tắt và lý do từng kỹ năng ở chế độ nền; backend kiểm tra
 * (validateCommentary) rồi thay lý do mẫu. AI lỗi thì lộ trình giữ nguyên lý do mẫu.
 * Lộ trình được ghi vào bảng roadmaps/roadmap_items có sẵn qua một PretestAttempt/PretestAssessment "cầu nối"
 * (roadmaps.assessment_id bắt buộc), nên màn hình lộ trình, mở khoá tuần tự và ghi nhận hoàn thành dùng lại được.
 *
 * A7: kỹ năng của mục tiêu không có bài học thành mục "Luyện tập AI"; học viên làm bài AI đã kiểm định trong kho
 * (sinh từ mô tả kỹ năng), chấm trên EC2, đạt thì mục hoàn thành (roadmapRuntimeService.sync đọc bằng chứng).
 *
 * Mọi truy cập DB đi qua `deps.db` (SQL có tham số) để test chạy trên Postgres thật (PGlite) với schema Prisma đầy đủ.
 */
import { createHash } from 'crypto';
import { z } from 'zod';
import { internalHeaders } from '../adaptive/adaptiveEvidence';
import { getLanguageGraphConfig } from '../onboarding/onboardingConfig';
import { loadLessonCatalog, type LessonCatalog } from '../onboarding/lessonCatalog';
import { verifiedCompletions } from '../onboarding/roadmapCompletionEvidence';
import { POOL_DIFFICULTIES } from './diagnosticPool';
import { DIAGNOSTIC_PROFILE_VERSION, caseCounts, errorCategory, isGraderFailure, pickPoolItem, publicDiagnosticItem, type WeaknessProfile } from './diagnosticSession';
import {
    DIAGNOSTIC_SCORING_VERSION, bridgeAssessment, commentaryRequest, diagnosticRoadmapItems, practiceOptions, profileSignals,
    ruleRoadmap, validateCommentary, type LessonCompletionProof, type OrderedRoadmap,
} from './diagnosticRoadmap';
import { PRACTICE_SCHEMA_STATEMENTS, BRIDGE_CONSTRAINT_STATEMENTS } from './diagnosticRoadmapSchema';
import {
    DiagnosticError, defaultDiagnosticDeps, ensureStorage, getDiagnosticProfile, isUniqueViolation, loadOwnedSession, poolCandidate,
    publicGradingResult, type DiagnosticDb, type DiagnosticDeps,
} from './diagnosticSessionService';

export interface DiagnosticRoadmapDeps extends DiagnosticDeps {
    loadCatalog(language: string, goalId: string): Promise<LessonCatalog>;
    /** Bài học đã hoàn thành có bằng chứng (mọi bài tập của bài đều đạt). */
    completions(userId: string, catalog: LessonCatalog): Promise<Map<string, LessonCompletionProof>>;
    /** Gọi ai-service RoadmapCommentaryAgent (chạy nền); ném lỗi khi AI không trả lời. */
    comment(request: ReturnType<typeof commentaryRequest>): Promise<unknown>;
}

const ROADMAP_AI_TIMEOUT_MS = Number(process.env.ROADMAP_AI_TIMEOUT_MS || 75000);

export async function requestRoadmapCommentary(request: unknown, timeoutMs = ROADMAP_AI_TIMEOUT_MS): Promise<unknown> {
    const body = JSON.stringify(request);
    const response = await fetch((process.env.AI_SERVICE_URL || 'http://127.0.0.1:8000') + '/pal-net/roadmap-commentary', {
        method: 'POST', headers: internalHeaders(body), body, signal: AbortSignal.timeout(timeoutMs),
    });
    if (!response.ok) throw new Error(`AI_COMMENTARY_HTTP_${response.status}`);
    return ((await response.json()) as any)?.commentary;
}

export const defaultRoadmapDeps: DiagnosticRoadmapDeps = {
    ...defaultDiagnosticDeps,
    loadCatalog: loadLessonCatalog,
    completions: verifiedCompletions,
    comment: requestRoadmapCommentary,
};

const practiceReady = new WeakSet<DiagnosticDb>();
async function ensurePracticeStorage(db: DiagnosticDb) {
    await ensureStorage(db);
    if (practiceReady.has(db)) return;
    for (const statement of [...PRACTICE_SCHEMA_STATEMENTS, ...BRIDGE_CONSTRAINT_STATEMENTS]) await db.query(statement);
    practiceReady.add(db);
}

const idempotencyKey = (sessionId: string) => `diagnostic:${sessionId}`;

async function existingRoadmap(db: DiagnosticDb, userId: string, sessionId: string) {
    const rows = await db.query(
        'SELECT r.id FROM pretest_attempts a JOIN pretest_assessments s ON s.attempt_id=a.id JOIN roadmaps r ON r.assessment_id=s.id ' +
        'WHERE a.user_id=$1::uuid AND a.idempotency_key=$2', userId, idempotencyKey(sessionId));
    return rows[0]?.id as string | undefined;
}

/** Thứ tự lộ trình theo luật từ hồ sơ chẩn đoán (không chờ AI). */
export function orderRoadmap(profile: WeaknessProfile, catalog: LessonCatalog): OrderedRoadmap {
    const graph = getLanguageGraphConfig(profile.language);
    return ruleRoadmap(catalog, practiceOptions(graph, profile.goalId, catalog), profileSignals(profile));
}

/** Mô tả lộ trình trước khi có tóm tắt AI. */
export function templateDescription(profile: WeaknessProfile): string {
    const score = profile.score?.diagnosticScore;
    return `Lộ trình xếp theo kết quả bài chẩn đoán${typeof score === 'number' ? ` (điểm ${score}%)` : ''}: ` +
        'kỹ năng đã làm đúng (và kỹ năng nền của chúng) được tính là đã qua; phần còn yếu được học trước, bài nền luôn đứng trước bài nâng cao.';
}

/**
 * Chạy nền sau khi lộ trình đã ghi: AI viết tóm tắt và lý do từng kỹ năng; lý do thay vào mục đầu tiên của kỹ năng
 * (các mục sau của cùng kỹ năng giữ "Phần tiếp theo…"). Trả số mục đã thay; AI lỗi hoặc không đạt thì không đổi gì.
 */
export async function applyRoadmapCommentary(deps: Pick<DiagnosticRoadmapDeps, 'db' | 'comment'>, roadmapId: string,
                                             profile: WeaknessProfile, ordered: OrderedRoadmap): Promise<number> {
    const request = commentaryRequest(profile, getLanguageGraphConfig(profile.language), ordered);
    const commentary = validateCommentary(await deps.comment(request), request.units);
    const rows = await deps.db.query('SELECT id,skill_id FROM roadmap_items WHERE roadmap_id=$1::uuid ORDER BY order_index', roadmapId);
    const first = new Map<string, string>();
    for (const row of rows) if (!first.has(row.skill_id)) first.set(row.skill_id, row.id);
    const targets = [...commentary.reasons].filter(([skillId]) => first.has(skillId));
    await deps.db.query('UPDATE roadmaps SET description=$2,updated_at=now() WHERE id=$1::uuid', roadmapId, commentary.summary);
    if (targets.length) await deps.db.query(
        "UPDATE roadmap_items SET reason=u.reason,selection_evidence=selection_evidence||'{\"reasonSource\":\"AI\"}'::jsonb,updated_at=now() " +
        'FROM unnest($2::uuid[],$3::text[]) AS u(id,reason) WHERE roadmap_items.id=u.id AND roadmap_items.roadmap_id=$1::uuid',
        roadmapId, targets.map(([skillId]) => first.get(skillId)), targets.map(([, reason]) => reason));
    return targets.length;
}

/** A6: tạo (một lần) lộ trình từ lượt chẩn đoán đã xong. Gọi lại trả về lộ trình đã tạo. */
export async function createDiagnosticRoadmap(userId: string, sessionId: string, deps: DiagnosticRoadmapDeps = defaultRoadmapDeps) {
    if (!z.string().uuid().safeParse(sessionId).success) throw new DiagnosticError('DIAGNOSTIC_NOT_FOUND', 404, 'Không tìm thấy lượt chẩn đoán.');
    await ensurePracticeStorage(deps.db);
    const session = await loadOwnedSession(deps.db, userId, sessionId);
    const already = await existingRoadmap(deps.db, userId, sessionId);
    if (already) return { roadmapId: already, created: false };
    if (session.status !== 'COMPLETED') throw new DiagnosticError('DIAGNOSTIC_NOT_COMPLETED', 409, 'Hãy làm hết các bài chẩn đoán trước.');
    const profile = await getDiagnosticProfile(userId, sessionId, deps);
    const graph = getLanguageGraphConfig(session.language);
    if (profile.graphVersion !== graph.graphVersion || session.graph_version !== graph.graphVersion)
        throw new DiagnosticError('GRAPH_VERSION_MISMATCH', 409, 'Đồ thị kỹ năng đã đổi; hãy làm lại bài chẩn đoán.');
    let catalog: LessonCatalog;
    try { catalog = await deps.loadCatalog(session.language, session.goal_id); }
    catch (error: any) {
        const code = String(error?.message ?? '').split(':', 1)[0] || 'ROADMAP_CATALOG_UNAVAILABLE';
        throw new DiagnosticError(code, 503, 'Mục tiêu này chưa có danh mục bài học cho lộ trình.');
    }
    const ordered = orderRoadmap(profile, catalog);
    const completions = await deps.completions(userId, catalog);
    const goal = graph.goals.find(item => item.goalId === session.goal_id);
    const bridge = bridgeAssessment(profile);
    try {
        const roadmapId = await deps.db.transaction(async tx => {
            const startedAt = new Date(session.created_at);
            const finishedAt = new Date(session.completed_at ?? Date.now());
            const [attempt] = await tx.query(
                'INSERT INTO pretest_attempts(id,user_id,survey_id,language,goal_id,graph_version,bank_version,scoring_version,status,' +
                'total_questions,started_at,expires_at,submitted_at,idempotency_key,updated_at) ' +
                `VALUES(gen_random_uuid(),$1::uuid,$2::uuid,$3::"ProgrammingLanguage",$4,$5,'diagnostic-pool',$6,'SUBMITTED'::"PretestAttemptStatus",` +
                '$7,$8,$9,$9,$10,now()) RETURNING id',
                userId, session.survey_id, session.language, session.goal_id, session.graph_version, DIAGNOSTIC_SCORING_VERSION,
                profile.summary.totalItems, startedAt, finishedAt, idempotencyKey(sessionId));
            const [assessment] = await tx.query(
                'INSERT INTO pretest_assessments(id,attempt_id,user_id,language,goal_id,scoring_version,graph_version,profile_version,' +
                'total_score,max_possible_score,evaluated_skills_count,proficient_count,developing_count,needs_foundation_count,unknown_count,' +
                'summary_feedback,raw_assessment_data) ' +
                'VALUES(gen_random_uuid(),$1::uuid,$2::uuid,$3::"ProgrammingLanguage",$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16::jsonb) RETURNING id',
                attempt.id, userId, session.language, session.goal_id, DIAGNOSTIC_SCORING_VERSION, session.graph_version, DIAGNOSTIC_PROFILE_VERSION,
                bridge.totalScore, bridge.maxPossibleScore, bridge.evaluatedSkillsCount, bridge.proficientCount, bridge.developingCount,
                bridge.needsFoundationCount, bridge.unknownCount, bridge.summaryFeedback,
                JSON.stringify({ ...bridge.rawAssessmentData, diagnosticSessionId: sessionId }));
            const items = diagnosticRoadmapItems(ordered, completions, { assessmentId: assessment.id, sessionId, catalog, graph, profile });
            const completed = items.filter(item => item.learningStatus === 'COMPLETED').length;
            const [roadmap] = await tx.query(
                'INSERT INTO roadmaps(id,user_id,language,goal_id,assessment_id,graph_version,profile_version,policy_version,mapping_version,' +
                'catalog_version,catalog_sha256,title,description,status,total_items,completed_items,updated_at) ' +
                'VALUES(gen_random_uuid(),$1::uuid,$2::"ProgrammingLanguage",$3,$4::uuid,$5,$6,$7,$8,$9,$10,$11,$12,$13::"RoadmapStatus",$14,$15,now()) RETURNING id',
                userId, catalog.language, catalog.goalId, assessment.id, catalog.graphVersion, DIAGNOSTIC_PROFILE_VERSION, catalog.policyVersion,
                catalog.mappingVersion, catalog.catalogVersion, catalog.catalogSha256, `Lộ trình ${goal?.title ?? catalog.goalId} từ bài chẩn đoán`,
                templateDescription(profile),
                completed === items.length ? 'COMPLETED' : 'ACTIVE', items.length, completed);
            // Một lệnh cho mọi mục: chèn từng mục (tới 74 lượt đi-về DB) từng làm giao dịch vượt 20 s.
            const values: unknown[] = [roadmap.id];
            const rows = items.map(item => {
                const at = values.length;
                values.push(item.orderIndex, item.lessonId, item.skillId, item.title, item.objective, item.reason, item.prerequisiteSkillIds,
                    item.estimatedMinutes, item.learningStatus, item.contentStatus, item.contentId, item.completedAt,
                    item.completionEvidence ? JSON.stringify(item.completionEvidence) : null, JSON.stringify(item.selectionEvidence));
                const p = (n: number) => `$${at + n}`;
                return `(gen_random_uuid(),$1::uuid,${p(1)},${p(2)},${p(3)},${p(4)},${p(5)},${p(6)},${p(7)}::text[],${p(8)},` +
                    `${p(9)}::"RoadmapLearningStatus",${p(10)}::"RoadmapContentStatus",${p(11)},${p(12)},${p(13)}::jsonb,${p(14)}::jsonb,now())`;
            });
            await tx.query(
                'INSERT INTO roadmap_items(id,roadmap_id,order_index,lesson_id,skill_id,title,objective,reason,prerequisite_skill_ids,' +
                'estimated_minutes,learning_status,content_status,content_id,completed_at,completion_evidence,selection_evidence,updated_at) ' +
                'VALUES' + rows.join(','), ...values);
            return roadmap.id as string;
        });
        deps.background(applyRoadmapCommentary(deps, roadmapId, profile, ordered));
        return { roadmapId, created: true, engine: ordered.engine, commentary: 'PENDING' as const };
    } catch (error) {
        // Hai yêu cầu cùng lúc: bên thua gặp unique (user_id, idempotency_key) và trả về lộ trình bên thắng đã tạo.
        if (!isUniqueViolation(error)) throw error;
        const winner = await existingRoadmap(deps.db, userId, sessionId);
        if (!winner) throw error;
        return { roadmapId: winner, created: false };
    }
}

async function loadPracticeItem(db: DiagnosticDb, userId: string, roadmapItemId: string) {
    if (!z.string().uuid().safeParse(roadmapItemId).success) throw new DiagnosticError('PRACTICE_NOT_FOUND', 404, 'Không tìm thấy mục luyện tập.');
    const [item] = await db.query(
        'SELECT i.*,r.user_id,r.language::text AS language FROM roadmap_items i JOIN roadmaps r ON r.id=i.roadmap_id WHERE i.id=$1::uuid', roadmapItemId);
    if (!item || item.user_id !== userId || item.lesson_id !== null || item.selection_evidence?.kind !== 'AI_PRACTICE')
        throw new DiagnosticError('PRACTICE_NOT_FOUND', 404, 'Không tìm thấy mục luyện tập.');
    return item;
}

const assertOpen = (item: any) => {
    if (item.learning_status === 'LOCKED') throw new DiagnosticError('PRACTICE_LOCKED', 409, 'Hãy hoàn thành các mục trước trong lộ trình.');
};

/** A7: lấy một bài luyện tập AI đã kiểm định cho mục lộ trình (không lộ test ẩn hay lời giải). */
export async function getRoadmapPractice(userId: string, roadmapItemId: string, deps: DiagnosticRoadmapDeps = defaultRoadmapDeps) {
    await ensurePracticeStorage(deps.db);
    const item = await loadPracticeItem(deps.db, userId, roadmapItemId);
    const passed = (await deps.db.query(
        "SELECT id,pool_item_id,graded_at FROM roadmap_practice_attempts WHERE roadmap_item_id=$1::uuid AND user_id=$2::uuid AND status='PASSED' ORDER BY graded_at LIMIT 1",
        roadmapItemId, userId))[0];
    if (passed) return { roadmapItemId, status: 'COMPLETED' as const, exercise: null };
    assertOpen(item);
    const candidates = await deps.db.query(
        "SELECT p.id,p.difficulty,p.created_at,(p.generator_trace_id LIKE 'bank:%') AS bank," +
        '(SELECT count(*) FROM roadmap_practice_attempts a WHERE a.pool_item_id=p.id AND a.user_id=$3::uuid)::int AS served ' +
        "FROM diagnostic_pool_items p WHERE p.language=$1 AND p.skill_id=$2 AND p.status='ACTIVE'", item.language, item.skill_id, userId);
    const desired = POOL_DIFFICULTIES.includes(item.selection_evidence?.practiceDifficulty) ? item.selection_evidence.practiceDifficulty : 'EASY';
    const pick = pickPoolItem(candidates.map(poolCandidate), desired);
    if (!pick) throw new DiagnosticError('PRACTICE_NOT_READY', 409, 'Bài luyện tập AI cho kỹ năng này đang được tạo và kiểm định; hãy quay lại sau.');
    const [pool] = await deps.db.query('SELECT id,difficulty,artifact FROM diagnostic_pool_items WHERE id=$1::uuid', pick.id);
    await deps.db.query("UPDATE roadmap_items SET content_status='READY'::\"RoadmapContentStatus\",updated_at=now() WHERE id=$1::uuid AND content_status<>'READY'", roadmapItemId);
    const graph = getLanguageGraphConfig(item.language);
    const skillName = graph.skills.find(skill => skill.id === item.skill_id)?.name ?? item.skill_id;
    const exercise = publicDiagnosticItem({ id: pool.id, position: item.order_index, skillId: item.skill_id, difficulty: pool.difficulty, artifact: pool.artifact }, skillName);
    return { roadmapItemId, status: 'OPEN' as const, exercise: { ...exercise, poolItemId: pool.id } };
}

const practiceSubmitSchema = z.object({ submissionId: z.string().uuid(), poolItemId: z.string().uuid(), code: z.string().min(1).max(20000) });

/** A7: nộp bài luyện tập, chấm trên EC2. Đạt thì mục lộ trình hoàn thành (sync đọc bằng chứng PASSED). */
export async function submitRoadmapPractice(userId: string, roadmapItemId: string, body: unknown, deps: DiagnosticRoadmapDeps = defaultRoadmapDeps) {
    const parsed = practiceSubmitSchema.safeParse(body);
    if (!parsed.success) throw new DiagnosticError('INVALID_SUBMISSION', 400, 'Bài nộp không hợp lệ.');
    const { submissionId, poolItemId, code } = parsed.data;
    await ensurePracticeStorage(deps.db);
    const item = await loadPracticeItem(deps.db, userId, roadmapItemId);
    const previous = (await deps.db.query('SELECT a.*,p.artifact FROM roadmap_practice_attempts a JOIN diagnostic_pool_items p ON p.id=a.pool_item_id WHERE a.id=$1::uuid', submissionId))[0];
    if (previous) {
        if (previous.user_id !== userId || previous.roadmap_item_id !== roadmapItemId || previous.pool_item_id !== poolItemId)
            throw new DiagnosticError('SUBMISSION_ID_CONFLICT', 409, 'Mã bài nộp đã được dùng cho bài khác.');
        if (previous.status === 'RUNNING') throw new DiagnosticError('SUBMISSION_IN_PROGRESS', 409, 'Bài nộp đang được chấm.');
        if (previous.status === 'INFRA_ERROR') throw new DiagnosticError('GRADER_UNAVAILABLE', 503, 'Máy chấm chưa sẵn sàng; hãy nộp lại.');
        return { grading: publicGradingResult(submissionId, previous.code, previous.result, previous.error_category, previous.artifact), completed: previous.status === 'PASSED' };
    }
    assertOpen(item);
    const [pool] = await deps.db.query("SELECT * FROM diagnostic_pool_items WHERE id=$1::uuid AND status='ACTIVE'", poolItemId);
    // Chỉ bài đã kiểm định, đúng kỹ năng và ngôn ngữ của mục mới được tính.
    if (!pool || pool.skill_id !== item.skill_id || pool.language !== item.language)
        throw new DiagnosticError('PRACTICE_ITEM_MISMATCH', 409, 'Bài này không thuộc mục luyện tập.');
    await deps.db.query(
        "UPDATE roadmap_practice_attempts SET status='INFRA_ERROR',graded_at=now() WHERE roadmap_item_id=$1::uuid AND status='RUNNING' AND created_at < now() - interval '5 minutes'",
        roadmapItemId);
    try {
        await deps.db.query(
            "INSERT INTO roadmap_practice_attempts(id,roadmap_item_id,user_id,pool_item_id,artifact_hash,code,code_hash,status) VALUES($1::uuid,$2::uuid,$3::uuid,$4::uuid,$5,$6,$7,'RUNNING')",
            submissionId, roadmapItemId, userId, poolItemId, pool.artifact_hash, code, createHash('sha256').update(code).digest('hex'));
    } catch (error) {
        if (isUniqueViolation(error)) throw new DiagnosticError('SUBMISSION_IN_PROGRESS', 409, 'Đang chấm một bài khác của mục này.');
        throw error;
    }
    let result: any;
    try { result = await deps.grade(pool.artifact, code); }
    catch { result = { passed: false, status: 'INFRA_ERROR', errors: ['SANDBOX_UNAVAILABLE'], test_results: [] }; }
    if (isGraderFailure(result)) {
        await deps.db.query("UPDATE roadmap_practice_attempts SET status='INFRA_ERROR',result=$2::jsonb,graded_at=now() WHERE id=$1::uuid", submissionId, JSON.stringify(result));
        throw new DiagnosticError('GRADER_UNAVAILABLE', 503, 'Máy chấm chưa sẵn sàng; bài chưa bị tính, hãy nộp lại.');
    }
    const category = errorCategory(code, result);
    const { passedCases, totalCases } = caseCounts(result);
    const passed = result.passed === true;
    await deps.db.query('UPDATE roadmap_practice_attempts SET status=$2,result=$3::jsonb,error_category=$4,passed_cases=$5,total_cases=$6,graded_at=now() WHERE id=$1::uuid',
        submissionId, passed ? 'PASSED' : 'FAILED', JSON.stringify(result), category, passedCases, totalCases);
    if (!passed) {
        // Gợi ý AI chạy đồng bộ ở đây vì không có màn hình kết quả để cập nhật sau; AI lỗi thì dùng gợi ý từ bằng chứng.
        const grading = publicGradingResult(submissionId, code, result, category, pool.artifact);
        try { grading.guidance = await deps.guidance(code, result, pool.artifact) as any; } catch { /* giữ gợi ý từ bằng chứng */ }
        return { grading, completed: false };
    }
    return { grading: publicGradingResult(submissionId, code, result, category, pool.artifact), completed: true, roadmapId: item.roadmap_id as string };
}

/** Bằng chứng hoàn thành mục luyện tập cho roadmapRuntimeService.sync: lần nộp PASSED sớm nhất của chính học viên. */
export async function practiceCompletions(userId: string, roadmapItemIds: string[], db: DiagnosticDb = defaultDiagnosticDeps.db) {
    const proofs = new Map<string, { completedAt: Date; attemptId: string; poolItemId: string }>();
    if (!roadmapItemIds.length) return proofs;
    await ensurePracticeStorage(db);
    const rows = await db.query(
        "SELECT DISTINCT ON (roadmap_item_id) roadmap_item_id,id,pool_item_id,graded_at FROM roadmap_practice_attempts " +
        "WHERE status='PASSED' AND user_id=$1::uuid AND roadmap_item_id = ANY($2::uuid[]) ORDER BY roadmap_item_id, graded_at",
        userId, roadmapItemIds);
    for (const row of rows) proofs.set(row.roadmap_item_id, { completedAt: new Date(row.graded_at), attemptId: row.id, poolItemId: row.pool_item_id });
    return proofs;
}
