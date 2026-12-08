import { useState, type ReactNode } from 'react';
import { useMutation } from '@tanstack/react-query';
import { LoaderCircle, X } from 'lucide-react';
import { adminApi } from '../../services/adminApi';
import { inputClass, primaryButton, secondaryButton } from './styles';
import { errorMessage, type LearnerDetail } from './types';

const MIN_PASSWORD = 6;

function Dialog({ title, description, onClose, children }: { title: string; description: string; onClose: () => void; children: ReactNode }) {
    return (
        <div
            className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/45 p-4 backdrop-blur-sm"
            role="dialog"
            aria-modal="true"
            aria-label={title}
            onKeyDown={event => { if (event.key === 'Escape') onClose(); }}
        >
            <div className="max-h-full w-full max-w-xl overflow-y-auto rounded-[24px] bg-white p-6 shadow-2xl dark:bg-[#131827]">
                <div className="flex items-start justify-between gap-4">
                    <div>
                        <h3 className="text-lg font-black text-text-primary">{title}</h3>
                        <p className="mt-1 text-xs text-text-tertiary">{description}</p>
                    </div>
                    <button type="button" onClick={onClose} aria-label="Đóng" className="flex h-9 w-9 shrink-0 cursor-pointer items-center justify-center rounded-xl text-slate-500 hover:bg-slate-100 dark:hover:bg-white/5">
                        <X className="h-4 w-4" aria-hidden="true" />
                    </button>
                </div>
                {children}
            </div>
        </div>
    );
}

function ErrorLine({ text }: { text: string }) {
    return (
        <p role="alert" className="rounded-xl bg-rose-50 px-3 py-2 text-xs font-semibold text-rose-700 dark:bg-rose-500/10 dark:text-rose-300">
            {text}
        </p>
    );
}

export function EditProfileDialog({ user, onClose, onSaved }: { user: LearnerDetail; onClose: () => void; onSaved: () => void }) {
    const [form, setForm] = useState({ username: user.username, email: user.email, role: user.role as string, gender: user.gender ?? '' });
    const save = useMutation({
        mutationFn: () => adminApi.updateUser(user.id, form),
        onSuccess: () => { onSaved(); onClose(); },
    });
    const set = (key: keyof typeof form) => (event: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) =>
        setForm(current => ({ ...current, [key]: event.target.value }));

    return (
        <Dialog title="Sửa hồ sơ" description="Thông tin tài khoản và quyền truy cập." onClose={onClose}>
            <form className="mt-5 grid gap-4 sm:grid-cols-2" onSubmit={event => { event.preventDefault(); save.mutate(); }}>
                <label className="text-xs font-bold text-text-secondary">Tên đăng nhập
                    <input required autoFocus value={form.username} onChange={set('username')} className={`mt-1.5 ${inputClass}`} />
                </label>
                <label className="text-xs font-bold text-text-secondary">Email
                    <input required type="email" value={form.email} onChange={set('email')} className={`mt-1.5 ${inputClass}`} />
                </label>
                <label className="text-xs font-bold text-text-secondary">Vai trò
                    <select value={form.role} onChange={set('role')} className={`mt-1.5 ${inputClass}`}>
                        <option value="STUDENT">Học viên</option>
                        <option value="TEACHER">Giảng viên</option>
                        <option value="ADMIN">Quản trị viên</option>
                    </select>
                </label>
                <label className="text-xs font-bold text-text-secondary">Giới tính
                    <select value={form.gender} onChange={set('gender')} className={`mt-1.5 ${inputClass}`}>
                        <option value="">Không xác định</option>
                        <option value="MALE">Nam</option>
                        <option value="FEMALE">Nữ</option>
                        <option value="OTHER">Khác</option>
                    </select>
                </label>
                {save.isError && <div className="sm:col-span-2"><ErrorLine text={errorMessage(save.error, 'Chưa lưu được hồ sơ. Hãy thử lại.')} /></div>}
                <div className="flex justify-end gap-3 sm:col-span-2">
                    <button type="button" onClick={onClose} className={secondaryButton}>Huỷ</button>
                    <button type="submit" disabled={save.isPending} className={primaryButton}>
                        {save.isPending && <LoaderCircle className="h-4 w-4 animate-spin" aria-hidden="true" />}
                        Lưu thay đổi
                    </button>
                </div>
            </form>
        </Dialog>
    );
}

export function ResetPasswordDialog({ user, onClose, onDone }: { user: LearnerDetail; onClose: () => void; onDone: () => void }) {
    const [password, setPassword] = useState('');
    const reset = useMutation({
        mutationFn: () => adminApi.resetUserPassword(user.id, password),
        onSuccess: () => { onDone(); onClose(); },
    });

    return (
        <Dialog title="Đặt lại mật khẩu" description={`Mật khẩu mới cho tài khoản “${user.username}”.`} onClose={onClose}>
            <form className="mt-5 flex flex-col gap-4" onSubmit={event => { event.preventDefault(); reset.mutate(); }}>
                <label className="text-xs font-bold text-text-secondary">Mật khẩu mới (ít nhất {MIN_PASSWORD} ký tự)
                    <input type="password" autoFocus autoComplete="new-password" minLength={MIN_PASSWORD} required value={password} onChange={event => setPassword(event.target.value)} className={`mt-1.5 ${inputClass}`} />
                </label>
                {reset.isError && <ErrorLine text={errorMessage(reset.error, 'Chưa đổi được mật khẩu. Hãy thử lại.')} />}
                <div className="flex justify-end gap-3">
                    <button type="button" onClick={onClose} className={secondaryButton}>Huỷ</button>
                    <button type="submit" disabled={reset.isPending} className={primaryButton}>
                        {reset.isPending && <LoaderCircle className="h-4 w-4 animate-spin" aria-hidden="true" />}
                        Đổi mật khẩu
                    </button>
                </div>
            </form>
        </Dialog>
    );
}
