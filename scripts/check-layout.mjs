// Layout test: builds random repo trees and checks the city for overlaps.
// Run with: npm run check:layout
import { layoutCity, STREET } from "../src/layout.js";

const TOL = 1e-6;
let seed = 1;
const rand = () => ((seed = (seed * 1103515245 + 12345) % 2 ** 31) / 2 ** 31);

function randomTree(maxFiles) {
  const entries = [];
  const walk = (prefix, depth) => {
    const nFiles = Math.floor(rand() * 12);
    for (let i = 0; i < nFiles && entries.length < maxFiles; i++) {
      entries.push({ path: `${prefix}f${i}.js`, type: "blob", size: Math.floor(10 ** (rand() * 6.5)) });
    }
    const nDirs = depth < 4 ? Math.floor(rand() * 5) : 0;
    for (let i = 0; i < nDirs; i++) {
      const p = `${prefix}d${i}`;
      entries.push({ path: p, type: "tree", size: 0 });
      walk(`${p}/`, depth + 1);
    }
  };
  walk("", 0);
  return entries;
}

const rect = (it) => ({ x0: it.x - it.w / 2, x1: it.x + it.w / 2, z0: it.z - it.d / 2, z1: it.z + it.d / 2 });
const segRect = (s) => {
  const h = s.width / 2;
  return { x0: Math.min(s.x1, s.x2) - (s.z1 === s.z2 ? 0 : h), x1: Math.max(s.x1, s.x2) + (s.z1 === s.z2 ? 0 : h),
           z0: Math.min(s.z1, s.z2) - (s.x1 === s.x2 ? 0 : h), z1: Math.max(s.z1, s.z2) + (s.x1 === s.x2 ? 0 : h) };
};
const overlap = (a, b) => a.x0 < b.x1 - TOL && b.x0 < a.x1 - TOL && a.z0 < b.z1 - TOL && b.z0 < a.z1 - TOL;
const inside = (a, b) => a.x0 >= b.x0 - TOL && a.x1 <= b.x1 + TOL && a.z0 >= b.z0 - TOL && a.z1 <= b.z1 + TOL;
const level = (y) => Math.round(y / 0.35); // which platform surface something stands on

let failures = 0, cities = 0, minWidth = Infinity, maxWidth = 0, minStreet = Infinity;
const fail = (msg) => { failures++; if (failures <= 10) console.error("FAIL", msg); };

for (let t = 0; t < 200; t++) {
  const city = layoutCity(randomTree(50 + t * 20), "root");
  cities++;
  const byPath = new Map(city.folders.map((f) => [f.path, f]));
  const parentOf = (path) => byPath.get(path.includes("/") ? path.slice(0, path.lastIndexOf("/")) : "root");

  // Things that stand on each platform surface: towers, child platforms, roads.
  const groups = new Map();
  const add = (key, kind, r, name) => {
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push({ kind, r, name });
  };
  for (const f of city.files) {
    minWidth = Math.min(minWidth, f.w); maxWidth = Math.max(maxWidth, f.w);
    const p = parentOf(f.path);
    if (!inside(rect(f), rect(p))) fail(`file ${f.path} sticks out of ${p.path}`);
    add(p.path, "file", rect(f), f.path);
  }
  for (const f of city.folders.slice(1)) {
    const p = parentOf(f.path);
    if (f.depth !== p.depth + 1) fail(`folder ${f.path} has the wrong depth`);
    if (!inside(rect(f), rect(p))) fail(`folder ${f.path} sticks out of ${p.path}`);
    add(p.path, "folder", rect(f), f.path);
  }
  // Roads sit on the surface of the platform they were laid out on.
  for (const s of city.streets) {
    const r = segRect(s);
    const host = city.folders.find((f) => level(f.y + f.h / 2) === level(s.y) && inside(r, rect(f)));
    if (!host) { fail(`road at y=${s.y} is not on any platform`); continue; }
    add(host.path, "road", r, "road");
  }
  for (const [path, items] of groups) {
    for (let i = 0; i < items.length; i++) {
      for (let j = i + 1; j < items.length; j++) {
        const a = items[i], b = items[j];
        if (a.kind === "road" && b.kind === "road") continue; // rings may share an edge
        if (overlap(a.r, b.r)) fail(`${a.kind} ${a.name} overlaps ${b.kind} ${b.name} in ${path}`);
        if (a.kind === "folder" && b.kind === "folder") {
          const gx = Math.max(a.r.x0 - b.r.x1, b.r.x0 - a.r.x1);
          const gz = Math.max(a.r.z0 - b.r.z1, b.r.z0 - a.r.z1);
          minStreet = Math.min(minStreet, Math.max(gx, gz));
        }
      }
    }
  }
  for (const c of city.centerLines) if (!city.streets.length) fail("center line without streets");
}

console.log(`${cities} cities checked, tower width ${minWidth.toFixed(2)} to ${maxWidth.toFixed(2)}, ` +
  `closest sibling folders ${minStreet.toFixed(2)} apart (street = ${STREET})`);
if (minStreet < STREET - TOL) fail(`sibling folders closer than a street: ${minStreet}`);
if (failures) { console.error(`${failures} failures`); process.exit(1); }
console.log("OK: no overlaps");
