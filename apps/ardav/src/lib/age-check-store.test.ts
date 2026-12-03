import { describe, expect, it } from "vitest";
import {
  AGE_CHECK_RETAIN_MS,
  AgeCheckStore,
  getAgeCheckStore,
  type AgeCheckSession,
} from "./age-check-store.js";

function session(overrides: Partial<AgeCheckSession> = {}): AgeCheckSession {
  return {
    id: "ver_1",
    requiredAge: 16,
    transport: "request_uri",
    createdAt: 1_000,
    verdict: null,
    ...overrides,
  };
}

describe("AgeCheckStore", () => {
  it("returns a stored session", () => {
    const store = new AgeCheckStore();
    store.put(session());
    expect(store.get("ver_1", 2_000)).toEqual(session());
  });

  it("returns null for an unknown id", () => {
    expect(new AgeCheckStore().get("nope", 2_000)).toBeNull();
  });

  it("drops an entry older than the retention window, for good", () => {
    const store = new AgeCheckStore();
    store.put(session());
    expect(store.get("ver_1", 1_000 + AGE_CHECK_RETAIN_MS + 1)).toBeNull();
    // Dropped, not hidden: an earlier clock must not bring it back.
    expect(store.get("ver_1", 1_500)).toBeNull();
  });

  it("keeps an entry exactly at the retention boundary", () => {
    const store = new AgeCheckStore();
    store.put(session());
    expect(store.get("ver_1", 1_000 + AGE_CHECK_RETAIN_MS)).not.toBeNull();
  });

  it("shows a settled terminal verdict through get", () => {
    const store = new AgeCheckStore();
    store.put(session());
    store.settle("ver_1", { state: "verified" });
    expect(store.get("ver_1", 2_000)?.verdict).toEqual({ state: "verified" });
  });

  it("ignores a pending verdict", () => {
    const store = new AgeCheckStore();
    store.put(session());
    store.settle("ver_1", { state: "pending" });
    expect(store.get("ver_1", 2_000)?.verdict).toBeNull();
  });

  it("does not throw when settling an unknown id", () => {
    expect(() => new AgeCheckStore().settle("nope", { state: "verified" })).not.toThrow();
  });
});

describe("getAgeCheckStore", () => {
  it("returns one shared instance", () => {
    expect(getAgeCheckStore()).toBe(getAgeCheckStore());
  });
});
