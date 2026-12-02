import { afterEach, describe, expect, it, vi } from "vitest";
import { mediathekQueries } from "../../../lib/mediathek.js";
import { GET } from "./route.js";

const item = {
  id: "x1",
  title: "Der Untergang - Spielfilm, Deutschland 2004",
  topic: "Spielfilm",
  duration: 9300,
  url_video_hd: "hd.mp4",
};

afterEach(() => vi.unstubAllGlobals());

const stubMediathek = () =>
  vi.stubGlobal(
    "fetch",
    vi.fn(async () => new Response(JSON.stringify({ result: { results: [item] } }), { status: 200 })),
  );

describe("GET /api/movies", () => {
  it("answers 200 with exactly a movies member", async () => {
    stubMediathek();
    const res = await GET(new Request("http://localhost/api/movies?search=Untergang"));
    expect(res.status).toBe(200);
    expect(Object.keys(await res.json())).toEqual(["movies"]);
  });
  it("passes the trimmed search through to the query body", async () => {
    stubMediathek();
    await GET(new Request("http://localhost/api/movies?search=%20M%C3%A4dchen%20%26%20Co%20"));
    expect(String(vi.mocked(fetch).mock.calls[0]?.[1]?.body)).toContain('"query":"Mädchen & Co"');
  });
  it("treats a whitespace-only search as browse", async () => {
    stubMediathek();
    await GET(new Request("http://localhost/api/movies?search=%20%20"));
    expect(vi.mocked(fetch).mock.calls.length).toBe(mediathekQueries("").length);
  });
});
