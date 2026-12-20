/**
 * The session clock: how long she has played this session, kept in
 * localStorage so it survives reloads and trips to Sparkle Snakes (a separate
 * page). DOM-free; the storage and the time come in as ports.
 *
 * Rules (contract: docs/work-contracts/session-limit-every-game.md):
 * - Only time spent playing counts. While playing, each tick adds the time
 *   since the last tick, capped at MAX_TICK_MS so a sleeping device does not
 *   jump the clock.
 * - A new session starts when she has not played for NEW_SESSION_AFTER_MS
 *   (the app closed, hidden, or on the break screen).
 * - A missing or broken stored value starts a new session, never an error.
 *
 * Sparkle Snakes (public/sparkle-snakes/index.html) carries a copy of these
 * rules for the same key; a browser test drives the key from both sides.
 */

export const SESSION_CLOCK_KEY = 'lp_session_clock';
export const NEW_SESSION_AFTER_MS = 60 * 60_000;
export const MAX_TICK_MS = 5_000;

export interface ClockStore {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

export interface ClockState {
  played_ms: number;
  last_played_at: number;
}

function parse(raw: string | null): ClockState | null {
  if (raw === null) return null;
  try {
    const value = JSON.parse(raw) as Partial<ClockState> | null;
    if (
      value &&
      typeof value.played_ms === 'number' && Number.isFinite(value.played_ms) && value.played_ms >= 0 &&
      typeof value.last_played_at === 'number' && Number.isFinite(value.last_played_at)
    ) {
      return { played_ms: value.played_ms, last_played_at: value.last_played_at };
    }
  } catch {
    // fall through: a broken value starts a new session
  }
  return null;
}

export class SessionClock {
  private lastTickAt: number | null = null;
  private store: ClockStore;
  private readonly now: () => number;

  constructor(store: ClockStore, now: () => number = () => Date.now()) {
    this.store = store;
    this.now = now;
  }

  /** The current session, starting a new one when the stored one is missing, broken or an hour stale. */
  read(): ClockState {
    const at = this.now();
    const stored = parse(this.safeGet());
    if (!stored || at - stored.last_played_at >= NEW_SESSION_AFTER_MS) {
      const fresh = { played_ms: 0, last_played_at: at };
      this.save(fresh);
      return fresh;
    }
    // A device clock set backwards must not leave the session in the future.
    if (stored.last_played_at > at) {
      stored.last_played_at = at;
      this.save(stored);
    }
    return stored;
  }

  /** Call about once a second. `playing`: a game is on screen and the page is visible. */
  tick(playing: boolean): ClockState {
    const state = this.read();
    const at = this.now();
    if (!playing) {
      this.lastTickAt = null;
      return state;
    }
    if (this.lastTickAt !== null) {
      const delta = Math.min(Math.max(0, at - this.lastTickAt), MAX_TICK_MS);
      state.played_ms += delta;
    }
    state.last_played_at = at;
    this.lastTickAt = at;
    this.save(state);
    return state;
  }

  playedMs(): number {
    return this.read().played_ms;
  }

  limitReached(limitMs: number): boolean {
    return this.read().played_ms >= limitMs;
  }

  private safeGet(): string | null {
    try {
      return this.store.getItem(SESSION_CLOCK_KEY);
    } catch {
      return null;
    }
  }

  private save(state: ClockState): void {
    const value = JSON.stringify(state);
    try {
      this.store.setItem(SESSION_CLOCK_KEY, value);
    } catch {
      // Private mode or full storage: keep counting in memory for this page,
      // starting from the latest state, so the limit still arrives.
      this.store = memoryStore();
      this.store.setItem(SESSION_CLOCK_KEY, value);
    }
  }
}

/** An in-memory store, for when localStorage is not available. */
export function memoryStore(): ClockStore {
  const values = new Map<string, string>();
  return {
    getItem: (key) => values.get(key) ?? null,
    setItem: (key, value) => { values.set(key, value); },
  };
}
