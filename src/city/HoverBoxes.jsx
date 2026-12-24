import { useEffect, useLayoutEffect, useMemo, useRef } from "react";
import * as THREE from "three";
import { HOVER } from "./colors.js";
import { box } from "./shared.js";
import { useCity } from "./CityContext.jsx";

// One instanced mesh of boxes ({x, y, z, w, h, d}) that can be hovered.
// `kind` tags the hover state ({kind, index}) so App.jsx knows what is hovered.
// `geometry` is for a layer that needs its own per-instance attributes.
export default function HoverBoxes({ items, colorOf, kind, material, geometry = box, castShadow }) {
  const { hover, setHover } = useCity();
  const ref = useRef();
  const base = useMemo(() => items.map(colorOf), [items, colorOf]);

  useLayoutEffect(() => {
    const mesh = ref.current;
    if (!mesh) return;
    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    items.forEach((it, i) => {
      m.compose(new THREE.Vector3(it.x, it.y, it.z), q, new THREE.Vector3(it.w, it.h, it.d));
      mesh.setMatrixAt(i, m);
      mesh.setColorAt(i, base[i]);
    });
    mesh.instanceMatrix.needsUpdate = true;
    mesh.instanceColor.needsUpdate = true;
    mesh.computeBoundingSphere();
  }, [items, base]);

  // Highlight the hovered instance, restore it when hover moves away.
  useEffect(() => {
    if (hover?.kind !== kind || !ref.current) return;
    const mesh = ref.current;
    const color = base[hover.index];
    if (!color) return; // hover still points into the previous, bigger city
    mesh.setColorAt(hover.index, HOVER);
    mesh.instanceColor.needsUpdate = true;
    return () => {
      mesh.setColorAt(hover.index, color);
      mesh.instanceColor.needsUpdate = true;
    };
  }, [hover, kind, base]);

  if (!items.length) return null;
  return (
    <instancedMesh
      key={items.length}
      ref={ref}
      args={[geometry, undefined, items.length]}
      castShadow={castShadow}
      receiveShadow
      onPointerMove={(e) => {
        e.stopPropagation();
        if (hover?.kind !== kind || hover.index !== e.instanceId) setHover({ kind, index: e.instanceId });
      }}
      onPointerOut={() => setHover(null)}
    >
      <primitive object={material} attach="material" />
    </instancedMesh>
  );
}
