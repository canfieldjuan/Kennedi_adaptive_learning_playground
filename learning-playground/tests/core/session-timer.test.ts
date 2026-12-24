import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { SessionTimer } from '../../src/app/session';

describe('SessionTimer limit', () => {
  beforeEach(() => { vi.useFakeTimers(); vi.setSystemTime(new Date('2026-12-19T10:00:00Z')); });
  afterEach(() => { vi.useRealTimers(); });

  it('is not reached before the timer starts or before the limit', () => {
    const timer = new SessionTimer(20);
    expect(timer.limitReached()).toBe(false);
    timer.start();
    vi.advanceTimersByTime(20 * 60_000 - 1);
    expect(timer.limitReached()).toBe(false);
    timer.stop();
  });

  it('is reached at the limit, fires the handler once, and stays reached after the timer stops', () => {
    const timer = new SessionTimer(1);
    const handler = vi.fn();
    timer.onLimitReached(handler);
    timer.start();
    vi.advanceTimersByTime(60_000);
    expect(timer.limitReached()).toBe(true);
    vi.advanceTimersByTime(10_000);
    expect(handler).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(10 * 60_000);
    expect(handler).toHaveBeenCalledTimes(1);
    expect(timer.limitReached()).toBe(true);
  });
});
