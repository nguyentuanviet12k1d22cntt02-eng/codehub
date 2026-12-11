/** Kiểu dữ liệu và hàm thuần của trang Hồ sơ học viên (admin). */

export type SupportedLanguage = 'PYTHON' | 'JAVASCRIPT' | 'CPP' | 'SQL';
export type SubmissionStatus = 'PASSED' | 'FAILED' | 'PENDING';

export interface MasteryEvidence {
    mastery: number;
    confidence: number;
    attempts: number;
    passed: number;
    failed: number;
    last_assessed_at: string | null;
    /** Chỉ có khi backend chạy evidence_policy_v5 trở lên. */
    items?: number;
    items_passed?: number;
    /** INSUFFICIENT_DATA chỉ có ở v6: kỹ năng chưa là kỹ năng chính của bài nào và bằng chứng phụ ít hơn một bài. */
    level?: 'MASTERED' | 'DEVELOPING' | 'NEEDS_SUPPORT' | 'INSUFFICIENT_DATA';
    /** Chỉ có với evidence_policy_v6: bài nhận kỹ năng làm kỹ năng chính / kỹ năng dùng trong lời giải / tiên quyết. */
    items_primary?: number;
    items_used?: number;
    /** Pha C: bài có kỹ năng này là kỹ năng phụ do người soạn khai báo. */
    items_declared?: number;
    prereq_credits?: number;
}

export interface MasteryProfile {
    evidence: Record<string, MasteryEvidence>;
    stats: { streak_days: number; overall_mastery: number | null };
}

interface SubmissionBase {
    id: string;
    status: SubmissionStatus;
    language: string;
    submittedAt: string;
}

export interface LearnerDetail {
    id: string;
    username: string;
    email: string;
    role: 'STUDENT' | 'TEACHER' | 'ADMIN';
    gender?: 'MALE' | 'FEMALE' | 'OTHER' | null;
    avatarUrl?: string | null;
    createdAt: string;
    enrollments: { id: string; enrolledAt: string; course: { id: string; title: string; level: string } }[];
    submissions: (SubmissionBase & { exercise: { title: string; difficulty: string } })[];
    practiceSubmissions: (SubmissionBase & { problem: { title: string; difficulty: string } })[];
    lessonProgress: { id: string; updatedAt: string }[];
    certificates: { id: string; issuedAt: string; course: { title: string } }[];
    _count: { submissions: number; practiceSubmissions: number };
    masteryProfile: MasteryProfile;
}

export interface LessonRef { id: string; lessonId: string | null; title: string }

export interface LessonRow {
    id: string;
    lessonId: string | null;
    title: string;
    moduleId: string;
    moduleTitle: string;
    isModulePractice: boolean;
    completed: boolean;
    access: { state: 'COMPLETED' | 'CURRENT' | 'AVAILABLE' | 'LOCKED'; reason?: string; blockedBy?: LessonRef };
    grant: { reason: string; grantedBy: { id: string; username: string | null } | null; createdAt: string } | null;
}

export interface LessonAccessResponse {
    user: { id: string; username: string; role: string };
    courses: { id: string; title: string; sequentialUnlock: boolean }[];
    courseId: string;
    enabled: boolean;
    resumeLessonId: string | null;
    lessons: LessonRow[];
}

export interface SkillGraph {
    skills: { id: string; name: string; module_id: string }[];
    modules: { id: string; name: string }[];
}

export const languageLabels: Record<SupportedLanguage, string> = {
    PYTHON: 'Python',
    JAVASCRIPT: 'JavaScript',
    CPP: 'C++',
    SQL: 'SQL',
};

export const MASTERED_FROM = 0.75;
export const DEVELOPING_FROM = 0.5;

export interface ActivityItem {
    id: string;
    title: string;
    kind: 'COURSE' | 'PRACTICE';
    difficulty: string;
    language: string;
    status: SubmissionStatus;
    submittedAt: string;
}

/** Gộp hai loại bài nộp, mới nhất trước. */
export function activityOf(user: LearnerDetail): ActivityItem[] {
    const course = user.submissions.map((item): ActivityItem => ({
        id: `course-${item.id}`, title: item.exercise.title, kind: 'COURSE', difficulty: item.exercise.difficulty,
        language: item.language, status: item.status, submittedAt: item.submittedAt,
    }));
    const practice = user.practiceSubmissions.map((item): ActivityItem => ({
        id: `practice-${item.id}`, title: item.problem.title, kind: 'PRACTICE', difficulty: item.problem.difficulty,
        language: item.language, status: item.status, submittedAt: item.submittedAt,
    }));
    return [...course, ...practice].sort((a, b) => Date.parse(b.submittedAt) - Date.parse(a.submittedAt));
}

export function lastActiveAt(user: LearnerDetail): string | null {
    const times = [
        ...user.submissions.map(item => item.submittedAt),
        ...user.practiceSubmissions.map(item => item.submittedAt),
        ...user.lessonProgress.map(item => item.updatedAt),
    ].map(value => Date.parse(value)).filter(Number.isFinite);
    return times.length ? new Date(Math.max(...times)).toISOString() : null;
}

export function relativeDay(value: string | null, now: number = Date.now()): string {
    if (!value) return 'chưa có';
    const day = (time: number) => Math.floor((time + 7 * 3600_000) / 86_400_000); // ngày theo giờ Việt Nam
    const diff = day(now) - day(Date.parse(value));
    if (diff <= 0) return 'hôm nay';
    if (diff === 1) return 'hôm qua';
    if (diff < 30) return `${diff} ngày trước`;
    return new Date(value).toLocaleDateString('vi-VN');
}

export interface DailyActivity { date: string; passed: number; failed: number }

export interface CourseSummary {
    courseId: string;
    title: string;
    completed: number;
    required: number;
    nextLesson: { id: string; title: string } | null;
    lastActivityAt: string | null;
}

export type LearnerAlert =
    | {
        type: 'STUCK'; courseId: string; lessonId: string; lessonTitle: string;
        exerciseTitle: string; failedAttempts: number; lastAttemptAt: string;
    }
    | { type: 'INACTIVE'; days: number | null };

/** GET /api/admin/users/:id/overview */
export interface LearnerOverview {
    lastActiveAt: string | null;
    streakDays: number;
    submissions: { passed: number; failed: number; pending: number };
    daily: DailyActivity[];
    courses: CourseSummary[];
    alerts: LearnerAlert[];
}

export const percentOf = (part: number, whole: number): number => (whole ? Math.round((part / whole) * 100) : 0);

export const errorMessage = (error: unknown, fallback: string): string =>
    (error as { response?: { data?: { message?: string } } })?.response?.data?.message || fallback;
