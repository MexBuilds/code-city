import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { Canvas } from "@react-three/fiber";
import City, { colorForExt } from "./City.jsx";
import GlowPanel from "./GlowPanel.jsx";
import { glowLevels } from "./activity.js";
import {
  cacheClear,
  cacheSize,
  clearToken,
  fetchTree,
  getRateLimit,
  getToken,
  parseRepo,
  setToken,
  subscribe,
} from "./github.js";
import { layoutCity } from "./layout.js";
import useActivity from "./useActivity.js";

function formatBytes(n) {
  if (n < 1024) return `${n} B`;
  if (n < 1024 ** 2) return `${(n / 1024).toFixed(1)} KB`;
  return `${(n / 1024 ** 2).toFixed(1)} MB`;
}

const changes = (n) => `${n} commit${n === 1 ? "" : "s"}`;

function formatTime(ms) {
  return new Date(ms).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
}

// Optional GitHub token. Kept only in this browser; sent only to api.github.com.
function TokenPanel({ token, onClear, onClose }) {
  const [draft, setDraft] = useState("");
  const [cacheBytes, setCacheBytes] = useState(() => cacheSize());
  useEffect(() => setCacheBytes(cacheSize()), [token]); // clearing the token also clears the cache
  return (
    <div className="panel token" role="dialog" aria-label="GitHub token">
      <p>
        Optional. A GitHub token raises the limit from 60 to 5,000 requests per hour. It is saved only in this
        browser (localStorage) and sent only to api.github.com.{" "}
        <a href="https://github.com/settings/personal-access-tokens/new" target="_blank" rel="noreferrer">
          Create a token
        </a>{" "}
        (no extra permissions needed for public repos).
      </p>
      {token ? (
        <div className="token-row">
          <span className="token-saved">Token saved, ends in …{token.slice(-4)}</span>
          <button type="button" className="danger" onClick={onClear}>
            Clear token
          </button>
        </div>
      ) : (
        <div
          className="token-row"
          onKeyDown={(e) => {
            if (e.key === "Enter" && draft.trim()) {
              e.preventDefault();
              setToken(draft);
              setDraft("");
            }
          }}
        >
          <input
            type="password"
            aria-label="GitHub token"
            placeholder="github_pat_… or ghp_…"
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            autoComplete="off"
            spellCheck={false}
          />
          <button
            type="button"
            disabled={!draft.trim()}
            onClick={() => {
              setToken(draft);
              setDraft("");
            }}
          >
            Save
          </button>
        </div>
      )}
      <div className="token-row cache-row">
        <span>Cached GitHub data: {formatBytes(cacheBytes)}</span>
        <button
          type="button"
          className="ghost"
          disabled={cacheBytes === 0}
          onClick={() => {
            cacheClear();
            setCacheBytes(cacheSize());
          }}
        >
          Clear cache
        </button>
        <button type="button" className="ghost" onClick={onClose}>
          Close
        </button>
      </div>
    </div>
  );
}

function RateLimitBadge({ rate, hasToken }) {
  if (!rate) return null;
  const out = rate.remaining <= 0;
  const reset = rate.reset ? ` · resets ${formatTime(rate.reset)}` : "";
  return (
    <div className={`panel rate${out ? " out" : ""}`} title="GitHub API requests left this hour">
      {out
        ? `GitHub limit hit${reset}${hasToken ? "" : " · add a token for more"}`
        : `GitHub API: ${rate.remaining.toLocaleString()}${rate.limit ? ` / ${rate.limit.toLocaleString()}` : ""} left${reset}`}
    </div>
  );
}

export default function App() {
  // Read once: load() later adds ?repo= to the URL, which must not trigger a second load.
  const [initial] = useState(() => new URLSearchParams(location.search).get("repo") || "");
  const [input, setInput] = useState(initial || "pmndrs/zustand");
  const [status, setStatus] = useState({ state: "idle" });
  const [data, setData] = useState(null);
  const [hover, setHover] = useState(null);
  const [mouse, setMouse] = useState({ x: 0, y: 0 });
  const [showToken, setShowToken] = useState(false);
  const [glowOn, setGlowOn] = useState(false);
  const token = useSyncExternalStore(subscribe, getToken);
  const rate = useSyncExternalStore(subscribe, getRateLimit);

  const city = useMemo(() => (data ? layoutCity(data.entries, data.repo) : null), [data]);

  // Off while another repo loads, which cancels the running requests.
  const activity = useActivity({ data, enabled: glowOn && status.state !== "loading", token });
  const counts = glowOn ? activity.result?.counts : null;
  const glow = useMemo(() => (counts && city ? glowLevels(counts, city.files) : null), [counts, city]);

  // Without a token the glow needs a new click, so it never spends the small limit by itself.
  const handleClearToken = useCallback(() => {
    setGlowOn(false);
    clearToken();
  }, []);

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
      setHover(null); // the hovered tower may not exist in the new city
      setData(result);
      setGlowOn((on) => on && !!getToken()); // without a token, each repo needs its own click
      setStatus({ state: "done" });
      const url = new URL(location.href);
      url.searchParams.set("repo", `${parsed.owner}/${parsed.repo}`);
      history.replaceState(null, "", url);
    } catch (err) {
      setStatus({ state: "error", message: err.message, kind: err.kind });
    }
  }, []);

  // A new or cleared token makes the "token rejected" error out of date.
  useEffect(() => {
    setStatus((s) => (s.kind === "bad-token" ? { state: "idle" } : s));
  }, [token]);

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
          <City city={city} hover={hover} setHover={setHover} glow={glow} />
        </Canvas>
      ) : (
        <div className="empty">Paste a public GitHub repo to build its city.</div>
      )}

      <div className="panel bar">
        <form
          className="repo-form"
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
        <button
          type="button"
          className={`ghost${token ? " has-token" : ""}`}
          aria-expanded={showToken}
          onClick={() => setShowToken((v) => !v)}
          title={token ? "A GitHub token is saved in this browser" : "Add an optional GitHub token"}
        >
          {token ? "Token on" : "Token"}
        </button>
        {showToken && <TokenPanel token={token} onClear={handleClearToken} onClose={() => setShowToken(false)} />}
      </div>

      {status.state === "error" && !showToken && (
        <div className="panel error" role="alert">
          {status.message}
          {status.kind === "rate-limit" && !token && (
            <button type="button" className="link" onClick={() => setShowToken(true)}>
              Add a token
            </button>
          )}
          {status.kind === "bad-token" && token && (
            <button type="button" className="link" onClick={handleClearToken}>
              Clear token
            </button>
          )}
        </div>
      )}

      <RateLimitBadge rate={rate} hasToken={!!token} />

      {data && city && (
        <div className="panel info">
          <div className="repo">
            {data.owner}/{data.repo} <span>@ {data.branch}</span>
          </div>
          <div className="commit">
            {data.sha.slice(0, 7)}
            {data.fromCache && !data.stale && <span> · from cache</span>}
          </div>
          {data.stale && (
            <div className="warn">Saved copy, may be out of date: GitHub could not be asked for the latest version.</div>
          )}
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
          <GlowPanel
            on={glowOn}
            onToggle={() => setGlowOn((v) => !v)}
            activity={activity}
            lit={!!glow?.some((g) => g > 0)}
            hasToken={!!token}
            rate={rate}
            onAddToken={() => setShowToken(true)}
            onClearToken={handleClearToken}
          />
        </div>
      )}

      {city && (
        <div className="panel help">
          WASD to fly · Q/E down/up · Shift for speed · Drag to look · Scroll to zoom · V to change view
        </div>
      )}

      {hovered && (
        <div className="tooltip" style={{ left: mouse.x + 14, top: mouse.y + 14 }}>
          <div className="path">{hover.kind === "folder" ? `${hovered.path}/` : hovered.path}</div>
          <div className="meta">
            {hover.kind === "file" ? formatBytes(hovered.size) : `${hovered.files.toLocaleString()} files`}
            {hover.kind === "file" && counts && ` · changed in ${changes(counts.get(hovered.path) || 0)}`}
            {hover.kind === "file" && counts && activity.result.read < activity.result.total && " so far"}
          </div>
        </div>
      )}
    </div>
  );
}
