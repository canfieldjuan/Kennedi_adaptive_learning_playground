/**
 * Session clock rules (docs/work-contracts/session-limit-every-game.md):
 * only play counts, a 5 s cap per tick, a new session after an hour without
 * play, a broken stored value starts fresh, and the timer fires once per
 * session at exactly the limit.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  MAX_TICK_MS,
  NEW_SESSION_AFTER_MS,
  SESSION_CLOCK_KEY,
  SessionClock,
  memoryStore,
  type ClockStore,
} from '../../src/core/session-clock';
import { SessionTimer } from '../../src/app/session';

function setup(start = 1_000_000) {
  let t = start;
  const store = memoryStore();
  const clock = new SessionClock(store, () => t);
  return {
    store,
    clock,
    at: () => t,
    advance(ms: number) { t += ms; },
    /** Tick every second for `seconds` seconds. */
    play(seconds: number, playing = true) {
      for (let i = 0; i < seconds; i += 1) { t += 1000; clock.tick(playing); }
    },
  };
}

describe('session clock', () => {
  it('counts time while playing and not while not playing', () => {
    const h = setup();
    h.clock.tick(true);
    h.play(10);
    expect(h.clock.playedMs()).toBe(10_000);
    h.play(30, false);
    expect(h.clock.playedMs()).toBe(10_000);
    // Coming back adds nothing for the gap, then counts again.
    h.clock.tick(true);
    expect(h.clock.playedMs()).toBe(10_000);
    h.play(2);
    expect(h.clock.playedMs()).toBe(12_000);
  });

  it('caps one tick at 5 s, so a sleeping device does not jump the clock', () => {
    const h = setup();
    h.clock.tick(true);
    h.advance(MAX_TICK_MS);
    h.clock.tick(true);
    expect(h.clock.playedMs()).toBe(MAX_TICK_MS);
    h.advance(10 * 60_000);
    h.clock.tick(true);
    expect(h.clock.playedMs()).toBe(2 * MAX_TICK_MS);
  });

  it('keeps the session under an hour away and starts a new one at an hour', () => {
    const h = setup();
    h.clock.tick(true);
    h.play(60);
    h.advance(NEW_SESSION_AFTER_MS - 1);
    expect(h.clock.playedMs()).toBe(60_000);

    const g = setup();
    g.clock.tick(true);
    g.play(60);
    g.advance(NEW_SESSION_AFTER_MS);
    expect(g.clock.playedMs()).toBe(0);
  });

  it('survives a reload: a new clock on the same store sees the same session', () => {
    const h = setup();
    h.clock.tick(true);
    h.play(90);
    const reloaded = new SessionClock(h.store, h.at);
    expect(reloaded.playedMs()).toBe(90_000);
  });

  it('a missing or broken stored value starts a new session', () => {
    for (const raw of [null, 'not json', '{}', '{"played_ms":-5,"last_played_at":1}', '{"played_ms":"9","last_played_at":1}', 'null']) {
      const store: ClockStore = memoryStore();
      if (raw !== null) store.setItem(SESSION_CLOCK_KEY, raw);
      const clock = new SessionClock(store, () => 1_000_000);
      expect(clock.playedMs()).toBe(0);
    }
    // A valid value is kept (the other side of the check).
    const store = memoryStore();
    store.setItem(SESSION_CLOCK_KEY, JSON.stringify({ played_ms: 5_000, last_played_at: 999_000 }));
    expect(new SessionClock(store, () => 1_000_000).playedMs()).toBe(5_000);
  });

  it('a device clock set backwards keeps the time played', () => {
    const store = memoryStore();
    store.setItem(SESSION_CLOCK_KEY, JSON.stringify({ played_ms: 5_000, last_played_at: 2_000_000 }));
    expect(new SessionClock(store, () => 1_000_000).playedMs()).toBe(5_000);
  });

  it('a storage that throws never breaks the clock', () => {
    const store: ClockStore = {
      getItem: () => { throw new Error('denied'); },
      setItem: () => { throw new Error('denied'); },
    };
    const clock = new SessionClock(store, () => 1_000_000);
    expect(() => clock.tick(true)).not.toThrow();
    expect(clock.limitReached(60_000)).toBe(false);
  });

  it('keeps counting when storage stops accepting writes mid-session', () => {
    let full = false;
    const values = new Map<string, string>();
    const store: ClockStore = {
      getItem: (key) => values.get(key) ?? null,
      setItem: (key, value) => { if (full) throw new Error('quota'); values.set(key, value); },
    };
    let now = 1_000_000;
    const clock = new SessionClock(store, () => now);
    for (let i = 0; i <= 60; i++, now += 1_000) clock.tick(true);
    expect(clock.playedMs()).toBe(60_000);
    full = true;
    for (let i = 0; i < 60; i++, now += 1_000) clock.tick(true);
    expect(clock.playedMs()).toBe(120_000);
    expect(clock.limitReached(120_000)).toBe(true);
  });
});

describe('SessionTimer on the clock', () => {
  beforeEach(() => { vi.useFakeTimers(); vi.setSystemTime(new Date('2026-12-19T10:00:00Z')); });
  afterEach(() => { vi.useRealTimers(); });

  it('fires once at exactly the limit, not a tick before', () => {
    const timer = new SessionTimer(1, { store: memoryStore() });
    const handler = vi.fn();
    timer.onLimitReached(handler);
    timer.start();
    vi.advanceTimersByTime(59_000);
    expect(handler).not.toHaveBeenCalled();
    expect(timer.limitReached()).toBe(false);
    vi.advanceTimersByTime(1_000);
    expect(handler).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(5 * 60_000);
    expect(handler).toHaveBeenCalledTimes(1);
    timer.stop();
  });

  it('does not count while not playing', () => {
    let playing = false;
    const timer = new SessionTimer(1, { store: memoryStore(), isPlaying: () => playing });
    timer.start();
    vi.advanceTimersByTime(5 * 60_000);
    expect(timer.elapsedMs()).toBe(0);
    playing = true;
    vi.advanceTimersByTime(61_000);
    expect(timer.limitReached()).toBe(true);
    timer.stop();
  });

  it('after a reload past the limit it is reached at once and does not fire again', () => {
    const store = memoryStore();
    const first = new SessionTimer(1, { store });
    first.start();
    vi.advanceTimersByTime(61_000);
    first.stop();
    const reloaded = new SessionTimer(1, { store });
    const handler = vi.fn();
    reloaded.onLimitReached(handler);
    expect(reloaded.limitReached()).toBe(true);
    reloaded.start();
    vi.advanceTimersByTime(10_000);
    expect(handler).not.toHaveBeenCalled();
    reloaded.stop();
  });

  it('an hour without play starts a new session, and the limit can fire again', () => {
    let playing = true;
    const timer = new SessionTimer(1, { store: memoryStore(), isPlaying: () => playing });
    const handler = vi.fn();
    timer.onLimitReached(handler);
    timer.start();
    vi.advanceTimersByTime(61_000);
    expect(handler).toHaveBeenCalledTimes(1);
    playing = false; // the break screen
    vi.advanceTimersByTime(NEW_SESSION_AFTER_MS - 2_000);
    expect(timer.limitReached()).toBe(true);
    vi.advanceTimersByTime(2_000);
    expect(timer.limitReached()).toBe(false);
    playing = true;
    vi.advanceTimersByTime(61_000);
    expect(handler).toHaveBeenCalledTimes(2);
    timer.stop();
  });
});
