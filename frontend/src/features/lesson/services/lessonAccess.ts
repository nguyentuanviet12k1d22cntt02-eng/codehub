import axios from 'axios';
import { API_BASE_URL } from '../../../config/api';

/** Khoá bài tuần tự — kiểu dữ liệu server trả về (spec lesson-sequential-unlock-2026-12-06). */
export type LessonAccessState = 'COMPLETED' | 'CURRENT' | 'AVAILABLE' | 'LOCKED';

export interface LessonRef { id: string; lessonId: string | null; title: string }

export interface LessonAccess {
    state: LessonAccessState;
    reason?: string;
    blockedBy?: LessonRef;
}

export interface LessonCompletion {
    completed: boolean;
    source: 'LEGACY' | 'EVIDENCE' | 'ADMIN' | null;
    requirements: {
        read: { required: boolean; done: boolean };
        quiz: { required: boolean; threshold: number; bestScore: number | null; done: boolean };
        exercises: { required: boolean; passed: number; total: number; items: { id: string; title: string; passed: boolean }[] };
    };
}

export interface LockedLessonInfo {
    code: 'LESSON_LOCKED' | 'LOGIN_REQUIRED';
    courseId: string | null;
    blockedBy: LessonRef | null;
}

/** Đọc lỗi 401/403 khoá bài từ axios; trả null nếu là lỗi khác. */
export function lockedLessonInfo(error: unknown): LockedLessonInfo | null {
    const data = axios.isAxiosError(error) ? error.response?.data : null;
    if (!data || (data.code !== 'LESSON_LOCKED' && data.code !== 'LOGIN_REQUIRED')) return null;
    return { code: data.code, courseId: data.courseId ?? null, blockedBy: data.blockedBy ?? null };
}

export function authHeaders(): Record<string, string> {
    const token = localStorage.getItem('token');
    return token ? { Authorization: `Bearer ${token}` } : {};
}

export async function fetchLessonCompletion(lessonId: string, signal?: AbortSignal): Promise<LessonCompletion> {
    const response = await axios.get<LessonCompletion>(`${API_BASE_URL}/api/auth/lessons/${lessonId}/completion`, { headers: authHeaders(), signal });
    return response.data;
}

export type CompleteLessonResult =
    | { ok: true; completion: LessonCompletion }
    | { ok: false; completion: LessonCompletion | null; locked: LockedLessonInfo | null };

/** "Hoàn thành bài học": server ghi đã đọc rồi tự xét điều kiện (409 nếu còn thiếu). */
export async function completeLesson(lessonId: string): Promise<CompleteLessonResult> {
    try {
        const response = await axios.post(`${API_BASE_URL}/api/auth/lessons/${lessonId}/complete`, {}, { headers: authHeaders() });
        return { ok: true, completion: response.data.completion };
    } catch (error) {
        const data = axios.isAxiosError(error) ? error.response?.data : null;
        if (data?.code === 'REQUIREMENTS_NOT_MET') return { ok: false, completion: data.completion ?? null, locked: null };
        const locked = lockedLessonInfo(error);
        if (locked) return { ok: false, completion: null, locked };
        throw error;
    }
}

/** Danh sách việc còn thiếu, dạng câu ngắn cho giao diện. */
export function missingRequirements(completion: LessonCompletion): string[] {
    const { read, quiz, exercises } = completion.requirements;
    const missing: string[] = [];
    if (read.required && !read.done) missing.push('Đọc xong bài và bấm "Hoàn thành bài học"');
    if (quiz.required && !quiz.done) {
        const best = quiz.bestScore === null ? 'chưa làm' : `cao nhất ${Math.round(quiz.bestScore * 100)}%`;
        missing.push(`Trắc nghiệm đạt từ ${Math.round(quiz.threshold * 100)}% (${best})`);
    }
    if (exercises.required && exercises.passed < exercises.total) {
        missing.push(`Qua tất cả bài tập code (${exercises.passed}/${exercises.total})`);
    }
    return missing;
}
