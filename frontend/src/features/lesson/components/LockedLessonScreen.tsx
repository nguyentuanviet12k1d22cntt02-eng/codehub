import React from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Lock } from 'lucide-react';
import type { LockedLessonInfo } from '../services/lessonAccess';

/** Màn hình khi mở bài đang khoá bằng URL (Lesson, Quiz, Practice, ModulePracticeSelect). */
export const LockedLessonScreen: React.FC<{ info: LockedLessonInfo }> = ({ info }) => {
    const navigate = useNavigate();
    const guest = info.code === 'LOGIN_REQUIRED';
    const backHref = info.courseId ? `/course/${info.courseId}` : '/dashboard';
    return (
        <main className="bg-bg-primary text-text-primary min-h-screen flex items-center justify-center p-6 font-sans">
            <section
                aria-labelledby="locked-lesson-title"
                className="max-w-md w-full rounded-2xl border border-border-custom bg-bg-secondary p-8 flex flex-col items-center gap-4 text-center shadow-sm"
            >
                <div className="w-12 h-12 rounded-full bg-bg-tertiary flex items-center justify-center text-text-secondary">
                    <Lock className="w-6 h-6" aria-hidden="true" />
                </div>
                <h1 id="locked-lesson-title" className="text-lg font-bold m-0">
                    {guest ? 'Đăng nhập để học bài này' : 'Bài học này đang bị khoá'}
                </h1>
                <p className="text-sm text-text-secondary m-0">
                    {guest
                        ? 'Bạn có thể xem bài đầu tiên và các bài miễn phí. Đăng nhập để học tiếp và lưu tiến độ.'
                        : info.blockedBy
                        ? <>Hãy hoàn thành bài <strong className="text-text-primary">«{info.blockedBy.title}»</strong> trước để mở bài này.</>
                        : 'Hãy hoàn thành các bài trước để mở bài này.'}
                </p>
                <div className="flex flex-col sm:flex-row gap-3 w-full mt-2">
                    {guest ? (
                        <button
                            type="button"
                            onClick={() => navigate('/login')}
                            className="flex-1 min-h-11 rounded-xl bg-accent-custom hover:bg-accent-hover text-white text-sm font-semibold"
                        >
                            Đăng nhập
                        </button>
                    ) : info.blockedBy && (
                        <button
                            type="button"
                            onClick={() => navigate(`/lesson/${info.blockedBy!.id}`)}
                            className="flex-1 min-h-11 rounded-xl bg-accent-custom hover:bg-accent-hover text-white text-sm font-semibold"
                        >
                            Tới bài đang học
                        </button>
                    )}
                    <Link
                        to={backHref}
                        className="flex-1 min-h-11 rounded-xl border border-border-custom bg-bg-tertiary text-sm font-semibold inline-flex items-center justify-center text-text-primary"
                    >
                        Về khoá học
                    </Link>
                </div>
            </section>
        </main>
    );
};
