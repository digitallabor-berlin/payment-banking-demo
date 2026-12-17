import { describe, expect, it } from "vitest";
import type { PollOutcome } from "@demo/ui";
import {
  isCheckTerminal,
  pollsSession,
  selectCheckAffordance,
  selectCheckOutcome,
  selectCheckPhase,
  selectRetryTransport,
  selectStartTransport,
  showsDcButton,
  showsQr,
  showsQrRecovery,
  showsWalletLink,
  type CheckAffordance,
} from "./check-panel-state.js";
import type { CheckStatus } from "./creditworthiness-verdict.js";

const ALL: CheckAffordance[] = ["preparing", "dc-api", "recovery", "deep-link", "qr"];
const dc = (transport: string) => ({ transport, openid4vpUri: null });
const uri = { transport: "request_uri", openid4vpUri: "openid4vp://x" };
const pending: CheckStatus = { state: "pending" };
const verified: CheckStatus = { state: "verified" };
const failedStatus: CheckStatus = { state: "failed", failureReason: "not_confirmed" };

describe("selectCheckAffordance", () => {
  it("is preparing without a session", () => {
    expect(selectCheckAffordance(null, null, false)).toBe("preparing");
    expect(selectCheckAffordance(null, null, true)).toBe("preparing");
  });
  it("offers the DC API button for a DC API session", () => {
    expect(selectCheckAffordance(dc("dc_api_signed"), null, false)).toBe("dc-api");
  });
  it("treats unsigned DC API like signed", () => {
    expect(selectCheckAffordance(dc("dc_api"), null, true)).toBe("dc-api");
    expect(selectCheckAffordance(dc("dc_api"), "failed", true)).toBe("recovery");
  });
  it("offers QR recovery once the wallet failed", () => {
    expect(selectCheckAffordance(dc("dc_api_signed"), "failed", false)).toBe("recovery");
  });
  it("offers the deep link on touch and the QR otherwise", () => {
    expect(selectCheckAffordance(uri, null, true)).toBe("deep-link");
    expect(selectCheckAffordance(uri, null, false)).toBe("qr");
  });
  it("keeps request_uri sessions on qr/deep-link although dcError is set", () => {
    expect(selectCheckAffordance(uri, "failed", false)).toBe("qr");
    expect(selectCheckAffordance(uri, "failed", true)).toBe("deep-link");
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

describe("isCheckTerminal", () => {
  it("is true for verified and failed only", () => {
    expect(isCheckTerminal(verified)).toBe(true);
    expect(isCheckTerminal(failedStatus)).toBe(true);
    expect(isCheckTerminal(pending)).toBe(false);
  });
});

describe("selectCheckOutcome", () => {
  it("fails when the start failed", () => {
    expect(selectCheckOutcome(null, null, true)).toBe("failed");
    expect(selectCheckOutcome(verified, null, true)).toBe("failed");
  });
  it("follows the status", () => {
    expect(selectCheckOutcome(verified, null, false)).toBe("verified");
    expect(selectCheckOutcome(failedStatus, null, false)).toBe("failed");
  });
  it("fails on poll timeout or failure", () => {
    expect(selectCheckOutcome(pending, { status: "timeout" }, false)).toBe("failed");
    const failed: PollOutcome<unknown> = { status: "failed", error: new Error("x") };
    expect(selectCheckOutcome(pending, failed, false)).toBe("failed");
  });
  it("waits otherwise", () => {
    expect(selectCheckOutcome(null, null, false)).toBe("waiting");
    expect(selectCheckOutcome(pending, null, false)).toBe("waiting");
    expect(selectCheckOutcome(pending, { status: "aborted" }, false)).toBe("waiting");
  });
  it("lets verified outrank a poll timeout", () => {
    expect(selectCheckOutcome(verified, { status: "timeout" }, false)).toBe("verified");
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

describe("selectStartTransport", () => {
  it("asks for the QR transport on a desktop even when the DC API exists", () => {
    expect(selectStartTransport(true, false, "signed")).toBe("request_uri");
    expect(selectStartTransport(true, false, "unsigned")).toBe("request_uri");
  });
  it("asks for the DC API on a touch device that has it, in the requested form", () => {
    expect(selectStartTransport(true, true, "signed")).toBe("dc_api_signed");
    expect(selectStartTransport(true, true, "unsigned")).toBe("dc_api");
  });
  it("asks for the QR transport on a touch device without the DC API", () => {
    expect(selectStartTransport(false, true, "signed")).toBe("request_uri");
  });
  it("asks for the QR transport while detection has not resolved", () => {
    expect(selectStartTransport(null, true, "signed")).toBe("request_uri");
    expect(selectStartTransport(null, false, "signed")).toBe("request_uri");
  });
});

describe("selectRetryTransport", () => {
  it("falls back to the QR transport after a failed DC API start", () => {
    expect(selectRetryTransport("dc_api_signed", true, true, true, "signed")).toBe("request_uri");
    expect(selectRetryTransport("dc_api", true, true, true, "unsigned")).toBe("request_uri");
  });
  it("re-selects by device after a failed QR start", () => {
    expect(selectRetryTransport("request_uri", true, true, true, "signed")).toBe("dc_api_signed");
    expect(selectRetryTransport("request_uri", true, true, false, "signed")).toBe("request_uri");
  });
  it("re-selects by device when the start did not fail (wallet step or check failed)", () => {
    expect(selectRetryTransport("dc_api_signed", false, true, true, "signed")).toBe("dc_api_signed");
    expect(selectRetryTransport("dc_api", false, true, true, "unsigned")).toBe("dc_api");
    expect(selectRetryTransport("dc_api_signed", false, true, false, "signed")).toBe("request_uri");
  });
  it("re-selects by device when nothing was requested yet", () => {
    expect(selectRetryTransport(null, true, true, true, "signed")).toBe("dc_api_signed");
  });
});

describe("selectCheckPhase", () => {
  it("is idle until the applicant starts the check", () => {
    expect(selectCheckPhase(false, "waiting")).toBe("idle");
  });
  it("is running once started and while the outcome is open", () => {
    expect(selectCheckPhase(true, "waiting")).toBe("running");
  });
  it("shows the final faces once the outcome is decided", () => {
    expect(selectCheckPhase(true, "verified")).toBe("verified");
    expect(selectCheckPhase(true, "failed")).toBe("failed");
  });
  it("never hides a decided outcome behind the start button", () => {
    expect(selectCheckPhase(false, "verified")).toBe("verified");
    expect(selectCheckPhase(false, "failed")).toBe("failed");
  });
});
