import { useMemo, useState, type ReactNode } from 'react';
import { LoaderCircle, Sparkles, X } from 'lucide-react';
import { adminApi, type ItemSkills, type ItemSkillsListing, type ItemType } from '../../services/adminApi';
import { inputClass, primaryButton, secondaryButton } from '../learner/styles';
import { errorMessage } from '../learner/types';

export type SkillSuggestion = ItemSkills & { note: string | null };

/**
 * Form gắn kỹ năng chính / phụ cho một bài (spec chấm kỹ năng pha C).
 * Dùng chung cho Kho bài tập (C1) và Lesson Studio (C2). Đặt `key={itemId}` để form làm mới theo bài.
 * `suggestion`: gợi ý lấy sẵn để điền trước khi bài chưa có nhãn.
 */
export function ItemSkillForm({ itemType, itemId, listing, suggestion, onSaved, extraActions }: {
    itemType: ItemType;
    itemId: string;
    listing: ItemSkillsListing;
    suggestion?: SkillSuggestion | null;
    onSaved: (value: ItemSkills) => void;
    extraActions?: (busy: boolean) => ReactNode;
}) {
    const tagged = listing.tags[itemId];
    const [form, setForm] = useState<ItemSkills>(() => {
        if (tagged) return tagged;
        const primary = listing.graphDefaults[itemId] ?? suggestion?.primary ?? [];
        return { primary, secondary: (suggestion?.secondary ?? []).filter(skill => !primary.includes(skill)) };
    });
    const [busy, setBusy] = useState<'save' | 'suggest' | null>(null);
    const [error, setError] = useState<string | null>(null);
    const [note, setNote] = useState<string | null>(() => (suggestion && !tagged ? suggestionNote(suggestion) : null));
    const names = useMemo(() => new Map(listing.skills.map(skill => [skill.id, skill.name])), [listing.skills]);
    const label = (id: string) => `${id} · ${names.get(id) ?? ''}`;

    const suggest = async () => {
        setBusy('suggest');
        setError(null);
        try {
            const result = await adminApi.suggestItemSkills(itemType, itemId, listing.language);
            setForm(current => {
                const primary = current.primary.length ? current.primary : result.primary;
                return { primary, secondary: [...new Set([...current.secondary, ...result.secondary])].filter(skill => !primary.includes(skill)) };
            });
            setNote(suggestionNote(result));
        } catch (caught) {
            setError(errorMessage(caught, 'Chưa gợi ý được. Hãy thử lại.'));
        } finally {
            setBusy(null);
        }
    };

    const save = async (value: ItemSkills) => {
        setBusy('save');
        setError(null);
        try {
            await adminApi.updateItemSkills(itemType, itemId, { language: listing.language, ...value });
            setNote(value.primary.length ? 'Đã lưu kỹ năng.' : 'Đã xoá nhãn: bài quay về kỹ năng theo đồ thị.');
            onSaved(value);
        } catch (caught) {
            setError(errorMessage(caught, 'Chưa lưu được kỹ năng. Hãy thử lại.'));
        } finally {
            setBusy(null);
        }
    };

    const primary = form.primary[0] ?? '';
    const addable = listing.skills.filter(skill => !form.primary.includes(skill.id) && !form.secondary.includes(skill.id));

    return (
        <div className="flex flex-col gap-4 text-left">
            <label className="flex flex-col gap-1.5 text-xs font-bold text-text-secondary">
                Kỹ năng chính
                <select
                    className={inputClass}
                    value={primary}
                    onChange={event => setForm(current => ({
                        primary: event.target.value ? [event.target.value] : [],
                        secondary: current.secondary.filter(skill => skill !== event.target.value),
                    }))}
                >
                    <option value="">— Chưa chọn —</option>
                    {listing.skills.map(skill => <option key={skill.id} value={skill.id}>{label(skill.id)}</option>)}
                </select>
                <span className="font-normal text-text-tertiary">Bài đạt được tính trọn cho kỹ năng này; lượt sai trừ vào kỹ năng này.</span>
            </label>

            <div className="flex flex-col gap-1.5 text-xs font-bold text-text-secondary">
                Kỹ năng phụ
                <div className="flex min-h-11 flex-wrap gap-2 rounded-xl border border-slate-200 bg-slate-50 p-2 dark:border-white/10 dark:bg-bg-tertiary">
                    {form.secondary.length === 0 && <span className="px-1 py-1 font-normal text-text-tertiary">Chưa có</span>}
                    {form.secondary.map(skill => (
                        <span key={skill} className="inline-flex items-center gap-1 rounded-full bg-violet-100 px-2.5 py-1 text-[11px] font-bold text-violet-800 dark:bg-violet-500/15 dark:text-violet-200">
                            {label(skill)}
                            <button
                                type="button"
                                aria-label={`Bỏ ${skill}`}
                                onClick={() => setForm(current => ({ ...current, secondary: current.secondary.filter(item => item !== skill) }))}
                                className="cursor-pointer rounded-full p-0.5 hover:bg-violet-200 dark:hover:bg-violet-500/25"
                            >
                                <X className="h-3 w-3" aria-hidden="true" />
                            </button>
                        </span>
                    ))}
                </div>
                <select
                    className={inputClass}
                    value=""
                    aria-label="Thêm kỹ năng phụ"
                    disabled={!primary || form.secondary.length >= 8}
                    onChange={event => {
                        const skill = event.target.value;
                        if (skill) setForm(current => ({ ...current, secondary: [...current.secondary, skill] }));
                    }}
                >
                    <option value="">+ Thêm kỹ năng phụ</option>
                    {addable.map(skill => <option key={skill.id} value={skill.id}>{label(skill.id)}</option>)}
                </select>
                <span className="font-normal text-text-tertiary">Kỹ năng lời giải bắt buộc phải dùng. Mỗi bài đạt cộng nửa bài cho từng kỹ năng phụ.</span>
            </div>

            {note && <p className="rounded-xl bg-violet-50 px-3 py-2 text-xs font-semibold text-violet-800 dark:bg-violet-500/10 dark:text-violet-200">{note}</p>}
            {error && <p role="alert" className="rounded-xl bg-rose-50 px-3 py-2 text-xs font-semibold text-rose-700 dark:bg-rose-500/10 dark:text-rose-300">{error}</p>}
            {!listing.available && (
                <p className="rounded-xl bg-amber-50 px-3 py-2 text-xs font-semibold text-amber-800 dark:bg-amber-500/10 dark:text-amber-200">
                    DB chưa có bảng item_skill_tags (chưa áp migration), nên chưa lưu được kỹ năng.
                </p>
            )}

            <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                <div className="flex flex-wrap gap-2">
                    <button type="button" className={secondaryButton} onClick={() => void suggest()} disabled={busy !== null}>
                        {busy === 'suggest' ? <LoaderCircle className="h-4 w-4 animate-spin" aria-hidden="true" /> : <Sparkles className="h-4 w-4" aria-hidden="true" />}
                        Gợi ý từ lời giải mẫu
                    </button>
                    {tagged && (
                        <button type="button" className={secondaryButton} onClick={() => void save({ primary: [], secondary: [] })} disabled={busy !== null || !listing.available}>
                            Xoá nhãn
                        </button>
                    )}
                </div>
                <div className="flex flex-wrap gap-2">
                    {extraActions?.(busy !== null)}
                    <button type="button" className={primaryButton} onClick={() => void save(form)} disabled={busy !== null || !primary || !listing.available}>
                        {busy === 'save' && <LoaderCircle className="h-4 w-4 animate-spin" aria-hidden="true" />}
                        Lưu
                    </button>
                </div>
            </div>
        </div>
    );
}

function suggestionNote(result: SkillSuggestion): string {
    if (result.note) return result.note;
    return result.secondary.length
        ? `Gợi ý ${result.secondary.length} kỹ năng phụ từ lời giải mẫu. Hãy xem lại trước khi lưu.`
        : 'Không tìm thấy kỹ năng phụ nào ngoài kỹ năng nền.';
}
