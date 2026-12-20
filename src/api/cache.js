// Small browser cache for GitHub answers, kept in localStorage.
// A cache problem (no storage, quota full, bad JSON) must never break loading,
// so every function here swallows its errors and acts like a cache miss.

const PREFIX = "codecity.cache.";

function storage() {
  try {
    return typeof localStorage === "undefined" ? null : localStorage;
  } catch {
    return null; // some privacy modes throw on access
  }
}

// Returns { value, savedAt, etag } or null.
export function cacheRead(key) {
  const ls = storage();
  if (!ls) return null;
  try {
    const raw = ls.getItem(PREFIX + key);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

function cacheKeys(ls) {
  const keys = [];
  for (let i = 0; i < ls.length; i++) {
    const k = ls.key(i);
    if (k && k.startsWith(PREFIX)) keys.push(k);
  }
  return keys;
}

// Drops the oldest half of our entries to make room. Never touches other keys.
function evictOldest(ls) {
  const entries = cacheKeys(ls).map((k) => {
    let savedAt = 0;
    try {
      savedAt = JSON.parse(ls.getItem(k)).savedAt || 0;
    } catch {}
    return { k, savedAt };
  });
  entries.sort((a, b) => a.savedAt - b.savedAt);
  const drop = Math.max(1, Math.ceil(entries.length / 2));
  for (const { k } of entries.slice(0, drop)) ls.removeItem(k);
  return entries.length > 0;
}

// Returns true when saved. On a full quota it evicts old entries and retries
// a few times, then gives up quietly (the app simply loads without cache).
export function cacheWrite(key, value, etag = null) {
  const ls = storage();
  if (!ls) return false;
  let raw;
  try {
    raw = JSON.stringify({ value, savedAt: Date.now(), etag });
  } catch {
    return false;
  }
  for (let attempt = 0; attempt < 4; attempt++) {
    try {
      ls.setItem(PREFIX + key, raw);
      return true;
    } catch {
      try {
        ls.removeItem(PREFIX + key);
        if (!evictOldest(ls)) return false;
      } catch {
        return false;
      }
    }
  }
  return false;
}

// Marks a cached entry as fresh again (after a 304 Not Modified answer).
export function cacheTouch(key, entry) {
  return cacheWrite(key, entry.value, entry.etag);
}

export function cacheClear() {
  const ls = storage();
  if (!ls) return;
  try {
    for (const k of cacheKeys(ls)) ls.removeItem(k);
  } catch {}
}

// Approximate size of our entries in bytes (UTF-16, so 2 bytes per char).
export function cacheSize() {
  const ls = storage();
  if (!ls) return 0;
  try {
    return cacheKeys(ls).reduce((n, k) => n + 2 * (k.length + (ls.getItem(k) || "").length), 0);
  } catch {
    return 0;
  }
}
