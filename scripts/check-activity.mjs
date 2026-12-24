// Checks the busy-file glow: counting and scaling, then the GitHub reads
// against a fake fetch. Run: npm run check:activity
import assert from "node:assert/strict";
import {
  BULK, countChanges, glowLevels, isLockfile, MAX_ANON, MAX_COMMITS, packHistory, pickCommits, readBudget, RESERVE,
  sinceDate, slimFiles, unpackHistory,
} from "../src/activity.js";

let passed = 0;
async function check(name, fn) {
  await fn();
  passed++;
  console.log(`ok  ${name}`);
}

const commit = (sha, extra) => ({ sha, parents: [{}], author: { login: "ann", type: "User" }, ...extra });

// ---------- pure logic ----------

await check("the window starts 90 days back, at the start of a UTC day", () => {
  assert.equal(sinceDate(Date.UTC(2026, 11, 24, 6, 30)), "2026-09-25T00:00:00.000Z");
  assert.equal(sinceDate(Date.UTC(2026, 11, 24, 23, 59)), "2026-09-25T00:00:00.000Z");
});

await check("merges and bots are skipped, the rest is capped", () => {
  const r = pickCommits([
    commit("a"),
    commit("b", { parents: [{}, {}] }),
    commit("c", { author: { login: "renovate[bot]", type: "Bot" } }),
    commit("d", { author: null, commit: { author: { name: "dependabot[bot]" } } }),
    commit("e", { author: null }),
  ]);
  assert.deepEqual(r, { shas: ["a", "e"], merges: 1, bots: 2, capped: false });
  const many = pickCommits(Array.from({ length: MAX_COMMITS + 1 }, (_, i) => commit(`${i}`)));
  assert.equal(many.shas.length, MAX_COMMITS);
  assert.equal(many.shas[0], "0");
  assert.ok(many.capped);
});

await check("the budget respects the cap, the reserve and the reset time", () => {
  const now = 1000;
  assert.equal(readBudget({ hasToken: true, rate: null, now }), MAX_COMMITS);
  assert.equal(readBudget({ hasToken: false, rate: null, now }), MAX_ANON);
  assert.equal(readBudget({ hasToken: false, rate: { remaining: 20, reset: 2000 }, now }), 20 - RESERVE);
  assert.equal(readBudget({ hasToken: true, rate: { remaining: 2, reset: 2000 }, now }), 0);
  assert.equal(readBudget({ hasToken: true, rate: { remaining: 0, reset: 900 }, now }), MAX_COMMITS);
});

await check("changes follow renames, also chains and swaps", () => {
  const chain = countChanges([[["c", "b"]], [["b", "a"], ["x"]], [["a"], ["x"]]]);
  assert.deepEqual([...chain], [["c", 3], ["x", 2]]);
  const swap = countChanges([[["a", "b"], ["b", "a"]], [["a"]], [["a"]]]);
  assert.deepEqual([...swap], [["a", 1], ["b", 3]]);
  assert.deepEqual(
    slimFiles([
      { filename: "n", previous_filename: "o", status: "renamed" },
      { filename: "n2", previous_filename: "o", status: "copied" },
    ]),
    [["n", "o"], ["n2"]],
  );
});

await check("glow: one change is dark, outliers do not dim the rest, no NaN", () => {
  const counts = new Map([["one", 1], ["package-lock.json", 900], ["deleted", 900], ["huge", 1000]]);
  const files = [{ path: "one" }, { path: "package-lock.json" }, { path: "none" }, { path: "huge" }];
  for (let i = 0; i < 20; i++) {
    files.push({ path: `f${i}` });
    counts.set(`f${i}`, 8);
  }
  const g = glowLevels(counts, files);
  assert.deepEqual([...g.slice(0, 5)], [0, 0, 0, 1, 1]);
  assert.equal(glowLevels(new Map([["a", 2]]), [{ path: "a" }])[0], 0.5); // a quiet repo stays dim
  assert.equal(glowLevels(new Map(), []).length, 0);
  assert.deepEqual([...glowLevels(new Map(), [{ path: "a" }])], [0]);
});

await check("lockfiles", () => {
  for (const p of ["yarn.lock", "a/package-lock.json", "go.sum", "Cargo.lock", "bun.lockb"]) assert.ok(isLockfile(p), p);
  for (const p of ["lock.js", "src/locksmith.ts", "package.json"]) assert.ok(!isLockfile(p), p);
});

await check("the cache form survives a round trip and rejects bad data", () => {
  const h = {
    head: "h", since: "s", pages: 1, capped: false, merges: 0, bots: 0,
    commits: [{ sha: "1", files: [["b", "a"], ["c"]] }, { sha: "2", files: null }, { sha: "3", files: BULK }, { sha: "4", files: [] }],
  };
  const stored = JSON.parse(JSON.stringify(packHistory(h)));
  assert.deepEqual(unpackHistory(stored), h);
  assert.equal(unpackHistory({ ...stored, v: 0 }), null);
  assert.equal(unpackHistory({ ...stored, paths: [] }), null);
  assert.equal(unpackHistory({ v: 1 }), null);
  assert.equal(unpackHistory(null), null);
});

// ---------- GitHub reads, with a fake browser ----------

const store = new Map();
globalThis.localStorage = {
  get length() { return store.size; },
  key: (i) => [...store.keys()][i] ?? null,
  getItem: (k) => store.get(k) ?? null,
  setItem: (k, v) => void store.set(k, String(v)),
  removeItem: (k) => void store.delete(k),
};

let calls = [], running = 0, most = 0;
let list = [], onRead = () => {}, remaining = 5000;
const listReads = () => calls.filter((u) => u.includes("/commits?"));
const fileReads = () => calls.filter((u) => /\/commits\/\w/.test(u));

globalThis.fetch = async (href, { signal } = {}) => {
  calls.push(href);
  most = Math.max(most, ++running);
  try {
    await new Promise((r) => setTimeout(r, 1));
    signal?.throwIfAborted();
    const url = new URL(href);
    const headers = {
      "x-ratelimit-remaining": String(--remaining),
      "x-ratelimit-limit": "5000",
      "x-ratelimit-reset": String(Math.floor(Date.now() / 1000) + 3600),
    };
    const json = (body, status = 200, more) => new Response(JSON.stringify(body), { status, headers: { ...headers, ...more } });
    if (url.pathname.endsWith("/commits")) {
      const page = Number(url.searchParams.get("page") || 1);
      const batch = list.slice((page - 1) * 100, page * 100);
      url.searchParams.set("page", page + 1);
      return json(batch, 200, list.length > page * 100 ? { link: `<${url.href}>; rel="next"` } : {});
    }
    const sha = url.pathname.split("/").at(-1);
    const special = onRead(sha, fileReads().length);
    if (special) return json({ message: special.message || "" }, special.status || 200, special.headers);
    return json({ files: [{ filename: "hot.js", status: "modified" }, { filename: `${sha}.js`, status: "added" }] });
  } finally {
    running--;
  }
};

const { fetchActivity } = await import("../src/api/history.js");
const { clearToken, ghCached, setToken } = await import("../src/api/client.js");
const { cacheRead } = await import("../src/api/cache.js");

const make = (n, from = 0) => Array.from({ length: n }, (_, i) => commit(`c${from + n - 1 - i}`));
const repo = { owner: "O", repo: "R", sha: "head1" };
const KEY = "commits:o/r";
function reset({ token = "t", commits = make(20), quota = 5000 } = {}) {
  clearToken();
  if (token) setToken(token);
  calls = [];
  most = 0;
  list = commits;
  remaining = quota;
  onRead = () => {};
}

await check("reads every commit, at most 6 at a time, and a rerun costs nothing", async () => {
  reset();
  const seen = [];
  const r = await fetchActivity(repo, { onProgress: (a, b) => seen.push([a, b]) });
  assert.equal(r.counts.get("hot.js"), 20);
  assert.equal(r.read, 20);
  assert.equal(r.error, null);
  assert.ok(most > 1 && most <= 6, `${most} at once`);
  assert.deepEqual([seen[0], seen.at(-1)], [[0, 20], [20, 20]]);
  calls = [];
  assert.equal((await fetchActivity(repo)).counts.get("hot.js"), 20);
  assert.equal(calls.length, 0);
});

await check("a new head reads only the new commits", async () => {
  list = [...make(3, 20), ...list];
  const r = await fetchActivity({ ...repo, sha: "head2" });
  assert.equal(listReads().length, 1);
  assert.equal(fileReads().length, 3);
  assert.equal(r.counts.get("hot.js"), 23);
});

await check("a busy repo with a token stops at 300 commits and says so", async () => {
  reset({ commits: make(700) });
  const r = await fetchActivity(repo);
  assert.equal(listReads().length, 5);
  assert.equal(fileReads().length, MAX_COMMITS);
  assert.ok(r.capped);
});

await check("without a token: one list page and 30 commits, newest first", async () => {
  reset({ token: "", commits: make(120), quota: 60 });
  const r = await fetchActivity(repo);
  assert.equal(calls.length, 1 + MAX_ANON);
  assert.equal(r.read, MAX_ANON);
  assert.equal(r.total, 100);
  assert.ok(r.capped);
  assert.ok(r.counts.has("c119.js") && !r.counts.has("c0.js"));
  await fetchActivity(repo); // "Read more" stops before the reserve
  assert.equal(remaining, RESERVE);
});

await check("the rate limit midway keeps what was read, and the next run goes on", async () => {
  reset();
  onRead = (_sha, n) => n > 10 && { status: 429, message: "rate limit" };
  const r = await fetchActivity(repo);
  assert.equal(r.error.kind, "rate-limit");
  assert.ok(r.read >= 5 && r.read < 20, `${r.read} read`);
  assert.ok(calls.length < 20);
  onRead = () => {};
  calls = [];
  const again = await fetchActivity(repo);
  assert.equal(again.read, 20);
  assert.equal(calls.length, 20 - r.read);
});

await check("a list that cannot be refreshed falls back to the saved one", async () => {
  reset();
  await fetchActivity(repo);
  const real = globalThis.fetch;
  globalThis.fetch = async () => { throw new TypeError("offline"); };
  try {
    const r = await fetchActivity({ ...repo, sha: "head3" });
    assert.ok(r.stale);
    assert.equal(r.counts.get("hot.js"), 20);
    await assert.rejects(fetchActivity({ owner: "x", repo: "y", sha: "z" }), { kind: "network" });
  } finally {
    globalThis.fetch = real;
  }
});

await check("mass edits are ignored and one failing commit is skipped", async () => {
  reset();
  onRead = (sha) =>
    sha === "c3" ? { headers: { link: '<https://api.github.com/x?page=2>; rel="next"' } } : sha === "c4" && { status: 500 };
  const r = await fetchActivity(repo);
  assert.equal(r.bulk, 1);
  assert.equal(r.read, 19);
  assert.equal(r.failed, 1);
  assert.equal(r.error, null);
  assert.equal(r.counts.get("hot.js"), 18);
});

await check("an abort stops new requests, keeps paid work and is not a network error", async () => {
  reset({ commits: make(100) });
  const c = new AbortController();
  onRead = (_sha, n) => void (n > 20 && c.abort());
  await assert.rejects(fetchActivity(repo, { signal: c.signal }), { kind: "aborted" });
  const n = calls.length;
  assert.ok(n < 40, `${n} requests`);
  await new Promise((r) => setTimeout(r, 10));
  assert.equal(calls.length, n);
  assert.ok(unpackHistory(cacheRead(KEY).value).commits.some((x) => x.files));
});

await check("the reserve holds after a page reload, when the limit is not known yet", async () => {
  reset({ token: "", commits: make(100), quota: 60 });
  await fetchActivity(repo);
  setToken(""); // forgets the known limit, like a reload
  remaining = 26;
  await fetchActivity(repo);
  assert.equal(remaining, RESERVE);
});

await check("reading goes on when the browser cannot save", async () => {
  reset({ token: "", commits: make(100), quota: 5000 });
  const real = localStorage.setItem;
  localStorage.setItem = () => { throw new Error("quota"); };
  try {
    assert.equal((await fetchActivity(repo)).read, 30);
    assert.equal((await fetchActivity(repo)).read, 60);
    clearToken(); // also forgets the copy in memory
    assert.equal((await fetchActivity(repo)).read, 30);
  } finally {
    localStorage.setItem = real;
  }
});

await check("when no commit can be read, the error says why", async () => {
  reset({ commits: make(10) });
  onRead = () => ({ status: 500 });
  const r = await fetchActivity(repo);
  assert.equal(r.failed, 10);
  assert.equal(r.error.kind, "http");
});

await check("clearing the token midway saves nothing afterwards", async () => {
  reset();
  onRead = (_sha, n) => void (n === 10 && clearToken());
  await fetchActivity(repo);
  assert.equal(cacheRead(KEY), null);
  setToken("t");
  const pending = ghCached("/repos/o/r/commits/x", { key: "tree:x" });
  clearToken();
  await pending;
  assert.equal(cacheRead("tree:x"), null);
});

console.log(`\nOK: ${passed} checks passed`);
