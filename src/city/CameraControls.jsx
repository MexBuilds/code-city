import { useEffect, useRef, useState } from "react";
import * as THREE from "three";
import { useFrame, useThree } from "@react-three/fiber";
import { OrbitControls } from "@react-three/drei";
import { useCity } from "./CityContext.jsx";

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
export default function CameraControls() {
  const { size } = useCity().city;
  const controls = useRef();
  const camera = useThree((s) => s.camera);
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
