import * as THREE from "three";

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

export const HOVER = new THREE.Color("#ffffff");
const folderColor = (depth) => new THREE.Color().setHSL(0.62, 0.1, Math.min(0.1 + depth * 0.03, 0.26));
export const folderColorOf = (f) => folderColor(f.depth);
export const fileColorOf = (f) => new THREE.Color(colorForExt(f.ext));
