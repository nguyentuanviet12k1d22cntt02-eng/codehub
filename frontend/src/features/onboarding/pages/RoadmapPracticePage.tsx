import { useCallback, useEffect, useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import { ArrowLeft, CheckCircle2, CircleAlert, LoaderCircle, Trophy } from 'lucide-react';
import AppNavbar from '../../../components/AppNavbar';
import ExerciseWorkbench from '../components/ExerciseWorkbench';
import { DiagnosticApiError, diagnosticApi, type GradingResult, type PracticeView } from '../services/diagnosticApi';

const asError = (reason: unknown, fallback: string) => reason instanceof DiagnosticApiError
  ? { code: reason.code, message: reason.message } : { code: null, message: reason instanceof Error ? reason.message : fallback };

/**
 * Mục "Luyện tập AI" của lộ trình (spec lộ trình mục 6, A7/A9): kỹ năng chưa có bài học. Đạt một bài AI đã kiểm định
 * thì mục hoàn thành và mục kế tiếp được mở. Chưa đạt thì nộp lại hoặc đổi sang bài khác cùng kỹ năng.
 */
export default function RoadmapPracticePage() {
  const { itemId = '' } = useParams();
  const [search] = useSearchParams();
  const roadmapId = search.get('roadmapId');
  const [view, setView] = useState<PracticeView | null>(null);
  const [grading, setGrading] = useState<GradingResult | null>(null);
  const [error, setError] = useState<{ code: string | null; message: string } | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const back = roadmapId ? `/roadmap/${roadmapId}` : '/roadmap';

  const load = useCallback(async () => {
    try {
      const next = await diagnosticApi.practice(itemId);
      setError(null);
      setGrading(null);
      setView(next);
    } catch (reason) { setError(asError(reason, 'Không thể tải bài luyện tập.')); }
  }, [itemId]);
  useEffect(() => {
    const initial = window.setTimeout(() => void load(), 0);
    return () => window.clearTimeout(initial);
  }, [load]);

  const submit = async (code: string) => {
    if (!view?.exercise) return;
    setSubmitting(true);
    setError(null);
    try {
      const outcome = await diagnosticApi.submitPractice(itemId, view.exercise.poolItemId, code);
      setGrading(outcome.grading);
      if (outcome.completed) setView({ ...view, status: 'COMPLETED' });
    } catch (reason) {
      setError(asError(reason, 'Không thể nộp bài.'));
    } finally { setSubmitting(false); }
  };

  return (
    <div className="min-h-screen bg-bg-primary text-text-primary">
      <AppNavbar />
      <main className="mx-auto w-full max-w-6xl px-4 py-8 sm:px-6">
        <Link to={back} className="inline-flex items-center gap-2 text-sm font-bold text-text-secondary hover:text-accent-custom"><ArrowLeft className="h-4 w-4" />Về lộ trình</Link>
        <header className="mb-6 mt-4">
          <p className="text-sm font-bold uppercase tracking-[0.16em] text-accent-custom">Luyện tập AI</p>
          <h1 className="mt-1 text-2xl font-extrabold">{view?.exercise?.skillName ?? 'Bài luyện tập'}</h1>
          <p className="mt-2 max-w-3xl text-sm leading-6 text-text-secondary">Khoá học chưa có bài học cho kỹ năng này. Bài do AI sinh từ mô tả kỹ năng và đã chạy kiểm định trên máy chấm; đạt một bài là hoàn thành mục.</p>
        </header>

        {error && (
          <div role="alert" className="mb-6 flex items-center gap-3 rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-950 dark:border-rose-500/30 dark:bg-rose-500/10 dark:text-rose-100">
            <CircleAlert className="h-5 w-5 shrink-0" />
            <span className="flex-1">{error.code === 'PRACTICE_NOT_READY' ? 'AI đang sinh và kiểm định bài cho kỹ năng này. Hãy quay lại sau ít phút.' : error.message}</span>
            {error.code === 'PRACTICE_NOT_READY' && <button type="button" onClick={() => void load()} className="rounded-lg border border-current/20 px-3 py-1.5 font-bold">Thử lại</button>}
          </div>
        )}

        {!view && !error && <div className="flex min-h-48 items-center justify-center gap-2 text-sm text-text-secondary"><LoaderCircle className="h-4 w-4 animate-spin" />Đang tải bài luyện tập…</div>}

        {view?.status === 'COMPLETED' && (
          <section className="mb-6 flex flex-col gap-4 rounded-2xl border border-emerald-300 bg-emerald-50 p-6 text-emerald-950 sm:flex-row sm:items-center dark:border-emerald-500/30 dark:bg-emerald-500/10 dark:text-emerald-100">
            <Trophy className="h-8 w-8 shrink-0" />
            <div className="flex-1"><h2 className="font-extrabold">Đã hoàn thành mục luyện tập</h2><p className="mt-1 text-sm">Mục kế tiếp trong lộ trình đã được mở.</p></div>
            <Link to={back} className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-emerald-600 px-5 text-sm font-bold text-white hover:opacity-90"><CheckCircle2 className="h-4 w-4" />Về lộ trình</Link>
          </section>
        )}

        {view?.exercise && (
          <ExerciseWorkbench key={view.exercise.poolItemId} exercise={view.exercise} grading={grading} submitting={submitting} onSubmit={code => void submit(code)}
            lockedAfterGrading={view.status === 'COMPLETED'}
            footer={grading && !grading.isPassed && (
              <button type="button" onClick={() => void load()} className="text-sm font-bold text-text-secondary hover:text-accent-custom">Đổi sang bài khác cùng kỹ năng</button>
            )} />
        )}
      </main>
    </div>
  );
}
