import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import * as THREE from "three";
import { useFrame, useThree } from "@react-three/fiber";
import { OrbitControls } from "@react-three/drei";
import { Bloom, EffectComposer, ToneMapping } from "@react-three/postprocessing";
import { ToneMappingMode } from "postprocessing";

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

const folderColor = (depth) => new THREE.Color().setHSL(0.62, 0.1, Math.min(0.1 + depth * 0.03, 0.26));
const HOVER = new THREE.Color("#ffffff");
const folderColorOf = (f) => folderColor(f.depth);
const fileColorOf = (f) => new THREE.Color(colorForExt(f.ext));
const box = new THREE.BoxGeometry(1, 1, 1);
const plane = new THREE.PlaneGeometry(1, 1);

// Tower material: the file-type color is the facade, and a shader patch draws a
// grid of windows (about 0.42 wide, 0.5 tall per floor, in world units) on the
// walls. Some windows are lit, picked by a hash of the window and the tower.
// Roofs glow a little in the file-type color so the legend still reads at night.
function makeTowerMaterial() {
  const mat = new THREE.MeshStandardMaterial({ roughness: 0.55, metalness: 0.15 });
  mat.onBeforeCompile = (sh) => {
    const vary = "varying vec3 vWinPos;\nvarying vec3 vWinSize;\nvarying vec3 vWinNormal;\nvarying float vWinId;\n";
    sh.vertexShader = sh.vertexShader
      .replace("#include <common>", "#include <common>\n" + vary)
      .replace(
        "#include <begin_vertex>",
        `#include <begin_vertex>
        vWinSize = vec3(length(instanceMatrix[0].xyz), length(instanceMatrix[1].xyz), length(instanceMatrix[2].xyz));
        vWinPos = (position + 0.5) * vWinSize;
        vWinNormal = normal;
        vWinId = float(gl_InstanceID);`,
      );
    sh.fragmentShader = sh.fragmentShader
      .replace(
        "#include <common>",
        `#include <common>
        ${vary}
        float winHash(vec3 p) { return fract(sin(dot(p, vec3(12.9898, 78.233, 37.719))) * 43758.5453); }`,
      )
      .replace(
        "#include <emissivemap_fragment>",
        `#include <emissivemap_fragment>
        if (vWinNormal.y > 0.5) {
          totalEmissiveRadiance += diffuseColor.rgb * 0.6;
        } else if (vWinNormal.y > -0.5) {
          bool xFace = abs(vWinNormal.x) > 0.5;
          float faceW = xFace ? vWinSize.z : vWinSize.x;
          float u = xFace ? vWinPos.z : vWinPos.x;
          float cols = max(1.0, floor(faceW / 0.42));
          vec2 cell = vec2(u / faceW * cols, (vWinPos.y - 0.2) / 0.5);
          vec2 c = floor(cell);
          vec2 f = fract(cell);
          bool glass = c.y >= 0.0 && vWinPos.y < vWinSize.y - 0.25
            && f.x > 0.2 && f.x < 0.8 && f.y > 0.25 && f.y < 0.8;
          if (glass) {
            float face = vWinNormal.x + vWinNormal.z * 2.0;
            vec3 key = vec3(c, vWinId * 5.0 + face);
            diffuseColor.rgb *= 0.15;
            if (winHash(key) > 0.6) {
              vec3 warm = vec3(1.0, 0.78, 0.45);
              vec3 cool = vec3(0.65, 0.82, 1.0);
              vec3 tint = winHash(key + 7.1) > 0.82 ? cool : warm;
              totalEmissiveRadiance += tint * (0.35 + 0.9 * winHash(key + 3.3));
            }
          }
        }`,
      );
  };
  return mat;
}
const towerMaterial = makeTowerMaterial();
const platformMaterial = new THREE.MeshStandardMaterial({ roughness: 0.9, metalness: 0 });

// Soft round spot, used for lamp halos and the light pools on the road.
const glowTexture = (() => {
  const c = document.createElement("canvas");
  c.width = c.height = 64;
  const g = c.getContext("2d");
  const grad = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  grad.addColorStop(0, "rgba(255,255,255,1)");
  grad.addColorStop(0.3, "rgba(255,255,255,0.45)");
  grad.addColorStop(1, "rgba(255,255,255,0)");
  g.fillStyle = grad;
  g.fillRect(0, 0, 64, 64);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
})();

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
      <primitive object={kind === "file" ? towerMaterial : platformMaterial} attach="material" />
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
      <Strips items={roads} color="#0c0d11" />
      <Strips items={dashes} color="#8a7c45" emissive="#5a4a18" />
      <Lamps streets={streets} />
    </>
  );
}

const LAMP_SPACING = 4.5, LAMP_H = 1.2;
const LAMP_COLOR = "#ffcf85";
const BULB_COLOR = new THREE.Color(LAMP_COLOR).multiplyScalar(4); // bright enough to bloom
const dummy = new THREE.Object3D();

// A lamp post on the block side of every road, with a halo at the bulb and a
// pool of light on the road. Lights are faked with additive sprites: hundreds
// of real point lights would be far too slow.
function Lamps({ streets }) {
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

// Camera poses, V cycles through them:
// "city" (the start): close and high, looking down about 50 degrees into the
//   streets, so the city fills the screen. Capped in distance, so on a big
//   repo the center fills the screen and streets stay readable.
// "overview": the whole city from far above.
// "street": low at the south edge, looking into the city.
const VIEWS = ["city", "overview", "street"];

function cameraPose(view, size, fov) {
  const fit = (size / 2 / Math.tan(THREE.MathUtils.degToRad(fov / 2))) * 1.05 + 8;
  if (view === "overview") {
    return { pos: new THREE.Vector3(0.5, 0.62, 0.6).normalize().multiplyScalar(fit), target: new THREE.Vector3() };
  }
  if (view === "city") {
    const dist = THREE.MathUtils.clamp(fit * 0.55, 22, 110);
    return { pos: new THREE.Vector3(0.35, 1, 0.75).normalize().multiplyScalar(dist), target: new THREE.Vector3() };
  }
  const h = THREE.MathUtils.clamp(size * 0.05, 2.5, 9);
  const z = size / 2 + 3;
  return { pos: new THREE.Vector3(size * 0.06, h, z), target: new THREE.Vector3(0, h * 0.6, z - 14) };
}

// Mouse drag looks around (orbits a point just ahead), WASD / arrow keys fly
// level with the ground, Q/E go down/up, Shift is faster.
function Controls({ size }) {
  const controls = useRef();
  const camera = useThree((s) => s.camera);
  const scene = useThree((s) => s.scene);
  const keys = useRef(new Set());
  const [view, setView] = useState("city");

  useEffect(() => {
    const down = (e) => {
      if (e.target.tagName === "INPUT") return;
      const k = e.key.toLowerCase();
      if (k === "v" && !e.repeat) setView((v) => VIEWS[(VIEWS.indexOf(v) + 1) % VIEWS.length]);
      keys.current.add(k);
    };
    const up = (e) => keys.current.delete(e.key.toLowerCase());
    const clear = () => keys.current.clear();
    window.addEventListener("keydown", down);
    window.addEventListener("keyup", up);
    window.addEventListener("blur", clear);
    return () => {
      window.removeEventListener("keydown", down);
      window.removeEventListener("keyup", up);
      window.removeEventListener("blur", clear);
    };
  }, []);

  // New repo: back to the start view.
  useEffect(() => setView("city"), [size]);

  useEffect(() => {
    const { pos, target } = cameraPose(view, size, camera.fov);
    camera.position.copy(pos);
    camera.far = Math.max(size, 20) * 10;
    camera.updateProjectionMatrix();
    controls.current.target.copy(target);
    controls.current.maxDistance = Math.max(size, 20) * 3;
    controls.current.update();
  }, [view, size, camera]);

  const fwd = new THREE.Vector3();
  const right = new THREE.Vector3();
  const move = new THREE.Vector3();
  useFrame((_, delta) => {
    // Fog follows the camera: what is past the city fades into the night,
    // from close up or from high above.
    if (scene.fog) {
      scene.fog.far = camera.position.length() + size * 0.6 + 25;
      scene.fog.near = scene.fog.far * 0.3;
    }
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
    if (k.has("e")) move.y += 0.6;
    if (k.has("q")) move.y -= 0.6;
    if (!move.lengthSq()) return;
    const speed = THREE.MathUtils.clamp(size * 0.1, 5, 40) * (k.has("shift") ? 3 : 1);
    move.multiplyScalar(speed * Math.min(delta, 0.1));
    move.y = Math.max(move.y, 0.5 - camera.position.y); // never below the street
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
      maxPolarAngle={Math.PI / 2 - 0.02}
      minDistance={0.5}
    />
  );
}

const NIGHT = "#05070c";

export default function City({ city, hover, setHover }) {
  const s = Math.max(city.size, 20);
  return (
    <>
      <color attach="background" args={[NIGHT]} />
      <fog attach="fog" args={[NIGHT, s, s * 3]} />
      <hemisphereLight args={["#4a5c90", "#0a0c12", 1.1]} />
      {/* Moonlight: cool and dim, but it still casts the shadows. */}
      <directionalLight
        color="#a8bbff"
        position={[-s * 0.4, s * 0.8, s * 0.3]}
        intensity={2.2}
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
        <meshStandardMaterial color="#121620" roughness={1} />
      </mesh>
      <Boxes items={city.folders} kind="folder" colorOf={folderColorOf} hover={hover} setHover={setHover} />
      <Boxes items={city.files} kind="file" colorOf={fileColorOf} hover={hover} setHover={setHover} />
      <Streets streets={city.streets} centerLines={city.centerLines} />
      <Controls size={city.size} />
      {/* Soft bloom: only the brightest pixels (bulbs, lit windows) glow.
          The composer turns off the renderer's tone mapping, so it is redone last. */}
      <EffectComposer multisampling={4}>
        <Bloom mipmapBlur luminanceThreshold={0.75} luminanceSmoothing={0.25} intensity={0.6} radius={0.6} />
        <ToneMapping mode={ToneMappingMode.ACES_FILMIC} />
      </EffectComposer>
    </>
  );
}
