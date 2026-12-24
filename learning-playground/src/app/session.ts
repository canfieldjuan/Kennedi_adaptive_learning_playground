/**
 * Session management.
 * Generates session IDs and tracks session time.
 */

import { SessionClock, SESSION_CLOCK_KEY, memoryStore, type ClockStore } from '../core/session-clock';

/**
 * Generate a simple unique session ID.
 */
export function createSessionId(): string {
  const timestamp = Date.now().toString(36);
  const random = Math.random().toString(36).substring(2, 8);
  return `sess-${timestamp}-${random}`;
}

/**
 * Session timer: watches the session clock (src/core/session-clock.ts) and
 * says when the parent's session limit is reached. The clock lives in
 * localStorage, so the session survives reloads; only time spent playing
 * counts, and a new session starts after an hour without play.
 */
export interface SessionTimerOptions {
  /** Where the clock is kept (default: localStorage, or memory when that is not usable). */
  store?: ClockStore;
  /** Whether she is playing right now: a game on screen and the page visible (default: always). */
  isPlaying?: () => boolean;
  now?: () => number;
}

export class SessionTimer {
  private readonly _limitMs: number;
  private readonly _clock: SessionClock;
  private readonly _isPlaying: () => boolean;
  private _onLimitReached: (() => void) | null = null;
  private _intervalId: ReturnType<typeof setInterval> | null = null;
  private _fired = false;

  constructor(limitMinutes: number = 20, options: SessionTimerOptions = {}) {
    this._limitMs = limitMinutes * 60 * 1000;
    this._clock = new SessionClock(options.store ?? defaultStore(), options.now);
    this._isPlaying = options.isPlaying ?? (() => true);
  }

  /** Tick once a second. The handler fires once per session, when the limit is reached. */
  start(): void {
    if (this._intervalId !== null) return;
    this._fired = this.limitReached();
    this._clock.tick(this._isPlaying());
    this._intervalId = setInterval(() => {
      this._clock.tick(this._isPlaying());
      const reached = this.limitReached();
      if (reached && !this._fired) {
        this._fired = true;
        this._onLimitReached?.();
      } else if (!reached) {
        this._fired = false; // a new session started
      }
    }, 1_000);
  }

  stop(): void {
    if (this._intervalId !== null) {
      clearInterval(this._intervalId);
      this._intervalId = null;
    }
  }

  /** Time played this session. */
  elapsedMs(): number {
    return this._clock.playedMs();
  }

  elapsedMinutes(): number {
    return Math.floor(this.elapsedMs() / 60_000);
  }

  onLimitReached(handler: () => void): void {
    this._onLimitReached = handler;
  }

  /** True once this session's play time reaches the limit, until a new session starts. */
  limitReached(): boolean {
    return this._clock.limitReached(this._limitMs);
  }
}

function defaultStore(): ClockStore {
  try {
    const store = globalThis.localStorage;
    const probe = `${SESSION_CLOCK_KEY}.probe`;
    store.setItem(probe, '1');
    store.removeItem(probe);
    return store;
  } catch {
    return memoryStore();
  }
}
