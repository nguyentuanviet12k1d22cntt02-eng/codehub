import { Component, useEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { Canvas } from '@react-three/fiber';
import { Code2 } from 'lucide-react';
import { CodeGlyphScene } from './CodeGlyph3D';
import type { GlyphMood, StageControls } from './CodeGlyph3D';
import { supportsWebGL, useDarkTheme, useMediaQuery, useOnScreen } from './stageHooks';
const now = () => performance.now() / 1000;

/** Flat version of the 3D glyph for browsers without WebGL. */
function StaticMascot() {
    return (
        <div className="flex h-full items-center justify-center">
            <Code2 className="h-36 w-36 text-violet-600 drop-shadow-[0_20px_24px_rgba(79,70,229,0.35)] dark:text-violet-300" strokeWidth={2.6} aria-hidden="true" />
        </div>
    );
}

class StageErrorBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
    state = { failed: false };

    static getDerivedStateFromError() {
        return { failed: true };
    }

    componentDidCatch(error: unknown) {
        console.warn('3D code glyph failed, falling back to the flat version:', error);
    }

    render() {
        return this.state.failed ? <StaticMascot /> : this.props.children;
    }
}

interface HeroStage3DProps {
    /** Changes whenever the glyph should do a full spin (for example after "Làm mới"). */
    greetKey: number;
    mood: GlyphMood;
}

export default function HeroStage3D({ greetKey, mood }: HeroStage3DProps) {
    const [webgl] = useState(supportsWebGL);
    const reducedMotion = useMediaQuery('(prefers-reduced-motion: reduce)');
    const dark = useDarkTheme();
    const wrapper = useRef<HTMLDivElement>(null);
    const visible = useOnScreen(wrapper);
    const [touched, setTouched] = useState(false);
    const controls = useRef<StageControls>({
        look: { x: 0, y: 0 },
        spin: 0,
        dragging: false,
        burstStart: 0,
        burstEnd: 0,
    });
    const drag = useRef<{ pointerId: number; startX: number; startSpin: number; moved: boolean } | null>(null);

    // Spin once on mount, and again whenever the dashboard is refreshed.
    useEffect(() => {
        const delay = greetKey === 0 ? 0.5 : 0;
        controls.current.burstStart = now() + delay;
        controls.current.burstEnd = now() + delay + 1.4;
    }, [greetKey]);

    // The glyph tilts towards the pointer anywhere on the page, relative to the stage centre.
    useEffect(() => {
        if (reducedMotion) return;
        const onMove = (event: PointerEvent) => {
            const element = wrapper.current;
            if (!element) return;
            const rect = element.getBoundingClientRect();
            const clamp = (value: number) => Math.max(-1, Math.min(1, value));
            controls.current.look.x = clamp((event.clientX - (rect.left + rect.width / 2)) / (rect.width * 1.2));
            controls.current.look.y = clamp(-(event.clientY - (rect.top + rect.height * 0.35)) / (rect.height * 1.1));
        };
        window.addEventListener('pointermove', onMove, { passive: true });
        return () => window.removeEventListener('pointermove', onMove);
    }, [reducedMotion]);

    if (!webgl) {
        return (
            <div className="relative h-full w-full">
                <StaticMascot />
            </div>
        );
    }

    const onPointerDown = (event: React.PointerEvent<HTMLDivElement>) => {
        event.currentTarget.setPointerCapture(event.pointerId);
        drag.current = { pointerId: event.pointerId, startX: event.clientX, startSpin: controls.current.spin, moved: false };
        controls.current.dragging = true;
    };

    const onPointerMove = (event: React.PointerEvent<HTMLDivElement>) => {
        const state = drag.current;
        if (!state || state.pointerId !== event.pointerId) return;
        const dx = event.clientX - state.startX;
        if (Math.abs(dx) > 4) state.moved = true;
        controls.current.spin = state.startSpin + dx * 0.012;
    };

    const onPointerUp = (event: React.PointerEvent<HTMLDivElement>) => {
        const state = drag.current;
        if (!state || state.pointerId !== event.pointerId) return;
        if (!state.moved && now() > controls.current.burstEnd) {
            controls.current.burstStart = now();
            controls.current.burstEnd = now() + 1.4;
        }
        drag.current = null;
        controls.current.dragging = false;
        setTouched(true);
    };

    const frameloop = !visible ? 'never' : reducedMotion ? 'demand' : 'always';

    return (
        <div
            ref={wrapper}
            className="group/stage relative h-full w-full cursor-grab touch-pan-y select-none active:cursor-grabbing"
            onPointerDown={onPointerDown}
            onPointerMove={onPointerMove}
            onPointerUp={onPointerUp}
            onPointerCancel={onPointerUp}
            role="img"
            aria-label="Ký hiệu code 3D. Kéo ngang để xoay, nhấn để quay một vòng."
        >
            <StageErrorBoundary>
                <Canvas
                    frameloop={frameloop}
                    dpr={[1, 2]}
                    gl={{ antialias: true, alpha: true, powerPreference: 'high-performance' }}
                    camera={{ position: [0, 2.0, 7.7], fov: 30, near: 0.1, far: 50 }}
                    onCreated={({ camera }) => camera.lookAt(0, 1.55, 0)}
                    aria-hidden="true"
                >
                    <CodeGlyphScene controls={controls} dark={dark} animate={!reducedMotion} mood={mood} />
                </Canvas>
            </StageErrorBoundary>
            {!touched && (
                <span className="pointer-events-none absolute bottom-1 left-1/2 -translate-x-1/2 whitespace-nowrap rounded-full border border-white/70 bg-white/75 px-3 py-1 text-[10px] font-bold text-slate-600 shadow-sm backdrop-blur transition-opacity duration-300 group-hover/stage:opacity-100 dark:border-white/10 dark:bg-white/10 dark:text-slate-300 sm:opacity-0">
                    Kéo để xoay · Nhấn để quay một vòng
                </span>
            )}
        </div>
    );
}
