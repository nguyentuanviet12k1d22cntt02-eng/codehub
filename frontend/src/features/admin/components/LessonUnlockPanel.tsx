import { useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { CheckCircle2, KeyRound, LoaderCircle, Lock, LockOpen, PlayCircle, Undo2 } from 'lucide-react';
import { adminApi } from '../services/adminApi';

/** Khối "Mở khoá bài học" ở trang chi tiết học viên (spec khoá bài tuần tự, mục 12). */

interface LessonRef { id: string; lessonId: string | null; title: string }
interface LessonRow {
    id: string;
    lessonId: string | null;
    title: string;
    moduleId: string;
    moduleTitle: string;
    isModulePractice: boolean;
    completed: boolean;
    access: { state: 'COMPLETED' | 'CURRENT' | 'AVAILABLE' | 'LOCKED'; reason?: string; blockedBy?: LessonRef };
    grant: { reason: string; grantedBy: { id: string; username: string | null } | null; createdAt: string } | null;
}
interface LessonAccessResponse {
    user: { id: string; username: string; role: string };
    courses: { id: string; title: string; sequentialUnlock: boolean }[];
    courseId: string;
    enabled: boolean;
    lessons: LessonRow[];
}

const errorMessage = (error: unknown, fallback: string) => {
    const data = (error as { response?: { data?: { message?: string } } })?.response?.data;
    return data?.message || fallback;
};

const shortDate = (value: string) => new Date(value).toLocaleDateString('vi-VN');

function statusOf(row: LessonRow) {
    if (row.completed || row.access.state === 'COMPLETED') {
        return { label: 'Đã xong', tone: 'bg-emerald-100 text-emerald-700 dark:bg-emerald-500/10 dark:text-emerald-300', icon: CheckCircle2 };
    }
    if (row.access.state === 'LOCKED') {
        return { label: 'Đang khoá', tone: 'bg-amber-100 text-amber-800 dark:bg-amber-500/10 dark:text-amber-300', icon: Lock };
    }
    if (row.access.state === 'CURRENT') {
        return { label: 'Đang học', tone: 'bg-violet-100 text-violet-700 dark:bg-violet-500/10 dark:text-violet-300', icon: PlayCircle };
    }
    if (row.access.reason === 'UNLOCK_GRANT') {
        return { label: 'Đã cấp quyền', tone: 'bg-sky-100 text-sky-700 dark:bg-sky-500/10 dark:text-sky-300', icon: KeyRound };
    }
    if (row.access.reason === 'ROADMAP') {
        return { label: 'Mở theo lộ trình', tone: 'bg-slate-100 text-slate-700 dark:bg-white/5 dark:text-slate-300', icon: LockOpen };
    }
    return { label: 'Mở', tone: 'bg-slate-100 text-slate-700 dark:bg-white/5 dark:text-slate-300', icon: LockOpen };
}

function grantLabel(grant: NonNullable<LessonRow['grant']>) {
    if (grant.reason === 'LEGACY_PROGRESS') return `Giữ quyền học viên cũ · ${shortDate(grant.createdAt)}`;
    const who = grant.grantedBy?.username ? ` bởi ${grant.grantedBy.username}` : '';
    return `Mở thủ công${who} · ${shortDate(grant.createdAt)}`;
}

export function LessonUnlockPanel({ userId }: { userId: string }) {
    const queryClient = useQueryClient();
    const [courseId, setCourseId] = useState<string | undefined>(undefined);
    const [onlyActionable, setOnlyActionable] = useState(false);
    const [confirmRevoke, setConfirmRevoke] = useState<string | null>(null);
    const [notice, setNotice] = useState<{ kind: 'ok' | 'error'; text: string } | null>(null);

    const queryKey = ['admin', 'lesson-access', userId, courseId ?? 'auto'];
    const { data, isLoading, isFetching, error } = useQuery<LessonAccessResponse>({
        queryKey,
        queryFn: () => adminApi.getLearnerLessonAccess(userId, courseId),
    });

    const refresh = () => queryClient.invalidateQueries({ queryKey: ['admin', 'lesson-access', userId] });

    const grant = useMutation({
        mutationFn: (lessonIds: string[]) => adminApi.grantLessonUnlocks(userId, lessonIds),
        onSuccess: (result, lessonIds) => {
            setNotice({ kind: 'ok', text: lessonIds.length === 1 ? 'Đã mở khoá bài cho học viên.' : `Đã mở khoá ${result.created} bài cho học viên.` });
            return refresh();
        },
        onError: err => setNotice({ kind: 'error', text: errorMessage(err, 'Không mở khoá được bài học.') }),
    });

    const revoke = useMutation({
        mutationFn: (lessonId: string) => adminApi.revokeLessonUnlock(userId, lessonId),
        onSuccess: () => {
            setConfirmRevoke(null);
            setNotice({ kind: 'ok', text: 'Đã thu hồi quyền mở bài.' });
            return refresh();
        },
        onError: err => setNotice({ kind: 'error', text: errorMessage(err, 'Không thu hồi được quyền mở bài.') }),
    });

    const lessons = useMemo(() => data?.lessons ?? [], [data]);
    const summary = useMemo(() => ({
        completed: lessons.filter(row => row.completed).length,
        locked: lessons.filter(row => row.access.state === 'LOCKED').length,
        granted: lessons.filter(row => row.grant).length,
    }), [lessons]);

    const groups = useMemo(() => {
        const visible = lessons
            .map((row, index) => ({ row, index }))
            .filter(({ row }) => !onlyActionable || row.access.state === 'LOCKED' || row.grant);
        const result: { moduleId: string; moduleTitle: string; items: typeof visible }[] = [];
        for (const item of visible) {
            const last = result[result.length - 1];
            if (last && last.moduleId === item.row.moduleId) last.items.push(item);
            else result.push({ moduleId: item.row.moduleId, moduleTitle: item.row.moduleTitle, items: [item] });
        }
        return result;
    }, [lessons, onlyActionable]);

    const lockedUpTo = (index: number) => lessons.slice(0, index + 1).filter(row => row.access.state === 'LOCKED').map(row => row.id);
    const busy = grant.isPending || revoke.isPending;
    const selectedCourse = data?.courses.find(course => course.id === data.courseId);

    return (
        <article className="rounded-[24px] border border-slate-200/80 bg-white p-5 shadow-[0_18px_48px_-38px_rgba(15,23,42,0.45)] dark:border-white/10 dark:bg-bg-secondary sm:p-6">
            <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
                <div className="flex items-center gap-3">
                    <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-violet-50 text-violet-700 dark:bg-violet-500/10 dark:text-violet-300">
                        <KeyRound className="h-[18px] w-[18px]" aria-hidden="true" />
                    </span>
                    <div>
                        <h3 className="text-sm font-extrabold text-text-primary">Mở khoá bài học</h3>
                        <p className="mt-1 text-[11px] text-text-tertiary">
                            Cho học viên vào một bài dù chưa học xong bài trước. Bài sau bài được mở vẫn cần hoàn thành bài trước.
                        </p>
                    </div>
                </div>
                <div className="flex flex-wrap items-center gap-3">
                    <label className="flex items-center gap-2 text-[11px] font-bold text-text-secondary">
                        Khoá học
                        <select
                            value={data?.courseId ?? ''}
                            onChange={event => { setCourseId(event.target.value); setNotice(null); setConfirmRevoke(null); }}
                            disabled={!data}
                            className="max-w-[260px] rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-text-primary outline-none focus:border-violet-400 focus:ring-2 focus:ring-violet-200 dark:border-white/10 dark:bg-white/5"
                        >
                            {data?.courses.map(course => <option key={course.id} value={course.id}>{course.title}</option>)}
                        </select>
                    </label>
                    <label className="flex items-center gap-2 text-[11px] font-bold text-text-secondary">
                        <input
                            type="checkbox"
                            checked={onlyActionable}
                            onChange={event => setOnlyActionable(event.target.checked)}
                            className="h-4 w-4 rounded border-slate-300 text-violet-600 focus:ring-violet-400"
                        />
                        Chỉ bài đang khoá / đã cấp quyền
                    </label>
                </div>
            </div>

            {isLoading && (
                <div className="mt-6 flex items-center gap-2 text-xs text-text-tertiary">
                    <LoaderCircle className="h-4 w-4 animate-spin" aria-hidden="true" /> Đang tải danh sách bài…
                </div>
            )}
            {error && !isLoading && (
                <p className="mt-6 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs font-semibold text-rose-700 dark:border-rose-500/20 dark:bg-rose-500/10 dark:text-rose-300">
                    {errorMessage(error, 'Không tải được trạng thái bài học của học viên.')}
                </p>
            )}

            {data && (
                <>
                    <div className="mt-5 flex flex-wrap items-center gap-2 text-[11px] font-bold">
                        {data.enabled ? (
                            <span className="rounded-full bg-violet-100 px-3 py-1 text-violet-700 dark:bg-violet-500/10 dark:text-violet-300">Khoá bài tuần tự: đang bật</span>
                        ) : (
                            <span className="rounded-full bg-slate-100 px-3 py-1 text-slate-700 dark:bg-white/5 dark:text-slate-300">Khoá bài tuần tự: đang tắt</span>
                        )}
                        <span className="text-text-tertiary">Đã xong {summary.completed} · Đang khoá {summary.locked} · Đã cấp quyền {summary.granted}</span>
                        {isFetching && !isLoading && <LoaderCircle className="h-3.5 w-3.5 animate-spin text-text-tertiary" aria-label="Đang cập nhật" />}
                    </div>
                    {!data.enabled && (
                        <p className="mt-3 text-[11px] text-text-tertiary">
                            {selectedCourse && !selectedCourse.sequentialUnlock
                                ? 'Khoá học này chưa bật khoá bài tuần tự nên học viên đã vào được mọi bài.'
                                : 'Công tắc khoá bài tuần tự của hệ thống đang tắt nên học viên đã vào được mọi bài.'}
                            {' '}Quyền mở đã cấp vẫn được giữ và có tác dụng khi bật lại.
                        </p>
                    )}

                    <p aria-live="polite" className="min-h-[1rem]">
                        {notice && (
                            <span className={`mt-3 inline-block rounded-lg px-3 py-1.5 text-[11px] font-bold ${notice.kind === 'ok'
                                ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-500/10 dark:text-emerald-300'
                                : 'bg-rose-50 text-rose-700 dark:bg-rose-500/10 dark:text-rose-300'}`}>
                                {notice.text}
                            </span>
                        )}
                    </p>

                    {groups.length === 0 ? (
                        <p className="mt-4 rounded-2xl border border-dashed border-slate-200 px-4 py-6 text-center text-xs text-text-tertiary dark:border-white/10">
                            {onlyActionable ? 'Không có bài nào đang khoá hay đã cấp quyền.' : 'Khoá học chưa có bài học.'}
                        </p>
                    ) : (
                        <div className="mt-3 max-h-[560px] overflow-y-auto rounded-2xl border border-slate-100 dark:border-white/5">
                            {groups.map(group => (
                                <section key={group.moduleId} aria-label={group.moduleTitle}>
                                    <h4 className="sticky top-0 z-10 border-b border-slate-100 bg-slate-50/95 px-4 py-2 text-[11px] font-extrabold uppercase tracking-[0.08em] text-text-secondary backdrop-blur dark:border-white/5 dark:bg-[#151a28]/95">
                                        {group.moduleTitle || 'Module'}
                                    </h4>
                                    <ul className="m-0 list-none divide-y divide-slate-100 p-0 dark:divide-white/5">
                                        {group.items.map(({ row, index }) => {
                                            const status = statusOf(row);
                                            const StatusIcon = status.icon;
                                            const locked = row.access.state === 'LOCKED';
                                            const upTo = locked ? lockedUpTo(index) : [];
                                            return (
                                                <li key={row.id} className="flex flex-col gap-3 px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
                                                    <div className="min-w-0">
                                                        <p className="truncate text-xs font-bold text-text-primary" title={row.title}>
                                                            <span className="mr-2 font-mono text-[10px] text-text-tertiary">{row.lessonId}</span>
                                                            {row.title}
                                                        </p>
                                                        <p className="mt-1 text-[10px] text-text-tertiary">
                                                            {locked && row.access.blockedBy ? `Cần xong «${row.access.blockedBy.title}»` : null}
                                                            {!locked && row.grant ? grantLabel(row.grant) : null}
                                                        </p>
                                                    </div>
                                                    <div className="flex shrink-0 flex-wrap items-center gap-2">
                                                        <span className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[10px] font-extrabold ${status.tone}`}>
                                                            <StatusIcon className="h-3 w-3" aria-hidden="true" /> {status.label}
                                                        </span>
                                                        {locked && (
                                                            <>
                                                                <button
                                                                    type="button"
                                                                    disabled={busy}
                                                                    onClick={() => grant.mutate([row.id])}
                                                                    aria-label={`Mở khoá bài ${row.title}`}
                                                                    className="rounded-lg bg-violet-600 px-3 py-1.5 text-[11px] font-bold text-white hover:bg-violet-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-300 disabled:opacity-50"
                                                                >
                                                                    Mở khoá
                                                                </button>
                                                                {upTo.length > 1 && (
                                                                    <button
                                                                        type="button"
                                                                        disabled={busy}
                                                                        onClick={() => grant.mutate(upTo)}
                                                                        aria-label={`Mở khoá ${upTo.length} bài tới bài ${row.title}`}
                                                                        title={`Mở ${upTo.length} bài đang khoá từ đầu khoá tới bài này`}
                                                                        className="rounded-lg border border-violet-200 px-3 py-1.5 text-[11px] font-bold text-violet-700 hover:bg-violet-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-300 disabled:opacity-50 dark:border-violet-500/30 dark:text-violet-300 dark:hover:bg-violet-500/10"
                                                                    >
                                                                        Mở tới đây ({upTo.length})
                                                                    </button>
                                                                )}
                                                            </>
                                                        )}
                                                        {row.grant && (confirmRevoke === row.id ? (
                                                            <span className="flex items-center gap-1.5">
                                                                <span className="text-[10px] font-bold text-text-secondary">Thu hồi?</span>
                                                                <button
                                                                    type="button"
                                                                    disabled={busy}
                                                                    onClick={() => revoke.mutate(row.id)}
                                                                    className="rounded-lg bg-rose-600 px-2.5 py-1.5 text-[11px] font-bold text-white hover:bg-rose-700 disabled:opacity-50"
                                                                >
                                                                    Thu hồi
                                                                </button>
                                                                <button
                                                                    type="button"
                                                                    onClick={() => setConfirmRevoke(null)}
                                                                    className="rounded-lg border border-slate-200 px-2.5 py-1.5 text-[11px] font-bold text-text-secondary hover:bg-slate-50 dark:border-white/10 dark:hover:bg-white/5"
                                                                >
                                                                    Huỷ
                                                                </button>
                                                            </span>
                                                        ) : (
                                                            <button
                                                                type="button"
                                                                disabled={busy}
                                                                onClick={() => setConfirmRevoke(row.id)}
                                                                aria-label={`Thu hồi quyền mở bài ${row.title}`}
                                                                className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1.5 text-[11px] font-bold text-text-secondary hover:bg-slate-50 disabled:opacity-50 dark:border-white/10 dark:hover:bg-white/5"
                                                            >
                                                                <Undo2 className="h-3 w-3" aria-hidden="true" /> Thu hồi quyền
                                                            </button>
                                                        ))}
                                                    </div>
                                                </li>
                                            );
                                        })}
                                    </ul>
                                </section>
                            ))}
                        </div>
                    )}
                </>
            )}
        </article>
    );
}
