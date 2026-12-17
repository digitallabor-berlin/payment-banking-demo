import type { CheckStatus } from "./creditworthiness-verdict.js";
import type { PresentationTransport } from "./transport.js";

/** A check still pending after this many milliseconds is reported as `expired`. */
export const CHECK_PENDING_MS = 300_000;

/** Entries older than this many milliseconds are dropped from the store. */
export const CHECK_RETAIN_MS = 900_000;

/** One open creditworthiness check, keyed by foundry's verification id. */
export interface CheckSession {
  /** foundry's verification id; also the browser's handle on the check. */
  id: string;
  /** The transport foundry actually served, not necessarily the one requested. */
  transport: PresentationTransport;
  /** Epoch milliseconds at which the session was stored. */
  createdAt: number;
  /** The terminal verdict once known; never `pending`, null until then. */
  verdict: CheckStatus | null;
}

/**
 * In-memory store of open creditworthiness checks. The landlord has no database, and a session only
 * has to outlive one wallet round trip, so a process-local map is enough.
 */
export class CheckStore {
  private readonly sessions = new Map<string, CheckSession>();

  /**
   * Stores a session, replacing any with the same id, and drops every entry
   * past {@link CHECK_RETAIN_MS} relative to the new session's start, so
   * checks nobody polls again do not accumulate.
   *
   * @param session the session to keep
   */
  put(session: CheckSession): void {
    for (const [id, held] of this.sessions) {
      if (session.createdAt - held.createdAt > CHECK_RETAIN_MS) this.sessions.delete(id);
    }
    this.sessions.set(session.id, session);
  }

  /**
   * Looks a session up. An entry older than {@link CHECK_RETAIN_MS} is
   * deleted on the way, so it stays gone even if asked again with an earlier clock.
   *
   * @param id the verification id
   * @param now the current time in epoch milliseconds
   * @returns the session, or null when unknown or past retention
   */
  get(id: string, now: number): CheckSession | null {
    const session = this.sessions.get(id);
    if (!session) return null;
    if (now - session.createdAt > CHECK_RETAIN_MS) {
      this.sessions.delete(id);
      return null;
    }
    return session;
  }

  /**
   * The number of held entries, expired or not.
   *
   * @returns how many sessions the store currently holds
   */
  size(): number {
    return this.sessions.size;
  }

  /**
   * Records a terminal verdict. A `pending` verdict is ignored and an unknown id
   * is a no-op; neither throws.
   *
   * @param id the verification id
   * @param verdict the verdict to cache
   */
  settle(id: string, verdict: CheckStatus): void {
    if (verdict.state === "pending") return;
    const session = this.sessions.get(id);
    if (session) session.verdict = verdict;
  }
}

const GLOBAL_KEY = Symbol.for("landlord.checkStore");

/**
 * The process-wide store. It lives on `globalThis` so that Next's dev-mode
 * module reloads do not discard checks that are still open.
 *
 * @returns the one shared {@link CheckStore}
 */
export function getCheckStore(): CheckStore {
  const holder = globalThis as unknown as Record<symbol, CheckStore | undefined>;
  holder[GLOBAL_KEY] ??= new CheckStore();
  return holder[GLOBAL_KEY];
}
