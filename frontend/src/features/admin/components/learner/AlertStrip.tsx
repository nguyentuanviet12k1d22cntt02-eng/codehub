import { AlertTriangle, LockOpen, Moon } from 'lucide-react';
import { secondaryButton } from './styles';
import { relativeDay, type LearnerAlert } from './types';

/** "Cần chú ý": chỉ hiện khi API trả cảnh báo. */
export function AlertStrip({ alerts, onUnlock }: { alerts: LearnerAlert[]; onUnlock: (courseId: string) => void }) {
    if (!alerts.length) return null;
    return (
        <section aria-label="Cần chú ý" className="rounded-[20px] border border-amber-300 bg-amber-50 p-4 dark:border-amber-500/30 dark:bg-amber-500/10">
            <h3 className="m-0 flex items-center gap-2 text-sm font-black text-amber-900 dark:text-amber-200">
                <AlertTriangle className="h-4 w-4" aria-hidden="true" /> Cần chú ý
            </h3>
            <ul className="m-0 mt-2 list-none space-y-2 p-0">
                {alerts.map(alert => alert.type === 'STUCK' ? (
                    <li key={`stuck-${alert.lessonId}-${alert.exerciseTitle}`} className="flex flex-wrap items-center justify-between gap-3">
                        <div className="min-w-0 text-xs text-amber-900 dark:text-amber-100">
                            <p className="font-bold">Đang mắc ở «{alert.lessonTitle}»: {alert.failedAttempts} lần chưa đạt</p>
                            <p className="mt-0.5">Bài tập: {alert.exerciseTitle} · lần gần nhất {relativeDay(alert.lastAttemptAt)}</p>
                        </div>
                        <button type="button" onClick={() => onUnlock(alert.courseId)} className={secondaryButton}>
                            <LockOpen className="h-4 w-4" aria-hidden="true" /> Xem và mở khoá
                        </button>
                    </li>
                ) : (
                    <li key="inactive" className="flex items-center gap-2 text-xs font-bold text-amber-900 dark:text-amber-100">
                        <Moon className="h-4 w-4 shrink-0" aria-hidden="true" />
                        {alert.days === null ? 'Chưa có hoạt động học nào kể từ khi tạo tài khoản.' : `Đã ${alert.days} ngày không học.`}
                    </li>
                ))}
            </ul>
        </section>
    );
}
