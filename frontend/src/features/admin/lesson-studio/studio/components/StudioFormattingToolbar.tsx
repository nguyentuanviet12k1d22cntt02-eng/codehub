import React, { useEffect, useRef, useState } from 'react';
import type { BlockType } from '../types';

type TextLevel = 'H1' | 'H2' | 'H3' | 'P';

interface StudioFormattingToolbarProps {
    isDarkTheme: boolean;
    /** What the selected block is: a heading level, 'P' for a paragraph, or null for any other block */
    activeHeadingLevel?: TextLevel | null;
    onChangeHeadingLevel?: (level: TextLevel) => void;
    onApplyFormat: (command: string, value?: string) => void;
    onInsertBlock?: (type: BlockType) => void;
    /** Text formatting does nothing for the selected block (code, image...): the buttons are greyed out */
    formattingDisabled?: boolean;
}

const LEVEL_LABEL: Record<TextLevel, string> = { H1: 'H1', H2: 'H2', H3: 'H3', P: 'Đoạn văn' };

// The editable field that holds the current text selection, if any
const editableOfSelection = (): HTMLElement | null => {
    const sel = window.getSelection();
    if (!sel || sel.rangeCount === 0) return null;
    let node: Node | null = sel.getRangeAt(0).commonAncestorContainer;
    if (node && node.nodeType === Node.TEXT_NODE) node = node.parentElement;
    return (node as HTMLElement | null)?.closest('[contenteditable="true"]') as HTMLElement | null;
};

export const StudioFormattingToolbar: React.FC<StudioFormattingToolbarProps> = ({
    isDarkTheme,
    activeHeadingLevel = 'P',
    onChangeHeadingLevel,
    onApplyFormat,
    onInsertBlock,
    formattingDisabled = false
}) => {
    const [headingMenuOpen, setHeadingMenuOpen] = useState(false);
    const [fontSizeMenuOpen, setFontSizeMenuOpen] = useState(false);
    // Font size of the text where the cursor is; null when the cursor is not in a text field
    const [currentFontSize, setCurrentFontSize] = useState<string | null>(null);
    // Link box: the selection to link is kept while the user types the address
    const [linkBox, setLinkBox] = useState<{ range: Range; url: string; error?: string } | null>(null);
    const [linkHint, setLinkHint] = useState<string | null>(null);
    const linkInputRef = useRef<HTMLInputElement>(null);

    useEffect(() => {
        const update = () => {
            const editable = editableOfSelection();
            const sel = window.getSelection();
            if (!editable || !sel || sel.rangeCount === 0) {
                setCurrentFontSize(null);
                return;
            }
            let node: Node | null = sel.getRangeAt(0).startContainer;
            if (node && node.nodeType === Node.TEXT_NODE) node = node.parentElement;
            const size = parseFloat(window.getComputedStyle((node as HTMLElement) || editable).fontSize);
            setCurrentFontSize(Number.isFinite(size) ? `${Math.round(size)}px` : null);
        };
        document.addEventListener('selectionchange', update);
        return () => document.removeEventListener('selectionchange', update);
    }, []);

    useEffect(() => {
        if (linkBox) linkInputRef.current?.focus();
    }, [linkBox !== null]); // eslint-disable-line react-hooks/exhaustive-deps

    const handleCommand = (cmd: string, val?: string) => {
        if (formattingDisabled) return;
        onApplyFormat(cmd, val);
    };

    const openLinkBox = () => {
        const sel = window.getSelection();
        if (formattingDisabled || !editableOfSelection() || !sel || sel.rangeCount === 0 || sel.getRangeAt(0).collapsed) {
            setLinkHint('Bôi đen đoạn chữ cần gắn liên kết trước.');
            window.setTimeout(() => setLinkHint(null), 2500);
            return;
        }
        setLinkHint(null);
        setLinkBox({ range: sel.getRangeAt(0).cloneRange(), url: 'https://' });
    };

    const applyLink = () => {
        if (!linkBox) return;
        const url = linkBox.url.trim();
        if (!/^(https?:\/\/[^\s]+|mailto:[^\s]+|\/[^\s]*|#[^\s]*)$/i.test(url) || url === 'https://') {
            setLinkBox({ ...linkBox, error: 'Địa chỉ cần bắt đầu bằng https://, mailto:, / hoặc #' });
            return;
        }
        // Put the selection back in its field, then link it
        let node: Node | null = linkBox.range.commonAncestorContainer;
        if (node && node.nodeType === Node.TEXT_NODE) node = node.parentElement;
        const editable = (node as HTMLElement | null)?.closest('[contenteditable="true"]') as HTMLElement | null;
        editable?.focus();
        const sel = window.getSelection();
        sel?.removeAllRanges();
        sel?.addRange(linkBox.range);
        onApplyFormat('createLink', url);
        setLinkBox(null);
    };

    const levelEnabled = Boolean(onChangeHeadingLevel) && activeHeadingLevel !== null;
    const disabledTitle = 'Chọn một đoạn văn hoặc tiêu đề để định dạng chữ';

    return (
        <div className={`border rounded-xl px-4 py-2 flex items-center justify-between select-none shadow-sm relative z-30 transition-colors ${
            isDarkTheme ? 'bg-[#121217] border-white/10 text-white/80' : 'bg-white border-slate-200 text-slate-700'
        }`}>
            <div className="flex items-center gap-1 md:gap-1.5 flex-wrap">
                {/* 1. Heading Level Dropdown */}
                <div className="relative">
                    <button
                        type="button"
                        disabled={!levelEnabled}
                        onMouseDown={(e) => e.preventDefault()}
                        onClick={() => { setHeadingMenuOpen(!headingMenuOpen); setFontSizeMenuOpen(false); }}
                        title={levelEnabled ? 'Đổi khối đang chọn thành tiêu đề hoặc đoạn văn' : 'Chỉ đổi được kiểu cho đoạn văn và tiêu đề'}
                        className={`flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-bold transition-all disabled:opacity-40 disabled:cursor-default ${
                            isDarkTheme
                                ? 'bg-white/5 hover:bg-white/10 text-white'
                                : 'bg-slate-100 hover:bg-slate-200 text-slate-800'
                        }`}
                    >
                        <span>{activeHeadingLevel ? LEVEL_LABEL[activeHeadingLevel] : 'Khối khác'}</span>
                        <svg className="w-3 h-3 text-slate-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2.5" d="M19 9l-7 7-7-7" />
                        </svg>
                    </button>

                    {headingMenuOpen && (
                        <div className={`absolute top-8 left-0 mt-1 w-32 rounded-xl border shadow-xl py-1 z-50 text-xs font-semibold ${
                            isDarkTheme ? 'bg-[#181820] border-white/10 text-white' : 'bg-white border-slate-200 text-slate-800'
                        }`}>
                            <button
                                type="button"
                                onMouseDown={(e) => e.preventDefault()}
                                onClick={() => { onChangeHeadingLevel?.('H1'); setHeadingMenuOpen(false); }}
                                className="w-full text-left px-3 py-1.5 hover:bg-purple-50 hover:text-purple-600 font-extrabold"
                            >
                                H1 (Lớn)
                            </button>
                            <button
                                type="button"
                                onMouseDown={(e) => e.preventDefault()}
                                onClick={() => { onChangeHeadingLevel?.('H2'); setHeadingMenuOpen(false); }}
                                className="w-full text-left px-3 py-1.5 hover:bg-purple-50 hover:text-purple-600 font-bold"
                            >
                                H2 (Vừa)
                            </button>
                            <button
                                type="button"
                                onMouseDown={(e) => e.preventDefault()}
                                onClick={() => { onChangeHeadingLevel?.('H3'); setHeadingMenuOpen(false); }}
                                className="w-full text-left px-3 py-1.5 hover:bg-purple-50 hover:text-purple-600 font-semibold"
                            >
                                H3 (Nhỏ)
                            </button>
                            <button
                                type="button"
                                onMouseDown={(e) => e.preventDefault()}
                                onClick={() => { onChangeHeadingLevel?.('P'); setHeadingMenuOpen(false); }}
                                className="w-full text-left px-3 py-1.5 hover:bg-purple-50 hover:text-purple-600 font-normal"
                            >
                                Đoạn văn
                            </button>
                        </div>
                    )}
                </div>

                {/* 1.5 Font Size Dropdown for Selected Text */}
                <div className="relative">
                    <button
                        type="button"
                        disabled={formattingDisabled}
                        onMouseDown={(e) => e.preventDefault()}
                        onClick={() => { setFontSizeMenuOpen(!fontSizeMenuOpen); setHeadingMenuOpen(false); }}
                        className={`flex items-center gap-1 px-2 py-1 rounded-lg text-xs font-semibold transition-all disabled:opacity-40 disabled:cursor-default ${
                            isDarkTheme
                                ? 'bg-white/5 hover:bg-white/10 text-white'
                                : 'bg-slate-100 hover:bg-slate-200 text-slate-800'
                        }`}
                        title="Đổi cỡ chữ cho phần văn bản đang bôi đen"
                    >
                        <span>{currentFontSize || 'Cỡ chữ'}</span>
                        <svg className="w-3 h-3 text-slate-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2.5" d="M19 9l-7 7-7-7" />
                        </svg>
                    </button>

                    {fontSizeMenuOpen && (
                        <div className={`absolute top-8 left-0 mt-1 w-32 rounded-xl border shadow-xl py-1 z-50 text-xs font-semibold ${
                            isDarkTheme ? 'bg-[#181820] border-white/10 text-white' : 'bg-white border-slate-200 text-slate-800'
                        }`}>
                            {[
                                { label: '12px (Nhỏ)', val: '12px' },
                                { label: '14px (Chuẩn)', val: '14px' },
                                { label: '16px (Vừa)', val: '16px' },
                                { label: '18px (Lớn)', val: '18px' },
                                { label: '20px (Rất lớn)', val: '20px' },
                                { label: '24px (Tiêu đề)', val: '24px' }
                            ].map((item) => (
                                <button
                                    key={item.val}
                                    type="button"
                                    onMouseDown={(e) => e.preventDefault()}
                                    onClick={() => {
                                        handleCommand('fontSize', item.val);
                                        setFontSizeMenuOpen(false);
                                    }}
                                    className="w-full text-left px-3 py-1.5 hover:bg-purple-50 hover:text-purple-600 transition-colors"
                                >
                                    {item.label}
                                </button>
                            ))}
                        </div>
                    )}
                </div>

                {/* Divider */}
                <div className={`h-4 w-[1px] mx-1 ${isDarkTheme ? 'bg-white/10' : 'bg-slate-200'}`} />

                {/* 2. Bold */}
                <button
                    type="button"
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() => handleCommand('bold')}
                    disabled={formattingDisabled}
                    className={`disabled:opacity-30 disabled:cursor-default w-7 h-7 flex items-center justify-center rounded-lg text-xs font-extrabold transition-colors ${
                        isDarkTheme ? 'hover:bg-white/10 text-white' : 'hover:bg-slate-100 text-slate-800'
                    }`}
                    title="In đậm (Ctrl+B)"
                >
                    B
                </button>

                {/* 3. Italic */}
                <button
                    type="button"
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() => handleCommand('italic')}
                    disabled={formattingDisabled}
                    className={`disabled:opacity-30 disabled:cursor-default w-7 h-7 flex items-center justify-center rounded-lg text-xs italic font-serif transition-colors ${
                        isDarkTheme ? 'hover:bg-white/10 text-white' : 'hover:bg-slate-100 text-slate-800'
                    }`}
                    title="In nghiêng (Ctrl+I)"
                >
                    I
                </button>

                {/* 4. Underline */}
                <button
                    type="button"
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() => handleCommand('underline')}
                    disabled={formattingDisabled}
                    className={`disabled:opacity-30 disabled:cursor-default w-7 h-7 flex items-center justify-center rounded-lg text-xs underline font-semibold transition-colors ${
                        isDarkTheme ? 'hover:bg-white/10 text-white' : 'hover:bg-slate-100 text-slate-800'
                    }`}
                    title="Gạch chân (Ctrl+U)"
                >
                    U
                </button>

                {/* 5. Strikethrough */}
                <button
                    type="button"
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() => handleCommand('strikeThrough')}
                    disabled={formattingDisabled}
                    className={`disabled:opacity-30 disabled:cursor-default w-7 h-7 flex items-center justify-center rounded-lg text-xs line-through font-semibold transition-colors ${
                        isDarkTheme ? 'hover:bg-white/10 text-white' : 'hover:bg-slate-100 text-slate-800'
                    }`}
                    title="Gạch ngang"
                >
                    S
                </button>

                {/* 6. Inline Code */}
                <button
                    type="button"
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() => handleCommand('code')}
                    disabled={formattingDisabled}
                    className={`disabled:opacity-30 disabled:cursor-default w-7 h-7 flex items-center justify-center rounded-lg font-mono text-xs transition-colors ${
                        isDarkTheme ? 'hover:bg-white/10 text-white' : 'hover:bg-slate-100 text-slate-800'
                    }`}
                    title="Đoạn mã (Code)"
                >
                    <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24">
                        <polyline points="16 18 22 12 16 6" />
                        <polyline points="8 6 2 12 8 18" />
                    </svg>
                </button>

                {/* 7. Link */}
                <button
                    type="button"
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={openLinkBox}
                    disabled={formattingDisabled}
                    className={`disabled:opacity-30 disabled:cursor-default w-7 h-7 flex items-center justify-center rounded-lg text-xs transition-colors ${
                        isDarkTheme ? 'hover:bg-white/10 text-white' : 'hover:bg-slate-100 text-slate-800'
                    }`}
                    title="Chèn liên kết"
                >
                    <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24">
                        <path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71" />
                        <path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71" />
                    </svg>
                </button>

                {/* 8. Image */}
                <button
                    type="button"
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() => onInsertBlock?.('image')}
                    className={`w-7 h-7 flex items-center justify-center rounded-lg text-xs transition-colors ${
                        isDarkTheme ? 'hover:bg-white/10 text-white' : 'hover:bg-slate-100 text-slate-800'
                    }`}
                    title="Chèn hình ảnh"
                >
                    <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24">
                        <rect x="3" y="3" width="18" height="18" rx="2" />
                        <circle cx="8.5" cy="8.5" r="1.5" />
                        <polyline points="21 15 16 10 5 21" />
                    </svg>
                </button>

                {/* 9. Table */}
                <button
                    type="button"
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() => onInsertBlock?.('table')}
                    className={`w-7 h-7 flex items-center justify-center rounded-lg text-xs transition-colors ${
                        isDarkTheme ? 'hover:bg-white/10 text-white' : 'hover:bg-slate-100 text-slate-800'
                    }`}
                    title="Chèn bảng"
                >
                    <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24">
                        <rect x="3" y="3" width="18" height="18" rx="2" />
                        <path d="M3 9h18M3 15h18M9 3v18M15 3v18" />
                    </svg>
                </button>

                {/* Divider */}
                <div className={`h-4 w-[1px] mx-1 ${isDarkTheme ? 'bg-white/10' : 'bg-slate-200'}`} />

                {/* 10. Bullet List */}
                <button
                    type="button"
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() => handleCommand('insertUnorderedList')}
                    disabled={formattingDisabled}
                    className={`disabled:opacity-30 disabled:cursor-default w-7 h-7 flex items-center justify-center rounded-lg text-xs transition-colors ${
                        isDarkTheme ? 'hover:bg-white/10 text-white' : 'hover:bg-slate-100 text-slate-800'
                    }`}
                    title="Danh sách dấu chấm (Bullet List)"
                >
                    <svg className="w-4 h-4" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24">
                        <line x1="9" y1="6" x2="20" y2="6" />
                        <line x1="9" y1="12" x2="20" y2="12" />
                        <line x1="9" y1="18" x2="20" y2="18" />
                        <circle cx="4" cy="6" r="1.5" fill="currentColor" />
                        <circle cx="4" cy="12" r="1.5" fill="currentColor" />
                        <circle cx="4" cy="18" r="1.5" fill="currentColor" />
                    </svg>
                </button>

                {/* 11. Numbered List */}
                <button
                    type="button"
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() => handleCommand('insertOrderedList')}
                    disabled={formattingDisabled}
                    className={`disabled:opacity-30 disabled:cursor-default w-7 h-7 flex items-center justify-center rounded-lg text-xs transition-colors ${
                        isDarkTheme ? 'hover:bg-white/10 text-white' : 'hover:bg-slate-100 text-slate-800'
                    }`}
                    title="Danh sách số thứ tự (Numbered List)"
                >
                    <svg className="w-4 h-4" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24">
                        <line x1="10" y1="6" x2="21" y2="6" />
                        <line x1="10" y1="12" x2="21" y2="12" />
                        <line x1="10" y1="18" x2="21" y2="18" />
                        <path d="M4 6h1v4M4 10h2M4 14h2l-2 2h2v2M4 22h2" strokeWidth="1.5" />
                    </svg>
                </button>

                {/* Divider */}
                <div className={`h-4 w-[1px] mx-1 ${isDarkTheme ? 'bg-white/10' : 'bg-slate-200'}`} />

                {/* 12. Align Left */}
                <button
                    type="button"
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() => handleCommand('justifyLeft')}
                    disabled={formattingDisabled}
                    className={`disabled:opacity-30 disabled:cursor-default w-7 h-7 flex items-center justify-center rounded-lg text-xs transition-colors ${
                        isDarkTheme ? 'hover:bg-white/10 text-white' : 'hover:bg-slate-100 text-slate-800'
                    }`}
                    title="Căn trái"
                >
                    <svg className="w-4 h-4" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24">
                        <line x1="4" y1="6" x2="20" y2="6" />
                        <line x1="4" y1="12" x2="14" y2="12" />
                        <line x1="4" y1="18" x2="18" y2="18" />
                    </svg>
                </button>

                {/* 13. Align Center */}
                <button
                    type="button"
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() => handleCommand('justifyCenter')}
                    disabled={formattingDisabled}
                    className={`disabled:opacity-30 disabled:cursor-default w-7 h-7 flex items-center justify-center rounded-lg text-xs transition-colors ${
                        isDarkTheme ? 'hover:bg-white/10 text-white' : 'hover:bg-slate-100 text-slate-800'
                    }`}
                    title="Căn giữa"
                >
                    <svg className="w-4 h-4" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24">
                        <line x1="4" y1="6" x2="20" y2="6" />
                        <line x1="7" y1="12" x2="17" y2="12" />
                        <line x1="5" y1="18" x2="19" y2="18" />
                    </svg>
                </button>

                {/* 14. Align Right */}
                <button
                    type="button"
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() => handleCommand('justifyRight')}
                    disabled={formattingDisabled}
                    className={`disabled:opacity-30 disabled:cursor-default w-7 h-7 flex items-center justify-center rounded-lg text-xs transition-colors ${
                        isDarkTheme ? 'hover:bg-white/10 text-white' : 'hover:bg-slate-100 text-slate-800'
                    }`}
                    title="Căn phải"
                >
                    <svg className="w-4 h-4" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24">
                        <line x1="4" y1="6" x2="20" y2="6" />
                        <line x1="10" y1="12" x2="20" y2="12" />
                        <line x1="6" y1="18" x2="20" y2="18" />
                    </svg>
                </button>
            </div>

            <span className={`text-[11px] font-medium hidden 2xl:inline ${isDarkTheme ? 'text-white/40' : 'text-slate-400'}`}>
                {formattingDisabled ? disabledTitle : 'WYSIWYG Editor'}
            </span>

            {(linkBox || linkHint) && (
                <div className={`absolute left-4 top-full mt-1 z-50 rounded-lg border shadow-xl p-2 text-xs ${
                    isDarkTheme ? 'bg-[#181820] border-white/10 text-white' : 'bg-white border-slate-200 text-slate-800'
                }`}>
                    {linkHint && !linkBox && <span className="font-semibold">{linkHint}</span>}
                    {linkBox && (
                        <form
                            className="flex flex-col gap-1.5"
                            onSubmit={(e) => { e.preventDefault(); applyLink(); }}
                        >
                            <label className="font-semibold">Gắn liên kết cho đoạn chữ đã chọn</label>
                            <div className="flex items-center gap-1.5">
                                <input
                                    ref={linkInputRef}
                                    type="text"
                                    value={linkBox.url}
                                    onChange={(e) => setLinkBox({ ...linkBox, url: e.target.value, error: undefined })}
                                    onKeyDown={(e) => { if (e.key === 'Escape') setLinkBox(null); }}
                                    className={`w-72 px-2 py-1 rounded-[4px] border font-mono focus:outline-none focus:border-purple-500 ${
                                        isDarkTheme ? 'bg-white/5 border-white/10' : 'bg-slate-50 border-slate-300'
                                    }`}
                                />
                                <button type="submit" className="px-2.5 py-1 rounded-[4px] bg-purple-600 hover:bg-purple-700 text-white font-bold cursor-pointer">
                                    Chèn
                                </button>
                                <button
                                    type="button"
                                    onClick={() => setLinkBox(null)}
                                    className={`px-2 py-1 rounded-[4px] cursor-pointer ${isDarkTheme ? 'hover:bg-white/10' : 'hover:bg-slate-100'}`}
                                >
                                    Hủy
                                </button>
                            </div>
                            {linkBox.error && <span className="text-rose-500 font-semibold">{linkBox.error}</span>}
                        </form>
                    )}
                </div>
            )}
        </div>
    );
};
