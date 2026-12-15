import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useLocation, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { ArrowRight, CheckCircle2, CircleAlert, CircleDashed, LoaderCircle, MapPinned, RefreshCcw, Sparkles } from 'lucide-react';
import AppNavbar from '../../../components/AppNavbar';
import ExerciseWorkbench from '../components/ExerciseWorkbench';
import {
  DiagnosticApiError, diagnosticApi, DIFFICULTY_LABEL,
  type DiagnosticExercise, type DiagnosticSessionView, type GradingResult, type Readiness, type WeaknessProfile,
} from '../services/diagnosticApi';

const READINESS_POLL_MS = 20000;
const STATUS_STYLE: Record<string, string> = {
  STRONG: 'border-emerald-300 bg-emerald-50 text-emerald-800 dark:border-emerald-500/30 dark:bg-emerald-500/10 dark:text-emerald-200',
  PARTIAL: 'border-amber-300 bg-amber-50 text-amber-900 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-100',
  WEAK: 'border-rose-300 bg-rose-50 text-rose-900 dark:border-rose-500/30 dark:bg-rose-500/10 dark:text-rose-100',
  NOT_MEASURED: 'border-border-custom bg-bg-tertiary text-text-secondary',
};
const STATUS_LABEL: Record<string, string> = { STRONG: 'Vững', PARTIAL: 'Một phần', WEAK: 'Cần củng cố', NOT_MEASURED: 'Chưa đo' };
const ERROR_LABEL: Record<string, string> = { SYNTAX: 'lỗi cú pháp', CONSTRAINT: 'sai yêu cầu cấu trúc', RUNTIME: 'lỗi khi chạy', TIMEOUT: 'quá thời gian', WRONG_OUTPUT: 'sai kết quả' };

/**
 * Bài chẩn đoán AI (spec lộ trình mục 6, A9).
 * /diagnostic/start/:surveyId?language=&goalId= : tạo (hoặc mở lại) lượt từ khảo sát; kho thiếu bài thì hiện tiến độ.
 * /diagnostic/:sessionId : làm bài, rồi xem hồ sơ điểm yếu và tạo lộ trình.
 */
export default function DiagnosticPage() {
  const { surveyId, sessionId } = useParams();
  const [search] = useSearchParams();
  const navigate = useNavigate();
  const [session, setSession] = useState<DiagnosticSessionView | null>(null);
  const [readiness, setReadiness] = useState<Readiness | null>(null);
  const [error, setErrorText] = useState<string | null>(null);
  const [authExpired, setAuthExpired] = useState(false);
  const errorRef = useRef<HTMLDivElement>(null);
  const location = useLocation();
  /** Lỗi có thể xảy ra khi người học đang ở cuối trang (nút Tạo lộ trình): luôn cuộn tới thông báo. */
  const setError = useCallback((message: string | null, reason?: unknown) => {
    setErrorText(message);
    setAuthExpired(reason instanceof DiagnosticApiError && reason.code === 'AUTH_EXPIRED');
  }, []);
  useEffect(() => {
    if (error) errorRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
  }, [error]);
  const [shown, setShown] = useState<{ exercise: DiagnosticExercise; grading: GradingResult | null } | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [profile, setProfile] = useState<WeaknessProfile | null>(null);
  const [creatingRoadmap, setCreatingRoadmap] = useState(false);

  const show = useCallback((view: DiagnosticSessionView) => {
    setSession(view);
    setShown(view.currentItem ? { exercise: view.currentItem, grading: null } : null);
  }, []);

  const start = useCallback(async () => {
    if (!surveyId) return;
    try {
      const view = await diagnosticApi.start(surveyId);
      navigate(`/diagnostic/${view.id}`, { replace: true });
    } catch (reason) {
      if (reason instanceof DiagnosticApiError && reason.code === 'DIAGNOSTIC_POOL_NOT_READY') {
        const language = search.get('language'), goalId = search.get('goalId');
        if (language && goalId) setReadiness(await diagnosticApi.readiness(language, goalId).catch(() => null));
        else setError(reason.message);
      } else setError(reason instanceof Error ? reason.message : 'Không thể tạo bài chẩn đoán.', reason);
    }
  }, [surveyId, search, navigate, setError]);

  useEffect(() => {
    const initial = window.setTimeout(() => void start(), 0);
    return () => window.clearTimeout(initial);
  }, [start]);

  // Kho thiếu bài: hỏi lại định kỳ, đủ thì tự tạo lượt.
  useEffect(() => {
    if (!readiness || readiness.ready || !surveyId) return;
    const language = search.get('language'), goalId = search.get('goalId');
    const timer = setInterval(async () => {
      const next = await diagnosticApi.readiness(language!, goalId!).catch(() => null);
      if (next) setReadiness(next);
      if (next?.ready) void start();
    }, READINESS_POLL_MS);
    return () => clearInterval(timer);
  }, [readiness, surveyId, search, start]);

  useEffect(() => {
    if (!sessionId) return;
    diagnosticApi.get(sessionId).then(show).catch(reason => setError(reason instanceof Error ? reason.message : 'Không thể tải bài chẩn đoán.', reason));
  }, [sessionId, show, setError]);

  useEffect(() => {
    if (!session?.profileReady || shown) return;
    diagnosticApi.profile(session.id).then(setProfile).catch(reason => setError(reason instanceof Error ? reason.message : 'Không thể tải hồ sơ.', reason));
  }, [session, shown, setError]);

  const submit = async (code: string) => {
    if (!session || !shown) return;
    setSubmitting(true);
    setError(null);
    try {
      const { grading, session: next } = await diagnosticApi.submit(session.id, shown.exercise.itemId, code);
      setSession(next);
      setShown({ exercise: shown.exercise, grading });
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Không thể nộp bài.', reason);
    } finally { setSubmitting(false); }
  };

  const createRoadmap = async () => {
    if (!session) return;
    setCreatingRoadmap(true);
    setError(null);
    try {
      const { roadmapId } = await diagnosticApi.createRoadmap(session.id);
      navigate(`/roadmap/${roadmapId}`);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Không thể tạo lộ trình.', reason);
      setCreatingRoadmap(false);
    }
  };

  return (
    <div className="min-h-screen bg-bg-primary text-text-primary">
      <AppNavbar />
      <main className="mx-auto w-full max-w-6xl px-4 py-8 sm:px-6">
        <header className="mb-6">
          <p className="text-sm font-bold uppercase tracking-[0.16em] text-accent-custom">Bài chẩn đoán</p>
          <h1 className="mt-1 text-2xl font-extrabold sm:text-3xl">{profile ? 'Kết quả chẩn đoán' : 'Đánh giá năng lực bằng bài code thật'}</h1>
          {!profile && <p className="mt-2 max-w-3xl text-sm leading-6 text-text-secondary">Bài lấy từ kho đã kiểm định trên máy chấm, theo bộ đề hợp với điểm khảo sát. Làm đúng thì bài sau khó hơn, sai thì dễ hơn. Mỗi bài chỉ nộp một lần.</p>}
        </header>

        {error && (
          <div ref={errorRef} role="alert" className="mb-6 flex flex-wrap items-center gap-3 rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-950 dark:border-rose-500/30 dark:bg-rose-500/10 dark:text-rose-100">
            <CircleAlert className="h-5 w-5 shrink-0" /><span className="min-w-0 flex-1">{error}</span>
            {authExpired && (
              <Link to={`/login?redirect=${encodeURIComponent(location.pathname + location.search)}`}
                className="inline-flex min-h-10 items-center rounded-xl bg-accent-custom px-4 text-sm font-bold text-white hover:opacity-90">
                Đăng nhập lại
              </Link>
            )}
          </div>
        )}

        {readiness && !readiness.ready && <ReadinessPanel readiness={readiness} onRetry={() => void start()} />}

        {!session && !readiness && !error && <div className="flex min-h-48 items-center justify-center gap-2 text-sm text-text-secondary"><LoaderCircle className="h-4 w-4 animate-spin" />Đang chuẩn bị bài chẩn đoán…</div>}

        {session && !profile && (
          <ol className="mb-6 flex flex-wrap gap-2" aria-label="Tiến độ">
            {session.progress.map(step => (
              <li key={step.position} title={step.skillName} className={`flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-bold ${step.status === 'PASSED' ? STATUS_STYLE.STRONG : step.status === 'FAILED' ? STATUS_STYLE.WEAK : step.position === shown?.exercise.position ? 'border-accent-custom bg-accent-bg text-accent-custom' : 'border-border-custom text-text-tertiary'}`}>
                {step.status === 'PASSED' ? <CheckCircle2 className="h-3.5 w-3.5" /> : step.status === 'FAILED' ? <CircleAlert className="h-3.5 w-3.5" /> : <CircleDashed className="h-3.5 w-3.5" />}
                Bài {step.position}{step.difficulty ? ` · ${DIFFICULTY_LABEL[step.difficulty] ?? step.difficulty}` : ''}
              </li>
            ))}
          </ol>
        )}

        {session && shown && !profile && (
          <ExerciseWorkbench key={shown.exercise.itemId} exercise={shown.exercise} grading={shown.grading} submitting={submitting} onSubmit={code => void submit(code)} lockedAfterGrading
            footer={shown.grading && (
              <button type="button" onClick={() => show(session)} className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-accent-custom px-5 text-sm font-bold text-white hover:opacity-90">
                {session.currentItem ? 'Bài tiếp theo' : 'Xem kết quả chẩn đoán'}<ArrowRight className="h-4 w-4" />
              </button>
            )} />
        )}

        {profile && session && <ProfileView profile={profile} creating={creatingRoadmap} onCreateRoadmap={() => void createRoadmap()} />}
      </main>
    </div>
  );
}

function ReadinessPanel({ readiness, onRetry }: { readiness: Readiness; onRetry: () => void }) {
  const readySkills = readiness.skills.filter(skill => skill.readyItems > 0).length;
  return (
    <section className="rounded-2xl border border-border-custom bg-bg-secondary p-6" aria-labelledby="readiness-title">
      <h2 id="readiness-title" className="flex items-center gap-2 text-lg font-extrabold">{readiness.generationEnabled ? <LoaderCircle className="h-5 w-5 animate-spin text-accent-custom" /> : <CircleAlert className="h-5 w-5 text-amber-500" />}{readiness.generationEnabled ? 'AI đang chuẩn bị bài chẩn đoán' : 'Chưa có đủ bài chẩn đoán'}</h2>
      <p className="mt-2 text-sm leading-6 text-text-secondary">
        Cần bài đã kiểm định cho ít nhất {readiness.minimumSkills} kỹ năng; hiện có {readySkills}/{readiness.skills.length}.
        {readiness.generationEnabled ? ' Hệ thống đang sinh thêm bài và tự mở bài chẩn đoán khi đủ.' : ' Việc sinh bài tự động đang tắt; hãy báo quản trị viên.'}
      </p>
      <ul className="mt-4 grid gap-2 sm:grid-cols-2">
        {readiness.skills.map(skill => (
          <li key={skill.skillId} className="flex items-center justify-between rounded-xl border border-border-custom bg-bg-primary px-4 py-2 text-sm">
            <span>{skill.skillName}</span>
            <span className={`text-xs font-bold ${skill.readyItems ? 'text-emerald-600 dark:text-emerald-300' : 'text-text-tertiary'}`}>{skill.readyItems ? `${skill.readyItems} bài` : readiness.generationEnabled ? 'đang sinh' : 'chưa có'}</span>
          </li>
        ))}
      </ul>
      <button type="button" onClick={onRetry} className="mt-5 inline-flex min-h-11 items-center gap-2 rounded-xl border border-border-custom px-4 text-sm font-bold hover:bg-bg-tertiary"><RefreshCcw className="h-4 w-4" />Thử lại ngay</button>
    </section>
  );
}

/** Điểm chẩn đoán và bộ đề: khảo sát chọn bộ khởi điểm, kết quả từng cặp bài đẩy bộ lên/xuống. */
function ScoreCard({ score }: { score: NonNullable<WeaknessProfile['score']> }) {
  return (
    <section aria-labelledby="score-title" className="rounded-2xl border border-border-custom bg-bg-secondary p-6">
      <h2 id="score-title" className="text-lg font-extrabold">Kết quả chẩn đoán</h2>
      <div className="mt-4 grid gap-4 sm:grid-cols-3">
        <div>
          <span className="block text-xs text-text-tertiary">Điểm năng lực</span>
          <span className="mt-1 block text-3xl font-black">{score.diagnosticScore}%</span>
          <div className="mt-2 h-2 overflow-hidden rounded-full bg-bg-tertiary" aria-hidden="true">
            <div className="h-full rounded-full bg-accent-custom" style={{ width: `${score.diagnosticScore}%` }} />
          </div>
        </div>
        {score.surveyScore !== null && (
          <div>
            <span className="block text-xs text-text-tertiary">Điểm khảo sát</span>
            <span className="mt-1 block text-3xl font-black">{score.surveyScore}%</span>
            <span className="mt-1 block text-xs text-text-tertiary">Bắt đầu ở bộ đề {score.startBand}/10</span>
          </div>
        )}
        {score.finalBand !== null && (
          <div>
            <span className="block text-xs text-text-tertiary">Bộ đề cuối</span>
            <span className="mt-1 block text-3xl font-black">{score.finalBand}/10</span>
            <span className="mt-1 block text-xs text-text-tertiary">
              {score.bandHistory.some(step => step.from !== step.to)
                ? `Đã đổi bộ: ${[score.startBand, ...score.bandHistory.filter(step => step.from !== step.to).map(step => step.to)].join(' → ')}`
                : 'Giữ nguyên bộ khởi điểm'}
            </span>
          </div>
        )}
      </div>
      <p className="mt-4 text-xs leading-5 text-text-tertiary">
        Điểm năng lực tính trên mọi bài đã chấm: bài Dễ 1 điểm, Vừa 2, Khó 3, nhân với tỉ lệ test đạt, so với điểm tối đa khi làm đúng toàn bài Khó.
        Bộ đề 1 toàn bài Dễ, bộ 10 gần như toàn bài Khó; sau mỗi 2 bài, làm đúng cả hai thì lên một bộ, dưới 40% điểm thì xuống một bộ.
      </p>
    </section>
  );
}

function ProfileView({ profile, creating, onCreateRoadmap }: { profile: WeaknessProfile; creating: boolean; onCreateRoadmap: () => void }) {
  return (
    <div className="space-y-6">
      {profile.score && <ScoreCard score={profile.score} />}
      <section className="grid gap-3 rounded-2xl border border-border-custom bg-bg-secondary p-6 sm:grid-cols-4">
        {[['Bài đã chấm', profile.summary.graded], ['Đạt', profile.summary.passed], ['Chưa đạt', profile.summary.failed], ['Bỏ qua', profile.summary.skipped]].map(([label, value]) => (
          <div key={label}><span className="block text-xs text-text-tertiary">{label}</span><span className="mt-1 block text-2xl font-black">{value}</span></div>
        ))}
      </section>

      <section aria-labelledby="skills-title">
        <h2 id="skills-title" className="text-lg font-extrabold">Kỹ năng đã đo</h2>
        <ul className="mt-3 grid gap-3 md:grid-cols-2">
          {profile.skills.map(skill => {
            const errors = Object.entries(skill.errorCategories).map(([key, count]) => `${ERROR_LABEL[key] ?? key} ×${count}`).join(', ');
            return (
              <li key={skill.skillId} className={`rounded-xl border p-4 ${STATUS_STYLE[skill.status]}`}>
                <div className="flex items-center justify-between gap-2"><span className="font-bold">{skill.skillName}</span><span className="text-xs font-extrabold">{skill.status === 'PARTIAL' && skill.demonstratedLevel === 'EASY' ? 'Nắm cơ bản' : STATUS_LABEL[skill.status]}</span></div>
                <p className="mt-1 text-xs opacity-80">
                  {skill.attempts.map(item => `${DIFFICULTY_LABEL[item.difficulty ?? ''] ?? ''} ${item.passedCases}/${item.totalCases}`).join(' · ')}
                  {skill.demonstratedLevel ? ` · đạt mức ${DIFFICULTY_LABEL[skill.demonstratedLevel]}` : ''}
                </p>
                {errors && <p className="mt-1 text-xs opacity-80">Lỗi gặp: {errors}</p>}
              </li>
            );
          })}
        </ul>
        {profile.notMeasuredSkillIds.length > 0 && <p className="mt-3 text-xs text-text-tertiary">{profile.notMeasuredSkillIds.length} kỹ năng chưa được đo; lộ trình xếp chúng theo thứ tự chương trình.</p>}
      </section>

      {profile.feedback.length > 0 && (
        <section aria-labelledby="feedback-title">
          <h2 id="feedback-title" className="text-lg font-extrabold">Nhận xét bài chưa đạt</h2>
          <ul className="mt-3 space-y-3">
            {profile.feedback.map(item => (
              <li key={item.position} className="rounded-xl border border-border-custom bg-bg-secondary p-4 text-sm">
                <p className="font-bold">Bài {item.position} · {item.title}</p>
                <p className="mt-1 leading-6 text-text-secondary">{item.reason} {item.hint}</p>
                <p className="mt-1 text-[11px] text-text-tertiary">{item.source === 'AI' ? 'Nhận xét do AI viết dựa trên kết quả chấm.' : 'Nhận xét từ kết quả chấm.'}</p>
              </li>
            ))}
          </ul>
        </section>
      )}

      <section className="flex flex-col gap-4 rounded-2xl border border-accent-custom/40 bg-accent-bg p-6 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="flex items-center gap-2 font-extrabold"><Sparkles className="h-5 w-5 text-accent-custom" />Lộ trình đề xuất</h2>
          <p className="mt-1 text-sm leading-6 text-text-secondary">Lộ trình xếp theo kết quả ở trên: phần còn yếu học trước, bài nền luôn trước bài nâng cao. AI viết nhận xét cho từng kỹ năng sau khi lộ trình được tạo. Kỹ năng chưa có bài học sẽ có bài luyện tập.</p>
        </div>
        <div className="flex shrink-0 flex-col gap-2 sm:items-end">
          <button type="button" onClick={onCreateRoadmap} disabled={creating} className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-accent-custom px-5 text-sm font-bold text-white hover:opacity-90 disabled:opacity-60">
            {creating ? <LoaderCircle className="h-4 w-4 animate-spin" /> : <MapPinned className="h-4 w-4" />}
            {creating ? 'Đang tạo lộ trình…' : 'Tạo lộ trình'}
          </button>
          <Link to="/roadmap" className="text-xs font-bold text-text-secondary hover:text-accent-custom">Xem lộ trình hiện có</Link>
        </div>
      </section>

      <section className="flex flex-col gap-3 rounded-2xl border border-border-custom bg-bg-secondary p-5 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="font-extrabold">Muốn làm lại từ đầu?</h2>
          <p className="mt-1 text-sm leading-6 text-text-secondary">Khảo sát lại (chọn lại ngôn ngữ, mục tiêu, tự đánh giá) rồi làm bài chẩn đoán mới. Kết quả và lộ trình hiện tại vẫn được giữ.</p>
        </div>
        <Link to="/onboarding" className="inline-flex min-h-11 shrink-0 items-center gap-2 rounded-xl border border-border-custom bg-bg-primary px-5 text-sm font-bold text-text-primary hover:border-accent-custom hover:text-accent-custom">
          <RefreshCcw className="h-4 w-4" />Khảo sát lại từ đầu
        </Link>
      </section>
    </div>
  );
}
