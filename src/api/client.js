// Shared GitHub API client: token, rate limit, errors and caching in one place.
// Later features (commits, issues) should call ghRequest / ghCached / ghPages
// instead of fetch, so they get the token, friendly errors and the cache for free.

import { cacheClear, cacheGeneration, cacheRead, cacheTouch, cacheWrite } from "./cache.js";

export const API = "https://api.github.com";
const TOKEN_KEY = "codecity.githubToken";

// ---------- token (kept only in this browser's localStorage) ----------

const listeners = new Set();
function emit() {
  for (const fn of listeners) fn();
}
export function subscribe(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

function readToken() {
  try {
    return localStorage.getItem(TOKEN_KEY) || "";
  } catch {
    return "";
  }
}

let token = readToken();
let rateLimit = null; // { remaining, limit, reset (ms epoch), used }

export function getToken() {
  return token;
}

export function setToken(value) {
  token = (value || "").trim();
  try {
    if (token) localStorage.setItem(TOKEN_KEY, token);
    else localStorage.removeItem(TOKEN_KEY);
  } catch {
    // Storage blocked: the token still works for this page visit.
  }
  rateLimit = null; // the limit belongs to the old token (or to no token)
  emit();
}

// Also clears the cache: trees read with the token (maybe private) must not stay readable without it.
export function clearToken() {
  cacheClear();
  setToken("");
}

// ---------- rate limit ----------

export function getRateLimit() {
  return rateLimit;
}

function readRateLimit(headers) {
  const remaining = headers.get("x-ratelimit-remaining");
  if (remaining == null) return;
  const resource = headers.get("x-ratelimit-resource");
  if (resource && resource !== "core") return; // e.g. search has its own small bucket
  rateLimit = {
    remaining: Number(remaining),
    limit: Number(headers.get("x-ratelimit-limit")) || null,
    reset: Number(headers.get("x-ratelimit-reset")) * 1000 || null,
    used: Number(headers.get("x-ratelimit-used")) || null,
  };
  emit();
}

// ---------- errors ----------

// kind: "not-found" | "rate-limit" | "bad-token" | "forbidden" | "network" | "aborted" | "http"
export class GitHubError extends Error {
  constructor(message, { kind, status = 0, reset = null } = {}) {
    super(message);
    this.name = "GitHubError";
    this.kind = kind;
    this.status = status;
    this.reset = reset;
  }
}

async function errorFor(res, notFound) {
  let apiMessage = "";
  try {
    apiMessage = (await res.json()).message || "";
  } catch {}
  const remaining = res.headers.get("x-ratelimit-remaining");
  const retryAfter = Number(res.headers.get("retry-after"));
  const resetHeader = Number(res.headers.get("x-ratelimit-reset"));

  // GitHub answers 422, not 404, when a branch or commit does not exist.
  const noCommit = res.status === 422 && /^no commit found/i.test(apiMessage);
  if (res.status === 404 || noCommit) {
    return new GitHubError(notFound || "Not found on GitHub.", { kind: "not-found", status: res.status });
  }
  if (res.status === 401) {
    return new GitHubError("GitHub rejected your token (it may be expired or mistyped). Clear it or paste a new one.", {
      kind: "bad-token",
      status: 401,
    });
  }
  const limited =
    res.status === 429 || (res.status === 403 && (remaining === "0" || retryAfter > 0 || /rate limit/i.test(apiMessage)));
  if (limited) {
    const reset = retryAfter > 0 ? Date.now() + retryAfter * 1000 : resetHeader ? resetHeader * 1000 : null;
    const when = reset ? ` Try again after ${new Date(reset).toLocaleTimeString()}.` : "";
    const hint = token
      ? ""
      : " Without a token GitHub allows 60 requests per hour; add a token to get 5,000.";
    return new GitHubError(`GitHub rate limit reached.${when}${hint}`, { kind: "rate-limit", status: res.status, reset });
  }
  if (res.status === 403) {
    return new GitHubError(`GitHub refused this request${apiMessage ? `: ${apiMessage}` : "."}`, {
      kind: "forbidden",
      status: 403,
    });
  }
  return new GitHubError(`GitHub API error ${res.status}${apiMessage ? `: ${apiMessage}` : ""}`, {
    kind: "http",
    status: res.status,
  });
}

// ---------- requests ----------

// Accepts "/repos/..." or a full https://api.github.com/... URL (e.g. a Link
// header's next page). Anything else is refused, so the token can only ever
// go to api.github.com.
function resolve(pathOrUrl) {
  const url = new URL(pathOrUrl, API);
  if (url.origin !== API) throw new Error(`Refusing to call ${url.origin}; only ${API} is allowed.`);
  return url.href;
}

// One request. Returns { data, status, headers, etag }; status 304 has data = null.
// Options: accept (media type), etag (sends If-None-Match), notFound (404 message), text (read body as text),
// signal (AbortSignal; an aborted request throws kind "aborted").
export async function ghRequest(pathOrUrl, { accept = "application/vnd.github+json", etag, notFound, text, signal } = {}) {
  const url = resolve(pathOrUrl);
  // fetch() throws on such a header, which would look like a network problem.
  if (/[^\x21-\x7e]/.test(token)) {
    throw new GitHubError("Your token contains a character that tokens never have. Clear it and paste it again.", {
      kind: "bad-token",
    });
  }
  const headers = { Accept: accept, "X-GitHub-Api-Version": "2022-11-28" };
  if (token) headers.Authorization = `Bearer ${token}`;
  if (etag) headers["If-None-Match"] = etag;

  const dropped = () =>
    signal?.aborted
      ? new GitHubError("Request cancelled.", { kind: "aborted" })
      : new GitHubError("Could not reach GitHub. Check your internet connection.", { kind: "network" });
  let res;
  try {
    res = await fetch(url, { headers, signal });
  } catch {
    throw dropped();
  }
  if (signal?.aborted) throw dropped(); // its rate limit may belong to an old token
  readRateLimit(res.headers);

  if (res.status === 304) return { data: null, status: 304, headers: res.headers, etag };
  if (!res.ok) throw await errorFor(res, notFound);
  let data;
  try {
    data = text || accept.endsWith(".sha") ? (await res.text()).trim() : await res.json();
  } catch {
    throw dropped(); // the connection broke while the body was loading
  }
  return { data, status: res.status, headers: res.headers, etag: res.headers.get("etag") };
}

// A request whose answer is kept in the browser cache under `key`.
//   maxAge: how long (ms) a cached answer is used without asking GitHub.
//           Use Infinity for answers that never change (anything keyed by a sha).
//   transform: shrink the raw answer before storing it (localStorage is small).
// After maxAge it asks again with the stored ETag; a 304 answer costs no download
// (and, with a token, no rate limit). If GitHub is unreachable or the limit is hit,
// an old cached answer is returned instead of an error.
// Returns { data, source: "cache" | "revalidated" | "network" | "stale" }.
export async function ghCached(pathOrUrl, { key, maxAge = 5 * 60 * 1000, transform = (d) => d, ...options }) {
  const entry = cacheRead(key);
  if (entry && Date.now() - entry.savedAt < maxAge) return { data: entry.value, source: "cache" };

  const generation = cacheGeneration();
  const cleared = () => generation !== cacheGeneration(); // then nothing may be saved
  let res;
  try {
    res = await ghRequest(pathOrUrl, { ...options, etag: entry?.etag || undefined });
  } catch (err) {
    if (entry && (err.kind === "rate-limit" || err.kind === "network")) return { data: entry.value, source: "stale" };
    throw err;
  }
  if (res.status === 304 && entry) {
    if (!cleared()) cacheTouch(key, entry);
    return { data: entry.value, source: "revalidated" };
  }
  const data = transform(res.data);
  if (!cleared()) cacheWrite(key, data, res.etag);
  return { data, source: "network" };
}

export function nextLink(headers) {
  const link = headers.get("link") || "";
  const m = link.match(/<([^>]+)>;\s*rel="next"/);
  return m ? m[1] : null;
}

// Follows GitHub's Link header through a list endpoint (commits, issues, ...).
// Returns all items. onPage(items, pageNumber, hasMore) lets callers show progress.
export async function ghPages(path, { perPage = 100, maxPages = 10, onPage, ...options } = {}) {
  const first = new URL(path, API);
  if (!first.searchParams.has("per_page")) first.searchParams.set("per_page", String(perPage));
  let url = first.href;
  const items = [];
  for (let page = 1; url && page <= maxPages; page++) {
    const res = await ghRequest(url, options);
    const batch = Array.isArray(res.data) ? res.data : [];
    items.push(...batch);
    url = nextLink(res.headers);
    onPage?.(batch, page, !!url);
  }
  return items;
}
