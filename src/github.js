import { ghCached } from "./api/client.js";

export { clearToken, getRateLimit, getToken, setToken, subscribe } from "./api/client.js";
export { cacheClear, cacheSize } from "./api/cache.js";

// Turns "https://github.com/owner/repo", "owner/repo" or ".../tree/branch" into parts.
export function parseRepo(input) {
  const s = input.trim().replace(/\.git$/, "").replace(/\/+$/, "");
  const m = s.match(/^(?:https?:\/\/)?(?:www\.)?(?:github\.com\/)?([\w.-]+)\/([\w.-]+)(?:\/tree\/([^/]+))?/);
  if (!m) return null;
  return { owner: m[1], repo: m[2], branch: m[3] || null };
}

const MINUTE = 60 * 1000;
// GitHub owner and repo names ignore case; branch names do not.
const slug = (owner, repo) => `${owner}/${repo}`.toLowerCase();
const REPO_NOT_FOUND = "Repo not found. It may be private or misspelled. For a private repo, add a token that can read it.";

// Default branch name; it rarely changes, so a cached answer is trusted for an hour.
async function defaultBranch(owner, repo) {
  const { data } = await ghCached(`/repos/${owner}/${repo}`, {
    key: `repo:${slug(owner, repo)}`,
    maxAge: 60 * MINUTE,
    notFound: REPO_NOT_FOUND,
    transform: (d) => ({ default_branch: d.default_branch }),
  });
  return data.default_branch;
}

// The commit sha a branch points at. Branches move, so this is re-checked after
// 5 minutes (a cheap request that returns only the sha).
async function headCommit(owner, repo, branch) {
  const { data, source } = await ghCached(`/repos/${owner}/${repo}/commits/${encodeURIComponent(branch)}`, {
    key: `head:${slug(owner, repo)}:${branch}`,
    maxAge: 5 * MINUTE,
    accept: "application/vnd.github.sha",
    notFound: `Branch "${branch}" not found in ${owner}/${repo}.`,
  });
  return { sha: data, stale: source === "stale" };
}

// Returns { owner, repo, branch, sha, entries, truncated, fromCache, stale }.
// stale: GitHub could not be asked where the branch is now, so the sha may be old.
// entries: [{ path, type: "blob" | "tree", size }]
// The tree is cached by commit sha, which never changes, so reloading a repo
// whose branch has not moved makes no tree request.
export async function fetchTree({ owner, repo, branch }) {
  if (!branch) branch = await defaultBranch(owner, repo);
  const { sha, stale } = await headCommit(owner, repo, branch);
  const { data, source } = await ghCached(`/repos/${owner}/${repo}/git/trees/${sha}?recursive=1`, {
    key: `tree:${slug(owner, repo)}:${sha}`,
    maxAge: Infinity,
    notFound: REPO_NOT_FOUND,
    transform: (d) => ({
      truncated: !!d.truncated,
      entries: d.tree
        .filter((e) => e.type === "blob" || e.type === "tree")
        .map((e) => ({ path: e.path, type: e.type, size: e.size || 0 })),
    }),
  });
  return {
    owner,
    repo,
    branch,
    sha,
    entries: data.entries,
    truncated: data.truncated,
    fromCache: source !== "network",
    stale,
  };
}
