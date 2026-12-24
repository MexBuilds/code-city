// Reads which files the commits of the last 90 days changed. GitHub needs one
// request per commit, so everything read is kept in one cache entry per repo and
// a later run only asks for commits it has not seen.

import {
  BULK, countChanges, mapLimit, packHistory, pickCommits, readBudget, sinceDate, slimFiles, unpackHistory,
} from "../activity.js";
import { cacheGeneration, cacheRead, cacheWrite } from "./cache.js";
import { getRateLimit, getToken, ghPages, ghRequest, nextLink } from "./client.js";

const PARALLEL = 6;
const FATAL = new Set(["rate-limit", "network", "bad-token", "forbidden", "aborted"]);

// The last history in memory, for browsers that cannot save it (storage blocked or
// full): "Read more" must still go on. Dropped with the cache, see cacheGeneration().
let last = null; // { key, generation, history }

async function listCommits(base, { sha, since, pages, signal }) {
  let more = false;
  const raw = await ghPages(`${base}/commits?sha=${sha}&since=${since}`, {
    maxPages: pages,
    signal,
    onPage: (_items, _page, hasMore) => (more = hasMore),
  });
  const { shas, merges, bots, capped } = pickCommits(raw);
  return { head: sha, since, pages, merges, bots, capped: capped || more, shas };
}

// sha: the commit of the tree on screen, so the history matches the city.
// onProgress(read, goal) counts commits, cached ones included.
// Returns { counts, read, total, failed, bulk, capped, merges, bots, stale, error }.
//   read < total: partial. error: what stopped it, or null when only the budget did.
//   failed: commits GitHub gave an error for in this run; a later run retries them.
//   stale: GitHub could not list the commits, so an older saved list is used.
// Throws a GitHubError when there is nothing to show, or kind "aborted".
export async function fetchActivity({ owner, repo, sha }, { signal, onProgress } = {}) {
  const key = `commits:${owner}/${repo}`.toLowerCase();
  const base = `/repos/${owner}/${repo}`;
  const generation = cacheGeneration();
  const since = sinceDate(Date.now());
  const pages = getToken() ? 5 : 1;

  const inMemory = last?.key === key && last.generation === generation;
  const saved = inMemory ? last.history : unpackHistory(cacheRead(key)?.value);
  let history = saved;
  let changed = false;
  let error = null;
  let stale = false;

  if (!saved || saved.head !== sha || saved.since !== since || saved.pages < pages) {
    try {
      const { shas, ...list } = await listCommits(base, { sha, since, pages, signal });
      const known = new Map(saved?.commits.map((c) => [c.sha, c.files]));
      history = { ...list, commits: shas.map((s) => ({ sha: s, files: known.get(s) ?? null })) };
      changed = true;
    } catch (err) {
      if (!saved || (err.kind !== "rate-limit" && err.kind !== "network")) throw err;
      error = err;
      stale = true;
    }
  }

  const { commits } = history;
  let read = commits.filter((c) => c.files !== null).length;
  let failed = 0;
  if (!error) {
    const budget = () => readBudget({ hasToken: !!getToken(), rate: getRateLimit(), now: Date.now() });
    let todo = commits.filter((c) => c.files === null).slice(0, budget());
    let goal = read + todo.length;
    let skipped = null; // the last error that did not stop the run
    onProgress?.(read, goal);
    const readOne = async (commit) => {
      try {
        const res = await ghRequest(`${base}/commits/${commit.sha}`, { signal });
        // A second page means over 300 files: a mass edit, which says nothing about busy files.
        commit.files = nextLink(res.headers) ? BULK : slimFiles(res.data.files);
        changed = true;
        read++;
        onProgress?.(read, goal);
      } catch (err) {
        // Other errors skip only this commit; it stays unread and a later run retries it.
        if (FATAL.has(err.kind)) {
          error ??= err;
        } else {
          failed++;
          skipped = err;
        }
      }
    };
    // The first one alone: after a page reload only its answer tells how many
    // requests are left, and the budget must respect that.
    const [first, ...rest] = todo;
    if (first) await readOne(first);
    todo = rest.slice(0, budget());
    goal = read + todo.length;
    await mapLimit(todo, PARALLEL, readOne, () => error || signal?.aborted);
    // Also after an abort: those requests are spent. But never after the cache was
    // cleared, because clearing the token must not leave private paths behind.
    if (generation === cacheGeneration()) {
      last = { key, generation, history };
      if (changed) cacheWrite(key, packHistory(history));
    }
    if (!read) error ??= skipped; // nothing to show, so say why
  }
  if (signal?.aborted) throw error ?? new DOMException("Aborted", "AbortError");

  return {
    counts: countChanges(commits.filter((c) => c.files).map((c) => c.files)),
    read,
    total: commits.length,
    failed,
    bulk: commits.filter((c) => c.files === BULK).length,
    capped: history.capped,
    merges: history.merges,
    bots: history.bots,
    stale,
    error,
  };
}
