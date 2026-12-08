import { useState } from 'react';
import { Layers3, LoaderCircle, Search, Sparkles, Target, TrendingUp } from 'lucide-react';
import { EmptyState, SectionHeader } from '../dashboard/SectionHeader';
import type { KnowledgeSummary } from './knowledge';
import { cardClass, inputClass, secondaryButton } from './styles';
import { DEVELOPING_FROM, MASTERED_FROM, languageLabels, type SupportedLanguage } from './types';

type Level = 'NEEDS_SUPPORT' | 'DEVELOPING' | 'MASTERED' | 'UNOBSERVED';

const levelOf = (mastery: number | null): Level =>
    mastery === null ? 'UNOBSERVED' : mastery >= MASTERED_FROM ? 'MASTERED' : mastery >= DEVELOPING_FROM ? 'DEVELOPING' : 'NEEDS_SUPPORT';

const levels: Record<Level, { label: string; bar: string; chip: string }> = {
    NEEDS_SUPPORT: { label: 'Cần hỗ trợ', bar: 'bg-rose-500', chip: 'bg-rose-100 text-rose-800 dark:bg-rose-500/10 dark:text-rose-300' },
    DEVELOPING: { label: 'Đang phát triển', bar: 'bg-sky-500', chip: 'bg-sky-100 text-sky-800 dark:bg-sky-500/10 dark:text-sky-300' },
    MASTERED: { label: 'Đã vững', bar: 'bg-emerald-500', chip: 'bg-emerald-100 text-emerald-800 dark:bg-emerald-500/10 dark:text-emerald-300' },
    UNOBSERVED: { label: 'Chưa đánh giá', bar: 'bg-slate-300', chip: 'bg-slate-100 text-slate-700 dark:bg-white/5 dark:text-slate-300' },
};

const percent = (value: number | null) => (value === null ? '—' : `${Math.round(value * 100)}%`);
const PAGE = 10;

export function KnowledgeTab({ language, onLanguageChange, summary, overall, loading }: {
    language: SupportedLanguage;
    onLanguageChange: (language: SupportedLanguage) => void;
    summary: KnowledgeSummary | null;
    overall: number | null;
    loading: boolean;
}) {
    const [search, setSearch] = useState('');
    const [filter, setFilter] = useState<'ALL' | Level>('ALL');
    const [showAll, setShowAll] = useState(false);
    const [selectedId, setSelectedId] = useState<string | null>(null);

    const languageSelect = (
        <label className="flex w-fit items-center gap-2 text-xs font-bold text-text-secondary">
            Ngôn ngữ
            <select value={language} onChange={event => { setSelectedId(null); onLanguageChange(event.target.value as SupportedLanguage); }} className={`${inputClass} !w-40`}>
                {(Object.keys(languageLabels) as SupportedLanguage[]).map(key => <option key={key} value={key}>{languageLabels[key]}</option>)}
            </select>
        </label>
    );

    if (loading || !summary) {
        return (
            <div className="flex flex-col gap-4">
                {languageSelect}
                <div className={cardClass}>
                    {loading ? (
                        <p className="flex items-center gap-2 text-xs text-text-tertiary">
                            <LoaderCircle className="h-4 w-4 animate-spin" aria-hidden="true" /> Đang tải hồ sơ năng lực…
                        </p>
                    ) : (
                        <p className="text-xs font-semibold text-text-tertiary">Không tải được danh mục kỹ năng của {languageLabels[language]}.</p>
                    )}
                </div>
            </div>
        );
    }

    const query = search.trim().toLocaleLowerCase('vi');
    // Kỹ năng đã có bằng chứng và yếu nhất lên trước: đó là chỗ cần hỗ trợ.
    const matched = summary.skills
        .filter(skill => (!query || skill.name.toLocaleLowerCase('vi').includes(query) || skill.id.toLowerCase().includes(query))
            && (filter === 'ALL' || levelOf(skill.mastery) === filter))
        .sort((a, b) => (a.mastery ?? 2) - (b.mastery ?? 2));
    const visible = showAll ? matched : matched.slice(0, PAGE);
    const selected = matched.find(skill => skill.id === selectedId) ?? matched[0] ?? null;
    const counts: [Level, number][] = [
        ['NEEDS_SUPPORT', summary.needsSupport],
        ['DEVELOPING', summary.developing],
        ['MASTERED', summary.mastered],
        ['UNOBSERVED', summary.unobserved],
    ];

    return (
        <div className="flex flex-col gap-4">
            {languageSelect}
            <div className="grid grid-cols-1 gap-5 xl:grid-cols-12">
                <article className={`${cardClass} xl:col-span-8`}>
                    <SectionHeader icon={Layers3} title="Kỹ năng" description="Yếu nhất xếp trước. Bấm một kỹ năng để xem bằng chứng." />
                    <div className="mt-4 flex flex-wrap gap-2" role="group" aria-label="Lọc theo mức độ">
                        {counts.map(([key, count]) => (
                            <button
                                key={key}
                                type="button"
                                aria-pressed={filter === key}
                                onClick={() => setFilter(current => (current === key ? 'ALL' : key))}
                                className={`cursor-pointer rounded-full px-3 py-1.5 text-xs font-bold ${levels[key].chip} ${filter === key ? 'ring-2 ring-violet-500' : ''}`}
                            >
                                {levels[key].label} · {count}
                            </button>
                        ))}
                    </div>
                    <div className="relative mt-3">
                        <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" aria-hidden="true" />
                        <input type="search" value={search} onChange={event => setSearch(event.target.value)} placeholder="Tìm kỹ năng" aria-label="Tìm kỹ năng" className={`${inputClass} !pl-10`} />
                    </div>
                    {visible.length > 0 ? (
                        <ul className="m-0 mt-3 list-none divide-y divide-slate-100 p-0 dark:divide-white/5">
                            {visible.map(skill => {
                                const level = levels[levelOf(skill.mastery)];
                                return (
                                    <li key={skill.id}>
                                        <button
                                            type="button"
                                            onClick={() => setSelectedId(skill.id)}
                                            aria-pressed={selected?.id === skill.id}
                                            className={`w-full cursor-pointer rounded-xl px-3 py-3 text-left transition ${selected?.id === skill.id ? 'bg-violet-50 dark:bg-violet-500/10' : 'hover:bg-slate-50 dark:hover:bg-white/5'}`}
                                        >
                                            <span className="flex items-center justify-between gap-3">
                                                <span className="truncate text-sm font-bold text-text-primary">{skill.name}</span>
                                                <span className="flex shrink-0 items-center gap-2">
                                                    <span className={`rounded-full px-2 py-0.5 text-[11px] font-bold ${level.chip}`}>{level.label}</span>
                                                    <span className="w-10 text-right text-xs font-black text-text-primary">{percent(skill.mastery)}</span>
                                                </span>
                                            </span>
                                            <span className="mt-2 block h-1.5 overflow-hidden rounded-full bg-slate-100 dark:bg-white/5">
                                                <span className={`block h-full rounded-full ${level.bar}`} style={{ width: `${Math.round((skill.mastery ?? 0) * 100)}%` }} />
                                            </span>
                                        </button>
                                    </li>
                                );
                            })}
                        </ul>
                    ) : (
                        <EmptyState message="Không có kỹ năng khớp bộ lọc." />
                    )}
                    {matched.length > PAGE && (
                        <button type="button" onClick={() => setShowAll(value => !value)} className={`mt-3 ${secondaryButton}`}>
                            {showAll ? 'Thu gọn' : `Xem tất cả ${matched.length} kỹ năng`}
                        </button>
                    )}
                </article>

                <div className="flex flex-col gap-5 xl:col-span-4">
                    <article className={cardClass}>
                        <SectionHeader icon={Sparkles} title="Bằng chứng" description={selected?.name ?? 'Chưa chọn kỹ năng'} />
                        {selected?.evidence ? (
                            <dl className="mt-4 space-y-2 text-xs">
                                {([
                                    ['Lần thử', String(selected.evidence.attempts)],
                                    ['Đạt / chưa đạt', `${selected.evidence.passed} / ${selected.evidence.failed}`],
                                    ['Độ tin cậy', percent(selected.evidence.confidence)],
                                    ['Đánh giá gần nhất', selected.evidence.last_assessed_at ? new Date(selected.evidence.last_assessed_at).toLocaleString('vi-VN') : '—'],
                                ] as const).map(([label, value]) => (
                                    <div key={label} className="flex justify-between gap-3">
                                        <dt className="text-text-tertiary">{label}</dt>
                                        <dd className="m-0 text-right font-bold text-text-primary">{value}</dd>
                                    </div>
                                ))}
                            </dl>
                        ) : (
                            <EmptyState message="Chưa có bài làm đã kiểm thử cho kỹ năng này." />
                        )}
                    </article>
                    <article className={cardClass}>
                        <SectionHeader icon={Target} title="Tổng thể" description="Chỉ tính kỹ năng đã có bằng chứng" />
                        <p className="mt-4 text-3xl font-black text-text-primary">{percent(overall)}</p>
                        <p className="text-xs text-text-tertiary">Mức nắm vững trung bình · độ tin cậy {percent(summary.averageConfidence)}</p>
                    </article>
                </div>
            </div>

            <article className={cardClass}>
                <SectionHeader icon={TrendingUp} title="Theo chặng kiến thức" description={`Trung bình kỹ năng đã quan sát trong ${languageLabels[language]}`} />
                <ul className="m-0 mt-4 grid list-none gap-4 p-0 md:grid-cols-2">
                    {summary.modules.map(module => (
                        <li key={module.id} className="min-w-0">
                            <div className="flex items-center justify-between gap-3 text-xs">
                                <span className="truncate font-bold text-text-secondary" title={module.name}>{module.name}</span>
                                <span className="shrink-0 font-black text-text-primary">{percent(module.average)}</span>
                            </div>
                            <div className="mt-1.5 h-2 overflow-hidden rounded-full bg-slate-100 dark:bg-white/5">
                                <div className="h-full rounded-full bg-violet-500" style={{ width: `${Math.round((module.average ?? 0) * 100)}%` }} />
                            </div>
                            <p className="mt-1 text-[11px] text-text-tertiary">{module.observed}/{module.total} kỹ năng có bằng chứng</p>
                        </li>
                    ))}
                </ul>
            </article>
        </div>
    );
}
