# ARD Videothek move (`apps/ardav`) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Port the ARD Videothek age-verification demo from `../ardav` (Vite + Supabase) into this monorepo as `apps/ardav` on the bank/merchant stack, faithful in look and behaviour, and update the docs.

**Architecture:** A Next.js 15 App Router app with no database. The Supabase `ard-mediathek` edge function becomes `GET /api/movies`, built from small pure `.ts` modules (title matching, keyword age guess, MediathekViewWeb normalisation, TMDB lookup, catalogue assembly) that are unit-tested. The screens are ported `.tsx` files driven by the same client-side screen state machine as today; the age check still calls Silver Bullet from the browser.

**Tech Stack:** Next.js 15, React 19, TypeScript strict, Tailwind 4 (`@tailwindcss/postcss`), vitest 2 (`environment: "node"`), zod, `hls.js`, `motion`, `lucide-react`, `clsx`, `tailwind-merge`, pnpm workspace.

**Spec:** `docs/superpowers/specs/2026-12-02-ardav-move-design.md` — read it first; this plan argues from it.

## Global Constraints

- Source of truth for behaviour is `../ardav` (read-only — **never modify, install into, or run anything inside `../ardav`**). Port line-for-line unless a task says otherwise.
- The one intended catalogue behaviour change: rating = `tmdb certification || keyword guess` (was `|| "12"`).
- Search results with no poster get `imageUrl: "/kein-bild.svg"` (was a `via.placeholder.com` URL). Everything else about posters is unchanged.
- Age gate is `parseInt(ageRating) >= 16`; the title's own rating is sent as `requiredAge`.
- Package `@demo/ardav`, dev port **3002**, `next dev --port 3002`, `next start --port ${PORT:-3002}`.
- All UI copy stays German and byte-identical to `../ardav`.
- No Supabase, no react-router, no react-query, no toasters, no unused shadcn components, no `tailwindcss-animate`.
- No change to `Dockerfile`, `docker-entrypoint.sh`, `.dockerignore`, or any other app.
- Repo rules from `AGENTS.md`: local imports use `./foo.js` specifiers; `next.config.ts` sets `extensionAlias`; never `--turbopack`; `pnpm`, never `npm`; decisions in `.ts`, rendering in `.tsx`; TDD; `pnpm check` green before any "done" claim.
- `tsconfig.base.json` has `noUncheckedIndexedAccess` and `verbatimModuleSyntax` — ported code will need `import type` and index guards; fix them without changing behaviour.
- **The working tree has many unrelated modified files.** Stage only the files your task names (`git add <paths>`), never `git add -A`/`.`. Check `git diff --cached --stat` before each commit.
- **Container commit gate:** before every commit run `git diff --cached` and do the comment pass (no narration/banner/changelog comments; doc comments on every exported member; rationale goes into the commit body). End each commit message with `Kommentar-Pass: <result>` followed by `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`. Never `--no-verify`.
- Shell in this container: no `curl`/`wget`/`rm`/`timeout`; `git log`/`git show` are blocked. Use `ast-grep` for structural searches (load the `ast-grep` skill first).
- Commit messages state what was verified and what was not.

## Review Focus

1. **A search with umlauts, `&` or spaces** ("Mädchen & Co") must reach MediathekViewWeb intact — pinned in Task 5 (`passes the trimmed search through to the query body`).
2. **A whitespace-only search** must behave as browse, as today (server trims) — pinned in Task 5.
3. **mediathekviewweb.de down** must end in the client fallback list, never an empty grid — pinned in Task 4 (`swallows a failed query`) and Task 6 (`nextMovies`).
4. **TMDB failing or rate-limited (non-2xx / throw)** must leave the title without poster/certification, not break the catalogue — pinned in Task 3.
5. **A browser without the DC API, or a cancelled wallet**, must show the same German failure copy as today — pinned in Task 6 (`describeAgeVerificationError`).

---

### Task 1: Scaffold `apps/ardav` with env validation

**Files:**
- Create: `apps/ardav/package.json`, `apps/ardav/tsconfig.json`, `apps/ardav/next.config.ts`, `apps/ardav/postcss.config.mjs`, `apps/ardav/vitest.config.ts`, `apps/ardav/next-env.d.ts`, `apps/ardav/.env.example`
- Create: `apps/ardav/src/env.ts`, `apps/ardav/src/env.test.ts`, `apps/ardav/src/instrumentation.ts`
- Create: `apps/ardav/src/app/layout.tsx`, `apps/ardav/src/app/page.tsx` (placeholder `<main>ARD</main>` — replaced in Task 7), `apps/ardav/src/app/globals.css` (`@import "tailwindcss";` only — filled in Task 7)
- Modify: `pnpm-lock.yaml` (via `pnpm install`)

**Interfaces:**
- Produces: `env: Env`, `parseEnv(raw: Record<string, string | undefined>): Env` with `Env = { AGE_VERIFICATION_REQUEST_URL: string; TMDB_API_KEY: string | undefined }`.

Mirror `apps/merchant` for every config file, minus everything database-related: no `better-sqlite3`, no `serverExternalPackages`, no edge `IgnorePlugin` (this app has no db boundary — keep only the `extensionAlias` hook), `transpilePackages: []` (or omit). `package.json` scripts: `dev`, `build`, `start`, `typecheck` (`tsc --noEmit`), `test` (`vitest run`) — **no** `migrate`/`seed`. Dependencies: `next`, `react`, `react-dom`, `zod` at the merchant's ranges, plus `hls.js`, `motion`, `lucide-react`, `clsx`, `tailwind-merge` at `../ardav/package.json`'s ranges. Dev dependencies as the merchant's minus drizzle/better-sqlite3/tsx. `vitest.config.ts` keeps the `@` alias and has `test.env: { AGE_VERIFICATION_REQUEST_URL: "https://silver-bullet.test/api/requests/age-verification" }`. `instrumentation.ts` is the merchant's first half only (edge early return + `import("./env.js")` in try/catch + `process.exit(1)`, log prefix `[ardav]`). `layout.tsx`: `<html lang="de">`, `<body>`, metadata title `Altersverifikation mit Online Banking (TEST)` (from `../ardav/index.html`), icon `/ard-favicon.png`.

`.env.example`:
```
# Endpoint the browser POSTs { requiredAge } to for a signed OpenID4VP request.
AGE_VERIFICATION_REQUEST_URL=https://silver-bullet-api.digitallabor.dev/api/requests/age-verification
# Optional. Without it browse shows the fallback list; search is live with guessed ratings.
TMDB_API_KEY=
```

- [ ] **Step 1: Write the failing test** `apps/ardav/src/env.test.ts`

```ts
import { describe, expect, it } from "vitest";
import { parseEnv } from "./env.js";

const SILVER_BULLET = "https://silver-bullet-api.digitallabor.dev/api/requests/age-verification";

describe("parseEnv", () => {
  it("defaults the age-verification endpoint to today's Silver Bullet URL", () => {
    expect(parseEnv({}).AGE_VERIFICATION_REQUEST_URL).toBe(SILVER_BULLET);
  });
  it("accepts an explicit endpoint", () => {
    expect(parseEnv({ AGE_VERIFICATION_REQUEST_URL: "https://x.test/av" }).AGE_VERIFICATION_REQUEST_URL).toBe("https://x.test/av");
  });
  it("rejects a malformed endpoint with a named error", () => {
    expect(() => parseEnv({ AGE_VERIFICATION_REQUEST_URL: "not a url" })).toThrow(/AGE_VERIFICATION_REQUEST_URL/);
  });
  it("treats a missing TMDB key as absent", () => {
    expect(parseEnv({}).TMDB_API_KEY).toBeUndefined();
  });
  it("treats an empty TMDB key as absent, so the .env.example line is harmless", () => {
    expect(parseEnv({ TMDB_API_KEY: "" }).TMDB_API_KEY).toBeUndefined();
  });
  it("keeps a TMDB key that is set", () => {
    expect(parseEnv({ TMDB_API_KEY: "abc" }).TMDB_API_KEY).toBe("abc");
  });
});
```

- [ ] **Step 2: `pnpm install` at the repo root, then run** `pnpm --filter @demo/ardav test` — Expected: FAIL, `./env.js` not found.
- [ ] **Step 3: Implement `apps/ardav/src/env.ts`** in the merchant's shape (`schema`, `Env`, `parseEnv` throwing `Invalid ardav environment configuration — <path>: <message>`, `export const env = parseEnv(process.env)`). `TMDB_API_KEY`: `z.preprocess(v => v === "" ? undefined : v, z.string().min(1).optional())`.
- [ ] **Step 4: Run** `pnpm --filter @demo/ardav test` — Expected: 6 passed.
- [ ] **Step 5: Run** `pnpm check` — Expected: green; five vitest projects; record the total (1334 + 6 = 1340 if the baseline holds — if not, measure both ends as AGENTS.md requires).
- [ ] **Step 6: Run** `pnpm --filter @demo/ardav dev`, wait for `Ready`, then `node -e "fetch('http://localhost:3002/').then(r=>console.log(r.status))"` — Expected: `200`. Stop the server.
- [ ] **Step 7: Commit** `apps/ardav/` and `pnpm-lock.yaml` — `feat(ardav): scaffold the ARD Videothek app on the shared stack`.

---

### Task 2: Title matching and the keyword age guess

**Files:**
- Create: `apps/ardav/src/lib/movie.ts`, `apps/ardav/src/lib/titles.ts`, `apps/ardav/src/lib/titles.test.ts`, `apps/ardav/src/lib/age-guess.ts`, `apps/ardav/src/lib/age-guess.test.ts`

**Interfaces:**
- Produces: `interface ArdMovie { id: string; title: string; imageUrl: string; ageRating: string; videoUrl?: string; websiteUrl?: string; duration?: string; description?: string }` (in `movie.ts`, the one shared type for server and client).
- Produces: `cleanTitleForSearch(title: string): string`, `normalizeForDedup(title: string): string`, `isTitleMatch(searchTitle: string, tmdbTitle: string, originalTitle?: string): boolean` — verbatim from `../ardav/supabase/functions/ard-mediathek/index.ts:19-103`.
- Produces: `guessAgeRating(title: string, topic: string): "6" | "12" | "16" | "18"` — verbatim from the `getAgeRating` closure at `index.ts:526-632`: same five keyword lists, same order (6 → 18 → 16 titles → 16 keywords → 12 → default `"12"`), same `` `${title} ${topic}`.toLowerCase() `` substring test.

- [ ] **Step 1: Write the failing tests**

```ts
// titles.test.ts
it("strips the '- Spielfilm, Land Jahr' suffix", () =>
  expect(cleanTitleForSearch("Der Untergang - Spielfilm, Deutschland 2004")).toBe("Der Untergang"));
it("strips accessibility markers", () =>
  expect(cleanTitleForSearch("Lola rennt (Audiodeskription)")).toBe("Lola rennt"));
it("strips a trailing year in parentheses", () =>
  expect(cleanTitleForSearch("Die Welle (2008)")).toBe("Die Welle"));
it("normalises variants of one title to the same dedup key", () =>
  expect(normalizeForDedup("Der Untergang (AD)")).toBe(normalizeForDedup("Der Untergang")));
it("matches identical titles", () => expect(isTitleMatch("Der Untergang", "Der Untergang")).toBe(true));
it("matches via the original title", () => expect(isTitleMatch("Lola rennt", "Run Lola Run", "Lola rennt")).toBe(true));
it("rejects an unrelated title", () => expect(isTitleMatch("Tatort", "Pippi Langstrumpf")).toBe(false));

// age-guess.test.ts
it("rates family content 6", () => expect(guessAgeRating("Pippi Langstrumpf", "Film")).toBe("6"));
it("checks family keywords FIRST, so a children's Tatort is 6", () =>
  expect(guessAgeRating("Tatort für Kinder", "")).toBe("6"));
it("rates horror 18", () => expect(guessAgeRating("Hostel", "")).toBe("18"));
it("rates a known FSK 16 title 16", () => expect(guessAgeRating("Old Henry", "Western")).toBe("16"));
it("rates crime keywords 16", () => expect(guessAgeRating("Tatort: Mord", "")).toBe("16"));
it("rates drama 12", () => expect(guessAgeRating("Ein Drama", "")).toBe("12"));
it("defaults to 12", () => expect(guessAgeRating("Zugvögel", "")).toBe("12"));
```

- [ ] **Step 2: Run** `pnpm --filter @demo/ardav test` — Expected: FAIL, modules not found.
- [ ] **Step 3: Implement** the three files as the Interfaces block says. Copy the keyword arrays byte-for-byte; only add types and `noUncheckedIndexedAccess` guards (e.g. `searchWords[0]` in `isTitleMatch`).
- [ ] **Step 4: Run** `pnpm --filter @demo/ardav test` — Expected: all pass. If a guess assertion fails, the fixture hit an unexpected substring keyword — fix the **fixture**, never the lists.
- [ ] **Step 5: Commit** — `feat(ardav): port title matching and the keyword age guess`.

---

### Task 3: TMDB lookup

**Files:**
- Create: `apps/ardav/src/lib/tmdb.ts`, `apps/ardav/src/lib/tmdb.test.ts`

**Interfaces:**
- Consumes: `cleanTitleForSearch`, `isTitleMatch` (Task 2).
- Produces: `interface TmdbResult { posterUrl: string; certification: string }`, `pickCertification(releaseDates: unknown): string`, `fetchTmdbData(title: string, apiKey: string): Promise<TmdbResult>`.

Port `fetchTmdbCertification` and `fetchTmdbData` (`index.ts:105-234`) verbatim, with the certification-choosing part extracted as `pickCertification(json)` (DE first non-empty `certification`; else US mapped through `{ G: "0", PG: "6", "PG-13": "12", R: "16", "NC-17": "18" }`; else `""`). Keep the `console.log` lines out (they were debugging); keep every `try/catch` → empty-result path.

- [ ] **Step 1: Write the failing tests** (stub `fetch` with `vi.stubGlobal("fetch", vi.fn(...))`, routing on the URL path; `afterEach(vi.unstubAllGlobals)`)

```ts
const de = (c: string) => ({ results: [{ iso_3166_1: "DE", release_dates: [{ certification: "" }, { certification: c }] }] });
const us = (c: string) => ({ results: [{ iso_3166_1: "US", release_dates: [{ certification: c }] }] });

it("prefers the first non-empty German certification", () => expect(pickCertification(de("16"))).toBe("16"));
it("maps a US R to FSK 16", () => expect(pickCertification(us("R"))).toBe("16"));
it("maps a US PG-13 to FSK 12", () => expect(pickCertification(us("PG-13"))).toBe("12"));
it("ignores an unmapped US rating", () => expect(pickCertification(us("TV-MA"))).toBe(""));
it("answers empty for no results", () => expect(pickCertification({})).toBe(""));

it("returns the matched movie's w500 poster and its certification", async () => {
  // search/movie → [{ id: 7, title: "Der Untergang", original_title: "Der Untergang", poster_path: "/p.jpg" }]
  // movie/7/release_dates → de("16")
  await expect(fetchTmdbData("Der Untergang - Spielfilm, Deutschland 2004", "k"))
    .resolves.toEqual({ posterUrl: "https://image.tmdb.org/t/p/w500/p.jpg", certification: "16" });
});
it("falls back to a TV match with no certification", async () => {
  // search/movie → { results: [] }; search/tv → [{ name: "Tatort", original_name: "Tatort", poster_path: "/t.jpg" }]
  await expect(fetchTmdbData("Tatort", "k"))
    .resolves.toEqual({ posterUrl: "https://image.tmdb.org/t/p/w500/t.jpg", certification: "" });
});
it("answers empty when TMDB is rate-limited", async () => {
  // every call → new Response("", { status: 429 })
  await expect(fetchTmdbData("Tatort", "k")).resolves.toEqual({ posterUrl: "", certification: "" });
});
it("answers empty when fetch throws", async () => {
  // fetch rejects
  await expect(fetchTmdbData("Tatort", "k")).resolves.toEqual({ posterUrl: "", certification: "" });
});
it("sends the key and the cleaned, encoded title", async () => {
  // assert the first call's URL contains "search/movie?query=Der%20Untergang" and "api_key=k" and "language=de-DE"
});
```

- [ ] **Step 2: Run** — Expected: FAIL, module not found.
- [ ] **Step 3: Implement** `tmdb.ts` as above.
- [ ] **Step 4: Run** — Expected: all pass.
- [ ] **Step 5: Commit** — `feat(ardav): port the TMDB poster and certification lookup`.

---

### Task 4: MediathekViewWeb queries and normalisation

**Files:**
- Create: `apps/ardav/src/lib/mediathek.ts`, `apps/ardav/src/lib/mediathek.test.ts`

**Interfaces:**
- Consumes: `cleanTitleForSearch`, `normalizeForDedup` (Task 2), `guessAgeRating` (Task 2), `ArdMovie` (Task 2).
- Produces: `type CatalogueEntry = Omit<ArdMovie, "imageUrl">`; `mediathekQueries(search: string): object[]`; `fetchMediathekResults(queries: object[]): Promise<unknown[]>`; `toCatalogueEntries(results: unknown[]): CatalogueEntry[]`.

`mediathekQueries` returns the two search bodies (`index.ts:253-278`) when `search` is non-empty, else the browse bodies (`index.ts:279-496`), **copied verbatim**. `fetchMediathekResults` POSTs each body to `https://mediathekviewweb.de/api/query` with `Content-Type: text/plain`, sequentially, appending `data.result.results`, and swallows each query's error or non-2xx exactly as `index.ts:500-519` does. `toCatalogueEntries` is `index.ts:634-702`: skip `duration && duration < 1800`, skip the nine series patterns, dedup by `normalizeForDedup`, `ageRating = guessAgeRating(title, topic)`, video URL order `url_video_hd → url_video → url_video_low → url_video_small → ""`, `websiteUrl = url_website || ""`, `id = item.id || \`movie-${entries.length}\``, `title = cleaned || topic || "Unbekannter Film"`, `duration = \`${Math.floor(d / 60)} Min.\``, `description = item.description || topic`, stop at 150.

- [ ] **Step 1: Write the failing tests**

```ts
const item = { id: "x1", title: "Der Untergang - Spielfilm, Deutschland 2004", topic: "Spielfilm",
  duration: 9300, url_video_hd: "hd.mp4", url_video: "sd.mp4", url_website: "https://ard.test/x1", description: "Bunker" };

it("maps one result to an entry", () => expect(toCatalogueEntries([item])).toEqual([{
  id: "x1", title: "Der Untergang", ageRating: guessAgeRating(item.title, item.topic),
  videoUrl: "hd.mp4", websiteUrl: "https://ard.test/x1", duration: "155 Min.", description: "Bunker" }]));
it("drops anything shorter than 30 minutes", () => expect(toCatalogueEntries([{ ...item, duration: 1799 }])).toEqual([]));
it("keeps an item with no duration", () => expect(toCatalogueEntries([{ ...item, duration: undefined }])[0]?.duration).toBeUndefined());
it("drops series episodes", () => expect(toCatalogueEntries([{ ...item, title: "Babylon Berlin Staffel 2" }])).toEqual([]));
it("drops a duplicate of an earlier title", () =>
  expect(toCatalogueEntries([item, { ...item, id: "x2", title: "Der Untergang (AD)" }])).toHaveLength(1));
it("falls back to the topic, then a placeholder title", () => {
  expect(toCatalogueEntries([{ ...item, title: "", topic: "Doku" }])[0]?.title).toBe("Doku");
  expect(toCatalogueEntries([{ ...item, title: "", topic: "" }])[0]?.title).toBe("Unbekannter Film");
});
it("caps the list at 150", () => expect(toCatalogueEntries(
  Array.from({ length: 200 }, (_, i) => ({ ...item, id: `i${i}`, title: `Film Nummer ${"x".repeat(i + 1)}` }))).toHaveLength(150));
it("uses the two search bodies for a search, carrying the term", () => {
  const qs = mediathekQueries("Mädchen & Co");
  expect(qs).toHaveLength(2);
  expect(JSON.stringify(qs)).toContain("Mädchen & Co");
});
it("swallows a failed query and keeps the others' results", async () => {
  // stub fetch: first call rejects, second resolves { result: { results: [item] } }
  await expect(fetchMediathekResults([{}, {}])).resolves.toEqual([item]);
});
```

- [ ] **Step 2: Run** — Expected: FAIL.
- [ ] **Step 3: Implement** `mediathek.ts`.
- [ ] **Step 4: Run** — Expected: all pass. If the dedup fixture in "caps the list" collapses (normalised keys equal), change the fixture, not the code.
- [ ] **Step 5: Commit** — `feat(ardav): port the MediathekViewWeb queries and normalisation`.

---

### Task 5: Catalogue assembly and `GET /api/movies`

**Files:**
- Create: `apps/ardav/src/lib/catalogue.ts`, `apps/ardav/src/lib/catalogue.test.ts`
- Create: `apps/ardav/src/app/api/movies/route.ts`, `apps/ardav/src/app/api/movies/route.test.ts`
- Create: `apps/ardav/public/kein-bild.svg`

**Interfaces:**
- Consumes: Tasks 2–4.
- Produces: `NO_POSTER_IMAGE = "/kein-bild.svg"`; `SERVER_FALLBACK_MOVIES: ArdMovie[]` (the 12 entries at `index.ts:766-779`, verbatim); `assembleCatalogue(entries: CatalogueEntry[], tmdb: Map<string, TmdbResult>, isSearch: boolean): ArdMovie[]`; `loadCatalogue(search: string, tmdbApiKey: string | undefined): Promise<{ movies: ArdMovie[]; fallback?: true }>`.
- Produces: `GET /api/movies?search=<term>` → `200 { movies: ArdMovie[], fallback?: true }`.

`assembleCatalogue` is `index.ts:725-754` with the two spec changes: `ageRating = tmdb?.certification || entry.ageRating`, and search-mode `imageUrl = posterUrl || NO_POSTER_IMAGE`. `loadCatalogue` trims `search`, runs Task 4, then — only if a key is set — `fetchTmdbData` in batches of 5 (`Promise.all` per batch, sequential batches), then assembles; any throw returns `{ movies: SERVER_FALLBACK_MOVIES, fallback: true }`. The route reads `search` from `new URL(request.url).searchParams` and `env.TMDB_API_KEY`, and answers `NextResponse.json(await loadCatalogue(...))`. `kein-bild.svg`: 500×750, fill `#1a1a2e`, centred white text `Kein Bild` (sans-serif).

- [ ] **Step 1: Write the failing tests**

```ts
// catalogue.test.ts
const entry = { id: "a", title: "Tatort: Mord", ageRating: "16", description: "Krimi" };
const tmdb = (posterUrl: string, certification: string) => new Map([["a", { posterUrl, certification }]]);

it("prefers TMDB's certification", () => expect(assembleCatalogue([entry], tmdb("/p", "12"), false)[0]?.ageRating).toBe("12"));
it("falls back to the keyword guess, not a flat 12", () =>
  expect(assembleCatalogue([entry], tmdb("/p", ""), false)[0]?.ageRating).toBe("16"));
it("browse drops a title with no poster", () => expect(assembleCatalogue([entry], new Map(), false)).toEqual([]));
it("search keeps it, with the bundled Kein-Bild image", () =>
  expect(assembleCatalogue([entry], new Map(), true)[0]).toMatchObject({ imageUrl: "/kein-bild.svg", ageRating: "16" }));
it("calls no TMDB endpoint without a key", async () => {
  // stub fetch: mediathekviewweb → { result: { results: [item] } } (item as in Task 4)
  await loadCatalogue("Untergang", undefined);
  expect(vi.mocked(fetch).mock.calls.every(([u]) => String(u).startsWith("https://mediathekviewweb.de/"))).toBe(true);
});
it("browse without a key is empty, so the client shows its fallback", async () =>
  expect((await loadCatalogue("", undefined)).movies).toEqual([]));

// route.test.ts (import { GET } from "./route.js"; stub fetch)
it("answers 200 with exactly a movies member", async () => {
  const res = await GET(new Request("http://localhost/api/movies?search=Untergang"));
  expect(res.status).toBe(200);
  expect(Object.keys(await res.json())).toEqual(["movies"]);
});
it("passes the trimmed search through to the query body", async () => {
  await GET(new Request("http://localhost/api/movies?search=%20M%C3%A4dchen%20%26%20Co%20"));
  expect(String(vi.mocked(fetch).mock.calls[0]?.[1]?.body)).toContain('"query":"Mädchen & Co"');
});
it("treats a whitespace-only search as browse", async () => {
  await GET(new Request("http://localhost/api/movies?search=%20%20"));
  expect(vi.mocked(fetch).mock.calls.length).toBe(mediathekQueries("").length);
});
```

- [ ] **Step 2: Run** — Expected: FAIL.
- [ ] **Step 3: Implement** `catalogue.ts`, `route.ts`, `kein-bild.svg`.
- [ ] **Step 4: Run** `pnpm --filter @demo/ardav test` and `pnpm --filter @demo/ardav typecheck` — Expected: green.
- [ ] **Step 5: Real-service check.** `pnpm --filter @demo/ardav dev`, then `node -e "fetch('http://localhost:3002/api/movies?search=Tatort').then(r=>r.json()).then(j=>console.log(j.movies.length, [...new Set(j.movies.map(m=>m.ageRating))]))"` — Expected: a non-zero count and the spread of ratings. Record both in the commit body. If mediathekviewweb.de is unreachable from this container (proxy), record that and continue — do not stub around it.
- [ ] **Step 6: Commit** — `feat(ardav): serve the live catalogue from GET /api/movies`.

---

### Task 6: Client-side decisions

**Files:**
- Create: `apps/ardav/src/lib/client-catalogue.ts`, `apps/ardav/src/lib/client-catalogue.test.ts`
- Create: `apps/ardav/src/lib/age.ts`, `apps/ardav/src/lib/age.test.ts`
- Create: `apps/ardav/src/lib/age-verification-error.ts`, `apps/ardav/src/lib/age-verification-error.test.ts`

**Interfaces:**
- Produces: `CLIENT_FALLBACK_MOVIES: ArdMovie[]` (the 16 entries at `../ardav/src/hooks/useArdMovies.ts:16-33`, verbatim); `moviesUrl(search: string): string`; `nextMovies(fetched: ArdMovie[] | null, cached: ArdMovie[] | undefined): ArdMovie[] | undefined`.
- Produces: `AGE_FILTERS` (the six `{label, value}` pairs from `HomeScreen.tsx:13-20`); `matchesAgeFilter(ageRating: string, filter: string): boolean`; `requiresAgeVerification(ageRating: string): boolean`.
- Produces: `DC_NOT_SUPPORTED = "DC_NOT_SUPPORTED"`; `describeAgeVerificationError(err: unknown): string`.

`nextMovies` encodes `useArdMovies.ts:76-99`: non-empty `fetched` → `fetched`; otherwise `cached ? undefined : CLIENT_FALLBACK_MOVIES` (`undefined` = keep what is on screen). `moviesUrl("") = "/api/movies"`, otherwise `/api/movies?search=<encodeURIComponent(trimmed)>`. `describeAgeVerificationError` is `AgeVerificationDrawer.tsx:89-112`; its exact copy:

```ts
const detail = `[${name}] ${message}${code ? `\nCode: ${code}` : ""}${stack ? `\nStack: ${stack}` : ""}`;
// name ?? "Unknown", message ?? "Kein Detail verfügbar", code ?? "", stack ?? ""
// message === DC_NOT_SUPPORTED:
`Ihr Browser unterstützt die Digital Credentials API nicht. Bitte verwenden Sie Chrome 141+ auf einem kompatiblen Gerät.\n\nDetails: ${detail}`
// name === "NotAllowedError" || message includes "cancel" || (name === "NetworkError" && message includes "Error retrieving a token"):
`Die Altersverifikation wurde abgebrochen oder das Wallet hat die Anfrage abgelehnt.\n\nDetails: ${detail}`
// otherwise:
`Ein Fehler ist aufgetreten.\n\nDetails: ${detail}`
```

- [ ] **Step 1: Write the failing tests**

```ts
// client-catalogue.test.ts
const m = (id: string) => ({ id, title: id, imageUrl: "", ageRating: "12" });
it("shows fetched movies", () => expect(nextMovies([m("a")], undefined)).toEqual([m("a")]));
it("shows the fallback when the first fetch fails", () => expect(nextMovies(null, undefined)).toBe(CLIENT_FALLBACK_MOVIES));
it("shows the fallback when the first fetch is empty", () => expect(nextMovies([], undefined)).toBe(CLIENT_FALLBACK_MOVIES));
it("keeps what is on screen when a refetch fails", () => expect(nextMovies(null, [m("a")])).toBeUndefined());
it("the fallback reaches the age check", () =>
  expect(CLIENT_FALLBACK_MOVIES.filter(x => requiresAgeVerification(x.ageRating))).toHaveLength(6));
it("builds the browse URL", () => expect(moviesUrl("  ")).toBe("/api/movies"));
it("encodes the search term", () => expect(moviesUrl("Mädchen & Co")).toBe("/api/movies?search=M%C3%A4dchen%20%26%20Co"));

// age.test.ts
it("gates 16", () => expect(requiresAgeVerification("16")).toBe(true));
it("gates 18", () => expect(requiresAgeVerification("18")).toBe(true));
it("does not gate 12", () => expect(requiresAgeVerification("12")).toBe(false));
it("does not gate an unparseable rating", () => expect(requiresAgeVerification("")).toBe(false));
it("'all' matches everything", () => expect(matchesAgeFilter("16", "all")).toBe(true));
it("a chip matches its own rating only", () => {
  expect(matchesAgeFilter("16", "16")).toBe(true);
  expect(matchesAgeFilter("16", "12")).toBe(false);
  expect(matchesAgeFilter("0", "0")).toBe(true);
});

// age-verification-error.test.ts
it("explains a browser without the DC API", () =>
  expect(describeAgeVerificationError(new Error(DC_NOT_SUPPORTED))).toMatch(/^Ihr Browser unterstützt die Digital Credentials API nicht\./));
it("treats NotAllowedError as a cancel", () =>
  expect(describeAgeVerificationError(new DOMException("x", "NotAllowedError"))).toMatch(/^Die Altersverifikation wurde abgebrochen/));
it("treats Chrome's token NetworkError as a cancel", () =>
  expect(describeAgeVerificationError(new DOMException("Error retrieving a token.", "NetworkError"))).toMatch(/^Die Altersverifikation wurde abgebrochen/));
it("falls through to the generic copy", () =>
  expect(describeAgeVerificationError(new TypeError("boom"))).toMatch(/^Ein Fehler ist aufgetreten\.\n\nDetails: \[TypeError\] boom/));
it("survives a non-Error throw", () =>
  expect(describeAgeVerificationError("x")).toMatch(/\[Unknown\] Kein Detail verfügbar/));
```

- [ ] **Step 2: Run** — Expected: FAIL.
- [ ] **Step 3: Implement** the three modules.
- [ ] **Step 4: Run** — Expected: all pass.
- [ ] **Step 5: Commit** — `feat(ardav): port the catalogue fallback, age gate and error copy as tested decisions`.

---

### Task 7: Port the screens and styling, then verify in a browser

**Files:**
- Create: `apps/ardav/src/app/globals.css` (replace), `apps/ardav/src/app/page.tsx` (replace), `apps/ardav/src/app/not-found.tsx`
- Create: `apps/ardav/src/components/ArdApp.tsx` (`"use client"`; the state machine from `../ardav/src/pages/Index.tsx`), `apps/ardav/src/components/ARDMediathekApp.tsx`
- Create: `apps/ardav/src/components/ard/{ARDHeader,HomeScreen,MovieCard,DetailScreen,PlayingScreen,AgeVerificationDrawer,AgeVerifiedDrawer,AgeVerificationFailedScreen}.tsx`, `apps/ardav/src/components/ui/{BottomSheet,skeleton}.tsx`, `apps/ardav/src/lib/utils.ts` (`cn`), `apps/ardav/src/hooks/useArdMovies.ts`
- Copy: `../ardav/src/assets/ard-header-img.jpg`, `../ardav/src/assets/movie-placeholder.jpg`, `../ardav/public/ard-favicon.png` → `apps/ardav/public/`
- Modify (only if Chrome is not at the macOS path): `tools/cdp/cdp.mjs` — `const CHROME = process.env.CHROME_PATH ?? "<existing path>"`

**Interfaces:**
- Consumes: everything in Tasks 2–6; `env.AGE_VERIFICATION_REQUEST_URL` (Task 1).
- Produces: `page.tsx` (server component) renders `<ArdApp ageVerificationUrl={env.AGE_VERIFICATION_REQUEST_URL} />`; the prop is passed down `ArdApp → ARDMediathekApp → DetailScreen → AgeVerificationDrawer`, which POSTs to it instead of the hard-coded URL.

Port each `.tsx` file **byte-for-byte**, changing only:
- `"use client"` at the top of every component and hook that uses state, effects or browser APIs.
- `@/assets/x.jpg` imports → string paths `"/x.jpg"` (Next's static imports return objects, not strings).
- `useArdMovies` makes **one** `fetch(moviesUrl(search))` (no Supabase, no `invoke`), parses `{ movies }`, applies `nextMovies` (`null` on throw/non-2xx), keeps the module-level cache `Map`, and drops the dead category filter and the `console.log`s. It returns `{ allMovies, loading }`.
- `HomeScreen` uses `AGE_FILTERS` and `matchesAgeFilter`; `DetailScreen` uses `requiresAgeVerification` for both of its `>= 16` checks; `AgeVerificationDrawer` uses `DC_NOT_SUPPORTED`/`describeAgeVerificationError` and keeps its `console.error` lines (they are the demo's diagnostic output). **Keep the `await fetch` before `navigator.credentials.get` exactly as today** — the spec defers that.
- Types: `import type`, index guards, and `any` → `unknown` + narrowing where `tsc` demands it.

`globals.css` for Tailwind 4: `@import "tailwindcss";`, the `:root` variable block from `../ardav/src/index.css` verbatim, an `@theme inline` block mapping every colour in `../ardav/tailwind.config.ts` (`--color-primary: hsl(var(--primary))`, `--color-primary-foreground: …`, …, `movie-card`, `movie-overlay`, `age-badge`, `wallet-*`, `ard-red`) and its `borderRadius` (`--radius-lg: var(--radius)`, `--radius-md: calc(var(--radius) - 2px)`, `--radius-sm: calc(var(--radius) - 4px)`, `--radius-4xl: 2rem`), then the base layer (`* { border-color: hsl(var(--border)) }`, body background/foreground) plus `button { cursor: pointer }` (Tailwind 4 dropped it). Apply the Tailwind 3→4 utility renames to ported class strings: `shadow-sm→shadow-xs`, `shadow→shadow-sm`, `rounded→rounded-sm`, `rounded-sm→rounded-xs`, `outline-none→outline-hidden`, `ring→ring-3`, `blur→blur-sm` (grep each). Port no keyframes — none are used by the ported screens (`animate-spin`/`animate-pulse` are built in); confirm with a grep for `animate-` in the ported files. `scrollbar-hide` and `text-middle` were undefined in the old app too — leave them as no-ops.

- [ ] **Step 1: Port files, assets and CSS** as above.
- [ ] **Step 2: Run** `pnpm check` and `pnpm build` — Expected: both green for all three apps.
- [ ] **Step 3: Locate Chrome.** If neither the macOS path nor `CHROME_PATH` resolves to a Chrome/Chromium binary, **stop and ask the user** how to run the browser checks (e.g. on their host); do not install anything.
- [ ] **Step 4: Browser verification** with a scratch script in the session scratchpad using `tools/cdp/cdp.mjs`, against `pnpm --filter @demo/ardav dev` with **no** `TMDB_API_KEY`. Assert and record:
  - home renders the header image, the six chips and a non-empty grid (expected: the 16-title fallback list);
  - the `FSK 16` chip leaves exactly the 16-rated cards;
  - typing `Tatort` produces live results after the debounce, with `/kein-bild.svg` posters; record the rating spread;
  - clicking a 16-rated card opens the detail screen with the red warning box;
  - **Abspielen** opens the "Altersnachweis" sheet; **Alter nachweisen** ends on the failed sheet (expected locally — record the exact message shown);
  - a 12-rated card's **Abspielen** opens the player screen.
- [ ] **Step 5: Side-by-side comparison.** Screenshot home, detail and the age-check sheet of the port. For the old app, copy `../ardav` (excluding `node_modules`) into the session scratchpad and run it there with `npm ci && npx vite --port 8080`; if that is not possible (blocked file, no network), ask the user for screenshots instead. List every visible difference in the commit body.
- [ ] **Step 6: Commit** `apps/ardav/` (and `tools/cdp/cdp.mjs` if changed) — `feat(ardav): port the Videothek screens`, with the verification results and the listed differences.

---

### Task 8: Documentation and the measured count

**Files:**
- Create: `apps/ardav/AGENTS.md`
- Modify: `AGENTS.md` (root), `README.md`

- [ ] **Step 1: Measure.** Run `pnpm check`; record the per-project counts and the total.
- [ ] **Step 2: Write `apps/ardav/AGENTS.md`** in the style of the other two app files: what the app is; where the catalogue comes from (MediathekViewWeb + optional TMDB, both fallback lists, the poster rule, the revived guess and why); the env table; the Silver Bullet dependency and that it **accepts any wallet answer**; that the wallet step cannot succeed locally (expected-origins); the `await fetch` before `navigator.credentials.get` (transient-activation hazard, deliberately kept); `/kein-bild.svg` replacing `via.placeholder.com`; and what the foundry session must change (replace Silver Bullet with `@demo/foundry-client`, verify the answer server-side, pick the s-you age credential).
- [ ] **Step 3: Update root `AGENTS.md`:** "What this is" (home for all s-you wallet showcases; the payment flow is one of them; `apps/ardav` is the third), the Layout block, the Commands section (ardav has no migrate/seed), the baseline paragraph (new total, measured, with the per-file split reconciled against the run), "ONE image containing BOTH apps" stays true and gains a line saying ardav is not in it yet, and a short ardav paragraph under **Known-unverifiable** (Silver Bullet leg unverified locally; no wallet answer verified).
- [ ] **Step 4: Update `README.md`:** add `apps/ardav` to the app list, port 3002 in the `pnpm dev` line, an env table for ardav, and a note that it is not in the container image yet.
- [ ] **Step 5: Run** `pnpm check` once more — Expected: green, same count as Step 1.
- [ ] **Step 6: Commit** — `docs: add apps/ardav to the repo's documentation`.
