/**
 * Pure calculations behind GET /api/admin/analytics/learning: how learners move through
 * courses, whether they come back, which exercises are hard, and what errors they make.
 * Dates are bucketed in Vietnam time, like the headline report (analyticsReport.ts).
 */

import { reportDayKey, reportWindows } from './analyticsReport';
import type { ReportRange } from './analyticsReport';

/** Exercises need this many learners in the window before their pass rate is ranked. */
export const MIN_EXERCISE_LEARNERS = 5;
export const HARDEST_LIMIT = 8;
export const COHORT_WEEKS = 8;
/** Learner errors; INFRA_ERROR is a grading failure, not a learner mistake. */
export const LEARNER_ERROR_TYPES = ['SYNTAX_ERROR', 'COMPILE_ERROR', 'RUNTIME_ERROR', 'TIMEOUT', 'WRONG_OUTPUT', 'AST_VALIDATION_ERROR'] as const;

export interface CourseShape {
    id: string;
    title: string;
    level: string;
    lessonIds: string[];
    exercises: { id: string; title: string; lessonTitle: string }[];
}

export interface LearningInput {
    courses: CourseShape[];
    enrollments: { userId: string; courseId: string }[];
    lessonProgress: { userId: string; lessonId: string; isCompleted: boolean }[];
    certificates: { userId: string; courseId: string }[];
    /** Every (learner, exercise) pair that has at least one submission, any time. */
    attemptedPairs: { userId: string; exerciseId: string }[];
    /** Course submissions from the start of the cohort period (covers the report window too). */
    submissions: { userId: string; exerciseId: string; status: string; submittedAt: Date }[];
    /** Any learning activity (course or practice submission, lesson progress) since the cohort period began. */
    activity: { userId: string; at: Date }[];
    /** Earliest known activity per learner, any time. */
    firstActivity: { userId: string; at: Date }[];
    /** Real learning interactions in the report window. */
    interactions: { errorType: string | null; hintCount: number; submittedAt: Date }[];
}

export interface FunnelStage {
    key: 'joined' | 'started' | 'halfway' | 'completed' | 'certified';
    count: number;
}

export interface CohortRow {
    /** Monday of the cohort week, yyyy-mm-dd (Vietnam time). */
    week: string;
    size: number;
    /** Share (0-100) of the cohort active k weeks after its first week; null = week not reached yet. */
    retention: (number | null)[];
}

export interface HardExercise {
    exerciseId: string;
    title: string;
    lessonTitle: string;
    courseTitle: string;
    learners: number;
    passedLearners: number;
    passRate: number;
    ciLow: number;
    ciHigh: number;
    medianAttemptsToPass: number | null;
}

export interface CourseComparison {
    id: string;
    title: string;
    level: string;
    enrolled: number;
    /** Learners enrolled in the course or with any activity in it (all time). */
    participants: number;
    activeLearners: number;
    submissions: number;
    passRate: number | null;
    gradedSubmissions: number;
    avgProgress: number | null;
    certified: number;
}

export interface LearningReport {
    range: ReportRange;
    generatedAt: string;
    funnel: FunnelStage[];
    cohorts: CohortRow[];
    hardest: { items: HardExercise[]; rankedExercises: number; belowMinSample: number; minLearners: number };
    errors: {
        total: number;
        byType: { type: string; count: number; share: number }[];
        infraErrors: number;
        interactions: number;
        withHintsShare: number | null;
    };
    courses: CourseComparison[];
}

/** Wilson score interval (95%) for a binomial proportion, in percent. */
export function wilsonInterval(successes: number, trials: number, z = 1.96) {
    if (trials === 0) return { low: 0, high: 100 };
    const p = successes / trials;
    const z2 = z * z;
    const centre = (p + z2 / (2 * trials)) / (1 + z2 / trials);
    const margin = (z * Math.sqrt((p * (1 - p)) / trials + z2 / (4 * trials * trials))) / (1 + z2 / trials);
    return { low: Math.max(0, (centre - margin) * 100), high: Math.min(100, (centre + margin) * 100) };
}

const round1 = (value: number) => Math.round(value * 10) / 10;

function median(values: number[]) {
    if (values.length === 0) return null;
    const sorted = [...values].sort((a, b) => a - b);
    const middle = Math.floor(sorted.length / 2);
    return sorted.length % 2 === 1 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2;
}

/** Monday (yyyy-mm-dd) of the Vietnam-time week containing a day key. */
export function weekOf(dayKey: string) {
    const date = new Date(`${dayKey}T00:00:00Z`);
    const shift = (date.getUTCDay() + 6) % 7; // Monday = 0
    date.setUTCDate(date.getUTCDate() - shift);
    return date.toISOString().slice(0, 10);
}

function addWeeks(week: string, count: number) {
    const date = new Date(`${week}T00:00:00Z`);
    date.setUTCDate(date.getUTCDate() + count * 7);
    return date.toISOString().slice(0, 10);
}

export function buildLearningReport(input: LearningInput, range: ReportRange, now: Date): LearningReport {
    const { currentDays } = reportWindows(range, now);
    const inWindow = new Set(currentDays);
    const pair = (a: string, b: string) => `${a}|${b}`;

    // ---- Funnel: one row per (learner, course) participant ----
    const lessonCourse = new Map<string, string>();
    const exerciseCourse = new Map<string, CourseShape>();
    const exerciseInfo = new Map<string, { title: string; lessonTitle: string; courseTitle: string }>();
    input.courses.forEach((course) => {
        course.lessonIds.forEach((lessonId) => lessonCourse.set(lessonId, course.id));
        course.exercises.forEach((exercise) => {
            exerciseCourse.set(exercise.id, course);
            exerciseInfo.set(exercise.id, { title: exercise.title, lessonTitle: exercise.lessonTitle, courseTitle: course.title });
        });
    });
    const lessonTotals = new Map(input.courses.map((course) => [course.id, course.lessonIds.length]));

    const started = new Set<string>();
    const completedLessons = new Map<string, number>();
    input.lessonProgress.forEach((row) => {
        const courseId = lessonCourse.get(row.lessonId);
        if (!courseId) return;
        const key = pair(row.userId, courseId);
        started.add(key);
        if (row.isCompleted) completedLessons.set(key, (completedLessons.get(key) ?? 0) + 1);
    });
    input.attemptedPairs.forEach((row) => {
        const course = exerciseCourse.get(row.exerciseId);
        if (course) started.add(pair(row.userId, course.id));
    });
    const certified = new Set(input.certificates.map((row) => pair(row.userId, row.courseId)));

    // Learners often study a course without pressing "enroll", so a participant is a
    // (learner, course) pair that is enrolled OR has any lesson progress / submission in it.
    const enrolledPairs = new Set(input.enrollments.map((row) => pair(row.userId, row.courseId)));
    const participants = new Set([...enrolledPairs, ...started]);
    const funnelCounts = { joined: 0, started: 0, halfway: 0, completed: 0, certified: 0 };
    const participantsByCourse = new Map<string, string[]>();
    const enrolledCount = new Map<string, number>();
    input.enrollments.forEach((row) => enrolledCount.set(row.courseId, (enrolledCount.get(row.courseId) ?? 0) + 1));
    participants.forEach((key) => {
        const [userId, courseId] = key.split('|');
        const total = lessonTotals.get(courseId) ?? 0;
        const done = completedLessons.get(key) ?? 0;
        funnelCounts.joined += 1;
        if (started.has(key)) funnelCounts.started += 1;
        if (total > 0 && done / total >= 0.5) funnelCounts.halfway += 1;
        if (total > 0 && done >= total) funnelCounts.completed += 1;
        if (certified.has(key)) funnelCounts.certified += 1;
        participantsByCourse.set(courseId, [...(participantsByCourse.get(courseId) ?? []), userId]);
    });
    const funnel: FunnelStage[] = (['joined', 'started', 'halfway', 'completed', 'certified'] as const)
        .map((key) => ({ key, count: funnelCounts[key] }));

    // ---- Weekly cohorts by first activity ----
    const thisWeek = weekOf(reportDayKey(now));
    const firstWeek = addWeeks(thisWeek, -(COHORT_WEEKS - 1));
    const cohortOf = new Map<string, string>();
    input.firstActivity.forEach((row) => {
        const week = weekOf(reportDayKey(row.at));
        if (week >= firstWeek) cohortOf.set(row.userId, week);
    });
    const activeWeeks = new Map<string, Set<string>>();
    input.activity.forEach((row) => {
        const week = weekOf(reportDayKey(row.at));
        const set = activeWeeks.get(row.userId) ?? new Set<string>();
        set.add(week);
        activeWeeks.set(row.userId, set);
    });
    const cohorts: CohortRow[] = [];
    for (let index = 0; index < COHORT_WEEKS; index += 1) {
        const week = addWeeks(firstWeek, index);
        const members = [...cohortOf.entries()].filter(([, cohort]) => cohort === week).map(([userId]) => userId);
        const retention: (number | null)[] = [];
        for (let offset = 0; offset < COHORT_WEEKS; offset += 1) {
            const target = addWeeks(week, offset);
            if (target > thisWeek) {
                retention.push(null);
                continue;
            }
            const active = members.filter((userId) => activeWeeks.get(userId)?.has(target)).length;
            retention.push(members.length > 0 ? round1((active / members.length) * 100) : null);
        }
        cohorts.push({ week, size: members.length, retention });
    }

    // ---- Hardest exercises in the window ----
    const windowSubmissions = input.submissions
        .filter((row) => inWindow.has(reportDayKey(row.submittedAt)))
        .sort((a, b) => a.submittedAt.getTime() - b.submittedAt.getTime());
    const perExercise = new Map<string, Map<string, { attempts: number; passedAfter: number | null }>>();
    windowSubmissions.forEach((row) => {
        if (row.status !== 'PASSED' && row.status !== 'FAILED') return;
        const learners = perExercise.get(row.exerciseId) ?? new Map();
        const state = learners.get(row.userId) ?? { attempts: 0, passedAfter: null };
        if (state.passedAfter === null) {
            state.attempts += 1;
            if (row.status === 'PASSED') state.passedAfter = state.attempts;
        }
        learners.set(row.userId, state);
        perExercise.set(row.exerciseId, learners);
    });
    let belowMinSample = 0;
    const ranked: HardExercise[] = [];
    perExercise.forEach((learners, exerciseId) => {
        const info = exerciseInfo.get(exerciseId);
        if (!info) return;
        if (learners.size < MIN_EXERCISE_LEARNERS) {
            belowMinSample += 1;
            return;
        }
        const states = [...learners.values()];
        const passed = states.filter((state) => state.passedAfter !== null);
        const interval = wilsonInterval(passed.length, states.length);
        ranked.push({
            exerciseId,
            ...info,
            learners: states.length,
            passedLearners: passed.length,
            passRate: round1((passed.length / states.length) * 100),
            ciLow: round1(interval.low),
            ciHigh: round1(interval.high),
            medianAttemptsToPass: median(passed.map((state) => state.passedAfter as number)),
        });
    });
    // Rank by the optimistic bound: an exercise is "hard" only if even its upper bound is low.
    ranked.sort((a, b) => a.ciHigh - b.ciHigh || a.passRate - b.passRate || b.learners - a.learners);

    // ---- Error types in the window ----
    const windowInteractions = input.interactions.filter((row) => inWindow.has(reportDayKey(row.submittedAt)));
    const errorCounts = new Map<string, number>();
    let infraErrors = 0;
    windowInteractions.forEach((row) => {
        if (!row.errorType) return;
        if (row.errorType === 'INFRA_ERROR') {
            infraErrors += 1;
            return;
        }
        errorCounts.set(row.errorType, (errorCounts.get(row.errorType) ?? 0) + 1);
    });
    const totalErrors = [...errorCounts.values()].reduce((sum, count) => sum + count, 0);
    const byType = [...errorCounts.entries()]
        .map(([type, count]) => ({ type, count, share: round1((count / totalErrors) * 100) }))
        .sort((a, b) => b.count - a.count);

    // ---- Course comparison ----
    const courseWindow = new Map<string, { learners: Set<string>; submissions: number; graded: number; passed: number }>();
    windowSubmissions.forEach((row) => {
        const course = exerciseCourse.get(row.exerciseId);
        if (!course) return;
        const stats = courseWindow.get(course.id) ?? { learners: new Set<string>(), submissions: 0, graded: 0, passed: 0 };
        stats.learners.add(row.userId);
        stats.submissions += 1;
        if (row.status === 'PASSED' || row.status === 'FAILED') stats.graded += 1;
        if (row.status === 'PASSED') stats.passed += 1;
        courseWindow.set(course.id, stats);
    });
    const courses: CourseComparison[] = input.courses.map((course) => {
        const stats = courseWindow.get(course.id);
        const members = participantsByCourse.get(course.id) ?? [];
        const total = course.lessonIds.length;
        const progress = total > 0 && members.length > 0
            ? members.reduce((sum, userId) => sum + Math.min(1, (completedLessons.get(pair(userId, course.id)) ?? 0) / total), 0) / members.length
            : null;
        return {
            id: course.id,
            title: course.title,
            level: course.level,
            enrolled: enrolledCount.get(course.id) ?? 0,
            participants: members.length,
            activeLearners: stats?.learners.size ?? 0,
            submissions: stats?.submissions ?? 0,
            gradedSubmissions: stats?.graded ?? 0,
            passRate: stats && stats.graded > 0 ? round1((stats.passed / stats.graded) * 100) : null,
            avgProgress: progress === null ? null : round1(progress * 100),
            certified: members.filter((userId) => certified.has(pair(userId, course.id))).length,
        };
    }).sort((a, b) => b.activeLearners - a.activeLearners || b.participants - a.participants);

    return {
        range,
        generatedAt: now.toISOString(),
        funnel,
        cohorts,
        hardest: { items: ranked.slice(0, HARDEST_LIMIT), rankedExercises: ranked.length, belowMinSample, minLearners: MIN_EXERCISE_LEARNERS },
        errors: {
            total: totalErrors,
            byType,
            infraErrors,
            interactions: windowInteractions.length,
            withHintsShare: windowInteractions.length > 0
                ? round1((windowInteractions.filter((row) => row.hintCount > 0).length / windowInteractions.length) * 100)
                : null,
        },
        courses,
    };
}
