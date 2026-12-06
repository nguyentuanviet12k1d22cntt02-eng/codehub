import { useCallback, useRef, useState } from 'react';

// In-page notices and confirmations for the studio, instead of the browser's alert()/confirm(),
// which block the page and look different from the rest of the editor.

export interface StudioToast {
    id: number;
    kind: 'success' | 'error' | 'info';
    text: string;
    action?: { label: string; run: () => void };
}

export interface StudioConfirmRequest {
    title: string;
    message: string;
    confirmLabel: string;
    cancelLabel?: string;
    danger?: boolean;
}

interface PendingConfirm extends StudioConfirmRequest {
    resolve: (ok: boolean) => void;
}

export interface StudioDialogs {
    toasts: StudioToast[];
    notify: (kind: StudioToast['kind'], text: string, options?: { action?: StudioToast['action']; durationMs?: number }) => void;
    dismiss: (id: number) => void;
    pendingConfirm: PendingConfirm | null;
    confirm: (request: StudioConfirmRequest) => Promise<boolean>;
    answerConfirm: (ok: boolean) => void;
}

export const useStudioDialogs = (): StudioDialogs => {
    const [toasts, setToasts] = useState<StudioToast[]>([]);
    const [pendingConfirm, setPendingConfirm] = useState<PendingConfirm | null>(null);
    const nextId = useRef(1);

    const dismiss = useCallback((id: number) => {
        setToasts(list => list.filter(t => t.id !== id));
    }, []);

    const notify = useCallback<StudioDialogs['notify']>((kind, text, options = {}) => {
        const id = nextId.current++;
        setToasts(list => [...list.slice(-3), { id, kind, text, action: options.action }]);
        // Errors stay until closed; other notices go away by themselves
        const duration = options.durationMs ?? (kind === 'error' ? 0 : options.action ? 8000 : 4000);
        if (duration > 0) window.setTimeout(() => dismiss(id), duration);
    }, [dismiss]);

    const confirm = useCallback((request: StudioConfirmRequest) => new Promise<boolean>(resolve => {
        setPendingConfirm({ ...request, resolve });
    }), []);

    const answerConfirm = useCallback((ok: boolean) => {
        setPendingConfirm(current => {
            current?.resolve(ok);
            return null;
        });
    }, []);

    return { toasts, notify, dismiss, pendingConfirm, confirm, answerConfirm };
};
