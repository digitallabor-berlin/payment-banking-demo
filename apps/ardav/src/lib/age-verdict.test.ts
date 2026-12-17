import { describe, expect, it } from "vitest";
import { ageVerdict } from "./age-verdict.js";

function tx(state: string, result?: unknown) {
  return { id: "v1", state, created_at: 0, result };
}
function cred(queryId: string, claims: unknown) {
  return { query_id: queryId, format: "dc+sd-jwt", claims, checks: [] };
}
const failed = (failureReason: string) => ({ state: "failed", failureReason });

describe("ageVerdict", () => {
  it("is pending while foundry is pending", () => {
    expect(ageVerdict(tx("pending"), 16)).toEqual({ state: "pending" });
  });

  it("fails not_verified when foundry failed", () => {
    expect(ageVerdict(tx("failed"), 16)).toEqual(failed("not_verified"));
  });

  it("verifies a true age_over_16 for age 16", () => {
    const t = tx("verified", { verified: true, credentials: [cred("av_sdjwt", { age_over_16: true })] });
    expect(ageVerdict(t, 16)).toEqual({ state: "verified" });
  });

  it("verifies a true age_over_18 for age 18", () => {
    const t = tx("verified", { verified: true, credentials: [cred("av_sdjwt", { age_over_18: true })] });
    expect(ageVerdict(t, 18)).toEqual({ state: "verified" });
  });

  it("fails not_verified when result.verified is false", () => {
    const t = tx("verified", { verified: false, credentials: [cred("av_sdjwt", { age_over_16: true })] });
    expect(ageVerdict(t, 16)).toEqual(failed("not_verified"));
  });

  it.each([
    ["the string \"true\"", "true"],
    ["the number 1", 1],
  ])("fails not_verified when result.verified is %s", (_name, verified) => {
    const t = tx("verified", { verified, credentials: [cred("av_sdjwt", { age_over_16: true })] });
    expect(ageVerdict(t, 16)).toEqual(failed("not_verified"));
  });

  it("fails not_verified when the result is missing", () => {
    expect(ageVerdict(tx("verified"), 16)).toEqual(failed("not_verified"));
  });

  it.each([
    ["a false claim", { age_over_16: false }],
    ["a string claim", { age_over_16: "true" }],
    ["only the other age", { age_over_18: true }],
    ["a nested claim", { "eu.europa.ec.av.1": { age_over_16: true } }],
  ])("fails age_not_confirmed for %s", (_name, claims) => {
    const t = tx("verified", { verified: true, credentials: [cred("av_sdjwt", claims)] });
    expect(ageVerdict(t, 16)).toEqual(failed("age_not_confirmed"));
  });

  it("fails age_not_confirmed when another query id answered", () => {
    const t = tx("verified", { verified: true, credentials: [cred("av_mdoc", { age_over_16: true })] });
    expect(ageVerdict(t, 16)).toEqual(failed("age_not_confirmed"));
  });

  it("fails age_not_confirmed with no credentials", () => {
    const t = tx("verified", { verified: true, credentials: [] });
    expect(ageVerdict(t, 16)).toEqual(failed("age_not_confirmed"));
  });

  it.each([null, "x", {}, { state: 42 }])("fails closed on unreadable input %j", (input) => {
    expect(ageVerdict(input, 16)).toEqual(failed("not_verified"));
  });

  it("stays pending for an unrecognised state", () => {
    expect(ageVerdict(tx("weird"), 16)).toEqual({ state: "pending" });
  });
});
