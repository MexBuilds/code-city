import { CityProvider } from "./city/CityContext.jsx";
import AtmosphereLayer from "./city/AtmosphereLayer.jsx";
import GroundLayer from "./city/GroundLayer.jsx";
import PlatformsLayer from "./city/PlatformsLayer.jsx";
import TowersLayer from "./city/TowersLayer.jsx";
import StreetsLayer from "./city/StreetsLayer.jsx";
import LampsLayer from "./city/LampsLayer.jsx";
import CameraControls from "./city/CameraControls.jsx";
import PostFXLayer from "./city/PostFXLayer.jsx";

export { colorForExt } from "./city/colors.js";

// The scene is a stack of layers under src/city/. Each layer reads the city and
// hover state from CityProvider (useCity), so a new feature is a new layer here.
// Order matters in two places: AtmosphereLayer must come before CameraControls
// (fog uses the camera position before it moves), and PostFXLayer stays last.
export default function City({ city, hover, setHover, glow }) {
  return (
    <CityProvider city={city} hover={hover} setHover={setHover} glow={glow}>
      <AtmosphereLayer />
      <GroundLayer />
      <PlatformsLayer />
      <TowersLayer />
      <StreetsLayer />
      <LampsLayer />
      <CameraControls />
      <PostFXLayer />
    </CityProvider>
  );
}
