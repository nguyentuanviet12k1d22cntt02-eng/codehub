import { Columns3 } from 'lucide-react';
import { EmptyNote, ReportPanel } from './ReportPanel';
import { LEVEL_LABELS, formatCount, formatPercent } from './learningTypes';
import type { CourseComparisonRow } from './learningTypes';
import { SMALL_SAMPLE } from './reportTypes';

const LEVEL_STYLES: Record<string, string> = {
    BASIC: 'bg-emerald-50 text-emerald-700 dark:bg-emerald-500/10 dark:text-emerald-300',
    INTERMEDIATE: 'bg-sky-50 text-sky-700 dark:bg-sky-500/10 dark:text-sky-300',
    ADVANCED: 'bg-rose-50 text-rose-700 dark:bg-rose-500/10 dark:text-rose-300',
};

function ProgressCell({ value }: { value: number | null }) {
    if (value === null) return <span className="text-text-tertiary">—</span>;
    return (
        <div className="flex items-center justify-end gap-2">
            <div className="h-1.5 w-16 overflow-hidden rounded-full bg-slate-100 dark:bg-white/[0.06]" aria-hidden="true">
                <div className="h-full rounded-full bg-violet-500" style={{ width: `${value}%` }} />
            </div>
            <span className="w-11 text-right font-bold tabular-nums text-text-primary">{formatPercent(value)}</span>
        </div>
    );
}

/** Side-by-side numbers per course: reach (all time) and activity (selected window). */
export function CourseComparison({ courses, range }: { courses: CourseComparisonRow[]; range: number }) {
    return (
        <ReportPanel
            title="So sánh khóa học"
            subtitle={`Người tham gia, tiến độ và chứng chỉ tính toàn thời gian · hoạt động và tỷ lệ đạt tính ${range} ngày qua`}
            icon={Columns3}
            definition="Người tham gia: học viên đã ghi danh hoặc đã học/nộp bài trong khóa (trong ngoặc là số đã bấm ghi danh). Tiến độ TB: trung bình phần bài học đã hoàn thành của người tham gia. Tỷ lệ đạt: số lượt nộp đạt / số lượt nộp đã chấm trong kỳ."
        >
            {courses.length === 0 ? (
                <EmptyNote>Chưa có khóa học nào.</EmptyNote>
            ) : (
                <div className="-mx-1 overflow-x-auto px-1">
                    <table className="w-full min-w-[820px] text-left text-xs">
                        <thead>
                            <tr className="border-b border-slate-100 text-[10px] font-extrabold uppercase tracking-[0.08em] text-text-tertiary dark:border-white/[0.06]">
                                <th scope="col" className="py-2 pr-3">Khóa học</th>
                                <th scope="col" className="px-2 py-2 text-right">Người tham gia</th>
                                <th scope="col" className="px-2 py-2 text-right">Tiến độ TB</th>
                                <th scope="col" className="px-2 py-2 text-right">Chứng chỉ</th>
                                <th scope="col" className="px-2 py-2 text-right">Hoạt động ({range}N)</th>
                                <th scope="col" className="px-2 py-2 text-right">Lượt nộp</th>
                                <th scope="col" className="py-2 pl-2 text-right">Tỷ lệ đạt</th>
                            </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100 dark:divide-white/[0.06]">
                            {courses.map((course) => {
                                const quiet = course.participants === 0 && course.submissions === 0;
                                const small = course.gradedSubmissions > 0 && course.gradedSubmissions < SMALL_SAMPLE;
                                return (
                                    <tr key={course.id} className={quiet ? 'text-text-tertiary' : ''}>
                                        <td className="max-w-[320px] py-3 pr-3">
                                            <p className={`truncate font-bold ${quiet ? 'text-text-tertiary' : 'text-text-primary'}`} title={course.title}>{course.title}</p>
                                            <span className={`mt-1 inline-block rounded-md px-1.5 py-0.5 text-[10px] font-bold ${LEVEL_STYLES[course.level] ?? 'bg-slate-100 text-slate-600 dark:bg-white/[0.06] dark:text-slate-300'}`}>
                                                {LEVEL_LABELS[course.level] ?? course.level}
                                            </span>
                                        </td>
                                        <td className="px-2 py-3 text-right tabular-nums">
                                            <strong className="font-black text-text-primary">{formatCount(course.participants)}</strong>
                                            <span className="ml-1 text-[11px] text-text-tertiary" title="Đã bấm ghi danh">({formatCount(course.enrolled)})</span>
                                        </td>
                                        <td className="px-2 py-3 text-right"><ProgressCell value={course.avgProgress} /></td>
                                        <td className="px-2 py-3 text-right font-semibold tabular-nums text-text-secondary">{formatCount(course.certified)}</td>
                                        <td className="px-2 py-3 text-right font-semibold tabular-nums text-text-secondary">{formatCount(course.activeLearners)}</td>
                                        <td className="px-2 py-3 text-right font-semibold tabular-nums text-text-secondary">{formatCount(course.submissions)}</td>
                                        <td className="py-3 pl-2 text-right tabular-nums">
                                            <span className="font-black text-text-primary">{formatPercent(course.passRate)}</span>
                                            {course.gradedSubmissions > 0 && (
                                                <span className={`block text-[10px] ${small ? 'font-semibold text-amber-600 dark:text-amber-300' : 'text-text-tertiary'}`}>
                                                    n = {formatCount(course.gradedSubmissions)}{small ? ' · mẫu nhỏ' : ''}
                                                </span>
                                            )}
                                        </td>
                                    </tr>
                                );
                            })}
                        </tbody>
                    </table>
                </div>
            )}
        </ReportPanel>
    );
}
