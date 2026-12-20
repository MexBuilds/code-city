import { useMemo } from "react";
import Strips from "./Strips.jsx";
import { useCity } from "./CityContext.jsx";

const DASH = 0.45, DASH_GAP = 0.35;

// Dark road strips plus a dashed center line where two road rings meet.
// No pointer handlers, so roads never block hovering a tower.
export default function StreetsLayer() {
  const { city } = useCity();
  const { streets, centerLines } = city;
  const roads = useMemo(
    () => streets.map((s) => {
      const alongX = s.z1 === s.z2;
      const len = Math.abs(alongX ? s.x2 - s.x1 : s.z2 - s.z1);
      return { ...s, h: 0.02, sx: alongX ? len : s.width, sz: alongX ? s.width : len };
    }),
    [streets],
  );
  const dashes = useMemo(() => {
    const out = [];
    for (const c of centerLines) {
      const alongX = c.z1 === c.z2;
      const a = alongX ? c.x1 : c.z1, b = alongX ? c.x2 : c.z2;
      const n = Math.floor((b - a + DASH_GAP) / (DASH + DASH_GAP));
      const start = a + (b - a - (n * (DASH + DASH_GAP) - DASH_GAP)) / 2; // center the dashes
      for (let i = 0; i < n; i++) {
        const p0 = start + i * (DASH + DASH_GAP), p1 = p0 + DASH;
        out.push(alongX
          ? { x1: p0, x2: p1, z1: c.z1, z2: c.z1, y: c.y + 0.02, h: 0.01, sx: DASH, sz: 0.09 }
          : { x1: c.x1, x2: c.x1, z1: p0, z2: p1, y: c.y + 0.02, h: 0.01, sx: 0.09, sz: DASH });
      }
    }
    return out;
  }, [centerLines]);
  return (
    <>
      <Strips items={roads} color="#0c0d11" />
      <Strips items={dashes} color="#8a7c45" emissive="#5a4a18" />
    </>
  );
}
