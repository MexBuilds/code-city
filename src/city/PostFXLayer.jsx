import { Bloom, EffectComposer, ToneMapping } from "@react-three/postprocessing";
import { ToneMappingMode } from "postprocessing";

// Soft bloom: only the brightest pixels (bulbs, lit windows) glow.
// The composer turns off the renderer's tone mapping, so it is redone last.
// Keep this the last layer in the scene.
export default function PostFXLayer() {
  return (
    <EffectComposer multisampling={4}>
      <Bloom mipmapBlur luminanceThreshold={0.75} luminanceSmoothing={0.25} intensity={0.6} radius={0.6} />
      <ToneMapping mode={ToneMappingMode.ACES_FILMIC} />
    </EffectComposer>
  );
}
