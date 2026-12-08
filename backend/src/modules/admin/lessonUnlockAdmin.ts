import { Response } from 'express';
import { prisma } from '../../infrastructure/database/prisma';
import { AuthenticatedRequest } from '../../shared/middleware/auth';
import { loadOrderedCourseLessons, resolveCourseAccess } from '../courses/lessonAccess';
import { isModulePracticeCode } from '../courses/lessonAccessPolicy';

/**
 * Admin/giáo viên mở khoá bài cho một học viên (spec khoá bài tuần tự, mục 12).
 * Quyền mở chỉ cho vào bài đó; bài sau vẫn cần hoàn thành bài trước.
 */
export const ADMIN_GRANT_REASON = 'ADMIN_GRANT';
const MAX_LESSONS_PER_REQUEST = 200;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const findTarget = (id: string) => prisma.user.findUnique({
    where: { id }, select: { id: true, username: true, role: true },
});

export const getLearnerLessonAccess = async (req: AuthenticatedRequest, res: Response) => {
    try {
        const userId = String(req.params.id || '');
        const requestedCourseId = typeof req.query.courseId === 'string' ? req.query.courseId : '';
        if (!UUID.test(userId) || (requestedCourseId && !UUID.test(requestedCourseId))) {
            return res.status(400).json({ message: 'Mã học viên hoặc khoá học không hợp lệ' });
        }
        const target = await findTarget(userId);
        if (!target) return res.status(404).json({ message: 'Không tìm thấy học viên' });

        const courses = await prisma.course.findMany({
            select: { id: true, title: true, sequentialUnlock: true }, orderBy: { createdAt: 'asc' },
        });
        let courseId = requestedCourseId;
        if (!courseId) {
            const progress = await prisma.lessonProgress.findFirst({
                where: { userId },
                orderBy: { updatedAt: 'desc' },
                select: { lesson: { select: { chapter: { select: { module: { select: { courseId: true } } } } } } },
            });
            courseId = progress?.lesson.chapter.module.courseId ?? courses[0]?.id ?? '';
        }
        const course = courses.find(item => item.id === courseId);
        if (!course) return res.status(404).json({ message: 'Không tìm thấy khoá học' });

        const lessons = await loadOrderedCourseLessons(course.id);
        const ids = lessons.map(lesson => lesson.id);
        const [view, modules, completedRows, grants] = await Promise.all([
            resolveCourseAccess(course, { id: target.id, role: target.role }, lessons),
            prisma.module.findMany({ where: { courseId: course.id }, select: { id: true, title: true } }),
            prisma.lessonProgress.findMany({
                where: { userId, lessonId: { in: ids }, isCompleted: true }, select: { lessonId: true },
            }),
            prisma.lessonUnlock.findMany({
                where: { userId, lessonId: { in: ids } },
                select: { lessonId: true, reason: true, grantedBy: true, createdAt: true },
            }),
        ]);
        const grantorIds = [...new Set(grants.map(grant => grant.grantedBy).filter((id): id is string => !!id))];
        const grantors = grantorIds.length
            ? await prisma.user.findMany({ where: { id: { in: grantorIds } }, select: { id: true, username: true } })
            : [];
        const grantorById = new Map(grantors.map(user => [user.id, user]));
        const grantByLesson = new Map(grants.map(grant => [grant.lessonId, grant]));
        const moduleTitle = new Map(modules.map(mod => [mod.id, mod.title]));
        const completed = new Set(completedRows.map(row => row.lessonId));

        return res.json({
            user: target,
            courses,
            courseId: course.id,
            enabled: view.enabled,
            resumeLessonId: view.resumeLessonId,
            lessons: lessons.map(lesson => {
                const grant = grantByLesson.get(lesson.id);
                return {
                    id: lesson.id,
                    lessonId: lesson.lessonId,
                    title: lesson.title,
                    moduleId: lesson.moduleId,
                    moduleTitle: moduleTitle.get(lesson.moduleId) ?? '',
                    isModulePractice: isModulePracticeCode(lesson.lessonId),
                    completed: completed.has(lesson.id),
                    access: view.access.get(lesson.id) ?? { state: 'AVAILABLE' },
                    grant: grant ? {
                        reason: grant.reason,
                        grantedBy: grant.grantedBy ? grantorById.get(grant.grantedBy) ?? { id: grant.grantedBy, username: null } : null,
                        createdAt: grant.createdAt,
                    } : null,
                };
            }),
        });
    } catch (error) {
        console.error('getLearnerLessonAccess error:', error);
        return res.status(500).json({ message: 'Không tải được trạng thái bài học của học viên' });
    }
};

export const grantLessonUnlocks = async (req: AuthenticatedRequest, res: Response) => {
    try {
        const userId = String(req.params.id || '');
        const raw: unknown = req.body?.lessonIds;
        const valid = Array.isArray(raw) && raw.every(id => typeof id === 'string' && UUID.test(id));
        const lessonIds = valid ? [...new Set(raw as string[])] : [];
        if (!UUID.test(userId) || lessonIds.length === 0 || lessonIds.length > MAX_LESSONS_PER_REQUEST) {
            return res.status(400).json({ message: `Cần danh sách 1–${MAX_LESSONS_PER_REQUEST} mã bài học hợp lệ` });
        }
        const target = await findTarget(userId);
        if (!target) return res.status(404).json({ message: 'Không tìm thấy học viên' });
        const found = await prisma.lesson.count({ where: { id: { in: lessonIds } } });
        if (found !== lessonIds.length) return res.status(404).json({ message: 'Có bài học không tồn tại' });

        const result = await prisma.lessonUnlock.createMany({
            data: lessonIds.map(lessonId => ({
                userId, lessonId, reason: ADMIN_GRANT_REASON, grantedBy: req.user?.id ?? null,
            })),
            skipDuplicates: true,
        });
        return res.status(201).json({ created: result.count });
    } catch (error) {
        console.error('grantLessonUnlocks error:', error);
        return res.status(500).json({ message: 'Không mở khoá được bài học' });
    }
};

export const revokeLessonUnlock = async (req: AuthenticatedRequest, res: Response) => {
    try {
        const userId = String(req.params.id || '');
        const lessonId = String(req.params.lessonId || '');
        if (!UUID.test(userId) || !UUID.test(lessonId)) {
            return res.status(400).json({ message: 'Mã học viên hoặc bài học không hợp lệ' });
        }
        const result = await prisma.lessonUnlock.deleteMany({ where: { userId, lessonId } });
        return res.json({ removed: result.count });
    } catch (error) {
        console.error('revokeLessonUnlock error:', error);
        return res.status(500).json({ message: 'Không thu hồi được quyền mở bài' });
    }
};
