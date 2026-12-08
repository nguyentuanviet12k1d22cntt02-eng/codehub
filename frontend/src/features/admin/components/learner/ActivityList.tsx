import { CheckCircle2, Clock3, XCircle } from 'lucide-react';
import type { ActivityItem, SubmissionStatus } from './types';

const statusStyles: Record<SubmissionStatus, { label: string; className: string; Icon: typeof Clock3 }> = {
    PASSED: { label: 'Đạt', className: 'bg-emerald-100 text-emerald-800 dark:bg-emerald-500/10 dark:text-emerald-300', Icon: CheckCircle2 },
    FAILED: { label: 'Chưa đạt', className: 'bg-rose-100 text-rose-800 dark:bg-rose-500/10 dark:text-rose-300', Icon: XCircle },
    PENDING: { label: 'Đang chờ', className: 'bg-amber-100 text-amber-800 dark:bg-amber-500/10 dark:text-amber-300', Icon: Clock3 },
};

const difficultyLabel = (value: string) => (value === 'EASY' ? 'Dễ' : value === 'HARD' ? 'Khó' : 'Trung bình');

export function ActivityList({ items }: { items: ActivityItem[] }) {
    return (
        <ul className="m-0 list-none divide-y divide-slate-100 p-0 dark:divide-white/5">
            {items.map(item => {
                const { label, className, Icon } = statusStyles[item.status];
                return (
                    <li key={item.id} className="flex flex-col gap-2 py-3 sm:flex-row sm:items-center sm:justify-between">
                        <div className="min-w-0">
                            <p className="truncate text-sm font-bold text-text-primary" title={item.title}>{item.title}</p>
                            <p className="mt-0.5 text-xs text-text-tertiary">
                                {item.kind === 'COURSE' ? 'Bài tập khoá học' : 'Luyện tập tự do'} · {item.language} · {difficultyLabel(item.difficulty)}
                            </p>
                        </div>
                        <div className="flex shrink-0 items-center gap-3">
                            <span className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-bold ${className}`}>
                                <Icon className="h-3.5 w-3.5" aria-hidden="true" />
                                {label}
                            </span>
                            <span className="text-xs text-text-tertiary">{new Date(item.submittedAt).toLocaleDateString('vi-VN')}</span>
                        </div>
                    </li>
                );
            })}
        </ul>
    );
}
