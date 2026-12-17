import { describe, expect, it } from "vitest";
import { DC_NOT_SUPPORTED, describeWalletError } from "./wallet-error.js";

describe("describeWalletError", () => {
  it("explains a browser without the DC API", () =>
    expect(describeWalletError(new Error(DC_NOT_SUPPORTED))).toMatch(
      /^Ihr Browser unterstützt die Digital Credentials API nicht\./,
    ));
  it("treats NotAllowedError as a cancel", () =>
    expect(describeWalletError(new DOMException("x", "NotAllowedError"))).toMatch(
      /^Der Bonitätsnachweis wurde abgebrochen/,
    ));
  it("treats a message containing 'cancel' as a cancel", () =>
    expect(describeWalletError(new Error("user cancelled"))).toMatch(/^Der Bonitätsnachweis wurde abgebrochen/));
  it("treats Chrome's token NetworkError as a cancel", () =>
    expect(describeWalletError(new DOMException("Error retrieving a token.", "NetworkError"))).toMatch(
      /^Der Bonitätsnachweis wurde abgebrochen/,
    ));
  it("treats any other NetworkError as a generic failure", () =>
    expect(describeWalletError(new DOMException("offline", "NetworkError"))).toMatch(/^Ein Fehler ist aufgetreten\./));
  it("falls through to the generic copy", () =>
    expect(describeWalletError(new TypeError("boom"))).toMatch(
      /^Ein Fehler ist aufgetreten\.\n\nDetails: \[TypeError\] boom/,
    ));
  it("appends the error code when there is one", () =>
    expect(describeWalletError(Object.assign(new Error("x"), { code: 42, stack: "" }))).toMatch(/\nCode: 42$/));
  it("survives a non-Error throw", () =>
    expect(describeWalletError("x")).toMatch(/\[Unknown\] Kein Detail verfügbar/));
  it("survives null", () => expect(describeWalletError(null)).toMatch(/\[Unknown\] Kein Detail verfügbar/));
});
