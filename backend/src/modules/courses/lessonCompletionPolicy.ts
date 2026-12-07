/**
 * Điều kiện "học xong" một bài (phương án B trong spec) — hàm thuần.
 * - Có bài tập: mọi bài tập có ít nhất 1 lần nộp PASSED.
 * - Có trắc nghiệm: điểm cao nhất >= QUIZ_PASS_THRESHOLD.
 * - Chỉ có nội dung: học viên bấm "Hoàn thành" (read_at).
 * - Bài luyện tập tổng hợp (.MP) là kho bài nhiều mức, không bắt làm hết: qua 1 bài là xong
 *   (giữ hành vi cũ); bài .MP không chặn bài khác.
 */

export const QUIZ_PASS_THRESHOLD = 0.7;

export interface CompletionFacts {
    isModulePractice: boolean;
    quizQuestionCount: number;
    quizBestScore: number | null;
    exercises: { id: string; title: string; passed: boolean }[];
    readAt: Date | null;
}

export interface CompletionRequirements {
    read: { required: boolean; done: boolean };
    quiz: { required: boolean; threshold: number; bestScore: number | null; done: boolean };
    exercises: { required: boolean; passed: number; total: number; items: { id: string; title: string; passed: boolean }[] };
}

export function judgeCompletion(facts: CompletionFacts): { met: boolean; requirements: CompletionRequirements } {
    const total = facts.exercises.length;
    const passed = facts.exercises.filter(item => item.passed).length;
    const hasQuiz = facts.quizQuestionCount > 0;
    const exercisesRequired = total > 0;
    const quizRequired = hasQuiz && !facts.isModulePractice;
    const readRequired = !exercisesRequired && !hasQuiz;

    const exercisesDone = !exercisesRequired || (facts.isModulePractice ? passed > 0 : passed === total);
    const quizDone = !quizRequired || (facts.quizBestScore !== null && facts.quizBestScore >= QUIZ_PASS_THRESHOLD);
    const readDone = !!facts.readAt;

    return {
        met: exercisesDone && quizDone && (!readRequired || readDone),
        requirements: {
            read: { required: readRequired, done: readDone },
            quiz: { required: quizRequired, threshold: QUIZ_PASS_THRESHOLD, bestScore: facts.quizBestScore, done: quizDone },
            exercises: { required: exercisesRequired, passed, total, items: facts.exercises },
        },
    };
}
