// Turns "https://github.com/owner/repo", "owner/repo" or ".../tree/branch" into parts.
export function parseRepo(input) {
  const s = input.trim().replace(/\.git$/, "").replace(/\/+$/, "");
  const m = s.match(/^(?:https?:\/\/)?(?:www\.)?(?:github\.com\/)?([\w.-]+)\/([\w.-]+)(?:\/tree\/([^/]+))?/);
  if (!m) return null;
  return { owner: m[1], repo: m[2], branch: m[3] || null };
}

async function gh(url) {
  const res = await fetch(url, { headers: { Accept: "application/vnd.github+json" } });
  if (res.ok) return res.json();
  if (res.status === 404) throw new Error("Repo not found. It may be private or misspelled.");
  if (res.status === 403 || res.status === 429) {
    const reset = res.headers.get("x-ratelimit-reset");
    const when = reset ? ` Try again after ${new Date(reset * 1000).toLocaleTimeString()}.` : "";
    throw new Error(`GitHub rate limit reached (60 requests per hour without login).${when}`);
  }
  throw new Error(`GitHub API error ${res.status}`);
}

// Returns { owner, repo, branch, entries, truncated }.
// entries: [{ path, type: "blob" | "tree", size }]
export async function fetchTree({ owner, repo, branch }) {
  const base = `https://api.github.com/repos/${owner}/${repo}`;
  if (!branch) branch = (await gh(base)).default_branch;
  const data = await gh(`${base}/git/trees/${encodeURIComponent(branch)}?recursive=1`);
  const entries = data.tree
    .filter((e) => e.type === "blob" || e.type === "tree")
    .map((e) => ({ path: e.path, type: e.type, size: e.size || 0 }));
  return { owner, repo, branch, entries, truncated: data.truncated };
}
