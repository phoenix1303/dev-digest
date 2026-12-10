import { describe, expect, it } from 'vitest';
import { ApiError } from '../src/api/types.js';
import { waitForRun } from '../src/wait.js';
import { FakeDevDigestApi, RUN_ID, fakeClock, runDetail } from './fake-api.js';

const running = () => runDetail({ status: 'running', review: null });

describe('waitForRun', () => {
  it('polls GET /runs/:id until a terminal status', async () => {
    const api = new FakeDevDigestApi();
    api.runSequence = [running(), running(), runDetail()];
    const clock = fakeClock();
    const progress: number[] = [];
    const result = await waitForRun(api, RUN_ID, {
      timeoutMs: 60_000,
      pollMs: 3_000,
      ...clock,
      onProgress: (elapsed) => {
        progress.push(elapsed);
      },
    });
    expect(result.timedOut).toBe(false);
    expect(api.called('getRun')).toHaveLength(3);
    expect(clock.sleeps).toEqual([3_000, 3_000]);
    expect(progress).toEqual([0, 3_000]);
  });

  it('timeout → timedOut, never cancels (the port has no cancel; only GETs were made)', async () => {
    const api = new FakeDevDigestApi();
    api.runSequence = [running()];
    const clock = fakeClock();
    const result = await waitForRun(api, RUN_ID, { timeoutMs: 10_000, pollMs: 3_000, ...clock });
    expect(result).toEqual({ timedOut: true });
    expect(clock.sleeps).toEqual([3_000, 3_000, 3_000, 1_000]);
    expect(new Set(api.calls.map((c) => c.method))).toEqual(new Set(['getRun']));
  });

  it('backs off on 429 by Retry-After', async () => {
    const api = new FakeDevDigestApi();
    api.runSequence = [new ApiError('rate_limited', 'slow down', { status: 429, retryAfterSec: 20 }), runDetail()];
    const clock = fakeClock();
    const result = await waitForRun(api, RUN_ID, { timeoutMs: 60_000, pollMs: 3_000, ...clock });
    expect(result.timedOut).toBe(false);
    expect(clock.sleeps).toEqual([20_000]);
  });

  it('tolerates 3 consecutive unreachable polls, gives up on the 4th', async () => {
    const down = () => new ApiError('unreachable', 'down');
    const api = new FakeDevDigestApi();
    api.runSequence = [down(), down(), down(), runDetail()];
    expect((await waitForRun(api, RUN_ID, { timeoutMs: 60_000, pollMs: 1_000, ...fakeClock() })).timedOut).toBe(false);

    const api2 = new FakeDevDigestApi();
    api2.runSequence = [down(), down(), down(), down(), runDetail()];
    await expect(waitForRun(api2, RUN_ID, { timeoutMs: 60_000, pollMs: 1_000, ...fakeClock() })).rejects.toThrow('down');
  });

  it('abort (client cancelled the tool call) → stops waiting without cancelling the run', async () => {
    const api = new FakeDevDigestApi();
    api.runSequence = [running()];
    const controller = new AbortController();
    const clock = fakeClock();
    const result = await waitForRun(api, RUN_ID, {
      timeoutMs: 60_000,
      pollMs: 3_000,
      now: clock.now,
      signal: controller.signal,
      sleep: async (ms) => {
        await clock.sleep(ms);
        controller.abort();
      },
    });
    expect(result).toEqual({ timedOut: true });
    expect(api.called('getRun')).toHaveLength(1);
    expect(new Set(api.calls.map((c) => c.method))).toEqual(new Set(['getRun']));
  });
});
