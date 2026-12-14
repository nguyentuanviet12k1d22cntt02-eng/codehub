import { useState } from 'react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import { CheckCircle2, CircleAlert, Code2, LoaderCircle, Send, XCircle } from 'lucide-react';
import { PracticeCodeEditor } from '../../adaptive-learning/components/PracticeCodeEditor';
import { DIFFICULTY_LABEL, editorLanguage, type DiagnosticExercise, type GradingResult } from '../services/diagnosticApi';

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

/** Đề bài, test công khai, ô soạn code và kết quả chấm EC2 cho bài AI đã kiểm định.
 * Nơi dùng đặt key = itemId để bài mới có ô soạn mới (code khởi đầu của bài đó). */
export default function ExerciseWorkbench({ exercise, grading, submitting, onSubmit, lockedAfterGrading, footer }: Props) {
  const [code, setCode] = useState(exercise.starterCode ?? '');
  const locked = submitting || (!!lockedAfterGrading && !!grading);

  return (
    <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)]">
      <section className="rounded-2xl border border-border-custom bg-bg-secondary p-6" aria-labelledby="exercise-title">
        <div className="flex flex-wrap items-center gap-2 text-xs font-bold">
          <span className="rounded-full bg-accent-bg px-2.5 py-1 text-accent-custom">{exercise.skillName}</span>
          {exercise.difficulty && <span className="rounded-full border border-border-custom px-2.5 py-1 text-text-secondary">{DIFFICULTY_LABEL[exercise.difficulty] ?? exercise.difficulty}</span>}
          <span className="rounded-full border border-border-custom px-2.5 py-1 text-text-tertiary">Bài đã kiểm định trên máy chấm</span>
        </div>
        <h2 id="exercise-title" className="mt-4 text-xl font-extrabold">{exercise.title}</h2>
        <div className="prose prose-sm mt-4 max-w-none text-text-primary dark:prose-invert">
          <ReactMarkdown remarkPlugins={[remarkGfm]}>{exercise.problemDescription}</ReactMarkdown>
        </div>
        {(!!exercise.forbiddenConstructs?.length || !!exercise.requiredConstructs?.length) && (
          <div className="mt-4 rounded-xl border border-amber-500/30 bg-amber-500/10 p-3 text-sm">
            <p className="font-bold">Ràng buộc bộ chấm sẽ kiểm tra</p>
            {!!exercise.requiredConstructs?.length && <p className="mt-1">Bắt buộc dùng: <code className="font-mono font-bold">{exercise.requiredConstructs.join(', ')}</code></p>}
            {!!exercise.forbiddenConstructs?.length && <p className="mt-1">Không được dùng: <code className="font-mono font-bold">{exercise.forbiddenConstructs.join(', ')}</code></p>}
          </div>
        )}
        {exercise.testCases.length > 0 && (
          <div className="mt-6">
            <h3 className="text-sm font-bold">Ví dụ (test công khai)</h3>
            <div className="mt-2 space-y-2">
              {exercise.testCases.map((test, index) => (
                <div key={test.id} className="grid gap-2 rounded-xl border border-border-custom bg-bg-primary p-3 font-mono text-xs sm:grid-cols-2">
                  <div><span className="block font-sans text-[11px] font-bold text-text-tertiary">Input {index + 1}</span><pre className="mt-1 whitespace-pre-wrap">{test.input || '(trống)'}</pre></div>
                  <div><span className="block font-sans text-[11px] font-bold text-text-tertiary">Output mong đợi</span><pre className="mt-1 whitespace-pre-wrap">{test.expectedOutput}</pre></div>
                </div>
              ))}
            </div>
            <p className="mt-2 text-xs text-text-tertiary">Bài còn được chấm bằng test ẩn trên máy chấm EC2.</p>
          </div>
        )}
      </section>

      <section className="space-y-4" aria-label="Bài làm">
        <div className="overflow-hidden rounded-2xl border border-border-custom">
          <PracticeCodeEditor code={code} language={editorLanguage(exercise.language)} readOnly={locked} onChange={setCode} />
        </div>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="flex items-center gap-2 text-xs text-text-tertiary"><Code2 className="h-3.5 w-3.5" />Đúng/sai do test quyết định; AI chỉ viết nhận xét.</p>
          <button type="button" disabled={locked || !code.trim()} onClick={() => onSubmit(code)}
            className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-accent-custom px-5 text-sm font-bold text-white transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-50">
            {submitting ? <LoaderCircle className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
            {submitting ? 'Đang chấm…' : 'Nộp bài'}
          </button>
        </div>
        {grading && <GradingPanel grading={grading} />}
        {footer}
      </section>
    </div>
  );
}

function GradingPanel({ grading }: { grading: GradingResult }) {
  const passed = grading.isPassed;
  return (
    <div role="status" className={`rounded-2xl border p-5 ${passed ? 'border-emerald-300 bg-emerald-50 text-emerald-950 dark:border-emerald-500/30 dark:bg-emerald-500/10 dark:text-emerald-100' : 'border-amber-300 bg-amber-50 text-amber-950 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-100'}`}>
      <div className="flex items-center gap-2 font-extrabold">
        {passed ? <CheckCircle2 className="h-5 w-5" /> : <CircleAlert className="h-5 w-5" />}
        {passed ? 'Đạt' : 'Chưa đạt'} · {grading.passedCases}/{grading.totalCases} test
      </div>
      <p className="mt-2 text-sm font-bold">{grading.guidance.title}{grading.guidance.location ? ` · ${grading.guidance.location}` : ''}</p>
      <p className="mt-1 text-sm leading-6">{grading.guidance.reason}</p>
      {grading.guidance.hint && <p className="mt-1 text-sm leading-6 opacity-90">{grading.guidance.hint}</p>}
      <p className="mt-1 text-[11px] opacity-70">{grading.guidance.source === 'AI' ? 'Nhận xét do AI viết dựa trên kết quả chấm.' : 'Nhận xét từ kết quả chấm.'}</p>
      <ul className="mt-3 space-y-1 text-xs">
        {grading.results.map(test => (
          <li key={test.testCaseId} className="flex items-start gap-2">
            {test.passed ? <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0" /> : <XCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />}
            <span className="min-w-0">
              Test {test.testCaseId}{test.is_hidden ? ' (ẩn)' : ''}: {test.passed ? 'đạt' : 'sai'}
              {!test.passed && !test.is_hidden && <span className="block font-mono opacity-80">Nhận: {test.actualOutput || '(trống)'} · Cần: {test.expectedOutput}{test.errorMessage ? ` · ${test.errorMessage}` : ''}</span>}
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}
