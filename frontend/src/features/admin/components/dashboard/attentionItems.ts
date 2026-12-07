import type { DailyActivity } from './TrendChart';
import type { CourseStats } from './SubmissionQuality';

export type AttentionTone = 'rose' | 'amber' | 'violet' | 'sky';
export type AttentionKind = 'failed' | 'pending' | 'weakCourse' | 'noSignups' | 'quietDays';

export interface AttentionItem {
    kind: AttentionKind;
    tone: AttentionTone;
    title: string;
    detail: string;
    to: string;
    cta: string;
}

interface AttentionInput {
    passed: number;
    failed: number;
    pending: number;
    courses: CourseStats[];
    days?: DailyActivity[];
}

/** A course needs this many graded submissions before its pass rate is worth flagging. */
const MIN_COURSE_SUBMISSIONS = 5;
/** Courses passing below this rate are flagged. */
const WEAK_COURSE_RATE = 60;
const QUIET_DAYS = 3;
export const MAX_ATTENTION_ITEMS = 3;

const numberFormatter = new Intl.NumberFormat('vi-VN');
const format = (value: number) => numberFormatter.format(value);
const percent = (value: number, base: number) => (base > 0 ? Math.round((value / base) * 100) : 0);

/** Turns dashboard numbers into at most three follow-ups, most urgent first. */
export function buildAttentionItems({ passed, failed, pending, courses, days }: AttentionInput): AttentionItem[] {
    const items: AttentionItem[] = [];
    const total = passed + failed + pending;

    if (failed > 0) {
        items.push({
            kind: 'failed',
            tone: 'rose',
            title: `${format(failed)} lượt nộp chưa đạt`,
            detail: `Chiếm ${percent(failed, total)}% tổng lượt nộp. Xem các lỗi lặp lại để hỗ trợ học viên.`,
            to: '/admin/submissions?status=FAILED',
            cta: 'Xem bài chưa đạt',
        });
    }

    if (pending > 0) {
        items.push({
            kind: 'pending',
            tone: 'amber',
            title: `${format(pending)} lượt nộp đang chờ chấm`,
            detail: 'Nếu số này không giảm, hãy kiểm tra hàng đợi chấm bài.',
            to: '/admin/submissions?status=PENDING',
            cta: 'Xem hàng chờ',
        });
    }

    const weakest = courses
        .filter((course) => course.stats.total >= MIN_COURSE_SUBMISSIONS)
        .map((course) => ({ course, rate: percent(course.stats.passed, course.stats.total) }))
        .sort((a, b) => a.rate - b.rate || b.course.stats.total - a.course.stats.total)[0];
    if (weakest && weakest.rate < WEAK_COURSE_RATE) {
        items.push({
            kind: 'weakCourse',
            tone: 'violet',
            title: `Khóa "${weakest.course.title}" có tỷ lệ đạt thấp nhất`,
            detail: `Chỉ ${weakest.rate}% trên ${format(weakest.course.stats.total)} lượt nộp đạt. Có thể bài tập đang quá khó.`,
            to: '/admin/courses',
            cta: 'Mở quản lý khóa học',
        });
    }

    if (days && days.length > 0) {
        const recent = days.slice(-QUIET_DAYS);
        if (recent.every((day) => day.submissions === 0)) {
            items.push({
                kind: 'quietDays',
                tone: 'sky',
                title: `${QUIET_DAYS} ngày gần đây chưa có lượt nộp`,
                detail: 'Học viên đang ít hoạt động. Cân nhắc gửi nhắc nhở hoặc mở bài mới.',
                to: '/admin/submissions',
                cta: 'Xem bài nộp',
            });
        }
        if (days.every((day) => day.newUsers === 0)) {
            items.push({
                kind: 'noSignups',
                tone: 'sky',
                title: `Không có tài khoản mới trong ${days.length} ngày`,
                detail: 'Lượng đăng ký đang chững lại.',
                to: '/admin/users',
                cta: 'Xem người dùng',
            });
        }
    }

    return items.slice(0, MAX_ATTENTION_ITEMS);
}
