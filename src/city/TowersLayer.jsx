import { useEffect, useLayoutEffect, useMemo } from "react";
import * as THREE from "three";
import HoverBoxes from "./HoverBoxes.jsx";
import { fileColorOf } from "./colors.js";
import { box } from "./shared.js";
import { towerMaterial } from "./towerMaterial.js";
import { useCity } from "./CityContext.jsx";

// File towers, colored by file type, with lit windows from the tower shader.
// With the glow on, busy files glow and quiet ones dim.
export default function TowersLayer() {
  const { city, glow, hover } = useCity();
  const n = city.files.length;

  // A copy of the shared box: aGlow must not end up on every other layer's boxes.
  const geometry = useMemo(() => {
    const g = box.clone();
    g.setAttribute("aGlow", new THREE.InstancedBufferAttribute(new Float32Array(n), 1));
    return g;
  }, [n]);
  useEffect(() => () => geometry.dispose(), [geometry]);

  // The hovered tower goes back to its plain look, so its white highlight shows.
  const hovered = hover?.kind === "file" ? hover.index : -1;
  useLayoutEffect(() => {
    const a = geometry.attributes.aGlow;
    const lit = glow?.some((g) => g > 0); // nothing busy: leave the city as it is
    for (let i = 0; i < n; i++) a.array[i] = !lit || i === hovered ? 0 : glow[i] || -1;
    a.needsUpdate = true;
  }, [geometry, glow, hovered, n]);

  return (
    <HoverBoxes items={city.files} kind="file" colorOf={fileColorOf} material={towerMaterial} geometry={geometry} castShadow />
  );
}
