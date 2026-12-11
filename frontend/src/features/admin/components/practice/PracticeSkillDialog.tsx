import { X } from 'lucide-react';
import type { ItemSkillsListing } from '../../services/adminApi';
import { secondaryButton } from '../learner/styles';
import { ItemSkillForm, type SkillSuggestion } from '../skills/ItemSkillForm';

export type { SkillSuggestion } from '../skills/ItemSkillForm';

export interface SkillTarget {
    id: string;
    title: string;
    slug: string;
}

/**
 * Hộp thoại gắn kỹ năng cho một bài luyện tập (spec chấm kỹ năng pha C, C1).
 * `queueLabel` có khi admin duyệt lần lượt các bài chưa gắn: khi đó có thêm nút "Bỏ qua"
 * và `suggestion` (gợi ý lấy sẵn) điền trước vào form. Đặt `key={target.id}` để form làm mới theo bài.
 */
export function PracticeSkillDialog({ target, listing, suggestion, queueLabel, onClose, onSaved, onSkip }: {
    target: SkillTarget;
    listing: ItemSkillsListing;
    suggestion?: SkillSuggestion | null;
    queueLabel?: string;
    onClose: () => void;
    onSaved: () => void;
    onSkip?: () => void;
}) {
    return (
        <div
            className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/45 p-4 backdrop-blur-sm"
            role="dialog"
            aria-modal="true"
            aria-label={`Kỹ năng của bài ${target.title}`}
            onKeyDown={event => { if (event.key === 'Escape') onClose(); }}
        >
            <div className="max-h-full w-full max-w-xl overflow-y-auto rounded-[24px] bg-white p-6 shadow-2xl dark:bg-[#131827]">
                <div className="mb-5 flex items-start justify-between gap-4">
                    <div>
                        {queueLabel && <p className="mb-1 text-[11px] font-bold uppercase tracking-wider text-violet-600 dark:text-violet-300">{queueLabel}</p>}
                        <h3 className="text-lg font-black text-text-primary">{target.title}</h3>
                        <p className="mt-1 font-mono text-xs text-text-tertiary">{target.slug} · {listing.language}</p>
                    </div>
                    <button type="button" onClick={onClose} aria-label="Đóng" className="flex h-9 w-9 shrink-0 cursor-pointer items-center justify-center rounded-xl text-slate-500 hover:bg-slate-100 dark:hover:bg-white/5">
                        <X className="h-4 w-4" aria-hidden="true" />
                    </button>
                </div>
                <ItemSkillForm
                    itemType="PRACTICE_PROBLEM"
                    itemId={target.id}
                    listing={listing}
                    suggestion={suggestion}
                    onSaved={() => onSaved()}
                    extraActions={busy => (onSkip ? <button type="button" className={secondaryButton} onClick={onSkip} disabled={busy}>Bỏ qua</button> : null)}
                />
            </div>
        </div>
    );
}
