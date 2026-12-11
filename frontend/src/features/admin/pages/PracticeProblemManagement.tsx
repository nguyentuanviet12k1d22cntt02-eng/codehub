import { useEffect, useState } from 'react';
import { adminApi, type ItemSkillsListing } from '../../../features/admin/services/adminApi';
import { PracticeSkillDialog, type SkillSuggestion, type SkillTarget } from '../components/practice/PracticeSkillDialog';
import { PracticeTestCaseDialog } from '../components/practice/PracticeTestCaseDialog';

export default function PracticeProblemManagement() {
    const [problems, setProblems] = useState<any[]>([]);
    const [loading, setLoading] = useState(true);
    const [pagination, setPagination] = useState({ page: 1, limit: 20, total: 0, totalPages: 0 });
    const [filters, setFilters] = useState({ difficulty: '', skills: '' });
    // Kỹ năng của bài (spec chấm kỹ năng pha C): nhãn đã gắn + mapping theo đồ thị
    const [skillListing, setSkillListing] = useState<ItemSkillsListing | null>(null);
    const [skillTarget, setSkillTarget] = useState<SkillTarget | null>(null);
    const [testCaseTarget, setTestCaseTarget] = useState<SkillTarget | null>(null);
    const [suggestion, setSuggestion] = useState<SkillSuggestion | null>(null);
    const [queue, setQueue] = useState<SkillTarget[]>([]);
    const [queueIndex, setQueueIndex] = useState(0);

    useEffect(() => {
        loadProblems();
    }, [pagination.page, filters]);

    const loadSkills = async () => {
        try {
            setSkillListing(await adminApi.getItemSkills('PRACTICE_PROBLEM', 'PYTHON'));
        } catch (caught) {
            console.error('Failed to load problem skills:', caught);
        }
    };

    useEffect(() => {
        void adminApi.getItemSkills('PRACTICE_PROBLEM', 'PYTHON')
            .then(setSkillListing)
            .catch(caught => console.error('Failed to load problem skills:', caught));
    }, []);

    /** Mở form cho một bài trong hàng đợi, gợi ý lấy trước để điền sẵn. */
    const openQueued = async (target: SkillTarget | undefined) => {
        setSuggestion(null);
        if (!target) return;
        try {
            setSuggestion(await adminApi.suggestItemSkills('PRACTICE_PROBLEM', target.id, 'PYTHON'));
        } catch (caught) {
            console.error('Failed to suggest skills:', caught);
        }
        setSkillTarget(target);
    };

    const isUntagged = (id: string) => !!skillListing && !skillListing.tags[id] && !skillListing.graphDefaults[id];

    const startQueue = () => {
        const targets = problems.filter(problem => isUntagged(problem.id)).map(problem => ({ id: problem.id, title: problem.title, slug: problem.slug }));
        setQueue(targets);
        setQueueIndex(0);
        void openQueued(targets[0]);
    };

    const closeSkills = () => {
        setSkillTarget(null);
        setSuggestion(null);
        setQueue([]);
    };

    const nextInQueue = () => {
        const next = queueIndex + 1;
        if (queue.length && next < queue.length) {
            setQueueIndex(next);
            void openQueued(queue[next]);
        } else {
            closeSkills();
            if (filters.skills === 'untagged') loadProblems();
        }
    };

    const afterSave = async () => {
        await loadSkills();
        if (queue.length) nextInQueue();
        else {
            setSkillTarget(null);
            if (filters.skills === 'untagged') loadProblems();
        }
    };

    const loadProblems = async () => {
        try {
            setLoading(true);
            const data = await adminApi.getAllPracticeProblems({
                page: pagination.page,
                limit: pagination.limit,
                difficulty: filters.difficulty || undefined,
                skills: filters.skills || undefined
            });
            setProblems(data.problems);
            setPagination(prev => ({ ...prev, ...data.pagination }));
        } catch (error) {
            console.error('Failed to load problems:', error);
        } finally {
            setLoading(false);
        }
    };

    const handleDelete = async (id: string, title: string) => {
        if (!confirm(`Bạn có chắc muốn xóa bài tập "${title}"?`)) return;

        try {
            await adminApi.deletePracticeProblem(id);
            alert('Xóa problem thành công');
            loadProblems();
        } catch (error) {
            alert('Lỗi khi xóa problem');
        }
    };

    return (
        <div className="flex flex-col gap-6 w-full max-w-[1480px] mx-auto text-left animate-fadeIn">
            {/* Header Block */}
            <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
                <div className="flex flex-col gap-1 text-left">
                    <h1 className="text-3xl font-extrabold tracking-tight text-text-primary">Kho Bài tập</h1>
                    <p className="text-text-tertiary text-sm">Quản lý và cập nhật kho bài tập Luyện tập trong Đấu trường sinh tử học thuật.</p>
                </div>
            </div>

            {/* Filters Section */}
            <div className="bg-bg-secondary border border-border-custom rounded-2xl p-5 shadow-sm hover:border-border-custom/80 transition-all duration-300">
                <div className="flex flex-wrap gap-4 items-stretch">
                    <div className="w-full sm:w-48">
                        <select
                            className="w-full bg-bg-primary text-text-primary border border-border-custom rounded-xl px-4 py-2.5 text-xs font-bold focus:outline-none focus:border-accent-custom cursor-pointer transition-all"
                            value={filters.difficulty}
                            onChange={(e) => setFilters({ ...filters, difficulty: e.target.value })}
                        >
                            <option value="">Tất cả Độ khó</option>
                            <option value="EASY">Dễ (EASY)</option>
                            <option value="MEDIUM">Trung bình (MEDIUM)</option>
                            <option value="HARD">Khó (HARD)</option>
                        </select>
                    </div>

                    <div className="w-full sm:w-56">
                        <select
                            className="w-full bg-bg-primary text-text-primary border border-border-custom rounded-xl px-4 py-2.5 text-xs font-bold focus:outline-none focus:border-accent-custom cursor-pointer transition-all"
                            value={filters.skills}
                            aria-label="Lọc theo kỹ năng"
                            onChange={(e) => { setFilters({ ...filters, skills: e.target.value }); setPagination(prev => ({ ...prev, page: 1 })); }}
                        >
                            <option value="">Tất cả bài</option>
                            <option value="untagged">Chưa gắn kỹ năng (Python)</option>
                        </select>
                    </div>

                    <button
                        onClick={startQueue}
                        disabled={!skillListing || !problems.some(problem => isUntagged(problem.id))}
                        className="px-6 py-2.5 bg-violet-600 hover:bg-violet-700 text-white text-xs font-bold rounded-xl transition-all active:scale-[0.98] cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
                    >
                        Gắn kỹ năng lần lượt (trang này)
                    </button>

                    <button
                        onClick={() => setPagination({ ...pagination, page: 1 })}
                        className="px-6 py-2.5 bg-bg-tertiary hover:bg-bg-tertiary/80 text-text-primary text-xs font-bold rounded-xl border border-border-custom transition-all active:scale-[0.98] cursor-pointer"
                    >
                        Lọc bài tập
                    </button>
                </div>
            </div>

            {/* Problems Table Card */}
            <div className="bg-bg-secondary border border-border-custom rounded-2xl p-6 shadow-sm overflow-hidden flex flex-col gap-6">
                <div className="overflow-x-auto rounded-xl border border-border-custom/50">
                    {loading ? (
                        <div className="flex flex-col items-center justify-center py-20 gap-4">
                            <div className="w-8 h-8 border-3 border-accent-custom border-t-transparent rounded-full animate-spin"></div>
                            <span className="text-xs font-bold text-text-tertiary tracking-wider animate-pulse">ĐANG TẢI KHO BÀI TẬP...</span>
                        </div>
                    ) : (
                        <>
                            <table className="min-w-full divide-y divide-border-custom bg-transparent text-left">
                                <thead className="bg-bg-tertiary/30">
                                    <tr>
                                        <th className="px-6 py-4 text-xs font-bold text-text-tertiary uppercase tracking-wider">Tiêu đề bài tập</th>
                                        <th className="px-6 py-4 text-xs font-bold text-text-tertiary uppercase tracking-wider">Tên Slug (Đường dẫn)</th>
                                        <th className="px-6 py-4 text-xs font-bold text-text-tertiary uppercase tracking-wider">Độ khó</th>
                                        <th className="px-6 py-4 text-xs font-bold text-text-tertiary uppercase tracking-wider">Kỹ năng (Python)</th>
                                        <th className="px-6 py-4 text-xs font-bold text-text-tertiary uppercase tracking-wider text-center" title="Bấm số để gắn kỹ năng cho từng test">Số Test Cases</th>
                                        <th className="px-6 py-4 text-xs font-bold text-text-tertiary uppercase tracking-wider text-center">Lượt nộp bài</th>
                                        <th className="px-6 py-4 text-xs font-bold text-text-tertiary uppercase tracking-wider">Thao tác</th>
                                    </tr>
                                </thead>
                                <tbody className="divide-y divide-border-custom/50 divide-dashed">
                                    {problems.map((problem) => (
                                        <tr key={problem.id} className="hover:bg-bg-tertiary/20 transition-colors group">
                                            <td className="px-6 py-4 whitespace-nowrap text-[13px] font-bold text-text-primary group-hover:text-accent-custom transition-colors">{problem.title}</td>
                                            <td className="px-6 py-4 whitespace-nowrap text-[13px] text-text-tertiary font-mono select-all">{problem.slug}</td>
                                            <td className="px-6 py-4 whitespace-nowrap">
                                                <span className={`px-2.5 py-1 text-[10px] font-black rounded-lg border tracking-wider ${getDifficultyBadgeStyle(problem.difficulty)}`}>
                                                    {problem.difficulty}
                                                </span>
                                            </td>
                                            <td className="px-6 py-4 whitespace-nowrap text-xs">
                                                <SkillCell id={problem.id} listing={skillListing} onEdit={() => setSkillTarget({ id: problem.id, title: problem.title, slug: problem.slug })} />
                                            </td>
                                            <td className="px-6 py-4 whitespace-nowrap text-center text-sm font-mono font-bold text-text-secondary">
                                                <button
                                                    type="button"
                                                    onClick={() => setTestCaseTarget({ id: problem.id, title: problem.title, slug: problem.slug })}
                                                    title="Xem test case và gắn kỹ năng cho từng test"
                                                    className="bg-transparent border-0 p-0 cursor-pointer font-mono font-bold text-violet-400 underline decoration-dotted underline-offset-4 hover:text-violet-300"
                                                >
                                                    {problem._count.testCases}
                                                </button>
                                            </td>
                                            <td className="px-6 py-4 whitespace-nowrap text-center text-sm font-mono font-bold text-text-secondary">{problem._count.submissions}</td>
                                            <td className="px-6 py-4 whitespace-nowrap text-xs">
                                                <button
                                                    onClick={() => handleDelete(problem.id, problem.title)}
                                                    className="text-red-400 hover:text-red-500 bg-transparent border-0 cursor-pointer p-0 text-xs flex items-center gap-1.5 font-semibold"
                                                >
                                                    <i className="fa-solid fa-trash-can"></i> Xóa
                                                </button>
                                            </td>
                                        </tr>
                                    ))}
                                </tbody>
                            </table>

                            {/* Pagination controls */}
                            <div className="pt-4 flex justify-between items-center text-xs font-semibold border-t border-border-custom/50">
                                <span className="text-text-tertiary">
                                    Hiển thị trang <strong className="text-text-primary">{pagination.page}</strong> / {pagination.totalPages || 1} (Tổng số {pagination.total} bài tập)
                                </span>
                                <div className="flex gap-2">
                                    <button
                                        onClick={() => setPagination({ ...pagination, page: pagination.page - 1 })}
                                        disabled={pagination.page === 1}
                                        className="px-4 py-2 border border-border-custom rounded-xl disabled:opacity-40 transition-all font-bold text-text-secondary hover:bg-bg-tertiary/50 hover:text-text-primary active:scale-[0.97] cursor-pointer"
                                    >
                                        &larr; Trang trước
                                    </button>
                                    <button
                                        onClick={() => setPagination({ ...pagination, page: pagination.page + 1 })}
                                        disabled={pagination.page === pagination.totalPages || pagination.totalPages === 0}
                                        className="px-4 py-2 border border-border-custom rounded-xl disabled:opacity-40 transition-all font-bold text-text-secondary hover:bg-bg-tertiary/50 hover:text-text-primary active:scale-[0.97] cursor-pointer"
                                    >
                                        Trang sau &rarr;
                                    </button>
                                </div>
                            </div>
                        </>
                    )}
                </div>
            </div>

            {skillTarget && skillListing && (
                <PracticeSkillDialog
                    key={skillTarget.id}
                    target={skillTarget}
                    listing={skillListing}
                    suggestion={queue.length ? suggestion : null}
                    queueLabel={queue.length ? `Bài ${queueIndex + 1}/${queue.length} chưa gắn kỹ năng` : undefined}
                    onClose={closeSkills}
                    onSaved={() => void afterSave()}
                    onSkip={queue.length ? nextInQueue : undefined}
                />
            )}

            {testCaseTarget && (
                <PracticeTestCaseDialog key={testCaseTarget.id} target={testCaseTarget} onClose={() => setTestCaseTarget(null)} />
            )}
        </div>
    );
}

function SkillCell({ id, listing, onEdit }: { id: string; listing: ItemSkillsListing | null; onEdit: () => void }) {
    if (!listing) return <span className="text-text-tertiary">…</span>;
    const tagged = listing.tags[id];
    const fromGraph = listing.graphDefaults[id];
    const chip = 'px-2 py-0.5 rounded-lg text-[11px] font-bold';
    return (
        <button
            type="button"
            onClick={onEdit}
            title="Gắn kỹ năng"
            className="flex items-center gap-1.5 bg-transparent border-0 p-0 cursor-pointer text-left"
        >
            {tagged ? (
                <>
                    <span className={`${chip} bg-violet-500/10 text-violet-400`}>{tagged.primary.join(', ')}</span>
                    {tagged.secondary.length > 0 && <span className="text-text-tertiary">+{tagged.secondary.length} phụ</span>}
                </>
            ) : fromGraph ? (
                <>
                    <span className={`${chip} bg-bg-tertiary text-text-secondary`}>{fromGraph.join(', ')}</span>
                    <span className="text-text-tertiary">(đồ thị)</span>
                </>
            ) : (
                <span className={`${chip} bg-amber-500/10 text-amber-400`}>Chưa gắn</span>
            )}
            <i className="fa-solid fa-pen text-[10px] text-text-tertiary" aria-hidden="true"></i>
        </button>
    );
}

function getDifficultyBadgeStyle(difficulty: string) {
    switch (difficulty) {
        case 'EASY':
            return 'bg-emerald-500/10 text-emerald-400 border-emerald-500/20';
        case 'MEDIUM':
            return 'bg-blue-500/10 text-blue-400 border-blue-500/20';
        case 'HARD':
            return 'bg-rose-500/10 text-rose-400 border-rose-500/20';
        default:
            return 'bg-bg-tertiary text-text-secondary border-border-custom/50';
    }
}
