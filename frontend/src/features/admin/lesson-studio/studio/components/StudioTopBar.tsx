import React from 'react';
import {
    ArrowLeft,
    FileText,
    Code2,
    HelpCircle,
    Sun,
    Moon,
    RotateCcw,
    RotateCw,
    Eye,
    Save,
    LogOut,
    CheckCircle2,
    AlertCircle,
    PanelLeft,
    PanelRight
} from 'lucide-react';

type StudioTab = 'content' | 'exercises' | 'quizzes';

interface StudioTopBarProps {
    title: string;
    setTitle: (title: string) => void;
    activeTab: StudioTab;
    setActiveTab: (tab: StudioTab) => void;
    /** Why the exercise and quiz tabs cannot be opened yet (a lesson that was never saved has no id) */
    lockedTabsReason?: string | null;
    isSaved: boolean;
    /** Shown instead of "Chưa lưu" when the unsaved work is not the lesson text (e.g. an exercise) */
    unsavedLabel?: string;
    /** Time of the last successful save, shown next to "Đã lưu" */
    savedAt?: string | null;
    isSaving: boolean;
    isDarkTheme: boolean;
    setIsDarkTheme: (val: boolean) => void;
    historyIndex: number;
    historyLength: number;
    onUndo: () => void;
    onRedo: () => void;
    previewMode: boolean;
    setPreviewMode: (val: boolean) => void;
    /** Save everything unsaved (lesson and exercises); with close, leave the editor once all of it went through */
    onSaveAll: (options: { close: boolean }) => Promise<void>;
    onClose: () => void;
    /** Show/hide the block library and the settings panel (content tab) */
    panels?: { left: boolean; right: boolean; toggleLeft: () => void; toggleRight: () => void };
}

const TABS: { id: StudioTab; label: string; short: string; icon: React.ReactNode }[] = [
    { id: 'content', label: 'Soạn nội dung', short: 'Nội dung', icon: <FileText className="w-3.5 h-3.5" /> },
    { id: 'exercises', label: 'Bài tập & Test Cases', short: 'Bài tập', icon: <Code2 className="w-3.5 h-3.5" /> },
    { id: 'quizzes', label: 'Trắc nghiệm', short: 'Trắc nghiệm', icon: <HelpCircle className="w-3.5 h-3.5" /> }
];

export const StudioTopBar: React.FC<StudioTopBarProps> = ({
    title,
    setTitle,
    activeTab,
    setActiveTab,
    lockedTabsReason,
    isSaved,
    unsavedLabel,
    savedAt,
    isSaving,
    isDarkTheme,
    setIsDarkTheme,
    historyIndex,
    historyLength,
    onUndo,
    onRedo,
    previewMode,
    setPreviewMode,
    onSaveAll,
    onClose,
    panels
}) => {
    const subtleButton = `text-xs font-semibold px-2.5 py-1.5 rounded-[4px] border transition-colors flex items-center gap-1.5 cursor-pointer flex-shrink-0 ${
        isDarkTheme
            ? 'border-white/10 bg-white/5 hover:bg-white/10 text-white/80'
            : 'border-slate-200 bg-slate-50 hover:bg-slate-100 text-slate-700'
    }`;
    const statusText = isSaved ? (savedAt ? `Đã lưu lúc ${savedAt}` : 'Đã lưu') : (unsavedLabel || 'Chưa lưu');

    return (
        <div className={`min-h-16 px-3 xl:px-6 py-2 flex items-center justify-between gap-3 flex-shrink-0 z-20 border-b shadow-sm ${
            isDarkTheme ? 'bg-[#121217] border-white/10' : 'bg-white border-slate-200'
        }`}>
            {/* Left: back, title, panel toggles */}
            <div className="flex items-center gap-2 xl:gap-3 min-w-0 flex-1">
                <button onClick={onClose} className={subtleButton} title="Quay lại danh sách bài học">
                    <ArrowLeft className="w-3.5 h-3.5" />
                    <span className="hidden 2xl:inline">Quay lại danh sách</span>
                </button>
                <input
                    type="text"
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                    aria-label="Tiêu đề bài học"
                    title={title}
                    className={`border rounded-[4px] px-3 py-1.5 text-xs font-bold min-w-[7rem] w-full max-w-72 focus:outline-none transition-all ${
                        isDarkTheme
                            ? 'bg-white/5 hover:bg-white/10 focus:bg-[#181820] border-white/10 focus:border-purple-500 text-white'
                            : 'bg-slate-50 hover:bg-slate-100/80 focus:bg-white border-slate-300 focus:border-purple-600 text-slate-900 shadow-inner'
                    }`}
                    placeholder="Nhập tiêu đề bài học..."
                />
                {panels && activeTab === 'content' && !previewMode && (
                    <div className="flex items-center gap-1 flex-shrink-0">
                        <button
                            type="button"
                            onClick={panels.toggleLeft}
                            aria-pressed={panels.left}
                            className={`${subtleButton} ${panels.left ? '' : 'opacity-60'}`}
                            title={panels.left ? 'Ẩn thư viện khối' : 'Hiện thư viện khối'}
                        >
                            <PanelLeft className="w-3.5 h-3.5" />
                        </button>
                        <button
                            type="button"
                            onClick={panels.toggleRight}
                            aria-pressed={panels.right}
                            className={`${subtleButton} ${panels.right ? '' : 'opacity-60'}`}
                            title={panels.right ? 'Ẩn bảng cài đặt' : 'Hiện bảng cài đặt'}
                        >
                            <PanelRight className="w-3.5 h-3.5" />
                        </button>
                    </div>
                )}
            </div>

            {/* Center: tabs (short labels on smaller screens) */}
            <div className={`flex items-center gap-1 p-1 rounded-[5px] border flex-shrink-0 ${
                isDarkTheme ? 'bg-white/5 border-white/10' : 'bg-slate-100 border-slate-200'
            }`}>
                {TABS.map(tab => {
                    const locked = tab.id !== 'content' && Boolean(lockedTabsReason);
                    return (
                        <button
                            key={tab.id}
                            type="button"
                            disabled={locked}
                            onClick={() => setActiveTab(tab.id)}
                            title={locked ? lockedTabsReason || '' : tab.label}
                            className={`px-2.5 xl:px-3 py-1.5 rounded-[4px] text-xs font-bold transition-all flex items-center gap-1.5 cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed ${
                                activeTab === tab.id
                                    ? 'bg-purple-600 text-white shadow-xs'
                                    : isDarkTheme ? 'text-slate-300 hover:text-white' : 'text-slate-600 hover:text-slate-900'
                            }`}
                        >
                            {tab.icon}
                            <span className="hidden xl:inline 2xl:hidden">{tab.short}</span>
                            <span className="hidden 2xl:inline">{tab.label}</span>
                        </button>
                    );
                })}
            </div>

            {/* Right: actions; the two save buttons always keep their text */}
            <div className="flex items-center gap-1.5 xl:gap-2 flex-1 justify-end min-w-0">
                <button
                    onClick={() => setIsDarkTheme(!isDarkTheme)}
                    className={subtleButton}
                    title={isDarkTheme ? 'Chuyển sang giao diện sáng' : 'Chuyển sang giao diện tối'}
                >
                    {isDarkTheme ? <Moon className="w-3.5 h-3.5 text-purple-400" /> : <Sun className="w-3.5 h-3.5 text-amber-500" />}
                    <span className="hidden 2xl:inline">{isDarkTheme ? 'Tối' : 'Sáng'}</span>
                </button>

                <div
                    role="status"
                    title={statusText}
                    className={`flex items-center gap-1.5 text-xs font-semibold px-2.5 py-1 rounded-[4px] border flex-shrink-0 whitespace-nowrap ${
                        isSaved
                            ? isDarkTheme ? 'text-emerald-300 bg-emerald-500/10 border-emerald-500/30' : 'text-emerald-700 bg-emerald-50 border-emerald-200'
                            : isDarkTheme ? 'text-amber-300 bg-amber-500/10 border-amber-500/30' : 'text-amber-700 bg-amber-50 border-amber-200'
                    }`}
                >
                    {isSaved ? <CheckCircle2 className="w-3.5 h-3.5 flex-shrink-0" /> : <AlertCircle className="w-3.5 h-3.5 flex-shrink-0" />}
                    <span className="hidden lg:inline">{statusText}</span>
                </div>

                <div className={`flex items-center rounded-[4px] border p-0.5 flex-shrink-0 ${
                    isDarkTheme ? 'bg-white/5 border-white/10' : 'bg-slate-50 border-slate-200'
                }`}>
                    <button
                        onClick={onUndo}
                        disabled={activeTab !== 'content' || historyIndex === 0}
                        className={`p-1.5 rounded-[2px] disabled:opacity-30 cursor-pointer ${isDarkTheme ? 'text-white/70 hover:text-white hover:bg-white/10' : 'text-slate-600 hover:text-slate-900 hover:bg-slate-200'}`}
                        title="Hoàn tác (Ctrl+Z)"
                    >
                        <RotateCcw className="w-3.5 h-3.5" />
                    </button>
                    <button
                        onClick={onRedo}
                        disabled={activeTab !== 'content' || historyIndex >= historyLength - 1}
                        className={`p-1.5 rounded-[2px] disabled:opacity-30 cursor-pointer ${isDarkTheme ? 'text-white/70 hover:text-white hover:bg-white/10' : 'text-slate-600 hover:text-slate-900 hover:bg-slate-200'}`}
                        title="Làm lại (Ctrl+Y)"
                    >
                        <RotateCw className="w-3.5 h-3.5" />
                    </button>
                </div>

                <button
                    onClick={() => setPreviewMode(!previewMode)}
                    disabled={activeTab !== 'content'}
                    title={previewMode ? 'Quay lại chế độ soạn' : 'Xem bài học như học viên nhìn thấy'}
                    className={`text-xs font-semibold px-2.5 py-1.5 rounded-[4px] border transition-colors flex items-center gap-1.5 cursor-pointer flex-shrink-0 disabled:opacity-40 disabled:cursor-default ${
                        previewMode
                            ? 'bg-purple-600 text-white border-purple-500'
                            : isDarkTheme
                                ? 'bg-white/5 text-white/80 border-white/10 hover:bg-white/10'
                                : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50 shadow-xs'
                    }`}
                >
                    <Eye className="w-3.5 h-3.5" />
                    <span className={previewMode ? '' : 'hidden xl:inline'}>{previewMode ? 'Sửa bài' : 'Xem thử'}</span>
                </button>

                <button
                    onClick={() => void onSaveAll({ close: false })}
                    disabled={isSaving}
                    title="Lưu mọi thay đổi (bài học và bài tập) rồi soạn tiếp (Ctrl+S)"
                    className={`text-xs font-semibold px-3 py-1.5 rounded-[4px] border transition-colors flex items-center gap-1.5 cursor-pointer flex-shrink-0 disabled:opacity-50 ${
                        isDarkTheme
                            ? 'border-white/10 bg-white/5 hover:bg-white/10 text-white'
                            : 'border-slate-200 bg-white hover:bg-slate-50 text-slate-700 shadow-xs'
                    }`}
                >
                    <Save className="w-3.5 h-3.5" />
                    <span>{isSaving ? 'Đang lưu...' : 'Lưu'}</span>
                </button>

                {/* Lessons have no draft/published state: whatever is saved is what students see */}
                <button
                    onClick={() => void onSaveAll({ close: true })}
                    disabled={isSaving}
                    title="Lưu mọi thay đổi rồi quay lại danh sách. Bài đã lưu sẽ hiển thị ngay cho học viên."
                    className="text-xs font-bold px-3 xl:px-4 py-2 rounded-[4px] bg-gradient-to-r from-purple-600 to-indigo-600 hover:from-purple-500 hover:to-indigo-500 text-white shadow-md shadow-purple-600/20 transition-all active:scale-95 disabled:opacity-50 flex items-center gap-1.5 cursor-pointer flex-shrink-0 whitespace-nowrap"
                >
                    <LogOut className="w-3.5 h-3.5" />
                    <span>Lưu &amp; đóng</span>
                </button>
            </div>
        </div>
    );
};
