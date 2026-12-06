import React, { useRef, useEffect } from 'react';

interface RichTextEditableProps {
    value: string;
    onChange: (val: string) => void;
    placeholder?: string;
    className?: string;
    fontSize?: string;
    isDarkTheme?: boolean;
    autoFocus?: boolean;
}

const escapeHtml = (text: string) => text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const escapeAttr = (text: string) => escapeHtml(text).replace(/"/g, '&quot;');

// Inline HTML the editor itself writes into markdown (font size, alignment, underline...); everything else is text
const ALLOWED_INLINE_TAG = /^<\/?(span|div|br|u|a|b|strong|i|em|del|s|strike|sub|sup|mark|kbd)\b[^<>]*>/i;

const escapeOutsideAllowedTags = (text: string) => {
    let out = '';
    let i = 0;
    while (i < text.length) {
        const ch = text[i];
        if (ch === '<') {
            const tag = ALLOWED_INLINE_TAG.exec(text.slice(i));
            if (tag) {
                out += tag[0];
                i += tag[0].length;
                continue;
            }
            out += '&lt;';
        } else if (ch === '&') {
            out += '&amp;';
        } else if (ch === '>') {
            out += '&gt;';
        } else {
            out += ch;
        }
        i++;
    }
    return out;
};

const SAFE_URL = /^(https?:|mailto:|\/|#|\.)/i;

// Private-use characters mark where inline code spans go back in; they never occur in lesson text
const CODE_OPEN = String.fromCharCode(0xe000);
const CODE_CLOSE = String.fromCharCode(0xe001);
const CODE_PLACEHOLDER_RE = new RegExp(`${CODE_OPEN}(\\d+)${CODE_CLOSE}`, 'g');
const NBSP = String.fromCharCode(0xa0);

interface ListItem {
    indent: number;
    type: 'ul' | 'ol';
    marker: string;
    html: string;
}

const LIST_CLASS = { ul: 'list-disc pl-5 my-1 space-y-1', ol: 'list-decimal pl-5 my-1 space-y-1' };

// Consecutive list lines as nested <ul>/<ol>: a line indented deeper than the one before belongs inside it.
// Each item remembers its bullet character so an edited list is written back with the same one.
const renderListItems = (items: ListItem[]): string => {
    let i = 0;
    const renderLevel = (indent: number): string => {
        const type = items[i].type;
        let html = `<${type} class="${LIST_CLASS[type]}">`;
        while (i < items.length && items[i].indent >= indent) {
            const item = items[i];
            i++;
            let li = `<li data-marker="${item.type === 'ul' ? escapeAttr(item.marker) : ''}">${item.html}`;
            while (i < items.length && items[i].indent > indent) li += renderLevel(items[i].indent);
            html += `${li}</li>`;
        }
        return `${html}</${type}>`;
    };
    let out = '';
    while (i < items.length) out += renderLevel(items[i].indent);
    return out;
};

// Convert markdown symbols into clean visual HTML for WYSIWYG
export const markdownToHtml = (md: string = ''): string => {
    if (!md) return '';

    // 1. Inline code first, so nothing inside it is treated as markdown or HTML
    const codeSpans: string[] = [];
    let text = md.replace(/`([^`\n]+)`/g, (_, code: string) => {
        codeSpans.push(`<code style="background-color: rgba(147, 51, 234, 0.1); color: #7e22ce; padding: 2px 5px; border-radius: 4px; font-family: monospace;">${escapeHtml(code)}</code>`);
        return `${CODE_OPEN}${codeSpans.length - 1}${CODE_CLOSE}`;
    });

    // 2. Text is text: escape any HTML except the inline tags the editor produces
    text = escapeOutsideAllowedTags(text);

    // 3. Bold, strikethrough, links
    text = text.replace(/\*\*(.*?)\*\*/g, '<strong>$1</strong>');
    text = text.replace(/__(.*?)__/g, '<strong>$1</strong>');
    text = text.replace(/~~(.*?)~~/g, '<del>$1</del>');
    text = text.replace(/\[([^\]\n]+)\]\(([^)\s]+)\)/g, (whole, label: string, href: string) =>
        SAFE_URL.test(href) ? `<a href="${escapeAttr(href)}">${label}</a>` : whole
    );

    // 4. Line by line: lists (nested by indentation), and blank lines kept as paragraph breaks
    const lines = text.split('\n');
    const result: { html: string; isList: boolean }[] = [];
    let listItems: ListItem[] = [];

    const flushList = () => {
        if (listItems.length === 0) return;
        result.push({ html: renderListItems(listItems), isList: true });
        listItems = [];
    };

    const italic = (s: string) => s.replace(/(?<!\*)\*([^*\n]+)\*(?!\*)/g, '<em>$1</em>');

    for (const line of lines) {
        const trimmed = line.trim();
        const indent = line.replace(/\t/g, '    ').length - line.replace(/\t/g, '    ').trimStart().length;
        const bulletMatch = /^(\*|-|\+|•)\s+(.*)$/.exec(trimmed);
        const orderMatch = /^(\d+)\.\s+(.*)$/.exec(trimmed);

        if (bulletMatch) {
            listItems.push({ indent, type: 'ul', marker: bulletMatch[1], html: italic(bulletMatch[2]) });
        } else if (orderMatch) {
            listItems.push({ indent, type: 'ol', marker: '1.', html: italic(orderMatch[2]) });
        } else {
            flushList();
            result.push({ html: trimmed === '' ? '' : italic(line), isList: false });
        }
    }
    flushList();

    // Join with <br/>, except right after a list (the list element already ends the line)
    let html = '';
    result.forEach((part, idx) => {
        if (idx > 0 && !result[idx - 1].isList) html += '<br/>';
        html += part.html;
    });

    return html.replace(CODE_PLACEHOLDER_RE, (_, n: string) => codeSpans[Number(n)]);
};

// Convert innerHTML back to clean Markdown with accurate DOM traversal
export const htmlToMarkdown = (html: string = ''): string => {
    if (!html) return '';

    const tempDiv = document.createElement('div');
    tempDiv.innerHTML = html;

    const serializeList = (list: HTMLElement, indent: string): string => {
        const ordered = list.tagName.toLowerCase() === 'ol';
        const lis = Array.from(list.children).filter(c => c.tagName.toLowerCase() === 'li');
        return lis.map((li, idx) => {
            const marker = ordered ? `${idx + 1}.` : (li.getAttribute('data-marker') || '*');
            const children = Array.from(li.childNodes);
            const isList = (n: Node) => n.nodeType === Node.ELEMENT_NODE && /^(ul|ol)$/i.test((n as HTMLElement).tagName);
            const text = children.filter(n => !isList(n)).map(serializeNode).join('').trim();
            const nested = children.filter(isList)
                .map(n => serializeList(n as HTMLElement, indent + ' '.repeat(marker.length + 1)))
                .filter(Boolean);
            return [`${indent}${marker} ${text}`, ...nested].join('\n');
        }).join('\n');
    };

    const serializeNode = (node: Node): string => {
        if (node.nodeType === Node.TEXT_NODE) {
            return (node.textContent || '').split(NBSP).join(' ');
        }
        if (node.nodeType !== Node.ELEMENT_NODE) return '';

        const el = node as HTMLElement;
        const tagName = el.tagName.toLowerCase();

        // Lists: one line per item, nested lists indented under their item
        if (tagName === 'ul' || tagName === 'ol') {
            return `${serializeList(el, '')}\n`;
        }
        if (tagName === 'li') {
            return `* ${Array.from(el.childNodes).map(serializeNode).join('').trim()}\n`;
        }

        const inner = Array.from(el.childNodes).map(serializeNode).join('');

        if (tagName === 'span' && (el.style.fontSize || el.style.color)) {
            let styles = '';
            if (el.style.fontSize) styles += `font-size: ${el.style.fontSize};`;
            if (el.style.color) styles += ` color: ${el.style.color};`;
            return `<span style="${styles.trim()}">${inner}</span>`;
        }

        if (tagName === 'font') {
            const size = el.getAttribute('size');
            const pxMap: Record<string, string> = { '1': '10px', '2': '12px', '3': '14px', '4': '16px', '5': '18px', '6': '24px', '7': '32px' };
            const fontSize = pxMap[size || ''] || el.style.fontSize;
            if (fontSize) {
                return `<span style="font-size: ${fontSize}">${inner}</span>`;
            }
            return inner;
        }

        if (tagName === 'strong' || tagName === 'b') return inner.trim() ? `**${inner}**` : inner;
        if (tagName === 'em' || tagName === 'i') return inner.trim() ? `*${inner}*` : inner;
        if (tagName === 'del' || tagName === 's' || tagName === 'strike') return inner.trim() ? `~~${inner}~~` : inner;
        if (tagName === 'u') return inner.trim() ? `<u>${inner}</u>` : inner;
        if (tagName === 'code') return `\`${el.textContent || ''}\``;
        if (tagName === 'br') return '\n';
        if (tagName === 'a') {
            const href = el.getAttribute('href') || '';
            return href && SAFE_URL.test(href) ? `[${inner}](${href.replace(/\s/g, '%20').replace(/\)/g, '%29')})` : inner;
        }

        // Alignment check
        const align = el.getAttribute('align') || el.style.textAlign;
        if (align === 'center') return `<div align="center">${inner.trim()}</div>`;
        if (align === 'right') return `<div align="right">${inner.trim()}</div>`;
        if (align === 'left' || align === 'justify') return inner.trim();

        if (tagName === 'p') return `${inner}\n\n`;
        // Chrome wraps each new line typed after Enter in a <div>
        if (tagName === 'div') return inner === '\n' ? '\n' : `\n${inner}`;

        return inner;
    };

    let md = Array.from(tempDiv.childNodes).map(serializeNode).join('');
    // Normalize excessive newlines (keep at most 2 newlines)
    md = md.replace(/\n{3,}/g, '\n\n').replace(/^\n+|\s+$/g, '');
    return md;
};

export const RichTextEditable: React.FC<RichTextEditableProps> = ({
    value,
    onChange,
    placeholder = 'Nhập nội dung...',
    className = '',
    fontSize,
    isDarkTheme = false
}) => {
    const editorRef = useRef<HTMLDivElement>(null);
    // Markdown the DOM currently shows, and the HTML we last wrote or read: used to tell real edits
    // from focus/blur, and to redraw when the value changes from outside (undo, redo)
    const shownMarkdownRef = useRef<string | null>(null);
    const knownHtmlRef = useRef('');

    useEffect(() => {
        const el = editorRef.current;
        if (!el) return;
        if (shownMarkdownRef.current === value) return;
        el.innerHTML = markdownToHtml(value);
        knownHtmlRef.current = el.innerHTML;
        shownMarkdownRef.current = value;
    }, [value]);

    const emitIfEdited = () => {
        const el = editorRef.current;
        if (!el) return;
        if (el.innerHTML === knownHtmlRef.current) return; // nothing was typed or formatted
        knownHtmlRef.current = el.innerHTML;
        const md = htmlToMarkdown(el.innerHTML);
        if (md === shownMarkdownRef.current) return;
        shownMarkdownRef.current = md;
        onChange(md);
    };

    return (
        <div
            ref={editorRef}
            contentEditable
            suppressContentEditableWarning
            onInput={emitIfEdited}
            onBlur={emitIfEdited}
            data-placeholder={placeholder}
            style={{ fontSize: fontSize || undefined }}
            className={`outline-none min-h-[1.5rem] leading-relaxed cursor-text whitespace-pre-wrap select-text ${
                isDarkTheme ? 'text-white/90 focus:text-white' : 'text-slate-800 focus:text-slate-900'
            } empty:before:content-[attr(data-placeholder)] empty:before:text-slate-400 empty:before:pointer-events-none ${className}`}
        />
    );
};
