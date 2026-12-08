import { Activity, Award, GraduationCap, LoaderCircle, LockOpen, PlayCircle } from 'lucide-react';
import { EmptyState, SectionHeader } from '../dashboard/SectionHeader';
import { ActivityChart } from './ActivityChart';
import { ActivityList } from './ActivityList';
import { cardClass, secondaryButton } from './styles';
import { percentOf, relativeDay, type ActivityItem, type LearnerDetail, type LearnerOverview } from './types';

export function OverviewTab({ user, activity, overview, loading, failed, onRetry, onOpenLessons, onOpenSubmissions }: {
    user: LearnerDetail;
    activity: ActivityItem[];
    overview: LearnerOverview | undefined;
    loading: boolean;
    failed: boolean;
    onRetry: () => void;
    onOpenLessons: (courseId?: string) => void;
    onOpenSubmissions: () => void;
}) {
    return (
        <div className="grid grid-cols-1 items-start gap-5 xl:grid-cols-12">
            <div className="flex min-w-0 flex-col gap-5 xl:col-span-5">
                <article className={cardClass}>
                    <SectionHeader icon={PlayCircle} title="Tiến độ các khoá đang học" description="Khoá học gần nhất xếp trên cùng" />
                    {loading && (
                        <p className="mt-5 flex items-center gap-2 text-xs text-text-tertiary">
                            <LoaderCircle className="h-4 w-4 animate-spin" aria-hidden="true" /> Đang tải tiến độ…
                        </p>
                    )}
                    {failed && !overview && (
                        <div className="mt-4">
                            <EmptyState message="Không tải được tổng quan học viên." />
                            <button type="button" onClick={onRetry} className={`mt-3 ${secondaryButton}`}>Thử lại</button>
                        </div>
                    )}
                    {overview && overview.courses.length === 0 && (
                        <div className="mt-4">
                            <EmptyState message="Học viên chưa học khoá nào." />
                            <button type="button" onClick={() => onOpenLessons()} className={`mt-3 ${secondaryButton}`}>
                                <LockOpen className="h-4 w-4" aria-hidden="true" /> Xem lộ trình và mở khoá
                            </button>
                        </div>
                    )}
                    {overview?.courses.map(course => {
                        const percent = percentOf(course.completed, course.required);
                        return (
                            <div key={course.courseId} className="mt-5 border-t border-slate-100 pt-5 first-of-type:border-t-0 dark:border-white/5">
                                <div className="flex flex-wrap items-baseline justify-between gap-x-3">
                                    <p className="text-sm font-bold text-text-primary">{course.title}</p>
                                    <p className="text-xs font-bold text-text-secondary">{course.completed}/{course.required} bài · {percent}%</p>
                                </div>
                                <div
                                    className="mt-2 h-2 overflow-hidden rounded-full bg-slate-100 dark:bg-white/5"
                                    role="progressbar"
                                    aria-label={`Tiến độ khoá ${course.title}`}
                                    aria-valuenow={percent}
                                    aria-valuemin={0}
                                    aria-valuemax={100}
                                >
                                    <div className="h-full rounded-full bg-violet-600" style={{ width: `${percent}%` }} />
                                </div>
                                <div className="mt-3 rounded-xl bg-slate-50 p-4 dark:bg-white/[0.04]">
                                    <p className="text-xs font-semibold text-text-tertiary">Bài đang học</p>
                                    <p className="mt-1 text-sm font-bold text-text-primary">
                                        {course.nextLesson ? course.nextLesson.title : course.required ? 'Đã hoàn thành mọi bài' : 'Khoá chưa có bài học'}
                                    </p>
                                    <p className="mt-0.5 text-xs text-text-tertiary">Hoạt động gần nhất: {relativeDay(course.lastActivityAt)}</p>
                                </div>
                                <button type="button" onClick={() => onOpenLessons(course.courseId)} className={`mt-3 ${secondaryButton}`}>
                                    <LockOpen className="h-4 w-4" aria-hidden="true" /> Xem lộ trình và mở khoá
                                </button>
                            </div>
                        );
                    })}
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

            <div className="flex min-w-0 flex-col gap-5 xl:col-span-7">
                {overview && <ActivityChart daily={overview.daily} />}
                <article className={cardClass}>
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
        </div>
    );
}
