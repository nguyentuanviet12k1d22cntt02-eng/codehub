import React, { useEffect, useRef } from 'react';
import { CheckCircle2, AlertCircle, Info, X } from 'lucide-react';
import type { StudioDialogs } from '../useStudioDialogs';

interface StudioDialogLayerProps {
    dialogs: StudioDialogs;
    isDarkTheme: boolean;
}

// Toasts (bottom right) and the confirmation box of the studio
export const StudioDialogLayer: React.FC<StudioDialogLayerProps> = ({ dialogs, isDarkTheme }) => {
    const { toasts, dismiss, pendingConfirm, answerConfirm } = dialogs;
    const confirmButtonRef = useRef<HTMLButtonElement>(null);

    useEffect(() => {
        if (!pendingConfirm) return;
        confirmButtonRef.current?.focus();
        const onKey = (e: KeyboardEvent) => {
            if (e.key === 'Escape') {
                e.preventDefault();
                answerConfirm(false);
            }
        };
        window.addEventListener('keydown', onKey);
        return () => window.removeEventListener('keydown', onKey);
    }, [pendingConfirm, answerConfirm]);

    return (
        <>
            <div className="fixed bottom-20 right-5 z-[100002] flex flex-col gap-2 w-[min(26rem,calc(100vw-2.5rem))]" aria-live="polite">
                {toasts.map(t => (
                    <div
                        key={t.id}
                        role={t.kind === 'error' ? 'alert' : 'status'}
                        className={`flex items-start gap-2 rounded-lg border px-3 py-2.5 text-xs font-semibold shadow-xl ${
                            t.kind === 'error'
                                ? isDarkTheme ? 'bg-rose-950 border-rose-800 text-rose-100' : 'bg-rose-50 border-rose-200 text-rose-800'
                                : t.kind === 'success'
                                    ? isDarkTheme ? 'bg-emerald-950 border-emerald-800 text-emerald-100' : 'bg-emerald-50 border-emerald-200 text-emerald-800'
                                    : isDarkTheme ? 'bg-[#181820] border-white/10 text-white' : 'bg-white border-slate-200 text-slate-800'
                        }`}
                    >
                        {t.kind === 'error' ? <AlertCircle className="w-4 h-4 flex-shrink-0" />
                            : t.kind === 'success' ? <CheckCircle2 className="w-4 h-4 flex-shrink-0" />
                                : <Info className="w-4 h-4 flex-shrink-0" />}
                        <span className="flex-1 whitespace-pre-line leading-relaxed">{t.text}</span>
                        {t.action && (
                            <button
                                type="button"
                                onClick={() => { t.action?.run(); dismiss(t.id); }}
                                className="font-bold underline underline-offset-2 cursor-pointer flex-shrink-0"
                            >
                                {t.action.label}
                            </button>
                        )}
                        <button type="button" onClick={() => dismiss(t.id)} className="opacity-60 hover:opacity-100 cursor-pointer flex-shrink-0" title="Đóng">
                            <X className="w-3.5 h-3.5" />
                        </button>
                    </div>
                ))}
            </div>

            {pendingConfirm && (
                <div
                    className="fixed inset-0 z-[100003] bg-black/50 flex items-center justify-center p-4"
                    onClick={() => answerConfirm(false)}
                >
                    <div
                        role="alertdialog"
                        aria-modal="true"
                        aria-labelledby="studio-confirm-title"
                        onClick={(e) => e.stopPropagation()}
                        className={`w-full max-w-md rounded-lg border p-5 shadow-2xl space-y-3 ${
                            isDarkTheme ? 'bg-[#181820] border-white/10 text-white' : 'bg-white border-slate-200 text-slate-900'
                        }`}
                    >
                        <h3 id="studio-confirm-title" className="text-sm font-bold">{pendingConfirm.title}</h3>
                        <p className={`text-xs leading-relaxed whitespace-pre-line ${isDarkTheme ? 'text-slate-300' : 'text-slate-600'}`}>
                            {pendingConfirm.message}
                        </p>
                        <div className="flex justify-end gap-2 pt-1">
                            <button
                                type="button"
                                onClick={() => answerConfirm(false)}
                                className={`px-3.5 py-1.5 rounded-[4px] border text-xs font-semibold cursor-pointer ${
                                    isDarkTheme ? 'border-white/10 hover:bg-white/10' : 'border-slate-200 hover:bg-slate-50'
                                }`}
                            >
                                {pendingConfirm.cancelLabel || 'Hủy'}
                            </button>
                            <button
                                ref={confirmButtonRef}
                                type="button"
                                onClick={() => answerConfirm(true)}
                                className={`px-3.5 py-1.5 rounded-[4px] text-xs font-bold text-white cursor-pointer ${
                                    pendingConfirm.danger ? 'bg-rose-600 hover:bg-rose-700' : 'bg-purple-600 hover:bg-purple-700'
                                }`}
                            >
                                {pendingConfirm.confirmLabel}
                            </button>
                        </div>
                    </div>
                </div>
            )}
        </>
    );
};
