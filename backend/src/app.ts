import { warmSkillGraphCache } from './infrastructure/data/skillGraphStore';
import dns from 'dns';
dns.setDefaultResultOrder('ipv4first');

import express from 'express'
import cors from 'cors'
import dotenv from 'dotenv'

import authRoutes from './modules/auth/authRoutes';
import courseRoutes from './modules/courses/courseRoutes';
import exerciseRoutes from './modules/exercises/exerciseRoutes';
import recommendationRoutes from './modules/recommendations/recommendationRoutes';
import adminRoutes from "./modules/admin/adminRoutes";
import learningPathRoutes from './modules/learning-path/learningPathRoutes';
import onboardingRoutes from './modules/onboarding/onboardingRoutes';
import pretestRuntimeRoutes from './modules/onboarding/pretestRuntimeRoutes';
import learnerProfileRoutes from './modules/onboarding/learnerProfileRoutes';
import roadmapRuntimeRoutes from './modules/onboarding/roadmapRuntimeRoutes';
import { aiKeyAdminRouter, aiKeyInternalRouter } from './modules/ai-keys/aiKey.routes';
import { adaptiveInternalRouter } from './modules/adaptive/adaptiveInternal.routes';
import { startAdaptiveRetryWorker } from './modules/adaptive/adaptiveRetryWorker';
import { startExerciseBatchWorker } from './modules/adaptive/exerciseBatchWorker';
import { startDiagnosticPoolWorker } from './modules/diagnostics/diagnosticPoolWorker';
import diagnosticRoutes from './modules/diagnostics/diagnosticSession.controller';

dotenv.config();

const app = express()
const PORT = Number(process.env.PORT) || 3000

// Cho phép frontend gọi API từ Vercel hoặc localhost
app.use(cors({
    origin: true,
    credentials: true
}))

// Verify the exact signed bytes before the general JSON parser.
app.use('/api/internal/adaptive', adaptiveInternalRouter);
app.use('/api/internal/ai-keys', aiKeyInternalRouter);
// middleware để parse JSON body
app.use(express.json())

// Cài đặt API routes tiêu chuẩn (RESTful standard)
app.use('/api/auth', authRoutes)
app.use('/api/onboarding', onboardingRoutes)
app.use('/api/pretests', pretestRuntimeRoutes)
app.use('/api/learner-profile', learnerProfileRoutes)
app.use('/api/roadmaps', roadmapRuntimeRoutes)
app.use('/api/diagnostics', diagnosticRoutes)
app.use('/api/courses', courseRoutes)
app.use('/api/exercises', exerciseRoutes)
app.use('/api/recommendations', recommendationRoutes)
app.use('/api/learning-path', learningPathRoutes)

// Hỗ trợ tương thích ngược (Backward-compatibility)
app.use('/api/auth', courseRoutes)
app.use('/api/auth', exerciseRoutes)
app.use('/api/auth', recommendationRoutes)

// Cài đặt route admin & AI Key pool
app.use('/api/admin', adminRoutes)
app.use('/api/admin/ai-keys', aiKeyAdminRouter)

app.get('/ping', (req, res) => {
    res.send('pong');
});

let server: any = null;
let retryCount = 0;
const MAX_RETRIES = 3;

const startServer = (port: number) => {
    server = app.listen(port);

    server.on('listening', () => {
        retryCount = 0;
        startAdaptiveRetryWorker();
        startExerciseBatchWorker();
        startDiagnosticPoolWorker();
        console.log(`🚀 Express Backend Server đang chạy thành công tại http://localhost:${port}`);
    });

    server.on('error', (err: any) => {
        if (err.code === 'EADDRINUSE') {
            retryCount++;
            if (retryCount <= MAX_RETRIES) {
                console.warn(`⚠️ Cổng ${port} đang bận. Đang thử lại (${retryCount}/${MAX_RETRIES})...`);
                setTimeout(() => {
                    try { server.close(); } catch (e) {}
                    startServer(port);
                }, 1000);
            } else {
                console.error(`❌ Cổng ${port} đã bị chiếm bởi một tiến trình khác chạy ngầm. Hãy tắt tiến trình cũ.`);
            }
        } else {
            console.error(`❌ Lỗi server:`, err);
        }
    });
};

void warmSkillGraphCache();
startServer(PORT);

process.on('SIGINT', () => {
    if (server) server.close();
    process.exit(0);
});

process.on('SIGTERM', () => {
    if (server) server.close();
    process.exit(0);
});
