import React, { useState } from 'react';
import { PanelGroup, Panel, PanelResizeHandle } from 'react-resizable-panels';
import { ProblemDescriptionPanel } from '../../../../practice/components/practice/ProblemDescriptionPanel';
import { CodeEditorPanel } from '../../../../practice/components/practice/CodeEditorPanel';
import { TerminalPanel } from '../../../../practice/components/practice/TerminalPanel';

interface PreviewExercise {
    id: string;
    title: string;
    difficulty: string;
    problemDescription: string;
    starterCode: string;
    testCases: { input: string; expectedOutput: string; isHidden: boolean }[];
}

interface ExercisePreviewProps {
    exercises: PreviewExercise[];
    initialId?: string;
    /** Language of the lesson's code blocks (Python, SQL, C++...) */
    language: string;
    isDarkTheme: boolean;
    onBack: () => void;
}

const fence = (text: string) => '```text\n' + text.replace(/\r\n/g, '\n').replace(/\n+$/, '') + '\n```';

// What the server sends to students: no hidden test cases, and an example taken from the first
// visible one when the statement has none (backend: learnerStatement)
const asStudentSees = (ex: PreviewExercise) => {
    const visible = (ex.testCases || []).filter(tc => !tc.isHidden);
    let statement = ex.problemDescription || '';
    const sample = visible.find(tc => (tc.expectedOutput || '').trim() && !tc.input.includes('"__pythonFileCase"'));
    if (sample && !/###\s*Ví dụ/i.test(statement)) {
        statement += '\n\n### Ví dụ\n' + (sample.input.trim() ? `**Input**\n${fence(sample.input)}\n` : '')
            + `**Output**\n${fence(sample.expectedOutput)}\n\n`
            + 'In đúng từng dòng như Output (mỗi giá trị trên một dòng nếu Output có nhiều dòng), không in thêm chữ gợi ý.';
    }
    return {
        id: ex.id,
        title: ex.title || 'Bài tập chưa đặt tên',
        difficulty: ex.difficulty as 'EASY' | 'MEDIUM' | 'HARD',
        problemDescription: statement,
        starterCode: ex.starterCode || '# Viết code của bạn ở đây\n',
        testCases: visible.map((tc, i) => ({ id: String(i), input: tc.input, expectedOutput: tc.expectedOutput }))
    };
};

const PREVIEW_NOTE = 'Đây là bản xem thử: code không được chạy hay nộp.';

/** The practice screen as students see it, built from what is in the editor now */
export const ExercisePreview: React.FC<ExercisePreviewProps> = ({ exercises, initialId, language, isDarkTheme, onBack }) => {
    const list = exercises.map(asStudentSees);
    const [index, setIndex] = useState(() => Math.max(0, exercises.findIndex(e => e.id === initialId)));
    const exercise = list[index] || null;
    const [codes, setCodes] = useState<Record<string, string>>({});
    const [inputs, setInputs] = useState<Record<string, string>>({});
    const [terminalTab, setTerminalTab] = useState<'console' | 'testcase'>('console');
    const [leftTab, setLeftTab] = useState<'desc' | 'submissions'>('desc');
    const [output, setOutput] = useState('Bấm "Chạy thử" để xem kết quả đầu ra tại đây...');

    if (!exercise) {
        return (
            <div className="flex-1 flex items-center justify-center bg-bg-primary text-xs text-text-tertiary">
                Chưa có bài tập nào để xem thử. Quay lại soạn và thêm bài tập.
            </div>
        );
    }

    const lang = language.toLowerCase();
    const code = codes[exercise.id] ?? exercise.starterCode;
    const showNote = () => {
        setOutput(PREVIEW_NOTE);
        setTerminalTab('console');
    };

    return (
        <div className="flex-1 overflow-hidden p-2 bg-bg-primary text-text-primary">
            <PanelGroup direction="horizontal">
                <Panel defaultSize={35} minSize={25}>
                    <ProblemDescriptionPanel
                        lessonId=""
                        adaptiveMode={false}
                        exercises={list}
                        currentExerciseIdx={index}
                        exercise={exercise}
                        completedExercises={{}}
                        activeLeftTab={leftTab}
                        submissions={[]}
                        onSelectExercise={i => { setIndex(i); setOutput(PREVIEW_NOTE); }}
                        onTabChange={setLeftTab}
                        onRestoreCode={() => {}}
                        onBack={onBack}
                    />
                </Panel>
                <PanelResizeHandle className="w-1.5 bg-transparent hover:bg-accent-custom/30 cursor-col-resize rounded" />
                <Panel defaultSize={65} minSize={40} className="flex flex-col h-full ml-1">
                    <PanelGroup direction="vertical">
                        <Panel defaultSize={65} minSize={30}>
                            <CodeEditorPanel
                                isSql={lang === 'sql'}
                                isCpp={lang === 'c++' || lang === 'cpp'}
                                isJs={lang === 'javascript'}
                                currentTheme={isDarkTheme ? 'dark' : 'light'}
                                code={code}
                                exercise={exercise}
                                onCodeChange={value => setCodes(prev => ({ ...prev, [exercise.id]: value }))}
                                onResetCode={() => setCodes(prev => ({ ...prev, [exercise.id]: exercise.starterCode }))}
                            />
                        </Panel>
                        <PanelResizeHandle className="h-1.5 bg-transparent hover:bg-accent-custom/30 cursor-row-resize rounded" />
                        <Panel defaultSize={35} minSize={20}>
                            <TerminalPanel
                                activeTerminalTab={terminalTab}
                                consoleOutput={output}
                                submitStats={null}
                                testcaseResults={[]}
                                customInput={inputs[exercise.id] ?? exercise.testCases[0]?.input ?? ''}
                                exercise={exercise}
                                exercisesCount={list.length}
                                currentExerciseIdx={index}
                                completedExercises={{}}
                                isCompleted={false}
                                isRunning={false}
                                isSubmitting={false}
                                adaptiveMode={false}
                                adaptiveComplete={false}
                                isSelectingNext={false}
                                onTabChange={setTerminalTab}
                                onCustomInputChange={value => setInputs(prev => ({ ...prev, [exercise.id]: value }))}
                                onRunCode={showNote}
                                onSubmitCode={showNote}
                                onNextExercise={() => {}}
                                onCompleteWithoutExercise={() => {}}
                            />
                        </Panel>
                    </PanelGroup>
                </Panel>
            </PanelGroup>
        </div>
    );
};
