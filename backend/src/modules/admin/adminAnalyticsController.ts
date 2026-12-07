import { Request, Response } from 'express';
import { prisma } from '../../infrastructure/database/prisma';
import { buildAnalyticsReport, isReportRange } from './analyticsReport';
import { buildLearningReport, COHORT_WEEKS } from './analyticsLearning';
import { buildOperationsReport } from './analyticsOperations';

/**
 * GET /analytics/report?range=7|30|90
 * Headline learning KPIs for the selected window, compared with the window before it.
 * Only students count; see analyticsReport.ts for the metric definitions.
 */
export const getAnalyticsReport = async (req: Request, res: Response) => {
    const range = Number(req.query.range ?? 30);
    if (!isReportRange(range)) {
        return res.status(400).json({ message: 'range phải là 7, 30 hoặc 90' });
    }
    try {
        const now = new Date();
        // Both windows plus one day of margin; exact day boundaries are applied in Vietnam time.
        const since = new Date(now.getTime() - (range * 2 + 1) * 24 * 60 * 60 * 1000);
        const student = { role: 'STUDENT' as const };

        const [courseSubmissions, practiceSubmissions, lessonProgress, interactions] = await Promise.all([
            prisma.submission.findMany({
                where: { submittedAt: { gte: since }, user: student },
                select: { userId: true, exerciseId: true, status: true, submittedAt: true },
            }),
            prisma.practiceSubmission.findMany({
                where: { submittedAt: { gte: since }, user: student },
                select: { userId: true, submittedAt: true },
            }),
            prisma.lessonProgress.findMany({
                where: { updatedAt: { gte: since }, user: student },
                select: { userId: true, updatedAt: true },
            }),
            prisma.learningInteraction.findMany({
                where: { submittedAt: { gte: since }, dataOrigin: 'REAL', user: student },
                select: { userId: true, submittedAt: true, activeTimeSeconds: true },
            }),
        ]);

        const learnerIds = [...new Set(courseSubmissions.map((row) => row.userId))];
        const prior = learnerIds.length === 0 ? [] : await prisma.submission.findMany({
            where: { submittedAt: { lt: since }, userId: { in: learnerIds } },
            distinct: ['userId', 'exerciseId'],
            select: { userId: true, exerciseId: true },
        });

        const report = buildAnalyticsReport({
            events: [
                ...courseSubmissions.map((row) => ({ userId: row.userId, at: row.submittedAt, kind: 'course' as const })),
                ...practiceSubmissions.map((row) => ({ userId: row.userId, at: row.submittedAt, kind: 'practice' as const })),
                ...lessonProgress.map((row) => ({ userId: row.userId, at: row.updatedAt, kind: 'lesson' as const })),
            ],
            courseSubmissions: courseSubmissions.map((row) => ({ ...row, status: String(row.status) })),
            priorPairs: new Set(prior.map((row) => `${row.userId}|${row.exerciseId}`)),
            interactions,
        }, range, now);

        res.json(report);
    } catch (error) {
        console.error('Failed to build analytics report:', error);
        res.status(500).json({ message: 'Lỗi khi tổng hợp báo cáo' });
    }
};

/**
 * GET /analytics/learning?range=7|30|90
 * Funnel, weekly retention cohorts, hardest exercises, error types and a course comparison.
 * Only students count; see analyticsLearning.ts for the definitions.
 */
export const getLearningAnalytics = async (req: Request, res: Response) => {
    const range = Number(req.query.range ?? 30);
    if (!isReportRange(range)) {
        return res.status(400).json({ message: 'range phải là 7, 30 hoặc 90' });
    }
    try {
        const now = new Date();
        const day = 24 * 60 * 60 * 1000;
        // Long enough for the report window and the cohort weeks, plus a day of margin.
        const since = new Date(now.getTime() - (Math.max(range, COHORT_WEEKS * 7 + 7) + 1) * day);
        const windowSince = new Date(now.getTime() - (range + 1) * day);
        const student = { role: 'STUDENT' as const };

        const [
            courses, enrollments, lessonProgress, certificates, attemptedPairs,
            submissions, practice, firstSubmission, firstPractice, firstProgress, interactions,
        ] = await Promise.all([
            prisma.course.findMany({
                select: {
                    id: true, title: true, level: true,
                    modules: { select: { chapters: { select: { lessons: { select: { id: true, title: true, codingExercises: { select: { id: true, title: true } } } } } } } },
                },
            }),
            prisma.enrollment.findMany({ where: { user: student }, select: { userId: true, courseId: true } }),
            prisma.lessonProgress.findMany({ where: { user: student }, select: { userId: true, lessonId: true, isCompleted: true, updatedAt: true } }),
            prisma.certificate.findMany({ where: { user: student }, select: { userId: true, courseId: true } }),
            prisma.submission.findMany({ where: { user: student }, distinct: ['userId', 'exerciseId'], select: { userId: true, exerciseId: true } }),
            prisma.submission.findMany({
                where: { submittedAt: { gte: since }, user: student },
                select: { userId: true, exerciseId: true, status: true, submittedAt: true },
            }),
            prisma.practiceSubmission.findMany({ where: { submittedAt: { gte: since }, user: student }, select: { userId: true, submittedAt: true } }),
            prisma.submission.groupBy({ by: ['userId'], where: { user: student }, _min: { submittedAt: true } }),
            prisma.practiceSubmission.groupBy({ by: ['userId'], where: { user: student }, _min: { submittedAt: true } }),
            prisma.lessonProgress.groupBy({ by: ['userId'], where: { user: student }, _min: { updatedAt: true } }),
            prisma.learningInteraction.findMany({
                where: { submittedAt: { gte: windowSince }, dataOrigin: 'REAL', user: student },
                select: { errorType: true, hintCount: true, submittedAt: true },
            }),
        ]);

        const firstActivity = new Map<string, Date>();
        const keepEarliest = (userId: string, at: Date | null) => {
            if (!at) return;
            const known = firstActivity.get(userId);
            if (!known || at < known) firstActivity.set(userId, at);
        };
        firstSubmission.forEach((row) => keepEarliest(row.userId, row._min.submittedAt));
        firstPractice.forEach((row) => keepEarliest(row.userId, row._min.submittedAt));
        firstProgress.forEach((row) => keepEarliest(row.userId, row._min.updatedAt));

        const report = buildLearningReport({
            courses: courses.map((course) => {
                const lessons = course.modules.flatMap((module) => module.chapters.flatMap((chapter) => chapter.lessons));
                return {
                    id: course.id,
                    title: course.title,
                    level: String(course.level),
                    lessonIds: lessons.map((lesson) => lesson.id),
                    exercises: lessons.flatMap((lesson) => lesson.codingExercises.map((exercise) => ({ id: exercise.id, title: exercise.title, lessonTitle: lesson.title }))),
                };
            }),
            enrollments,
            lessonProgress,
            certificates,
            attemptedPairs,
            submissions: submissions.map((row) => ({ ...row, status: String(row.status) })),
            activity: [
                ...submissions.map((row) => ({ userId: row.userId, at: row.submittedAt })),
                ...practice.map((row) => ({ userId: row.userId, at: row.submittedAt })),
                ...lessonProgress.filter((row) => row.updatedAt >= since).map((row) => ({ userId: row.userId, at: row.updatedAt })),
            ],
            firstActivity: [...firstActivity.entries()].map(([userId, at]) => ({ userId, at })),
            interactions,
        }, range, now);

        res.json(report);
    } catch (error) {
        console.error('Failed to build learning analytics:', error);
        res.status(500).json({ message: 'Lỗi khi tổng hợp phân tích học tập' });
    }
};

/**
 * GET /analytics/operations?range=7|30|90
 * AI provider and grading health, study hours, leaderboard and sign-ups.
 * See analyticsOperations.ts for the definitions.
 */
export const getOperationsAnalytics = async (req: Request, res: Response) => {
    const range = Number(req.query.range ?? 30);
    if (!isReportRange(range)) {
        return res.status(400).json({ message: 'range phải là 7, 30 hoặc 90' });
    }
    try {
        const now = new Date();
        // Both windows plus a day of margin; day keys decide what falls inside.
        const since = new Date(now.getTime() - (range * 2 + 1) * 24 * 60 * 60 * 1000);
        const student = { role: 'STUDENT' as const };

        const [aiCalls, courseRows, practiceRows, lessonRows, interactions, students, signups] = await Promise.all([
            prisma.aICallLog.findMany({
                where: { createdAt: { gte: since } },
                select: { provider: true, status: true, statusCode: true, latencyMs: true, createdAt: true },
            }),
            prisma.submission.findMany({
                where: { submittedAt: { gte: since }, user: student },
                select: { userId: true, exerciseId: true, status: true, runtime: true, submittedAt: true },
            }),
            prisma.practiceSubmission.findMany({
                where: { submittedAt: { gte: since }, user: student },
                select: { userId: true, problemId: true, status: true, runtime: true, submittedAt: true },
            }),
            prisma.lessonProgress.findMany({ where: { updatedAt: { gte: since }, user: student }, select: { userId: true, updatedAt: true } }),
            prisma.learningInteraction.findMany({
                where: { submittedAt: { gte: since }, dataOrigin: 'REAL', user: student },
                select: { errorType: true, submittedAt: true },
            }),
            prisma.user.findMany({ where: student, select: { id: true, username: true } }),
            prisma.user.findMany({ where: { createdAt: { gte: since } }, select: { role: true, createdAt: true } }),
        ]);

        const report = buildOperationsReport({
            aiCalls,
            submissions: [
                ...courseRows.map((row) => ({ userId: row.userId, itemId: row.exerciseId, kind: 'course' as const, status: String(row.status), runtime: row.runtime, submittedAt: row.submittedAt })),
                ...practiceRows.map((row) => ({ userId: row.userId, itemId: row.problemId, kind: 'practice' as const, status: String(row.status), runtime: row.runtime, submittedAt: row.submittedAt })),
            ],
            lessonActivity: lessonRows.map((row) => ({ userId: row.userId, at: row.updatedAt })),
            interactions,
            students,
            signups: signups.map((row) => ({ role: String(row.role), createdAt: row.createdAt })),
        }, range, now);

        res.json(report);
    } catch (error) {
        console.error('Failed to build operations analytics:', error);
        res.status(500).json({ message: 'Lỗi khi tổng hợp số liệu vận hành' });
    }
};
