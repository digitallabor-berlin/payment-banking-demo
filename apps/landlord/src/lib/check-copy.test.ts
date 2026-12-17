import { describe, expect, it } from "vitest";
import { CHECK_COPY, LISTING, checkFailureMessage } from "./check-copy.js";

describe("checkFailureMessage", () => {
  it("explains each failure in German, never with an internal reason name", () => {
    expect(checkFailureMessage("not_confirmed")).toBe("Ihr Nachweis bestätigt die geforderten Angaben nicht.");
    expect(checkFailureMessage("expired")).toBe("Die Anfrage ist abgelaufen. Bitte versuchen Sie es erneut.");
    expect(checkFailureMessage("foundry_unavailable")).toBe(
      "Der Nachweis ist gerade nicht erreichbar. Bitte versuchen Sie es später erneut.",
    );
    expect(checkFailureMessage("not_verified")).toBe("Ihr Nachweis konnte nicht bestätigt werden.");
    expect(checkFailureMessage(undefined)).toBe("Ihr Nachweis konnte nicht bestätigt werden.");
    expect(checkFailureMessage("whatever")).toBe("Ihr Nachweis konnte nicht bestätigt werden.");
  });
});

describe("fixed copy", () => {
  it("marks the listing as a fictional demo", () => {
    expect(LISTING.company).toBe("Hausverwaltung Musterstadt");
    expect(LISTING.demoNotice).toContain("keine echte Bonitätsprüfung");
  });
  it("names both confirmed statements", () => {
    expect(CHECK_COPY.confirmedStatements).toEqual([
      "Keine Negativmerkmale",
      "Monatliches Nettoeinkommen über 2.000 €",
    ]);
  });
});

describe("CHECK_COPY.verifying", () => {
  it("is the German busy label shown while the wallet is open", () => {
    expect(CHECK_COPY.verifying).toBe("Wird verifiziert…");
  });
});
