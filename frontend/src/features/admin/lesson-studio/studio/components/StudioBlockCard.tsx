import React from 'react';
import type { DraggableProvided } from '@hello-pangea/dnd';
import { RichTextEditable } from './RichTextEditable';
import { StudioCodeEditor } from './StudioCodeEditor';
import type { BlockType, LessonBlock } from '../types';
import { BLOCK_LABELS } from '../blockLabels';

const TITLED_TEXT_BLOCKS: BlockType[] = ['theory', 'erd', 'quiz', 'image', 'video'];

interface StudioBlockCardProps {
    block: LessonBlock;
    /** Position in the document (kept for callers; the card shows paragraphNumber instead) */
    index?: number;
    isSelected: boolean;
    isDarkTheme: boolean;
    /** Drag handle; without it the card shows move up/down buttons when onMoveUp/onMoveDown are given */
    providedDraggable?: DraggableProvided;
    onSelect: () => void;
    onDelete: () => void;
    onUpdateActiveBlock: (fields: Partial<LessonBlock>) => void;
    onMoveUp?: () => void;
    onMoveDown?: () => void;
    /** Simpler card for short documents (exercise statements): no heading description field unless it has text */
    compact?: boolean;
    /** Position among the paragraph blocks only (1, 2, 3...), shown as "Đoạn văn #n" */
    paragraphNumber?: number;
}

export const StudioBlockCard: React.FC<StudioBlockCardProps> = ({
    block,
    isSelected,
    isDarkTheme,
    providedDraggable,
    onSelect,
    onDelete,
    onUpdateActiveBlock,
    onMoveUp,
    onMoveDown,
    compact = false,
    paragraphNumber
}) => {
    const dark = isDarkTheme;
    // 1px pure dashed border with crisp 3px corner radius and NO solid lines
    const getCardStyle = () => {
        if (isDarkTheme) {
            if (isSelected) return 'bg-[#14141c] border border-dashed border-purple-400';
            return 'bg-[#121217] border border-dashed border-white/15 hover:border-white/25';
        }

        if (isSelected) {
            return 'bg-white border border-dashed border-purple-500';
        }

        switch (block.type) {
            case 'code':
            case 'iframe':
                return 'bg-[#181822] border border-dashed border-slate-700 text-white';
            case 'output':
            case 'sql_output':
            case 'table':
                return 'bg-white border border-dashed border-sky-300/90 text-slate-800';
            case 'explanation':
            case 'callout':
            case 'note':
                return 'bg-[#fffdf5] border border-dashed border-amber-300/90 text-slate-800';
            case 'exercise':
                return 'bg-[#f8faff] border border-dashed border-indigo-300/90 text-slate-900';
            case 'heading':
                return 'bg-white border border-dashed border-purple-300/80 text-slate-900';
            default:
                return 'bg-white border border-dashed border-slate-300 hover:border-slate-400 text-slate-800';
        }
    };

    // Helper functions for Table editing
    const handleAddRow = () => {
        const newRows = [...(block.tableRows || [])];
        const colCount = block.tableHeaders?.length || 3;
        newRows.push(Array(colCount).fill(''));
        onUpdateActiveBlock({ tableRows: newRows });
    };

    const handleAddColumn = () => {
        const headers = [...(block.tableHeaders || ['col1', 'col2'])];
        headers.push(`col${headers.length + 1}`);
        const rows = (block.tableRows || []).map(r => [...r, '']);
        onUpdateActiveBlock({ tableHeaders: headers, tableRows: rows });
    };

    const handleDeleteRow = (rIdx: number) => {
        const newRows = (block.tableRows || []).filter((_, idx) => idx !== rIdx);
        onUpdateActiveBlock({ tableRows: newRows });
    };

    const handleDeleteColumn = (cIdx: number) => {
        if ((block.tableHeaders?.length || 0) <= 1) return;
        const newHeaders = (block.tableHeaders || []).filter((_, idx) => idx !== cIdx);
        const newRows = (block.tableRows || []).map(r => r.filter((_, idx) => idx !== cIdx));
        onUpdateActiveBlock({ tableHeaders: newHeaders, tableRows: newRows });
    };

    return (
        <div
            data-block-id={block.id}
            onClick={onSelect}
            onFocusCapture={onSelect}
            className={`rounded-[3px] transition-colors relative group scroll-mt-4 ${getCardStyle()}`}
        >
            {/* Top Block Header: NO solid divider line beneath it */}
            <div className="px-3 pt-2.5 pb-1 flex items-center justify-between">
                {/* Left: Drag Handle & Title */}
                <div className="flex items-center gap-2 flex-1 min-w-0 mr-2">
                    {providedDraggable && <div
                        {...providedDraggable.dragHandleProps}
                        onMouseDown={onSelect}
                        className={`cursor-grab active:cursor-grabbing flex items-center flex-shrink-0 ${
                            block.type === 'code' && !isDarkTheme
                                ? 'text-slate-500 hover:text-white'
                                : isDarkTheme
                                    ? 'text-white/40 hover:text-white'
                                    : 'text-slate-400 hover:text-slate-700'
                        }`}
                        title="Kéo để thay đổi vị trí"
                    >
                        <span className="font-mono text-xs tracking-tighter select-none">:::</span>
                    </div>}

                    {/* Block Title in Header */}
                    {block.type === 'code' && (
                        <span className="text-xs font-bold text-slate-300 font-mono">
                            {block.language || 'Python'}
                        </span>
                    )}
                    {block.type === 'iframe' && (
                        <span className="text-xs font-bold text-slate-300 font-mono">
                            Iframe nhúng
                        </span>
                    )}
                    {compact && (block.type === 'output' || block.type === 'sql_output' || block.type === 'table') && (
                        <span className={`text-xs font-bold ${isDarkTheme ? 'text-white/70' : 'text-slate-700'}`}>Bảng dữ liệu</span>
                    )}
                    {!compact && (block.type === 'output' || block.type === 'sql_output' || block.type === 'table') && (
                        <div className="flex items-center gap-1.5 text-xs font-bold flex-1 min-w-0">
                            <input
                                type="text"
                                value={block.title || ''}
                                onChange={(e) => onUpdateActiveBlock({ title: e.target.value })}
                                placeholder="Kết quả (ví dụ)..."
                                className={`bg-transparent border-none outline-none font-bold text-xs w-full min-w-0 ${
                                    dark ? 'text-sky-200 placeholder-white/30' : 'text-slate-800 focus:text-slate-950 placeholder-slate-400'
                                }`}
                            />
                        </div>
                    )}
                    {(block.type === 'explanation' || block.type === 'callout' || block.type === 'note') && (
                        <div className="flex items-center gap-1.5 text-xs font-bold flex-1 min-w-0">
                            <span className="flex-shrink-0">💡</span>
                            <input
                                type="text"
                                value={block.title || ''}
                                onChange={(e) => onUpdateActiveBlock({ title: e.target.value })}
                                placeholder="Giải thích / Tiêu đề câu hỏi..."
                                className={`bg-transparent border-none outline-none font-bold text-xs w-full min-w-0 ${
                                    dark ? 'text-amber-200 placeholder-amber-200/40' : 'text-amber-900 focus:text-amber-950 placeholder-amber-700/50'
                                }`}
                            />
                        </div>
                    )}
                    {block.type === 'exercise' && (
                        <div className="flex items-center gap-1.5 text-xs font-bold flex-1 min-w-0">
                            <span className="flex-shrink-0">✎</span>
                            <input
                                type="text"
                                value={block.title || ''}
                                onChange={(e) => onUpdateActiveBlock({ title: e.target.value })}
                                placeholder="Bài tập vận dụng..."
                                className={`bg-transparent border-none outline-none font-bold text-xs w-full min-w-0 ${
                                    dark ? 'text-indigo-200 placeholder-indigo-200/40' : 'text-indigo-900 focus:text-indigo-950 placeholder-indigo-700/50'
                                }`}
                            />
                        </div>
                    )}
                    {block.type === 'heading' && (
                        <span className={`text-xs font-semibold ${dark ? 'text-purple-300' : 'text-purple-700'}`}>
                            {block.headingLevel || 'H2'} • Tiêu đề
                        </span>
                    )}
                    {TITLED_TEXT_BLOCKS.includes(block.type) && (
                        <div className={`flex items-center gap-1.5 text-xs font-bold flex-1 min-w-0 ${isDarkTheme ? 'text-white/80' : 'text-slate-800'}`}>
                            <input
                                type="text"
                                value={block.title || ''}
                                onChange={(e) => onUpdateActiveBlock({ title: e.target.value })}
                                placeholder={block.type === 'image' ? 'Chú thích ảnh (alt)...' : 'Tiêu đề khối...'}
                                className={`bg-transparent border-none outline-none font-bold text-xs w-full min-w-0 ${
                                    isDarkTheme ? 'text-white placeholder-white/30' : 'text-slate-800 placeholder-slate-400'
                                }`}
                            />
                        </div>
                    )}
                    {block.type === 'paragraph' && paragraphNumber !== undefined && (
                        <span className={`text-[11px] font-medium ${isDarkTheme ? 'text-white/40' : 'text-slate-400'}`}>
                            Đoạn văn #{paragraphNumber}
                        </span>
                    )}
                </div>

                {/* Right: Pill Badge & Delete Action */}
                <div className="flex items-center gap-1.5 flex-shrink-0">
                    {/* Badge Pill with 2px corner */}
                    <span className={`text-[10px] px-2 py-0.5 rounded-[2px] font-semibold ${
                        block.type === 'code' || block.type === 'iframe'
                            ? 'bg-emerald-500/10 text-emerald-400 border border-dashed border-emerald-500/30'
                            : block.type === 'output' || block.type === 'sql_output' || block.type === 'table'
                                ? 'bg-sky-50 text-sky-700 border border-dashed border-sky-300/80'
                                : block.type === 'explanation' || block.type === 'callout'
                                    ? 'bg-amber-50 text-amber-800 border border-dashed border-amber-300/80'
                                    : block.type === 'exercise'
                                        ? 'bg-indigo-50 text-indigo-700 border border-dashed border-indigo-200/80'
                                        : 'bg-slate-100 text-slate-700 border border-dashed border-slate-300'
                    }`}>
                        {block.type === 'code' ? `Khối mã (${block.language || 'Python'})`
                            : compact && (block.type === 'output' || block.type === 'table') ? 'Bảng'
                            : (BLOCK_LABELS[block.type] || 'Đoạn văn')}
                    </span>

                    {(onMoveUp || onMoveDown) && (
                        <>
                            <button
                                type="button"
                                disabled={!onMoveUp}
                                onClick={(e) => { e.stopPropagation(); onMoveUp?.(); }}
                                className="text-slate-400 hover:text-purple-600 disabled:opacity-30 disabled:cursor-default text-xs px-1 rounded-[2px] transition-colors"
                                title="Chuyển khối lên trên"
                            >
                                ↑
                            </button>
                            <button
                                type="button"
                                disabled={!onMoveDown}
                                onClick={(e) => { e.stopPropagation(); onMoveDown?.(); }}
                                className="text-slate-400 hover:text-purple-600 disabled:opacity-30 disabled:cursor-default text-xs px-1 rounded-[2px] transition-colors"
                                title="Chuyển khối xuống dưới"
                            >
                                ↓
                            </button>
                        </>
                    )}

                    {/* Quick Delete */}
                    <button
                        onClick={(e) => {
                            e.stopPropagation();
                            onDelete();
                        }}
                        className="text-slate-400 hover:text-rose-500 text-xs px-1 rounded-[2px] transition-colors"
                        title="Xóa khối"
                    >
                        ✕
                    </button>
                </div>
            </div>

            {/* Block Body Content */}
            <div className="px-3.5 pb-3 pt-1 text-left space-y-2">
                {/* 1. HEADING BLOCK */}
                {block.type === 'heading' && (
                    <div className="space-y-1.5">
                        <input
                            type="text"
                            value={block.title || ''}
                            onChange={(e) => onUpdateActiveBlock({ title: e.target.value })}
                            className={`w-full bg-transparent text-lg md:text-xl font-extrabold border-none focus:outline-none ${
                                isDarkTheme ? 'text-white placeholder-white/30' : 'text-slate-900 placeholder-slate-400'
                            }`}
                            placeholder="1. Tiêu đề mục..."
                        />
                        {((block.content || '').trim() !== '' || (!compact && isSelected)) && (
                            <RichTextEditable
                                value={block.content || ''}
                                onChange={(val) => onUpdateActiveBlock({ content: val })}
                                placeholder="Thêm mô tả ngắn dưới tiêu đề (không bắt buộc)..."
                                fontSize={block.fontSize || '14px'}
                                isDarkTheme={isDarkTheme}
                            />
                        )}
                    </div>
                )}

                {/* 2. PARAGRAPH / LIST BLOCK */}
                {(block.type === 'paragraph' || block.type === 'list' || block.type === 'theory' || block.type === 'erd' || block.type === 'quiz') && (
                    <RichTextEditable
                        value={block.content || ''}
                        onChange={(val) => onUpdateActiveBlock({ content: val })}
                        placeholder="Nhập nội dung đoạn văn..."
                        fontSize={block.fontSize || '14px'}
                        isDarkTheme={isDarkTheme}
                    />
                )}

                {/* 3. CODE / IFRAME BLOCK */}
                {block.type === 'code' && (
                    <StudioCodeEditor
                        code={block.content || ''}
                        language={block.language || 'Python'}
                        onChangeCode={(newCode) => onUpdateActiveBlock({ content: newCode })}
                        onChangeLanguage={(newLang) => onUpdateActiveBlock({ language: newLang })}
                        isDarkTheme={isDarkTheme}
                        showLineNumbers={block.showLineNumbers ?? true}
                        allowCopy={block.allowCopy ?? true}
                        theme={block.theme || 'Dark'}
                        fontSize={block.fontSize}
                        onChangeSettings={(fields) => onUpdateActiveBlock(fields)}
                    />
                )}

                {/* IMAGE / VIDEO: a link, edited as a URL */}
                {(block.type === 'image' || block.type === 'video') && (
                    <div className="space-y-2">
                        <input
                            type="url"
                            value={block.content || ''}
                            onChange={(e) => onUpdateActiveBlock({ content: e.target.value })}
                            placeholder={block.type === 'image' ? 'Đường dẫn ảnh (https://...)' : 'Đường dẫn video (https://...)'}
                            className={`w-full px-2.5 py-1.5 text-xs font-mono rounded-[3px] border border-dashed focus:outline-none focus:border-purple-500 ${
                                isDarkTheme ? 'bg-white/5 border-white/15 text-white' : 'bg-slate-50 border-slate-300 text-slate-800'
                            }`}
                        />
                        {block.type === 'image' && /^(https?:|\/)/i.test((block.content || '').trim()) && (
                            <img
                                src={(block.content || '').trim()}
                                alt={block.title || ''}
                                className="max-h-56 rounded-[3px] border border-dashed border-slate-300 object-contain"
                            />
                        )}
                    </div>
                )}

                {block.type === 'iframe' && (
                    <StudioCodeEditor
                        code={block.content || ''}
                        language="HTML"
                        onChangeCode={(newCode) => onUpdateActiveBlock({ content: newCode })}
                        onChangeLanguage={(newLang) => onUpdateActiveBlock({ language: newLang })}
                        isDarkTheme={isDarkTheme}
                    />
                )}

                {/* 4. TABLE / OUTPUT BLOCK WITH FULL RICHTEXT FORMATTING & ALIGNMENTS */}
                {(block.type === 'output' || block.type === 'table' || block.type === 'sql_output') && (
                    <div className="space-y-2">
                        <div className={`overflow-x-auto rounded-[3px] border border-dashed ${
                            isDarkTheme ? 'border-white/10' : 'border-slate-200'
                        }`}>
                            <table className="w-full text-xs border-collapse">
                                <thead>
                                    <tr className={`font-bold ${
                                        isDarkTheme ? 'bg-white/5 text-white' : 'bg-slate-50/90 text-slate-800'
                                    }`}>
                                        {block.tableHeaders?.map((th, thIdx) => {
                                            const alignments = block.tableAlignments || block.tableHeaders?.map(() => 'left') || [];
                                            const colAlign = alignments[thIdx] || 'left';
                                            const alignClass = colAlign === 'center' ? 'text-center' : colAlign === 'right' ? 'text-right' : 'text-left';

                                            return (
                                                <th key={thIdx} className={`p-2 border-r border-b border-dashed last:border-r-0 relative group/th ${
                                                    isDarkTheme ? 'border-white/10' : 'border-slate-200'
                                                }`}>
                                                    <div className="flex items-center justify-between gap-1">
                                                        {/* Alignment toggle button */}
                                                        <button
                                                            type="button"
                                                            onClick={() => {
                                                                const newAlignments = [...(block.tableAlignments || block.tableHeaders?.map(() => 'left') || [])];
                                                                const cur = newAlignments[thIdx] || 'left';
                                                                const next = cur === 'left' ? 'center' : cur === 'center' ? 'right' : 'left';
                                                                newAlignments[thIdx] = next;
                                                                onUpdateActiveBlock({ tableAlignments: newAlignments });
                                                            }}
                                                            className={`opacity-40 hover:opacity-100 text-[10px] px-1 py-0.5 rounded transition-opacity ${
                                                                isDarkTheme ? 'hover:bg-white/10 text-white' : 'hover:bg-slate-200 text-slate-600'
                                                            }`}
                                                            title={`Đổi căn lề: đang căn ${colAlign === 'center' ? 'giữa' : colAlign === 'right' ? 'phải' : 'trái'}`}
                                                        >
                                                            {colAlign === 'center' ? '↔' : colAlign === 'right' ? '→' : '←'}
                                                        </button>

                                                        <div className="flex-1">
                                                            <RichTextEditable
                                                                value={th}
                                                                onChange={(val) => {
                                                                    const newHeaders = [...(block.tableHeaders || [])];
                                                                    newHeaders[thIdx] = val;
                                                                    onUpdateActiveBlock({ tableHeaders: newHeaders });
                                                                }}
                                                                placeholder="Cột"
                                                                className={`font-bold min-h-[1.5rem] ${alignClass} ${isDarkTheme ? 'text-white' : 'text-slate-900'}`}
                                                                isDarkTheme={isDarkTheme}
                                                            />
                                                        </div>

                                                        {(block.tableHeaders?.length || 0) > 1 && (
                                                            <button
                                                                type="button"
                                                                onClick={() => handleDeleteColumn(thIdx)}
                                                                className="opacity-0 group-hover/th:opacity-100 text-slate-400 hover:text-rose-500 text-[10px] px-1 transition-opacity"
                                                                title="Xóa cột này"
                                                            >
                                                                ✕
                                                            </button>
                                                        )}
                                                    </div>
                                                </th>
                                            );
                                        })}
                                    </tr>
                                </thead>
                                <tbody className={isDarkTheme ? 'text-white/80' : 'text-slate-700'}>
                                    {block.tableRows?.map((row, rIdx) => (
                                        <tr key={rIdx} className={`group/tr ${isDarkTheme ? 'hover:bg-white/[0.02]' : 'hover:bg-slate-50'}`}>
                                            {row.map((cell, cIdx) => {
                                                const alignments = block.tableAlignments || block.tableHeaders?.map(() => 'left') || [];
                                                const colAlign = alignments[cIdx] || 'left';
                                                const alignClass = colAlign === 'center' ? 'text-center' : colAlign === 'right' ? 'text-right' : 'text-left';

                                                return (
                                                    <td key={cIdx} className={`p-2 border-r border-b border-dashed last:border-r-0 relative ${
                                                        isDarkTheme ? 'border-white/10' : 'border-slate-200'
                                                    }`}>
                                                        <div className="flex items-center justify-between gap-1">
                                                            <div className="flex-1">
                                                                <RichTextEditable
                                                                    value={cell}
                                                                    onChange={(val) => {
                                                                        const newRows = (block.tableRows || []).map((r, i) =>
                                                                            i === rIdx ? r.map((c, j) => (j === cIdx ? val : c)) : r
                                                                        );
                                                                        onUpdateActiveBlock({ tableRows: newRows });
                                                                    }}
                                                                    placeholder="Dữ liệu"
                                                                    className={`min-h-[1.5rem] ${alignClass} ${isDarkTheme ? 'text-white/80' : 'text-slate-800'}`}
                                                                    isDarkTheme={isDarkTheme}
                                                                />
                                                            </div>
                                                            {cIdx === row.length - 1 && (block.tableRows?.length || 0) > 1 && (
                                                                <button
                                                                    type="button"
                                                                    onClick={() => handleDeleteRow(rIdx)}
                                                                    className="opacity-0 group-hover/tr:opacity-100 text-slate-400 hover:text-rose-500 text-[10px] px-1 transition-opacity"
                                                                    title="Xóa dòng này"
                                                                >
                                                                    ✕
                                                                </button>
                                                            )}
                                                        </div>
                                                    </td>
                                                );
                                            })}
                                        </tr>
                                    ))}
                                </tbody>
                            </table>
                        </div>

                        {/* Table Note & Table Controls */}
                        <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] pt-1">
                            <div className="flex-1 min-w-[200px]">
                                <RichTextEditable
                                    value={block.tableNote || ''}
                                    onChange={(val) => onUpdateActiveBlock({ tableNote: val })}
                                    placeholder="→ Ghi chú kết quả (ví dụ: Kết quả trả về 2 dòng)..."
                                    className={`text-xs italic min-h-[1.5rem] ${isDarkTheme ? 'text-white/50' : 'text-slate-500'}`}
                                    isDarkTheme={isDarkTheme}
                                />
                            </div>

                            <div className="flex items-center gap-2">
                                <button
                                    type="button"
                                    onClick={handleAddColumn}
                                    className="text-sky-600 hover:text-sky-700 hover:underline text-xs font-semibold px-2 py-0.5 rounded border border-dashed border-sky-300 bg-sky-50/50"
                                >
                                    + Thêm cột
                                </button>
                                <button
                                    type="button"
                                    onClick={handleAddRow}
                                    className="text-purple-600 hover:text-purple-700 hover:underline text-xs font-semibold px-2 py-0.5 rounded border border-dashed border-purple-300 bg-purple-50/50"
                                >
                                    + Thêm dòng
                                </button>
                            </div>
                        </div>
                    </div>
                )}

                {/* 5. EXPLANATION / CALLOUT BLOCK */}
                {(block.type === 'explanation' || block.type === 'callout' || block.type === 'note') && (
                    <RichTextEditable
                        value={block.content || ''}
                        onChange={(val) => onUpdateActiveBlock({ content: val })}
                        placeholder="• SELECT: chọn các cột...&#10;• FROM: chỉ định bảng..."
                        fontSize={block.fontSize || '14px'}
                        className={isDarkTheme ? 'text-white/80' : 'text-slate-800'}
                        isDarkTheme={isDarkTheme}
                    />
                )}

                {/* 6. EXERCISE BLOCK */}
                {block.type === 'exercise' && (
                    <div className="space-y-2">
                        <RichTextEditable
                            value={block.content || ''}
                            onChange={(val) => onUpdateActiveBlock({ content: val })}
                            placeholder="Mô tả yêu cầu bài tập..."
                            fontSize={block.fontSize || '14px'}
                            className={isDarkTheme ? 'text-white/80' : 'text-slate-800'}
                            isDarkTheme={isDarkTheme}
                        />

                        <div className="pt-1.5 space-y-1.5">
                            <button
                                type="button"
                                onClick={() => onUpdateActiveBlock({ isSolutionVisible: !block.isSolutionVisible })}
                                className="text-xs font-bold text-indigo-600 hover:underline flex items-center gap-1.5"
                            >
                                <span>👁</span>
                                <span>{block.isSolutionVisible ? 'Ẩn đáp án' : 'Xem đáp án'}</span>
                            </button>

                            {block.isSolutionVisible && (
                                <textarea
                                    rows={3}
                                    value={block.solutionCode || ''}
                                    onChange={(e) => onUpdateActiveBlock({ solutionCode: e.target.value })}
                                    className="w-full bg-[#181822] p-2.5 rounded-[3px] font-mono text-xs text-emerald-300 border border-dashed border-slate-700 focus:outline-none"
                                    placeholder="Mã giải mẫu..."
                                />
                            )}
                        </div>
                    </div>
                )}

                {/* 7. DIVIDER */}
                {block.type === 'divider' && (
                    <div className="py-1">
                        <hr className={`border-dashed ${isDarkTheme ? 'border-white/10' : 'border-slate-300'}`} />
                    </div>
                )}
            </div>
        </div>
    );
};
