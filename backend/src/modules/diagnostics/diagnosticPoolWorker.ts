/**
 * Job nạp kho bài chẩn đoán (spec lộ trình mục 6, A2). Mỗi nhịp sinh nhiều nhất một bài:
 * chọn ô còn thiếu (diagnosticPool.decidePoolAction), gọi pipeline multi-agent của ai-service
 * ở chế độ kho, và chỉ ghi vào kho bài có PublicationGate đã duyệt (poolItemFromReport).
 *
 * Rào an toàn:
 * - Mặc định TẮT; bật bằng DIAGNOSTIC_POOL_WORKER=on.
 * - Giới hạn số lần gọi pipeline mỗi 24 giờ (DIAGNOSTIC_POOL_DAILY_LIMIT, mặc định 30), đếm trong DB
 *   nên đúng cho mọi instance backend.
 * - Một lần RUNNING mỗi ô (chỉ mục unique trong DB); một lần sinh mỗi process.
 * - AI service báo bận (429) thì ghi DEFERRED và nghỉ BUSY_PAUSE_MS để nhường học viên.
 * - Ô lỗi liên tiếp được lùi thời gian, lỗi 3 lần thì tạm khoá.
 * - Chỉ chạy khi AI Tutor đang bật và EC2 grader đã cấu hình.
 */
import { randomUUID } from 'crypto';
import { internalHeaders } from '../adaptive/adaptiveEvidence';
import { consumeSse } from '../adaptive/sse';
import { awsDockerConfigurationReady } from '../../infrastructure/sandbox/aws-docker/docker-grader.client';
import { getTutorAvailability } from '../ai-tutor/tutorAvailability';
import { getLanguageGraphConfig } from '../onboarding/onboardingConfig';
import {
    decidePoolAction, failedAttemptCode, poolConfigFromEnv, poolItemFromReport, poolPipelineRequest,
    type PoolCell, type PoolConfig, type PoolDecision, type PoolItemInput, type PoolSnapshot,
} from './diagnosticPool';
import * as repository from './diagnosticPoolRepository';

const TICK_MS = 60 * 1000;
const PIPELINE_TIMEOUT_MS = 330 * 1000;

/** Kết quả gọi pipeline: báo cáo cuối, hoặc BUSY khi AI service từ chối vì đủ tải. */
export type PipelineCall = { kind: 'report'; report: any } | { kind: 'busy' };

export interface PoolWorkerDeps {
    config(): PoolConfig;
    tutorEnabled(): Promise<boolean>;
    sandboxReady(): boolean;
    now(): number;
    newTraceId(): string;
    skillName(cell: PoolCell): string;
    callPipeline(request: any): Promise<PipelineCall>;
    repo: {
        ensurePoolStorage(): Promise<boolean>;
        sweepOrphanAttempts(): Promise<number>;
        loadPoolSnapshot(): Promise<PoolSnapshot>;
        startAttempt(cell: PoolCell, traceId: string): Promise<boolean>;
        finishAttempt(traceId: string, status: 'SUCCEEDED' | 'FAILED' | 'DEFERRED', errorCode: string | null, poolItemId?: string | null): Promise<void>;
        insertPoolItem(item: PoolItemInput): Promise<string | null>;
        activeTitles(cell: PoolCell): Promise<string[]>;
    };
}

/** Gọi luồng SSE của ai-service và trả báo cáo cuối (giống adaptive.controller, nhưng không gắn phiên chat). */
export async function streamPipeline(request: any): Promise<PipelineCall> {
    const abort = new AbortController();
    const body = JSON.stringify(request);
    const timer = setTimeout(() => abort.abort(), PIPELINE_TIMEOUT_MS);
    try {
        const upstream = await fetch((process.env.AI_SERVICE_URL || 'http://127.0.0.1:8000') + '/pal-net/adaptive-tutor-agent/stream',
            { method: 'POST', headers: internalHeaders(body), body, signal: abort.signal });
        if (upstream.status === 429) {
            await upstream.body?.cancel().catch(() => {});
            return { kind: 'busy' };
        }
        if (!upstream.ok || !upstream.body) throw Error('AI_SERVICE_HTTP_' + upstream.status);
        let report: any;
        await consumeSse(upstream.body, async event => {
            if (event.type === 'complete') report = event.data;
            else if (event.type === 'error') throw Error(event.error || 'AI_STREAM_FAILED');
        });
        if (!report) throw Error('AI_STREAM_INCOMPLETE');
        return { kind: 'report', report };
    } finally { clearTimeout(timer); }
}

export const defaultPoolWorkerDeps: PoolWorkerDeps = {
    config: () => poolConfigFromEnv(),
    tutorEnabled: async () => (await getTutorAvailability()).enabled,
    sandboxReady: () => awsDockerConfigurationReady(),
    now: () => Date.now(),
    newTraceId: () => 'pool_' + randomUUID().replace(/-/g, ''),
    skillName: cell => getLanguageGraphConfig(cell.language).skills.find(skill => skill.id === cell.skillId)?.name || cell.skillId,
    callPipeline: streamPipeline,
    repo: repository,
};

export type PoolTickOutcome = PoolDecision['kind'] | 'storage-unavailable' | 'cell-taken' | 'added' | 'duplicate' | 'failed' | 'deferred';

/** Một nhịp của job: sinh nhiều nhất một bài. Không ném lỗi ra ngoài, trừ khi chính DB hỏng. */
export async function runDiagnosticPoolTick(deps: PoolWorkerDeps = defaultPoolWorkerDeps): Promise<{ outcome: PoolTickOutcome; cell?: PoolCell; errorCode?: string }> {
    const config = deps.config();
    if (!config.enabled) return { outcome: 'disabled' };
    if (!(await deps.repo.ensurePoolStorage())) return { outcome: 'storage-unavailable' };
    await deps.repo.sweepOrphanAttempts();
    const decision = decidePoolAction({
        config, tutorEnabled: await deps.tutorEnabled(), sandboxReady: deps.sandboxReady(),
        snapshot: await deps.repo.loadPoolSnapshot(), now: deps.now(),
    });
    if (decision.kind !== 'generate') return { outcome: decision.kind };
    const { cell } = decision;
    const traceId = deps.newTraceId();
    if (!(await deps.repo.startAttempt(cell, traceId))) return { outcome: 'cell-taken', cell };
    try {
        const request = poolPipelineRequest(cell, traceId, deps.skillName(cell), await deps.repo.activeTitles(cell), deps.sandboxReady());
        const call = await deps.callPipeline(request);
        if (call.kind === 'busy') {
            await deps.repo.finishAttempt(traceId, 'DEFERRED', 'AI_SERVICE_BUSY');
            return { outcome: 'deferred', cell, errorCode: 'AI_SERVICE_BUSY' };
        }
        const item = poolItemFromReport(call.report, cell, traceId);
        const id = await deps.repo.insertPoolItem(item);
        await deps.repo.finishAttempt(traceId, id ? 'SUCCEEDED' : 'FAILED', id ? null : 'DUPLICATE_ARTIFACT', id);
        return { outcome: id ? 'added' : 'duplicate', cell };
    } catch (error) {
        const errorCode = failedAttemptCode(error);
        await deps.repo.finishAttempt(traceId, 'FAILED', errorCode);
        return { outcome: 'failed', cell, errorCode };
    }
}

let running = false;
let lastOutcome: PoolTickOutcome | null = null;
async function tick() {
    if (running) return;
    running = true;
    try {
        const result = await runDiagnosticPoolTick();
        // Hết hạn mức thì nhịp nào cũng trả daily-limit: chỉ ghi lần đầu.
        const repeatedLimit = result.outcome === 'daily-limit' && lastOutcome === 'daily-limit';
        lastOutcome = result.outcome;
        if (!repeatedLimit && ['added', 'failed', 'duplicate', 'daily-limit'].includes(result.outcome)) {
            const where = result.cell ? ` ${result.cell.language}/${result.cell.skillId}/${result.cell.difficulty}` : '';
            console.log(`[DiagnosticPool] ${result.outcome}${where}${result.errorCode ? ` (${result.errorCode})` : ''}`);
        }
    } catch (error: any) {
        console.warn('[DiagnosticPool] Lỗi nhịp nạp kho:', error?.message || error);
    } finally {
        running = false;
    }
}

export function startDiagnosticPoolWorker() {
    if (!poolConfigFromEnv().enabled) {
        console.log('[DiagnosticPool] tắt (bật bằng DIAGNOSTIC_POOL_WORKER=on)');
        return;
    }
    const timer = setInterval(() => { void tick(); }, TICK_MS);
    timer.unref();
    void tick();
}
