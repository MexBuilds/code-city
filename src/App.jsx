import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Canvas } from "@react-three/fiber";
import City, { colorForExt } from "./City.jsx";
import { fetchTree, parseRepo } from "./github.js";
import { layoutCity } from "./layout.js";

function formatBytes(n) {
  if (n < 1024) return `${n} B`;
  if (n < 1024 ** 2) return `${(n / 1024).toFixed(1)} KB`;
  return `${(n / 1024 ** 2).toFixed(1)} MB`;
}

export default function App() {
  const initial = new URLSearchParams(location.search).get("repo") || "";
  const [input, setInput] = useState(initial || "pmndrs/zustand");
  const [status, setStatus] = useState({ state: "idle" });
  const [data, setData] = useState(null);
  const [hover, setHover] = useState(null);
  const [mouse, setMouse] = useState({ x: 0, y: 0 });

  const city = useMemo(() => (data ? layoutCity(data.entries, data.repo) : null), [data]);

  const load = useCallback(async (value) => {
    const parsed = parseRepo(value);
    if (!parsed) {
      setStatus({ state: "error", message: "Paste a link like https://github.com/owner/repo" });
      return;
    }
    setStatus({ state: "loading" });
    setHover(null);
    try {
      const result = await fetchTree(parsed);
      setData(result);
      setStatus({ state: "done" });
      const url = new URL(location.href);
      url.searchParams.set("repo", `${parsed.owner}/${parsed.repo}`);
      history.replaceState(null, "", url);
    } catch (err) {
      setStatus({ state: "error", message: err.message });
    }
  }, []);

  const started = useRef(false); // StrictMode runs effects twice; save the API quota
  useEffect(() => {
    if (initial && !started.current) {
      started.current = true;
      load(initial);
    }
  }, [initial, load]);

  const hovered = hover && city ? (hover.kind === "file" ? city.files : city.folders)[hover.index] : null;

  const topExts = useMemo(() => {
    if (!city) return [];
    const counts = {};
    for (const f of city.files) counts[f.ext] = (counts[f.ext] || 0) + 1;
    return Object.entries(counts).sort((a, b) => b[1] - a[1]).slice(0, 8);
  }, [city]);

  return (
    <div className="app" onPointerMove={(e) => setMouse({ x: e.clientX, y: e.clientY })}>
      {city ? (
        <Canvas shadows="percentage" dpr={[1, 2]} camera={{ fov: 50, near: 0.1, far: 2000 }}>
          <City city={city} hover={hover} setHover={setHover} />
        </Canvas>
      ) : (
        <div className="empty">Paste a public GitHub repo to build its city.</div>
      )}

      <form
        className="panel bar"
        onSubmit={(e) => {
          e.preventDefault();
          load(input);
        }}
      >
        <input
          aria-label="GitHub repo"
          value={input}
          onChange={(e) => setInput(e.target.value)}
          placeholder="https://github.com/owner/repo"
          spellCheck={false}
        />
        <button type="submit" disabled={status.state === "loading"}>
          {status.state === "loading" ? "Loading…" : "Build city"}
        </button>
      </form>

      {status.state === "error" && <div className="panel error" role="alert">{status.message}</div>}

      {data && city && (
        <div className="panel info">
          <div className="repo">
            {data.owner}/{data.repo} <span>@ {data.branch}</span>
          </div>
          <div className="stats">
            {city.files.length.toLocaleString()} files · {(city.folders.length - 1).toLocaleString()} folders
          </div>
          {data.truncated && <div className="warn">GitHub cut this tree short; some files are missing.</div>}
          <ul className="legend">
            {topExts.map(([ext, n]) => (
              <li key={ext}>
                <i style={{ background: colorForExt(ext) }} /> .{ext} <span>{n}</span>
              </li>
            ))}
          </ul>
        </div>
      )}

      {city && (
        <div className="panel help">
          Drag to orbit · Right-drag to pan · Scroll to zoom · WASD to fly · Q/E down/up · Shift for speed
        </div>
      )}

      {hovered && (
        <div className="tooltip" style={{ left: mouse.x + 14, top: mouse.y + 14 }}>
          <div className="path">{hover.kind === "folder" ? `${hovered.path}/` : hovered.path}</div>
          <div className="meta">
            {hover.kind === "file" ? formatBytes(hovered.size) : `${hovered.files.toLocaleString()} files`}
          </div>
        </div>
      )}
    </div>
  );
}
