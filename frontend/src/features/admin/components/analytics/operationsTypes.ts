/** Mirrors backend/src/modules/admin/analyticsOperations.ts (GET /api/admin/analytics/operations). */
import type { ReportRange } from './reportTypes';

export interface ProviderHealth {
    provider: string;
    calls: number;
    failed: number;
    failureRate: number;
    p95LatencyMs: number | null;
}

export interface LeaderboardRow {
    userId: string;
    username: string;
    solved: number;
    activeDays: number;
    submissions: number;
    passRate: number | null;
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
        cells: number[][];
        total: number;
        peak: { weekday: number; hour: number; count: number } | null;
    };
    leaderboard: LeaderboardRow[];
    signups: {
        students: number;
        previousStudents: number;
        staff: number;
        series: { date: string; students: number; staff: number }[];
    };
}

export const WEEKDAY_LABELS = ['Thứ Hai', 'Thứ Ba', 'Thứ Tư', 'Thứ Năm', 'Thứ Sáu', 'Thứ Bảy', 'Chủ nhật'];
export const WEEKDAY_SHORT = ['T2', 'T3', 'T4', 'T5', 'T6', 'T7', 'CN'];

const HTTP_LABELS: Record<number, string> = {
    200: 'Phản hồi không dùng được',
    400: 'Yêu cầu sai',
    401: 'Khóa API không hợp lệ',
    403: 'Bị từ chối',
    404: 'Không tìm thấy model',
    408: 'Hết thời gian chờ',
    429: 'Vượt giới hạn gọi',
    500: 'Lỗi máy chủ nhà cung cấp',
    502: 'Cổng lỗi',
    503: 'Dịch vụ quá tải',
    504: 'Hết thời gian chờ cổng',
};
export const httpLabel = (code: number) => HTTP_LABELS[code] ?? (code >= 500 ? 'Lỗi máy chủ' : code >= 400 ? 'Lỗi yêu cầu' : 'Lỗi khác');

/** "2,9 giây" or "850 ms". */
export function formatLatency(ms: number | null) {
    if (ms === null) return '—';
    if (ms >= 1000) return `${new Intl.NumberFormat('vi-VN', { maximumFractionDigits: 1 }).format(ms / 1000)} giây`;
    return `${Math.round(ms)} ms`;
}
