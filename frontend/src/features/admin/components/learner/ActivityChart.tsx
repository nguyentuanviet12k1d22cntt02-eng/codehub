import { useState } from 'react';
import { BarChart3 } from 'lucide-react';
import { EmptyState, SectionHeader } from '../dashboard/SectionHeader';
import { cardClass } from './styles';
import type { DailyActivity } from './types';

const passedColor = 'bg-[#008300]';
const failedColor = 'bg-[#e34948] dark:bg-[#e66767]';
const shortDay = (date: string) => `${date.slice(8, 10)}/${date.slice(5, 7)}`;

/** Cột chồng 30 ngày: đạt ở dưới, chưa đạt ở trên (không chỉ phân biệt bằng màu). */
export function ActivityChart({ daily }: { daily: DailyActivity[] }) {
    const [active, setActive] = useState<number | null>(null);
    const passed = daily.reduce((sum, day) => sum + day.passed, 0);
    const failed = daily.reduce((sum, day) => sum + day.failed, 0);
    const max = Math.max(1, ...daily.map(day => day.passed + day.failed));
    const day = active === null ? null : daily[active];
    const position = active === null ? 0 : ((active + 0.5) / daily.length) * 100;

    return (
        <article className={cardClass}>
            <SectionHeader icon={BarChart3} title="Hoạt động 30 ngày" description="Số lượt nộp mỗi ngày, giờ Việt Nam" />
            {passed + failed === 0 ? (
                <EmptyState message="Không có lượt nộp nào trong 30 ngày qua." />
            ) : (
                <>
                    <ul className="m-0 mt-4 flex list-none flex-wrap gap-4 p-0 text-xs font-semibold text-text-secondary">
                        <li className="flex items-center gap-1.5"><span className={`h-2.5 w-2.5 rounded-sm ${passedColor}`} aria-hidden="true" /> Đạt: {passed}</li>
                        <li className="flex items-center gap-1.5"><span className={`h-2.5 w-2.5 rounded-sm ${failedColor}`} aria-hidden="true" /> Chưa đạt: {failed}</li>
                    </ul>
                    <p className="mt-3 text-[11px] text-text-tertiary">Cao nhất {max} lượt/ngày</p>
                    <div className="relative mt-1" onPointerLeave={() => setActive(null)}>
                        <div className="flex h-36 items-stretch gap-0.5 border-b border-t border-b-slate-300 border-t-slate-100 dark:border-b-white/20 dark:border-t-white/5" aria-hidden="true">
                            {daily.map((item, index) => (
                                <div
                                    key={item.date}
                                    onPointerEnter={() => setActive(index)}
                                    onClick={() => setActive(index)}
                                    className={`flex min-w-0 flex-1 flex-col justify-end gap-0.5 ${active === index ? 'bg-slate-100 dark:bg-white/5' : ''}`}
                                >
                                    {item.failed > 0 && <div className={`min-h-[3px] rounded-t ${failedColor}`} style={{ height: `${(item.failed / max) * 100}%` }} />}
                                    {item.passed > 0 && <div className={`min-h-[3px] ${item.failed ? '' : 'rounded-t'} ${passedColor}`} style={{ height: `${(item.passed / max) * 100}%` }} />}
                                </div>
                            ))}
                        </div>
                        {day && (
                            <div
                                className="pointer-events-none absolute top-0 z-10 whitespace-nowrap rounded-lg bg-slate-900 px-3 py-2 text-xs font-semibold text-white shadow-lg dark:bg-slate-700"
                                style={{ left: `${position}%`, transform: `translateX(-${position}%)` }}
                            >
                                {shortDay(day.date)}: {day.passed} đạt · {day.failed} chưa đạt
                            </div>
                        )}
                    </div>
                    <div className="mt-1 flex justify-between text-[11px] text-text-tertiary" aria-hidden="true">
                        <span>{shortDay(daily[0].date)}</span>
                        <span>{shortDay(daily[Math.floor(daily.length / 2)].date)}</span>
                        <span>Hôm nay</span>
                    </div>
                    <details className="mt-3 text-xs">
                        <summary className="cursor-pointer font-bold text-text-secondary">Xem dạng bảng</summary>
                        <table className="mt-2 w-full border-collapse text-left">
                            <thead className="text-text-tertiary">
                                <tr><th className="py-1 font-semibold">Ngày</th><th className="py-1 font-semibold">Đạt</th><th className="py-1 font-semibold">Chưa đạt</th></tr>
                            </thead>
                            <tbody className="text-text-primary">
                                {daily.filter(item => item.passed + item.failed > 0).reverse().map(item => (
                                    <tr key={item.date} className="border-t border-slate-100 dark:border-white/5">
                                        <td className="py-1">{shortDay(item.date)}</td><td className="py-1">{item.passed}</td><td className="py-1">{item.failed}</td>
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    </details>
                </>
            )}
        </article>
    );
}
