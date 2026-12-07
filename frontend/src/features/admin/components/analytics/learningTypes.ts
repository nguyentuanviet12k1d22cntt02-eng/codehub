/** Mirrors backend/src/modules/admin/analyticsLearning.ts (GET /api/admin/analytics/learning). */
import type { ReportRange } from './reportTypes';

export type FunnelKey = 'joined' | 'started' | 'halfway' | 'completed' | 'certified';

export interface CohortRow {
    /** Monday of the cohort week, yyyy-mm-dd. */
    week: string;
    size: number;
    /** 0-100 per week offset; null = that week has not come yet (or empty cohort). */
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

export interface CourseComparisonRow {
    id: string;
    title: string;
    level: string;
    enrolled: number;
    participants: number;
    activeLearners: number;
    submissions: number;
    gradedSubmissions: number;
    passRate: number | null;
    avgProgress: number | null;
    certified: number;
}

export interface LearningReport {
    range: ReportRange;
    generatedAt: string;
    funnel: { key: FunnelKey; count: number }[];
    cohorts: CohortRow[];
    hardest: { items: HardExercise[]; rankedExercises: number; belowMinSample: number; minLearners: number };
    errors: {
        total: number;
        byType: { type: string; count: number; share: number }[];
        infraErrors: number;
        interactions: number;
        withHintsShare: number | null;
    };
    courses: CourseComparisonRow[];
}

export const FUNNEL_LABELS: Record<FunnelKey, { label: string; hint: string }> = {
    joined: { label: 'Tham gia khóa', hint: 'Đã ghi danh hoặc đã có hoạt động trong khóa' },
    started: { label: 'Bắt đầu học', hint: 'Có tiến độ bài học hoặc đã nộp bài tập của khóa' },
    halfway: { label: 'Hoàn thành ≥ 50%', hint: 'Đã hoàn thành ít nhất một nửa số bài học' },
    completed: { label: 'Hoàn thành khóa', hint: 'Đã hoàn thành tất cả bài học' },
    certified: { label: 'Nhận chứng chỉ', hint: 'Đã được cấp chứng chỉ của khóa' },
};

export const ERROR_LABELS: Record<string, { label: string; color: string }> = {
    WRONG_OUTPUT: { label: 'Sai kết quả', color: '#8b5cf6' },
    RUNTIME_ERROR: { label: 'Lỗi khi chạy', color: '#f43f5e' },
    SYNTAX_ERROR: { label: 'Lỗi cú pháp', color: '#f59e0b' },
    COMPILE_ERROR: { label: 'Lỗi biên dịch', color: '#0ea5e9' },
    TIMEOUT: { label: 'Quá thời gian', color: '#64748b' },
    AST_VALIDATION_ERROR: { label: 'Sai yêu cầu cấu trúc', color: '#10b981' },
};

export const LEVEL_LABELS: Record<string, string> = {
    BASIC: 'Cơ bản',
    INTERMEDIATE: 'Trung cấp',
    ADVANCED: 'Nâng cao',
};

const percentFormatter = new Intl.NumberFormat('vi-VN', { maximumFractionDigits: 1 });
export const formatPercent = (value: number | null) => (value === null ? '—' : `${percentFormatter.format(value)}%`);
export const formatCount = (value: number) => percentFormatter.format(value);
