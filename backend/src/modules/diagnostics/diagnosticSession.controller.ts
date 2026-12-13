import { Response, Router } from 'express';
import { authenticateToken, type AuthenticatedRequest } from '../../shared/middleware/auth';
import {
    DiagnosticError, createDiagnosticSession, diagnosticReadiness, getDiagnosticProfile, getDiagnosticSession, submitDiagnosticItem,
} from './diagnosticSessionService';
import { createDiagnosticRoadmap, getRoadmapPractice, submitRoadmapPractice } from './diagnosticRoadmapService';
import { roadmapRuntimeService } from '../onboarding/roadmapRuntimeService';

function fail(res: Response, error: unknown) {
    if (error instanceof DiagnosticError) { res.status(error.httpStatus).json({ success: false, error: error.code, message: error.message }); return; }
    // Lỗi có mã của dịch vụ lộ trình ("MÃ: thông điệp"), cùng cách đổi mã sang HTTP như /api/roadmaps.
    const coded = /^([A-Z][A-Z0-9_]+): (.*)$/s.exec(String((error as any)?.message ?? ''));
    if (coded) {
        const [, code, message] = coded;
        const status = code === 'FORBIDDEN' ? 403 : code.endsWith('NOT_FOUND') ? 404 : code.startsWith('INVALID_') ? 400
            : /UNAVAILABLE|REVIEW_REQUIRED|VERSION_MISMATCH/.test(code) ? 503 : 409;
        res.status(status).json({ success: false, error: code, message }); return;
    }
    console.error('[Diagnostics] Lỗi không mong đợi:', (error as any)?.message || error);
    res.status(503).json({ success: false, error: 'DIAGNOSTIC_UNAVAILABLE' });
}

const handle = (work: (req: AuthenticatedRequest) => Promise<unknown>) => async (req: AuthenticatedRequest, res: Response) => {
    try { res.json({ success: true, data: await work(req) }); } catch (error) { fail(res, error); }
};

/** /api/diagnostics: chẩn đoán bằng bài AI sinh sau khảo sát, lộ trình AI và bài luyện tập AI (spec lộ trình mục 6, A3–A7). */
const router = Router();
router.use(authenticateToken);
router.post('/', handle(req => createDiagnosticSession(req.user!.id, String(req.body?.surveyId ?? ''))));
router.get('/readiness', handle(req => diagnosticReadiness(String(req.query.language ?? ''), String(req.query.goalId ?? ''))));
router.get('/:id', handle(req => getDiagnosticSession(req.user!.id, String(req.params.id))));
router.post('/:id/submit', handle(req => submitDiagnosticItem(req.user!.id, String(req.params.id), req.body)));
router.get('/:id/profile', handle(req => getDiagnosticProfile(req.user!.id, String(req.params.id))));
/** A6: tạo lộ trình (AI đề xuất, máy chủ kiểm tra, dự phòng theo luật) từ lượt đã xong; gọi lại trả về lộ trình cũ. */
router.post('/:id/roadmap', handle(async req => {
    const created = await createDiagnosticRoadmap(req.user!.id, String(req.params.id));
    return { ...created, roadmap: await roadmapRuntimeService.get(req.user!.id, created.roadmapId) };
}));
/** A7: bài luyện tập AI cho mục lộ trình của kỹ năng chưa có bài học. */
router.get('/practice/:itemId', handle(req => getRoadmapPractice(req.user!.id, String(req.params.itemId))));
router.post('/practice/:itemId/submit', handle(async req => {
    const outcome = await submitRoadmapPractice(req.user!.id, String(req.params.itemId), req.body);
    // Đạt thì đồng bộ ngay để mục hoàn thành và mục kế tiếp được mở.
    const roadmap = outcome.completed && 'roadmapId' in outcome && outcome.roadmapId
        ? await roadmapRuntimeService.sync(req.user!.id, outcome.roadmapId) : undefined;
    return { ...outcome, roadmap };
}));

export default router;
