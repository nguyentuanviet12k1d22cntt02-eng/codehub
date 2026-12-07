import type { LessonAccess } from '../../services/lessonAccess';

export interface DBLessonDetail {
    id: string;
    lessonId?: string;
    title: string;
    content: string | null;
    durationMinutes: number | null;
    isFree: boolean;
    isCompleted?: boolean;
    codingExercises?: any[];
    nextLessonId?: string | null;
    nextLessonAccess?: 'AVAILABLE' | 'LOCKED' | null;
    courseId?: string | null;
    access?: LessonAccess;
}
