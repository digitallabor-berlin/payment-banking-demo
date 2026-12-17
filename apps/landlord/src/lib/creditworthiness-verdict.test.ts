import { describe, expect, it } from "vitest";
import { creditworthinessVerdict } from "./creditworthiness-verdict.js";

const good = { keine_negativmerkmale: true, einkommen_ueber_2000: true };
function tx(state: string, result?: unknown) {
  return { id: "v1", state, created_at: 0, result };
}
function cred(queryId: string, claims: unknown) {
  return { query_id: queryId, format: "dc+sd-jwt", claims, checks: [] };
}
function verified(credentials: unknown[]) {
  return tx("verified", { verified: true, credentials });
}
const failed = (failureReason: string) => ({ state: "failed", failureReason });

describe("creditworthinessVerdict", () => {
  it("verifies both claims being true", () => {
    expect(creditworthinessVerdict(verified([cred("creditworthiness", good)]))).toEqual({
      state: "verified",
    });
  });

  it.each(["einkommen_ueber_2000", "keine_negativmerkmale"])(
    "fails not_confirmed when %s is false",
    (claim) => {
      const t = verified([cred("creditworthiness", { ...good, [claim]: false })]);
      expect(creditworthinessVerdict(t)).toEqual(failed("not_confirmed"));
    },
  );

  it.each(["einkommen_ueber_2000", "keine_negativmerkmale"])(
    "fails not_confirmed when %s is missing",
    (claim) => {
      const claims: Record<string, unknown> = { ...good };
      delete claims[claim];
      expect(creditworthinessVerdict(verified([cred("creditworthiness", claims)]))).toEqual(
        failed("not_confirmed"),
      );
    },
  );

  it("fails not_confirmed when a claim is the string \"true\"", () => {
    const t = verified([cred("creditworthiness", { ...good, einkommen_ueber_2000: "true" })]);
    expect(creditworthinessVerdict(t)).toEqual(failed("not_confirmed"));
  });

  it("fails not_confirmed when the claims are nested", () => {
    const t = verified([cred("creditworthiness", { bonitaet: good })]);
    expect(creditworthinessVerdict(t)).toEqual(failed("not_confirmed"));
  });

  it("fails not_confirmed when the claims answer another query id", () => {
    expect(creditworthinessVerdict(verified([cred("av_sdjwt", good)]))).toEqual(
      failed("not_confirmed"),
    );
  });

  it("fails not_confirmed when no credential answered", () => {
    expect(creditworthinessVerdict(verified([]))).toEqual(failed("not_confirmed"));
  });

  it("fails not_verified when result.verified is false", () => {
    const t = tx("verified", { verified: false, credentials: [cred("creditworthiness", good)] });
    expect(creditworthinessVerdict(t)).toEqual(failed("not_verified"));
  });

  it("fails not_verified when foundry failed", () => {
    expect(creditworthinessVerdict(tx("failed"))).toEqual(failed("not_verified"));
  });

  it("fails not_verified when the result is missing", () => {
    expect(creditworthinessVerdict(tx("verified"))).toEqual(failed("not_verified"));
  });

  it.each([null, "x", {}])("fails not_verified for the unreadable transaction %j", (value) => {
    expect(creditworthinessVerdict(value)).toEqual(failed("not_verified"));
  });

  it("is pending while foundry is pending", () => {
    expect(creditworthinessVerdict(tx("pending"))).toEqual({ state: "pending" });
  });

  it("is pending for an unknown state", () => {
    expect(creditworthinessVerdict(tx("weird"))).toEqual({ state: "pending" });
  });
});
