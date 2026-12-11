import { useEffect, useState } from 'react';
import { LoaderCircle, Target } from 'lucide-react';
import { adminApi, type ItemSkillsListing } from '../../../services/adminApi';
import { ItemSkillForm } from '../../../components/skills/ItemSkillForm';

/** Ngôn ngữ của bài học (theo khối code) → ngôn ngữ đồ thị kỹ năng; null khi chưa có đồ thị. */
const graphLanguage = (language: string): string | null => {
    const l = language.trim().toLowerCase();
    if (l === 'python' || l === 'py') return 'PYTHON';
    if (l === 'javascript' || l === 'js') return 'JAVASCRIPT';
    if (l === 'c++' || l === 'cpp') return 'CPP';
    if (l === 'sql') return 'SQL';
    return null;
};

/**
 * Mục "Kỹ năng" của một bài tập trong Lesson Studio (spec chấm kỹ năng pha C, C2).
 * Lưu riêng bằng nút "Lưu" của mục này (ghi thẳng item_skill_tags), không đi cùng nút lưu bài tập.
 * Đặt `key={exerciseId}` để làm mới khi chuyển bài.
 */
export function ExerciseSkillPanel({ exerciseId, isDraft, language }: { exerciseId: string; isDraft: boolean; language: string }) {
    const [listing, setListing] = useState<ItemSkillsListing | null>(null);
    const [failed, setFailed] = useState(false);
    const graphLang = graphLanguage(language);

    useEffect(() => {
        if (isDraft || !graphLang) return;
        let active = true;
        adminApi.getItemSkills('COURSE_EXERCISE', graphLang, [exerciseId])
            .then(result => { if (active) setListing(result); })
            .catch(() => { if (active) setFailed(true); });
        return () => { active = false; };
    }, [exerciseId, isDraft, graphLang]);

    const tagged = listing?.tags[exerciseId];
    const fromGraph = listing?.graphDefaults[exerciseId];

    return (
        <div className="p-4 rounded-[5px] border border-violet-200/80 dark:border-violet-900/40 bg-violet-50/20 dark:bg-violet-950/10 space-y-3.5 shadow-xs">
            <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-violet-200/60 dark:border-violet-900/30">
                <div className="flex items-center gap-2">
                    <Target className="w-4 h-4 text-violet-600 dark:text-violet-400" aria-hidden="true" />
                    <h3 className="text-xs font-extrabold text-slate-900 dark:text-white uppercase tracking-wider">Kỹ năng được chấm</h3>
                </div>
                {listing && (
                    <span className="text-[10px] font-semibold text-violet-700 dark:text-violet-300 bg-violet-100 dark:bg-violet-900/50 px-2 py-0.5 rounded-[4px]">
                        {tagged ? 'Người soạn đã gắn' : fromGraph ? 'Đang theo bài học (đồ thị)' : 'Chưa gắn kỹ năng'}
                    </span>
                )}
            </div>
            {isDraft ? (
                <p className="text-[11px] text-slate-500 dark:text-slate-400">Lưu bài tập trước, rồi gắn kỹ năng.</p>
            ) : !graphLang ? (
                <p className="text-[11px] text-slate-500 dark:text-slate-400">Chưa có đồ thị kỹ năng cho ngôn ngữ {language}.</p>
            ) : failed ? (
                <p role="alert" className="text-[11px] font-semibold text-rose-600 dark:text-rose-300">Chưa tải được kỹ năng của bài này.</p>
            ) : !listing ? (
                <p className="flex items-center gap-2 text-[11px] text-slate-500"><LoaderCircle className="h-3.5 w-3.5 animate-spin" aria-hidden="true" /> Đang tải kỹ năng…</p>
            ) : (
                <>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400">
                        Mặc định bài tập nhận kỹ năng của cả bài học. Gắn riêng ở đây nếu bài này luyện kỹ năng khác, hoặc lời giải bắt buộc dùng thêm kỹ năng phụ. Mục này lưu riêng, không cần bấm "Lưu bài tập".
                    </p>
                    <ItemSkillForm
                        itemType="COURSE_EXERCISE"
                        itemId={exerciseId}
                        listing={listing}
                        onSaved={value => setListing(current => current && ({
                            ...current,
                            tags: value.primary.length
                                ? { ...current.tags, [exerciseId]: value }
                                : Object.fromEntries(Object.entries(current.tags).filter(([id]) => id !== exerciseId)),
                        }))}
                    />
                </>
            )}
        </div>
    );
}
