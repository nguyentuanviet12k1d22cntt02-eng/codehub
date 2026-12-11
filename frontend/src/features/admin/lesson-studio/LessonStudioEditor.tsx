import React, { useState, useEffect, useMemo, useRef } from 'react';
import { createPortal } from 'react-dom';
import { DragDropContext, type DropResult } from '@hello-pangea/dnd';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import rehypeRaw from 'rehype-raw';
import {
    Table,
    Code2,
    Tag,
    Bold,
    Lightbulb,
    PenLine,
    Columns2,
    Eye,
    Plus,
    Trash2,
    Save,
    Check,
    CheckCircle2,
    Laptop,
    Edit3,
    Shield,
    Search,
    Ban,
    MessageSquare
} from 'lucide-react';

import type { BlockType, LessonBlock } from './studio/types';
import { createDefaultBlock, parseLessonMarkdown, serializeLessonMarkdown } from './studio/utils';
import { blockDisplayName } from './studio/blockLabels';
import { StudioTopBar } from './studio/components/StudioTopBar';
import { StudioSidebarPalette } from './studio/components/StudioSidebarPalette';
import { StudioCanvas } from './studio/components/StudioCanvas';
import { StudioBlockProperties } from './studio/components/StudioBlockProperties';
import { StudioBottomMiniMap } from './studio/components/StudioBottomMiniMap';
import { ExerciseDescriptionEditor } from './studio/components/ExerciseDescriptionEditor';
import { StudioDialogLayer } from './studio/components/StudioDialogLayer';
import { useStudioDialogs } from './studio/useStudioDialogs';
import { ExercisePreview } from './studio/components/ExercisePreview';
import { QuizPreview } from './studio/components/QuizPreview';
import { ExerciseSkillPanel } from './studio/components/ExerciseSkillPanel';
import { TestCaseSkillPicker } from './studio/components/TestCaseSkillPicker';
import { useTestCaseSkills } from './studio/useTestCaseSkills';
import { LessonContentRenderer } from '../../lesson/components/lesson/LessonContentRenderer';
import { API_BASE_URL } from '../../../config/api';
import { applyTheme, getInitialTheme } from '../../../utils/themeHelper';

export * from './studio/types';

interface TestCase {
    id?: string;
    exerciseId?: string;
    input: string;
    expectedOutput: string;
    isHidden: boolean;
}

interface CodingExercise {
    id: string;
    lessonId: string;
    title: string;
    difficulty: string;
    problemDescription: string;
    starterCode: string;
    solutionCode: string;
    testCases: TestCase[];
}

interface QuizOption {
    id?: string;
    key: string;
    text: string;
    isCorrect: boolean;
}

interface QuizQuestion {
    id: string;
    lessonId: string;
    question: string;
    explanation: string;
    level: string;
    orderIndex: number;
    options: QuizOption[];
}

interface LessonStudioEditorProps {
    lesson: any;
    /** Save the lesson; resolves with the saved lesson (its id matters for a new lesson), rejects on failure */
    onSave: (updatedLesson: any, options: { close: boolean }) => Promise<{ id?: string | number } | null | undefined>;
    onClose: () => void;
}

// ==========================================
// 🎨 BEAUTIFUL LIVE MARKDOWN VIEWER COMPONENT
// ==========================================
const LiveMarkdownViewer: React.FC<{ content: string; isDarkTheme?: boolean }> = ({ content, isDarkTheme }) => {
    return (
        <div className={`prose max-w-none text-xs leading-relaxed ${isDarkTheme ? 'text-slate-200' : 'text-slate-800'}`}>
            <ReactMarkdown
                remarkPlugins={[remarkGfm]}
                rehypePlugins={[rehypeRaw]}
                components={{
                    p: ({ node, ...props }) => <p className="mb-2.5 last:mb-0 leading-relaxed font-sans" {...props} />,
                    strong: ({ node, ...props }) => <strong className="font-extrabold text-purple-600 dark:text-purple-400" {...props} />,
                    em: ({ node, ...props }) => <em className="italic text-slate-600 dark:text-slate-400" {...props} />,
                    // The code component draws the whole code box; the outer <pre> would add a second frame
                    pre: ({ children }) => <>{children}</>,
                    code: ({ node, className, children, ...props }) => {
                        const contentStr = String(children || '');
                        const hasNewline = contentStr.includes('\n');
                        const match = /language-(\w+)/.exec(className || '');
                        const isInline = !match && !hasNewline;

                        return isInline ? (
                            <code className="bg-purple-50 dark:bg-purple-950/50 text-purple-700 dark:text-purple-300 border border-purple-200/80 dark:border-purple-800/40 px-1.5 py-0.5 rounded-[4px] font-mono text-[11px] font-bold mx-0.5 inline-block" {...props}>
                                {children}
                            </code>
                        ) : (
                            <div className="not-prose my-2.5 rounded-[5px] overflow-hidden border border-slate-700/60 bg-[#12131a] shadow-xs">
                                {match && (
                                    <div className="bg-[#181a24] border-b border-slate-700/50 px-3 py-1 flex items-center justify-between text-[10px] font-mono text-slate-400">
                                        <span className="font-bold uppercase tracking-wider text-purple-400">{match[1]}</span>
                                    </div>
                                )}
                                {/* Padding on a wrapper: the global .not-prose pre rule resets it on <pre> */}
                                <div className="p-3 overflow-x-auto">
                                    <pre className="text-xs font-mono text-[#00ff88] leading-relaxed">
                                        <code className={className} {...props}>
                                            {children}
                                        </code>
                                    </pre>
                                </div>
                            </div>
                        );
                    },
                    table: ({ node, ...props }) => (
                        <div className="overflow-x-auto w-full border border-slate-200 dark:border-white/10 rounded-[5px] my-3 shadow-xs bg-white dark:bg-[#121217]">
                            <table className="w-full text-xs text-left border-collapse" {...props} />
                        </div>
                    ),
                    thead: ({ node, ...props }) => (
                        <thead className="bg-slate-100/90 dark:bg-white/5 border-b border-slate-200 dark:border-white/10 font-bold text-slate-700 dark:text-slate-300 text-[11px] uppercase tracking-wider" {...props} />
                    ),
                    tbody: ({ node, ...props }) => (
                        <tbody className="divide-y divide-slate-100 dark:divide-white/5 text-xs" {...props} />
                    ),
                    tr: ({ node, ...props }) => (
                        <tr className="hover:bg-slate-50/80 dark:hover:bg-white/5 transition-colors" {...props} />
                    ),
                    th: ({ node, ...props }) => (
                        <th className="px-3 py-2 font-bold border-r border-slate-200/80 dark:border-white/10 last:border-r-0" {...props} />
                    ),
                    td: ({ node, ...props }) => (
                        <td className="px-3 py-1.5 border-r border-slate-200/60 dark:border-white/5 last:border-r-0 font-medium" {...props} />
                    ),
                    blockquote: ({ node, ...props }) => (
                        <blockquote className="border-l-4 border-purple-500 bg-purple-50/40 dark:bg-purple-950/20 p-2.5 my-2 rounded-r-[4px] text-xs font-medium text-slate-700 dark:text-slate-300" {...props} />
                    ),
                    ul: ({ node, ...props }) => <ul className="list-disc list-inside space-y-1 my-2 text-xs" {...props} />,
                    ol: ({ node, ...props }) => <ol className="list-decimal list-inside space-y-1 my-2 text-xs" {...props} />
                }}
            >
                {content || '*Chưa có nội dung mô tả*'}
            </ReactMarkdown>
        </div>
    );
};

// The grading-rules comment kept at the end of an exercise statement; it is edited with the rule inputs,
// not as part of the statement, and is added back when the exercise is saved
const stripConstraintsComment = (description: string) =>
    description.replace(/\s*<!--\s*CONSTRAINTS:\s*\{[\s\S]*?\}\s*-->/g, '');

// Grading rules stored in the CONSTRAINTS comment of a statement (empty rules when there is none)
const parseExerciseRules = (description: string) => {
    const match = /<!--\s*CONSTRAINTS:\s*(\{[\s\S]*?\})\s*-->/.exec(description || '');
    const cfg: { requireComment?: unknown; requiredKeywords?: unknown; forbiddenKeywords?: unknown; customErrorMessage?: unknown } = (() => {
        try {
            const parsed = match ? JSON.parse(match[1]) : {};
            return parsed && typeof parsed === 'object' ? parsed : {};
        } catch {
            return {};
        }
    })();
    const list = (v: unknown) => (Array.isArray(v) ? v.map(String) : []);
    return {
        requireComment: Boolean(cfg.requireComment),
        requiredKeywords: list(cfg.requiredKeywords),
        forbiddenKeywords: list(cfg.forbiddenKeywords),
        customErrorMessage: typeof cfg.customErrorMessage === 'string' ? cfg.customErrorMessage : ''
    };
};

// Everything that is saved for an exercise, in a form that can be compared: tells which exercises
// have unsaved edits. Grading rules are read from the CONSTRAINTS comment, so formatting does not matter.
const exerciseFingerprint = (ex: CodingExercise) => {
    const rules = parseExerciseRules(ex.problemDescription || '');
    return JSON.stringify({
        title: ex.title || '',
        difficulty: ex.difficulty || '',
        description: stripConstraintsComment(ex.problemDescription || '').trim(),
        starterCode: ex.starterCode || '',
        solutionCode: ex.solutionCode || '',
        testCases: (ex.testCases || []).map(tc => [tc.id || '', tc.input || '', tc.expectedOutput || '', Boolean(tc.isHidden)]),
        requireComment: rules.requireComment,
        requiredKeywords: rules.requiredKeywords,
        forbiddenKeywords: rules.forbiddenKeywords,
        customErrorMessage: rules.customErrorMessage.trim()
    });
};

// Grading rules typed in the exercise form, written back as the CONSTRAINTS comment after the statement
interface ExerciseRules {
    requireComment: boolean;
    requiredKeywords: string;
    forbiddenKeywords: string;
    customErrorMessage: string;
}

const buildExerciseDescription = (description: string, rules: ExerciseRules) => {
    const cleanDesc = stripConstraintsComment(description || '').trim();
    const reqArr = rules.requiredKeywords.split(',').map(s => s.trim()).filter(Boolean);
    const forbArr = rules.forbiddenKeywords.split(',').map(s => s.trim()).filter(Boolean);
    if (!rules.requireComment && reqArr.length === 0 && forbArr.length === 0 && !rules.customErrorMessage.trim()) {
        return cleanDesc;
    }
    const constraintObj = {
        requireComment: rules.requireComment,
        requiredKeywords: reqArr,
        forbiddenKeywords: forbArr,
        customErrorMessage: rules.customErrorMessage.trim() || undefined
    };
    return `${cleanDesc}\n\n<!-- CONSTRAINTS: ${JSON.stringify(constraintObj)} -->`;
};

// What still has to be filled in before an exercise can be saved
const exerciseProblems = (ex: CodingExercise): string[] => {
    const problems: string[] = [];
    if (!(ex.title || '').trim()) problems.push('chưa có tiêu đề');
    if (!stripConstraintsComment(ex.problemDescription || '').trim()) problems.push('chưa có đề bài');
    if (!ex.testCases || ex.testCases.length === 0) problems.push('chưa có test case nào');
    (ex.testCases || []).forEach((tc, i) => {
        if (!(tc.expectedOutput || '').trim()) problems.push(`test case #${i + 1} chưa có kết quả mong đợi`);
    });
    return problems;
};

// What still has to be filled in before a quiz question can be saved
const quizProblems = (q: QuizQuestion): string[] => {
    const problems: string[] = [];
    if (!(q.question || '').trim()) problems.push('chưa có nội dung câu hỏi');
    (q.options || []).forEach(o => {
        if (!(o.text || '').trim()) problems.push(`đáp án ${o.key} còn trống`);
    });
    const correct = (q.options || []).filter(o => o.isCorrect).length;
    if (correct !== 1) problems.push('cần chọn đúng 1 đáp án đúng');
    return problems;
};

// Lessons store difficulty either as EASY/MEDIUM/HARD or as the Vietnamese label; the editor works with the code
type DifficultyCode = 'EASY' | 'MEDIUM' | 'HARD';
const DIFFICULTY_LABELS: Record<DifficultyCode, string> = { EASY: 'Dễ', MEDIUM: 'Trung bình', HARD: 'Khó' };
const normalizeDifficulty = (value?: string): DifficultyCode => {
    const v = (value || '').trim().toUpperCase();
    if (v === 'HARD' || v === 'KHÓ' || v === 'KHO') return 'HARD';
    if (v === 'MEDIUM' || v === 'TRUNG BÌNH' || v === 'TRUNGBINH' || v === 'TRUNG BINH' || v === 'VỪA') return 'MEDIUM';
    return 'EASY';
};
// The value to store: unchanged if the level was not changed, otherwise in the style the lesson already used
const difficultyToStore = (chosen: DifficultyCode, original?: string) => {
    if (original && normalizeDifficulty(original) === chosen) return original;
    const usesLabels = Boolean(original) && !/^(EASY|MEDIUM|HARD)$/i.test((original || '').trim());
    return usesLabels ? DIFFICULTY_LABELS[chosen] : chosen;
};

const EXERCISE_DIFFICULTY_STYLE: Record<DifficultyCode, string> = {
    EASY: 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-500/10 dark:text-emerald-300 dark:border-emerald-500/30',
    MEDIUM: 'bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-500/10 dark:text-amber-300 dark:border-amber-500/30',
    HARD: 'bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-500/10 dark:text-rose-300 dark:border-rose-500/30'
};

// Exercises and questions that are not on the server yet carry a temporary id
const newDraftId = () => `draft-${crypto.randomUUID()}`;
const isDraftId = (id: string) => !id || id.startsWith('draft-');

// Comment marker of a language, for starter code templates
const commentPrefixFor = (language: string) => {
    const l = (language || '').toLowerCase();
    if (l === 'sql') return '--';
    if (['javascript', 'typescript', 'c++', 'cpp', 'java', 'c#', 'c'].includes(l)) return '//';
    return '#';
};

// Error text of a failed request: the server's message when it sent one
const describeFailure = async (res: Response) => {
    const body = await res.json().catch(() => null);
    return (body && typeof body.message === 'string' && body.message) || `mã lỗi ${res.status}`;
};

// ==========================================
// 🛠️ QUICK FORMAT INSERTION TOOLBAR
// ==========================================
interface QuickInsertToolbarProps {
    onInsert: (textToInsert: string) => void;
    isDarkTheme?: boolean;
    /** Language of the lesson's code (Python, SQL...), used for the code block template */
    language?: string;
}

const QuickInsertToolbar: React.FC<QuickInsertToolbarProps> = ({ onInsert, isDarkTheme, language = 'Python' }) => {
    const insertTableTemplate = () => {
        onInsert(`\n| Cột 1 | Cột 2 | Cột 3 |\n| :--- | :--- | :--- |\n| ... | ... | ... |\n| ... | ... | ... |\n\n`);
    };

    const insertCodeBlockTemplate = () => {
        const fence = language.toLowerCase() === 'c++' ? 'cpp' : language.toLowerCase();
        onInsert(`\n\`\`\`${fence}\n${commentPrefixFor(language)} Viết đoạn code ở đây\n\`\`\`\n\n`);
    };

    const insertBadge = () => {
        onInsert(' `ten_bien` ');
    };

    const insertBold = () => {
        onInsert(' **chữ in đậm** ');
    };

    const insertCallout = () => {
        onInsert('\n> 💡 **Lưu ý:** ...\n\n');
    };

    const btnStyle = `px-2 py-1 rounded-[3px] border text-[11px] font-bold flex items-center gap-1.5 transition-all cursor-pointer ${
        isDarkTheme
            ? 'border-white/10 bg-white/5 hover:bg-white/10 text-slate-200'
            : 'border-slate-200 bg-white hover:bg-slate-50 text-slate-700 shadow-xs'
    }`;

    return (
        <div className="flex flex-wrap items-center gap-1.5 p-1.5 bg-slate-100/70 dark:bg-white/5 border border-slate-200 dark:border-white/10 rounded-[4px] mb-2">
            <span className="text-[10px] font-extrabold uppercase text-purple-600 dark:text-purple-400 tracking-wider mr-1">
                + Chèn nhanh:
            </span>
            <button type="button" onClick={insertTableTemplate} className={btnStyle} title="Chèn bảng dữ liệu mẫu">
                <Table className="w-3.5 h-3.5 text-indigo-500" />
                <span>Bảng</span>
            </button>
            <button type="button" onClick={insertCodeBlockTemplate} className={btnStyle} title={`Chèn khối code ${language}`}>
                <Code2 className="w-3.5 h-3.5 text-emerald-500" />
                <span>Khối code ({language})</span>
            </button>
            <button type="button" onClick={insertBadge} className={btnStyle} title="Chèn tên biến/hàm dạng code">
                <Tag className="w-3.5 h-3.5 text-amber-500" />
                <span>Tên dạng code</span>
            </button>
            <button type="button" onClick={insertBold} className={btnStyle} title="In đậm văn bản">
                <Bold className="w-3.5 h-3.5 text-slate-700 dark:text-slate-200" />
                <span>In đậm</span>
            </button>
            <button type="button" onClick={insertCallout} className={btnStyle} title="Chèn hộp lưu ý">
                <Lightbulb className="w-3.5 h-3.5 text-amber-500" />
                <span>Ghi chú</span>
            </button>
        </div>
    );
};

export const LessonStudioEditor: React.FC<LessonStudioEditorProps> = ({ lesson, onSave, onClose }) => {
    const [activeTab, setActiveTab] = useState<'content' | 'exercises' | 'quizzes'>('content');

    // Lesson content states
    const [title, setTitle] = useState(lesson.title || '');
    const [lessonIdCode, setLessonIdCode] = useState(lesson.lessonId || '');
    const [objective, setObjective] = useState(lesson.objective || '');
    const [difficulty, setDifficulty] = useState<string>(() => normalizeDifficulty(lesson.difficulty));
    const [durationMinutes, setDurationMinutes] = useState(lesson.durationMinutes || 15);
    // The loaded document: its blocks, plus the text around them (frontmatter...) that the editor does not show
    const [loaded] = useState(() => parseLessonMarkdown(lesson.content || '', lesson.title || ''));
    // Undo/redo timeline; the shown blocks are always timeline.entries[timeline.index]
    const [timeline, setTimeline] = useState<{ entries: LessonBlock[][]; index: number }>(() => ({ entries: [loaded.blocks], index: 0 }));
    const blocks = timeline.entries[timeline.index];
    const historyIndex = timeline.index;
    const lastEditRef = useRef<{ key: string; at: number } | null>(null);
    const [selectedBlockId, setSelectedBlockId] = useState<string>(loaded.blocks[0]?.id || '');
    const [searchBlockQuery, setSearchBlockQuery] = useState('');
    const [isSaving, setIsSaving] = useState(false);
    const [saveError, setSaveError] = useState<string | null>(null);
    const [savedAt, setSavedAt] = useState<string | null>(null);
    // The lesson's database id; a new lesson gets one on its first save, and later saves update it
    const [lessonRecordId, setLessonRecordId] = useState<string | undefined>(lesson.id);
    // What was last loaded or saved; "saved" means the current state is exactly that
    const [savedState, setSavedState] = useState(() => ({
        blocks: loaded.blocks,
        title: lesson.title || '',
        lessonIdCode: lesson.lessonId || '',
        objective: lesson.objective || '',
        difficulty: normalizeDifficulty(lesson.difficulty) as string,
        durationMinutes: lesson.durationMinutes || 15
    }));
    // Blocks count as saved when they would write the same markdown (e.g. a deleted block was put back)
    const savedMarkdown = useMemo(() => serializeLessonMarkdown(savedState.blocks), [savedState.blocks]);
    const isSaved = (blocks === savedState.blocks || serializeLessonMarkdown(blocks) === savedMarkdown)
        && title === savedState.title
        && lessonIdCode === savedState.lessonIdCode
        && objective === savedState.objective
        && difficulty === savedState.difficulty
        && durationMinutes === savedState.durationMinutes;
    const [previewMode, setPreviewMode] = useState(false);
    // Each tab opens in editing mode; "Xem thử" previews the tab that is open
    const changeTab = (tab: 'content' | 'exercises' | 'quizzes') => {
        setPreviewMode(false);
        setActiveTab(tab);
    };
    // The editor follows the app's light/dark theme, and switching it here switches the app too,
    // so the `dark:` styles everywhere in the editor always agree with the theme shown
    const [isDarkTheme, setIsDarkThemeState] = useState(() => getInitialTheme() === 'dark');
    const setIsDarkTheme = (dark: boolean) => {
        applyTheme(dark ? 'dark' : 'light');
        setIsDarkThemeState(dark);
        window.dispatchEvent(new Event('theme-change'));
    };
    useEffect(() => {
        const sync = () => setIsDarkThemeState(getInitialTheme() === 'dark');
        window.addEventListener('theme-change', sync);
        return () => window.removeEventListener('theme-change', sync);
    }, []);
    // Side panels: both on wide screens; on smaller ones the block library starts hidden
    const [showLibrary, setShowLibrary] = useState(() => window.innerWidth >= 1280);
    const [showSettings, setShowSettings] = useState(() => window.innerWidth >= 1024);
    const dialogs = useStudioDialogs();
    const { notify, confirm } = dialogs;
    // Main language of the lesson's code blocks, for exercise and question templates
    const lessonLanguage = (() => {
        const counts = new Map<string, number>();
        loaded.blocks.forEach(b => {
            if (b.type === 'code' && b.language) counts.set(b.language, (counts.get(b.language) || 0) + 1);
        });
        return [...counts.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] || 'Python';
    })();

    // ============ EXERCISES & TESTCASES STATES ============
    const [exercises, setExercises] = useState<CodingExercise[]>([]);
    // The exercises as last loaded from the server: what "saved" means for the exercises tab
    const [serverExercises, setServerExercises] = useState<CodingExercise[]>([]);
    // A lesson that was never saved has no exercises on the server to load
    const [exercisesLoaded, setExercisesLoaded] = useState(() => !lesson.id);
    const [exercisesError, setExercisesError] = useState<string | null>(null);
    const [selectedExerciseId, setSelectedExerciseId] = useState<string>('');
    const [editingExercise, setEditingExercise] = useState<CodingExercise | null>(null);
    // Nhãn kỹ năng của từng test case trong bài đang sửa (spec chấm kỹ năng pha C, C3)
    const testCaseSkills = useTestCaseSkills('COURSE_EXERCISE', editingExercise?.id, (editingExercise?.testCases || []).map(tc => tc.id), lessonLanguage);
    const [exerciseDescriptionViewMode, setExerciseDescriptionViewMode] = useState<'visual' | 'markdown' | 'preview'>('visual');
    const [deletedTestCaseIds, setDeletedTestCaseIds] = useState<string[]>([]);
    const [isSavingExercise, setIsSavingExercise] = useState(false);

    // ============ CODE CONSTRAINT RULES STATES ============
    const [requireComment, setRequireComment] = useState<boolean>(false);
    const [requiredKeywords, setRequiredKeywords] = useState<string>('');
    const [forbiddenKeywords, setForbiddenKeywords] = useState<string>('');
    const [customErrorMessage, setCustomErrorMessage] = useState<string>('');
    const currentRules: ExerciseRules = { requireComment, requiredKeywords, forbiddenKeywords, customErrorMessage };

    const loadExerciseConstraints = (ex: CodingExercise | null) => {
        const rules = parseExerciseRules(ex?.problemDescription || '');
        setRequireComment(rules.requireComment);
        setRequiredKeywords(rules.requiredKeywords.join(', '));
        setForbiddenKeywords(rules.forbiddenKeywords.join(', '));
        setCustomErrorMessage(rules.customErrorMessage);
    };

    // ============ QUIZZES STATES ============
    const [quizzes, setQuizzes] = useState<QuizQuestion[]>([]);
    // Questions added before the lesson exists; they are created when the lesson is saved
    const [draftQuizzes, setDraftQuizzes] = useState<QuizQuestion[]>([]);
    const allQuizzes = [...quizzes, ...draftQuizzes];
    const [editingQuiz, setEditingQuiz] = useState<QuizQuestion | null>(null);
    const [quizModalTab, setQuizModalTab] = useState<'edit' | 'preview'>('edit');
    const [isQuizModalOpen, setIsQuizModalOpen] = useState(false);

    const activeBlock = blocks.find(b => b.id === selectedBlockId) || blocks[0];

    const getAuthHeaders = () => {
        const token = localStorage.getItem('token');
        return {
            'Content-Type': 'application/json',
            'Authorization': `Bearer ${token}`
        };
    };

    // Load the exercises from the server. Unsaved edits of other exercises are kept; focusId is the
    // exercise to show afterwards. pending: per exercise, test case changes the server did not take
    // (kept so that the next save retries them); notDeleted: test cases that could not be deleted.
    const fetchExercises = async (
        focusId?: string,
        pending: Record<string, TestCase[]> = {},
        notDeleted: string[] = [],
        saved: string[] = [],
        lessonKey: string | undefined = lessonRecordId,
        savedDraftIds: string[] = []
    ) => {
        if (!lessonKey) return;
        setExercisesError(null);
        try {
            const res = await fetch(`${API_BASE_URL}/api/admin/exercises?lessonId=${lessonKey}`, {
                headers: getAuthHeaders()
            });
            if (!res.ok) throw new Error(await describeFailure(res));
            const data = await res.json();
            const fromServer: CodingExercise[] = Array.isArray(data) ? data : [];
            const current = getSnapshotOfCurrentExercise();
            const localList = exercises.map(e => (current && e.id === current.id ? current : e));
            const list = fromServer.map(server => {
                const failed = pending[server.id] || [];
                if (saved.includes(server.id) || failed.length > 0 || notDeleted.length > 0) {
                    if (failed.length === 0 && notDeleted.length === 0) return server;
                    const failedById = new Map(failed.filter(tc => tc.id).map(tc => [tc.id, tc]));
                    const kept = (server.testCases || [])
                        .filter(tc => !tc.id || !notDeleted.includes(tc.id))
                        .map(tc => failedById.get(tc.id) || tc);
                    return { ...server, testCases: [...kept, ...failed.filter(tc => !tc.id)] };
                }
                const local = localList.find(e => e.id === server.id);
                const before = serverExercises.find(e => e.id === server.id);
                return local && before && exerciseFingerprint(local) !== exerciseFingerprint(before) ? local : server;
            });
            // Exercises not created on the server yet stay in the list
            const combined = [...list, ...localList.filter(e => isDraftId(e.id) && !savedDraftIds.includes(e.id))];
            setServerExercises(fromServer);
            setExercises(combined);
            setExercisesLoaded(true);
            if (combined.length > 0) {
                const wantedId = focusId ?? selectedExerciseId;
                const target = combined.find(e => e.id === wantedId) || combined[0];
                setSelectedExerciseId(target.id);
                setEditingExercise(JSON.parse(JSON.stringify(target)));
                loadExerciseConstraints(target);
            } else {
                setSelectedExerciseId('');
                setEditingExercise(null);
                loadExerciseConstraints(null);
            }
            setDeletedTestCaseIds(notDeleted);
        } catch (err) {
            console.error('Lỗi khi tải bài tập:', err);
            setExercisesError(err instanceof Error && err.message ? err.message : 'Lỗi kết nối');
        }
    };

    const fetchQuizzes = async (lessonKey: string | undefined = lessonRecordId) => {
        if (!lessonKey) return;
        try {
            const res = await fetch(`${API_BASE_URL}/api/admin/quizzes?lessonId=${lessonKey}`, {
                headers: getAuthHeaders()
            });
            const data = await res.json();
            setQuizzes(Array.isArray(data) ? data : []);
        } catch (err) {
            console.error('Lỗi khi tải câu hỏi:', err);
            notify('error', 'Không tải được câu hỏi trắc nghiệm. Kiểm tra kết nối rồi mở lại tab.');
        }
    };

    useEffect(() => {
        // Exercises load once; coming back to the tab keeps whatever is being edited
        if (activeTab === 'exercises' && !exercisesLoaded) {
            fetchExercises();
        } else if (activeTab === 'quizzes') {
            fetchQuizzes();
        }
    }, [activeTab]);

    // Apply a change to the latest blocks and record it for undo/redo. Edits with the same coalesceKey
    // in quick succession (typing in one field) become a single undo step.
    const updateBlocks = (change: (current: LessonBlock[]) => LessonBlock[], coalesceKey?: string) => {
        const now = Date.now();
        const last = lastEditRef.current;
        const merge = Boolean(coalesceKey && last && last.key === coalesceKey && now - last.at < 1000);
        lastEditRef.current = coalesceKey ? { key: coalesceKey, at: now } : null;
        setTimeline(t => {
            const current = t.entries[t.index];
            const next = change(current);
            if (next === current) return t;
            const entries = t.entries.slice(0, t.index + 1);
            if (merge && t.index > 0) {
                entries[entries.length - 1] = next;
                return { entries, index: t.index };
            }
            entries.push(next);
            const kept = entries.length > 200 ? entries.slice(entries.length - 200) : entries;
            return { entries: kept, index: kept.length - 1 };
        });
    };

    const handleUndo = () => {
        lastEditRef.current = null;
        setTimeline(t => (t.index > 0 ? { ...t, index: t.index - 1 } : t));
    };

    const handleRedo = () => {
        lastEditRef.current = null;
        setTimeline(t => (t.index < t.entries.length - 1 ? { ...t, index: t.index + 1 } : t));
    };

    // Select a block and bring it into view (structure bar at the bottom)
    const handleGoToBlock = (id: string) => {
        setSelectedBlockId(id);
        window.requestAnimationFrame(() => {
            const el = document.querySelector(`[data-block-id="${CSS.escape(id)}"]`);
            el?.scrollIntoView({ behavior: 'smooth', block: 'center' });
        });
    };

    // Add Block to end
    const handleAddBlock = (type: BlockType) => {
        const newId = `block-${Date.now()}`;
        const newBlock: LessonBlock = createDefaultBlock(type, newId);
        updateBlocks(current => [...current, newBlock]);
        setSelectedBlockId(newId);
    };

    // Insert Block at specific index
    const handleInsertBlockAt = (type: BlockType, index: number) => {
        const newId = `block-${Date.now()}`;
        const newBlock: LessonBlock = createDefaultBlock(type, newId);
        updateBlocks(current => {
            const next = [...current];
            next.splice(index + 1, 0, newBlock);
            return next;
        });
        setSelectedBlockId(newId);
    };

    // Update one block by id (edits typed inside a block card always target that card's block)
    const handleUpdateBlock = (id: string, fields: Partial<LessonBlock>) => {
        updateBlocks(
            current => (current.some(b => b.id === id) ? current.map(b => (b.id === id ? { ...b, ...fields } : b)) : current),
            `${id}:${Object.keys(fields).sort().join(',')}`
        );
    };

    // Update the selected block (settings panel, formatting toolbar)
    const handleUpdateActiveBlock = (fields: Partial<LessonBlock>) => {
        if (!activeBlock) return;
        handleUpdateBlock(activeBlock.id, fields);
    };

    // Delete block; the notice offers to put it back
    const handleDeleteBlock = (id: string) => {
        if (blocks.length <= 1) {
            notify('info', 'Bài học phải có ít nhất 1 khối nội dung.');
            return;
        }
        const removedIndex = blocks.findIndex(b => b.id === id);
        const removed = blocks[removedIndex];
        const newBlocks = blocks.filter(b => b.id !== id);
        updateBlocks(current => current.filter(b => b.id !== id));
        if (id === selectedBlockId) {
            setSelectedBlockId(newBlocks[Math.min(Math.max(removedIndex, 0), newBlocks.length - 1)].id);
        }
        if (removed) {
            notify('info', `Đã xoá khối ${blockDisplayName(removed)}.`, {
                action: {
                    label: 'Hoàn tác',
                    run: () => {
                        updateBlocks(current => {
                            if (current.some(b => b.id === removed.id)) return current;
                            const next = [...current];
                            next.splice(Math.min(removedIndex, next.length), 0, removed);
                            return next;
                        });
                        setSelectedBlockId(removed.id);
                    }
                }
            });
        }
    };

    // Drag and drop handler
    const onDragEnd = (result: DropResult) => {
        if (!result.destination) return;

        if (result.source.droppableId === 'sidebar-palette') {
            if (result.destination.droppableId === 'lesson-blocks-droppable') {
                const blockType = result.draggableId.replace('sidebar-', '') as BlockType;
                const newId = `block-${Date.now()}`;
                const newBlock = createDefaultBlock(blockType, newId);
                const at = result.destination.index;
                updateBlocks(current => {
                    const next = [...current];
                    next.splice(at, 0, newBlock);
                    return next;
                });
                setSelectedBlockId(newId);
            }
            return;
        }

        if (result.source.droppableId === 'lesson-blocks-droppable' && result.destination.droppableId === 'lesson-blocks-droppable') {
            const from = result.source.index;
            const to = result.destination.index;
            if (from === to) return;
            updateBlocks(current => {
                const items = Array.from(current);
                const [reorderedItem] = items.splice(from, 1);
                items.splice(to, 0, reorderedItem);
                return items;
            });
        }
    };

    // Save All Lesson Content
    const handleSaveAll = async ({ close }: { close: boolean } = { close: false }) => {
        if (isSaving) return;
        setIsSaving(true);
        setSaveError(null);
        const snapshot = { blocks, title, lessonIdCode, objective, difficulty, durationMinutes };
        try {
            // Untouched blocks and the text around them (frontmatter...) are written back exactly as loaded
            const finalMarkdown = serializeLessonMarkdown(blocks, { prefix: loaded.prefix, suffix: loaded.suffix });
            const saved = await onSave({
                id: lessonRecordId,
                chapterId: lesson.chapterId,
                orderIndex: lesson.orderIndex,
                isFree: lesson.isFree,
                keyKnowledge: lesson.keyKnowledge,
                title,
                lessonId: lessonIdCode,
                objective,
                difficulty: difficultyToStore(normalizeDifficulty(difficulty), lesson.difficulty),
                durationMinutes,
                content: finalMarkdown
            }, { close });
            // Only a save that went through marks the lesson as saved
            setSavedState(snapshot);
            setSavedAt(new Date().toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' }));
            const savedId = saved && typeof saved.id === 'string' ? saved.id : lessonRecordId;
            if (savedId) setLessonRecordId(savedId);
            lastEditRef.current = null;
            return { id: savedId };
        } catch (err) {
            setSaveError(err instanceof Error && err.message ? err.message : 'Không thể lưu bài học');
            return null;
        } finally {
            setIsSaving(false);
        }
    };

    // Closing with unsaved changes asks first; so does leaving or reloading the page
    const handleRequestClose = async () => {
        if (hasUnsavedWork) {
            const ok = await confirm({
                title: 'Đóng khi chưa lưu?',
                message: `${unsavedWorkLabel} có thay đổi chưa lưu. Đóng trình soạn thảo sẽ bỏ các thay đổi này.`,
                confirmLabel: 'Bỏ thay đổi và đóng',
                cancelLabel: 'Ở lại soạn tiếp',
                danger: true
            });
            if (!ok) return;
        }
        onClose();
    };


    // The exercise being edited, with the grading rules typed in the form written into its statement
    const getSnapshotOfCurrentExercise = (): CodingExercise | null => {
        if (!editingExercise) return null;
        return {
            ...editingExercise,
            problemDescription: buildExerciseDescription(editingExercise.problemDescription || '', currentRules)
        };
    };

    // Exercises whose edits are not saved yet (including the ones not created yet)
    const unsavedExerciseIds = new Set<string>();
    exercises.forEach(ex => {
        const server = serverExercises.find(e => e.id === ex.id);
        if (server ? exerciseFingerprint(ex) !== exerciseFingerprint(server) : isDraftId(ex.id)) unsavedExerciseIds.add(ex.id);
    });
    const currentExerciseSnapshot = getSnapshotOfCurrentExercise();
    if (currentExerciseSnapshot) {
        const id = currentExerciseSnapshot.id;
        const server = serverExercises.find(e => e.id === currentExerciseSnapshot.id);
        if (!server || exerciseFingerprint(currentExerciseSnapshot) !== exerciseFingerprint(server) || deletedTestCaseIds.length > 0) {
            unsavedExerciseIds.add(id);
        } else {
            unsavedExerciseIds.delete(id);
        }
    }
    const unsavedParts = [
        !isSaved && 'bài học',
        unsavedExerciseIds.size > 0 && 'bài tập',
        draftQuizzes.length > 0 && 'câu hỏi trắc nghiệm'
    ].filter(Boolean).join(', ');
    const hasUnsavedWork = unsavedParts !== '';
    const unsavedWorkLabel = unsavedParts.charAt(0).toUpperCase() + unsavedParts.slice(1);

    // Leaving or reloading the page with unsaved work asks first
    useEffect(() => {
        if (!hasUnsavedWork) return;
        const warnBeforeUnload = (e: BeforeUnloadEvent) => {
            e.preventDefault();
            e.returnValue = '';
        };
        window.addEventListener('beforeunload', warnBeforeUnload);
        return () => window.removeEventListener('beforeunload', warnBeforeUnload);
    }, [hasUnsavedWork]);

    const handleSelectExercise = (targetEx: CodingExercise) => {
        let latestList = [...exercises];
        if (editingExercise) {
            const currentSnapshot = getSnapshotOfCurrentExercise();
            if (currentSnapshot) {
                const idx = latestList.findIndex(e => e.id === currentSnapshot.id);
                if (idx >= 0) {
                    latestList[idx] = currentSnapshot;
                } else if (currentSnapshot.id) {
                    latestList.push(currentSnapshot);
                }
                setExercises(latestList);
            }
        }

        const refreshedTarget = latestList.find(e => e.id === targetEx.id) || targetEx;
        setSelectedExerciseId(refreshedTarget.id);
        const copy = JSON.parse(JSON.stringify(refreshedTarget));
        setEditingExercise(copy);
        loadExerciseConstraints(copy);
    };

    // ============ EXERCISE CRUD HANDLERS ============
    const handleCreateNewExercise = () => {
        // Empty statement: the visual editor then offers its statement template
        const comment = commentPrefixFor(lessonLanguage);
        const newEx: CodingExercise = {
            id: newDraftId(),
            lessonId: lessonRecordId || '',
            title: '',
            difficulty: 'EASY',
            problemDescription: '',
            starterCode: `${comment} Viết code của bạn ở đây\n`,
            solutionCode: `${comment} Lời giải tham khảo\n`,
            testCases: [
                { input: '', expectedOutput: '', isHidden: false }
            ]
        };
        const current = getSnapshotOfCurrentExercise();
        setExercises([...exercises.map(e => (current && e.id === current.id ? current : e)), newEx]);
        setEditingExercise(newEx);
        setSelectedExerciseId(newEx.id);
        loadExerciseConstraints(newEx);
    };

    // Save one exercise and its test cases. Sends only new and changed test cases and checks every answer.
    const saveExerciseRecord = async (ex: CodingExercise, deletedIds: string[], lessonKey: string | undefined) => {
        const isEdit = !isDraftId(ex.id);
        const res = await fetch(isEdit ? `${API_BASE_URL}/api/admin/exercises/${ex.id}` : `${API_BASE_URL}/api/admin/exercises`, {
            method: isEdit ? 'PUT' : 'POST',
            headers: getAuthHeaders(),
            body: JSON.stringify({
                title: ex.title,
                difficulty: ex.difficulty,
                problemDescription: ex.problemDescription,
                starterCode: ex.starterCode,
                solutionCode: ex.solutionCode,
                lessonId: lessonKey
            })
        });
        if (!res.ok) {
            return { ok: false as const, error: await describeFailure(res) };
        }
        const savedEx = await res.json().catch(() => ({}));
        const exerciseId: string = isEdit ? ex.id : savedEx.id;

        const failures: string[] = [];
        const failedTestCases: TestCase[] = [];
        const before = serverExercises.find(e => e.id === ex.id);
        const send = async (label: string, url: string, method: string, body?: unknown) => {
            try {
                const r = await fetch(url, { method, headers: getAuthHeaders(), body: body === undefined ? undefined : JSON.stringify(body) });
                if (!r.ok) failures.push(`${label}: ${await describeFailure(r)}`);
                return r.ok;
            } catch {
                failures.push(`${label}: lỗi kết nối`);
                return false;
            }
        };
        for (const [index, tc] of (ex.testCases || []).entries()) {
            const fields = { input: tc.input || '', expectedOutput: tc.expectedOutput || '', isHidden: Boolean(tc.isHidden) };
            if (tc.id) {
                const old = before?.testCases?.find(t => t.id === tc.id);
                const unchanged = old && (old.input || '') === fields.input
                    && (old.expectedOutput || '') === fields.expectedOutput && Boolean(old.isHidden) === fields.isHidden;
                if (unchanged) continue;
                const ok = await send(`Test case ${index + 1}`, `${API_BASE_URL}/api/admin/testcases/${tc.id}`, 'PUT', fields);
                if (!ok) failedTestCases.push(tc);
            } else {
                const ok = await send(`Test case ${index + 1} (mới)`, `${API_BASE_URL}/api/admin/testcases`, 'POST', { exerciseId, ...fields });
                if (!ok) failedTestCases.push(tc);
            }
        }
        // Deleted test cases; any that could not be deleted stay queued for the next save
        const notDeleted: string[] = [];
        for (const tcId of deletedIds) {
            const ok = await send('Xóa test case', `${API_BASE_URL}/api/admin/testcases/${tcId}`, 'DELETE');
            if (!ok) notDeleted.push(tcId);
        }
        return { ok: true as const, exerciseId, failures, failedTestCases, notDeleted };
    };

    // Unsaved exercises with what is still missing in each, the one being edited included
    const collectUnsavedExercises = () => {
        const current = getSnapshotOfCurrentExercise();
        return exercises
            .map(ex => (current && ex.id === current.id ? current : ex))
            .filter(ex => unsavedExerciseIds.has(ex.id))
            .map(ex => ({ ex, problems: exerciseProblems(ex) }));
    };

    // Save the given exercises one by one, then reload the list. Returns false if anything did not go through.
    const saveExercises = async (items: CodingExercise[], lessonKey: string | undefined = lessonRecordId) => {
        const current = getSnapshotOfCurrentExercise();
        const pending: Record<string, TestCase[]> = {};
        const saved: string[] = [];
        const savedDraftIds: string[] = [];
        const messages: string[] = [];
        let notDeleted = deletedTestCaseIds;
        let focusId = current?.id || undefined;
        for (const ex of items) {
            const name = ex.title || 'Bài tập mới';
            let result: Awaited<ReturnType<typeof saveExerciseRecord>>;
            try {
                // Queued deletions are sent once, with the first exercise saved
                result = await saveExerciseRecord(ex, notDeleted, lessonKey);
            } catch {
                messages.push(`"${name}": lỗi kết nối máy chủ`);
                continue;
            }
            if (!result.ok) {
                messages.push(`"${name}": ${result.error}`);
                continue;
            }
            notDeleted = result.notDeleted;
            saved.push(result.exerciseId);
            if (isDraftId(ex.id)) savedDraftIds.push(ex.id);
            if (ex === current || (current && ex.id === current.id)) focusId = result.exerciseId;
            if (result.failedTestCases.length > 0) pending[result.exerciseId] = result.failedTestCases;
            result.failures.forEach(f => messages.push(`"${name}" – ${f}`));
        }
        if (saved.length > 0) await fetchExercises(focusId, pending, notDeleted, saved, lessonKey, savedDraftIds);
        if (messages.length > 0) {
            notify('error', `Một số thay đổi bài tập chưa lưu được:\n${messages.join('\n')}\nCác thay đổi này vẫn được giữ, hãy bấm lưu lại để thử tiếp.`);
            return false;
        }
        return true;
    };

    // "Lưu bài tập & Test Cases": the exercise being edited
    const handleSaveExercise = async () => {
        const snapshot = getSnapshotOfCurrentExercise();
        if (!snapshot) return;
        // The lesson has to exist first: save everything
        if (!lessonRecordId) {
            await handleSaveEverything({ close: false });
            return;
        }
        const problems = exerciseProblems(snapshot);
        if (problems.length > 0) {
            notify('error', `Chưa lưu được bài tập: ${problems.join(', ')}.`, { durationMs: 8000 });
            return;
        }
        setIsSavingExercise(true);
        try {
            const ok = await saveExercises([snapshot]);
            if (ok) notify('success', isDraftId(snapshot.id) ? 'Đã tạo bài tập mới.' : 'Đã lưu bài tập và test case.');
        } finally {
            setIsSavingExercise(false);
        }
    };

    // "Lưu" / "Lưu & đóng" in the top bar: everything that is not saved. A new lesson is created first,
    // because exercises and questions need its id; otherwise exercises go first, then the lesson.
    const handleSaveEverything = async ({ close }: { close: boolean }) => {
        if (isSaving || isSavingExercise) return;
        const unsavedExercises = collectUnsavedExercises();
        const blocked = unsavedExercises.filter(item => item.problems.length > 0);
        if (blocked.length > 0) {
            notify('error', `Chưa lưu được vì bài tập còn thiếu:\n${blocked.map(b => `"${b.ex.title || 'Bài tập mới'}": ${b.problems.join(', ')}`).join('\n')}`, { durationMs: 8000 });
            changeTab('exercises');
            return;
        }
        const isNewLesson = !lessonRecordId;
        const lessonNeedsSave = !isSaved || isNewLesson;
        const hasParts = unsavedExercises.length > 0 || draftQuizzes.length > 0;
        if (!hasParts && !lessonNeedsSave) {
            if (close) onClose();
            else notify('info', 'Không có thay đổi nào cần lưu.');
            return;
        }
        let lessonKey = lessonRecordId;
        if (isNewLesson) {
            // Stay open until the exercises and questions are saved too
            const created = await handleSaveAll({ close: close && !hasParts });
            if (!created) return;
            if (!hasParts) {
                if (!close) notify('success', 'Đã lưu bài học.');
                return;
            }
            if (!created.id) {
                notify('error', 'Đã lưu bài học nhưng máy chủ không trả về mã bài, nên chưa lưu được bài tập và câu hỏi.');
                return;
            }
            lessonKey = created.id;
        }
        let partsOk = true;
        if (hasParts) {
            setIsSavingExercise(true);
            try {
                if (unsavedExercises.length > 0) partsOk = await saveExercises(unsavedExercises.map(item => item.ex), lessonKey);
                if (draftQuizzes.length > 0) partsOk = (await saveDraftQuizzes(lessonKey)) && partsOk;
            } finally {
                setIsSavingExercise(false);
            }
        }
        if (!isNewLesson && lessonNeedsSave) {
            const lessonOk = await handleSaveAll({ close: close && partsOk });
            if (lessonOk && !close) notify('success', hasParts ? 'Đã lưu bài học và các phần liên quan.' : 'Đã lưu bài học.');
        } else if (partsOk) {
            if (close) onClose();
            else notify('success', isNewLesson ? 'Đã tạo bài học cùng bài tập và câu hỏi.' : 'Đã lưu.');
        }
    };

    const handleDeleteExercise = async (id: string) => {
        if (isDraftId(id)) {
            const discard = await confirm({
                title: 'Bỏ bài tập chưa lưu?',
                message: 'Bài tập này chưa được lưu. Bỏ đi thì không lấy lại được.',
                confirmLabel: 'Bỏ bài tập',
                danger: true
            });
            if (!discard) return;
            const rest = exercises.filter(e => e.id !== id);
            const next = rest[0] || null;
            setExercises(rest);
            setSelectedExerciseId(next?.id || '');
            setEditingExercise(next ? JSON.parse(JSON.stringify(next)) : null);
            loadExerciseConstraints(next);
            return;
        }
        const ok = await confirm({
            title: 'Xoá bài tập?',
            message: 'Bài tập, các test case và bài nộp liên quan sẽ bị xoá khỏi hệ thống. Không hoàn tác được.',
            confirmLabel: 'Xoá bài tập',
            danger: true
        });
        if (!ok) return;
        try {
            const res = await fetch(`${API_BASE_URL}/api/admin/exercises/${id}`, {
                method: 'DELETE',
                headers: getAuthHeaders()
            });
            if (res.ok) {
                notify('success', 'Đã xoá bài tập.');
                fetchExercises();
            } else {
                notify('error', `Không xoá được bài tập: ${await describeFailure(res)}`);
            }
        } catch {
            notify('error', 'Lỗi kết nối máy chủ khi xoá bài tập.');
        }
    };

    const handleAddTestCase = () => {
        if (!editingExercise) return;
        setEditingExercise({
            ...editingExercise,
            testCases: [
                ...(editingExercise.testCases || []),
                { input: '', expectedOutput: '', isHidden: false }
            ]
        });
    };

    const handleUpdateTestCase = (index: number, fields: Partial<TestCase>) => {
        if (!editingExercise) return;
        const newTCs = [...(editingExercise.testCases || [])];
        newTCs[index] = { ...newTCs[index], ...fields };
        setEditingExercise({ ...editingExercise, testCases: newTCs });
    };

    const handleDeleteTestCase = (index: number) => {
        if (!editingExercise) return;
        const targetTC = editingExercise.testCases?.[index];
        if (targetTC?.id) {
            setDeletedTestCaseIds(prev => [...prev, targetTC.id!]);
        }
        const newTCs = (editingExercise.testCases || []).filter((_, i) => i !== index);
        setEditingExercise({ ...editingExercise, testCases: newTCs });
    };

    // ============ QUIZ CRUD HANDLERS ============
    // Keyboard shortcuts; the ref always holds this render's handlers
    const shortcutsRef = useRef({ save: () => {}, undo: () => {}, redo: () => {}, canEditContent: false, blocked: false });
    useEffect(() => {
        shortcutsRef.current = {
            save: () => void handleSaveEverything({ close: false }),
            undo: handleUndo,
            redo: handleRedo,
            canEditContent: activeTab === 'content' && !previewMode,
            blocked: Boolean(dialogs.pendingConfirm) || isQuizModalOpen
        };
    });
    useEffect(() => {
        const onKey = (e: KeyboardEvent) => {
            if (!(e.ctrlKey || e.metaKey) || e.altKey) return;
            const current = shortcutsRef.current;
            if (current.blocked) return;
            const key = e.key.toLowerCase();
            if (key === 's') {
                e.preventDefault();
                current.save();
                return;
            }
            // Text boxes keep their own undo; block text, layout and settings use the studio's history
            const target = e.target as HTMLElement | null;
            if (!current.canEditContent || target?.tagName === 'INPUT' || target?.tagName === 'TEXTAREA' || target?.tagName === 'SELECT') return;
            if (key === 'z' && !e.shiftKey) {
                e.preventDefault();
                current.undo();
            } else if (key === 'y' || (key === 'z' && e.shiftKey)) {
                e.preventDefault();
                current.redo();
            }
        };
        window.addEventListener('keydown', onKey);
        return () => window.removeEventListener('keydown', onKey);
    }, []);

    const handleSaveQuiz = async (e?: React.FormEvent) => {
        e?.preventDefault();
        if (!editingQuiz) return;
        const problems = quizProblems(editingQuiz);
        if (problems.length > 0) {
            setQuizModalTab('edit');
            notify('error', `Chưa lưu được câu hỏi: ${problems.join(', ')}.`, { durationMs: 8000 });
            return;
        }
        if (!lessonRecordId) {
            const draft = { ...editingQuiz, id: editingQuiz.id || newDraftId() };
            setDraftQuizzes(prev => (prev.some(q => q.id === draft.id) ? prev.map(q => (q.id === draft.id ? draft : q)) : [...prev, draft]));
            setIsQuizModalOpen(false);
            notify('success', 'Đã thêm câu hỏi. Câu hỏi được lưu khi bạn lưu bài học.');
            return;
        }
        const isEdit = !isDraftId(editingQuiz.id);
        const error = await sendQuiz(editingQuiz, lessonRecordId);
        if (error) {
            notify('error', `Không lưu được câu hỏi: ${error}`);
            return;
        }
        setDraftQuizzes(prev => prev.filter(q => q.id !== editingQuiz.id));
        setIsQuizModalOpen(false);
        notify('success', isEdit ? 'Đã lưu câu hỏi.' : 'Đã thêm câu hỏi.');
        fetchQuizzes();
    };

    // Create or update one question; returns what went wrong, or null
    const sendQuiz = async (quiz: QuizQuestion, lessonKey: string | undefined) => {
        const isEdit = !isDraftId(quiz.id);
        try {
            const res = await fetch(isEdit ? `${API_BASE_URL}/api/admin/quizzes/${quiz.id}` : `${API_BASE_URL}/api/admin/quizzes`, {
                method: isEdit ? 'PUT' : 'POST',
                headers: getAuthHeaders(),
                body: JSON.stringify({ ...quiz, id: isEdit ? quiz.id : undefined, lessonId: lessonKey })
            });
            return res.ok ? null : await describeFailure(res);
        } catch {
            return 'lỗi kết nối máy chủ';
        }
    };

    // Create the questions waiting for the lesson; the ones that fail are kept for the next save
    const saveDraftQuizzes = async (lessonKey: string | undefined) => {
        const created: string[] = [];
        const messages: string[] = [];
        for (const quiz of draftQuizzes) {
            const error = await sendQuiz(quiz, lessonKey);
            if (error) messages.push(`Câu ${quiz.orderIndex}: ${error}`);
            else created.push(quiz.id);
        }
        if (created.length > 0) {
            await fetchQuizzes(lessonKey);
            setDraftQuizzes(prev => prev.filter(q => !created.includes(q.id)));
        }
        if (messages.length > 0) {
            notify('error', `Một số câu hỏi chưa lưu được:\n${messages.join('\n')}\nCác câu này vẫn được giữ, hãy bấm lưu lại để thử tiếp.`);
        }
        return messages.length === 0;
    };

    const handleDeleteQuiz = async (id: string) => {
        const ok = await confirm({
            title: 'Xoá câu hỏi?',
            message: 'Câu hỏi trắc nghiệm này sẽ bị xoá khỏi bài học. Không hoàn tác được.',
            confirmLabel: 'Xoá câu hỏi',
            danger: true
        });
        if (!ok) return;
        if (isDraftId(id)) {
            setDraftQuizzes(prev => prev.filter(q => q.id !== id));
            return;
        }
        try {
            const res = await fetch(`${API_BASE_URL}/api/admin/quizzes/${id}`, {
                method: 'DELETE',
                headers: getAuthHeaders()
            });
            if (res.ok) {
                notify('success', 'Đã xoá câu hỏi.');
                fetchQuizzes();
            } else {
                notify('error', `Không xoá được câu hỏi: ${await describeFailure(res)}`);
            }
        } catch {
            notify('error', 'Lỗi kết nối máy chủ khi xoá câu hỏi.');
        }
    };

    return createPortal(
        <DragDropContext onDragEnd={onDragEnd}>
            <div className={`fixed inset-0 top-0 left-0 w-screen h-screen z-[99999] flex flex-col font-sans select-none overflow-hidden transition-colors ${
                isDarkTheme ? 'dark bg-[#0c0c10] text-white' : 'bg-[#f8fafc] text-slate-900'
            }`}>
                {/* 1. TOP NAVIGATION BAR */}
                <StudioTopBar
                    title={title}
                    setTitle={setTitle}
                    activeTab={activeTab}
                    setActiveTab={changeTab}
                    isSaved={!hasUnsavedWork}
                    unsavedLabel={unsavedParts === 'bài tập' || unsavedParts === 'câu hỏi trắc nghiệm' ? `${unsavedWorkLabel} chưa lưu` : undefined}
                    savedAt={savedAt}
                    isSaving={isSaving || isSavingExercise}
                    isDarkTheme={isDarkTheme}
                    setIsDarkTheme={setIsDarkTheme}
                    historyIndex={historyIndex}
                    historyLength={timeline.entries.length}
                    onUndo={handleUndo}
                    onRedo={handleRedo}
                    previewMode={previewMode}
                    setPreviewMode={setPreviewMode}
                    onSaveAll={handleSaveEverything}
                    onClose={() => void handleRequestClose()}
                    panels={{
                        left: showLibrary,
                        right: showSettings,
                        toggleLeft: () => setShowLibrary(v => !v),
                        toggleRight: () => setShowSettings(v => !v)
                    }}
                />

                {saveError && (
                    <div
                        role="alert"
                        className={`px-6 py-2 flex items-center justify-between gap-3 text-xs font-semibold border-b flex-shrink-0 ${
                            isDarkTheme ? 'bg-rose-950/60 border-rose-900 text-rose-200' : 'bg-rose-50 border-rose-200 text-rose-700'
                        }`}
                    >
                        <span>Lưu thất bại: {saveError}. Nội dung vẫn còn trong trình soạn thảo nhưng chưa được lưu.</span>
                        <button
                            type="button"
                            onClick={() => setSaveError(null)}
                            className="px-2 py-0.5 rounded-[3px] hover:bg-rose-500/10 cursor-pointer"
                        >
                            Ẩn
                        </button>
                    </div>
                )}

                {/* 2a. PREVIEW: the lesson as students see it, from what would be saved now */}
                {activeTab === 'content' && previewMode && (
                    <div className={`flex-1 overflow-y-auto px-6 py-10 flex justify-center select-text ${isDarkTheme ? 'bg-[#0c0c10]' : 'bg-white'}`}>
                        <div className="w-full max-w-[800px] flex flex-col gap-6 text-left">
                            <div className={`text-[11px] font-bold uppercase tracking-wider px-3 py-1.5 rounded-[4px] w-fit ${
                                isDarkTheme ? 'bg-purple-500/15 text-purple-300' : 'bg-purple-50 text-purple-700'
                            }`}>
                                Xem thử: bài học như học viên nhìn thấy (chưa lưu thì học viên chưa thấy)
                            </div>
                            <h1 className={`text-3xl font-extrabold ${isDarkTheme ? 'text-white' : 'text-slate-900'}`}>{title}</h1>
                            <hr className={isDarkTheme ? 'border-white/10' : 'border-slate-200'} />
                            <LessonContentRenderer content={serializeLessonMarkdown(blocks, { prefix: loaded.prefix, suffix: loaded.suffix })} />
                        </div>
                    </div>
                )}

                {/* 2. TAB CONTENT 1: STUDIO VISUAL BLOCK EDITOR */}
                {activeTab === 'content' && !previewMode && (
                    <>
                        <div className="flex-1 flex overflow-hidden">
                            {/* 2.1 LEFT SIDEBAR: THÊM KHỐI */}
                            {showLibrary && (
                                <StudioSidebarPalette
                                    searchBlockQuery={searchBlockQuery}
                                    setSearchBlockQuery={setSearchBlockQuery}
                                    isDarkTheme={isDarkTheme}
                                    onAddBlock={handleAddBlock}
                                />
                            )}

                            {/* 2.2 CENTER CANVAS: SOẠN THẢO TRỰC QUAN */}
                            <StudioCanvas
                                blocks={blocks}
                                selectedBlockId={selectedBlockId}
                                isDarkTheme={isDarkTheme}
                                onSelectBlock={setSelectedBlockId}
                                onDeleteBlock={handleDeleteBlock}
                                onUpdateActiveBlock={handleUpdateActiveBlock}
                                onUpdateBlock={handleUpdateBlock}
                                onInsertBlockAt={handleInsertBlockAt}
                                onAddBlock={handleAddBlock}
                            />

                            {/* 2.3 RIGHT SIDEBAR: CÀI ĐẶT KHỐI */}
                            {showSettings && (
                            <StudioBlockProperties
                                lessonIdCode={lessonIdCode}
                                setLessonIdCode={setLessonIdCode}
                                difficulty={difficulty}
                                setDifficulty={setDifficulty}
                                durationMinutes={durationMinutes}
                                setDurationMinutes={setDurationMinutes}
                                objective={objective}
                                setObjective={setObjective}
                                activeBlock={activeBlock}
                                usedHtmlIds={blocks.filter(b => b.id !== activeBlock?.id && b.htmlId).map(b => b.htmlId as string)}
                                isDarkTheme={isDarkTheme}
                                onUpdateActiveBlock={handleUpdateActiveBlock}
                                onDeleteBlock={handleDeleteBlock}
                            />
                            )}
                        </div>

                        {/* 3. BOTTOM BAR: CẤU TRÚC BÀI HỌC */}
                        <StudioBottomMiniMap
                            blocks={blocks}
                            selectedBlockId={selectedBlockId}
                            isDarkTheme={isDarkTheme}
                            onSelectBlock={handleGoToBlock}
                            onAddBlock={handleAddBlock}
                        />
                    </>
                )}

                {!lessonRecordId && activeTab !== 'content' && !previewMode && (
                    <div className={`px-6 py-2 text-xs font-semibold border-b flex-shrink-0 ${
                        isDarkTheme ? 'bg-amber-500/10 border-amber-500/30 text-amber-200' : 'bg-amber-50 border-amber-200 text-amber-800'
                    }`}>
                        Bài học mới: bài tập và câu hỏi được giữ trong trình soạn thảo, và được lưu cùng bài học khi bạn bấm "Lưu".
                    </div>
                )}

                {activeTab !== 'content' && previewMode && (
                    <div className={`px-6 py-1.5 text-[11px] font-bold uppercase tracking-wider flex-shrink-0 ${
                        isDarkTheme ? 'bg-purple-500/15 text-purple-300' : 'bg-purple-50 text-purple-700'
                    }`}>
                        Xem thử: màn hình học viên nhìn thấy (chưa lưu thì học viên chưa thấy)
                    </div>
                )}

                {activeTab === 'exercises' && previewMode && (
                    <ExercisePreview
                        exercises={exercises.map(ex => (currentExerciseSnapshot && ex.id === currentExerciseSnapshot.id ? currentExerciseSnapshot : ex))
                            .map(ex => ({ ...ex, problemDescription: stripConstraintsComment(ex.problemDescription || '') }))}
                        initialId={selectedExerciseId}
                        language={lessonLanguage}
                        isDarkTheme={isDarkTheme}
                        onBack={() => setPreviewMode(false)}
                    />
                )}

                {activeTab === 'quizzes' && previewMode && (
                    <div className="flex-1 overflow-y-auto bg-bg-primary text-text-primary p-6 select-text">
                        <div className="w-full max-w-4xl mx-auto">
                            <QuizPreview questions={allQuizzes} />
                        </div>
                    </div>
                )}

                {/* 3. TAB CONTENT 2: BÀI TẬP THỰC HÀNH & TEST CASES */}
                {activeTab === 'exercises' && !previewMode && (
                    <div className="flex-1 flex overflow-hidden p-5 gap-5">
                        {/* 3.1 LEFT: LIST OF EXERCISES */}
                        <div className={`w-80 rounded-[5px] border flex flex-col p-3.5 shadow-xs ${
                            isDarkTheme ? 'bg-[#121217] border-white/10' : 'bg-white border-slate-200'
                        }`}>
                            <div className="flex items-center justify-between pb-3 border-b border-slate-200 dark:border-white/10 mb-3">
                                <div>
                                    <h2 className="text-sm font-extrabold text-slate-900 dark:text-white">Danh sách bài tập</h2>
                                    <span className="text-[11px] text-slate-400 font-semibold">{exercisesLoaded ? `${exercises.length} bài tập` : exercisesError ? 'Chưa tải được' : 'Đang tải...'}</span>
                                </div>
                                <button
                                    type="button"
                                    onClick={handleCreateNewExercise}
                                    className="px-3 py-1.5 rounded-[4px] bg-purple-600 hover:bg-purple-700 text-white text-xs font-bold shadow-xs transition-all cursor-pointer flex items-center gap-1"
                                >
                                    <Plus className="w-3.5 h-3.5" />
                                    <span>Thêm mới</span>
                                </button>
                            </div>

                            <div className="flex-1 overflow-y-auto space-y-2 pr-1">
                                {exercisesError && !exercisesLoaded ? (
                                    <div role="alert" className="py-10 px-3 text-center text-xs font-medium space-y-3 text-rose-600 dark:text-rose-300">
                                        <p>Không tải được danh sách bài tập: {exercisesError}</p>
                                        <button
                                            type="button"
                                            onClick={() => fetchExercises()}
                                            className="px-3 py-1.5 rounded-[4px] border border-rose-200 dark:border-rose-500/30 hover:bg-rose-50 dark:hover:bg-rose-500/10 font-bold cursor-pointer"
                                        >
                                            Thử tải lại
                                        </button>
                                    </div>
                                ) : exercises.length === 0 ? (
                                    <div className="py-12 text-center text-slate-400 text-xs font-medium">
                                        {exercisesLoaded ? 'Bài học này chưa có bài tập nào. Hãy bấm "+ Thêm mới" để tạo.' : 'Đang tải bài tập...'}
                                    </div>
                                ) : (
                                    <>
                                        {exercises.map(ex => (editingExercise?.id === ex.id ? editingExercise : ex)).map((ex) => (
                                            <div
                                                key={ex.id}
                                                onClick={() => handleSelectExercise(ex)}
                                                className={`p-3 rounded-[5px] border cursor-pointer transition-all ${
                                                    selectedExerciseId === ex.id
                                                        ? 'border-purple-500 bg-purple-50/60 dark:bg-purple-950/40 text-purple-900 dark:text-purple-200 shadow-xs'
                                                        : 'border-slate-200 dark:border-white/5 hover:border-slate-300 dark:hover:border-white/10 hover:bg-slate-50 dark:hover:bg-white/5'
                                                }`}
                                            >
                                                <div className="flex items-center justify-between mb-1">
                                                    <span className="font-bold text-xs truncate max-w-[170px]" title={ex.title}>{ex.title || 'Bài tập chưa đặt tên'}</span>
                                                    <span className={`text-[10px] font-bold px-2 py-0.5 rounded-[4px] border ${EXERCISE_DIFFICULTY_STYLE[normalizeDifficulty(ex.difficulty)]}`}>
                                                        {DIFFICULTY_LABELS[normalizeDifficulty(ex.difficulty)]}
                                                    </span>
                                                </div>
                                                <div className="text-[11px] text-slate-400 flex items-center justify-between gap-2">
                                                    <span>{ex.testCases?.length || 0} test case</span>
                                                    {unsavedExerciseIds.has(ex.id) && (
                                                        <span className="font-bold text-amber-600">• Chưa lưu</span>
                                                    )}
                                                </div>
                                            </div>
                                        ))}
                                    </>
                                )}
                            </div>
                        </div>

                        {/* 3.2 RIGHT: EXERCISE & TESTCASES EDITOR FORM */}
                        <div className={`flex-1 rounded-[5px] border flex flex-col p-5 shadow-xs overflow-y-auto ${
                            isDarkTheme ? 'bg-[#121217] border-white/10' : 'bg-white border-slate-200'
                        }`}>
                            {editingExercise ? (
                                <div className="space-y-5 w-full">
                                    {/* Header & Save Action */}
                                    <div className="flex items-center justify-between pb-3 border-b border-slate-200 dark:border-white/10">
                                        <div>
                                            <h2 className="text-base font-extrabold text-slate-900 dark:text-white">
                                                {isDraftId(editingExercise.id) ? 'Tạo bài tập thực hành mới' : `Chỉnh sửa: ${editingExercise.title}`}
                                            </h2>
                                            <p className="text-xs text-slate-400 mt-0.5">Biên soạn yêu cầu, code mẫu và các test cases chấm điểm tự động</p>
                                        </div>

                                        <div className="flex items-center gap-2">
                                            <button
                                                type="button"
                                                onClick={() => handleDeleteExercise(editingExercise.id)}
                                                className="px-3 py-1.5 rounded-[4px] text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-500/10 text-xs font-bold transition-all cursor-pointer flex items-center gap-1"
                                            >
                                                <Trash2 className="w-3.5 h-3.5" />
                                                <span>{isDraftId(editingExercise.id) ? 'Bỏ bài tập' : 'Xóa bài tập'}</span>
                                            </button>
                                            <button
                                                type="button"
                                                onClick={handleSaveExercise}
                                                disabled={isSavingExercise}
                                                className="px-4 py-2 rounded-[4px] bg-purple-600 hover:bg-purple-700 text-white text-xs font-bold shadow-md shadow-purple-500/20 transition-all cursor-pointer disabled:opacity-50 flex items-center gap-1.5"
                                            >
                                                <Save className="w-3.5 h-3.5" />
                                                <span>{isSavingExercise ? 'Đang lưu...' : lessonRecordId ? 'Lưu bài tập & Test Cases' : 'Lưu bài học & bài tập'}</span>
                                            </button>
                                        </div>
                                    </div>

                                    {/* Form Fields */}
                                    <div className="grid grid-cols-1 md:grid-cols-3 gap-3.5">
                                        <div className="md:col-span-2">
                                            <label className="block text-xs font-bold text-slate-700 dark:text-slate-200 mb-1">
                                                Tiêu đề bài tập
                                            </label>
                                            <input
                                                type="text"
                                                value={editingExercise.title}
                                                onChange={(e) => setEditingExercise({ ...editingExercise, title: e.target.value })}
                                                placeholder="VD: Tính tổng 2 số nguyên, Tìm số lớn nhất..."
                                                className="w-full px-3 py-1.5 text-xs font-semibold rounded-[4px] border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-bg-tertiary text-slate-900 dark:text-white focus:outline-none focus:border-purple-500"
                                            />
                                        </div>

                                        <div>
                                            <label className="block text-xs font-bold text-slate-700 dark:text-slate-200 mb-1">
                                                Mức độ khó
                                            </label>
                                            <select
                                                value={normalizeDifficulty(editingExercise.difficulty)}
                                                onChange={(e) => setEditingExercise({ ...editingExercise, difficulty: e.target.value })}
                                                className="w-full px-3 py-1.5 text-xs font-semibold rounded-[4px] border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-bg-tertiary text-slate-900 dark:text-white focus:outline-none focus:border-purple-500"
                                            >
                                                <option value="EASY">Dễ</option>
                                                <option value="MEDIUM">Trung bình</option>
                                                <option value="HARD">Khó</option>
                                            </select>
                                        </div>
                                    </div>

                                    {/* Problem Description with Visual / Live Preview Support */}
                                    <div>
                                        <div className="flex items-center justify-between mb-1.5">
                                            <label className="block text-xs font-bold text-slate-700 dark:text-slate-200">
                                                Mô tả đề bài / Yêu cầu &amp; Bảng dữ liệu
                                            </label>

                                            {/* Editing mode: visual blocks (default), raw markdown, or the student view */}
                                            <div className="flex items-center gap-1 bg-slate-100 dark:bg-white/5 p-0.5 rounded-[4px] border border-slate-200 dark:border-white/10">
                                                {([
                                                    { mode: 'visual', label: 'Soạn trực quan', icon: <PenLine className="w-3 h-3" /> },
                                                    { mode: 'markdown', label: 'Markdown (nâng cao)', icon: <Columns2 className="w-3 h-3" /> },
                                                    { mode: 'preview', label: 'Xem trước', icon: <Eye className="w-3 h-3" /> }
                                                ] as const).map(opt => (
                                                    <button
                                                        key={opt.mode}
                                                        type="button"
                                                        onClick={() => setExerciseDescriptionViewMode(opt.mode)}
                                                        className={`px-2 py-0.5 text-[11px] font-bold rounded-[3px] transition-all cursor-pointer flex items-center gap-1 ${
                                                            exerciseDescriptionViewMode === opt.mode
                                                                ? 'bg-purple-600 text-white shadow-xs'
                                                                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900'
                                                        }`}
                                                    >
                                                        {opt.icon}
                                                        <span>{opt.label}</span>
                                                    </button>
                                                ))}
                                            </div>
                                        </div>

                                        {exerciseDescriptionViewMode === 'visual' && (
                                            <ExerciseDescriptionEditor
                                                key={selectedExerciseId}
                                                value={stripConstraintsComment(editingExercise.problemDescription || '')}
                                                onChange={(markdown) => setEditingExercise(prev => (prev ? { ...prev, problemDescription: markdown } : prev))}
                                                isDarkTheme={isDarkTheme}
                                            />
                                        )}

                                        {exerciseDescriptionViewMode === 'markdown' && (
                                            <>
                                                {/* Quick Insert Toolbar */}
                                                <QuickInsertToolbar
                                                    isDarkTheme={isDarkTheme}
                                                    language={lessonLanguage}
                                                    onInsert={(txt) => {
                                                        const current = editingExercise.problemDescription || '';
                                                        setEditingExercise({ ...editingExercise, problemDescription: current + txt });
                                                    }}
                                                />

                                                <div className="grid gap-3 grid-cols-1 md:grid-cols-2">
                                                    <textarea
                                                        value={editingExercise.problemDescription}
                                                        onChange={(e) => setEditingExercise({ ...editingExercise, problemDescription: e.target.value })}
                                                        rows={12}
                                                        placeholder="Nhập chi tiết yêu cầu bài toán, markdown table, input/output..."
                                                        className="w-full p-3 text-xs rounded-[4px] border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-bg-tertiary text-slate-900 dark:text-white font-mono focus:outline-none focus:border-purple-500 leading-relaxed"
                                                    />
                                                    <div className="p-3.5 rounded-[4px] border border-slate-200 dark:border-white/10 bg-white dark:bg-[#121217] overflow-y-auto max-h-[300px] shadow-xs">
                                                        <span className="text-[10px] font-extrabold uppercase text-purple-600 dark:text-purple-400 tracking-wider flex items-center gap-1 mb-2">
                                                            <Eye className="w-3 h-3" />
                                                            <span>Xem trước hiển thị phía học sinh:</span>
                                                        </span>
                                                        <LiveMarkdownViewer
                                                            content={stripConstraintsComment(editingExercise.problemDescription || '')}
                                                            isDarkTheme={isDarkTheme}
                                                        />
                                                    </div>
                                                </div>
                                            </>
                                        )}

                                        {exerciseDescriptionViewMode === 'preview' && (
                                            <div className="p-4 rounded-[4px] border border-slate-200 dark:border-white/10 bg-white dark:bg-[#121217] shadow-xs">
                                                <span className="text-[10px] font-extrabold uppercase text-purple-600 dark:text-purple-400 tracking-wider flex items-center gap-1 mb-2">
                                                    <Eye className="w-3 h-3" />
                                                    <span>Xem trước hiển thị phía học sinh:</span>
                                                </span>
                                                <LiveMarkdownViewer
                                                    content={stripConstraintsComment(editingExercise.problemDescription || '')}
                                                    isDarkTheme={isDarkTheme}
                                                />
                                            </div>
                                        )}
                                    </div>

                                    {/* Code Editors */}
                                    <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
                                        <div>
                                            <label className="block text-xs font-bold text-slate-700 dark:text-slate-200 mb-1">
                                                Code khởi tạo (Starter Code)
                                            </label>
                                            <textarea
                                                value={editingExercise.starterCode}
                                                onChange={(e) => setEditingExercise({ ...editingExercise, starterCode: e.target.value })}
                                                rows={6}
                                                className="w-full p-3 text-xs rounded-[4px] border border-slate-200 dark:border-white/10 bg-[#12131a] text-[#00ff88] font-mono focus:outline-none focus:border-purple-500"
                                            />
                                        </div>

                                        <div>
                                            <label className="block text-xs font-bold text-slate-700 dark:text-slate-200 mb-1">
                                                Code giải mẫu (Solution Reference)
                                            </label>
                                            <textarea
                                                value={editingExercise.solutionCode}
                                                onChange={(e) => setEditingExercise({ ...editingExercise, solutionCode: e.target.value })}
                                                rows={6}
                                                className="w-full p-3 text-xs rounded-[4px] border border-slate-200 dark:border-white/10 bg-[#12131a] text-[#60a5fa] font-mono focus:outline-none focus:border-purple-500"
                                            />
                                        </div>
                                    </div>

                                    {/* 3.2b KỸ NĂNG ĐƯỢC CHẤM (spec chấm kỹ năng pha C, C2) */}
                                    <ExerciseSkillPanel key={editingExercise.id} exerciseId={editingExercise.id} isDraft={isDraftId(editingExercise.id)} language={lessonLanguage} />

                                    {/* 3.3 CODE CONSTRAINTS & RULES CONFIGURATION */}
                                    <div className="p-4 rounded-[5px] border border-purple-200/80 dark:border-purple-900/40 bg-purple-50/20 dark:bg-purple-950/10 space-y-3.5 shadow-xs">
                                        <div className="flex items-center justify-between pb-2 border-b border-purple-200/60 dark:border-purple-900/30">
                                            <div className="flex items-center gap-2">
                                                <Shield className="w-4 h-4 text-purple-600 dark:text-purple-400" />
                                                <h3 className="text-xs font-extrabold text-slate-900 dark:text-white uppercase tracking-wider">
                                                    Ràng buộc cú pháp &amp; Quy tắc chấm mã nguồn
                                                </h3>
                                            </div>
                                            <span className="text-[10px] font-semibold text-purple-700 dark:text-purple-300 bg-purple-100 dark:bg-purple-900/50 px-2 py-0.5 rounded-[4px]">
                                                Tự động kiểm tra trước khi chạy Test Cases
                                            </span>
                                        </div>

                                        {/* Rule 1: Require Comment */}
                                        <div className="flex items-center gap-2">
                                            <label className="flex items-center gap-2 text-xs font-bold text-slate-800 dark:text-slate-200 cursor-pointer select-none">
                                                <input
                                                    type="checkbox"
                                                    checked={requireComment}
                                                    onChange={(e) => setRequireComment(e.target.checked)}
                                                    className="w-4 h-4 rounded text-purple-600 focus:ring-0 cursor-pointer"
                                                />
                                                <span>Bắt buộc học viên phải viết chú thích (Comment có dấu <code>#</code>)</span>
                                            </label>
                                        </div>

                                        {/* Rule 2 & 3: Required & Forbidden Keywords */}
                                        <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5 pt-1">
                                            <div>
                                                <label className="flex items-center gap-1.5 text-[11px] font-bold text-slate-700 dark:text-slate-300 mb-1">
                                                    <Search className="w-3.5 h-3.5 text-purple-600 dark:text-purple-400" />
                                                    <span>Từ khóa / Cú pháp bắt buộc (Cách nhau bằng dấu phẩy)</span>
                                                </label>
                                                <input
                                                    type="text"
                                                    value={requiredKeywords}
                                                    onChange={(e) => setRequiredKeywords(e.target.value)}
                                                    placeholder="VD: def, course_title, for, while, print"
                                                    className="w-full px-3 py-1.5 text-xs rounded-[4px] border border-slate-200 dark:border-white/10 bg-white dark:bg-[#12131a] text-slate-900 dark:text-white focus:outline-none focus:border-purple-500 font-mono"
                                                />
                                                <span className="text-[10px] text-slate-400 mt-0.5 block">Học viên bắt buộc phải dùng các từ khóa này trong code</span>
                                            </div>

                                            <div>
                                                <label className="flex items-center gap-1.5 text-[11px] font-bold text-slate-700 dark:text-slate-300 mb-1">
                                                    <Ban className="w-3.5 h-3.5 text-rose-500" />
                                                    <span>Từ khóa / Hàm cấm sử dụng (Cách nhau bằng dấu phẩy)</span>
                                                </label>
                                                <input
                                                    type="text"
                                                    value={forbiddenKeywords}
                                                    onChange={(e) => setForbiddenKeywords(e.target.value)}
                                                    placeholder="VD: sum, sort, sorted, eval, exec"
                                                    className="w-full px-3 py-1.5 text-xs rounded-[4px] border border-slate-200 dark:border-white/10 bg-white dark:bg-[#12131a] text-slate-900 dark:text-white focus:outline-none focus:border-purple-500 font-mono"
                                                />
                                                <span className="text-[10px] text-slate-400 mt-0.5 block">Chặn học viên dùng hàm tắt/mẹo để bắt tự viết thuật toán</span>
                                            </div>
                                        </div>

                                        {/* Rule 4: Custom Error Message */}
                                        <div>
                                            <label className="flex items-center gap-1.5 text-[11px] font-bold text-slate-700 dark:text-slate-300 mb-1">
                                                <MessageSquare className="w-3.5 h-3.5 text-slate-500" />
                                                <span>Lời nhắc lỗi tùy chỉnh khi vi phạm quy tắc (Tùy chọn)</span>
                                            </label>
                                            <input
                                                type="text"
                                                value={customErrorMessage}
                                                onChange={(e) => setCustomErrorMessage(e.target.value)}
                                                placeholder="VD: Đề bài yêu cầu bạn phải viết chú thích # và tự cài đặt thuật toán tính tổng..."
                                                className="w-full px-3 py-1.5 text-xs rounded-[4px] border border-slate-200 dark:border-white/10 bg-white dark:bg-[#12131a] text-slate-900 dark:text-white focus:outline-none focus:border-purple-500"
                                            />
                                        </div>
                                    </div>

                                    {/* TEST CASES SECTION */}
                                    <div className="space-y-3 pt-2">
                                        <div className="flex items-center justify-between">
                                            <div>
                                                <h3 className="text-xs font-extrabold text-slate-900 dark:text-white uppercase tracking-wider">
                                                    Danh sách Test Cases ({editingExercise.testCases?.length || 0})
                                                </h3>
                                                <span className="text-[11px] text-slate-400">Dùng để chấm điểm tự động khi học viên nhấn "Chạy code" hoặc "Nộp bài"</span>
                                            </div>
                                            <button
                                                type="button"
                                                onClick={handleAddTestCase}
                                                className="px-3 py-1.5 rounded-[4px] border border-purple-200 dark:border-purple-800 bg-purple-50 dark:bg-purple-950/40 text-purple-700 dark:text-purple-300 text-xs font-bold hover:bg-purple-100 transition-all cursor-pointer flex items-center gap-1"
                                            >
                                                <Plus className="w-3.5 h-3.5" />
                                                <span>Thêm Test Case</span>
                                            </button>
                                        </div>

                                        <div className="space-y-2.5">
                                            {editingExercise.testCases?.map((tc, idx) => (
                                                <div
                                                    key={idx}
                                                    className="p-3.5 rounded-[5px] border border-slate-200 dark:border-white/10 bg-slate-50/70 dark:bg-bg-tertiary space-y-2.5 shadow-xs"
                                                >
                                                    <div className="flex items-center justify-between">
                                                        <span className="text-xs font-bold text-purple-600 dark:text-purple-400">
                                                            Test Case #{idx + 1}
                                                        </span>
                                                        <div className="flex items-center gap-3">
                                                            <label className="flex items-center gap-1.5 text-xs font-medium text-slate-600 dark:text-slate-300 cursor-pointer">
                                                                <input
                                                                    type="checkbox"
                                                                    checked={tc.isHidden}
                                                                    onChange={(e) => handleUpdateTestCase(idx, { isHidden: e.target.checked })}
                                                                    className="rounded text-purple-600 focus:ring-0 cursor-pointer"
                                                                />
                                                                <span>Test ẩn (Ẩn input/output với học viên)</span>
                                                            </label>

                                                            <button
                                                                type="button"
                                                                onClick={() => handleDeleteTestCase(idx)}
                                                                className="text-xs text-rose-500 hover:text-rose-700 font-bold cursor-pointer flex items-center gap-0.5"
                                                            >
                                                                <Trash2 className="w-3 h-3" />
                                                                <span>Xóa</span>
                                                            </button>
                                                        </div>
                                                    </div>

                                                    <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
                                                        <div>
                                                            <span className="block text-[11px] font-bold text-slate-500 mb-1">
                                                                Đầu vào (Input / Stdin):
                                                            </span>
                                                            <textarea
                                                                value={tc.input}
                                                                onChange={(e) => handleUpdateTestCase(idx, { input: e.target.value })}
                                                                rows={2}
                                                                placeholder="<Không có input nếu bài không cần input>"
                                                                className="w-full p-2 text-xs font-mono rounded-[4px] border border-slate-200 dark:border-white/10 bg-white dark:bg-[#12131a] text-slate-800 dark:text-white focus:outline-none focus:border-purple-500"
                                                            />
                                                        </div>

                                                        <div>
                                                            <span className="block text-[11px] font-bold text-slate-500 mb-1">
                                                                Kết quả mong đợi (Expected Output):
                                                            </span>
                                                            <textarea
                                                                value={tc.expectedOutput}
                                                                onChange={(e) => handleUpdateTestCase(idx, { expectedOutput: e.target.value })}
                                                                rows={2}
                                                                placeholder="Kết quả in ra màn hình..."
                                                                className="w-full p-2 text-xs font-mono rounded-[4px] border border-slate-200 dark:border-white/10 bg-white dark:bg-[#12131a] text-slate-800 dark:text-white focus:outline-none focus:border-purple-500"
                                                            />
                                                        </div>
                                                    </div>
                                                    <TestCaseSkillPicker testCaseId={tc.id} data={testCaseSkills} />
                                                </div>
                                            ))}
                                        </div>
                                    </div>
                                </div>
                            ) : (
                                <div className="h-full flex flex-col items-center justify-center text-center py-20 text-slate-400 space-y-3">
                                    <Laptop className="w-10 h-10 text-slate-300 dark:text-slate-600" />
                                    <span className="text-xs font-semibold">Chọn một bài tập từ danh sách bên trái hoặc tạo bài tập mới để chỉnh sửa</span>
                                </div>
                            )}
                        </div>
                    </div>
                )}

                {/* 4. TAB CONTENT 3: TRẮC NGHIỆM (QUIZZES) */}
                {activeTab === 'quizzes' && !previewMode && (
                    <div className="flex-1 overflow-y-auto p-5 w-full space-y-3.5">
                        <div className="flex items-center justify-between pb-3 border-b border-slate-200 dark:border-white/10">
                            <div>
                                <h2 className="text-base font-extrabold text-slate-900 dark:text-white">Câu hỏi trắc nghiệm</h2>
                                <span className="text-xs text-slate-400">{allQuizzes.length} câu hỏi thuộc bài học này</span>
                            </div>

                            <button
                                type="button"
                                onClick={() => {
                                    setEditingQuiz({
                                        id: '',
                                        lessonId: lessonRecordId || '',
                                        question: '',
                                        explanation: '',
                                        level: 'EASY',
                                        orderIndex: Math.max(0, ...allQuizzes.map(q => q.orderIndex || 0)) + 1,
                                        options: ['A', 'B', 'C', 'D'].map(key => ({ key, text: '', isCorrect: false }))
                                    });
                                    setQuizModalTab('edit');
                                    setIsQuizModalOpen(true);
                                }}
                                className="px-3.5 py-1.5 rounded-[4px] bg-purple-600 hover:bg-purple-700 text-white text-xs font-bold shadow-xs transition-all cursor-pointer flex items-center gap-1"
                            >
                                <Plus className="w-3.5 h-3.5" />
                                <span>Thêm câu hỏi</span>
                            </button>
                        </div>

                        {allQuizzes.length === 0 ? (
                            <div className="py-16 text-center text-slate-400 text-xs font-medium bg-white dark:bg-bg-secondary rounded-[5px] border border-slate-200 dark:border-white/10">
                                Bài học này chưa có câu hỏi trắc nghiệm nào. Hãy bấm "+ Thêm câu hỏi" để tạo.
                            </div>
                        ) : (
                            allQuizzes.map((q, idx) => (
                                <div
                                    key={q.id}
                                    className={`p-4 rounded-[5px] border shadow-xs space-y-3 ${
                                        isDarkTheme ? 'bg-[#121217] border-white/10' : 'bg-white border-slate-200'
                                    }`}
                                >
                                    {/* Question Card Header */}
                                    <div className="flex justify-between items-start gap-4">
                                        <div className="flex-1">
                                            <span className="text-xs font-extrabold text-purple-600 dark:text-purple-400 mr-2">
                                                Câu {q.orderIndex || idx + 1}:
                                            </span>
                                            {isDraftId(q.id) && <span className="text-[11px] font-bold text-amber-600">• Chưa lưu</span>}
                                            {/* Rich Render Question with Markdown & Tables */}
                                            <div className="mt-1">
                                                <LiveMarkdownViewer
                                                    content={q.question}
                                                    isDarkTheme={isDarkTheme}
                                                />
                                            </div>
                                        </div>
                                        <div className="flex items-center gap-2">
                                            <button
                                                type="button"
                                                onClick={() => {
                                                    // Edit a copy, so "Hủy" leaves the question as it was
                                                    setEditingQuiz(JSON.parse(JSON.stringify(q)));
                                                    setQuizModalTab('edit');
                                                    setIsQuizModalOpen(true);
                                                }}
                                                className="text-xs font-semibold px-2.5 py-1 rounded-[4px] border border-slate-200 dark:border-white/10 hover:bg-slate-50 dark:hover:bg-white/5 cursor-pointer flex items-center gap-1"
                                            >
                                                <Edit3 className="w-3 h-3" />
                                                <span>Sửa</span>
                                            </button>
                                            <button
                                                type="button"
                                                onClick={() => handleDeleteQuiz(q.id)}
                                                className="text-xs font-semibold px-2.5 py-1 rounded-[4px] text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-500/10 cursor-pointer flex items-center gap-1"
                                            >
                                                <Trash2 className="w-3 h-3" />
                                                <span>Xóa</span>
                                            </button>
                                        </div>
                                    </div>

                                    {/* Options Grid */}
                                    <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                                        {q.options?.map((opt) => (
                                            <div
                                                key={opt.key}
                                                className={`p-2.5 rounded-[4px] border text-xs flex items-center gap-2 ${
                                                    opt.isCorrect
                                                        ? 'bg-emerald-50 dark:bg-emerald-950/40 border-emerald-200 dark:border-emerald-800/40 text-emerald-800 dark:text-emerald-300 font-bold'
                                                        : 'bg-slate-50/70 dark:bg-bg-tertiary border-slate-200 dark:border-white/10 text-slate-600 dark:text-slate-400'
                                                }`}
                                            >
                                                <span className={`w-5 h-5 rounded-[3px] flex items-center justify-center border font-bold text-[11px] ${
                                                    opt.isCorrect
                                                        ? 'bg-emerald-600 text-white border-emerald-700'
                                                        : 'bg-slate-200 dark:bg-white/10 text-slate-700 dark:text-slate-300 border-slate-300'
                                                }`}>
                                                    {opt.key}
                                                </span>
                                                <div className="flex-1 min-w-0">
                                                    <LiveMarkdownViewer content={opt.text} isDarkTheme={isDarkTheme} />
                                                </div>
                                                {opt.isCorrect && (
                                                    <span className="text-[10px] uppercase font-bold text-emerald-600 flex items-center gap-0.5">
                                                        <Check className="w-3 h-3" />
                                                        <span>Đáp án đúng</span>
                                                    </span>
                                                )}
                                            </div>
                                        ))}
                                    </div>

                                    {q.explanation && (
                                        <div className="p-2.5 bg-slate-50 dark:bg-bg-tertiary rounded-[4px] border border-slate-200 dark:border-white/10 text-xs text-slate-600 dark:text-slate-400 flex items-start gap-1.5">
                                            <Lightbulb className="w-4 h-4 text-amber-500 shrink-0 mt-0.5" />
                                            <div>
                                                <span className="font-bold text-slate-800 dark:text-slate-200">Giải thích:</span>
                                                <LiveMarkdownViewer content={q.explanation} isDarkTheme={isDarkTheme} />
                                            </div>
                                        </div>
                                    )}
                                </div>
                            ))
                        )}
                    </div>
                )}

                {/* MODAL EDIT & LIVE PREVIEW QUIZ */}
                {isQuizModalOpen && editingQuiz && (
                    <div className="fixed inset-0 bg-black/60 backdrop-blur-sm z-[100000] flex items-center justify-center p-4">
                        <div className={`w-full max-w-3xl rounded-[5px] border p-5 shadow-2xl space-y-3.5 max-h-[90vh] flex flex-col overflow-hidden ${
                            isDarkTheme ? 'bg-[#181820] border-white/10 text-white' : 'bg-white border-slate-200 text-slate-900'
                        }`}>
                            <div className="flex items-center justify-between pb-2 border-b border-slate-200 dark:border-white/10">
                                <h3 className="text-sm font-bold">
                                    {editingQuiz.id ? 'Chỉnh sửa câu hỏi trắc nghiệm' : 'Thêm câu hỏi trắc nghiệm mới'}
                                </h3>

                                {/* Tab Toggle in Modal */}
                                <div className="flex items-center gap-1 bg-slate-100 dark:bg-white/5 p-0.5 rounded-[4px] border border-slate-200 dark:border-white/10">
                                    <button
                                        type="button"
                                        onClick={() => setQuizModalTab('edit')}
                                        className={`px-3 py-1 text-xs font-bold rounded-[3px] transition-all cursor-pointer flex items-center gap-1.5 ${
                                            quizModalTab === 'edit'
                                                ? 'bg-purple-600 text-white shadow-xs'
                                                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900'
                                        }`}
                                    >
                                        <PenLine className="w-3.5 h-3.5" />
                                        <span>Soạn câu hỏi &amp; Đáp án</span>
                                    </button>
                                    <button
                                        type="button"
                                        onClick={() => setQuizModalTab('preview')}
                                        className={`px-3 py-1 text-xs font-bold rounded-[3px] transition-all cursor-pointer flex items-center gap-1.5 ${
                                            quizModalTab === 'preview'
                                                ? 'bg-purple-600 text-white shadow-xs'
                                                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900'
                                        }`}
                                    >
                                        <Eye className="w-3.5 h-3.5" />
                                        <span>Xem trước giao diện học viên</span>
                                    </button>
                                </div>
                            </div>

                            {/* Modal Body */}
                            <div className="flex-1 overflow-y-auto pr-1">
                                {quizModalTab === 'edit' ? (
                                    <form id="quiz-edit-form" onSubmit={handleSaveQuiz} className="space-y-3.5 text-xs">
                                        <div>
                                            <label className="block font-bold mb-1">
                                                Nội dung câu hỏi (Hỗ trợ Bảng dữ liệu Markdown, Khối code SQL, In đậm...)
                                            </label>

                                            {/* Quick Insert Toolbar */}
                                            <QuickInsertToolbar
                                                isDarkTheme={isDarkTheme}
                                                language={lessonLanguage}
                                                onInsert={(txt) => {
                                                    setEditingQuiz({
                                                        ...editingQuiz,
                                                        question: (editingQuiz.question || '') + txt
                                                    });
                                                }}
                                            />

                                            <textarea
                                                value={editingQuiz.question}
                                                onChange={(e) => setEditingQuiz({ ...editingQuiz, question: e.target.value })}
                                                rows={5}
                                                placeholder="Nhập câu hỏi, chèn bảng Markdown hoặc code SQL..."
                                                className="w-full p-2.5 rounded-[4px] border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-bg-tertiary font-mono focus:outline-none focus:border-purple-500 leading-relaxed"
                                            />
                                        </div>

                                        <div className="space-y-2">
                                            <label className="block font-bold">
                                                Các lựa chọn đáp án (Tích chọn 1 đáp án đúng):
                                            </label>
                                            {editingQuiz.options?.map((opt, idx) => (
                                                <div key={opt.key} className="flex items-center gap-2">
                                                    <span className="w-6 font-bold text-center">{opt.key}.</span>
                                                    <input
                                                        type="text"
                                                        value={opt.text}
                                                        onChange={(e) => {
                                                            const newOpts = editingQuiz.options.map((o, i) => (i === idx ? { ...o, text: e.target.value } : o));
                                                            setEditingQuiz({ ...editingQuiz, options: newOpts });
                                                        }}
                                                        placeholder={`Nội dung đáp án ${opt.key}...`}
                                                        className="flex-1 px-2.5 py-1.5 rounded-[4px] border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-bg-tertiary"
                                                    />
                                                    <label className="flex items-center gap-1 cursor-pointer font-bold">
                                                        <input
                                                            type="radio"
                                                            name="correctOption"
                                                            checked={opt.isCorrect}
                                                            onChange={() => {
                                                                const newOpts = editingQuiz.options.map((o, i) => ({
                                                                    ...o,
                                                                    isCorrect: i === idx
                                                                }));
                                                                setEditingQuiz({ ...editingQuiz, options: newOpts });
                                                            }}
                                                            className="text-purple-600 focus:ring-0 cursor-pointer"
                                                        />
                                                        <span className={opt.isCorrect ? 'text-emerald-600' : ''}>Đúng</span>
                                                    </label>
                                                </div>
                                            ))}
                                        </div>

                                        <div>
                                            <label className="block font-bold mb-1">Giải thích chi tiết đáp án đúng</label>
                                            <textarea
                                                value={editingQuiz.explanation}
                                                onChange={(e) => setEditingQuiz({ ...editingQuiz, explanation: e.target.value })}
                                                rows={2}
                                                placeholder="Giải thích vì sao đáp án này đúng để hỗ trợ học viên khi làm bài..."
                                                className="w-full p-2.5 rounded-[4px] border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-bg-tertiary font-sans focus:outline-none focus:border-purple-500"
                                            />
                                        </div>
                                    </form>
                                ) : (
                                    <div className="p-1 select-text">
                                        <QuizPreview questions={[editingQuiz]} />
                                    </div>
                                )}
                            </div>

                            {/* Modal Footer */}
                            <div className="flex justify-end gap-2 pt-2 border-t border-slate-200 dark:border-white/10">
                                <button
                                    type="button"
                                    onClick={() => setIsQuizModalOpen(false)}
                                    className="px-3.5 py-1.5 rounded-[4px] border border-slate-200 dark:border-white/10 hover:bg-slate-50 cursor-pointer text-xs font-semibold"
                                >
                                    Hủy
                                </button>
                                <button
                                    type="button"
                                    onClick={() => void handleSaveQuiz()}
                                    className="px-4 py-1.5 rounded-[4px] bg-purple-600 hover:bg-purple-700 text-white font-bold cursor-pointer text-xs shadow-md shadow-purple-500/20 flex items-center gap-1.5"
                                >
                                    <CheckCircle2 className="w-3.5 h-3.5" />
                                    <span>{lessonRecordId ? 'Lưu câu hỏi trắc nghiệm' : 'Thêm vào bài học'}</span>
                                </button>
                            </div>
                        </div>
                    </div>
                )}

                <StudioDialogLayer dialogs={dialogs} isDarkTheme={isDarkTheme} />
            </div>
        </DragDropContext>,
        document.body
    );
};
