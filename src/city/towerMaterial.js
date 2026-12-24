import * as THREE from "three";

// Tower material: the file-type color is the facade, and a shader patch draws a
// grid of windows (about 0.42 wide, 0.5 tall per floor, in world units) on the
// walls. Some windows are lit, picked by a hash of the window and the tower.
// Roofs glow a little in the file-type color so the legend still reads at night.
// aGlow (per tower, set by TowersLayer) turns walls and roof into embers, from
// dim red (just above 0) to bright orange (1). 0 changes nothing; -1 dims a quiet
// tower while the glow is on, so the busy ones stand out.
function makeTowerMaterial() {
  const mat = new THREE.MeshStandardMaterial({ roughness: 0.55, metalness: 0.15 });
  mat.onBeforeCompile = (sh) => {
    const vary = "varying vec3 vWinPos;\nvarying vec3 vWinSize;\nvarying vec3 vWinNormal;\nvarying float vWinId;\nvarying float vGlow;\n";
    sh.vertexShader = sh.vertexShader
      .replace("#include <common>", "#include <common>\nattribute float aGlow;\n" + vary)
      .replace(
        "#include <begin_vertex>",
        `#include <begin_vertex>
        vWinSize = vec3(length(instanceMatrix[0].xyz), length(instanceMatrix[1].xyz), length(instanceMatrix[2].xyz));
        vWinPos = (position + 0.5) * vWinSize;
        vWinNormal = normal;
        vWinId = float(gl_InstanceID);
        vGlow = aGlow;`,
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
        bool glass = false;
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
          glass = c.y >= 0.0 && vWinPos.y < vWinSize.y - 0.25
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
        }
        if (vGlow < 0.0) {
          diffuseColor.rgb *= 0.3;
          totalEmissiveRadiance *= vWinNormal.y > 0.5 ? 0.12 : 0.3;
        } else if (vGlow > 0.0 && !glass && vWinNormal.y > -0.5) {
          // Deep colors: tone mapping pushes bright orange toward cream.
          vec3 heat = mix(vec3(1.0, 0.05, 0.01), vec3(1.0, 0.27, 0.02), vGlow);
          diffuseColor.rgb *= 0.05;
          totalEmissiveRadiance = heat * mix(0.3, 2.4, vGlow * vGlow);
        }`,
      );
  };
  return mat;
}

export const towerMaterial = makeTowerMaterial();
