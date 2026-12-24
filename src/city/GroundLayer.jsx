import { useCity } from "./CityContext.jsx";

// The near-black ground plane under the whole city.
export default function GroundLayer() {
  const { scale: s } = useCity();
  return (
    <mesh rotation-x={-Math.PI / 2} position-y={-0.01} receiveShadow>
      <planeGeometry args={[s * 8, s * 8]} />
      <meshStandardMaterial color="#121620" roughness={1} />
    </mesh>
  );
}
