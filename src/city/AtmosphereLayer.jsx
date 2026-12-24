import { useFrame, useThree } from "@react-three/fiber";
import { useCity } from "./CityContext.jsx";

const NIGHT = "#05070c";

// Night sky, fog and the two lights (blue hemisphere + moonlight with shadows).
export default function AtmosphereLayer() {
  const { city, scale: s } = useCity();
  const camera = useThree((st) => st.camera);
  const scene = useThree((st) => st.scene);

  // Fog follows the camera: what is past the city fades into the night,
  // from close up or from high above. Mounted before the camera controls, so
  // this runs first each frame, with the camera position before it moves.
  useFrame(() => {
    if (!scene.fog) return;
    scene.fog.far = camera.position.length() + city.size * 0.6 + 25;
    scene.fog.near = scene.fog.far * 0.3;
  });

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
    </>
  );
}
