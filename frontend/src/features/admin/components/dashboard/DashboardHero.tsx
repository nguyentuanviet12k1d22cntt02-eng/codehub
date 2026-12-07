import { Suspense, lazy, useMemo } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, CalendarDays, RefreshCw, Sparkles, TriangleAlert, TrendingUp } from 'lucide-react';

const HeroStage3D = lazy(() => import('./HeroStage3D'));

const numberFormatter = new Intl.NumberFormat('vi-VN');

interface DashboardHeroProps {
    totalUsers: number;
    totalCourses: number;
    totalSubmissions: number;
    passPercent: number;
    refreshing: boolean;
    greetKey: number;
    onRefresh: () => void;
}

function greetingFor(hour: number) {
    if (hour < 11) return 'Chào buổi sáng';
    if (hour < 14) return 'Chào buổi trưa';
    if (hour < 18) return 'Chào buổi chiều';
    return 'Chào buổi tối';
}

function readAdminName() {
    try {
        const raw = localStorage.getItem('user');
        if (!raw) return '';
        const user = JSON.parse(raw) as { fullName?: string; username?: string };
        return (user.fullName || user.username || '').trim();
    } catch {
        return '';
    }
}

function StagePlaceholder() {
    return (
        <div className="flex h-full items-center justify-center" aria-hidden="true">
            <span className="h-40 w-40 animate-pulse rounded-full bg-gradient-to-br from-violet-200/70 to-sky-200/70 blur-xl dark:from-violet-500/20 dark:to-sky-500/20" />
        </div>
    );
}

export function DashboardHero({
    totalUsers,
    totalCourses,
    totalSubmissions,
    passPercent,
    refreshing,
    greetKey,
    onRefresh,
}: DashboardHeroProps) {
    const { greeting, today } = useMemo(() => {
        const date = new Date();
        return {
            greeting: greetingFor(date.getHours()),
            today: date.toLocaleDateString('vi-VN', { weekday: 'long', day: '2-digit', month: '2-digit', year: 'numeric' }),
        };
    }, []);
    const name = useMemo(() => readAdminName(), []);
    const healthy = passPercent >= 50;
    const mood = passPercent >= 70 ? 'good' : healthy ? 'neutral' : 'concern';

    return (
        <section className="relative isolate overflow-hidden rounded-[32px] border border-white/70 bg-[linear-gradient(135deg,#ffffff_0%,#eef2ff_46%,#e0f2fe_100%)] shadow-[0_30px_80px_-48px_rgba(67,56,202,0.55)] dark:border-white/10 dark:bg-[linear-gradient(135deg,#0f1226_0%,#161a3d_52%,#0b2234_100%)]">
            {/* Decorative backdrop: dot grid, glows and the pedestal halo. */}
            <div
                className="absolute inset-0 -z-10 opacity-60 [background-image:radial-gradient(rgba(99,102,241,0.18)_1px,transparent_1px)] [background-size:22px_22px] [mask-image:linear-gradient(90deg,transparent,black_35%,black_70%,transparent)] dark:[background-image:radial-gradient(rgba(165,180,252,0.14)_1px,transparent_1px)]"
                aria-hidden="true"
            />
            <div className="absolute -left-24 -top-24 -z-10 h-72 w-72 rounded-full bg-violet-300/30 blur-3xl dark:bg-violet-600/20" aria-hidden="true" />
            <div className="absolute -bottom-28 right-10 -z-10 h-80 w-80 rounded-full bg-sky-300/35 blur-3xl dark:bg-sky-500/15" aria-hidden="true" />

            <div className="grid items-center gap-2 px-6 pt-7 sm:px-9 lg:grid-cols-[minmax(0,1.25fr)_minmax(280px,0.75fr)] lg:py-2 lg:pr-4">
                <div className="lg:py-8">
                    <div className="flex flex-wrap items-center gap-2">
                        <span className="inline-flex items-center gap-1.5 rounded-full border border-violet-200/80 bg-white/80 px-3 py-1 text-[10px] font-extrabold uppercase tracking-[0.16em] text-violet-700 shadow-sm backdrop-blur dark:border-violet-400/20 dark:bg-white/5 dark:text-violet-200">
                            <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                            Trung tâm điều hành
                        </span>
                        <span className="inline-flex items-center gap-1.5 rounded-full bg-white/60 px-3 py-1 text-[11px] font-semibold capitalize text-slate-600 backdrop-blur dark:bg-white/5 dark:text-slate-300">
                            <CalendarDays className="h-3.5 w-3.5" aria-hidden="true" />
                            {today}
                        </span>
                    </div>

                    <h2 className="mt-5 text-[28px] font-black leading-[1.1] tracking-[-0.045em] text-slate-950 dark:text-white sm:text-[38px]">
                        {greeting}
                        {name ? ',' : ''}
                        {name && (
                            <>
                                <br />
                                <span className="bg-gradient-to-r from-violet-600 via-indigo-600 to-sky-500 bg-clip-text text-transparent dark:from-violet-300 dark:via-indigo-300 dark:to-sky-300">
                                    {name}
                                </span>
                            </>
                        )}
                    </h2>

                    <p className="mt-4 max-w-xl text-[15px] leading-7 text-slate-600 dark:text-slate-300">
                        Hệ thống đang có <strong className="font-extrabold text-slate-900 dark:text-white">{numberFormatter.format(totalUsers)}</strong> tài khoản,{' '}
                        <strong className="font-extrabold text-slate-900 dark:text-white">{numberFormatter.format(totalCourses)}</strong> khóa học và{' '}
                        <strong className="font-extrabold text-slate-900 dark:text-white">{numberFormatter.format(totalSubmissions)}</strong> lượt nộp bài.
                    </p>

                    <div
                        className={`mt-5 inline-flex max-w-full items-start gap-2.5 rounded-2xl border px-4 py-3 text-sm font-semibold backdrop-blur ${healthy
                            ? 'border-emerald-200 bg-emerald-50/80 text-emerald-800 dark:border-emerald-400/20 dark:bg-emerald-500/10 dark:text-emerald-200'
                            : 'border-amber-200 bg-amber-50/80 text-amber-900 dark:border-amber-400/20 dark:bg-amber-500/10 dark:text-amber-200'
                            }`}
                    >
                        {healthy
                            ? <TrendingUp className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                            : <TriangleAlert className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />}
                        <span>
                            Tỷ lệ vượt qua toàn hệ thống: <strong className="font-black">{passPercent}%</strong>
                            {healthy ? '. Học viên đang làm tốt.' : '. Nên xem lại các bài chưa đạt.'}
                        </span>
                    </div>

                    <div className="mt-6 flex flex-wrap gap-2.5 pb-2 sm:gap-3 lg:pb-0">
                        <button
                            type="button"
                            onClick={onRefresh}
                            disabled={refreshing}
                            className="inline-flex min-h-11 cursor-pointer items-center gap-2 rounded-xl bg-gradient-to-r from-violet-600 to-indigo-600 px-3.5 text-[13px] sm:px-5 sm:text-sm font-bold text-white shadow-[0_12px_28px_-12px_rgba(79,70,229,0.8)] transition hover:-translate-y-0.5 hover:shadow-[0_16px_32px_-12px_rgba(79,70,229,0.9)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-500 focus-visible:ring-offset-2 disabled:cursor-wait disabled:opacity-80"
                        >
                            <RefreshCw className={`h-4 w-4 ${refreshing ? 'animate-spin' : ''}`} aria-hidden="true" />
                            {refreshing ? 'Đang làm mới…' : 'Làm mới'}
                        </button>
                        <Link
                            to="/admin/submissions"
                            className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-slate-200 bg-white/80 px-3.5 text-[13px] sm:px-5 sm:text-sm font-bold text-slate-700 shadow-sm backdrop-blur transition hover:-translate-y-0.5 hover:border-violet-300 hover:text-violet-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-500 dark:border-white/10 dark:bg-white/5 dark:text-slate-200 dark:hover:text-violet-200"
                        >
                            Duyệt bài nộp
                            <ArrowRight className="h-4 w-4" aria-hidden="true" />
                        </Link>
                    </div>
                </div>

                <div className="relative mx-auto -mt-2 h-[250px] w-full max-w-[380px] sm:mt-0 sm:h-[340px]">
                    <div className="absolute inset-x-6 bottom-6 -z-10 h-24 rounded-[50%] bg-violet-400/30 blur-2xl dark:bg-violet-500/25" aria-hidden="true" />
                    <Suspense fallback={<StagePlaceholder />}>
                        <HeroStage3D greetKey={greetKey} mood={mood} />
                    </Suspense>
                </div>
            </div>
        </section>
    );
}
