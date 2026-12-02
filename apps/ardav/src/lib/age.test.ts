import { describe, expect, it } from "vitest";
import { AGE_FILTERS, matchesAgeFilter, requiresAgeVerification } from "./age.js";

describe("requiresAgeVerification", () => {
  it("gates 16", () => expect(requiresAgeVerification("16")).toBe(true));
  it("gates 18", () => expect(requiresAgeVerification("18")).toBe(true));
  it("does not gate 12", () => expect(requiresAgeVerification("12")).toBe(false));
  it("does not gate an unparseable rating", () => expect(requiresAgeVerification("")).toBe(false));
});

describe("matchesAgeFilter", () => {
  it("'all' matches everything", () => expect(matchesAgeFilter("16", "all")).toBe(true));
  it("a chip matches its own rating only", () => {
    expect(matchesAgeFilter("16", "16")).toBe(true);
    expect(matchesAgeFilter("16", "12")).toBe(false);
    expect(matchesAgeFilter("0", "0")).toBe(true);
  });
});

describe("AGE_FILTERS", () => {
  it("offers Alle and FSK 0 to 18 in order", () =>
    expect(AGE_FILTERS.map((f) => f.label)).toEqual(["Alle", "FSK 0", "FSK 6", "FSK 12", "FSK 16", "FSK 18"]));
});
