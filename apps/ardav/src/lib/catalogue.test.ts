import { afterEach, describe, expect, it, vi } from "vitest";
import { assembleCatalogue, loadCatalogue, SERVER_FALLBACK_MOVIES } from "./catalogue.js";

const entry = { id: "a", title: "Tatort: Mord", ageRating: "16", description: "Krimi" };
const tmdb = (posterUrl: string, certification: string) => new Map([["a", { posterUrl, certification }]]);

const item = {
  id: "x1",
  title: "Der Untergang - Spielfilm, Deutschland 2004",
  topic: "Spielfilm",
  duration: 9300,
  url_video_hd: "hd.mp4",
  description: "Bunker",
};

const mediathek = (results: unknown[]) => new Response(JSON.stringify({ result: { results } }), { status: 200 });

afterEach(() => vi.unstubAllGlobals());

describe("assembleCatalogue", () => {
  it("prefers TMDB's certification", () =>
    expect(assembleCatalogue([entry], tmdb("/p", "12"), false)[0]?.ageRating).toBe("12"));
  it("falls back to the keyword guess, not a flat 12", () =>
    expect(assembleCatalogue([entry], tmdb("/p", ""), false)[0]?.ageRating).toBe("16"));
  it("browse drops a title with no poster", () => expect(assembleCatalogue([entry], new Map(), false)).toEqual([]));
  it("search keeps it, with the bundled Kein-Bild image", () =>
    expect(assembleCatalogue([entry], new Map(), true)[0]).toMatchObject({ imageUrl: "/kein-bild.svg", ageRating: "16" }));
  it("search uses the TMDB poster when there is one", () =>
    expect(assembleCatalogue([entry], tmdb("https://img/p.jpg", ""), true)[0]?.imageUrl).toBe("https://img/p.jpg"));
});

describe("loadCatalogue", () => {
  it("calls no TMDB endpoint without a key", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => mediathek([item])));
    await loadCatalogue("Untergang", undefined);
    expect(vi.mocked(fetch).mock.calls.length).toBeGreaterThan(0);
    expect(vi.mocked(fetch).mock.calls.every(([u]) => String(u).startsWith("https://mediathekviewweb.de/"))).toBe(true);
  });
  it("browse without a key is empty, so the client shows its fallback", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => mediathek([item])));
    expect((await loadCatalogue("", undefined)).movies).toEqual([]);
  });
  it("search without a key returns live titles rated by the keyword guess", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => mediathek([item])));
    const { movies } = await loadCatalogue("Untergang", undefined);
    expect(movies[0]).toMatchObject({ title: "Der Untergang", imageUrl: "/kein-bild.svg" });
  });
  it("applies TMDB's poster and certification when a key is set", async () => {
    vi.stubGlobal("fetch", vi.fn(async (url: string) => {
      if (url.startsWith("https://mediathekviewweb.de/")) return mediathek([item]);
      if (url.includes("search/movie")) {
        return new Response(JSON.stringify({ results: [{ id: 7, title: "Der Untergang", original_title: "Der Untergang", poster_path: "/p.jpg" }] }), { status: 200 });
      }
      return new Response(JSON.stringify({ results: [{ iso_3166_1: "DE", release_dates: [{ certification: "12" }] }] }), { status: 200 });
    }));
    const { movies } = await loadCatalogue("", "k");
    expect(movies).toHaveLength(1);
    expect(movies[0]).toMatchObject({ imageUrl: "https://image.tmdb.org/t/p/w500/p.jpg", ageRating: "12" });
  });
  it("looks titles up on TMDB in batches of five", async () => {
    let inFlight = 0;
    let peak = 0;
    const items = Array.from({ length: 12 }, (_, i) => ({ ...item, id: `i${i}`, title: `Film Nummer ${"x".repeat(i + 1)}` }));
    vi.stubGlobal("fetch", vi.fn(async (url: string) => {
      if (url.startsWith("https://mediathekviewweb.de/")) return mediathek(items);
      inFlight += 1;
      peak = Math.max(peak, inFlight);
      await new Promise((r) => setTimeout(r, 5));
      inFlight -= 1;
      return new Response(JSON.stringify({ results: [] }), { status: 200 });
    }));
    await loadCatalogue("", "k");
    expect(peak).toBe(5);
  });
  it("answers the server fallback when assembling throws", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => mediathek([null])));
    await expect(loadCatalogue("x", undefined)).resolves.toEqual({ movies: SERVER_FALLBACK_MOVIES, fallback: true });
  });
  it("keeps the twelve server fallback titles", () => expect(SERVER_FALLBACK_MOVIES).toHaveLength(12));
});
