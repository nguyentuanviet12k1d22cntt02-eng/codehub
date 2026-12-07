import { NextFunction, Request, Response } from 'express';
import { prisma } from '../../infrastructure/database/prisma';
import { AuthenticatedRequest } from '../../shared/middleware/auth';
import {
    computeCourseAccess, CourseAccessResult, LessonAccess, LessonRef, OrderedLesson,
} from './lessonAccessPolicy';

/** Công tắc tổng trong platform_feature_settings. Thiếu dòng = tắt (chỉ đọc, không tự tạo). */
export const SEQUENTIAL_UNLOCK_FEATURE_KEY = 'SEQUENTIAL_LESSON_UNLOCK';
const FLAG_TTL_MS = 15_000;
let flagCache: { value: boolean; at: number } | null = null;

export async function isSequentialUnlockEnabled(): Promise<boolean> {
    if (flagCache && Date.now() - flagCache.at < FLAG_TTL_MS) return flagCache.value;
    const row = await prisma.platformFeatureSetting.findUnique({
        where: { key: SEQUENTIAL_UNLOCK_FEATURE_KEY }, select: { isEnabled: true },
    });
    flagCache = { value: row?.isEnabled === true, at: Date.now() };
    return flagCache.value;
}

/** Chỉ dùng trong test: xoá bộ nhớ đệm công tắc. */
export function __resetFlagCacheForTests(): void { flagCache = null; }

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function resolveLessonDbId(idOrCode: string): Promise<string | null> {
    if (UUID.test(idOrCode)) return idOrCode;
    const found = await prisma.lesson.findFirst({ where: { lessonId: idOrCode }, select: { id: true } });
    return found?.id ?? null;
}

interface ModuleTree {
    id: string;
    chapters: { lessons: { id: string; lessonId: string | null; title: string; isFree: boolean }[] }[];
}

/** Thứ tự bài trong khoá: Module → Chương → Bài (cùng thứ tự với nextLessonId). */
export function flattenCourseLessons(modules: readonly ModuleTree[]): OrderedLesson[] {
    return modules.flatMap(mod => mod.chapters.flatMap(ch => ch.lessons.map(lesson => ({
        id: lesson.id, lessonId: lesson.lessonId, title: lesson.title, isFree: lesson.isFree, moduleId: mod.id,
    }))));
}

export async function loadOrderedCourseLessons(courseId: string): Promise<OrderedLesson[]> {
    const modules = await prisma.module.findMany({
        where: { courseId },
        orderBy: { orderIndex: 'asc' },
        select: {
            id: true,
            chapters: {
                orderBy: { orderIndex: 'asc' },
                select: {
                    lessons: {
                        orderBy: { orderIndex: 'asc' },
                        select: { id: true, lessonId: true, title: true, isFree: true },
                    },
                },
            },
        },
    });
    return flattenCourseLessons(modules);
}

export interface Viewer { id: string; role?: string }

export function viewerOf(req: Request): Viewer | null {
    const user = (req as AuthenticatedRequest).user;
    return user?.id ? { id: user.id, role: user.role } : null;
}

const isPrivileged = (viewer: Viewer | null) => viewer?.role === 'ADMIN' || viewer?.role === 'TEACHER';

export interface CourseAccessView extends CourseAccessResult {
    enabled: boolean;
    lessons: OrderedLesson[];
}

/** Tính trạng thái mở/khoá của mọi bài trong khoá cho người xem (khách: chưa có tiến độ). */
export async function resolveCourseAccess(
    course: { id: string; sequentialUnlock: boolean },
    viewer: Viewer | null,
    lessons?: OrderedLesson[],
): Promise<CourseAccessView> {
    const ordered = lessons ?? await loadOrderedCourseLessons(course.id);
    const enabled = course.sequentialUnlock && await isSequentialUnlockEnabled();
    const ids = ordered.map(lesson => lesson.id);
    let completed = new Set<string>();
    let unlocked = new Set<string>();
    let roadmap = new Set<string>();
    if (viewer && ids.length > 0) {
        const [progress, grants, items] = await Promise.all([
            prisma.lessonProgress.findMany({
                where: { userId: viewer.id, lessonId: { in: ids }, isCompleted: true }, select: { lessonId: true },
            }),
            enabled ? prisma.lessonUnlock.findMany({
                where: { userId: viewer.id, lessonId: { in: ids } }, select: { lessonId: true },
            }) : Promise.resolve([]),
            enabled ? prisma.roadmapItem.findMany({
                where: {
                    contentId: { in: ids },
                    learningStatus: { in: ['AVAILABLE', 'IN_PROGRESS', 'COMPLETED'] },
                    roadmap: { userId: viewer.id, status: 'ACTIVE' },
                },
                select: { contentId: true },
            }) : Promise.resolve([]),
        ]);
        completed = new Set(progress.map(row => row.lessonId));
        unlocked = new Set(grants.map(row => row.lessonId));
        roadmap = new Set(items.map(row => row.contentId!).filter(Boolean));
    }
    const result = computeCourseAccess({
        lessons: ordered, enabled, privileged: isPrivileged(viewer), completed, unlocked, roadmap,
    });
    return { ...result, enabled, lessons: ordered };
}

export type LessonGate =
    | { ok: true; lessonId: string; courseId: string; access: LessonAccess; view: CourseAccessView }
    | { ok: false; status: 401 | 403 | 404; body: Record<string, unknown> };

/**
 * Lưu ý: interceptor axios ở frontend đăng xuất khi lỗi 401/403 có chữ "token", "hết hạn",
 * "xác thực" hay "unauthorized" — thông báo ở đây cố ý không dùng các chữ đó.
 */
export function lockedBody(courseId: string, blockedBy: LessonRef | undefined, guest: boolean) {
    return guest
        ? { code: 'LOGIN_REQUIRED', message: 'Hãy đăng nhập để học bài này.', courseId, blockedBy: blockedBy ?? null }
        : { code: 'LESSON_LOCKED', message: 'Bài học này đang bị khoá. Hãy hoàn thành bài trước để mở.', courseId, blockedBy: blockedBy ?? null };
}

export async function gateLesson(lessonDbId: string, viewer: Viewer | null): Promise<LessonGate> {
    const lesson = await prisma.lesson.findUnique({
        where: { id: lessonDbId },
        select: { id: true, chapter: { select: { module: { select: { course: { select: { id: true, sequentialUnlock: true } } } } } } },
    });
    if (!lesson) return { ok: false, status: 404, body: { code: 'LESSON_NOT_FOUND', message: 'Không tìm thấy bài học' } };
    const course = lesson.chapter.module.course;
    const view = await resolveCourseAccess(course, viewer);
    const access = view.access.get(lesson.id) ?? { state: 'AVAILABLE' as const };
    if (access.state === 'LOCKED') {
        return { ok: false, status: viewer ? 403 : 401, body: lockedBody(course.id, access.blockedBy, !viewer) };
    }
    return { ok: true, lessonId: lesson.id, courseId: course.id, access, view };
}

/** Middleware: chặn khi bài (lấy từ req.params) đang khoá. resolver trả id DB của bài. */
export function requireLessonAccess(resolver: (req: Request) => Promise<string | null>) {
    return async (req: Request, res: Response, next: NextFunction): Promise<void> => {
        try {
            const lessonDbId = await resolver(req);
            if (!lessonDbId) { next(); return; } // để controller trả 404 như cũ
            const gate = await gateLesson(lessonDbId, viewerOf(req));
            if (!gate.ok) { res.status(gate.status).json(gate.body); return; }
            next();
        } catch (error) {
            next(error);
        }
    };
}

export const lessonFromParam = (req: Request) => resolveLessonDbId(String(req.params.id || ''));

export async function lessonFromExerciseParam(req: Request): Promise<string | null> {
    const id = String(req.params.id || '');
    if (!UUID.test(id)) return null;
    const exercise = await prisma.codingExercise.findUnique({ where: { id }, select: { lessonId: true } });
    return exercise?.lessonId ?? null;
}
