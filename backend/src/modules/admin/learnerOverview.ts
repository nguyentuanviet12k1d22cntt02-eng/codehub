import { Response } from 'express';
import { prisma } from '../../infrastructure/database/prisma';
import { AuthenticatedRequest } from '../../shared/middleware/auth';
import { loadOrderedCourseLessons } from '../courses/lessonAccess';
import { Attempt, buildLearnerOverview } from './learnerOverviewPolicy';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** GET /api/admin/users/:id/overview — chỉ đọc. */
export const getLearnerOverview = async (req: AuthenticatedRequest, res: Response) => {
    try {
        const userId = String(req.params.id || '');
        if (!UUID.test(userId)) return res.status(400).json({ message: 'Mã học viên không hợp lệ' });
        const user = await prisma.user.findUnique({ where: { id: userId }, select: { role: true, createdAt: true } });
        if (!user) return res.status(404).json({ message: 'Không tìm thấy học viên' });

        const [course, practice, adaptive, progress] = await Promise.all([
            prisma.submission.findMany({ where: { userId }, select: { status: true, submittedAt: true, exerciseId: true } }),
            prisma.practiceSubmission.findMany({ where: { userId }, select: { status: true, submittedAt: true } }),
            prisma.adaptiveSubmission.findMany({ where: { userId }, select: { status: true, createdAt: true } }),
            prisma.lessonProgress.findMany({ where: { userId }, select: { lessonId: true, isCompleted: true, updatedAt: true } }),
        ]);
        const attempts: Attempt[] = [
            ...course.map(item => ({ status: item.status, at: item.submittedAt, exerciseId: item.exerciseId })),
            ...practice.map(item => ({ status: item.status, at: item.submittedAt })),
            ...adaptive.map(item => ({ status: item.status, at: item.createdAt })),
        ];

        const exerciseIds = [...new Set(course.map(item => item.exerciseId))];
        const exercises = exerciseIds.length
            ? await prisma.codingExercise.findMany({ where: { id: { in: exerciseIds } }, select: { id: true, title: true, lessonId: true } })
            : [];

        // Chỉ các khoá học viên đã đụng tới (có tiến độ hoặc đã nộp bài).
        const lessonIds = [...new Set([...progress.map(item => item.lessonId), ...exercises.map(item => item.lessonId)])];
        const touched = lessonIds.length
            ? await prisma.lesson.findMany({
                where: { id: { in: lessonIds } },
                select: { chapter: { select: { module: { select: { course: { select: { id: true, title: true } } } } } } },
            })
            : [];
        const courseById = new Map(touched.map(lesson => [lesson.chapter.module.course.id, lesson.chapter.module.course]));
        const courses = await Promise.all([...courseById.values()].map(async item => ({
            ...item, lessons: await loadOrderedCourseLessons(item.id),
        })));

        return res.json(buildLearnerOverview({
            role: user.role, joinedAt: user.createdAt, attempts, progress, courses, exercises,
        }));
    } catch (error) {
        console.error('getLearnerOverview error:', error);
        return res.status(500).json({ message: 'Không tải được tổng quan học viên' });
    }
};
