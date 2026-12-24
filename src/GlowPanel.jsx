import { DAYS, MAX_ANON, MAX_COMMITS, RESERVE } from "./activity.js";

const count = (n, word) => `${n.toLocaleString()} ${word}${n === 1 ? "" : "s"}`;

// One line on what the glow is based on, or why there is none.
function summary({ read, total, bulk, capped, merges, bots }) {
  const skipped = [
    merges && count(merges, "merge"),
    bots && count(bots, "bot commit"),
    bulk && count(bulk, "very large commit"),
  ].filter(Boolean);
  const skip = skipped.length ? ` Skipped: ${skipped.join(", ")}.` : "";
  if (!total) return skip ? `Only merges or bot commits in the last ${DAYS} days.${skip}` : `No commits in the last ${DAYS} days.`;
  const what = capped ? `The newest ${count(total, "commit")} of the last ${DAYS} days` : `Last ${DAYS} days: ${count(total, "commit")}`;
  return `${what}${read < total ? `, ${read.toLocaleString()} read so far` : ""}.${skip}`;
}

// The glow switch with its progress, legend and messages, inside the info panel.
// A button, not a checkbox: CameraControls ignores WASD while an input has focus.
// lit: at least one tower glows.
export default function GlowPanel({ on, onToggle, activity, lit, hasToken, rate, onAddToken, onClearToken }) {
  const { state, done, total, result, error, readMore } = activity;
  const loading = state === "loading";
  const partial = !!result && result.read < result.total;
  const noQuota = !!rate && rate.remaining <= RESERVE && rate.reset > Date.now();
  const blocked = loading || noQuota;

  return (
    <div className="glow">
      <button type="button" className="glow-toggle" aria-pressed={on} onClick={onToggle}>
        Glow: busy files
      </button>

      {!on && !hasToken && (
        <div className="note">
          Uses up to {MAX_ANON + 1} of your 60 GitHub requests an hour. With a token it reads up to {MAX_COMMITS} commits.
        </div>
      )}

      {on && loading && (
        <div className="note">
          <progress aria-label="Reading commits" value={total ? done : undefined} max={total || undefined} />
          {total ? `Reading commits ${done} / ${total}` : "Listing commits…"}
        </div>
      )}

      {on && lit && (
        <div className="glow-scale">
          <i />
          <span>few changes</span>
          <span>many changes</span>
        </div>
      )}

      {/* Always mounted, so screen readers hear when the text changes. */}
      <div role="status">
        {on && state === "done" && result && <div className="note">{summary(result)}</div>}
        {on && state === "done" && result?.read > 0 && !lit && (
          <div className="note">No file changed often enough to glow{partial ? " so far" : ""}.</div>
        )}
        {on && state === "done" && result?.failed > 0 && (
          <div className="warn">{count(result.failed, "commit")} could not be read.</div>
        )}
        {on && state === "done" && result?.stale && <div className="warn">Saved copy, may be out of date.</div>}
        {on && state === "done" && error && <div className="warn">{error.message}</div>}
      </div>

      {/* Stays while loading, and aria-disabled instead of disabled, so the keyboard focus is kept. */}
      {on && (partial || error) && (
        <div className="glow-actions">
          <button type="button" className="link" aria-disabled={blocked} onClick={() => !blocked && readMore()}>
            {partial ? "Read more" : "Try again"}
          </button>
          {!hasToken && (
            <button type="button" className="link" onClick={onAddToken}>
              Add a token
            </button>
          )}
          {error?.kind === "bad-token" && hasToken && (
            <button type="button" className="link" onClick={onClearToken}>
              Clear token
            </button>
          )}
        </div>
      )}
      {on && state === "done" && partial && noQuota && !error && (
        <div className="warn">
          GitHub limit almost used up. Read more after{" "}
          {new Date(rate.reset).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}.
        </div>
      )}
    </div>
  );
}
