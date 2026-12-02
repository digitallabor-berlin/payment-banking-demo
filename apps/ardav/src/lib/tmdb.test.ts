import { afterEach, describe, expect, it, vi } from "vitest";
import { fetchTmdbData, pickCertification } from "./tmdb.js";

const de = (c: string) => ({ results: [{ iso_3166_1: "DE", release_dates: [{ certification: "" }, { certification: c }] }] });
const us = (c: string) => ({ results: [{ iso_3166_1: "US", release_dates: [{ certification: c }] }] });

const json = (body: unknown) => new Response(JSON.stringify(body), { status: 200 });

afterEach(() => vi.unstubAllGlobals());

describe("pickCertification", () => {
  it("prefers the first non-empty German certification", () => expect(pickCertification(de("16"))).toBe("16"));
  it("maps a US R to FSK 16", () => expect(pickCertification(us("R"))).toBe("16"));
  it("maps a US PG-13 to FSK 12", () => expect(pickCertification(us("PG-13"))).toBe("12"));
  it("ignores an unmapped US rating", () => expect(pickCertification(us("TV-MA"))).toBe(""));
  it("answers empty for no results", () => expect(pickCertification({})).toBe(""));
});

describe("fetchTmdbData", () => {
  it("returns the matched movie's w500 poster and its certification", async () => {
    vi.stubGlobal("fetch", vi.fn(async (url: string) => {
      if (url.includes("search/movie")) {
        return json({ results: [{ id: 7, title: "Der Untergang", original_title: "Der Untergang", poster_path: "/p.jpg" }] });
      }
      if (url.includes("movie/7/release_dates")) return json(de("16"));
      throw new Error(`unexpected ${url}`);
    }));
    await expect(fetchTmdbData("Der Untergang - Spielfilm, Deutschland 2004", "k")).resolves.toEqual({
      posterUrl: "https://image.tmdb.org/t/p/w500/p.jpg",
      certification: "16",
    });
  });

  it("falls back to a TV match with no certification", async () => {
    vi.stubGlobal("fetch", vi.fn(async (url: string) => {
      if (url.includes("search/movie")) return json({ results: [] });
      if (url.includes("search/tv")) {
        return json({ results: [{ name: "Tatort", original_name: "Tatort", poster_path: "/t.jpg" }] });
      }
      throw new Error(`unexpected ${url}`);
    }));
    await expect(fetchTmdbData("Tatort", "k")).resolves.toEqual({
      posterUrl: "https://image.tmdb.org/t/p/w500/t.jpg",
      certification: "",
    });
  });

  it("answers empty when TMDB is rate-limited", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response("", { status: 429 })));
    await expect(fetchTmdbData("Tatort", "k")).resolves.toEqual({ posterUrl: "", certification: "" });
  });

  it("answers empty when fetch throws", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => {
      throw new Error("network down");
    }));
    await expect(fetchTmdbData("Tatort", "k")).resolves.toEqual({ posterUrl: "", certification: "" });
  });

  it("keeps the poster when only the certification request fails", async () => {
    vi.stubGlobal("fetch", vi.fn(async (url: string) => {
      if (url.includes("search/movie")) {
        return json({ results: [{ id: 7, title: "Tatort", original_title: "Tatort", poster_path: "/p.jpg" }] });
      }
      return new Response("", { status: 429 });
    }));
    await expect(fetchTmdbData("Tatort", "k")).resolves.toEqual({
      posterUrl: "https://image.tmdb.org/t/p/w500/p.jpg",
      certification: "",
    });
  });

  it("sends the key and the cleaned, encoded title", async () => {
    const fetchMock = vi.fn(async () => new Response("", { status: 429 }));
    vi.stubGlobal("fetch", fetchMock);
    await fetchTmdbData("Der Untergang - Spielfilm, Deutschland 2004", "k");
    const first = String((fetchMock.mock.calls[0] as unknown[])[0]);
    expect(first).toContain("search/movie?query=Der%20Untergang&");
    expect(first).toContain("api_key=k");
    expect(first).toContain("language=de-DE");
  });

  it("answers empty when TMDB never answers", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(
        (_url: string, init?: RequestInit) =>
          new Promise((_resolve, reject) => {
            if (init?.signal?.aborted) reject(new Error("aborted"));
            init?.signal?.addEventListener("abort", () => reject(new Error("aborted")));
          }),
      ),
    );
    await expect(fetchTmdbData("Tatort", "k", AbortSignal.timeout(30))).resolves.toEqual({ posterUrl: "", certification: "" });
  });
});
