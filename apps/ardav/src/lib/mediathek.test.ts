import { afterEach, describe, expect, it, vi } from "vitest";
import { guessAgeRating } from "./age-guess.js";
import { fetchMediathekResults, mediathekQueries, toCatalogueEntries } from "./mediathek.js";

const item = {
  id: "x1",
  title: "Der Untergang - Spielfilm, Deutschland 2004",
  topic: "Spielfilm",
  duration: 9300,
  url_video_hd: "hd.mp4",
  url_video: "sd.mp4",
  url_website: "https://ard.test/x1",
  description: "Bunker",
};

afterEach(() => vi.unstubAllGlobals());

describe("toCatalogueEntries", () => {
  it("maps one result to an entry", () =>
    expect(toCatalogueEntries([item])).toEqual([
      {
        id: "x1",
        title: "Der Untergang",
        ageRating: guessAgeRating(item.title, item.topic),
        videoUrl: "hd.mp4",
        websiteUrl: "https://ard.test/x1",
        duration: "155 Min.",
        description: "Bunker",
      },
    ]));
  it("drops anything shorter than 30 minutes", () =>
    expect(toCatalogueEntries([{ ...item, duration: 1799 }])).toEqual([]));
  it("keeps an item with no duration", () =>
    expect(toCatalogueEntries([{ ...item, duration: undefined }])[0]?.duration).toBeUndefined());
  it("drops series episodes", () =>
    expect(toCatalogueEntries([{ ...item, title: "Babylon Berlin Staffel 2" }])).toEqual([]));
  it("drops a duplicate of an earlier title", () =>
    expect(toCatalogueEntries([item, { ...item, id: "x2", title: "Der Untergang (AD)" }])).toHaveLength(1));
  it("falls back to the topic, then a placeholder title", () => {
    expect(toCatalogueEntries([{ ...item, title: "", topic: "Doku" }])[0]?.title).toBe("Doku");
    expect(toCatalogueEntries([{ ...item, title: "", topic: "" }])[0]?.title).toBe("Unbekannter Film");
  });
  it("takes the first video URL that is set, best quality first", () => {
    expect(toCatalogueEntries([{ ...item, url_video_hd: "", url_video: "" , url_video_low: "low.mp4" }])[0]?.videoUrl).toBe("low.mp4");
    expect(toCatalogueEntries([{ ...item, url_video_hd: undefined, url_video: undefined }])[0]?.videoUrl).toBe("");
  });
  it("numbers an item that has no id by its position", () =>
    expect(toCatalogueEntries([{ ...item, id: undefined }])[0]?.id).toBe("movie-0"));
  it("caps the list at 150", () =>
    expect(
      toCatalogueEntries(
        Array.from({ length: 200 }, (_, i) => ({ ...item, id: `i${i}`, title: `Film Nummer ${"x".repeat(i + 1)}` })),
      ),
    ).toHaveLength(150));
});

describe("mediathekQueries", () => {
  it("uses the two search bodies for a search, carrying the term", () => {
    const qs = mediathekQueries("Mädchen & Co");
    expect(qs).toHaveLength(2);
    expect(JSON.stringify(qs)).toContain("Mädchen & Co");
  });
  it("uses the eighteen browse bodies without a search", () => {
    expect(mediathekQueries("")).toHaveLength(18);
  });
  it("asks for at least 30 minutes on a search and 45 on most browse queries", () => {
    expect(mediathekQueries("x").map((q) => (q as { duration_min: number }).duration_min)).toEqual([1800, 1800]);
    expect(mediathekQueries("").filter((q) => (q as { duration_min?: number }).duration_min === 2700)).toHaveLength(14);
  });
});

describe("fetchMediathekResults", () => {
  it("swallows a failed query and keeps the others' results", async () => {
    vi.stubGlobal(
      "fetch",
      vi
        .fn()
        .mockRejectedValueOnce(new Error("boom"))
        .mockResolvedValueOnce(new Response(JSON.stringify({ result: { results: [item] } }), { status: 200 })),
    );
    await expect(fetchMediathekResults([{}, {}])).resolves.toEqual([item]);
  });
  it("swallows a non-2xx answer", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response("", { status: 503 })));
    await expect(fetchMediathekResults([{}])).resolves.toEqual([]);
  });
  it("posts each body as text/plain JSON, one after the other", async () => {
    const fetchMock = vi.fn(async () => new Response(JSON.stringify({ result: { results: [] } }), { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);
    await fetchMediathekResults([{ a: 1 }, { b: 2 }]);
    expect(fetchMock).toHaveBeenCalledTimes(2);
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("https://mediathekviewweb.de/api/query");
    expect(init.method).toBe("POST");
    expect(init.headers).toEqual({ "Content-Type": "text/plain" });
    expect(init.body).toBe('{"a":1}');
  });
  it("gives up on a host that never answers, keeping what it already has", async () => {
    vi.stubGlobal(
      "fetch",
      vi
        .fn()
        .mockResolvedValueOnce(new Response(JSON.stringify({ result: { results: [item] } }), { status: 200 }))
        .mockImplementation(
          (_url: string, init: RequestInit) =>
            new Promise((_resolve, reject) => {
              if (init.signal?.aborted) reject(new Error("aborted"));
              init.signal?.addEventListener("abort", () => reject(new Error("aborted")));
            }),
        ),
    );
    await expect(fetchMediathekResults([{}, {}, {}], AbortSignal.timeout(30))).resolves.toEqual([item]);
  });
});
