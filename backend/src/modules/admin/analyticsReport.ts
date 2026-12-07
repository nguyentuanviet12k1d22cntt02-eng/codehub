/**
 * Pure calculations behind GET /api/admin/analytics/report.
 *
 * Every metric compares the selected window (the last `rangeDays` calendar days in
 * Vietnam time, today included) with the window of the same length right before it.
 */

export const REPORT_RANGES = [7, 30, 90] as const;
export type ReportRange = (typeof REPORT_RANGES)[number];
export const REPORT_TIME_ZONE = 'Asia/Ho_Chi_Minh';

const dayKeyFormat = new Intl.DateTimeFormat('en-CA', {
    timeZone: REPORT_TIME_ZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
});

/** yyyy-mm-dd of the instant in Vietnam time. */
export const reportDayKey = (date: Date) => dayKeyFormat.format(date);

export interface ActivityEvent {
    userId: string;
    at: Date;
    kind: 'course' | 'practice' | 'lesson';
}

export interface CourseSubmissionRow {
    userId: string;
    exerciseId: string;
    status: string;
    submittedAt: Date;
}

export interface InteractionRow {
    userId: string;
    submittedAt: Date;
    activeTimeSeconds: number | null;
}

export interface ReportInput {
    /** Course submissions, practice submissions and lesson progress updates by students. */
    events: ActivityEvent[];
    /** Course submissions by students from the start of the previous window. */
    courseSubmissions: CourseSubmissionRow[];
    /** "userId|exerciseId" pairs with a submission before the previous window started. */
    priorPairs: Set<string>;
    /** Real (non-synthetic) learning interactions by students. */
    interactions: InteractionRow[];
}

export interface MetricPair {
    value: number | null;
    previous: number | null;
}

export interface ReportDay {
    date: string;
    activeLearners: number;
    submissions: number;
    firstAttempts: number;
    firstAttemptPasses: number;
    activeMinutes: number;
}

export interface AnalyticsReport {
    range: ReportRange;
    timeZone: string;
    generatedAt: string;
    current: { from: string; to: string };
    previous: { from: string; to: string };
    kpis: {
        activeLearners: MetricPair;
        avgDailyActive: MetricPair;
        stickiness: MetricPair;
        submissions: MetricPair & { course: number; practice: number };
        firstAttemptPassRate: MetricPair & { n: number; previousN: number };
        medianActiveMinutes: MetricPair & { n: number; previousN: number };
    };
    series: ReportDay[];
}

export function isReportRange(value: number): value is ReportRange {
    return (REPORT_RANGES as readonly number[]).includes(value);
}

/** Calendar days (oldest first) for the current window and the one before it. */
export function reportWindows(range: ReportRange, now: Date) {
    const days: string[] = [];
    // Step back in 24h hops from noon-ish of today; day keys are taken in Vietnam time.
    for (let offset = range * 2 - 1; offset >= 0; offset -= 1) {
        days.push(reportDayKey(new Date(now.getTime() - offset * 24 * 60 * 60 * 1000)));
    }
    return { previousDays: days.slice(0, range), currentDays: days.slice(range) };
}

const round1 = (value: number) => Math.round(value * 10) / 10;

function median(values: number[]) {
    if (values.length === 0) return null;
    const sorted = [...values].sort((a, b) => a - b);
    const middle = Math.floor(sorted.length / 2);
    return sorted.length % 2 === 1 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2;
}

export function buildAnalyticsReport(input: ReportInput, range: ReportRange, now: Date): AnalyticsReport {
    const { previousDays, currentDays } = reportWindows(range, now);
    const windowOf = new Map<string, 'current' | 'previous'>();
    previousDays.forEach((day) => windowOf.set(day, 'previous'));
    currentDays.forEach((day) => windowOf.set(day, 'current'));

    const series = new Map<string, ReportDay & { learners: Set<string> }>(
        currentDays.map((date) => [date, { date, activeLearners: 0, submissions: 0, firstAttempts: 0, firstAttemptPasses: 0, activeMinutes: 0, learners: new Set<string>() }]),
    );
    const dailyLearners = { current: new Map<string, Set<string>>(), previous: new Map<string, Set<string>>() };
    const learners = { current: new Set<string>(), previous: new Set<string>() };
    const submissions = { current: { course: 0, practice: 0 }, previous: { course: 0, practice: 0 } };

    for (const event of input.events) {
        const day = reportDayKey(event.at);
        const window = windowOf.get(day);
        if (!window) continue;
        learners[window].add(event.userId);
        const perDay = dailyLearners[window].get(day) ?? new Set<string>();
        perDay.add(event.userId);
        dailyLearners[window].set(day, perDay);
        if (event.kind !== 'lesson') submissions[window][event.kind] += 1;
        const point = window === 'current' ? series.get(day) : undefined;
        if (point) {
            point.learners.add(event.userId);
            if (event.kind !== 'lesson') point.submissions += 1;
        }
    }

    // First attempt = the earliest submission a learner ever made on an exercise.
    const seen = new Set(input.priorPairs);
    const firstAttempts = { current: { graded: 0, passed: 0 }, previous: { graded: 0, passed: 0 } };
    const ordered = [...input.courseSubmissions].sort((a, b) => a.submittedAt.getTime() - b.submittedAt.getTime());
    for (const row of ordered) {
        const key = `${row.userId}|${row.exerciseId}`;
        if (seen.has(key)) continue;
        seen.add(key);
        if (row.status !== 'PASSED' && row.status !== 'FAILED') continue; // not graded yet
        const day = reportDayKey(row.submittedAt);
        const window = windowOf.get(day);
        if (!window) continue;
        const passed = row.status === 'PASSED';
        firstAttempts[window].graded += 1;
        if (passed) firstAttempts[window].passed += 1;
        const point = window === 'current' ? series.get(day) : undefined;
        if (point) {
            point.firstAttempts += 1;
            if (passed) point.firstAttemptPasses += 1;
        }
    }

    const activeSeconds = { current: new Map<string, number>(), previous: new Map<string, number>() };
    for (const row of input.interactions) {
        const seconds = row.activeTimeSeconds ?? 0;
        if (seconds <= 0) continue;
        const day = reportDayKey(row.submittedAt);
        const window = windowOf.get(day);
        if (!window) continue;
        activeSeconds[window].set(row.userId, (activeSeconds[window].get(row.userId) ?? 0) + seconds);
        const point = window === 'current' ? series.get(day) : undefined;
        if (point) point.activeMinutes += seconds / 60;
    }

    const avgDaily = (window: 'current' | 'previous') =>
        [...dailyLearners[window].values()].reduce((sum, set) => sum + set.size, 0) / range;
    // Share of the window's learners that show up on an average day (DAU / MAU for 30 days).
    const stickiness = (window: 'current' | 'previous') =>
        learners[window].size > 0 ? round1((avgDaily(window) / learners[window].size) * 100) : null;
    const passRate = (window: 'current' | 'previous') =>
        firstAttempts[window].graded > 0 ? Math.round((firstAttempts[window].passed / firstAttempts[window].graded) * 100) : null;
    const medianMinutes = (window: 'current' | 'previous') => {
        const value = median([...activeSeconds[window].values()]);
        return value === null ? null : round1(value / 60);
    };

    return {
        range,
        timeZone: REPORT_TIME_ZONE,
        generatedAt: now.toISOString(),
        current: { from: currentDays[0], to: currentDays[currentDays.length - 1] },
        previous: { from: previousDays[0], to: previousDays[previousDays.length - 1] },
        kpis: {
            activeLearners: { value: learners.current.size, previous: learners.previous.size },
            avgDailyActive: { value: round1(avgDaily('current')), previous: round1(avgDaily('previous')) },
            stickiness: { value: stickiness('current'), previous: stickiness('previous') },
            submissions: {
                value: submissions.current.course + submissions.current.practice,
                previous: submissions.previous.course + submissions.previous.practice,
                course: submissions.current.course,
                practice: submissions.current.practice,
            },
            firstAttemptPassRate: {
                value: passRate('current'),
                previous: passRate('previous'),
                n: firstAttempts.current.graded,
                previousN: firstAttempts.previous.graded,
            },
            medianActiveMinutes: {
                value: medianMinutes('current'),
                previous: medianMinutes('previous'),
                n: activeSeconds.current.size,
                previousN: activeSeconds.previous.size,
            },
        },
        series: [...series.values()].map(({ learners: dayLearners, activeMinutes, ...day }) => ({
            ...day,
            activeLearners: dayLearners.size,
            activeMinutes: round1(activeMinutes),
        })),
    };
}
