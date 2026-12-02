import { describe, expect, it } from "vitest";
import { cleanTitleForSearch, isTitleMatch, normalizeForDedup } from "./titles.js";

describe("cleanTitleForSearch", () => {
  it("strips the '- Spielfilm, Land Jahr' suffix", () =>
    expect(cleanTitleForSearch("Der Untergang - Spielfilm, Deutschland 2004")).toBe("Der Untergang"));
  it("strips accessibility markers", () =>
    expect(cleanTitleForSearch("Lola rennt (Audiodeskription)")).toBe("Lola rennt"));
  it("strips a trailing year in parentheses", () =>
    expect(cleanTitleForSearch("Die Welle (2008)")).toBe("Die Welle"));
});

describe("normalizeForDedup", () => {
  it("normalises variants of one title to the same dedup key", () =>
    expect(normalizeForDedup("Der Untergang (AD)")).toBe(normalizeForDedup("Der Untergang")));
});

describe("isTitleMatch", () => {
  it("matches identical titles", () => expect(isTitleMatch("Der Untergang", "Der Untergang")).toBe(true));
  it("matches via the original title", () =>
    expect(isTitleMatch("Lola rennt", "Run Lola Run", "Lola rennt")).toBe(true));
  it("rejects an unrelated title", () => expect(isTitleMatch("Tatort", "Pippi Langstrumpf")).toBe(false));
});
