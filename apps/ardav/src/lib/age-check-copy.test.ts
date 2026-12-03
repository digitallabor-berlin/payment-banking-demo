import { describe, expect, it } from "vitest";
import { AGE_CHECK_COPY, ageCheckFailureMessage } from "./age-check-copy.js";

describe("ageCheckFailureMessage", () => {
  it("names the required age", () => {
    const m = ageCheckFailureMessage("age_not_confirmed", 18);
    expect(m).toBe("Ihr Nachweis bestätigt nicht, dass Sie mindestens 18 Jahre alt sind.");
    expect(m).toContain("18");
    expect(ageCheckFailureMessage("age_not_confirmed", 16)).toContain("16");
  });
  it("maps expired and foundry_unavailable", () => {
    expect(ageCheckFailureMessage("expired", 18)).toBe(
      "Die Anfrage ist abgelaufen. Bitte versuchen Sie es erneut.",
    );
    expect(ageCheckFailureMessage("foundry_unavailable", 18)).toBe(
      "Der Altersnachweis ist gerade nicht erreichbar. Bitte versuchen Sie es später erneut.",
    );
  });
  it("falls back to the generic message", () => {
    const generic = "Ihr Nachweis konnte nicht bestätigt werden.";
    for (const r of ["not_verified", undefined, "weird"]) {
      expect(ageCheckFailureMessage(r, 18)).toBe(generic);
    }
  });
});

describe("AGE_CHECK_COPY", () => {
  it("has only non-empty strings", () => {
    for (const v of Object.values(AGE_CHECK_COPY)) {
      expect(typeof v).toBe("string");
      expect(v.length).toBeGreaterThan(0);
    }
  });
});
