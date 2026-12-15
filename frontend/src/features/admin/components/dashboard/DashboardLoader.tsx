import { useEffect, useRef, useState } from 'react';
import { Flag } from 'lucide-react';

export interface LoaderMessage {
    from: number;
    text: string;
}

interface DashboardLoaderProps {
    /** True once the dashboard data has arrived (or failed); the runner then sprints to the flag. */
    finished: boolean;
    /** Called after the runner has reached 100% and celebrated. */
    onFinish: () => void;
    eyebrow?: string;
    title?: string;
    messages?: LoaderMessage[];
}

/** While waiting, progress creeps towards this value and never passes it. */
const WAIT_CEILING = 92;
/** Seconds for the waiting curve to cover about 63% of the way to the ceiling. */
const WAIT_TIME_CONSTANT = 1.6;
const CELEBRATE_MS = 700;

const DEFAULT_MESSAGES: LoaderMessage[] = [
    { from: 0, text: 'Đang đếm học viên…' },
    { from: 30, text: 'Đang gom lượt nộp bài…' },
    { from: 60, text: 'Đang vẽ biểu đồ…' },
    { from: 85, text: 'Sắp xong rồi…' },
];

function messageFor(progress: number, done: boolean, messages: LoaderMessage[]) {
    if (done) return 'Xong rồi!';
    return [...messages].reverse().find((message) => progress >= message.from)?.text ?? messages[0]?.text ?? 'Đang tải…';
}

const RUN_SHEET = `${import.meta.env.BASE_URL}mascots/rabbit/run/run-sheet.webp`;

/** The app's rabbit mascot running: six frames from the "run" sheet, flipped by CSS steps(). */
function RunnerRabbit() {
    return (
        <div className="relative h-full w-full" aria-hidden="true">
            <span className="runner-ground absolute bottom-0 left-1/2 h-2.5 w-[70%] -translate-x-1/2 rounded-[50%] bg-indigo-900/15 blur-[2px] dark:bg-black/40" />
            <span className="rabbit-run-sprite absolute inset-0 block" style={{ backgroundImage: `url(${RUN_SHEET})` }} />
        </div>
    );
}

/**
 * First-load screen for the admin overview: a mascot runs along the progress bar.
 * The bar only reaches the flag after the data has actually arrived.
 */
export function DashboardLoader({
    finished,
    onFinish,
    eyebrow = 'Trung tâm điều hành',
    title = 'Đang chuẩn bị bảng điều khiển',
    messages = DEFAULT_MESSAGES,
}: DashboardLoaderProps) {
    const [progress, setProgress] = useState(0);
    const [celebrating, setCelebrating] = useState(false);
    const finishedRef = useRef(finished);
    const onFinishRef = useRef(onFinish);

    useEffect(() => {
        finishedRef.current = finished;
        onFinishRef.current = onFinish;
    }, [finished, onFinish]);

    useEffect(() => {
        const start = performance.now();
        let last = start;
        let value = 0;
        let frame = 0;
        let timer = 0;

        const tick = (now: number) => {
            const elapsed = (now - start) / 1000;
            const delta = Math.min(0.1, (now - last) / 1000);
            last = now;

            if (finishedRef.current) {
                // Sprint to the flag: covers what is left in roughly half a second.
                value = Math.min(100, value + Math.max(40, (100 - value) * 4) * delta);
            } else {
                value = Math.max(value, WAIT_CEILING * (1 - Math.exp(-elapsed / WAIT_TIME_CONSTANT)));
            }
            setProgress(value);

            if (value >= 100) {
                setCelebrating(true);
                timer = window.setTimeout(() => onFinishRef.current(), CELEBRATE_MS);
                return;
            }
            frame = requestAnimationFrame(tick);
        };

        frame = requestAnimationFrame(tick);
        return () => {
            cancelAnimationFrame(frame);
            window.clearTimeout(timer);
        };
    }, []);

    const rounded = Math.floor(progress);

    return (
        <div className="mx-auto flex min-h-[68vh] w-full max-w-[1480px] items-center justify-center px-2" role="status" aria-live="polite">
            <div className="relative w-full max-w-xl overflow-hidden rounded-[32px] border border-white/70 bg-[linear-gradient(135deg,#ffffff_0%,#f5f3ff_55%,#e0f2fe_100%)] px-6 pb-8 pt-9 text-center shadow-[0_30px_80px_-48px_rgba(67,56,202,0.55)] dark:border-white/10 dark:bg-[linear-gradient(135deg,#0f1226_0%,#161a3d_52%,#0b2234_100%)] sm:px-10">
                <div className="absolute -left-16 -top-16 h-48 w-48 rounded-full bg-violet-300/30 blur-3xl dark:bg-violet-600/20" aria-hidden="true" />
                <div className="absolute -bottom-20 -right-10 h-56 w-56 rounded-full bg-sky-300/30 blur-3xl dark:bg-sky-500/15" aria-hidden="true" />

                <div className="relative">
                    <p className="text-[10px] font-extrabold uppercase tracking-[0.18em] text-violet-600 dark:text-violet-300">{eyebrow}</p>
                    <h2 className="mt-2 text-xl font-black tracking-[-0.03em] text-slate-900 dark:text-white sm:text-2xl">{title}</h2>

                    {/* Track: the mascot rides on top, the flag waits at the end. */}
                    <div className="relative mx-auto mt-8 px-12">
                        <div className="relative h-[124px]">
                            <Flag
                                className={`absolute bottom-3 right-[-14px] h-7 w-7 text-emerald-500 ${celebrating ? 'runner-flag-wave' : ''}`}
                                strokeWidth={2.4}
                                aria-hidden="true"
                            />
                            <div
                                className="absolute bottom-0 h-[120px] w-[100px] -translate-x-1/2"
                                style={{ left: `${progress}%` }}
                            >
                                <div className={`h-full w-full ${celebrating ? 'runner-celebrate' : 'runner-running'}`}>
                                    <RunnerRabbit />
                                </div>
                                {!celebrating && (
                                    <span className="pointer-events-none absolute bottom-1 left-0" aria-hidden="true">
                                        <span className="runner-dust absolute h-2 w-2 rounded-full bg-violet-300/80 dark:bg-violet-400/50" />
                                        <span className="runner-dust runner-dust-late absolute h-1.5 w-1.5 rounded-full bg-sky-300/80 dark:bg-sky-400/50" />
                                    </span>
                                )}
                            </div>
                        </div>

                        <div
                            className="relative h-3.5 overflow-hidden rounded-full bg-slate-200/70 shadow-inner dark:bg-white/10"
                            role="progressbar"
                            aria-valuemin={0}
                            aria-valuemax={100}
                            aria-valuenow={rounded}
                            aria-label="Tiến độ tải dữ liệu"
                        >
                            <div
                                className="runner-fill h-full rounded-full bg-gradient-to-r from-violet-500 via-indigo-500 to-sky-400"
                                style={{ width: `${progress}%` }}
                            />
                        </div>
                    </div>

                    <div className="mt-5 flex items-baseline justify-center gap-3">
                        <span className="text-3xl font-black tabular-nums tracking-[-0.04em] text-slate-900 dark:text-white">
                            {rounded}
                            <span className="text-lg">%</span>
                        </span>
                    </div>
                    <p className="mt-1 text-sm font-semibold text-slate-500 dark:text-slate-300">{messageFor(progress, celebrating, messages)}</p>
                </div>
            </div>
        </div>
    );
}
