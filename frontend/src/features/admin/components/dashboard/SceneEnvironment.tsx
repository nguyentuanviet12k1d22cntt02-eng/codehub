import { useEffect } from 'react';
import { useThree } from '@react-three/fiber';
import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';

/** Soft studio reflections for glossy materials, without loading an HDR file. */
export function SceneEnvironment({ intensity }: { intensity: number }) {
    // Read the scene through get() inside the effect: three.js objects are mutable by design.
    const get = useThree((state) => state.get);

    useEffect(() => {
        const { gl, scene: target } = get();
        const pmrem = new THREE.PMREMGenerator(gl);
        const room = new RoomEnvironment();
        const texture = pmrem.fromScene(room, 0.04).texture;
        target.environment = texture;
        target.environmentIntensity = intensity;
        return () => {
            target.environment = null;
            texture.dispose();
            room.dispose();
            pmrem.dispose();
        };
    }, [get, intensity]);

    return null;
}
