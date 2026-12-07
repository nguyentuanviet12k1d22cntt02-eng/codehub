import { Request, Response } from 'express';
import { prisma } from '../../infrastructure/database/prisma';
import { buildAnalyticsReport, isReportRange } from './analyticsReport';
import { buildLearningReport, COHORT_WEEKS } from './analyticsLearning';
import { buildOperationsReport } from './analyticsOperations';

// ============ ADVANCED ANALYTICS ============

export const getUserGrowthStats = async (req: Request, res: Response) => {
    try {
        const { days = 30 } = req.query;
        const daysAgo = new Date();
        daysAgo.setDate(daysAgo.getDate() - Number(days));

        const users = await prisma.user.findMany({
            where: {
                createdAt: {
                    gte: daysAgo
                }
            },
            select: {
                createdAt: true,
                role: true
            },
            orderBy: {
                createdAt: 'asc'
            }
        });

        // Group by date
        const dailyStats = users.reduce((acc: any, user) => {
            const date = user.createdAt.toISOString().split('T')[0];
            if (!acc[date]) {
                acc[date] = { total: 0, students: 0, teachers: 0, admins: 0 };
            }
            acc[date].total++;
            if (user.role === 'STUDENT') acc[date].students++;
            if (user.role === 'TEACHER') acc[date].teachers++;
            if (user.role === 'ADMIN') acc[date].admins++;
            return acc;
        }, {});

        res.json({
            period: `${days} days`,
            dailyStats: Object.entries(dailyStats).map(([date, stats]) => ({
                date,
                ...(stats as any)
            }))
        });
    } catch (error) {
        res.status(500).json({ message: 'Lỗi khi lấy thống kê tăng trưởng user', error });
    }
};

export const getSubmissionStats = async (req: Request, res: Response) => {
    try {
        const { days = 7 } = req.query;
        const daysAgo = new Date();
        daysAgo.setDate(daysAgo.getDate() - Number(days));

        const [submissions, practiceSubmissions] = await Promise.all([
            prisma.submission.groupBy({
                by: ['status', 'language'],
                where: {
                    submittedAt: { gte: daysAgo }
                },
                _count: { status: true }
            }),
            prisma.practiceSubmission.groupBy({
                by: ['status', 'language'],
                where: {
                    submittedAt: { gte: daysAgo }
                },
                _count: { status: true }
            })
        ]);

        const totalSubmissions = await prisma.submission.count({
            where: { submittedAt: { gte: daysAgo } }
        });

        const totalPracticeSubmissions = await prisma.practiceSubmission.count({
            where: { submittedAt: { gte: daysAgo } }
        });

        res.json({
            period: `${days} days`,
            overview: {
                totalSubmissions,
                totalPracticeSubmissions,
                total: totalSubmissions + totalPracticeSubmissions
            },
            byStatusAndLanguage: {
                submissions,
                practiceSubmissions
            }
        });
    } catch (error) {
        res.status(500).json({ message: 'Lỗi khi lấy thống kê submissions', error });
    }
};

export const getCourseEngagement = async (req: Request, res: Response) => {
    try {
        const courses = await prisma.course.findMany({
            include: {
                _count: {
                    select: {
                        enrollments: true,
                        modules: true
                    }
                }
            },
            orderBy: {
                enrollments: {
                    _count: 'desc'
                }
            },
            take: 10
        });

        const courseStats = await Promise.all(
            courses.map(async (course) => {
                const completionRate = await prisma.enrollment.count({
                    where: {
                        courseId: course.id,
                        user: {
                            certificates: {
                                some: {
                                    courseId: course.id
                                }
                            }
                        }
                    }
                });

                return {
                    id: course.id,
                    title: course.title,
                    level: course.level,
                    enrollments: course._count.enrollments,
                    modules: course._count.modules,
                    completionRate: course._count.enrollments > 0
                        ? Math.round((completionRate / course._count.enrollments) * 100)
                        : 0
                };
            })
        );

        res.json({
            topCourses: courseStats
        });
    } catch (error) {
        res.status(500).json({ message: 'Lỗi khi lấy thống kê engagement', error });
    }
};

export const getTopPerformers = async (req: Request, res: Response) => {
    try {
        const { limit = 10 } = req.query;

        // Top by submissions
        const topBySubmissions = await prisma.user.findMany({
            take: Number(limit),
            select: {
                id: true,
                username: true,
                email: true,
                _count: {
                    select: {
                        submissions: true,
                        practiceSubmissions: true
                    }
                }
            },
            orderBy: [
                {
                    submissions: {
                        _count: 'desc'
                    }
                }
            ]
        });

        // Top by passed submissions
        const topByPassed = await prisma.user.findMany({
            take: Number(limit),
            select: {
                id: true,
                username: true,
                email: true,
                submissions: {
                    where: { status: 'PASSED' },
                    select: { id: true }
                },
                practiceSubmissions: {
                    where: { status: 'PASSED' },
                    select: { id: true }
                }
            }
        });

        const topByPassedFormatted = topByPassed
            .map(user => ({
                id: user.id,
                username: user.username,
                email: user.email,
                passedCount: user.submissions.length + user.practiceSubmissions.length
            }))
            .sort((a, b) => b.passedCount - a.passedCount);

        res.json({
            topBySubmissions: topBySubmissions.map(user => ({
                ...user,
                totalSubmissions: user._count.submissions + user._count.practiceSubmissions
            })),
            topByPassed: topByPassedFormatted
        });
    } catch (error) {
        res.status(500).json({ message: 'Lỗi khi lấy top performers', error });
    }
};

export const getSystemHealth = async (req: Request, res: Response) => {
    try {
        const now = new Date();
        const last24h = new Date(now.getTime() - 24 * 60 * 60 * 1000);
        const last7d = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000);

        const [
            activeUsers24h,
            activeUsers7d,
            submissions24h,
            failedSubmissions24h,
            newEnrollments24h
        ] = await Promise.all([
            prisma.user.count({
                where: {
                    OR: [
                        { submissions: { some: { submittedAt: { gte: last24h } } } },
                        { practiceSubmissions: { some: { submittedAt: { gte: last24h } } } }
                    ]
                }
            }),
            prisma.user.count({
                where: {
                    OR: [
                        { submissions: { some: { submittedAt: { gte: last7d } } } },
                        { practiceSubmissions: { some: { submittedAt: { gte: last7d } } } }
                    ]
                }
            }),
            prisma.submission.count({
                where: { submittedAt: { gte: last24h } }
            }),
            prisma.submission.count({
                where: {
                    submittedAt: { gte: last24h },
                    status: 'FAILED'
                }
            }),
            prisma.enrollment.count({
                where: { enrolledAt: { gte: last24h } }
            })
        ]);

        const errorRate = submissions24h > 0
            ? Math.round((failedSubmissions24h / submissions24h) * 100)
            : 0;

        res.json({
            activeUsers: {
                last24h: activeUsers24h,
                last7d: activeUsers7d
            },
            submissions: {
                last24h: submissions24h,
                errorRate: `${errorRate}%`
            },
            enrollments: {
                last24h: newEnrollments24h
            },
            health: errorRate < 30 ? 'good' : errorRate < 60 ? 'warning' : 'critical'
        });
    } catch (error) {
        res.status(500).json({ message: 'Lỗi khi lấy system health', error });
    }
};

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
