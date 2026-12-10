import React from 'react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import rehypeRaw from 'rehype-raw';

export interface QuizViewQuestion {
    question: string;
    level?: string;
    options: { key: string; text: string }[];
}

export interface QuizViewResult {
    correctKey: string;
    isCorrect: boolean;
    explanation: string;
}

interface QuizQuestionViewProps {
    question: QuizViewQuestion;
    index: number;
    total: number;
    score: number;
    selectedOption: string | null;
    isAnswered: boolean;
    result: QuizViewResult | null;
    isSubmitting?: boolean;
    onSelect: (key: string) => void;
    onCheck: () => void;
    onNext: () => void;
}

/** One quiz question as students see it; shared by the quiz page and the lesson editor's preview */
export const QuizQuestionView: React.FC<QuizQuestionViewProps> = ({
    question, index, total, score, selectedOption, isAnswered, result, isSubmitting = false, onSelect, onCheck, onNext
}) => {
    const progressPercent = ((index + 1) / total) * 100;

    return (
        <div className="w-full flex flex-col gap-6">
            {/* Progress Bar & Header Meta */}
            <div className="flex flex-col gap-2">
                <div className="flex justify-between items-center text-xs">
                    <span className="font-bold text-accent-custom tracking-wider uppercase">
                        Câu hỏi {index + 1} / {total}
                    </span>
                    <span className="text-text-tertiary">
                        Điểm số: <strong className="text-emerald-400">{score}</strong> / {total}
                    </span>
                </div>
                <div className="w-full h-2 bg-bg-tertiary rounded-full overflow-hidden border border-border-custom/50">
                    <div
                        className="h-full bg-accent-custom transition-all duration-300 rounded-full"
                        style={{ width: `${progressPercent}%` }}
                    ></div>
                </div>
            </div>

            {/* Question Card */}
            <div className="bg-bg-secondary border border-border-custom p-6 sm:p-8 rounded-2xl shadow-sm flex flex-col gap-6 transition-colors duration-200">
                <div className="flex flex-col gap-3">
                    {question.level && (
                        <span className="text-[11px] font-bold px-2.5 py-1 bg-accent-bg text-accent-custom border border-accent-border rounded-lg w-fit">
                            {question.level}
                        </span>
                    )}
                    <div className="text-text-primary select-text">
                        <ReactMarkdown
                            remarkPlugins={[remarkGfm]}
                            rehypePlugins={[rehypeRaw]}
                            components={{
                                p: ({ node, ...props }) => (
                                    <p className="text-sm sm:text-base font-medium leading-relaxed mb-3 last:mb-0 text-text-primary" {...props} />
                                ),
                                strong: ({ node, ...props }) => <strong className="font-bold text-text-primary" {...props} />,
                                em: ({ node, ...props }) => <em className="italic text-text-secondary" {...props} />,
                                ul: ({ node, ...props }) => <ul className="list-disc pl-5 my-2.5 text-xs sm:text-sm text-text-secondary flex flex-col gap-1" {...props} />,
                                ol: ({ node, ...props }) => <ol className="list-decimal pl-5 my-2.5 text-xs sm:text-sm text-text-secondary flex flex-col gap-1" {...props} />,
                                li: ({ node, ...props }) => <li className="leading-relaxed" {...props} />,
                                code: ({ node, className, children, ...props }) => {
                                    const contentStr = String(children || '');
                                    const hasNewline = contentStr.includes('\n');
                                    const match = /language-(\w+)/.exec(className || '');
                                    const isInline = !match && !hasNewline;

                                    return isInline ? (
                                        <code className="bg-accent-bg text-accent-custom border border-accent-border px-1.5 py-0.5 rounded font-mono text-xs font-semibold mx-0.5" {...props}>
                                            {children}
                                        </code>
                                    ) : (
                                        <div className="my-2.5 rounded-xl overflow-hidden border border-border-custom bg-pre-bg shadow-sm">
                                            {match && (
                                                <div className="bg-bg-tertiary/70 border-b border-border-custom px-3.5 py-1 flex items-center justify-between text-[11px] font-mono text-text-tertiary">
                                                    <span className="font-bold uppercase tracking-wider text-accent-custom">{match[1]}</span>
                                                </div>
                                            )}
                                            <pre className="p-3.5 overflow-x-auto text-xs sm:text-sm font-mono text-text-primary leading-relaxed">
                                                <code className={className} {...props}>
                                                    {children}
                                                </code>
                                            </pre>
                                        </div>
                                    );
                                },
                                table: ({ node, ...props }) => (
                                    <div className="overflow-x-auto w-full border border-border-custom rounded-xl my-2 shadow-xs bg-bg-primary/40">
                                        <table className="w-full text-xs text-left border-collapse" {...props} />
                                    </div>
                                ),
                                thead: ({ node, ...props }) => <thead className="bg-bg-tertiary border-b border-border-custom font-semibold text-text-primary text-[11px] uppercase tracking-wider" {...props} />,
                                tbody: ({ node, ...props }) => <tbody className="divide-y divide-border-custom/50 text-[11px] sm:text-xs" {...props} />,
                                tr: ({ node, ...props }) => <tr className="hover:bg-bg-tertiary/40 transition-colors" {...props} />,
                                th: ({ node, ...props }) => <th className="px-3 py-2 font-bold text-text-primary border-r border-border-custom/60 last:border-r-0" {...props} />,
                                td: ({ node, ...props }) => <td className="px-3 py-1.5 text-text-secondary border-r border-border-custom/40 last:border-r-0 font-medium" {...props} />
                            }}
                        >
                            {question.question}
                        </ReactMarkdown>
                    </div>
                </div>

                {/* Options List */}
                <div className="flex flex-col gap-3">
                    {question.options.map((opt) => {
                        const isSelected = selectedOption === opt.key;
                        const isCorrect = result && opt.key === result.correctKey;
                        const isWrongSelected = result && isSelected && !result.isCorrect;

                        let optionStyle = "bg-bg-tertiary/40 border-border-custom text-text-primary hover:border-accent-custom/50 hover:bg-bg-tertiary/80";

                        if (isAnswered && result) {
                            if (isCorrect) {
                                optionStyle = "bg-emerald-500/15 border-emerald-500 text-emerald-400 font-semibold shadow-sm";
                            } else if (isWrongSelected) {
                                optionStyle = "bg-rose-500/15 border-rose-500 text-rose-400 font-semibold shadow-sm";
                            } else {
                                optionStyle = "bg-bg-tertiary/20 border-border-custom/40 text-text-tertiary opacity-60";
                            }
                        } else if (isSelected) {
                            optionStyle = "bg-accent-bg border-accent-custom text-accent-custom font-semibold shadow-sm";
                        }

                        return (
                            <button
                                key={opt.key}
                                disabled={isAnswered}
                                onClick={() => onSelect(opt.key)}
                                className={`p-4 rounded-xl border text-left transition-all duration-200 flex items-start gap-3 cursor-pointer disabled:cursor-default ${optionStyle}`}
                            >
                                <span className={`w-7 h-7 rounded-lg flex items-center justify-center text-xs font-bold shrink-0 border ${
                                    isAnswered && isCorrect
                                        ? 'bg-emerald-500 text-white border-emerald-600'
                                        : isAnswered && isWrongSelected
                                        ? 'bg-rose-500 text-white border-rose-600'
                                        : isSelected
                                        ? 'bg-accent-custom text-white dark:text-[#030303] border-accent-custom'
                                        : 'bg-bg-secondary text-text-tertiary border-border-custom'
                                }`}>
                                    {opt.key}
                                </span>
                                <div className="text-xs sm:text-sm leading-relaxed select-text flex-1">
                                    <ReactMarkdown
                                        remarkPlugins={[remarkGfm]}
                                        rehypePlugins={[rehypeRaw]}
                                        components={{
                                            p: ({ node, ...props }) => <span className="leading-relaxed" {...props} />,
                                            code: ({ node, children, ...props }) => {
                                                const codeStr = String(children || '');
                                                const isSqlOrLong = codeStr.length > 20 || /\b(SELECT|FROM|WHERE|INSERT|UPDATE|DELETE|JOIN|GROUP\s+BY|ORDER\s+BY)\b/i.test(codeStr);

                                                return isSqlOrLong ? (
                                                    <span className="font-mono text-xs sm:text-[13px] text-text-primary bg-bg-tertiary/70 border border-border-custom px-3 py-1.5 rounded-lg block w-full overflow-x-auto my-0.5 leading-relaxed">
                                                        {children}
                                                    </span>
                                                ) : (
                                                    <code className="bg-bg-secondary text-accent-custom border border-border-custom px-1.5 py-0.5 rounded font-mono text-xs font-semibold mx-0.5" {...props}>
                                                        {children}
                                                    </code>
                                                );
                                            }
                                        }}
                                    >
                                        {opt.text}
                                    </ReactMarkdown>
                                </div>
                            </button>
                        );
                    })}
                </div>

                {/* Explanation Box */}
                {isAnswered && result && (
                    <div className={`p-4 rounded-xl border flex flex-col gap-1.5 transition-all duration-300 ${
                        result.isCorrect
                            ? 'bg-emerald-500/10 border-emerald-500/30'
                            : 'bg-rose-500/10 border-rose-500/30'
                    }`}>
                        <div className="flex items-center gap-1.5 font-bold text-xs">
                            {result.isCorrect ? (
                                <span className="text-emerald-400">CHÍNH XÁC</span>
                            ) : (
                                <span className="text-rose-400">CHƯA CHÍNH XÁC — Đáp án đúng là {result.correctKey}</span>
                            )}
                        </div>
                        <div className="text-xs text-text-secondary leading-relaxed m-0 select-text">
                            <ReactMarkdown
                                remarkPlugins={[remarkGfm]}
                                rehypePlugins={[rehypeRaw]}
                                components={{
                                    p: ({ node, ...props }) => <p className="m-0 leading-relaxed" {...props} />,
                                    code: ({ node, ...props }) => (
                                        <code className="bg-bg-secondary text-accent-custom border border-border-custom px-1.5 py-0.5 rounded font-mono text-[11px] font-semibold mx-0.5" {...props} />
                                    ),
                                    strong: ({ node, ...props }) => <strong className="font-bold text-text-primary" {...props} />
                                }}
                            >
                                {result.explanation}
                            </ReactMarkdown>
                        </div>
                    </div>
                )}

                {/* Action Button */}
                <div className="flex justify-end pt-2">
                    {!isAnswered ? (
                        <button
                            disabled={!selectedOption || isSubmitting}
                            onClick={onCheck}
                            className="bg-accent-custom hover:bg-accent-hover text-white dark:text-[#030303] px-6 py-3 rounded-xl text-xs font-bold cursor-pointer active:scale-95 transition-all disabled:opacity-40 disabled:cursor-not-allowed border-none shadow"
                        >
                            {isSubmitting ? 'Đang kiểm tra...' : 'Kiểm tra đáp án'}
                        </button>
                    ) : (
                        <button
                            onClick={onNext}
                            className="bg-emerald-500 hover:bg-emerald-600 text-white px-6 py-3 rounded-xl text-xs font-bold cursor-pointer active:scale-95 transition-all border-none shadow animate-pulse"
                        >
                            {index < total - 1 ? 'Câu tiếp theo ➔' : 'Xem kết quả tổng kết ➔'}
                        </button>
                    )}
                </div>
            </div>
        </div>
    );
};
