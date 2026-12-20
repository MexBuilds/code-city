import { useLayoutEffect, useRef } from "react";
import * as THREE from "three";
import { box } from "./shared.js";

// Flat boxes laid along segments: one instanced mesh for any number of them.
// Each item: {x1, z1, x2, z2, y, h, sx, sz}.
export default function Strips({ items, color, emissive }) {
  const ref = useRef();
  useLayoutEffect(() => {
    const mesh = ref.current;
    if (!mesh) return;
    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    items.forEach((s, i) => {
      m.compose(new THREE.Vector3((s.x1 + s.x2) / 2, s.y + s.h / 2, (s.z1 + s.z2) / 2), q,
        new THREE.Vector3(s.sx, s.h, s.sz));
      mesh.setMatrixAt(i, m);
    });
    mesh.instanceMatrix.needsUpdate = true;
    mesh.computeBoundingSphere();
  }, [items]);
  if (!items.length) return null;
  return (
    <instancedMesh key={items.length} ref={ref} args={[box, undefined, items.length]} receiveShadow>
      <meshStandardMaterial color={color} emissive={emissive || "#000"} roughness={0.9} />
    </instancedMesh>
  );
}
