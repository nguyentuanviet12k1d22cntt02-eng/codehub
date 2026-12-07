/** Mirrors backend/src/modules/admin/analyticsReport.ts (GET /api/admin/analytics/report). */
export type ReportRange = 7 | 30 | 90;

export interface MetricPair {
    value: number | null;
    previous: number | null;
}

export interface ReportDay {
    /** yyyy-mm-dd in Vietnam time. */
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

export const REPORT_RANGES: { value: ReportRange; label: string }[] = [
    { value: 7, label: '7 ngày' },
    { value: 30, label: '30 ngày' },
    { value: 90, label: '90 ngày' },
];

/** Below this many observations a rate is flagged as a small sample. */
export const SMALL_SAMPLE = 20;

/** dd/mm of a yyyy-mm-dd day key, stable in any viewer time zone. */
export function formatReportDay(date: string) {
    const [, month, day] = date.split('-');
    return `${day}/${month}`;
}
