import { useCallback, useEffect, useRef, useState } from "react";
import { fetchActivity } from "./api/history.js";

const isComplete = (r) => r.read === r.total && !r.capped && !r.stale;

// Reads the commit history of the repo on screen while `enabled`.
// Returns { state: "idle" | "loading" | "done", done, total, result, error, readMore }.
// The last result stays while a new run is loading and when that run fails.
export default function useActivity({ data, enabled, token }) {
  const [run, setRun] = useState(null); // { data, loading, done, total, result, error }
  const [attempt, setAttempt] = useState(0);
  const finished = useRef(null); // the last finished run, so toggling the glow costs no requests

  useEffect(() => {
    if (!enabled || !data) return;
    const f = finished.current;
    if (f?.data === data && f.attempt === attempt && (f.token === token || f.complete)) return;

    const controller = new AbortController();
    const { signal } = controller;
    const update = (patch) => {
      if (!signal.aborted) setRun((r) => ({ ...(r?.data === data ? r : { data }), ...patch }));
    };
    const start = async () => {
      finished.current = null; // if this run is cancelled, the next one must start again
      update({ loading: true, done: 0, total: 0, error: null });
      try {
        const result = await fetchActivity(data, { signal, onProgress: (done, total) => update({ done, total }) });
        if (signal.aborted) return;
        finished.current = { data, token, attempt, complete: isComplete(result) };
        update({ loading: false, result, error: result.error });
      } catch (error) {
        if (signal.aborted) return;
        finished.current = { data, token, attempt, complete: false };
        update({ loading: false, error });
      }
    };
    // StrictMode mounts twice; the timer lets the first mount cancel before any request.
    const timer = setTimeout(start, 0);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [data, enabled, token, attempt]);

  const readMore = useCallback(() => setAttempt((n) => n + 1), []);
  const current = run?.data === data ? run : null;
  return {
    state: !enabled || !data ? "idle" : !current || current.loading ? "loading" : "done",
    done: current?.done ?? 0,
    total: current?.total ?? 0,
    result: current?.result ?? null,
    error: current?.error ?? null,
    readMore,
  };
}
