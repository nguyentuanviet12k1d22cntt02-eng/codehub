import React, { useState } from 'react';
import { StudioBlockCard } from './StudioBlockCard';
import { StudioFormattingToolbar } from './StudioFormattingToolbar';
import { applyRichTextFormat } from '../richTextCommands';
import { createDefaultBlock, parseLessonMarkdown, serializeLessonMarkdown, type LessonFrame } from '../utils';
import type { BlockType, LessonBlock } from '../types';

interface ExerciseDescriptionEditorProps {
    /** The exercise statement as markdown (without the CONSTRAINTS comment) */
    value: string;
    onChange: (markdown: string) => void;
    isDarkTheme: boolean;
}

interface EditorDoc {
    /** The markdown these blocks stand for; a different `value` from outside means "load it again" */
    markdown: string;
    blocks: LessonBlock[];
    frame: LessonFrame;
}

let idCounter = 0;
const newId = () => `ex-${Date.now()}-${idCounter++}`;

const loadDoc = (markdown: string): EditorDoc => {
    // An empty statement starts with no blocks (the lesson parser would add a sample heading)
    if (!markdown.trim()) return { markdown, blocks: [], frame: { prefix: '', suffix: '' } };
    const parsed = parseLessonMarkdown(markdown, '');
    return { markdown, blocks: parsed.blocks, frame: { prefix: parsed.prefix, suffix: parsed.suffix } };
};

const codeBlock = (language: string, content = ''): LessonBlock => ({
    id: newId(),
    type: 'code',
    language,
    showLineNumbers: true,
    allowCopy: true,
    theme: 'Dark',
    fontSize: '14px',
    content
});

const paragraph = (content = ''): LessonBlock => ({ id: newId(), type: 'paragraph', content });
const heading = (title = ''): LessonBlock => ({ id: newId(), type: 'heading', headingLevel: 'H3', title, content: '' });

/** Blocks the "+ Thêm" buttons add; sized for a short exercise statement rather than a lesson */
const presetBlocks = (kind: string): LessonBlock[] => {
    switch (kind) {
        case 'heading':
            return [heading()];
        case 'paragraph':
            return [paragraph()];
        case 'list':
            // A bulleted paragraph: plain markdown lists load back as paragraphs, so no extra markup is needed
            return [paragraph('* Ý thứ nhất\n* Ý thứ hai')];
        case 'table':
            // Typed the way a plain markdown table loads back, so it is saved as a bare table
            return [{
                id: newId(),
                type: 'output',
                title: 'Kết quả (Output)',
                tableHeaders: ['Cột 1', 'Cột 2', 'Cột 3'],
                tableRows: [['', '', ''], ['', '', '']],
                tableNote: '',
                content: ''
            }];
        case 'code':
            return [codeBlock('Python')];
        case 'example':
            return [paragraph('**Input**'), codeBlock('Text'), paragraph('**Output**'), codeBlock('Text')];
        case 'note':
            return [{ id: newId(), type: 'explanation', title: 'Lưu ý', calloutType: 'explanation', content: '' }];
        case 'template':
            return [
                heading('Yêu cầu'),
                paragraph(),
                heading('Ví dụ'),
                ...presetBlocks('example'),
                heading('Ràng buộc'),
                paragraph('* Dữ liệu vào là số nguyên')
            ];
        default:
            return [createDefaultBlock(kind as BlockType, newId())];
    }
};

const ADD_BUTTONS: { kind: string; label: string; hint: string }[] = [
    { kind: 'heading', label: 'Tiêu đề mục', hint: 'Ví dụ: Yêu cầu, Ví dụ, Ràng buộc' },
    { kind: 'paragraph', label: 'Đoạn văn', hint: 'Mô tả yêu cầu bằng chữ' },
    { kind: 'list', label: 'Danh sách', hint: 'Các ý gạch đầu dòng' },
    { kind: 'example', label: 'Ví dụ Input / Output', hint: 'Hai khung dữ liệu vào và kết quả' },
    { kind: 'table', label: 'Bảng dữ liệu', hint: 'Bảng có thể sửa từng ô' },
    { kind: 'code', label: 'Khối code', hint: 'Đoạn code minh họa' },
    { kind: 'note', label: 'Lưu ý', hint: 'Hộp ghi chú nổi bật' }
];

/**
 * Visual editor for an exercise statement: the statement is shown as blocks (headings, paragraphs,
 * tables, code, examples) edited in place, and saved back as the same markdown students see.
 * Blocks that are not edited are written back exactly as they were.
 */
export const ExerciseDescriptionEditor: React.FC<ExerciseDescriptionEditorProps> = ({ value, onChange, isDarkTheme }) => {
    const [doc, setDoc] = useState<EditorDoc>(() => loadDoc(value));
    const [selectedId, setSelectedId] = useState('');

    // A new value from outside (another exercise, the markdown tab, a quick insert): load it again
    if (value !== doc.markdown) {
        setDoc(loadDoc(value));
    }

    const commit = (blocks: LessonBlock[]) => {
        const markdown = blocks.length > 0 ? serializeLessonMarkdown(blocks, doc.frame) : '';
        setDoc({ markdown, blocks, frame: doc.frame });
        onChange(markdown);
    };

    const updateBlock = (id: string, fields: Partial<LessonBlock>) =>
        commit(doc.blocks.map(b => (b.id === id ? { ...b, ...fields } : b)));

    const insertBlocks = (newBlocks: LessonBlock[]) => {
        const at = doc.blocks.findIndex(b => b.id === selectedId);
        const next = [...doc.blocks];
        next.splice(at >= 0 ? at + 1 : next.length, 0, ...newBlocks);
        commit(next);
        setSelectedId(newBlocks[newBlocks.length - 1].id);
    };

    const moveBlock = (index: number, delta: number) => {
        const next = [...doc.blocks];
        const [moved] = next.splice(index, 1);
        next.splice(index + delta, 0, moved);
        commit(next);
    };

    const selected = doc.blocks.find(b => b.id === selectedId);

    const handleChangeHeadingLevel = (level: 'H1' | 'H2' | 'H3' | 'P') => {
        if (!selected) return;
        if (selected.type === 'heading') {
            if (level !== 'P') {
                updateBlock(selected.id, { headingLevel: level });
            } else {
                const body = (selected.content || '').trim();
                updateBlock(selected.id, { type: 'paragraph', content: [selected.title || '', body].filter(Boolean).join('\n\n'), title: '' });
            }
        } else if (selected.type === 'paragraph' && level !== 'P') {
            updateBlock(selected.id, { type: 'heading', headingLevel: level, title: selected.content.replace(/\s+/g, ' ').trim(), content: '' });
        }
    };

    const addButtonClass = `px-2.5 py-1.5 rounded-[4px] border border-dashed text-[11px] font-bold transition-colors cursor-pointer ${
        isDarkTheme
            ? 'border-white/15 text-slate-200 hover:border-purple-400 hover:text-purple-300'
            : 'border-slate-300 text-slate-700 bg-white hover:border-purple-400 hover:text-purple-700'
    }`;

    return (
        <div className={`rounded-[5px] border ${isDarkTheme ? 'border-white/10 bg-[#0f0f14]' : 'border-slate-200 bg-slate-50/70'}`}>
            {/* Formatting toolbar: acts on the text selected in any field below */}
            <div className={`sticky top-0 z-20 px-2 py-1.5 border-b ${isDarkTheme ? 'border-white/10 bg-[#121217]' : 'border-slate-200 bg-white'}`}>
                <StudioFormattingToolbar
                    isDarkTheme={isDarkTheme}
                    activeHeadingLevel={selected?.type === 'heading' ? (selected.headingLevel || 'H3') : selected?.type === 'paragraph' || !selected ? 'P' : null}
                    formattingDisabled={selected?.type === 'code'}
                    onChangeHeadingLevel={handleChangeHeadingLevel}
                    onApplyFormat={applyRichTextFormat}
                    onInsertBlock={(type) => insertBlocks(presetBlocks(type))}
                />
            </div>

            <div className="p-3 space-y-[3px] max-h-[520px] overflow-y-auto">
                {doc.blocks.length === 0 ? (
                    <div className="py-8 text-center space-y-3">
                        <p className={`text-xs font-medium ${isDarkTheme ? 'text-slate-400' : 'text-slate-500'}`}>
                            Đề bài đang trống. Bắt đầu từ mẫu có sẵn hoặc thêm từng khối bên dưới.
                        </p>
                        <button
                            type="button"
                            onClick={() => insertBlocks(presetBlocks('template'))}
                            className="px-3 py-1.5 rounded-[4px] bg-purple-600 hover:bg-purple-700 text-white text-xs font-bold cursor-pointer"
                        >
                            Dùng mẫu đề bài (Yêu cầu, Ví dụ, Ràng buộc)
                        </button>
                    </div>
                ) : (
                    doc.blocks.map((block, index) => (
                        <StudioBlockCard
                            key={block.id}
                            block={block}
                            index={index}
                            isSelected={block.id === selectedId}
                            isDarkTheme={isDarkTheme}
                            compact
                            onSelect={() => setSelectedId(block.id)}
                            onDelete={() => commit(doc.blocks.filter(b => b.id !== block.id))}
                            onUpdateActiveBlock={(fields) => updateBlock(block.id, fields)}
                            onMoveUp={index > 0 ? () => moveBlock(index, -1) : undefined}
                            onMoveDown={index < doc.blocks.length - 1 ? () => moveBlock(index, 1) : undefined}
                        />
                    ))
                )}
            </div>

            {/* Add blocks after the selected one (or at the end) */}
            <div className={`px-3 py-2.5 border-t flex flex-wrap items-center gap-1.5 ${isDarkTheme ? 'border-white/10' : 'border-slate-200'}`}>
                <span className="text-[10px] font-extrabold uppercase text-purple-600 dark:text-purple-400 tracking-wider mr-1">
                    + Thêm {selected ? 'sau khối đang chọn' : 'vào cuối'}:
                </span>
                {ADD_BUTTONS.map(btn => (
                    <button key={btn.kind} type="button" title={btn.hint} onClick={() => insertBlocks(presetBlocks(btn.kind))} className={addButtonClass}>
                        {btn.label}
                    </button>
                ))}
            </div>
        </div>
    );
};
