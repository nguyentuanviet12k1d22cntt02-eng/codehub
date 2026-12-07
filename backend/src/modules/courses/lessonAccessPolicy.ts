/**
 * Quy tắc khoá bài tuần tự — hàm thuần, không đụng DB, để kiểm tra nhanh.
 * Spec: .agent/specs/lesson-sequential-unlock-2026-12-06.md
 *
 * Bài bắt buộc = mọi bài không phải luyện tập tổng hợp (.MP). Bài thứ i mở khi MỌI bài
 * bắt buộc trước nó đã xong (quy tắc tiền tố), trừ các ngoại lệ được liệt kê trong spec.
 */

export type LessonAccessState = 'COMPLETED' | 'CURRENT' | 'AVAILABLE' | 'LOCKED';
export type LessonAccessReason =
    | 'FEATURE_OFF' | 'ROLE' | 'COMPLETED' | 'PREFIX' | 'FREE'
    | 'UNLOCK_GRANT' | 'ROADMAP' | 'MODULE_PRACTICE';

export interface LessonRef { id: string; lessonId: string | null; title: string }

export interface OrderedLesson extends LessonRef {
    moduleId: string;
    isFree: boolean;
}

export interface LessonAccess {
    state: LessonAccessState;
    reason?: LessonAccessReason;
    /**
     * LOCKED: bài cần hoàn thành trước. Với reason ROLE (admin/giáo viên được miễn khoá):
     * học viên có cùng tiến độ sẽ thấy bài này bị khoá, cần hoàn thành bài này trước.
     */
    blockedBy?: LessonRef;
}

export interface CourseAccessInput {
    lessons: readonly OrderedLesson[];
    /** Công tắc tổng VÀ cờ của khoá học đều bật. */
    enabled: boolean;
    /** ADMIN hoặc TEACHER. */
    privileged: boolean;
    completed: ReadonlySet<string>;
    unlocked: ReadonlySet<string>;
    roadmap: ReadonlySet<string>;
}

export interface CourseAccessResult {
    access: Map<string, LessonAccess>;
    /** Bài bắt buộc đầu tiên chưa xong (bài "đang học"), null khi đã xong hết. */
    resumeLessonId: string | null;
}

export function isModulePracticeCode(code: string | null | undefined): boolean {
    return !!code && code.includes('.MP');
}

const ref = (lesson: LessonRef): LessonRef => ({ id: lesson.id, lessonId: lesson.lessonId, title: lesson.title });

export function computeCourseAccess(input: CourseAccessInput): CourseAccessResult {
    const { lessons, enabled, privileged, completed, unlocked, roadmap } = input;
    const required = lessons.filter(lesson => !isModulePracticeCode(lesson.lessonId));
    const firstIncomplete = required.findIndex(lesson => !completed.has(lesson.id));
    const current = firstIncomplete === -1 ? null : required[firstIncomplete];
    const access = new Map<string, LessonAccess>();

    // asStudent: bỏ qua quyền admin/giáo viên để biết học viên cùng tiến độ có bị khoá không.
    const exception = (lesson: OrderedLesson, asStudent = false): LessonAccessReason | null => {
        if (!enabled) return 'FEATURE_OFF';
        if (privileged && !asStudent) return 'ROLE';
        // Không miễn khoá cho bài isFree: gần như mọi bài đều đánh dấu miễn phí,
        // miễn khoá cho chúng làm tính năng mất tác dụng. Ai cũng học theo thứ tự.
        if (unlocked.has(lesson.id)) return 'UNLOCK_GRANT';
        if (roadmap.has(lesson.id)) return 'ROADMAP';
        return null;
    };

    required.forEach((lesson, index) => {
        if (completed.has(lesson.id)) {
            access.set(lesson.id, { state: 'COMPLETED', reason: 'COMPLETED' });
            return;
        }
        const isCurrent = index === firstIncomplete;
        const open = exception(lesson);
        if (open) {
            const entry: LessonAccess = { state: isCurrent ? 'CURRENT' : 'AVAILABLE', reason: open };
            if (open === 'ROLE' && !isCurrent && !exception(lesson, true)) entry.blockedBy = ref(current!);
            access.set(lesson.id, entry);
        } else if (isCurrent) {
            access.set(lesson.id, { state: 'CURRENT', reason: 'PREFIX' });
        } else {
            access.set(lesson.id, { state: 'LOCKED', blockedBy: ref(current!) });
        }
    });

    for (const lesson of lessons) {
        if (!isModulePracticeCode(lesson.lessonId)) continue;
        if (completed.has(lesson.id)) {
            access.set(lesson.id, { state: 'COMPLETED', reason: 'COMPLETED' });
            continue;
        }
        const open = exception(lesson);
        const pendingInModule = required.find(item => item.moduleId === lesson.moduleId && !completed.has(item.id));
        if (open) {
            const entry: LessonAccess = { state: 'AVAILABLE', reason: open };
            if (open === 'ROLE' && pendingInModule && !exception(lesson, true)) entry.blockedBy = ref(pendingInModule);
            access.set(lesson.id, entry);
        } else if (!pendingInModule) access.set(lesson.id, { state: 'AVAILABLE', reason: 'MODULE_PRACTICE' });
        else access.set(lesson.id, { state: 'LOCKED', blockedBy: ref(pendingInModule) });
    }

    return { access, resumeLessonId: current?.id ?? null };
}

/** Bài sau bài xa nhất đã xong — dùng cho backfill LEGACY_PROGRESS (mục 7 spec). */
export function legacyUnlockTargets(lessons: readonly OrderedLesson[], completed: ReadonlySet<string>): string[] {
    const required = lessons.filter(lesson => !isModulePracticeCode(lesson.lessonId));
    let furthest = -1;
    required.forEach((lesson, index) => { if (completed.has(lesson.id)) furthest = index; });
    if (furthest === -1) return [];
    return required.slice(0, furthest + 2)
        .filter(lesson => !completed.has(lesson.id))
        .map(lesson => lesson.id);
}
