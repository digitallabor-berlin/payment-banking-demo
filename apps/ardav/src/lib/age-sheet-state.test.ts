import { describe, expect, it } from "vitest";
import type { PollOutcome } from "@demo/ui";
import {
  isAgeCheckTerminal,
  pollsSession,
  selectAgeAffordance,
  selectAgeOutcome,
  showsDcButton,
  showsQr,
  showsQrRecovery,
  showsWalletLink,
  type AgeAffordance,
} from "./age-sheet-state.js";

const ALL: AgeAffordance[] = ["preparing", "dc-api", "recovery", "deep-link", "qr"];
const dc = (transport: string) => ({ transport, openid4vpUri: null });
const uri = { transport: "request_uri", openid4vpUri: "openid4vp://x" };

describe("selectAgeAffordance", () => {
  it("is preparing without a session", () => {
    expect(selectAgeAffordance(null, null, false)).toBe("preparing");
    expect(selectAgeAffordance(null, null, true)).toBe("preparing");
  });
  it("offers the DC API button for a DC API session", () => {
    expect(selectAgeAffordance(dc("dc_api_signed"), null, false)).toBe("dc-api");
  });
  it("treats unsigned DC API like signed", () => {
    expect(selectAgeAffordance(dc("dc_api"), null, true)).toBe("dc-api");
    expect(selectAgeAffordance(dc("dc_api"), "failed", true)).toBe("recovery");
  });
  it("offers QR recovery once the wallet failed", () => {
    expect(selectAgeAffordance(dc("dc_api_signed"), "failed", false)).toBe("recovery");
  });
  it("offers the deep link on touch and the QR otherwise", () => {
    expect(selectAgeAffordance(uri, null, true)).toBe("deep-link");
    expect(selectAgeAffordance(uri, null, false)).toBe("qr");
  });
  it("keeps request_uri sessions on qr/deep-link although dcError is set", () => {
    expect(selectAgeAffordance(uri, "failed", false)).toBe("qr");
    expect(selectAgeAffordance(uri, "failed", true)).toBe("deep-link");
  });
});

describe("affordance predicates", () => {
  it("each answers true for its own affordance", () => {
    expect(showsDcButton("dc-api")).toBe(true);
    expect(showsQrRecovery("recovery")).toBe(true);
    expect(showsWalletLink("deep-link")).toBe(true);
    expect(showsQr("qr")).toBe(true);
    expect(showsQr("deep-link")).toBe(true);
  });
  it("NEVER offers the wallet link without a QR beside it", () => {
    for (const a of ALL) expect(!showsWalletLink(a) || showsQr(a)).toBe(true);
  });
  it("shows no QR where no URI exists", () => {
    for (const a of ["preparing", "dc-api", "recovery"] as const) {
      expect(showsQr(a)).toBe(false);
    }
  });
});

describe("isAgeCheckTerminal", () => {
  it("is true for verified and failed only", () => {
    expect(isAgeCheckTerminal({ state: "verified" })).toBe(true);
    expect(isAgeCheckTerminal({ state: "failed" })).toBe(true);
    expect(isAgeCheckTerminal({ state: "pending" })).toBe(false);
  });
});

describe("selectAgeOutcome", () => {
  const pending = { state: "pending" };
  it("fails when the start failed", () => {
    expect(selectAgeOutcome(null, null, true)).toBe("failed");
    expect(selectAgeOutcome({ state: "verified" }, null, true)).toBe("failed");
  });
  it("follows the status", () => {
    expect(selectAgeOutcome({ state: "verified" }, null, false)).toBe("verified");
    expect(selectAgeOutcome({ state: "failed" }, null, false)).toBe("failed");
  });
  it("fails on poll timeout or failure", () => {
    expect(selectAgeOutcome(pending, { status: "timeout" }, false)).toBe("failed");
    const failed: PollOutcome<unknown> = { status: "failed", error: new Error("x") };
    expect(selectAgeOutcome(pending, failed, false)).toBe("failed");
  });
  it("waits otherwise", () => {
    expect(selectAgeOutcome(null, null, false)).toBe("waiting");
    expect(selectAgeOutcome(pending, null, false)).toBe("waiting");
    expect(selectAgeOutcome(pending, { status: "aborted" }, false)).toBe("waiting");
  });
  it("lets verified outrank a poll timeout", () => {
    expect(selectAgeOutcome({ state: "verified" }, { status: "timeout" }, false)).toBe("verified");
  });
});

describe("pollsSession", () => {
  it("is false without a session", () => {
    expect(pollsSession(null, null)).toBe(false);
  });
  it("polls a request_uri session even with dcError set, so the recovery session is watched", () => {
    expect(pollsSession(uri, "Ein Fehler ist aufgetreten.")).toBe(true);
  });
  it("stops polling a DC API session once its wallet step failed, in both wire forms", () => {
    for (const t of ["dc_api", "dc_api_signed"]) {
      expect(pollsSession(dc(t), "Ein Fehler ist aufgetreten.")).toBe(false);
    }
  });
  it("polls a DC API session whose wallet step has not failed", () => {
    for (const t of ["dc_api", "dc_api_signed"]) {
      expect(pollsSession(dc(t), null)).toBe(true);
    }
  });
});
