import * as THREE from "three";

// Geometry and textures shared by several layers. Created once per page.
export const box = new THREE.BoxGeometry(1, 1, 1);
export const plane = new THREE.PlaneGeometry(1, 1);

// Soft round spot, used for lamp halos and the light pools on the road.
export const glowTexture = (() => {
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
