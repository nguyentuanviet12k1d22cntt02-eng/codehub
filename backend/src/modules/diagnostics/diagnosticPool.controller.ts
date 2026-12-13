import { Request, Response } from 'express';
import { z } from 'zod';
import { poolCells, poolConfigFromEnv } from './diagnosticPool';
import { ensurePoolStorage, poolSummary, retirePoolItem } from './diagnosticPoolRepository';

/** GET /api/admin/diagnostic-pool: số bài mỗi ô, lần thử 24 giờ qua, lỗi gần đây (không trả đề hay lời giải). */
export async function getDiagnosticPoolSummary(_req: Request, res: Response): Promise<void> {
    if (!(await ensurePoolStorage())) { res.status(503).json({ success: false, error: 'POOL_STORAGE_UNAVAILABLE' }); return; }
    const config = poolConfigFromEnv();
    const summary = await poolSummary();
    const filled = poolCells().filter(cell => summary.cells.some(row => row.language === cell.language
        && row.skill_id === cell.skillId && row.difficulty === cell.difficulty && row.active >= config.targetPerCell)).length;
    res.json({ success: true, data: { config, totalCells: poolCells().length, filledCells: filled, ...summary } });
}

const retireSchema = z.object({ reason: z.string().trim().min(3).max(500) });

/** POST /api/admin/diagnostic-pool/:id/retire { reason }: gỡ bài khỏi kho; job sẽ sinh bài thay thế. */
export async function retireDiagnosticPoolItem(req: Request, res: Response): Promise<void> {
    const id = z.string().uuid().safeParse(req.params.id);
    const body = retireSchema.safeParse(req.body);
    if (!id.success || !body.success) { res.status(400).json({ success: false, error: 'INVALID_REQUEST' }); return; }
    if (!(await ensurePoolStorage())) { res.status(503).json({ success: false, error: 'POOL_STORAGE_UNAVAILABLE' }); return; }
    const retired = await retirePoolItem(id.data, body.data.reason);
    res.status(retired ? 200 : 404).json({ success: retired, ...(retired ? {} : { error: 'POOL_ITEM_NOT_FOUND' }) });
}
