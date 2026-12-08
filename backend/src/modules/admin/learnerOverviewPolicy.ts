/**
 * Tổng hợp trang Hồ sơ học viên (admin) — hàm thuần, không đụng DB.
 * Spec: .agent/specs/admin-learner-profile-redesign-2026-12-08.md, pha 2.
 */
import { isModulePracticeCode, OrderedLesson } from '../courses/lessonAccessPolicy';

export const STUCK_FAILED_ATTEMPTS = 5;
export const STUCK_WINDOW_DAYS = 30;
export const INACTIVE_DAYS = 7;
export const ACTIVITY_DAYS = 30;
const MAX_STUCK_ALERTS = 3;

export interface Attempt {
    status: string;
    at: Date;
    /** Chỉ có với bài tập khoá học. */
    exerciseId?: string;
}

export interface OverviewInput {
    role: string;
    joinedAt: Date;
    attempts: readonly Attempt[];
    progress: readonly { lessonId: string; isCompleted: boolean; updatedAt: Date }[];
    courses: readonly { id: string; title: string; lessons: readonly OrderedLesson[] }[];
    exercises: readonly { id: string; title: string; lessonId: string }[];
}

export type LearnerAlert =
    | {
        type: 'STUCK'; courseId: string; lessonId: string; lessonTitle: string;
        exerciseTitle: string; failedAttempts: number; lastAttemptAt: string;
    }
    /** days = null: chưa từng có hoạt động. */
    | { type: 'INACTIVE'; days: number | null };

/** Số thứ tự ngày theo giờ Việt Nam (UTC+7). */
const dayIndex = (date: Date) => Math.floor((date.getTime() + 7 * 3_600_000) / 86_400_000);
const dayLabel = (index: number) => new Date(index * 86_400_000).toISOString().slice(0, 10);
const latest = (dates: Date[]): Date | null =>
    dates.length ? new Date(dates.reduce((max, date) => Math.max(max, date.getTime()), 0)) : null;

export function buildLearnerOverview(input: OverviewInput, now: Date = new Date()) {
    const { attempts, progress, courses, exercises } = input;
    const today = dayIndex(now);

    const lastActive = latest([...attempts.map(item => item.at), ...progress.map(item => item.updatedAt)]);

    const activeDays = new Set(attempts.map(item => dayIndex(item.at)));
    let streakDays = 0;
    while (activeDays.has(today - streakDays)) streakDays += 1;

    const submissions = { passed: 0, failed: 0, pending: 0 };
    const daily = Array.from({ length: ACTIVITY_DAYS }, (_, offset) => ({
        date: dayLabel(today - (ACTIVITY_DAYS - 1) + offset), passed: 0, failed: 0,
    }));
    for (const attempt of attempts) {
        const key = attempt.status === 'PASSED' ? 'passed' : attempt.status === 'FAILED' ? 'failed' : 'pending';
        submissions[key] += 1;
        const slot = daily[dayIndex(attempt.at) - (today - (ACTIVITY_DAYS - 1))];
        if (slot && key !== 'pending') slot[key] += 1;
    }

    const completed = new Set(progress.filter(item => item.isCompleted).map(item => item.lessonId));
    const exerciseById = new Map(exercises.map(item => [item.id, item]));
    const lessonInfo = new Map<string, { courseId: string; title: string }>();
    for (const course of courses) {
        for (const lesson of course.lessons) lessonInfo.set(lesson.id, { courseId: course.id, title: lesson.title });
    }

    const activityByCourse = new Map<string, Date>();
    const touch = (lessonId: string | undefined, at: Date) => {
        const courseId = lessonId ? lessonInfo.get(lessonId)?.courseId : undefined;
        if (!courseId) return;
        const previous = activityByCourse.get(courseId);
        if (!previous || previous < at) activityByCourse.set(courseId, at);
    };
    progress.forEach(item => touch(item.lessonId, item.updatedAt));
    attempts.forEach(item => touch(item.exerciseId ? exerciseById.get(item.exerciseId)?.lessonId : undefined, item.at));

    const courseSummaries = courses.map(course => {
        const required = course.lessons.filter(lesson => !isModulePracticeCode(lesson.lessonId));
        const next = required.find(lesson => !completed.has(lesson.id));
        return {
            courseId: course.id,
            title: course.title,
            completed: required.filter(lesson => completed.has(lesson.id)).length,
            required: required.length,
            nextLesson: next ? { id: next.id, title: next.title } : null,
            lastActivityAt: activityByCourse.get(course.id)?.toISOString() ?? null,
        };
    }).sort((a, b) => (b.lastActivityAt ?? '').localeCompare(a.lastActivityAt ?? ''));

    // Mắc kẹt: một bài tập sai nhiều lần, chưa lần nào đạt, còn làm gần đây.
    const perExercise = new Map<string, { failed: number; passed: boolean; lastFailed: Date | null }>();
    for (const attempt of attempts) {
        if (!attempt.exerciseId) continue;
        const entry = perExercise.get(attempt.exerciseId) ?? { failed: 0, passed: false, lastFailed: null };
        if (attempt.status === 'PASSED') entry.passed = true;
        if (attempt.status === 'FAILED') {
            entry.failed += 1;
            if (!entry.lastFailed || entry.lastFailed < attempt.at) entry.lastFailed = attempt.at;
        }
        perExercise.set(attempt.exerciseId, entry);
    }
    const alerts: LearnerAlert[] = [];
    for (const [exerciseId, entry] of perExercise) {
        const exercise = exerciseById.get(exerciseId);
        const lesson = exercise ? lessonInfo.get(exercise.lessonId) : undefined;
        if (!exercise || !lesson || !entry.lastFailed) continue;
        if (entry.passed || entry.failed < STUCK_FAILED_ATTEMPTS || completed.has(exercise.lessonId)) continue;
        if (today - dayIndex(entry.lastFailed) > STUCK_WINDOW_DAYS) continue;
        alerts.push({
            type: 'STUCK', courseId: lesson.courseId, lessonId: exercise.lessonId, lessonTitle: lesson.title,
            exerciseTitle: exercise.title, failedAttempts: entry.failed, lastAttemptAt: entry.lastFailed.toISOString(),
        });
    }
    alerts.sort((a, b) => (a.type === 'STUCK' && b.type === 'STUCK' ? b.lastAttemptAt.localeCompare(a.lastAttemptAt) : 0));
    alerts.splice(MAX_STUCK_ALERTS);

    if (input.role === 'STUDENT') {
        const idle = today - dayIndex(lastActive ?? input.joinedAt);
        if (idle >= INACTIVE_DAYS) alerts.push({ type: 'INACTIVE', days: lastActive ? idle : null });
    }

    return {
        lastActiveAt: lastActive?.toISOString() ?? null,
        streakDays,
        submissions,
        daily,
        courses: courseSummaries,
        alerts,
    };
}
