// Builds the city: folders become flat platforms, files become towers on them.
// Each folder's contents are packed into rows (shelf packing), then the folder
// platform is drawn around them. Nested folders stack one level higher.

const FILE = 1; // footprint of a file tower
const GAP = 0.5; // space between items
const PAD = 0.7; // border of a folder platform around its contents
export const PLATFORM_H = 0.35;

export function fileHeight(size) {
  return 0.25 + Math.log10(size + 1) * 1.6; // 1 KB ~ 5, 100 KB ~ 8.25, 1 MB ~ 9.9
}

function buildTree(entries, rootName) {
  const root = { name: rootName, path: "", folders: new Map(), files: [] };
  const getFolder = (parts) => {
    let node = root;
    for (const p of parts) {
      if (!node.folders.has(p)) {
        const path = node.path ? `${node.path}/${p}` : p;
        node.folders.set(p, { name: p, path, folders: new Map(), files: [] });
      }
      node = node.folders.get(p);
    }
    return node;
  };
  for (const e of entries) {
    const parts = e.path.split("/");
    if (e.type === "tree") getFolder(parts);
    else getFolder(parts.slice(0, -1)).files.push({ name: parts.at(-1), path: e.path, size: e.size });
  }
  return root;
}

// Returns { w, d, node, items:[{x, z, item}] } with x,z relative to the top-left of the content area.
function measure(node) {
  const items = [
    ...[...node.folders.values()].map(measure).map((m) => ({ kind: "folder", w: m.w, d: m.d, m })),
    ...node.files.map((f) => ({ kind: "file", w: FILE, d: FILE, f })),
  ];
  items.sort((a, b) => b.d - a.d || b.w - a.w || (b.f?.size ?? 0) - (a.f?.size ?? 0));

  if (!items.length) return { node, w: FILE + PAD * 2, d: FILE + PAD * 2, placed: [] };

  // Try a few widths and keep the most compact, square-ish result.
  const area = items.reduce((s, it) => s + (it.w + GAP) * (it.d + GAP), 0);
  const widest = items.reduce((s, it) => Math.max(s, it.w), 0);
  let best = null;
  for (const k of [1, 1.15, 1.35, 1.6]) {
    const r = skyline(items, Math.max(widest, Math.sqrt(area) * k));
    const score = Math.max(r.w, r.d) ** 2 + r.w * r.d;
    if (!best || score < best.score) best = { ...r, score };
  }
  return { node, w: best.w + PAD * 2, d: best.d + PAD * 2, placed: best.placed };
}

// Skyline bottom-left packing: each item goes to the lowest spot along the
// current "skyline" where it fits, so short items fill gaps beside tall ones.
function skyline(items, width) {
  const W = width + GAP;
  let sky = [{ x: 0, w: W, z: 0 }];
  const placed = [];
  let maxX = 0, maxZ = 0;
  for (const it of items) {
    const iw = it.w + GAP, id = it.d + GAP;
    let pick = null;
    for (let i = 0; i < sky.length; i++) {
      const x = sky[i].x;
      if (x + iw > W + 1e-6) break;
      let z = 0;
      for (let j = i; j < sky.length && sky[j].x < x + iw - 1e-6; j++) z = Math.max(z, sky[j].z);
      if (!pick || z < pick.z - 1e-6) pick = { x, z };
    }
    if (!pick) pick = { x: 0, z: sky.reduce((m, s) => Math.max(m, s.z), 0) }; // wider than W: own row
    placed.push({ x: pick.x, z: pick.z, it });
    maxX = Math.max(maxX, pick.x + it.w);
    maxZ = Math.max(maxZ, pick.z + it.d);

    // Raise the skyline over [x, x+iw).
    const x0 = pick.x, x1 = pick.x + iw, next = [];
    for (const s of sky) {
      const s1 = s.x + s.w;
      if (s1 <= x0 + 1e-6 || s.x >= x1 - 1e-6) { next.push(s); continue; }
      if (s.x < x0) next.push({ x: s.x, w: x0 - s.x, z: s.z });
      if (s1 > x1) next.push({ x: x1, w: s1 - x1, z: s.z });
    }
    next.push({ x: x0, w: iw, z: pick.z + id });
    next.sort((a, b) => a.x - b.x);
    sky = [];
    for (const s of next) {
      const last = sky.at(-1);
      if (last && Math.abs(last.z - s.z) < 1e-6) last.w += s.w;
      else sky.push({ ...s });
    }
  }
  return { w: maxX, d: maxZ, placed };
}

// Turns the measured tree into flat lists with absolute centers.
function place(m, ox, oz, depth, out) {
  out.folders.push({
    path: m.node.path || out.rootName,
    files: countFiles(m.node),
    x: ox + m.w / 2,
    z: oz + m.d / 2,
    y: depth * PLATFORM_H + PLATFORM_H / 2,
    w: m.w,
    d: m.d,
    h: PLATFORM_H,
    depth,
  });
  for (const { x, z, it } of m.placed) {
    const ax = ox + PAD + x;
    const az = oz + PAD + z;
    if (it.kind === "folder") place(it.m, ax, az, depth + 1, out);
    else {
      const h = fileHeight(it.f.size);
      out.files.push({
        path: it.f.path,
        size: it.f.size,
        ext: extOf(it.f.name),
        x: ax + FILE / 2,
        z: az + FILE / 2,
        y: (depth + 1) * PLATFORM_H + h / 2,
        w: FILE,
        d: FILE,
        h,
      });
    }
  }
}

function countFiles(node) {
  let n = node.files.length;
  for (const f of node.folders.values()) n += countFiles(f);
  return n;
}

export function extOf(name) {
  const i = name.lastIndexOf(".");
  return i > 0 ? name.slice(i + 1).toLowerCase() : name.toLowerCase();
}

export function layoutCity(entries, rootName) {
  const m = measure(buildTree(entries, rootName));
  const out = { folders: [], files: [], rootName };
  place(m, -m.w / 2, -m.d / 2, 0, out);
  out.size = Math.max(m.w, m.d);
  return out;
}
