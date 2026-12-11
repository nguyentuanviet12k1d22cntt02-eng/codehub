import { useEffect, useState } from 'react';
import { EyeOff, LoaderCircle, X } from 'lucide-react';
import { adminApi } from '../../services/adminApi';
import { TestCaseSkillPicker } from '../../lesson-studio/studio/components/TestCaseSkillPicker';
import { useTestCaseSkills } from '../../lesson-studio/studio/useTestCaseSkills';
import type { SkillTarget } from './PracticeSkillDialog';

type PracticeTestCase = { id: string; input: string; expectedOutput: string; isHidden: boolean };

const preview = (text: string) => {
    const value = text.trim();
    if (!value) return '(trống)';
    return value.length > 160 ? `${value.slice(0, 160)}…` : value;
};

/**
 * Gắn kỹ năng cho từng test case của một bài luyện tập (spec chấm kỹ năng pha C, C3).
 * Chỉ đọc test case; mỗi nhãn lưu ngay khi thêm/bỏ. Đặt `key={target.id}` để làm mới theo bài.
 */
export function PracticeTestCaseDialog({ target, onClose }: { target: SkillTarget; onClose: () => void }) {
    const [testCases, setTestCases] = useState<PracticeTestCase[] | null>(null);
    const [failed, setFailed] = useState(false);
    const skills = useTestCaseSkills('PRACTICE_PROBLEM', target.id, (testCases || []).map(tc => tc.id), 'Python');

    useEffect(() => {
        let active = true;
        adminApi.getPracticeTestCases(target.id)
            .then(rows => { if (active) setTestCases(rows); })
            .catch(() => { if (active) setFailed(true); });
        return () => { active = false; };
    }, [target.id]);

    return (
        <div
            className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/45 p-4 backdrop-blur-sm"
            role="dialog"
            aria-modal="true"
            aria-label={`Test case của bài ${target.title}`}
            onKeyDown={event => { if (event.key === 'Escape') onClose(); }}
        >
            <div className="flex max-h-full w-full max-w-3xl flex-col rounded-[24px] bg-white p-6 shadow-2xl dark:bg-[#131827]">
                <div className="mb-4 flex items-start justify-between gap-4">
                    <div>
                        <h3 className="text-lg font-black text-text-primary">Test case · {target.title}</h3>
                        <p className="mt-1 font-mono text-xs text-text-tertiary">{target.slug} · PYTHON</p>
                        <p className="mt-2 text-xs text-text-secondary">
                            Gắn kỹ năng mà từng test kiểm tra (không bắt buộc). Khi học viên chỉ trượt các test có nhãn,
                            lượt sai bị trừ vào kỹ năng của test (nếu đó là kỹ năng phụ của bài) thay vì kỹ năng chính. Mỗi nhãn lưu ngay.
                        </p>
                    </div>
                    <button type="button" onClick={onClose} aria-label="Đóng" className="flex h-9 w-9 shrink-0 cursor-pointer items-center justify-center rounded-xl text-slate-500 hover:bg-slate-100 dark:hover:bg-white/5">
                        <X className="h-4 w-4" aria-hidden="true" />
                    </button>
                </div>

                <div className="-mx-1 flex-1 space-y-2.5 overflow-y-auto px-1">
                    {failed ? (
                        <p role="alert" className="text-xs font-semibold text-rose-600 dark:text-rose-300">Chưa tải được test case của bài này.</p>
                    ) : !testCases ? (
                        <p className="flex items-center gap-2 text-xs text-text-tertiary"><LoaderCircle className="h-4 w-4 animate-spin" aria-hidden="true" /> Đang tải test case…</p>
                    ) : testCases.length === 0 ? (
                        <p className="text-xs text-text-tertiary">Bài này chưa có test case.</p>
                    ) : testCases.map((tc, index) => (
                        <div key={tc.id} className="space-y-2.5 rounded-xl border border-slate-200 bg-slate-50/70 p-3.5 dark:border-white/10 dark:bg-bg-tertiary">
                            <div className="flex items-center gap-2 text-xs font-bold text-violet-600 dark:text-violet-300">
                                Test case #{index + 1}
                                {tc.isHidden && <span className="inline-flex items-center gap-1 font-semibold text-text-tertiary"><EyeOff className="h-3 w-3" aria-hidden="true" /> ẩn</span>}
                            </div>
                            <div className="grid grid-cols-1 gap-2.5 md:grid-cols-2">
                                <div>
                                    <span className="mb-1 block text-[11px] font-bold text-slate-500">Đầu vào</span>
                                    <pre className="max-h-24 overflow-auto whitespace-pre-wrap break-all rounded-lg bg-white p-2 font-mono text-[11px] text-slate-700 dark:bg-[#12131a] dark:text-slate-200">{preview(tc.input)}</pre>
                                </div>
                                <div>
                                    <span className="mb-1 block text-[11px] font-bold text-slate-500">Kết quả mong đợi</span>
                                    <pre className="max-h-24 overflow-auto whitespace-pre-wrap break-all rounded-lg bg-white p-2 font-mono text-[11px] text-slate-700 dark:bg-[#12131a] dark:text-slate-200">{preview(tc.expectedOutput)}</pre>
                                </div>
                            </div>
                            <TestCaseSkillPicker testCaseId={tc.id} data={skills} />
                        </div>
                    ))}
                </div>
            </div>
        </div>
    );
}
