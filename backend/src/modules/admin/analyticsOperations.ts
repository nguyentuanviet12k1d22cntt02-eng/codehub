/**
 * Pure calculations behind GET /api/admin/analytics/operations:
 * AI provider health, grading health, when learners study (weekday x hour),
 * a leaderboard for the window and new sign-ups.
 */
import { REPORT_TIME_ZONE, reportDayKey, reportWindows } from './analyticsReport';
import type { ReportRange } from './analyticsReport';

/** A PENDING submission older than this is considered stuck in the grader. */
export const STUCK_PENDING_MINUTES = 10;
export const LEADERBOARD_LIMIT = 10;

export interface AICallRow {
    provider: string;
    status: string;
    statusCode: number;
    latencyMs: number;
    createdAt: Date;
}

export interface GradedRow {
    userId: string;
    /** Exercise id for course work, problem id for practice. */
    itemId: string;
    kind: 'course' | 'practice';
    status: string;
    runtime: number | null;
    submittedAt: Date;
}

export interface OperationsInput {
    aiCalls: AICallRow[];
    /** Course and practice submissions by students since the start of the previous window. */
    submissions: GradedRow[];
    /** Lesson progress updates by students (only used for activity). */
    lessonActivity: { userId: string; at: Date }[];
    /** Real learning interactions in the window: only the error type matters here. */
    interactions: { errorType: string | null; submittedAt: Date }[];
    students: { id: string; username: string }[];
    signups: { role: string; createdAt: Date }[];
}

export interface ProviderHealth {
    provider: string;
    calls: number;
    failed: number;
    failureRate: number;
    p95LatencyMs: number | null;
}

export interface OperationsReport {
    range: ReportRange;
    generatedAt: string;
    ai: {
        calls: number;
        previousCalls: number;
        successRate: number | null;
        previousSuccessRate: number | null;
        p50LatencyMs: number | null;
        p95LatencyMs: number | null;
        byProvider: ProviderHealth[];
        topErrors: { statusCode: number; count: number }[];
        series: { date: string; calls: number; failed: number }[];
    };
    grading: {
        submissions: number;
        stuckPending: number;
        stuckAfterMinutes: number;
        runtimeP50Ms: number | null;
        runtimeP95Ms: number | null;
        runtimeN: number;
        infraErrors: number;
        interactions: number;
        infraRate: number | null;
    };
    heatmap: {
        /** cells[weekday][hour], weekday 0 = Monday, Vietnam time. */
        cells: number[][];
        total: number;
        peak: { weekday: number; hour: number; count: number } | null;
    };
    leaderboard: {
        userId: string;
        username: string;
        solved: number;
        activeDays: number;
        submissions: number;
        passRate: number | null;
    }[];
    signups: {
        students: number;
        previousStudents: number;
        staff: number;
        series: { date: string; students: number; staff: number }[];
    };
}

const round1 = (value: number) => Math.round(value * 10) / 10;

/** Nearest-rank percentile (p in 0-100). */
export function percentile(values: number[], p: number) {
    if (values.length === 0) return null;
    const sorted = [...values].sort((a, b) => a - b);
    const rank = Math.max(1, Math.ceil((p / 100) * sorted.length));
    return sorted[rank - 1];
}

const weekdayHourFormat = new Intl.DateTimeFormat('en-US', {
    timeZone: REPORT_TIME_ZONE,
    weekday: 'short',
    hour: '2-digit',
    hourCycle: 'h23',
});
const WEEKDAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

/** [weekday (0 = Monday), hour] of an instant in Vietnam time. */
export function weekdayHour(date: Date): [number, number] {
    const parts = weekdayHourFormat.formatToParts(date);
    const weekday = WEEKDAYS.indexOf(parts.find((part) => part.type === 'weekday')?.value ?? 'Mon');
    const hour = Number(parts.find((part) => part.type === 'hour')?.value ?? 0) % 24;
    return [weekday, hour];
}

export function buildOperationsReport(input: OperationsInput, range: ReportRange, now: Date): OperationsReport {
    const { previousDays, currentDays } = reportWindows(range, now);
    const current = new Set(currentDays);
    const previous = new Set(previousDays);
    const inCurrent = (date: Date) => current.has(reportDayKey(date));
    const inPrevious = (date: Date) => previous.has(reportDayKey(date));

    // ---- AI providers ----
    const aiNow = input.aiCalls.filter((row) => inCurrent(row.createdAt));
    const aiBefore = input.aiCalls.filter((row) => inPrevious(row.createdAt));
    const isFailure = (row: AICallRow) => row.status !== 'SUCCESS';
    const successRate = (rows: AICallRow[]) =>
        rows.length > 0 ? round1((rows.filter((row) => !isFailure(row)).length / rows.length) * 100) : null;
    const okLatencies = (rows: AICallRow[]) => rows.filter((row) => !isFailure(row) && row.latencyMs > 0).map((row) => row.latencyMs);

    const providers = new Map<string, AICallRow[]>();
    aiNow.forEach((row) => providers.set(row.provider, [...(providers.get(row.provider) ?? []), row]));
    const byProvider: ProviderHealth[] = [...providers.entries()].map(([provider, rows]) => {
        const failed = rows.filter(isFailure).length;
        return { provider, calls: rows.length, failed, failureRate: round1((failed / rows.length) * 100), p95LatencyMs: percentile(okLatencies(rows), 95) };
    }).sort((a, b) => b.calls - a.calls);

    const errorCodes = new Map<number, number>();
    aiNow.filter(isFailure).forEach((row) => errorCodes.set(row.statusCode, (errorCodes.get(row.statusCode) ?? 0) + 1));
    const aiSeries = new Map(currentDays.map((date) => [date, { date, calls: 0, failed: 0 }]));
    aiNow.forEach((row) => {
        const point = aiSeries.get(reportDayKey(row.createdAt));
        if (!point) return;
        point.calls += 1;
        if (isFailure(row)) point.failed += 1;
    });

    // ---- Grading ----
    const windowSubmissions = input.submissions.filter((row) => inCurrent(row.submittedAt));
    const stuckBefore = now.getTime() - STUCK_PENDING_MINUTES * 60 * 1000;
    const runtimes = windowSubmissions
        .filter((row) => row.status !== 'PENDING' && row.runtime !== null && row.runtime > 0)
        .map((row) => row.runtime as number);
    const windowInteractions = input.interactions.filter((row) => inCurrent(row.submittedAt));
    const infraErrors = windowInteractions.filter((row) => row.errorType === 'INFRA_ERROR').length;
    const p50Runtime = percentile(runtimes, 50);
    const p95Runtime = percentile(runtimes, 95);

    // ---- When learners study ----
    const cells = Array.from({ length: 7 }, () => Array.from({ length: 24 }, () => 0));
    const activity = [
        ...windowSubmissions.map((row) => ({ userId: row.userId, at: row.submittedAt })),
        ...input.lessonActivity.filter((row) => inCurrent(row.at)),
    ];
    activity.forEach((row) => {
        const [weekday, hour] = weekdayHour(row.at);
        if (weekday >= 0) cells[weekday][hour] += 1;
    });
    let peak: OperationsReport['heatmap']['peak'] = null;
    cells.forEach((hours, weekday) => hours.forEach((count, hour) => {
        if (count > 0 && (!peak || count > peak.count)) peak = { weekday, hour, count };
    }));

    // ---- Leaderboard ----
    const names = new Map(input.students.map((student) => [student.id, student.username]));
    const perLearner = new Map<string, { solved: Set<string>; days: Set<string>; submissions: number; graded: number; passed: number }>();
    activity.forEach((row) => {
        const stats = perLearner.get(row.userId) ?? { solved: new Set<string>(), days: new Set<string>(), submissions: 0, graded: 0, passed: 0 };
        stats.days.add(reportDayKey(row.at));
        perLearner.set(row.userId, stats);
    });
    windowSubmissions.forEach((row) => {
        const stats = perLearner.get(row.userId);
        if (!stats) return;
        stats.submissions += 1;
        if (row.status === 'PASSED' || row.status === 'FAILED') stats.graded += 1;
        if (row.status === 'PASSED') {
            stats.passed += 1;
            stats.solved.add(`${row.kind}:${row.itemId}`);
        }
    });
    const leaderboard = [...perLearner.entries()]
        .filter(([userId]) => names.has(userId))
        .map(([userId, stats]) => ({
            userId,
            username: names.get(userId) as string,
            solved: stats.solved.size,
            activeDays: stats.days.size,
            submissions: stats.submissions,
            passRate: stats.graded > 0 ? round1((stats.passed / stats.graded) * 100) : null,
        }))
        .sort((a, b) => b.solved - a.solved || b.activeDays - a.activeDays || a.submissions - b.submissions || a.username.localeCompare(b.username))
        .slice(0, LEADERBOARD_LIMIT);

    // ---- Sign-ups ----
    const signupSeries = new Map(currentDays.map((date) => [date, { date, students: 0, staff: 0 }]));
    let previousStudents = 0;
    input.signups.forEach((row) => {
        const isStudent = row.role === 'STUDENT';
        if (inPrevious(row.createdAt)) {
            if (isStudent) previousStudents += 1;
            return;
        }
        const point = signupSeries.get(reportDayKey(row.createdAt));
        if (!point) return;
        if (isStudent) point.students += 1;
        else point.staff += 1;
    });
    const signupDays = [...signupSeries.values()];

    return {
        range,
        generatedAt: now.toISOString(),
        ai: {
            calls: aiNow.length,
            previousCalls: aiBefore.length,
            successRate: successRate(aiNow),
            previousSuccessRate: successRate(aiBefore),
            p50LatencyMs: percentile(okLatencies(aiNow), 50),
            p95LatencyMs: percentile(okLatencies(aiNow), 95),
            byProvider,
            topErrors: [...errorCodes.entries()].map(([statusCode, count]) => ({ statusCode, count })).sort((a, b) => b.count - a.count).slice(0, 5),
            series: [...aiSeries.values()],
        },
        grading: {
            submissions: windowSubmissions.length,
            stuckPending: windowSubmissions.filter((row) => row.status === 'PENDING' && row.submittedAt.getTime() < stuckBefore).length,
            stuckAfterMinutes: STUCK_PENDING_MINUTES,
            runtimeP50Ms: p50Runtime === null ? null : round1(p50Runtime),
            runtimeP95Ms: p95Runtime === null ? null : round1(p95Runtime),
            runtimeN: runtimes.length,
            infraErrors,
            interactions: windowInteractions.length,
            infraRate: windowInteractions.length > 0 ? round1((infraErrors / windowInteractions.length) * 100) : null,
        },
        heatmap: { cells, total: activity.length, peak },
        leaderboard,
        signups: {
            students: signupDays.reduce((sum, day) => sum + day.students, 0),
            previousStudents,
            staff: signupDays.reduce((sum, day) => sum + day.staff, 0),
            series: signupDays,
        },
    };
}
