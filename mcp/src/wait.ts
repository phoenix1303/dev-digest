import { ApiError, type DevDigestApi, type RunDetail } from './api/types.js';
import { isTerminal } from './format.js';

/**
 * Wait for a run by polling `GET /runs/:id` (not SSE: the server's SSE "done"
 * signal is in-process memory only, so after an API restart a subscriber would
 * hang while a poll sees the reaper's `failed`).
 *
 * NEVER cancels the run — on timeout or abort it just stops waiting; the run
 * keeps going server-side and can be read later with get_findings(run_id).
 */

export interface WaitOptions {
  timeoutMs: number;
  pollMs: number;
  sleep?: (ms: number, signal?: AbortSignal) => Promise<void>;
  now?: () => number;
  /** Aborted when the client cancels the tool call: stop waiting, never cancel the run. */
  signal?: AbortSignal;
  onProgress?: (elapsedMs: number, run: RunDetail | null) => void | Promise<void>;
}

export type WaitResult = { timedOut: false; run: RunDetail } | { timedOut: true };

/** Consecutive `unreachable` polls tolerated before giving up (e.g. a quick API restart). */
export const MAX_UNREACHABLE_POLLS = 3;

export function defaultSleep(ms: number, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve) => {
    if (signal?.aborted) return resolve();
    const timer = setTimeout(done, ms);
    function done() {
      clearTimeout(timer);
      signal?.removeEventListener('abort', done);
      resolve();
    }
    signal?.addEventListener('abort', done, { once: true });
  });
}

export async function waitForRun(api: DevDigestApi, runId: string, opts: WaitOptions): Promise<WaitResult> {
  const sleep = opts.sleep ?? defaultSleep;
  const now = opts.now ?? Date.now;
  const start = now();
  let unreachable = 0;

  for (;;) {
    if (opts.signal?.aborted) return { timedOut: true };

    let delay = opts.pollMs;
    let run: RunDetail | null = null;
    try {
      run = await api.getRun(runId);
      unreachable = 0;
      if (isTerminal(run.status)) return { timedOut: false, run };
    } catch (err) {
      if (!(err instanceof ApiError)) throw err;
      if (err.kind === 'rate_limited') {
        delay = Math.max(opts.pollMs, (err.retryAfterSec ?? 0) * 1000);
      } else if (err.kind === 'unreachable') {
        unreachable += 1;
        if (unreachable > MAX_UNREACHABLE_POLLS) throw err;
      } else {
        throw err;
      }
    }

    const elapsed = now() - start;
    if (opts.onProgress) await opts.onProgress(elapsed, run);
    const remaining = opts.timeoutMs - elapsed;
    if (remaining <= 0) return { timedOut: true };
    await sleep(Math.min(delay, remaining), opts.signal);
  }
}
