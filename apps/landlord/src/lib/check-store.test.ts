import { describe, expect, it } from "vitest";
import {
  CHECK_RETAIN_MS,
  CheckStore,
  getCheckStore,
  type CheckSession,
} from "./check-store.js";

function session(overrides: Partial<CheckSession> = {}): CheckSession {
  return {
    id: "ver_1",
    transport: "request_uri",
    createdAt: 1_000,
    verdict: null,
    ...overrides,
  };
}

describe("CheckStore", () => {
  it("returns a stored session", () => {
    const store = new CheckStore();
    store.put(session());
    expect(store.get("ver_1", 2_000)).toEqual(session());
  });

  it("returns null for an unknown id", () => {
    expect(new CheckStore().get("nope", 2_000)).toBeNull();
  });

  it("drops an entry older than the retention window, for good", () => {
    const store = new CheckStore();
    store.put(session());
    expect(store.get("ver_1", 1_000 + CHECK_RETAIN_MS + 1)).toBeNull();
    // Dropped, not hidden: an earlier clock must not bring it back.
    expect(store.get("ver_1", 1_500)).toBeNull();
  });

  it("keeps an entry exactly at the retention boundary", () => {
    const store = new CheckStore();
    store.put(session());
    expect(store.get("ver_1", 1_000 + CHECK_RETAIN_MS)).not.toBeNull();
  });

  it("sweeps an entry nobody read once a later put passes its retention", () => {
    const store = new CheckStore();
    store.put(session({ id: "never_polled", createdAt: 1_000 }));
    store.put(session({ id: "fresh", createdAt: 1_000 + CHECK_RETAIN_MS + 1 }));
    expect(store.size()).toBe(1);
    expect(store.get("fresh", 1_000 + CHECK_RETAIN_MS + 1)).not.toBeNull();
  });

  it("keeps an unread entry exactly at the retention boundary on a later put", () => {
    const store = new CheckStore();
    store.put(session({ id: "old", createdAt: 1_000 }));
    store.put(session({ id: "new", createdAt: 1_000 + CHECK_RETAIN_MS }));
    expect(store.size()).toBe(2);
  });

  it("shows a settled terminal verdict through get", () => {
    const store = new CheckStore();
    store.put(session());
    store.settle("ver_1", { state: "verified" });
    expect(store.get("ver_1", 2_000)?.verdict).toEqual({ state: "verified" });
  });

  it("ignores a pending verdict", () => {
    const store = new CheckStore();
    store.put(session());
    store.settle("ver_1", { state: "pending" });
    expect(store.get("ver_1", 2_000)?.verdict).toBeNull();
  });

  it("does not throw when settling an unknown id", () => {
    expect(() => new CheckStore().settle("nope", { state: "verified" })).not.toThrow();
  });
});

describe("getCheckStore", () => {
  it("returns one shared instance", () => {
    expect(getCheckStore()).toBe(getCheckStore());
  });
});
