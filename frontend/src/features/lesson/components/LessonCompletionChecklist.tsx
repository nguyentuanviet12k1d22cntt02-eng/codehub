import React from 'react';
import { CheckCircle2, Circle } from 'lucide-react';
import type { LessonCompletion } from '../services/lessonAccess';

/** Khung "Để mở bài tiếp theo": điều kiện hoàn thành bài và tiến độ hiện tại. */
export const LessonCompletionChecklist: React.FC<{ completion: LessonCompletion }> = ({ completion }) => {
    const { read, quiz, exercises } = completion.requirements;
    const items: { label: string; done: boolean }[] = [];
    if (read.required) items.push({ label: 'Đọc xong bài và bấm "Hoàn thành bài học"', done: read.done });
    if (quiz.required) {
        const best = quiz.bestScore === null ? 'chưa làm' : `cao nhất ${Math.round(quiz.bestScore * 100)}%`;
        items.push({ label: `Trắc nghiệm đạt từ ${Math.round(quiz.threshold * 100)}% (${best})`, done: quiz.done });
    }
    if (exercises.required) items.push({ label: `Qua tất cả bài tập code (${exercises.passed}/${exercises.total})`, done: exercises.passed === exercises.total });
    if (items.length === 0) return null;

    return (
        <section
            aria-label="Điều kiện hoàn thành bài học"
            className={`rounded-xl border px-4 py-3 flex flex-col gap-2 ${completion.completed
                ? 'border-emerald-300/70 bg-emerald-50/70 dark:border-emerald-800/60 dark:bg-emerald-950/30'
                : 'border-border-custom bg-bg-secondary'}`}
        >
            <h2 className="text-sm font-bold m-0">
                {completion.completed ? 'Bạn đã hoàn thành bài này' : 'Để mở bài tiếp theo'}
            </h2>
            <ul className="m-0 p-0 list-none flex flex-col gap-1.5">
                {items.map(item => (
                    <li key={item.label} className="flex items-center gap-2 text-sm text-text-secondary">
                        {item.done
                            ? <CheckCircle2 className="w-4 h-4 text-emerald-500 shrink-0" aria-hidden="true" />
                            : <Circle className="w-4 h-4 text-text-tertiary shrink-0" aria-hidden="true" />}
                        <span className={item.done ? 'text-text-primary' : ''}>{item.label}</span>
                        <span className="sr-only">{item.done ? '(đã xong)' : '(chưa xong)'}</span>
                    </li>
                ))}
            </ul>
        </section>
    );
};
