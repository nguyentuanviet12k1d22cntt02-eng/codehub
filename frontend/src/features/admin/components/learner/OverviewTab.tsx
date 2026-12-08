import { Activity, Award, GraduationCap, LoaderCircle, LockOpen, PlayCircle } from 'lucide-react';
import { EmptyState, SectionHeader } from '../dashboard/SectionHeader';
import { ActivityList } from './ActivityList';
import { cardClass, secondaryButton } from './styles';
import type { ActivityItem, CourseProgress, LearnerDetail } from './types';

export function OverviewTab({ user, activity, progress, progressLoading, progressError, onOpenLessons, onOpenSubmissions }: {
    user: LearnerDetail;
    activity: ActivityItem[];
    progress: CourseProgress;
    progressLoading: boolean;
    progressError: boolean;
    onOpenLessons: () => void;
    onOpenSubmissions: () => void;
}) {
    return (
        <div className="grid grid-cols-1 gap-5 xl:grid-cols-12">
            <div className="flex flex-col gap-5 xl:col-span-5">
                <article className={cardClass}>
                    <SectionHeader icon={PlayCircle} title="Tiến độ đang theo" description="Khoá học viên học gần nhất" />
                    {progressLoading && (
                        <p className="mt-5 flex items-center gap-2 text-xs text-text-tertiary">
                            <LoaderCircle className="h-4 w-4 animate-spin" aria-hidden="true" /> Đang tải tiến độ…
                        </p>
                    )}
                    {progressError && <EmptyState message="Không tải được tiến độ bài học." />}
                    {progress && (
                        <div className="mt-5">
                            <div className="flex items-baseline justify-between gap-3">
                                <p className="text-sm font-bold text-text-primary">{progress.title}</p>
                                <p className="shrink-0 text-xs font-bold text-text-secondary">{progress.completed}/{progress.total} bài · {progress.percent}%</p>
                            </div>
                            <div
                                className="mt-2 h-2 overflow-hidden rounded-full bg-slate-100 dark:bg-white/5"
                                role="progressbar"
                                aria-label="Tiến độ khoá học"
                                aria-valuenow={progress.percent}
                                aria-valuemin={0}
                                aria-valuemax={100}
                            >
                                <div className="h-full rounded-full bg-violet-600" style={{ width: `${progress.percent}%` }} />
                            </div>
                            <div className="mt-4 rounded-xl bg-slate-50 p-4 dark:bg-white/[0.04]">
                                <p className="text-xs font-semibold text-text-tertiary">Bài chưa hoàn thành đầu tiên</p>
                                <p className="mt-1 text-sm font-bold text-text-primary">
                                    {progress.next ? progress.next.title : progress.total ? 'Đã hoàn thành mọi bài' : 'Khoá chưa có bài học'}
                                </p>
                                {progress.next && <p className="mt-0.5 text-xs text-text-tertiary">{progress.next.moduleTitle}</p>}
                            </div>
                            <button type="button" onClick={onOpenLessons} className={`mt-4 ${secondaryButton}`}>
                                <LockOpen className="h-4 w-4" aria-hidden="true" /> Xem lộ trình và mở khoá
                            </button>
                        </div>
                    )}
                </article>

                {(user.enrollments.length > 0 || user.certificates.length > 0) && (
                    <article className={cardClass}>
                        <SectionHeader icon={GraduationCap} title="Đăng ký và chứng chỉ" description={`${user.enrollments.length} khoá đã đăng ký · ${user.certificates.length} chứng chỉ`} />
                        <ul className="m-0 mt-4 list-none space-y-2 p-0">
                            {user.enrollments.map(item => (
                                <li key={item.id} className="flex justify-between gap-3 text-xs">
                                    <span className="font-bold text-text-primary">{item.course.title}</span>
                                    <span className="shrink-0 text-text-tertiary">{new Date(item.enrolledAt).toLocaleDateString('vi-VN')}</span>
                                </li>
                            ))}
                            {user.certificates.map(item => (
                                <li key={item.id} className="flex items-center gap-2 text-xs font-bold text-amber-700 dark:text-amber-300">
                                    <Award className="h-4 w-4" aria-hidden="true" /> {item.course.title}
                                </li>
                            ))}
                        </ul>
                    </article>
                )}
            </div>

            <article className={`${cardClass} xl:col-span-7`}>
                <SectionHeader icon={Activity} title="Hoạt động gần đây" description="5 lượt nộp mới nhất" />
                {activity.length > 0 ? (
                    <div className="mt-3">
                        <ActivityList items={activity.slice(0, 5)} />
                        <button type="button" onClick={onOpenSubmissions} className={`mt-3 ${secondaryButton}`}>Xem thêm bài nộp</button>
                    </div>
                ) : (
                    <EmptyState message="Học viên chưa nộp bài nào." />
                )}
            </article>
        </div>
    );
}
