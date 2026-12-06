// Formatting commands for the rich-text fields (RichTextEditable) of the studio: they act on the current
// selection and then fire an input event so the edited field saves its new content.
export const applyRichTextFormat = (command: string, value?: string) => {
    if (command === 'fontSize') {
        const selection = window.getSelection();
        if (selection && selection.rangeCount > 0) {
            const range = selection.getRangeAt(0);
            if (!range.collapsed) {
                let container: Node | null = range.commonAncestorContainer;
                if (container && container.nodeType === Node.TEXT_NODE) {
                    container = container.parentElement;
                }
                const activeEditable = (container as HTMLElement)?.closest('[contenteditable="true"]') as HTMLElement;
                if (activeEditable) {
                    const span = document.createElement('span');
                    span.style.fontSize = value || '16px';
                    try {
                        span.appendChild(range.extractContents());
                        range.insertNode(span);
                        selection.removeAllRanges();
                        const newRange = document.createRange();
                        newRange.selectNodeContents(span);
                        selection.addRange(newRange);
                    } catch (err) {
                        console.error('Error applying font size:', err);
                    }
                    activeEditable.dispatchEvent(new Event('input', { bubbles: true }));
                    return;
                }
            }
        }
        return;
    }

    if (command === 'insertUnorderedList' || command === 'insertOrderedList') {
        const selection = window.getSelection();
        if (selection && selection.rangeCount > 0) {
            const range = selection.getRangeAt(0);
            let container: Node | null = range.commonAncestorContainer;
            if (container && container.nodeType === Node.TEXT_NODE) {
                container = container.parentElement;
            }
            const activeEditable = (container as HTMLElement)?.closest('[contenteditable="true"]') as HTMLElement;
            if (activeEditable) {
                const listTag = command === 'insertUnorderedList' ? 'ul' : 'ol';
                const listClass = command === 'insertUnorderedList' ? 'list-disc pl-5 my-1 space-y-1' : 'list-decimal pl-5 my-1 space-y-1';
                const existingList = (container as HTMLElement)?.closest('ul, ol') as HTMLElement;

                if (existingList && activeEditable.contains(existingList)) {
                    // Toggle off: unwrap list items
                    const lis = Array.from(existingList.querySelectorAll('li'));
                    const frag = document.createDocumentFragment();
                    lis.forEach((li, idx) => {
                        while (li.firstChild) frag.appendChild(li.firstChild);
                        if (idx < lis.length - 1) frag.appendChild(document.createElement('br'));
                    });
                    existingList.parentNode?.replaceChild(frag, existingList);
                } else {
                    // Convert selected contents or activeEditable into bullet list
                    const isWholeBlock = range.collapsed || activeEditable.innerText.trim() === range.toString().trim();
                    const sourceHtml = isWholeBlock ? activeEditable.innerHTML : (() => {
                        const d = document.createElement('div');
                        d.appendChild(range.cloneContents());
                        return d.innerHTML;
                    })();

                    const temp = document.createElement('div');
                    temp.innerHTML = sourceHtml;
                    const lines = temp.innerHTML.split(/<br\s*\/?>|\n/gi).map(l => l.trim()).filter(Boolean);

                    const listEl = document.createElement(listTag);
                    listEl.className = listClass;

                    if (lines.length > 0) {
                        lines.forEach(line => {
                            const li = document.createElement('li');
                            li.innerHTML = line;
                            listEl.appendChild(li);
                        });
                    } else {
                        const li = document.createElement('li');
                        li.innerHTML = sourceHtml || '&nbsp;';
                        listEl.appendChild(li);
                    }

                    if (isWholeBlock) {
                        activeEditable.innerHTML = '';
                        activeEditable.appendChild(listEl);
                    } else {
                        range.deleteContents();
                        range.insertNode(listEl);
                    }
                }

                activeEditable.dispatchEvent(new Event('input', { bubbles: true }));
                return;
            }
        }
    }

    if (command === 'code') {
        const selection = window.getSelection();
        if (selection && selection.rangeCount > 0) {
            const range = selection.getRangeAt(0);
            const selectedText = range.toString();
            let anchor: Node | null = range.commonAncestorContainer;
            if (anchor && anchor.nodeType === Node.TEXT_NODE) anchor = anchor.parentElement;
            const codeEditable = (anchor as HTMLElement | null)?.closest('[contenteditable="true"]') as HTMLElement | null;
            if (selectedText && codeEditable) {
                const codeNode = document.createElement('code');
                codeNode.style.backgroundColor = 'rgba(147, 51, 234, 0.1)';
                codeNode.style.color = '#7e22ce';
                codeNode.style.padding = '2px 5px';
                codeNode.style.borderRadius = '4px';
                codeNode.style.fontFamily = 'monospace';
                codeNode.textContent = selectedText;
                range.deleteContents();
                range.insertNode(codeNode);
                codeEditable.dispatchEvent(new Event('input', { bubbles: true }));
            }
        }
        return;
    }

    if (command === 'justifyLeft' || command === 'justifyCenter' || command === 'justifyRight') {
        const selection = window.getSelection();
        if (selection && selection.anchorNode) {
            let targetEl = selection.anchorNode as HTMLElement;
            if (targetEl.nodeType === Node.TEXT_NODE) {
                targetEl = targetEl.parentElement as HTMLElement;
            }
            const alignTarget = targetEl?.closest('[contenteditable="true"]') as HTMLElement;
            if (alignTarget) {
                const alignValue = command === 'justifyCenter' ? 'center' : command === 'justifyRight' ? 'right' : 'left';
                const innerAlignDiv = targetEl.closest('div[align], div[style*="text-align"]') as HTMLElement;

                if (innerAlignDiv && alignTarget.contains(innerAlignDiv)) {
                    if (alignValue === 'left') {
                        innerAlignDiv.removeAttribute('align');
                        innerAlignDiv.style.textAlign = '';
                    } else {
                        innerAlignDiv.setAttribute('align', alignValue);
                    }
                } else if (alignValue !== 'left') {
                    document.execCommand(command, false, value);
                } else {
                    document.execCommand('justifyLeft', false, value);
                }

                alignTarget.dispatchEvent(new Event('input', { bubbles: true }));
                return;
            }
        }
    }

    document.execCommand(command, false, value);

    // Immediately notify active contenteditable
    const sel = window.getSelection();
    if (sel && sel.anchorNode) {
        let tEl = sel.anchorNode as HTMLElement;
        if (tEl.nodeType === Node.TEXT_NODE) {
            tEl = tEl.parentElement as HTMLElement;
        }
        const activeEditable = tEl?.closest('[contenteditable="true"]') as HTMLElement;
        if (activeEditable) {
            activeEditable.dispatchEvent(new Event('input', { bubbles: true }));
        }
    }
};
