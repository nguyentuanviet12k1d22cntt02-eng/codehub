import { Link } from 'react-router-dom';
import { ArrowLeft, KeyRound, LockOpen, Mail, Pencil } from 'lucide-react';
import { cardClass, primaryButton, secondaryButton } from './styles';
import { relativeDay, type LearnerDetail } from './types';

const roleLabels = { ADMIN: 'Quản trị viên', TEACHER: 'Giảng viên', STUDENT: 'Học viên' };

export interface HeaderStat { label: string; value: string; hint?: string }

export function LearnerHeader({ user, lastActive, stats, onUnlock, onEdit, onResetPassword }: {
    user: LearnerDetail;
    lastActive: string | null;
    stats: HeaderStat[];
    onUnlock: () => void;
    onEdit: () => void;
    onResetPassword: () => void;
}) {
    return (
        <>
            <Link to="/admin/users" className="inline-flex w-fit items-center gap-2 text-xs font-bold text-text-tertiary hover:text-violet-700">
                <ArrowLeft className="h-4 w-4" aria-hidden="true" />
                Danh sách học viên
            </Link>
            <section className={cardClass} aria-label="Thông tin học viên">
                <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
                    <div className="flex min-w-0 items-center gap-4">
                        {user.avatarUrl ? (
                            <img src={user.avatarUrl} alt="" className="h-14 w-14 shrink-0 rounded-2xl object-cover" />
                        ) : (
                            <span className="flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl bg-violet-600 text-xl font-black uppercase text-white">
                                {user.username.charAt(0)}
                            </span>
                        )}
                        <div className="min-w-0">
                            <div className="flex flex-wrap items-center gap-2">
                                <h2 className="truncate text-xl font-black text-text-primary">{user.username}</h2>
                                <span className="rounded-full bg-emerald-100 px-2.5 py-0.5 text-[11px] font-bold text-emerald-800 dark:bg-emerald-500/10 dark:text-emerald-300">
                                    {roleLabels[user.role]}
                                </span>
                            </div>
                            <p className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-text-tertiary">
                                <span className="inline-flex min-w-0 items-center gap-1.5">
                                    <Mail className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                                    <span className="truncate">{user.email}</span>
                                </span>
                                <span>Tham gia {new Date(user.createdAt).toLocaleDateString('vi-VN')}</span>
                                <span>Hoạt động gần nhất: {relativeDay(lastActive)}</span>
                            </p>
                        </div>
                    </div>
                    <div className="flex flex-wrap gap-2">
                        <button type="button" onClick={onUnlock} className={primaryButton}>
                            <LockOpen className="h-4 w-4" aria-hidden="true" /> Mở khoá bài
                        </button>
                        <button type="button" onClick={onEdit} className={secondaryButton}>
                            <Pencil className="h-4 w-4" aria-hidden="true" /> Sửa
                        </button>
                        <button type="button" onClick={onResetPassword} className={secondaryButton}>
                            <KeyRound className="h-4 w-4" aria-hidden="true" /> Đổi mật khẩu
                        </button>
                    </div>
                </div>
                <dl className="mt-4 grid grid-cols-2 gap-3 lg:grid-cols-4">
                    {stats.map(stat => (
                        <div key={stat.label} className="min-w-0 rounded-xl bg-slate-50 px-4 py-3 dark:bg-white/[0.04]">
                            <dt className="truncate text-xs font-semibold text-text-tertiary">{stat.label}</dt>
                            <dd className="m-0 mt-1 text-2xl font-black text-text-primary">{stat.value}</dd>
                            {stat.hint && <dd className="m-0 truncate text-[11px] text-text-tertiary" title={stat.hint}>{stat.hint}</dd>}
                        </div>
                    ))}
                </dl>
            </section>
        </>
    );
}
