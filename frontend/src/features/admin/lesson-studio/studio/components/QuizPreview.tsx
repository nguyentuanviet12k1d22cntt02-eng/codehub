import React, { useState } from 'react';
import { QuizQuestionView } from '../../../../lesson/components/QuizQuestionView';

interface PreviewQuestion {
    id: string;
    question: string;
    explanation: string;
    level: string;
    options: { key: string; text: string; isCorrect: boolean }[];
}

/** The lesson's quiz as students take it. Answers are checked here, nothing is sent to the server. */
export const QuizPreview: React.FC<{ questions: PreviewQuestion[] }> = ({ questions }) => {
    const [index, setIndex] = useState(0);
    const [selected, setSelected] = useState<string | null>(null);
    const [answered, setAnswered] = useState(false);
    const [score, setScore] = useState(0);
    const [done, setDone] = useState(false);

    const question = questions[index];
    const correctKey = question?.options.find(o => o.isCorrect)?.key || '';

    const check = () => {
        if (!selected) return;
        setAnswered(true);
        if (selected === correctKey) setScore(s => s + 1);
    };

    const next = () => {
        if (index < questions.length - 1) {
            setIndex(index + 1);
            setSelected(null);
            setAnswered(false);
        } else {
            setDone(true);
        }
    };

    const restart = () => {
        setIndex(0);
        setSelected(null);
        setAnswered(false);
        setScore(0);
        setDone(false);
    };

    if (!question) {
        return (
            <p className="py-16 text-center text-xs text-text-tertiary">Chưa có câu hỏi nào để xem thử. Quay lại soạn và thêm câu hỏi.</p>
        );
    }

    if (done) {
        return (
            <div className="bg-bg-secondary border border-border-custom p-8 rounded-3xl max-w-lg w-full mx-auto flex flex-col items-center text-center gap-4">
                <h2 className="text-xl font-black text-text-primary">Kết thúc phần trắc nghiệm</h2>
                <p className="text-xs text-text-secondary">
                    Đúng <strong className="text-emerald-400 text-sm">{score}</strong> / {questions.length} câu.
                </p>
                <button
                    type="button"
                    onClick={restart}
                    className="py-2.5 px-5 bg-bg-tertiary text-text-primary rounded-xl text-xs font-semibold border border-border-custom cursor-pointer"
                >
                    Làm lại trắc nghiệm
                </button>
            </div>
        );
    }

    return (
        <QuizQuestionView
            question={question}
            index={index}
            total={questions.length}
            score={score}
            selectedOption={selected}
            isAnswered={answered}
            result={answered ? { correctKey, isCorrect: selected === correctKey, explanation: question.explanation } : null}
            onSelect={key => { if (!answered) setSelected(key); }}
            onCheck={check}
            onNext={next}
        />
    );
};
