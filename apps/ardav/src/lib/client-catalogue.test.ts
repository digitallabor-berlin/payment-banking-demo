import { describe, expect, it } from "vitest";
import { requiresAgeVerification } from "./age.js";
import { CLIENT_FALLBACK_MOVIES, moviesUrl, nextMovies, screenFor } from "./client-catalogue.js";

const m = (id: string) => ({ id, title: id, imageUrl: "", ageRating: "12" });

describe("nextMovies", () => {
  it("shows fetched movies", () => expect(nextMovies([m("a")], undefined)).toEqual([m("a")]));
  it("shows the fallback when the first fetch fails", () =>
    expect(nextMovies(null, undefined)).toBe(CLIENT_FALLBACK_MOVIES));
  it("shows the fallback when the first fetch is empty", () =>
    expect(nextMovies([], undefined)).toBe(CLIENT_FALLBACK_MOVIES));
  it("keeps what is on screen when a refetch fails", () => expect(nextMovies(null, [m("a")])).toBeUndefined());
  it("keeps what is on screen when a refetch is empty", () => expect(nextMovies([], [m("a")])).toBeUndefined());
});

describe("CLIENT_FALLBACK_MOVIES", () => {
  it("has sixteen titles", () => expect(CLIENT_FALLBACK_MOVIES).toHaveLength(16));
  it("reaches the age check through six 16-rated titles", () =>
    expect(CLIENT_FALLBACK_MOVIES.filter((x) => requiresAgeVerification(x.ageRating))).toHaveLength(6));
});

describe("moviesUrl", () => {
  it("builds the browse URL", () => expect(moviesUrl("  ")).toBe("/api/movies"));
  it("encodes the search term", () =>
    expect(moviesUrl("Mädchen & Co")).toBe("/api/movies?search=M%C3%A4dchen%20%26%20Co"));
});

describe("screenFor", () => {
  it("shows a cached list at once, without skeletons", () =>
    expect(screenFor([m("a")])).toEqual({ movies: [m("a")], loading: false }));
  it("shows skeletons and no stale list when nothing is cached", () =>
    expect(screenFor(undefined)).toEqual({ movies: [], loading: true }));
});
