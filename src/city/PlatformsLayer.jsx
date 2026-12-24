import * as THREE from "three";
import HoverBoxes from "./HoverBoxes.jsx";
import { folderColorOf } from "./colors.js";
import { useCity } from "./CityContext.jsx";

const platformMaterial = new THREE.MeshStandardMaterial({ roughness: 0.9, metalness: 0 });

// Folder platforms: one flat block per folder, lighter the deeper it is.
export default function PlatformsLayer() {
  const { city } = useCity();
  return <HoverBoxes items={city.folders} kind="folder" colorOf={folderColorOf} material={platformMaterial} />;
}
