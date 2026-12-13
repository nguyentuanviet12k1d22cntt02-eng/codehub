/**
 * I/O của kho bài chẩn đoán (SQL thô có tham số). Bảng được tạo bằng POOL_SCHEMA_STATEMENTS
 * khi job khởi động, nên chạy được cả khi migration chưa áp tay lên DB.
 */
import { prisma } from '../../infrastructure/database/prisma';
import { POOL_SCHEMA_STATEMENTS } from './diagnosticPoolSchema';
import { ATTEMPT_WINDOW_MS, ORPHAN_ATTEMPT_MS, type PoolCell, type PoolItemInput, type PoolSnapshot } from './diagnosticPool';

const rows = (query: string, ...args: any[]): Promise<any[]> => prisma.$queryRawUnsafe(query, ...args);

let ready: Promise<boolean> | undefined;
/** Tạo bảng nếu chưa có. Trả false (và lần sau thử lại) khi DB không cho tạo. */
export function ensurePoolStorage(): Promise<boolean> {
    if (!ready) {
        ready = (async () => {
            for (const statement of POOL_SCHEMA_STATEMENTS) await prisma.$executeRawUnsafe(statement);
            return true;
        })().catch(error => {
            ready = undefined;
            console.warn('[DiagnosticPool] Không tạo được bảng kho:', error?.message || error);
            return false;
        });
    }
    return ready;
}

export function isUniqueViolation(error: any): boolean {
    const text = `${error?.code || ''} ${error?.meta?.code || ''} ${error?.message || ''}`;
    return /23505|duplicate key value|Unique constraint failed/i.test(text);
}

/** Đóng các lần RUNNING mồ côi, nếu không chỉ mục "một RUNNING mỗi ô" sẽ chặn ô đó mãi. */
export async function sweepOrphanAttempts(): Promise<number> {
    const swept = await rows(
        "UPDATE diagnostic_pool_attempts SET status='FAILED',error_code='RUN_ORPHANED',finished_at=now() " +
        "WHERE status='RUNNING' AND created_at < now() - ($1::text||' milliseconds')::interval RETURNING trace_id",
        String(ORPHAN_ATTEMPT_MS));
    return swept.length;
}

export async function loadPoolSnapshot(): Promise<PoolSnapshot> {
    const items = await rows(
        "SELECT language,skill_id,difficulty,count(*)::int AS active FROM diagnostic_pool_items WHERE status='ACTIVE' GROUP BY 1,2,3");
    const attempts = await rows(
        "SELECT language,skill_id,difficulty,status,created_at FROM diagnostic_pool_attempts " +
        "WHERE created_at > now() - ($1::text||' milliseconds')::interval ORDER BY created_at DESC", String(ATTEMPT_WINDOW_MS));
    const usage = await rows(
        "SELECT count(*) FILTER (WHERE status<>'DEFERRED' AND created_at > now() - interval '24 hours')::int AS used, " +
        "max(created_at) FILTER (WHERE status='DEFERRED') AS last_deferred FROM diagnostic_pool_attempts");
    return { items, attempts, usedToday: Number(usage[0]?.used || 0), lastDeferredAt: usage[0]?.last_deferred || null };
}

/** Giữ chỗ cho một lần sinh. false khi ô đã có lần RUNNING khác (backend khác cũng đang sinh). */
export async function startAttempt(cell: PoolCell, traceId: string): Promise<boolean> {
    try {
        await prisma.$executeRawUnsafe(
            "INSERT INTO diagnostic_pool_attempts(trace_id,language,skill_id,difficulty,status) VALUES($1,$2,$3,$4,'RUNNING')",
            traceId, cell.language, cell.skillId, cell.difficulty);
        return true;
    } catch (error) {
        if (isUniqueViolation(error)) return false;
        throw error;
    }
}

export async function finishAttempt(traceId: string, status: 'SUCCEEDED' | 'FAILED' | 'DEFERRED', errorCode: string | null, poolItemId: string | null = null) {
    await prisma.$executeRawUnsafe(
        'UPDATE diagnostic_pool_attempts SET status=$2,error_code=$3,pool_item_id=$4::uuid,finished_at=now() WHERE trace_id=$1',
        traceId, status, errorCode, poolItemId);
}

/** Thêm bài vào kho; null khi bài trùng (cùng artifact_hash hoặc exercise_id) đã có. */
export async function insertPoolItem(item: PoolItemInput): Promise<string | null> {
    const inserted = await rows(
        'INSERT INTO diagnostic_pool_items(language,skill_id,difficulty,exercise_id,title,artifact,artifact_hash,qc_status,gate,generator_trace_id) ' +
        "VALUES($1,$2,$3,$4::uuid,$5,$6::jsonb,$7,'VERIFIED',$8::jsonb,$9) ON CONFLICT DO NOTHING RETURNING id",
        item.language, item.skillId, item.difficulty, item.exerciseId, item.title,
        JSON.stringify(item.artifact), item.artifactHash, JSON.stringify(item.gate), item.traceId);
    return inserted[0]?.id ?? null;
}

/** Tiêu đề các bài ACTIVE cùng kỹ năng (mọi độ khó), để pipeline tránh sinh trùng. */
export async function activeTitles(cell: PoolCell): Promise<string[]> {
    const found = await rows(
        "SELECT title FROM diagnostic_pool_items WHERE language=$1 AND skill_id=$2 AND status='ACTIVE' ORDER BY created_at DESC LIMIT 10",
        cell.language, cell.skillId);
    return found.map(row => String(row.title));
}

export interface PoolSummaryRow { language: string; skill_id: string; difficulty: string; active: number; retired: number }

export async function poolSummary() {
    const cells: PoolSummaryRow[] = await rows(
        "SELECT language,skill_id,difficulty,count(*) FILTER (WHERE status='ACTIVE')::int AS active," +
        "count(*) FILTER (WHERE status='RETIRED')::int AS retired FROM diagnostic_pool_items GROUP BY 1,2,3 ORDER BY 1,2,3");
    const attempts = await rows(
        "SELECT status,count(*)::int AS count FROM diagnostic_pool_attempts WHERE created_at > now() - interval '24 hours' GROUP BY 1");
    const recentFailures = await rows(
        "SELECT trace_id,language,skill_id,difficulty,error_code,created_at FROM diagnostic_pool_attempts " +
        "WHERE status='FAILED' ORDER BY created_at DESC LIMIT 20");
    return { cells, attemptsLast24h: Object.fromEntries(attempts.map(row => [row.status, row.count])), recentFailures };
}

/** Gỡ một bài khỏi kho (admin). Bài không bị xoá, chỉ thôi được rút cho đề chẩn đoán. */
export async function retirePoolItem(id: string, reason: string): Promise<boolean> {
    const updated = await rows(
        "UPDATE diagnostic_pool_items SET status='RETIRED',retired_reason=$2,retired_at=now() WHERE id=$1::uuid AND status='ACTIVE' RETURNING id",
        id, reason);
    return updated.length > 0;
}
