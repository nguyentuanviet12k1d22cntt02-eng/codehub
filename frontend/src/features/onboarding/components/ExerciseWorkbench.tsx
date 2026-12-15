import { useMemo, useState } from 'react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import type { Components } from 'react-markdown';
import {
  ArrowDownToLine,
  ArrowUpFromLine,
  Check,
  CheckCircle2,
  CircleAlert,
  Code2,
  Copy,
  FileText,
  Layers3,
  Lightbulb,
  LoaderCircle,
  Lock,
  RotateCcw,
  Send,
  ShieldAlert,
  ShieldCheck,
  Terminal,
  XCircle,
} from 'lucide-react';
import { PracticeCodeEditor } from '../../adaptive-learning/components/PracticeCodeEditor';
import {
  DIFFICULTY_LABEL,
  editorLanguage,
  type DiagnosticExercise,
  type GradingResult,
} from '../services/diagnosticApi';
import { parseStatementSections } from './exerciseStatementParser';

interface Props {
  exercise: DiagnosticExercise;
  /** Kết quả chấm của lần nộp gần nhất cho bài này (nếu có). */
  grading: GradingResult | null;
  submitting: boolean;
  onSubmit: (code: string) => void;
  /** Khoá ô soạn sau khi đã chấm (bài chẩn đoán chỉ chấm một lần). */
  lockedAfterGrading?: boolean;
  footer?: React.ReactNode;
}

const LANGUAGE_BADGE: Record<string, string> = {
  PYTHON: 'Python',
  JAVASCRIPT: 'JavaScript',
  CPP: 'C++',
};

const DIFFICULTY_STYLES: Record<string, { pill: string; dot: string }> = {
  EASY: {
    pill: 'border-emerald-200/90 bg-emerald-50 text-emerald-700 dark:border-emerald-500/25 dark:bg-emerald-500/12 dark:text-emerald-300',
    dot: 'bg-emerald-500',
  },
  MEDIUM: {
    pill: 'border-amber-200/90 bg-amber-50 text-amber-800 dark:border-amber-500/25 dark:bg-amber-500/12 dark:text-amber-300',
    dot: 'bg-amber-500',
  },
  HARD: {
    pill: 'border-rose-200/90 bg-rose-50 text-rose-700 dark:border-rose-500/25 dark:bg-rose-500/12 dark:text-rose-300',
    dot: 'bg-rose-500',
  },
};

function stripMarkdownAstNode<T extends { node?: unknown }>(props: T) {
  const { node, ...rest } = props;
  void node;
  return rest;
}

const markdownComponents: Components = {
  h2: (props) => (
    <h3
      className="mt-5 mb-2 text-xs font-extrabold uppercase tracking-wider text-text-tertiary first:mt-0"
      {...stripMarkdownAstNode(props)}
    />
  ),
  h3: (props) => (
    <h4
      className="mt-4 mb-1.5 text-sm font-bold text-text-primary first:mt-0"
      {...stripMarkdownAstNode(props)}
    />
  ),
  p: (props) => (
    <p
      className="mb-2.5 text-[14px] leading-relaxed text-text-secondary last:mb-0"
      {...stripMarkdownAstNode(props)}
    />
  ),
  strong: (props) => (
    <strong className="font-bold text-text-primary" {...stripMarkdownAstNode(props)} />
  ),
  ul: (props) => (
    <ul
      className="mb-2.5 list-disc space-y-1.5 pl-5 text-[14px] leading-relaxed text-text-secondary last:mb-0 marker:text-accent-custom"
      {...stripMarkdownAstNode(props)}
    />
  ),
  ol: (props) => (
    <ol
      className="mb-2.5 list-decimal space-y-1.5 pl-5 text-[14px] leading-relaxed text-text-secondary last:mb-0 marker:font-semibold marker:text-accent-custom"
      {...stripMarkdownAstNode(props)}
    />
  ),
  li: (props) => <li className="pl-0.5" {...stripMarkdownAstNode(props)} />,
  blockquote: (props) => (
    <blockquote
      className="my-3 rounded-r-xl border-l-3 border-accent-custom bg-accent-bg/40 py-2 pr-3 pl-3.5 text-xs leading-relaxed text-text-secondary"
      {...stripMarkdownAstNode(props)}
    />
  ),
  pre: ({ children }) => <>{children}</>,
  code: ({ className, children, ...props }) => {
    const content = String(children ?? '');
    const isBlock = Boolean(/language-(\w+)/.exec(className || '')) || content.includes('\n');
    if (isBlock) {
      return (
        <pre className="my-2.5 overflow-x-auto rounded-xl border border-border-custom bg-pre-bg px-3.5 py-2.5 font-mono text-[13px] leading-relaxed text-text-primary">
          <code className={className} {...stripMarkdownAstNode(props)}>
            {content.replace(/\n$/, '')}
          </code>
        </pre>
      );
    }
    return (
      <code
        className="mx-0.5 inline-block rounded-md border border-accent-border bg-accent-bg/70 px-1.5 py-0.5 font-mono text-[0.84em] font-semibold text-accent-custom"
        {...stripMarkdownAstNode(props)}
      >
        {children}
      </code>
    );
  },
  table: (props) => (
    <div className="my-3 overflow-x-auto rounded-xl border border-border-custom">
      <table className="w-full border-collapse text-left text-xs" {...stripMarkdownAstNode(props)} />
    </div>
  ),
  thead: (props) => (
    <thead className="border-b border-border-custom bg-bg-tertiary" {...stripMarkdownAstNode(props)} />
  ),
  th: (props) => (
    <th
      className="border-r border-border-custom px-3 py-2 font-bold text-text-primary last:border-r-0"
      {...stripMarkdownAstNode(props)}
    />
  ),
  td: (props) => (
    <td
      className="border-t border-r border-border-custom px-3 py-2 text-text-secondary last:border-r-0"
      {...stripMarkdownAstNode(props)}
    />
  ),
};

/** Đề bài, test công khai, ô soạn code và kết quả chấm EC2 cho bài AI đã kiểm định.
 * Nơi dùng đặt key = itemId để bài mới có ô soạn mới (code khởi đầu của bài đó). */
export default function ExerciseWorkbench({
  exercise,
  grading,
  submitting,
  onSubmit,
  lockedAfterGrading,
  footer,
}: Props) {
  const starterCode = exercise.starterCode ?? '';
  // Giữ bản nháp trong tab này: phiên đăng nhập hết hạn giữa chừng thì đăng nhập lại không mất code đang gõ.
  const draftKey = `diagnostic-draft:${exercise.itemId}`;
  const [code, setCodeState] = useState(() => readDraft(draftKey) ?? starterCode);
  const setCode = (next: string) => {
    setCodeState(next);
    writeDraft(draftKey, next === starterCode ? null : next);
  };
  const [copiedTestId, setCopiedTestId] = useState<string | null>(null);
  const locked = submitting || (!!lockedAfterGrading && !!grading);

  const parsed = useMemo(
    () => parseStatementSections(exercise.problemDescription),
    [exercise.problemDescription]
  );

  // When public testCases are rendered as interactive example cards, skip duplicate stdio `## Ví dụ` markdown,
  // unless it uses function-call format (`Gọi:`) which adds helpful call syntax.
  const isFunctionCallExamples = Boolean(parsed.examplesMarkdown && /Gọi\s*:/i.test(parsed.examplesMarkdown));
  const showInteractiveExamples = exercise.testCases.length > 0 && !isFunctionCallExamples;
  const hasConstructRules =
    Boolean(exercise.requiredConstructs?.length) || Boolean(exercise.forbiddenConstructs?.length);
  const hasConstraints = Boolean(parsed.constraintsMarkdown) || hasConstructRules;

  const difficultyStyle = exercise.difficulty ? DIFFICULTY_STYLES[exercise.difficulty] : undefined;
  const languageLabel = LANGUAGE_BADGE[exercise.language.toUpperCase()] ?? exercise.language;
  const canResetStarter = !locked && code !== starterCode;

  const handleCopyInput = (testId: string, value: string) => {
    if (typeof navigator !== 'undefined' && navigator.clipboard) {
      void navigator.clipboard.writeText(value);
      setCopiedTestId(testId);
      window.setTimeout(() => {
        setCopiedTestId((current) => (current === testId ? null : current));
      }, 1500);
    }
  };

  return (
    <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.12fr)] lg:items-start">
      {/* LEFT COLUMN: Problem Specification */}
      <section
        className="overflow-hidden rounded-2xl border border-border-custom bg-bg-secondary shadow-[0_1px_3px_rgba(15,23,42,0.04)]"
        aria-labelledby="exercise-title"
      >
        {/* Specification Header */}
        <div className="border-b border-border-custom bg-bg-primary/50 px-5 py-4 sm:px-6 sm:py-5">
          <div className="flex flex-wrap items-center gap-2 text-xs font-semibold">
            <span className="inline-flex items-center gap-1.5 rounded-lg border border-accent-border bg-accent-bg px-2.5 py-1 text-accent-custom">
              <Layers3 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span>{exercise.skillName}</span>
            </span>

            {exercise.difficulty && (
              <span
                className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 ${
                  difficultyStyle?.pill ?? 'border-border-custom bg-bg-tertiary text-text-secondary'
                }`}
              >
                {difficultyStyle && (
                  <span className={`h-1.5 w-1.5 rounded-full ${difficultyStyle.dot}`} aria-hidden="true" />
                )}
                <span>{DIFFICULTY_LABEL[exercise.difficulty] ?? exercise.difficulty}</span>
              </span>
            )}

            <span
              className="inline-flex items-center gap-1.5 rounded-lg border border-border-custom bg-bg-secondary px-2.5 py-1 text-text-tertiary"
              title="Bài đã kiểm định trên máy chấm EC2"
            >
              <ShieldCheck className="h-3.5 w-3.5 text-emerald-500" aria-hidden="true" />
              <span>Đã kiểm định trên máy chấm</span>
            </span>
          </div>

          <h2
            id="exercise-title"
            className="mt-3.5 text-xl font-extrabold tracking-tight text-text-primary sm:text-[22px]"
          >
            {exercise.title}
          </h2>
        </div>

        {/* Specification Body */}
        <div className="space-y-5 p-5 sm:p-6">
          {parsed.isStructured ? (
            <>
              {/* Description */}
              {parsed.description && (
                <div>
                  <div className="mb-2 flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-text-tertiary">
                    <FileText className="h-3.5 w-3.5 text-accent-custom" aria-hidden="true" />
                    <span>Mô tả bài toán</span>
                  </div>
                  <div className="text-[14.5px] leading-relaxed text-text-secondary">
                    <ReactMarkdown remarkPlugins={[remarkGfm]} components={markdownComponents}>
                      {parsed.description}
                    </ReactMarkdown>
                  </div>
                </div>
              )}

              {/* Input / Output side-by-side specification */}
              {(parsed.inputFormat || parsed.outputFormat) && (
                <div
                  className={`grid gap-3 ${
                    parsed.inputFormat && parsed.outputFormat ? 'sm:grid-cols-2' : 'grid-cols-1'
                  }`}
                >
                  {parsed.inputFormat && (
                    <div className="rounded-xl border border-border-custom bg-bg-primary/65 p-3.5">
                      <div className="mb-1.5 flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-text-tertiary">
                        <ArrowDownToLine className="h-3.5 w-3.5 text-sky-500" aria-hidden="true" />
                        <span>Đầu vào (Input)</span>
                      </div>
                      <div className="text-xs leading-relaxed text-text-secondary">
                        <ReactMarkdown remarkPlugins={[remarkGfm]} components={markdownComponents}>
                          {parsed.inputFormat}
                        </ReactMarkdown>
                      </div>
                    </div>
                  )}

                  {parsed.outputFormat && (
                    <div className="rounded-xl border border-border-custom bg-bg-primary/65 p-3.5">
                      <div className="mb-1.5 flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-text-tertiary">
                        <ArrowUpFromLine className="h-3.5 w-3.5 text-emerald-500" aria-hidden="true" />
                        <span>Đầu ra (Output)</span>
                      </div>
                      <div className="text-xs leading-relaxed text-text-secondary">
                        <ReactMarkdown remarkPlugins={[remarkGfm]} components={markdownComponents}>
                          {parsed.outputFormat}
                        </ReactMarkdown>
                      </div>
                    </div>
                  )}
                </div>
              )}

              {/* Extra sections (if any) */}
              {parsed.extraSections.map((section) => (
                <div key={section.title}>
                  <h3 className="mb-2 text-xs font-bold uppercase tracking-wider text-text-tertiary">
                    {section.title}
                  </h3>
                  <ReactMarkdown remarkPlugins={[remarkGfm]} components={markdownComponents}>
                    {section.body}
                  </ReactMarkdown>
                </div>
              ))}

              {/* Markdown Examples fallback when function-call style or no testCases */}
              {!showInteractiveExamples && parsed.examplesMarkdown && (
                <div>
                  <div className="mb-2.5 flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-text-tertiary">
                    <Terminal className="h-3.5 w-3.5 text-accent-custom" aria-hidden="true" />
                    <span>Ví dụ minh họa</span>
                  </div>
                  <div className="rounded-xl border border-border-custom bg-bg-primary/50 p-4">
                    <ReactMarkdown remarkPlugins={[remarkGfm]} components={markdownComponents}>
                      {parsed.examplesMarkdown}
                    </ReactMarkdown>
                  </div>
                </div>
              )}
            </>
          ) : (
            <div className="text-[14.5px] leading-relaxed text-text-secondary">
              <ReactMarkdown remarkPlugins={[remarkGfm]} components={markdownComponents}>
                {exercise.problemDescription}
              </ReactMarkdown>
            </div>
          )}

          {/* Constraints & Required/Forbidden Constructs */}
          {hasConstraints && (
            <div className="rounded-xl border border-amber-500/25 bg-amber-500/[0.06] p-4">
              <div className="mb-2 flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-amber-700 dark:text-amber-300">
                <ShieldAlert className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Ràng buộc &amp; Quy định bộ chấm</span>
              </div>

              {parsed.constraintsMarkdown && (
                <div className="text-xs leading-relaxed text-text-secondary">
                  <ReactMarkdown remarkPlugins={[remarkGfm]} components={markdownComponents}>
                    {parsed.constraintsMarkdown}
                  </ReactMarkdown>
                </div>
              )}

              {hasConstructRules && (
                <div className={`flex flex-col gap-2 text-xs ${parsed.constraintsMarkdown ? 'mt-2.5 border-t border-amber-500/15 pt-2.5' : ''}`}>
                  {!!exercise.requiredConstructs?.length && (
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="font-semibold text-text-primary">Bắt buộc dùng:</span>
                      {exercise.requiredConstructs.map((item) => (
                        <code
                          key={item}
                          className="rounded-md border border-emerald-500/30 bg-emerald-500/10 px-2 py-0.5 font-mono text-[11px] font-bold text-emerald-700 dark:text-emerald-300"
                        >
                          {item}
                        </code>
                      ))}
                    </div>
                  )}
                  {!!exercise.forbiddenConstructs?.length && (
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="font-semibold text-text-primary">Không được dùng:</span>
                      {exercise.forbiddenConstructs.map((item) => (
                        <code
                          key={item}
                          className="rounded-md border border-rose-500/30 bg-rose-500/10 px-2 py-0.5 font-mono text-[11px] font-bold text-rose-700 dark:text-rose-300"
                        >
                          {item}
                        </code>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>
          )}

          {/* Interactive Public Test Case Examples */}
          {showInteractiveExamples && (
            <div className="space-y-2.5 pt-1">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-text-tertiary">
                  <Terminal className="h-3.5 w-3.5 text-accent-custom" aria-hidden="true" />
                  <span>Ví dụ minh họa</span>
                </div>
                <span className="rounded-md bg-bg-tertiary px-2 py-0.5 text-[11px] font-semibold text-text-tertiary">
                  {exercise.testCases.length} test công khai
                </span>
              </div>

              <div className="space-y-2.5">
                {exercise.testCases.map((test, index) => {
                  const cleanInput = (test.input || '').replace(/\n$/, '');
                  const isCopied = copiedTestId === test.id;

                  return (
                    <div
                      key={test.id}
                      className="overflow-hidden rounded-xl border border-border-custom bg-bg-primary/60"
                    >
                      <div className="flex items-center justify-between border-b border-border-custom bg-bg-tertiary/55 px-3.5 py-2">
                        <span className="text-xs font-bold text-text-primary">Ví dụ {index + 1}</span>
                        {cleanInput && (
                          <button
                            type="button"
                            onClick={() => handleCopyInput(test.id, cleanInput)}
                            className="inline-flex cursor-pointer items-center gap-1 rounded-md border border-border-custom bg-bg-secondary px-2 py-0.5 text-[11px] font-semibold text-text-secondary transition hover:border-accent-border hover:text-accent-custom"
                          >
                            {isCopied ? (
                              <>
                                <Check className="h-3 w-3 text-emerald-500" aria-hidden="true" />
                                <span className="text-emerald-600 dark:text-emerald-400">Đã chép</span>
                              </>
                            ) : (
                              <>
                                <Copy className="h-3 w-3" aria-hidden="true" />
                                <span>Chép Input</span>
                              </>
                            )}
                          </button>
                        )}
                      </div>

                      <div className="grid divide-y divide-border-custom sm:grid-cols-2 sm:divide-x sm:divide-y-0">
                        <div className="p-3.5">
                          <span className="block text-[10px] font-bold uppercase tracking-wider text-text-tertiary">
                            Input
                          </span>
                          <pre className="mt-1.5 overflow-x-auto font-mono text-[13px] leading-relaxed whitespace-pre-wrap break-words text-text-primary">
                            {cleanInput || '(trống)'}
                          </pre>
                        </div>
                        <div className="bg-emerald-500/[0.03] p-3.5">
                          <span className="block text-[10px] font-bold uppercase tracking-wider text-emerald-700/80 dark:text-emerald-400/80">
                            Output mong đợi
                          </span>
                          <pre className="mt-1.5 overflow-x-auto font-mono text-[13px] font-semibold leading-relaxed whitespace-pre-wrap break-words text-emerald-700 dark:text-emerald-300">
                            {test.expectedOutput || '(trống)'}
                          </pre>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>

              <p className="flex items-center gap-1.5 text-xs text-text-tertiary">
                <Lock className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <span>Bài còn được chấm thêm bằng các test ẩn trên máy chấm EC2.</span>
              </p>
            </div>
          )}
        </div>
      </section>

      {/* RIGHT COLUMN: Code Studio & Grading Feedback */}
      <section className="space-y-4 lg:sticky lg:top-6" aria-label="Bài làm">
        <div className="overflow-hidden rounded-2xl border border-border-custom bg-bg-secondary shadow-[0_1px_3px_rgba(15,23,42,0.04)]">
          {/* Editor Header Bar */}
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border-custom bg-bg-tertiary/55 px-4 py-2.5">
            <div className="flex items-center gap-2.5">
              <span className="inline-flex items-center gap-1.5 rounded-lg border border-border-custom bg-bg-secondary px-2.5 py-1 font-mono text-xs font-bold text-text-primary">
                <Code2 className="h-3.5 w-3.5 text-accent-custom" aria-hidden="true" />
                <span>{languageLabel}</span>
              </span>
              <span className="text-xs font-medium text-text-tertiary">
                {submitting
                  ? 'Đang gửi tới máy chấm…'
                  : locked
                  ? 'Đã khóa sau khi chấm'
                  : 'Trình soạn thảo mã nguồn'}
              </span>
            </div>

            {canResetStarter && (
              <button
                type="button"
                onClick={() => setCode(starterCode)}
                className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-border-custom bg-bg-secondary px-2.5 py-1 text-xs font-semibold text-text-secondary transition hover:border-accent-border hover:text-text-primary"
                title="Đặt lại về mã mẫu ban đầu"
              >
                <RotateCcw className="h-3 w-3" aria-hidden="true" />
                <span>Khôi phục mã mẫu</span>
              </button>
            )}
          </div>

          {/* Code Editor */}
          <div className="overflow-hidden">
            <PracticeCodeEditor
              code={code}
              language={editorLanguage(exercise.language)}
              readOnly={locked}
              onChange={setCode}
            />
          </div>

          {/* Action Footer */}
          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border-custom bg-bg-primary/50 px-4 py-3">
            <p className="flex items-center gap-1.5 text-xs text-text-tertiary">
              <ShieldCheck className="h-3.5 w-3.5 shrink-0 text-text-tertiary" aria-hidden="true" />
              <span>Đúng/sai do test quyết định; AI chỉ viết nhận xét.</span>
            </p>
            <button
              type="button"
              disabled={locked || !code.trim()}
              onClick={() => onSubmit(code)}
              className="inline-flex min-h-10 cursor-pointer items-center gap-2 rounded-xl bg-accent-custom px-5 text-sm font-bold text-white shadow-xs transition hover:bg-accent-hover disabled:cursor-not-allowed disabled:opacity-50"
            >
              {submitting ? (
                <LoaderCircle className="h-4 w-4 animate-spin" aria-hidden="true" />
              ) : (
                <Send className="h-4 w-4" aria-hidden="true" />
              )}
              <span>{submitting ? 'Đang chấm…' : 'Nộp bài'}</span>
            </button>
          </div>
        </div>

        {grading && <GradingPanel grading={grading} />}
        {footer}
      </section>
    </div>
  );
}

function readDraft(key: string): string | null {
  try { return window.sessionStorage.getItem(key); } catch { return null; }
}

function writeDraft(key: string, value: string | null) {
  try {
    if (value === null) window.sessionStorage.removeItem(key);
    else window.sessionStorage.setItem(key, value);
  } catch { /* bộ nhớ tab bị chặn: bỏ qua, chỉ mất tiện ích giữ nháp */ }
}

function GradingPanel({ grading }: { grading: GradingResult }) {
  const passed = grading.isPassed;

  return (
    <div
      role="status"
      className={`overflow-hidden rounded-2xl border shadow-[0_1px_3px_rgba(15,23,42,0.04)] ${
        passed
          ? 'border-emerald-300/90 bg-emerald-50/70 text-emerald-950 dark:border-emerald-500/30 dark:bg-emerald-500/10 dark:text-emerald-100'
          : 'border-amber-300/90 bg-amber-50/75 text-amber-950 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-100'
      }`}
    >
      {/* Top Status Banner */}
      <div
        className={`flex flex-wrap items-center justify-between gap-2 border-b px-5 py-3.5 ${
          passed
            ? 'border-emerald-200/80 bg-emerald-500/10 dark:border-emerald-500/20'
            : 'border-amber-200/80 bg-amber-500/10 dark:border-amber-500/20'
        }`}
      >
        <div className="flex items-center gap-2 text-sm font-extrabold">
          {passed ? (
            <CheckCircle2 className="h-5 w-5 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
          ) : (
            <CircleAlert className="h-5 w-5 text-amber-600 dark:text-amber-400" aria-hidden="true" />
          )}
          <span>{passed ? 'Đạt tất cả kiểm thử' : 'Chưa đạt hết kiểm thử'}</span>
        </div>

        <span
          className={`rounded-lg px-2.5 py-0.5 font-mono text-xs font-bold ${
            passed
              ? 'bg-emerald-600 text-white'
              : 'bg-amber-600/15 text-amber-900 dark:bg-amber-400/20 dark:text-amber-200'
          }`}
        >
          {grading.passedCases}/{grading.totalCases} test
        </span>
      </div>

      {/* Guidance & Test Case Details */}
      <div className="space-y-4 p-5">
        <div className="space-y-1.5">
          <div className="flex flex-wrap items-center gap-2">
            <p className="text-sm font-bold">{grading.guidance.title}</p>
            {grading.guidance.location && (
              <span className="rounded-md bg-black/5 px-2 py-0.5 font-mono text-[11px] font-semibold dark:bg-white/10">
                {grading.guidance.location}
              </span>
            )}
          </div>
          <p className="text-sm leading-relaxed opacity-90">{grading.guidance.reason}</p>

          {grading.guidance.hint && (
            <div className="mt-2.5 flex items-start gap-2 rounded-xl border border-current/15 bg-white/60 p-3 text-xs leading-relaxed dark:bg-black/20">
              <Lightbulb className="mt-0.5 h-4 w-4 shrink-0 opacity-85" aria-hidden="true" />
              <span>{grading.guidance.hint}</span>
            </div>
          )}

          <p className="pt-1 text-[11px] opacity-70">
            {grading.guidance.source === 'AI'
              ? 'Nhận xét do AI viết dựa trên kết quả chấm.'
              : 'Nhận xét từ kết quả chấm.'}
          </p>
        </div>

        <ul className="space-y-2 border-t border-current/15 pt-3.5 text-xs">
          {grading.results.map((test, index) => (
            <li
              key={test.testCaseId}
              className="rounded-xl border border-current/12 bg-white/65 px-3 py-2.5 dark:bg-black/20"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="flex items-center gap-2 font-semibold">
                  {test.passed ? (
                    <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
                  ) : (
                    <XCircle className="h-3.5 w-3.5 shrink-0 text-rose-600 dark:text-rose-400" aria-hidden="true" />
                  )}
                  <span>
                    Test #{index + 1}
                    {test.is_hidden ? ' (ẩn)' : ''}
                  </span>
                </span>
                <span
                  className={`font-mono text-[11px] font-bold uppercase ${
                    test.passed
                      ? 'text-emerald-700 dark:text-emerald-300'
                      : 'text-rose-700 dark:text-rose-300'
                  }`}
                >
                  {test.passed ? 'Đạt' : 'Sai'}
                </span>
              </div>

              {!test.passed && !test.is_hidden && (
                <div className="mt-2 grid gap-2 border-t border-current/10 pt-2 font-mono text-[11px] sm:grid-cols-2">
                  <div>
                    <span className="block font-sans text-[10px] font-bold uppercase tracking-wider opacity-70">
                      Nhận được
                    </span>
                    <pre className="mt-0.5 whitespace-pre-wrap break-words text-rose-700 dark:text-rose-300">
                      {test.actualOutput || '(trống)'}
                    </pre>
                  </div>
                  <div>
                    <span className="block font-sans text-[10px] font-bold uppercase tracking-wider opacity-70">
                      Kỳ vọng
                    </span>
                    <pre className="mt-0.5 whitespace-pre-wrap break-words text-emerald-700 dark:text-emerald-300">
                      {test.expectedOutput}
                    </pre>
                  </div>
                  {test.errorMessage && (
                    <div className="sm:col-span-2 rounded-lg bg-rose-500/10 px-2.5 py-1.5 text-rose-800 dark:text-rose-200">
                      {test.errorMessage}
                    </div>
                  )}
                </div>
              )}
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}
