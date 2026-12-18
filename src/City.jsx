import { useEffect, useLayoutEffect, useMemo, useRef } from "react";
import * as THREE from "three";
import { useFrame, useThree } from "@react-three/fiber";
import { OrbitControls } from "@react-three/drei";

const EXT_COLORS = {
  js: "#e8c547", jsx: "#e8c547", mjs: "#e8c547", cjs: "#e8c547",
  ts: "#4a8fd9", tsx: "#4a8fd9",
  py: "#5c9e6e", go: "#4cc3d1", rs: "#d9774a", java: "#c4553a", kt: "#9a6ce0",
  c: "#7d8fa8", h: "#7d8fa8", cpp: "#5a74a8", hpp: "#5a74a8", cs: "#6a9e3c",
  rb: "#c23b3b", php: "#7b7fb5", swift: "#f0703c", dart: "#3bb0c9",
  html: "#e06a3c", css: "#a066d6", scss: "#c35f95", vue: "#4fb57c", svelte: "#f05a2a",
  json: "#8a8f73", yml: "#8a8f73", yaml: "#8a8f73", toml: "#8a8f73", lock: "#5d6170",
  md: "#c9c3b4", mdx: "#c9c3b4", txt: "#b0ab9e",
  png: "#d48cb0", jpg: "#d48cb0", svg: "#d48cb0", gif: "#d48cb0", webp: "#d48cb0",
  sh: "#89b85a",
};

export function colorForExt(ext) {
  if (EXT_COLORS[ext]) return EXT_COLORS[ext];
  let h = 0;
  for (const c of ext) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  return `hsl(${h % 360}, 35%, 58%)`;
}

const folderColor = (depth) => new THREE.Color().setHSL(0.6, 0.12, Math.min(0.13 + depth * 0.045, 0.4));
const HOVER = new THREE.Color("#ffffff");
const folderColorOf = (f) => folderColor(f.depth);
const fileColorOf = (f) => new THREE.Color(colorForExt(f.ext));
const box = new THREE.BoxGeometry(1, 1, 1);

function Boxes({ items, colorOf, kind, hover, setHover }) {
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
    mesh.setColorAt(hover.index, HOVER);
    mesh.instanceColor.needsUpdate = true;
    return () => {
      mesh.setColorAt(hover.index, base[hover.index]);
      mesh.instanceColor.needsUpdate = true;
    };
  }, [hover, kind, base]);

  if (!items.length) return null;
  return (
    <instancedMesh
      key={items.length}
      ref={ref}
      args={[box, undefined, items.length]}
      castShadow={kind === "file"}
      receiveShadow
      onPointerMove={(e) => {
        e.stopPropagation();
        if (hover?.kind !== kind || hover.index !== e.instanceId) setHover({ kind, index: e.instanceId });
      }}
      onPointerOut={() => setHover(null)}
    >
      <meshStandardMaterial roughness={0.75} metalness={0.05} />
    </instancedMesh>
  );
}

// Flat boxes laid along segments: one instanced mesh for any number of them.
function Strips({ items, color, emissive }) {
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

const DASH = 0.45, DASH_GAP = 0.35;

function Streets({ streets, centerLines }) {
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
      <Strips items={roads} color="#15171c" />
      <Strips items={dashes} color="#d9c56a" emissive="#3a3210" />
    </>
  );
}

// Orbit with the mouse, plus WASD / arrow keys to glide over the city (Q/E down/up).
function Controls({ size }) {
  const controls = useRef();
  const camera = useThree((s) => s.camera);
  const keys = useRef(new Set());

  useEffect(() => {
    const down = (e) => {
      if (e.target.tagName === "INPUT") return;
      keys.current.add(e.key.toLowerCase());
    };
    const up = (e) => keys.current.delete(e.key.toLowerCase());
    window.addEventListener("keydown", down);
    window.addEventListener("keyup", up);
    return () => {
      window.removeEventListener("keydown", down);
      window.removeEventListener("keyup", up);
    };
  }, []);

  // Frame the whole city whenever a new repo loads.
  useEffect(() => {
    const d = Math.max(size, 20);
    // Distance that fits the city's width in the vertical field of view, plus room for towers.
    const fit = (size / 2 / Math.tan(THREE.MathUtils.degToRad(camera.fov / 2))) * 1.05 + 8;
    camera.position.set(0.5, 0.62, 0.6).normalize().multiplyScalar(fit);
    camera.far = d * 10;
    camera.updateProjectionMatrix();
    controls.current.target.set(0, 0, 0);
    controls.current.maxDistance = d * 3;
    controls.current.update();
  }, [size, camera]);

  const fwd = new THREE.Vector3();
  const right = new THREE.Vector3();
  const move = new THREE.Vector3();
  useFrame((_, delta) => {
    const k = keys.current;
    if (!k.size) return;
    camera.getWorldDirection(fwd);
    fwd.y = 0;
    fwd.normalize();
    right.crossVectors(fwd, camera.up).normalize();
    move.set(0, 0, 0);
    if (k.has("w") || k.has("arrowup")) move.add(fwd);
    if (k.has("s") || k.has("arrowdown")) move.sub(fwd);
    if (k.has("d") || k.has("arrowright")) move.add(right);
    if (k.has("a") || k.has("arrowleft")) move.sub(right);
    if (k.has("e")) move.y += 1;
    if (k.has("q")) move.y -= 1;
    const speed = camera.position.distanceTo(controls.current.target) * 0.8 * (k.has("shift") ? 3 : 1);
    move.multiplyScalar(speed * delta);
    camera.position.add(move);
    controls.current.target.add(move);
  });

  return (
    <OrbitControls
      ref={controls}
      makeDefault
      enableDamping
      dampingFactor={0.08}
      screenSpacePanning={false}
      maxPolarAngle={Math.PI / 2 - 0.05}
      minDistance={2}
    />
  );
}

export default function City({ city, hover, setHover }) {
  const s = Math.max(city.size, 20);
  return (
    <>
      <color attach="background" args={["#0f1218"]} />
      <fog attach="fog" args={["#0f1218", s * 2.5, s * 7]} />
      <hemisphereLight args={["#dfe6ff", "#2a2f3a", 1.6]} />
      <directionalLight
        position={[s * 0.4, s * 0.8, s * 0.3]}
        intensity={2.8}
        castShadow
        shadow-mapSize={[2048, 2048]}
        shadow-camera-left={-s * 0.7}
        shadow-camera-right={s * 0.7}
        shadow-camera-top={s * 0.7}
        shadow-camera-bottom={-s * 0.7}
        shadow-camera-far={s * 3}
        shadow-bias={-0.0005}
      />
      <mesh rotation-x={-Math.PI / 2} position-y={-0.01} receiveShadow>
        <planeGeometry args={[s * 8, s * 8]} />
        <meshStandardMaterial color="#1b2029" />
      </mesh>
      <Boxes items={city.folders} kind="folder" colorOf={folderColorOf} hover={hover} setHover={setHover} />
      <Boxes items={city.files} kind="file" colorOf={fileColorOf} hover={hover} setHover={setHover} />
      <Streets streets={city.streets} centerLines={city.centerLines} />
      <Controls size={city.size} />
    </>
  );
}
