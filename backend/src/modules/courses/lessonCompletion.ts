import { Prisma } from '@prisma/client';
import { prisma } from '../../infrastructure/database/prisma';
import { isModulePracticeCode } from './lessonAccessPolicy';
import { CompletionRequirements, judgeCompletion } from './lessonCompletionPolicy';

export type CompletionSource = 'LEGACY' | 'EVIDENCE' | 'ADMIN';

export interface LessonCompletionStatus {
    completed: boolean;
    source: CompletionSource | null;
    requirements: CompletionRequirements;
}

type Db = Prisma.TransactionClient;

/**
 * Tính "học xong" từ bằng chứng trên server và đặt is_completed khi đạt.
 * Bản ghi cũ đã is_completed = true được giữ nguyên (LEGACY), không bao giờ bị hạ cờ.
 */
export async function evaluateLessonCompletion(
    userId: string, lessonDbId: string, db: Db = prisma,
): Promise<LessonCompletionStatus | null> {
    const lesson = await db.lesson.findUnique({
        where: { id: lessonDbId },
        select: {
            lessonId: true,
            codingExercises: { select: { id: true, title: true }, orderBy: { createdAt: 'asc' } },
            _count: { select: { quizQuestions: true } },
        },
    });
    if (!lesson) return null;
    const exerciseIds = lesson.codingExercises.map(exercise => exercise.id);
    const [passedRows, progress] = await Promise.all([
        exerciseIds.length === 0 ? Promise.resolve([]) : db.submission.findMany({
            where: { userId, status: 'PASSED', exerciseId: { in: exerciseIds } },
            select: { exerciseId: true }, distinct: ['exerciseId'],
        }),
        db.lessonProgress.findUnique({ where: { userId_lessonId: { userId, lessonId: lessonDbId } } }),
    ]);
    const passed = new Set(passedRows.map(row => row.exerciseId));
    const { met, requirements } = judgeCompletion({
        isModulePractice: isModulePracticeCode(lesson.lessonId),
        quizQuestionCount: lesson._count.quizQuestions,
        quizBestScore: progress?.quizBestScore ?? null,
        exercises: lesson.codingExercises.map(exercise => ({ ...exercise, passed: passed.has(exercise.id) })),
        readAt: progress?.readAt ?? null,
    });

    if (progress?.isCompleted) {
        return { completed: true, source: (progress.completionSource as CompletionSource | null) ?? 'LEGACY', requirements };
    }
    if (!met) return { completed: false, source: null, requirements };

    const now = new Date();
    await db.lessonProgress.upsert({
        where: { userId_lessonId: { userId, lessonId: lessonDbId } },
        update: { isCompleted: true, completedAt: now, completionSource: 'EVIDENCE' },
        create: { userId, lessonId: lessonDbId, isCompleted: true, completedAt: now, completionSource: 'EVIDENCE' },
    });
    return { completed: true, source: 'EVIDENCE', requirements };
}

export async function markLessonRead(userId: string, lessonDbId: string, db: Db = prisma): Promise<void> {
    await db.lessonProgress.upsert({
        where: { userId_lessonId: { userId, lessonId: lessonDbId } },
        update: { readAt: new Date() },
        create: { userId, lessonId: lessonDbId, readAt: new Date() },
    });
}

/** Lưu điểm trắc nghiệm cao nhất (0..1). */
export async function recordQuizScore(
    userId: string, lessonDbId: string, ratio: number, passed: boolean, db: Db = prisma,
): Promise<number> {
    const existing = await db.lessonProgress.findUnique({
        where: { userId_lessonId: { userId, lessonId: lessonDbId } },
        select: { quizBestScore: true, quizPassedAt: true },
    });
    const best = Math.max(existing?.quizBestScore ?? 0, ratio);
    const quizPassedAt = existing?.quizPassedAt ?? (passed ? new Date() : null);
    await db.lessonProgress.upsert({
        where: { userId_lessonId: { userId, lessonId: lessonDbId } },
        update: { quizBestScore: best, quizPassedAt },
        create: { userId, lessonId: lessonDbId, quizBestScore: best, quizPassedAt },
    });
    return best;
}
