import HoverBoxes from "./HoverBoxes.jsx";
import { fileColorOf } from "./colors.js";
import { towerMaterial } from "./towerMaterial.js";
import { useCity } from "./CityContext.jsx";

// File towers, colored by file type, with lit windows from the tower shader.
export default function TowersLayer() {
  const { city } = useCity();
  return <HoverBoxes items={city.files} kind="file" colorOf={fileColorOf} material={towerMaterial} castShadow />;
}
