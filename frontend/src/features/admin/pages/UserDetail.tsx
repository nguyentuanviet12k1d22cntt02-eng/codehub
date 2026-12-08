import { useMemo, useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import { keepPreviousData, useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowLeft, BarChart3, Code2, KeyRound, LayoutDashboard, LoaderCircle, XCircle } from 'lucide-react';
import { useSkillGraph } from '../../adaptive-learning/useSkillGraph';
import { adminApi } from '../services/adminApi';
import { LessonUnlockPanel } from '../components/LessonUnlockPanel';
import { AlertStrip } from '../components/learner/AlertStrip';
import { EditProfileDialog, ResetPasswordDialog } from '../components/learner/AccountDialogs';
import { KnowledgeTab } from '../components/learner/KnowledgeTab';
import { summarizeKnowledge } from '../components/learner/knowledge';
import { LearnerHeader, type HeaderStat } from '../components/learner/LearnerHeader';
import { OverviewTab } from '../components/learner/OverviewTab';
import { SubmissionsTab } from '../components/learner/SubmissionsTab';
import {
    activityOf, languageLabels, lastActiveAt, percentOf,
    type LearnerDetail, type LearnerOverview, type SkillGraph, type SupportedLanguage,
} from '../components/learner/types';

const tabs = [
    { key: 'overview', label: 'Tổng quan', icon: LayoutDashboard },
    { key: 'lessons', label: 'Lộ trình và mở khoá', icon: KeyRound },
    { key: 'skills', label: 'Năng lực', icon: BarChart3 },
    { key: 'submissions', label: 'Bài nộp', icon: Code2 },
] as const;

type TabKey = (typeof tabs)[number]['key'];

export default function UserDetail() {
    const { id = '' } = useParams<{ id: string }>();
    const queryClient = useQueryClient();
    const [searchParams, setSearchParams] = useSearchParams();
    const requested = searchParams.get('tab');
    const tab: TabKey = tabs.find(item => item.key === requested)?.key ?? 'overview';
    const [language, setLanguage] = useState<SupportedLanguage>('PYTHON');
    const [dialog, setDialog] = useState<'edit' | 'password' | null>(null);
    const [notice, setNotice] = useState('');

    // Đổi ngôn ngữ giữ lại dữ liệu cũ để đầu trang và tab không biến mất.
    const userQuery = useQuery<LearnerDetail>({
        queryKey: ['admin', 'learner', id, language],
        queryFn: () => adminApi.getUserById(id, language),
        placeholderData: keepPreviousData,
        enabled: !!id,
    });
    const overviewQuery = useQuery<LearnerOverview>({
        queryKey: ['admin', 'overview', id],
        queryFn: () => adminApi.getLearnerOverview(id),
        enabled: !!id,
    });
    const graphQuery = useSkillGraph(language);

    const user = userQuery.data?.id === id ? userQuery.data : undefined;
    const knowledgeLoading = userQuery.isPlaceholderData || graphQuery.isLoading;
    const summary = useMemo(() => {
        const graph = graphQuery.data as unknown as SkillGraph | undefined;
        return graph && user ? summarizeKnowledge(graph, user.masteryProfile) : null;
    }, [graphQuery.data, user]);
    const activity = useMemo(() => (user ? activityOf(user) : []), [user]);

    const openTab = (next: TabKey, courseId?: string) => setSearchParams(
        next === 'overview' ? {} : { tab: next, ...(courseId ? { course: courseId } : {}) },
        { replace: true },
    );
    const requestedCourse = searchParams.get('course') ?? undefined;

    if (!user) {
        return (
            <div className="mx-auto flex min-h-[60vh] w-full max-w-[1480px] items-center justify-center">
                {userQuery.isError ? (
                    <div className="max-w-md rounded-3xl border border-rose-200 bg-white p-8 text-center dark:border-rose-500/20 dark:bg-bg-secondary">
                        <XCircle className="mx-auto h-10 w-10 text-rose-500" aria-hidden="true" />
                        <h2 className="mt-4 text-lg font-black text-text-primary">Không mở được hồ sơ</h2>
                        <p className="mt-2 text-sm text-text-secondary">Không tải được hồ sơ học viên này.</p>
                        <Link to="/admin/users" className="mt-5 inline-flex min-h-11 items-center gap-2 rounded-xl bg-violet-600 px-5 text-sm font-bold text-white">
                            <ArrowLeft className="h-4 w-4" aria-hidden="true" /> Quay lại danh sách
                        </Link>
                    </div>
                ) : (
                    <p role="status" className="flex items-center gap-3 text-sm font-bold text-text-primary">
                        <LoaderCircle className="h-6 w-6 animate-spin text-violet-600" aria-hidden="true" /> Đang tải hồ sơ học viên…
                    </p>
                )}
            </div>
        );
    }

    const totalSubmissions = user._count.submissions + user._count.practiceSubmissions;
    const overview = overviewQuery.data;
    const pending = overviewQuery.isError ? '—' : '…';
    const course = overview?.courses[0];
    const graded = overview ? overview.submissions.passed + overview.submissions.failed : 0;
    const stats: HeaderStat[] = [
        {
            label: 'Tiến độ khoá học',
            value: course ? `${course.completed}/${course.required}` : overview ? '—' : pending,
            hint: course?.title ?? (overview ? 'Chưa học khoá nào' : undefined),
        },
        {
            label: 'Tỉ lệ nộp đạt',
            value: !overview ? pending : graded ? `${percentOf(overview.submissions.passed, graded)}%` : '—',
            hint: overview ? `${overview.submissions.passed}/${graded} lượt đã chấm` : undefined,
        },
        { label: 'Học liên tiếp', value: overview ? `${overview.streakDays} ngày` : pending, hint: 'Tính đến hôm nay' },
        {
            label: 'Kỹ năng đã vững',
            value: knowledgeLoading ? '…' : summary ? `${summary.mastered}/${summary.skills.length}` : '—',
            hint: languageLabels[language],
        },
    ];

    return (
        <div className="mx-auto flex w-full max-w-[1480px] flex-col gap-4 text-left text-text-primary">
            <LearnerHeader
                user={user}
                lastActive={overviewQuery.data ? overviewQuery.data.lastActiveAt : lastActiveAt(user)}
                stats={stats}
                onUnlock={() => openTab('lessons')}
                onEdit={() => { setNotice(''); setDialog('edit'); }}
                onResetPassword={() => { setNotice(''); setDialog('password'); }}
            />

            <p aria-live="polite" className="m-0 empty:hidden">
                {notice && (
                    <span className="inline-block rounded-xl bg-emerald-50 px-4 py-2 text-xs font-bold text-emerald-700 dark:bg-emerald-500/10 dark:text-emerald-300">{notice}</span>
                )}
            </p>

            {overview && <AlertStrip alerts={overview.alerts} onUnlock={courseId => openTab('lessons', courseId)} />}

            <div
                role="tablist"
                aria-label="Nội dung hồ sơ"
                className="sticky top-[76px] z-10 flex gap-1 overflow-x-auto rounded-2xl border border-slate-200/80 bg-white/95 p-1.5 backdrop-blur dark:border-white/10 dark:bg-bg-secondary/95"
                onKeyDown={event => {
                    if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
                    const step = event.key === 'ArrowRight' ? 1 : -1;
                    const next = tabs[(tabs.findIndex(item => item.key === tab) + step + tabs.length) % tabs.length];
                    openTab(next.key);
                    document.getElementById(`learner-tab-${next.key}`)?.focus();
                }}
            >
                {tabs.map(({ key, label, icon: Icon }) => (
                    <button
                        key={key}
                        id={`learner-tab-${key}`}
                        type="button"
                        role="tab"
                        aria-selected={tab === key}
                        aria-controls="learner-tabpanel"
                        tabIndex={tab === key ? 0 : -1}
                        onClick={() => openTab(key)}
                        className={`inline-flex min-h-10 shrink-0 cursor-pointer items-center gap-2 rounded-xl px-4 text-xs font-bold transition ${tab === key
                            ? 'bg-violet-600 text-white'
                            : 'text-text-secondary hover:bg-slate-100 dark:hover:bg-white/5'}`}
                    >
                        <Icon className="h-4 w-4" aria-hidden="true" /> {label}
                    </button>
                ))}
            </div>

            <div id="learner-tabpanel" role="tabpanel" aria-labelledby={`learner-tab-${tab}`}>
                {tab === 'overview' && (
                    <OverviewTab
                        user={user}
                        activity={activity}
                        overview={overview}
                        loading={overviewQuery.isLoading}
                        failed={overviewQuery.isError}
                        onRetry={() => void overviewQuery.refetch()}
                        onOpenLessons={courseId => openTab('lessons', courseId)}
                        onOpenSubmissions={() => openTab('submissions')}
                    />
                )}
                {tab === 'lessons' && <LessonUnlockPanel key={`${user.id}-${requestedCourse ?? ''}`} userId={user.id} initialCourseId={requestedCourse} />}
                {tab === 'skills' && (
                    <KnowledgeTab
                        language={language}
                        onLanguageChange={setLanguage}
                        summary={summary}
                        overall={user.masteryProfile?.stats.overall_mastery ?? null}
                        loading={knowledgeLoading}
                    />
                )}
                {tab === 'submissions' && <SubmissionsTab activity={activity} total={totalSubmissions} />}
            </div>

            {dialog === 'edit' && (
                <EditProfileDialog
                    user={user}
                    onClose={() => setDialog(null)}
                    onSaved={() => {
                        setNotice('Đã lưu hồ sơ.');
                        void queryClient.invalidateQueries({ queryKey: ['admin', 'learner', id] });
                    }}
                />
            )}
            {dialog === 'password' && (
                <ResetPasswordDialog user={user} onClose={() => setDialog(null)} onDone={() => setNotice('Đã đổi mật khẩu.')} />
            )}
        </div>
    );
}
