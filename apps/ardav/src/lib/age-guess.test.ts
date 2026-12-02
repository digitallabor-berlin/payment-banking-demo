import { describe, expect, it } from "vitest";
import { guessAgeRating } from "./age-guess.js";

describe("guessAgeRating", () => {
  it("rates family content 6", () => expect(guessAgeRating("Pippi Langstrumpf", "Film")).toBe("6"));
  it("checks family keywords FIRST, so a children's Tatort is 6", () =>
    expect(guessAgeRating("Tatort für Kinder", "")).toBe("6"));
  it("rates horror 18", () => expect(guessAgeRating("Hostel", "")).toBe("18"));
  it("rates a known FSK 16 title 16", () => expect(guessAgeRating("Old Henry", "Western")).toBe("16"));
  it("rates crime keywords 16", () => expect(guessAgeRating("Tatort: Mord", "")).toBe("16"));
  it("rates drama 12", () => expect(guessAgeRating("Ein Drama", "")).toBe("12"));
  it("defaults to 12", () => expect(guessAgeRating("Zugvögel", "")).toBe("12"));
});
