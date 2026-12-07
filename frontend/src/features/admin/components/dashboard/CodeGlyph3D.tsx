import { useEffect, useMemo, useRef } from 'react';
import type { RefObject } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { mergeGeometries, mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { SceneEnvironment } from './SceneEnvironment';

/** Shared, mutable controls written by the stage (pointer, drag, clicks) and read every frame. */
export interface StageControls {
    /** Pointer position relative to the stage centre, each axis in [-1, 1]; y is up. */
    look: { x: number; y: number };
    /** Extra rotation around Y added by dragging, in radians. */
    spin: number;
    dragging: boolean;
    /** Window of a full 360° spin, in seconds (performance.now() / 1000). */
    burstStart: number;
    burstEnd: number;
}

/** How the dashboard is doing; the glyph reacts with colour and a periodic gesture. */
export type GlyphMood = 'good' | 'neutral' | 'concern';

interface CodeGlyphSceneProps {
    controls: RefObject<StageControls>;
    dark: boolean;
    animate: boolean;
    mood: GlyphMood;
}

/** Every GESTURE_PERIOD seconds the glyph hops (good) or shakes its head (concern). */
const GESTURE_PERIOD = 6;
const GESTURE_LENGTH = 0.9;

const MOOD_COLORS: Record<GlyphMood, { light: string; dark: string }> = {
    good: { light: '#8b5cf6', dark: '#a78bfa' },
    neutral: { light: '#8b5cf6', dark: '#a78bfa' },
    concern: { light: '#f59e0b', dark: '#fbbf24' },
};

type Point = [number, number];

const GLYPH_Y = 1.65;
const BASE_YAW = -0.16;
const BASE_PITCH = 0.08;
const STROKE_RADIUS = 0.17;
const STROKE_DEPTH = 0.34;
const now = () => performance.now() / 1000;
const easeInOutCubic = (x: number) => (x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2);

/** Map a point on a 24-unit icon grid (y down) to scene units centred on the glyph. */
const SCALE = 0.112;
const grid = (x: number, y: number): Point => [(x - 12) * SCALE, (12 - y) * SCALE];

/**
 * One chunky stroke: a stadium (rounded-end bar) extruded with a soft bevel, so it reads
 * as a solid 3D letter part with a flat face and rounded edges.
 */
function createStroke(from: Point, to: Point) {
    const length = Math.hypot(to[0] - from[0], to[1] - from[1]);
    const r = STROKE_RADIUS;
    const shape = new THREE.Shape();
    shape.moveTo(-length / 2, -r);
    shape.lineTo(length / 2, -r);
    shape.absarc(length / 2, 0, r, -Math.PI / 2, Math.PI / 2, false);
    shape.lineTo(-length / 2, r);
    shape.absarc(-length / 2, 0, r, Math.PI / 2, Math.PI * 1.5, false);

    const geometry = new THREE.ExtrudeGeometry(shape, {
        depth: STROKE_DEPTH,
        bevelEnabled: true,
        bevelThickness: 0.07,
        bevelSize: 0.06,
        bevelSegments: 6,
        curveSegments: 24,
    });
    geometry.translate(0, 0, -STROKE_DEPTH / 2);
    geometry.rotateZ(Math.atan2(to[1] - from[1], to[0] - from[0]));
    geometry.translate((from[0] + to[0]) / 2, (from[1] + to[1]) / 2, 0);
    return geometry;
}

/** Merge strokes into one piece and bake a gradient (along x, with a little y) into vertex colours. */
function createPiece(strokes: [Point, Point][], colors: [string, string]) {
    const parts = strokes.map(([from, to]) => createStroke(from, to));
    const joined = mergeGeometries(parts, false);
    parts.forEach((part) => part.dispose());
    if (!joined) throw new Error('Could not build the code glyph geometry.');
    // Weld shared vertices so normals are smooth across the bevel (no faceting).
    joined.deleteAttribute('uv');
    const merged = mergeVertices(joined, 1e-4);
    joined.dispose();
    merged.computeVertexNormals();
    merged.computeBoundingBox();
    const box = merged.boundingBox ?? new THREE.Box3();
    const start = new THREE.Color(colors[0]);
    const end = new THREE.Color(colors[1]);
    const color = new THREE.Color();
    const position = merged.getAttribute('position');
    const buffer = new Float32Array(position.count * 3);
    const width = Math.max(box.max.x - box.min.x, 0.001);
    const height = Math.max(box.max.y - box.min.y, 0.001);
    for (let i = 0; i < position.count; i += 1) {
        const tx = (position.getX(i) - box.min.x) / width;
        const ty = (box.max.y - position.getY(i)) / height;
        color.copy(start).lerp(end, THREE.MathUtils.clamp(tx * 0.6 + ty * 0.4, 0, 1));
        buffer.set([color.r, color.g, color.b], i * 3);
    }
    merged.setAttribute('color', new THREE.BufferAttribute(buffer, 3));
    return merged;
}

function createRadialTexture(inner: string, outer: string) {
    const size = 128;
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const context = canvas.getContext('2d');
    if (context) {
        const gradient = context.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
        gradient.addColorStop(0, inner);
        gradient.addColorStop(1, outer);
        context.fillStyle = gradient;
        context.fillRect(0, 0, size, size);
    }
    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    return texture;
}

type Language = 'cpp' | 'python' | 'js';

/** Language logos orbiting the glyph, drawn on a transparent canvas. */
const LANG_BADGES: { language: Language; phase: number }[] = [
    { language: 'python', phase: 0 },
    { language: 'js', phase: (Math.PI * 2) / 3 },
    { language: 'cpp', phase: (Math.PI * 4) / 3 },
];
const BADGE_SIZE = 0.62;
const ORBIT_RADIUS = 1.7;
const ORBIT_TILT = new THREE.Euler(1.3, 0, 0.28);

/** Draws a simplified language logo on a 100×100 grid (the canvas is scaled to fit). */
function drawLogo(context: CanvasRenderingContext2D, language: Language) {
    if (language === 'js') {
        // The JS logo is itself a yellow square.
        context.fillStyle = '#f7df1e';
        context.beginPath();
        context.roundRect(0, 0, 100, 100, 14);
        context.fill();
        context.fillStyle = '#1f1f1f';
        context.font = '800 46px "Plus Jakarta Sans", system-ui, sans-serif';
        context.textAlign = 'right';
        context.textBaseline = 'alphabetic';
        context.fillText('JS', 90, 88);
        return;
    }

    if (language === 'python') {
        const block = (x: number, y: number, w: number, h: number, color: string) => {
            context.fillStyle = color;
            context.beginPath();
            context.roundRect(x, y, w, h, 11);
            context.fill();
        };
        // Blue snake (top-left) and yellow snake (bottom-right), interlocking.
        block(30, 8, 40, 34, '#3776ab');
        block(8, 30, 44, 34, '#3776ab');
        block(30, 58, 40, 34, '#ffd43b');
        block(48, 36, 44, 34, '#ffd43b');
        context.fillStyle = '#ffffff';
        context.fillRect(30, 30, 22, 3);
        context.fillRect(48, 67, 22, 3);
        context.beginPath();
        context.arc(41, 19, 4.5, 0, Math.PI * 2);
        context.arc(59, 81, 4.5, 0, Math.PI * 2);
        context.fill();
        return;
    }

    // C++: two-tone hexagon with a white "C" and "++".
    const hexagon = new Path2D();
    for (let i = 0; i < 6; i += 1) {
        const angle = -Math.PI / 2 + (i * Math.PI) / 3;
        const x = 50 + Math.cos(angle) * 46;
        const y = 50 + Math.sin(angle) * 46;
        if (i === 0) hexagon.moveTo(x, y);
        else hexagon.lineTo(x, y);
    }
    hexagon.closePath();
    context.save();
    context.clip(hexagon);
    context.fillStyle = '#659ad2';
    context.fillRect(0, 0, 100, 100);
    context.fillStyle = '#00599c';
    context.beginPath();
    context.moveTo(50, 50);
    context.lineTo(100, 22);
    context.lineTo(100, 100);
    context.lineTo(0, 100);
    context.lineTo(0, 78);
    context.closePath();
    context.fill();
    context.restore();
    context.strokeStyle = '#ffffff';
    context.lineWidth = 13;
    context.beginPath();
    context.arc(42, 50, 21, Math.PI * 0.27, Math.PI * 1.73, false);
    context.stroke();
    context.fillStyle = '#ffffff';
    context.font = '800 19px system-ui, sans-serif';
    context.textAlign = 'center';
    context.textBaseline = 'middle';
    context.fillText('++', 76, 51);
}

function createBadgeTexture(language: Language) {
    const size = 256;
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const context = canvas.getContext('2d');
    if (context) {
        // Transparent background: only the logo itself is drawn.
        const inset = size * 0.04;
        context.translate(inset, inset);
        context.scale((size - inset * 2) / 100, (size - inset * 2) / 100);
        drawLogo(context, language);
    }
    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.anisotropy = 4;
    return texture;
}

/** Each piece bobs on its own phase so the three characters feel alive. */
const PIECE_MOTION = [
    { phase: 0, amplitude: 0.07 },
    { phase: 1.1, amplitude: 0.1 },
    { phase: 2.2, amplitude: 0.07 },
];

export function CodeGlyphScene({ controls: controlsRef, dark, animate, mood }: CodeGlyphSceneProps) {
    const resources = useMemo(() => ({
        // "<", "/" and ">" on the same grid as the MCODE logo icon.
        left: createPiece([[grid(7.5, 6.5), grid(2, 12)], [grid(2, 12), grid(7.5, 17.5)]], ['#c4b5fd', '#7c3aed']),
        slash: createPiece([[grid(14.6, 4), grid(9.4, 20)]], ['#22d3ee', '#0369a1']),
        right: createPiece([[grid(16.5, 6.5), grid(22, 12)], [grid(22, 12), grid(16.5, 17.5)]], ['#8b5cf6', '#4338ca']),
        glyph: new THREE.MeshPhysicalMaterial({
            vertexColors: true,
            roughness: 0.22,
            clearcoat: 1,
            clearcoatRoughness: 0.08,
            iridescence: 0.3,
            iridescenceIOR: 1.3,
        }),
        pedestal: new THREE.MeshPhysicalMaterial({ color: '#ffffff', roughness: 0.22, clearcoat: 1, clearcoatRoughness: 0.15 }),
        ring: new THREE.MeshBasicMaterial({ color: '#8b5cf6', toneMapped: false }),
        orbit: new THREE.MeshBasicMaterial({ color: '#8b5cf6', transparent: true, opacity: 0.3, toneMapped: false }),
        shadowTexture: createRadialTexture('rgba(30, 27, 75, 0.45)', 'rgba(30, 27, 75, 0)'),
        glowTexture: createRadialTexture('rgba(139, 92, 246, 0.5)', 'rgba(56, 189, 248, 0)'),
        concernGlowTexture: createRadialTexture('rgba(251, 191, 36, 0.55)', 'rgba(244, 63, 94, 0)'),
    }), []);

    useEffect(() => {
        resources.pedestal.color.set(dark ? '#1c2142' : '#ffffff');
        const colors = MOOD_COLORS[mood];
        resources.ring.color.set(dark ? colors.dark : colors.light);
        resources.orbit.color.set(mood === 'concern' ? colors.light : dark ? '#c4b5fd' : '#8b5cf6');
    }, [dark, mood, resources]);

    useEffect(() => () => {
        Object.values(resources).forEach((resource) => resource.dispose());
    }, [resources]);

    const badges = useMemo(() => {
        const face = new THREE.PlaneGeometry(BADGE_SIZE, BADGE_SIZE);
        const items = LANG_BADGES.map((badge) => {
            const texture = createBadgeTexture(badge.language);
            return {
                ...badge,
                texture,
                // Unlit and not tone-mapped, so logo colours stay true to the brand.
                face: new THREE.MeshBasicMaterial({ map: texture, transparent: true, side: THREE.DoubleSide, toneMapped: false }),
            };
        });
        return { face, items };
    }, []);

    useEffect(() => () => {
        badges.face.dispose();
        badges.items.forEach((item) => {
            item.texture.dispose();
            item.face.dispose();
        });
    }, [badges]);

    const glyph = useRef<THREE.Group>(null);
    const pieces = useRef<(THREE.Mesh | null)[]>([]);
    const orbit = useRef<THREE.Group>(null);
    const orbiters = useRef<(THREE.Group | null)[]>([]);
    const orbitPoint = useRef(new THREE.Vector3());
    const shadow = useRef<THREE.Mesh>(null);
    const base = useRef({ yaw: BASE_YAW, pitch: BASE_PITCH });

    useFrame((_, delta) => {
        const t = now();
        const controls = controlsRef.current;
        // Frame-rate independent smoothing; snap immediately when motion is reduced.
        const ease = (speed: number) => (animate ? 1 - Math.exp(-delta * speed) : 1);

        if (!controls.dragging) controls.spin *= animate ? Math.exp(-delta * 1.4) : 0;
        const sway = animate ? Math.sin(t * 0.55) * 0.16 : 0;
        const targetYaw = BASE_YAW + sway + controls.look.x * 0.28 + controls.spin;
        const targetPitch = BASE_PITCH - controls.look.y * 0.18;
        base.current.yaw += (targetYaw - base.current.yaw) * ease(controls.dragging ? 14 : 5);
        base.current.pitch += (targetPitch - base.current.pitch) * ease(5);

        let burst = 0;
        if (animate && t >= controls.burstStart && t <= controls.burstEnd) {
            const progress = (t - controls.burstStart) / (controls.burstEnd - controls.burstStart);
            burst = easeInOutCubic(progress) * Math.PI * 2;
        }

        // Mood gesture, skipped while a spin or a drag is in progress.
        let hop = 0;
        let shake = 0;
        const gestureTime = (t % GESTURE_PERIOD) - (GESTURE_PERIOD - GESTURE_LENGTH);
        if (animate && mood !== 'neutral' && burst === 0 && !controls.dragging && gestureTime > 0) {
            const progress = gestureTime / GESTURE_LENGTH;
            if (mood === 'good') hop = Math.sin(Math.PI * progress) ** 2 * 0.32;
            else shake = Math.sin(progress * Math.PI * 4) * (1 - progress) * 0.22;
        }

        const lift = (animate ? Math.sin(t * 1.5) * 0.08 : 0) + hop;
        if (glyph.current) {
            glyph.current.position.y = GLYPH_Y + lift;
            glyph.current.rotation.set(base.current.pitch, base.current.yaw + burst + shake, (animate ? Math.sin(t * 0.8) * 0.035 : 0) + shake * 0.25);
        }
        pieces.current.forEach((mesh, index) => {
            if (!mesh) return;
            const motion = PIECE_MOTION[index];
            // During a hop the side pieces trail the slash slightly, like a jelly bounce.
            mesh.position.y = (animate ? Math.sin(t * 1.9 + motion.phase) * motion.amplitude : 0) - hop * (index === 1 ? 0 : 0.18);
            mesh.position.z = animate ? Math.sin(t * 1.3 + motion.phase) * 0.05 : 0;
        });

        const orbitLift = lift - hop * 0.6;
        if (orbit.current) orbit.current.position.y = GLYPH_Y + orbitLift * 0.5;
        // Badges travel along the tilted orbit but stay upright and face the viewer.
        orbiters.current.forEach((badge, index) => {
            if (!badge) return;
            const angle = (animate ? t * 0.5 : 0.9) + LANG_BADGES[index].phase;
            orbitPoint.current.set(Math.cos(angle) * ORBIT_RADIUS, Math.sin(angle) * ORBIT_RADIUS, 0).applyEuler(ORBIT_TILT);
            badge.position.set(orbitPoint.current.x, GLYPH_Y + orbitLift * 0.5 + orbitPoint.current.y, orbitPoint.current.z);
            badge.rotation.set(0, animate ? Math.sin(t * 1.4 + index * 2) * 0.45 : 0, animate ? Math.sin(t * 1.1 + index) * 0.08 : 0);
        });

        if (shadow.current) {
            const material = shadow.current.material as THREE.MeshBasicMaterial;
            material.opacity = 0.7 - lift * 1.5;
            shadow.current.scale.set(1 - lift * 0.8, 1 - lift * 0.8, 1);
        }
    });

    return (
        <>
            <SceneEnvironment intensity={dark ? 0.55 : 0.8} />
            <hemisphereLight args={[dark ? '#c7d2fe' : '#ffffff', dark ? '#1e1b4b' : '#c7d2fe', dark ? 0.5 : 0.65]} />
            <directionalLight position={[3, 5, 4.5]} intensity={dark ? 1.5 : 1.8} color="#fff6ea" />
            <directionalLight position={[-4, 3, -3]} intensity={dark ? 2.4 : 1.4} color="#38bdf8" />
            <pointLight position={[0, 1.6, 3.2]} intensity={dark ? 5 : 3} distance={8} color="#c4b5fd" />

            {/* Soft halo behind the glyph (camera-facing, does not rotate). */}
            <mesh position={[0, GLYPH_Y, -1.8]}>
                <planeGeometry args={[5.6, 5.6]} />
                <meshBasicMaterial
                    map={mood === 'concern' ? resources.concernGlowTexture : resources.glowTexture}
                    transparent
                    depthWrite={false}
                    blending={THREE.AdditiveBlending}
                    opacity={dark ? 0.9 : mood === 'concern' ? 0.75 : 0.5}
                />
            </mesh>

            {/* Pedestal and contact shadow. */}
            <mesh position={[0, -0.11, 0]} material={resources.pedestal}>
                <cylinderGeometry args={[1.45, 1.55, 0.22, 64]} />
            </mesh>
            <mesh rotation={[Math.PI / 2, 0, 0]} material={resources.ring}>
                <torusGeometry args={[1.47, 0.022, 12, 96]} />
            </mesh>
            <mesh ref={shadow} position={[0, 0.006, 0]} rotation={[-Math.PI / 2, 0, 0]}>
                <planeGeometry args={[3.2, 1.6]} />
                <meshBasicMaterial map={resources.shadowTexture} transparent depthWrite={false} opacity={0.7} />
            </mesh>

            {/* The "</>" characters as three solid pieces. */}
            <group ref={glyph} position={[0, GLYPH_Y, 0]}>
                {[resources.left, resources.slash, resources.right].map((geometry, index) => (
                    <mesh
                        key={geometry.uuid}
                        ref={(mesh) => { pieces.current[index] = mesh; }}
                        geometry={geometry}
                        material={resources.glyph}
                    />
                ))}
            </group>

            {/* Tilted orbit ring. */}
            <group ref={orbit} position={[0, GLYPH_Y, 0]} rotation={ORBIT_TILT}>
                <mesh material={resources.orbit}>
                    <torusGeometry args={[ORBIT_RADIUS, 0.008, 8, 160]} />
                </mesh>
            </group>

            {/* C++, Python and JS logos riding the orbit (visible from both sides). */}
            {badges.items.map((badge, index) => (
                <group key={badge.language} ref={(group) => { orbiters.current[index] = group; }}>
                    <mesh geometry={badges.face} material={badge.face} />
                </group>
            ))}
        </>
    );
}
