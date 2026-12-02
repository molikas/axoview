import { captureUntilReady } from '../waitForIconsDrawn';

// QA #10 (third CI round): one bounded wait + one recapture froze a blank
// preview whenever readiness arrived after that window. The loop must keep
// recapturing until readiness is real, and still stop on cancel or at its cap.
describe('captureUntilReady (QA #10)', () => {
  // Fake clock: each waitReady call "spends" its whole timeout unless it
  // reports ready, in which case it spends 1 ms.
  const setup = (readyOnCall: number | null) => {
    let clock = 0;
    let calls = 0;
    const timeouts: number[] = [];
    const waitReady = jest.fn(async (timeoutMs: number) => {
      calls++;
      timeouts.push(timeoutMs);
      const ready = readyOnCall !== null && calls >= readyOnCall;
      clock += ready ? 1 : timeoutMs;
      return ready;
    });
    const capture = jest.fn(async () => {});
    return { waitReady, capture, timeouts, now: () => clock };
  };

  it('readiness inside the first window: captures once and stops', async () => {
    const s = setup(1);
    const ok = await captureUntilReady({
      ...s,
      isCancelled: () => false,
      windowMs: 5000,
      maxTotalMs: 30000
    });
    expect(ok).toBe(true);
    expect(s.capture).toHaveBeenCalledTimes(1);
  });

  it('readiness LATER than one window still gets a capture after it (the CI bug)', async () => {
    const s = setup(3); // ready only in the third window (~10 s in)
    const ok = await captureUntilReady({
      ...s,
      isCancelled: () => false,
      windowMs: 5000,
      maxTotalMs: 30000
    });
    expect(ok).toBe(true);
    // one capture per window, the last one after readiness flipped
    expect(s.capture).toHaveBeenCalledTimes(3);
    expect(s.waitReady).toHaveBeenCalledTimes(3);
  });

  it('never ready: stops at the cap, last window trimmed to the remainder', async () => {
    const s = setup(null);
    const ok = await captureUntilReady({
      ...s,
      isCancelled: () => false,
      windowMs: 5000,
      maxTotalMs: 12000
    });
    expect(ok).toBe(false);
    expect(s.timeouts).toEqual([5000, 5000, 2000]);
    expect(s.capture).toHaveBeenCalledTimes(3);
  });

  it('cancelled during a wait: no capture after it', async () => {
    const s = setup(null);
    let cancelled = false;
    s.waitReady.mockImplementationOnce(async () => {
      cancelled = true;
      return false;
    });
    const ok = await captureUntilReady({
      ...s,
      isCancelled: () => cancelled,
      windowMs: 5000,
      maxTotalMs: 30000
    });
    expect(ok).toBe(false);
    expect(s.capture).not.toHaveBeenCalled();
  });
});
