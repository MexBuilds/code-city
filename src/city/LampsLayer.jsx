import { useEffect, useLayoutEffect, useMemo, useRef } from "react";
import * as THREE from "three";
import { box, glowTexture, plane } from "./shared.js";
import { useCity } from "./CityContext.jsx";

const LAMP_SPACING = 4.5, LAMP_H = 1.2;
const LAMP_COLOR = "#ffcf85";
const BULB_COLOR = new THREE.Color(LAMP_COLOR).multiplyScalar(4); // bright enough to bloom
const dummy = new THREE.Object3D();

// A lamp post on the block side of every road, with a halo at the bulb and a
// pool of light on the road. Lights are faked with additive sprites: hundreds
// of real point lights would be far too slow.
export default function LampsLayer() {
  const { streets } = useCity().city;
  const lamps = useMemo(() => {
    const out = [];
    for (const s of streets) {
      const len = Math.hypot(s.x2 - s.x1, s.z2 - s.z1);
      const n = Math.max(1, Math.round(len / LAMP_SPACING));
      const off = s.width / 2 - 0.12; // from the centerline to the curb
      for (let i = 0; i < n; i++) {
        const t = (i + 0.5) / n;
        out.push({
          x: s.x1 + (s.x2 - s.x1) * t + s.nx * off,
          z: s.z1 + (s.z2 - s.z1) * t + s.nz * off,
          rx: s.x1 + (s.x2 - s.x1) * t, // pool center, on the road
          rz: s.z1 + (s.z2 - s.z1) * t,
          y: s.y,
        });
      }
    }
    return out;
  }, [streets]);

  const posts = useRef(), bulbs = useRef(), pools = useRef();
  const halo = useMemo(() => {
    const g = new THREE.BufferGeometry();
    const p = new Float32Array(lamps.length * 3);
    lamps.forEach((l, i) => p.set([l.x, l.y + LAMP_H + 0.05, l.z], i * 3));
    g.setAttribute("position", new THREE.BufferAttribute(p, 3));
    return g;
  }, [lamps]);
  useEffect(() => () => halo.dispose(), [halo]);

  useLayoutEffect(() => {
    if (!lamps.length) return;
    lamps.forEach((l, i) => {
      dummy.rotation.set(0, 0, 0);
      dummy.position.set(l.x, l.y + LAMP_H / 2, l.z);
      dummy.scale.set(0.06, LAMP_H, 0.06);
      dummy.updateMatrix();
      posts.current.setMatrixAt(i, dummy.matrix);
      dummy.position.set(l.x, l.y + LAMP_H + 0.03, l.z);
      dummy.scale.set(0.2, 0.06, 0.2);
      dummy.updateMatrix();
      bulbs.current.setMatrixAt(i, dummy.matrix);
      dummy.position.set(l.rx, l.y + 0.035, l.rz);
      dummy.rotation.set(-Math.PI / 2, 0, 0);
      dummy.scale.set(3.2, 3.2, 1);
      dummy.updateMatrix();
      pools.current.setMatrixAt(i, dummy.matrix);
    });
    for (const m of [posts, bulbs, pools]) {
      m.current.instanceMatrix.needsUpdate = true;
      m.current.computeBoundingSphere();
    }
  }, [lamps]);

  if (!lamps.length) return null;
  return (
    <group key={lamps.length}>
      <instancedMesh ref={posts} args={[box, undefined, lamps.length]} castShadow>
        <meshStandardMaterial color="#2a2d33" roughness={0.6} metalness={0.5} />
      </instancedMesh>
      <instancedMesh ref={bulbs} args={[box, undefined, lamps.length]}>
        <meshBasicMaterial color={BULB_COLOR} toneMapped={false} />
      </instancedMesh>
      <instancedMesh ref={pools} args={[plane, undefined, lamps.length]} renderOrder={1}>
        <meshBasicMaterial map={glowTexture} color={LAMP_COLOR} transparent opacity={0.42}
          blending={THREE.AdditiveBlending} depthWrite={false} />
      </instancedMesh>
      <points geometry={halo} renderOrder={2}>
        <pointsMaterial map={glowTexture} color={LAMP_COLOR} size={1.8} sizeAttenuation transparent opacity={0.95}
          blending={THREE.AdditiveBlending} depthWrite={false} />
      </points>
    </group>
  );
}
