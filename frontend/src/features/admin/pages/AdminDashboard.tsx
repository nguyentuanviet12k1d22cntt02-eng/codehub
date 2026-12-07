import { useEffect, useMemo, useRef, useState } from 'react';
import type { CSSProperties, ReactNode } from 'react';
import {
    ClipboardCheck,
    LibraryBig,
    RefreshCw,
    Target,
    TriangleAlert,
    UsersRound,
} from 'lucide-react';
import { adminApi } from '../../../features/admin/services/adminApi';
import { DashboardHero } from '../components/dashboard/DashboardHero';
import { KpiCard } from '../components/dashboard/KpiCard';
import { TrendChart } from '../components/dashboard/TrendChart';
import type { DailyActivity } from '../components/dashboard/TrendChart';
import { SubmissionQuality } from '../components/dashboard/SubmissionQuality';
import type { CourseStats } from '../components/dashboard/SubmissionQuality';
import { AttentionPanel } from '../components/dashboard/AttentionPanel';
import { DashboardLoader } from '../components/dashboard/DashboardLoader';
import { buildAttentionItems } from '../components/dashboard/attentionItems';

interface DashboardStats {
    overview: {
        totalUsers: number;
        totalCourses: number;
        totalLessons: number;
        totalSubmissions: number;
        totalPracticeProblems: number;
    };
    charts: {
        usersByRole: { role: string; count: number }[];
        coursesByLevel: { level: string; count: number }[];
        submissionsByStatus: { status: string; count: number }[];
        courseSubmissionsStats: CourseStats[];
        /** Missing until the backend that adds it is deployed. */
        dailyActivity?: DailyActivity[];
    };
}

const numberFormatter = new Intl.NumberFormat('vi-VN');

/** Wraps a section so it rises into place after the ones before it (first load only). */
function Rise({ step, className = '', children }: { step: number; className?: string; children: ReactNode }) {
    return (
        <div className={`dashboard-rise ${className}`} style={{ '--rise-step': step } as CSSProperties}>
            {children}
        </div>
    );
}

export default function AdminDashboard() {
    const [stats, setStats] = useState<DashboardStats | null>(null);
    const [loading, setLoading] = useState(true);
    // The loader stays up until its runner has reached the flag, even after the data arrived.
    const [revealed, setRevealed] = useState(false);
    const [refreshing, setRefreshing] = useState(false);
    const [greetKey, setGreetKey] = useState(0);
    const hasDataRef = useRef(false);
    const [selectedCourseId, setSelectedCourseId] = useState('all');

    const loadStats = async () => {
        // Keep the page (and the 3D stage) mounted while refreshing existing data.
        const hasData = hasDataRef.current;
        try {
            if (hasData) setRefreshing(true);
            else {
                setLoading(true);
                setRevealed(false);
            }
            const data = await adminApi.getDashboardStats();
            setStats(data);
            hasDataRef.current = true;
        } catch (error) {
            console.error('Failed to load stats:', error);
            if (!hasData) setStats(null);
        } finally {
            setLoading(false);
            setRefreshing(false);
        }
    };

    useEffect(() => {
        // eslint-disable-next-line react-hooks/set-state-in-effect -- fetch dashboard data once when the page mounts
        void loadStats();
    }, []);

    const dashboardData = useMemo(() => {
        if (!stats) return null;

        const statusCount = (status: string) =>
            stats.charts.submissionsByStatus.find((item) => item.status === status)?.count ?? 0;
        const globalPassed = statusCount('PASSED');
        const globalFailed = statusCount('FAILED');
        const globalPending = statusCount('PENDING');
        const globalTotal = globalPassed + globalFailed + globalPending;
        const selectedCourse =
            selectedCourseId === 'all'
                ? null
                : stats.charts.courseSubmissionsStats.find((course) => course.id === selectedCourseId);

        const passed = selectedCourse?.stats.passed ?? globalPassed;
        const failed = selectedCourse?.stats.failed ?? globalFailed;
        const pending = selectedCourse?.stats.pending ?? globalPending;

        const percent = (value: number, base: number) =>
            base > 0 ? Math.round((value / base) * 100) : 0;

        return {
            passed,
            failed,
            pending,
            globalPassed,
            globalFailed,
            globalPending,
            globalTotal,
            globalPassPercent: percent(globalPassed, globalTotal),
            attention: buildAttentionItems({
                passed: globalPassed,
                failed: globalFailed,
                pending: globalPending,
                courses: stats.charts.courseSubmissionsStats,
                days: stats.charts.dailyActivity,
            }),
        };
    }, [selectedCourseId, stats]);

    if (loading || !revealed) {
        return <DashboardLoader finished={!loading} onFinish={() => setRevealed(true)} />;
    }

    if (!stats || !dashboardData) {
        return (
            <div className="mx-auto flex min-h-[68vh] w-full max-w-[1480px] items-center justify-center">
                <div className="flex max-w-md flex-col items-center gap-4 rounded-3xl border border-rose-200 bg-white px-8 py-9 text-center shadow-sm dark:border-rose-500/20 dark:bg-bg-secondary">
                    <span className="flex h-14 w-14 items-center justify-center rounded-2xl bg-rose-50 text-rose-600 dark:bg-rose-500/10 dark:text-rose-300">
                        <TriangleAlert className="h-7 w-7" aria-hidden="true" />
                    </span>
                    <div>
                        <p className="text-base font-extrabold text-text-primary">Chưa tải được dữ liệu tổng quan</p>
                        <p className="mt-1 text-sm leading-6 text-text-secondary">Kết nối dữ liệu có thể đang gián đoạn. Hãy thử tải lại.</p>
                    </div>
                    <button
                        type="button"
                        onClick={() => void loadStats()}
                        className="inline-flex min-h-11 cursor-pointer items-center gap-2 rounded-xl bg-violet-600 px-5 text-sm font-bold text-white shadow-lg shadow-violet-600/20 transition hover:bg-violet-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-500"
                    >
                        <RefreshCw className="h-4 w-4" aria-hidden="true" />
                        Tải lại dữ liệu
                    </button>
                </div>
            </div>
        );
    }

    const levelLabels: Record<string, string> = { BASIC: 'Cơ bản', INTERMEDIATE: 'Trung cấp', ADVANCED: 'Nâng cao' };
    const roleColors: Record<string, string> = { STUDENT: 'bg-violet-500', TEACHER: 'bg-sky-400', ADMIN: 'bg-indigo-800 dark:bg-indigo-300' };
    const levelColors: Record<string, string> = { BASIC: 'bg-sky-400', INTERMEDIATE: 'bg-blue-600', ADVANCED: 'bg-indigo-900 dark:bg-indigo-300' };

    return (
        <div className="mx-auto flex w-full max-w-[1480px] flex-col gap-6 text-left text-text-primary">
            <Rise step={0}>
                <DashboardHero
                    totalUsers={stats.overview.totalUsers}
                    totalCourses={stats.overview.totalCourses}
                    totalSubmissions={stats.overview.totalSubmissions}
                    passPercent={dashboardData.globalPassPercent}
                    refreshing={refreshing}
                    greetKey={greetKey}
                    onRefresh={() => {
                        setGreetKey((key) => key + 1);
                        void loadStats();
                    }}
                />
            </Rise>

            <section className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4" aria-label="Chỉ số tổng quan">
                <Rise step={1} className="h-full">
                    <KpiCard
                        label="Tài khoản"
                        value={stats.overview.totalUsers}
                        hint="Phân bổ theo vai trò"
                        icon={UsersRound}
                        tone="violet"
                        segments={stats.charts.usersByRole.map((item) => ({
                            label: roleLabel(item.role),
                            value: item.count,
                            colorClass: roleColors[item.role] ?? 'bg-violet-500',
                        }))}
                    />
                </Rise>
                <Rise step={2} className="h-full">
                    <KpiCard
                        label="Khóa học"
                        value={stats.overview.totalCourses}
                        hint={`${numberFormatter.format(stats.overview.totalLessons)} bài học đang quản lý`}
                        icon={LibraryBig}
                        tone="sky"
                        segments={stats.charts.coursesByLevel.map((item) => ({
                            label: levelLabels[item.level] ?? item.level,
                            value: item.count,
                            colorClass: levelColors[item.level] ?? 'bg-sky-400',
                        }))}
                    />
                </Rise>
                <Rise step={3} className="h-full">
                    <KpiCard
                        label="Lượt nộp bài"
                        value={stats.overview.totalSubmissions}
                        hint={`${numberFormatter.format(stats.overview.totalPracticeProblems)} bài luyện tập`}
                        icon={ClipboardCheck}
                        tone="emerald"
                        segments={[
                            { label: 'Đạt', value: dashboardData.globalPassed, colorClass: 'bg-emerald-500' },
                            { label: 'Chưa đạt', value: dashboardData.globalFailed, colorClass: 'bg-rose-400' },
                            { label: 'Đang chờ', value: dashboardData.globalPending, colorClass: 'bg-amber-400' },
                        ]}
                    />
                </Rise>
                <Rise step={4} className="h-full">
                    <KpiCard
                        label="Tỷ lệ vượt qua"
                        value={dashboardData.globalPassPercent}
                        suffix="%"
                        hint={`${numberFormatter.format(dashboardData.globalPassed)} / ${numberFormatter.format(dashboardData.globalTotal)} lượt nộp đạt`}
                        icon={Target}
                        tone="amber"
                        ring={dashboardData.globalPassPercent}
                    />
                </Rise>
            </section>

            <Rise step={5}>
                <AttentionPanel items={dashboardData.attention} />
            </Rise>

            <section className="grid grid-cols-1 gap-5 xl:grid-cols-12">
                <Rise step={6} className="xl:col-span-8">
                    <TrendChart days={stats.charts.dailyActivity} />
                </Rise>
                <Rise step={7} className="xl:col-span-4">
                    <SubmissionQuality
                        courses={stats.charts.courseSubmissionsStats}
                        selectedCourseId={selectedCourseId}
                        onSelectCourse={setSelectedCourseId}
                        passed={dashboardData.passed}
                        failed={dashboardData.failed}
                        pending={dashboardData.pending}
                    />
                </Rise>
            </section>
        </div>
    );
}

function roleLabel(role: string) {
    if (role === 'ADMIN') return 'Quản trị viên';
    if (role === 'TEACHER') return 'Giảng viên';
    return 'Học viên';
}
