import express, { RequestHandler, Router } from 'express';
import { verifyInternal } from '../adaptive/adaptiveEvidence';
import { authenticateAdmin } from '../../shared/middleware/adminAuth';
import {
    getAllKeys,
    createBulkKeys,
    toggleKeyStatus,
    deleteKey,
    testKey,
    getActiveKeysInternal,
    reportKeyUsageInternal,
    getCallLogs,
    getProviderStats,
    recordCallLogInternal
} from './aiKey.controller';

// 1. Router dành cho trang Admin (Bảo vệ bằng authenticateAdmin)
export const aiKeyAdminRouter = Router();
aiKeyAdminRouter.use(authenticateAdmin);

aiKeyAdminRouter.get('/', getAllKeys);
aiKeyAdminRouter.get('/logs', getCallLogs);
aiKeyAdminRouter.get('/stats', getProviderStats);
aiKeyAdminRouter.post('/bulk', createBulkKeys);
aiKeyAdminRouter.put('/:id/toggle', toggleKeyStatus);
aiKeyAdminRouter.delete('/:id', deleteKey);
aiKeyAdminRouter.post('/test', testKey);

// 2. Router nội bộ dành cho AI Service đồng bộ Key & xem logs
export const aiKeyInternalRouter = Router();

// Các route này trả và nhận API key thật: bắt buộc chữ ký HMAC giữa backend và AI Service.
const requireInternalSignature: RequestHandler = (req, res, next) => {
    const body = Buffer.isBuffer(req.body) ? req.body : Buffer.alloc(0);
    if (!verifyInternal(body, String(req.headers['x-adaptive-time'] || ''), String(req.headers['x-adaptive-signature'] || ''))) {
        res.status(401).json({ error: 'INVALID_INTERNAL_SIGNATURE' });
        return;
    }
    try {
        req.body = body.length ? JSON.parse(body.toString('utf8')) : {};
    } catch {
        res.status(400).json({ error: 'INVALID_JSON' });
        return;
    }
    next();
};
aiKeyInternalRouter.use(express.raw({ type: 'application/json', limit: '256kb' }), requireInternalSignature);
aiKeyInternalRouter.get('/active', getActiveKeysInternal);
aiKeyInternalRouter.get('/logs', getCallLogs);
aiKeyInternalRouter.post('/report', reportKeyUsageInternal);
aiKeyInternalRouter.post('/log', recordCallLogInternal);
