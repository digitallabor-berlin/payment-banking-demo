import { describe, expect, it } from "vitest";
import { DC_NOT_SUPPORTED, describeAgeVerificationError } from "./age-verification-error.js";

describe("describeAgeVerificationError", () => {
  it("explains a browser without the DC API", () =>
    expect(describeAgeVerificationError(new Error(DC_NOT_SUPPORTED))).toMatch(
      /^Ihr Browser unterstützt die Digital Credentials API nicht\./,
    ));
  it("treats NotAllowedError as a cancel", () =>
    expect(describeAgeVerificationError(new DOMException("x", "NotAllowedError"))).toMatch(
      /^Die Altersverifikation wurde abgebrochen/,
    ));
  it("treats a message containing 'cancel' as a cancel", () =>
    expect(describeAgeVerificationError(new Error("user cancelled"))).toMatch(/^Die Altersverifikation wurde abgebrochen/));
  it("treats Chrome's token NetworkError as a cancel", () =>
    expect(describeAgeVerificationError(new DOMException("Error retrieving a token.", "NetworkError"))).toMatch(
      /^Die Altersverifikation wurde abgebrochen/,
    ));
  it("treats any other NetworkError as a generic failure", () =>
    expect(describeAgeVerificationError(new DOMException("offline", "NetworkError"))).toMatch(/^Ein Fehler ist aufgetreten\./));
  it("falls through to the generic copy", () =>
    expect(describeAgeVerificationError(new TypeError("boom"))).toMatch(
      /^Ein Fehler ist aufgetreten\.\n\nDetails: \[TypeError\] boom/,
    ));
  it("appends the error code when there is one", () =>
    expect(describeAgeVerificationError(Object.assign(new Error("x"), { code: 42, stack: "" }))).toMatch(/\nCode: 42$/));
  it("survives a non-Error throw", () =>
    expect(describeAgeVerificationError("x")).toMatch(/\[Unknown\] Kein Detail verfügbar/));
  it("survives null", () => expect(describeAgeVerificationError(null)).toMatch(/\[Unknown\] Kein Detail verfügbar/));
});
