import { useEffect, useState } from 'react';
import type { RefObject } from 'react';

/** True when the browser can create a WebGL context (checked once per call site). */
export function supportsWebGL() {
    try {
        const canvas = document.createElement('canvas');
        return Boolean(canvas.getContext('webgl2') ?? canvas.getContext('webgl'));
    } catch {
        return false;
    }
}

export function useMediaQuery(query: string) {
    const [matches, setMatches] = useState(() => window.matchMedia(query).matches);
    useEffect(() => {
        const media = window.matchMedia(query);
        const onChange = () => setMatches(media.matches);
        media.addEventListener('change', onChange);
        return () => media.removeEventListener('change', onChange);
    }, [query]);
    return matches;
}

/** Follows the `dark` class the theme toggle puts on <html>. */
export function useDarkTheme() {
    const [dark, setDark] = useState(() => document.documentElement.classList.contains('dark'));
    useEffect(() => {
        const root = document.documentElement;
        const observer = new MutationObserver(() => setDark(root.classList.contains('dark')));
        observer.observe(root, { attributes: true, attributeFilter: ['class'] });
        return () => observer.disconnect();
    }, []);
    return dark;
}

/** True while the element is on screen and the tab is visible: used to pause 3D rendering. */
export function useOnScreen(ref: RefObject<HTMLElement | null>) {
    const [visible, setVisible] = useState(true);
    useEffect(() => {
        const element = ref.current;
        if (!element) return;
        let onScreen = true;
        const update = () => setVisible(onScreen && document.visibilityState === 'visible');
        const observer = new IntersectionObserver(([entry]) => {
            onScreen = entry.isIntersecting;
            update();
        });
        observer.observe(element);
        document.addEventListener('visibilitychange', update);
        return () => {
            observer.disconnect();
            document.removeEventListener('visibilitychange', update);
        };
    }, [ref]);
    return visible;
}
