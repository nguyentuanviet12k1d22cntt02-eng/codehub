import { Response, Router } from 'express';
import { authenticateToken, type AuthenticatedRequest } from '../../shared/middleware/auth';
import {
    DiagnosticError, createDiagnosticSession, getDiagnosticProfile, getDiagnosticSession, submitDiagnosticItem,
} from './diagnosticSessionService';

function fail(res: Response, error: unknown) {
    if (error instanceof DiagnosticError) { res.status(error.httpStatus).json({ success: false, error: error.code, message: error.message }); return; }
    console.error('[Diagnostics] Lỗi không mong đợi:', (error as any)?.message || error);
    res.status(503).json({ success: false, error: 'DIAGNOSTIC_UNAVAILABLE' });
}

const handle = (work: (req: AuthenticatedRequest) => Promise<unknown>) => async (req: AuthenticatedRequest, res: Response) => {
    try { res.json({ success: true, data: await work(req) }); } catch (error) { fail(res, error); }
};

/** /api/diagnostics: chẩn đoán bằng bài AI sinh sau khảo sát (spec lộ trình mục 6, A3–A5). */
const router = Router();
router.use(authenticateToken);
router.post('/', handle(req => createDiagnosticSession(req.user!.id, String(req.body?.surveyId ?? ''))));
router.get('/:id', handle(req => getDiagnosticSession(req.user!.id, String(req.params.id))));
router.post('/:id/submit', handle(req => submitDiagnosticItem(req.user!.id, String(req.params.id), req.body)));
router.get('/:id/profile', handle(req => getDiagnosticProfile(req.user!.id, String(req.params.id))));

export default router;
