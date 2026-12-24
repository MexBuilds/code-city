// Pure logic for the "busy files" glow: which commits to read, how often each
// file changed, and how strongly it glows. No fetch, React or three here, so
// scripts/check-activity.mjs can test it in Node.

export const DAYS = 90;
export const MAX_COMMITS = 300; // one request per commit, so this caps the cost
export const MAX_ANON = 30; // per run without a token (60 requests per hour)
export const RESERVE = 5; // requests left over, so another repo can still be opened

const DAY = 24 * 60 * 60 * 1000;

// Start of the window, floored to the UTC day so the cached list stays valid all day.
export function sinceDate(now) {
  return new Date(Math.floor(now / DAY - DAYS) * DAY).toISOString();
}

const isBot = (c) =>
  c.author?.type === "Bot" || /\[bot\]$/i.test(c.author?.login || "") || /\[bot\]$/i.test(c.commit?.author?.name || "");

// Drops merges (their changes are counted in the merged commits) and bots
// before any request is spent on them. Keeps the newest-first order.
export function pickCommits(raw) {
  const out = { shas: [], merges: 0, bots: 0, capped: false };
  for (const c of raw) {
    if (c.parents?.length > 1) out.merges++;
    else if (isBot(c)) out.bots++;
    else if (out.shas.length < MAX_COMMITS) out.shas.push(c.sha);
    else out.capped = true;
  }
  return out;
}

// How many commits one run may read. rate: see getRateLimit(); null = not known yet.
export function readBudget({ hasToken, rate, now }) {
  const cap = hasToken ? MAX_COMMITS : MAX_ANON;
  if (!rate || (rate.reset && rate.reset <= now)) return cap;
  return Math.max(0, Math.min(cap, rate.remaining - RESERVE));
}

// GitHub's file list in its small form: [path], or [path, oldPath] for a rename.
export function slimFiles(files) {
  return (files || []).map((f) =>
    f.status === "renamed" && f.previous_filename ? [f.filename, f.previous_filename] : [f.filename],
  );
}

// commits: slim file lists, newest first. Returns Map(current path -> number of
// commits). Going back in time, a change to an old name counts for the new one.
export function countChanges(commits) {
  const alias = new Map(); // old path -> path today
  const counts = new Map();
  for (const files of commits) {
    const today = files.map(([path]) => alias.get(path) ?? path);
    for (const path of new Set(today)) counts.set(path, (counts.get(path) || 0) + 1);
    // Only after the whole commit is resolved, so two files can swap names.
    files.forEach(([, old], i) => old && alias.set(old, today[i]));
  }
  return counts;
}

// Lockfiles change with every dependency update, which says nothing about the code.
export function isLockfile(path) {
  const name = path.slice(path.lastIndexOf("/") + 1).toLowerCase();
  return /\.(lock|lockb|lockfile)$|^(package-lock\.json|npm-shrinkwrap\.json|pnpm-lock\.yaml|go\.sum)$/.test(name);
}

// Glow per tower, 0 to 1, in the order of `files` ([{ path }]). Log scale, full
// glow at the 90th percentile of changed files, so one outlier does not dim the
// rest. A single change does not glow.
export function glowLevels(counts, files) {
  const n = files.map((f) => (isLockfile(f.path) ? 0 : counts.get(f.path) || 0));
  const busy = n.filter((c) => c >= 2).sort((a, b) => a - b);
  const full = Math.max(4, busy[Math.floor((busy.length - 1) * 0.9)] || 0);
  return Float32Array.from(n, (c) => (c < 2 ? 0 : Math.min(1, Math.log2(c) / Math.log2(full))));
}

// Runs worker(item) for every item, at most `limit` at a time, in order.
// Once shouldStop() is true no new item starts; running ones may finish.
export async function mapLimit(items, limit, worker, shouldStop = () => false) {
  let next = 0;
  const run = async () => {
    while (next < items.length && !shouldStop()) await worker(items[next++]);
  };
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, run));
}

// ---------- cache form ----------

// A history is { head, since, pages, capped, merges, bots, commits: [{ sha, files }] }.
// files: slim list, null = not read yet, BULK = too many files, ignored.
export const BULK = 0;
const VERSION = 1;

// Stores each path once and refers to it by index: localStorage is small.
export function packHistory(h) {
  const index = new Map();
  const id = (path) => {
    if (!index.has(path)) index.set(path, index.size);
    return index.get(path);
  };
  const commits = h.commits.map(({ sha, files }) => [
    sha,
    files && files.map(([path, old]) => (old ? [id(path), id(old)] : id(path))),
  ]);
  return { ...h, v: VERSION, paths: [...index.keys()], commits };
}

// Returns null for anything that is not a complete entry of this version.
export function unpackHistory(value) {
  if (value?.v !== VERSION) return null;
  try {
    const { v, paths, ...h } = value;
    const name = (i) => {
      if (typeof paths[i] !== "string") throw new Error("bad path index");
      return paths[i];
    };
    const commits = h.commits.map(([sha, files]) => ({
      sha,
      files: files && files.map((f) => (Array.isArray(f) ? f.map(name) : [name(f)])),
    }));
    return { ...h, commits };
  } catch {
    return null;
  }
}
