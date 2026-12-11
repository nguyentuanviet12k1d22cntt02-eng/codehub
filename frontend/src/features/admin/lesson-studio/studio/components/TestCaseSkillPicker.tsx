import { useState } from 'react';
import { LoaderCircle, X } from 'lucide-react';
import { errorMessage } from '../../../components/learner/types';
import { isSavedTestCaseId } from '../skillLanguage';
import type { TestCaseSkills } from '../useTestCaseSkills';

const MAX_SKILLS = 3;

/**
 * Kỹ năng mà một test case kiểm tra (spec chấm kỹ năng pha C, C3). Không bắt buộc.
 * Lưu ngay khi thêm/bỏ, không đi cùng nút "Lưu bài tập". Lượt sai chỉ trượt các test có nhãn
 * thì bị trừ vào kỹ năng của test (nếu đó là kỹ năng phụ của bài) thay vì kỹ năng chính.
 */
export function TestCaseSkillPicker({ testCaseId, data }: { testCaseId: string | undefined; data: TestCaseSkills }) {
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const label = 'block text-[11px] font-bold text-slate-500';

    if (!data.language) return null;
    if (!isSavedTestCaseId(testCaseId)) {
        return <p className="text-[11px] text-slate-400">Kỹ năng kiểm tra: lưu bài tập để gắn kỹ năng cho test này.</p>;
    }
    if (data.failed) return <p className="text-[11px] text-rose-500">Chưa tải được kỹ năng của test case.</p>;
    if (!data.skills) return <p className="flex items-center gap-1.5 text-[11px] text-slate-400"><LoaderCircle className="h-3 w-3 animate-spin" aria-hidden="true" /> Đang tải kỹ năng…</p>;
    if (!data.available) return <p className="text-[11px] text-amber-600">DB chưa có bảng test_case_skill_tags (chưa áp migration), nên chưa gắn được kỹ năng cho test.</p>;

    const tagged = data.tags[testCaseId] || [];
    const names = new Map(data.skills.map(skill => [skill.id, skill.name]));
    const update = async (skills: string[]) => {
        setBusy(true);
        setError(null);
        try {
            await data.save(testCaseId, skills);
        } catch (caught) {
            setError(errorMessage(caught, 'Chưa lưu được kỹ năng của test.'));
        } finally {
            setBusy(false);
        }
    };

    return (
        <div className="space-y-1">
            <span className={label}>Kỹ năng test này kiểm tra (không bắt buộc):</span>
            <div className="flex flex-wrap items-center gap-1.5">
                {tagged.map(skill => (
                    <span key={skill} title={names.get(skill)} className="inline-flex items-center gap-1 rounded-full bg-violet-100 px-2 py-0.5 text-[11px] font-bold text-violet-800 dark:bg-violet-500/15 dark:text-violet-200">
                        {skill}
                        <button type="button" aria-label={`Bỏ ${skill}`} disabled={busy} onClick={() => void update(tagged.filter(item => item !== skill))}
                            className="cursor-pointer rounded-full p-0.5 hover:bg-violet-200 disabled:cursor-wait dark:hover:bg-violet-500/25">
                            <X className="h-3 w-3" aria-hidden="true" />
                        </button>
                    </span>
                ))}
                <select
                    value=""
                    aria-label="Thêm kỹ năng cho test case"
                    disabled={busy || tagged.length >= MAX_SKILLS}
                    onChange={event => { if (event.target.value) void update([...tagged, event.target.value]); }}
                    className="max-w-[16rem] rounded-[4px] border border-slate-200 bg-white px-2 py-1 text-[11px] text-slate-700 focus:border-purple-500 focus:outline-none disabled:opacity-60 dark:border-white/10 dark:bg-[#12131a] dark:text-slate-200"
                >
                    <option value="">{tagged.length >= MAX_SKILLS ? `Tối đa ${MAX_SKILLS} kỹ năng` : '+ Thêm kỹ năng'}</option>
                    {data.skills.filter(skill => !tagged.includes(skill.id)).map(skill => (
                        <option key={skill.id} value={skill.id}>{skill.id} · {skill.name}</option>
                    ))}
                </select>
                {busy && <LoaderCircle className="h-3.5 w-3.5 animate-spin text-slate-400" aria-hidden="true" />}
            </div>
            {error && <p role="alert" className="text-[11px] font-semibold text-rose-600 dark:text-rose-300">{error}</p>}
        </div>
    );
}
