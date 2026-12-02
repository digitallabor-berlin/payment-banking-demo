# Moving the ARD Videothek demo into this repo — design

Date: 2026-12-02. Status: approved 2026-12-02.

## Intent

`payment-banking-demo` becomes the **single home for every s-you wallet
showcase**. The ARD Videothek age-verification demo currently lives on its own
in `../ardav`, built on a different stack. It moves in as a third app,
`apps/ardav`, beside `apps/bank` and `apps/merchant`.

The reason is maintenance, not features: when foundry or its client changes,
that change should land in **one place** (`packages/foundry-client`) rather
than in three or more codebases. This move is the precondition for that; it
does not yet connect ardav to foundry.

## What the demo is

A viewer opens an ARD-Mediathek-style catalogue of films and series, browses,
filters by age (chips: Alle / FSK 0–18) or searches, and picks a title. Every
title carries an age rating. For a title rated **16 or higher**
(`parseInt(ageRating) >= 16` in `DetailScreen.tsx`), the app asks the viewer to
prove their age with their wallet before playing it; the title's own rating is
sent as `requiredAge`, so a 16-rated title asks Silver Bullet for 16. Success shows a
"verified" sheet and plays the film; failure shows a "failed" sheet with the
reason. The UI is German.

## Current state of `../ardav` (measured 2026-12-02)

- A Lovable-generated **Vite + React 18 single-page app** with react-router
  (one real route, `/`, plus a 404), shadcn/ui, Tailwind 3, npm and bun
  lockfiles, no tests, and not a git repository.
- The UI is a screen state machine in `src/components/ARDMediathekApp.tsx` and
  `src/components/ard/*` (header, home, movie card, detail, playing, and three
  age-verification sheets), plus `src/components/ui/BottomSheet.tsx`
  (`motion/react`) and `src/components/ui/skeleton.tsx`. About 50 other
  vendored shadcn components are **unused** by those screens.
- Libraries the screens actually use: `react`, `hls.js` (video playback),
  `motion`, `lucide-react`, `clsx`, `tailwind-merge`. Images live in
  `src/assets/` and `public/`. No custom web fonts.
- Backend is **Supabase**: three Deno edge functions and a browser-side
  Supabase client.
  - `ard-mediathek` — **the film catalogue.** Queries `mediathekviewweb.de`
    live (several browse queries, or title/topic queries for a search),
    filters by minimum duration, de-duplicates, then looks up a TMDB poster
    and German certification per title when `TMDB_API_KEY` is set. The
    **rating a viewer sees is `tmdb certification || "12"`** (line 735). A
    keyword heuristic `getAgeRating` is computed but its result is
    overwritten — dead code. In **browse** mode only titles with a TMDB
    poster are returned; in **search** mode every title is returned, with a
    `via.placeholder.com` image when there is no poster.
    Consequence, **verified by reading the code**: without a TMDB key, browse
    returns an empty list (so the browser shows its fallback list) and every
    search result reads FSK 12 (so the age check can never fire).
  - Two fallback lists: a server one in the function (TMDB poster URLs; only
    returned if the whole handler throws, which per-query error swallowing
    makes nearly unreachable) and a client one in `src/hooks/useArdMovies.ts`
    (no images; shown when the call fails or returns nothing — the one viewers
    actually see). The client list has six 16-rated titles, so the age check
    is reachable from it.
  - The hook calls the function **twice** (a `supabase.functions.invoke`
    whose result is discarded, then a plain `fetch`). It also contains a
    keyword **category** filter (Krimi & Thriller / Komödie / Drama) that is
    dead: `HomeScreen` always passes `undefined` as the category. The filter
    viewers see is the age-chip row in `HomeScreen`.
  - `dc-verify-request` / `dc-verify-response` — a home-built OpenID4VP
    verifier with its own signing key. **Dead code: nothing calls them.**
- **The age check as it runs today** (`AgeVerificationDrawer.tsx`): the
  browser POSTs `{ requiredAge }` to the **Silver Bullet API**
  (`https://silver-bullet-api.digitallabor.dev/api/requests/age-verification`),
  takes `authorizationRequestObject` from the reply, and calls
  `navigator.credentials.get` with protocol `openid4vp-v1-signed`. It requests
  an mdoc `eu.europa.ec.av.1` credential (with a zero-knowledge variant) and
  **accepts any wallet answer without verifying it**.

## Goals

1. `apps/ardav` exists as a workspace app on **the same stack as the other
   two**: Next.js 15 (App Router), React 19, TypeScript strict
   (`noUnusedLocals`/`noUnusedParameters`), Tailwind 4 via
   `@tailwindcss/postcss`, vitest with `environment: "node"`, pnpm.
   Package name `@demo/ardav`, dev port **3002**.
2. **Faithful port.** The app looks and feels the same as the old one — same
   screens, same flow, same German copy, same ARD styling, same bottom-sheet
   animations and video player. Minor visual differences are acceptable; the
   instruction is "as faithful as possible".
3. **The live catalogue stays.** The `ard-mediathek` edge function becomes a
   Next.js route handler in `apps/ardav` with the same mediathekviewweb.de
   queries, the same optional TMDB lookup, and both fallback lists behaving
   as today. The browser calls it **once**. **One deliberate behaviour
   change** (user, 2026-12-02: "bring back the guessing"): the rating rule
   becomes `TMDB certification || keyword guess`, so the dead `getAgeRating`
   heuristic is revived as the fallback instead of the flat `"12"`. See the
   poster-rule bullet under *My calls* for what a viewer sees with no TMDB
   key. The age gate stays at **≥ 16**, with the title's rating sent as
   `requiredAge`.
4. **The age check keeps today's behaviour**: Silver Bullet for the signed
   request, DC API in the browser, no server-side verification. It is replaced
   in a later session, not here.
5. `pnpm dev`, `pnpm check` and `pnpm build` from the repo root include ardav.
   `pnpm check` gains ardav as a **fifth vitest project**.
6. **Documentation** is updated so a newcomer and an agent both see three apps.

## Non-goals (this session)

- Connecting ardav to foundry or `@demo/foundry-client`, changing the
  credential type, or adding verification of the wallet's answer. That is the
  next session's work, and it is the reason for the move.
- Deployment: no change to the root `Dockerfile`, `docker-entrypoint.sh`, or
  any Kubernetes manifest. ardav is **not** in the image yet; the docs say so.
  (The Dockerfile builds per package with `--filter`, so adding the app does
  not break the image build.)
- Getting the wallet step to succeed locally (see Constraints).
- Redesigning anything, improving the age heuristics, or translating the UI.
- Changing or deleting `../ardav`. It stays as it is, as the reference.

## Anti-goals

- An app that "works" but no longer looks or feels like the ARD demo.
- Carrying the Supabase dependency, the dead verifier, or the unused shadcn
  components into this repo.
- A hard-coded Silver Bullet URL or TMDB key in source (this repo's rule: no
  hard-coded URLs or secrets; everything through zod-validated env).

## Constraints

- **Repo rules in `AGENTS.md` apply.** In particular: decisions in `.ts`,
  rendering in `.tsx` (no vitest project matches `.tsx`); `./foo.js` import
  specifiers plus the `extensionAlias` webpack hook in `next.config.ts`; never
  `--turbopack`; `pnpm`, never `npm`; TDD for logic; verify in a real browser
  with `tools/cdp`; `pnpm check` green before claiming done.
- **ardav has no database and no foundry access**, so it needs no
  `instrumentation.ts` db boundary, no migrations and no seed script.
  `pnpm migrate`/`pnpm seed` simply skip it.
- **Env:** `SILVER_BULLET_URL` (or the full age-verification endpoint —
  builder's call on naming) has a default of today's URL, so a fresh checkout
  runs without an `.env.local`; `TMDB_API_KEY` is **optional** — with no key
  browse shows the fallback list and search shows live titles rated by
  keyword guess; with a key, browse is live and ratings come from TMDB
  first. Validated by an `env.ts` like the other apps',
  with a `test.env` block in `vitest.config.ts`. Because no variable is
  required, the Dockerfile's build-stage `ENV` block needs no edit.
- **The browser still calls Silver Bullet directly**, as today — the DC API
  call must follow the click without an `await` that consumes transient
  activation (see AGENTS.md, DC API). The old code already awaits a fetch
  before `navigator.credentials.get`; preserve today's behaviour rather than
  fix it in this session, and record the hazard in `apps/ardav/AGENTS.md`.
  The Silver Bullet URL therefore reaches the client — expose it to the
  client deliberately (e.g. passed from a server component as a prop, the way
  the other apps pass DC API payloads), not via a `NEXT_PUBLIC_` literal
  sprinkled through components.
- **The wallet step will not succeed locally, and that is accepted.**
  Silver Bullet's signed request names the origins it may be used from, and
  `localhost:3002` is almost certainly not among them; the expected local
  outcome is the "failed" sheet. Record this under Known-unverifiable rather
  than work around it.
- Tailwind 3 → 4: the old `tailwind.config.ts` theme (HSL CSS variables,
  `ard-red`, `movie-card`, `age-badge`, `wallet-*`, radius, keyframes) is
  re-expressed in a `@theme` block in `globals.css`. Mind the AGENTS.md rule
  that a `next/font` variable must not share a name with a `@theme` token (not
  expected to bite — ardav uses no web fonts).
- Design tokens stay **per app**, as everywhere in this repo. ardav does not
  share styles with bank or merchant.

## Decisions made in conversation

- Move ardav into this repo as a third app and align its stack (user).
- This session: move + documentation only; foundry/credential work later
  (user).
- Keep the live film catalogue rather than a curated list (user).
- Local testing only for now; deployment later (user).
- Look and feel as faithful as possible; minor differences acceptable (user).
- When TMDB gives no rating, use the keyword guess rather than a flat FSK 12
  (user) — the one intended behaviour change in the catalogue.
- Age gate stays at `>= 16` as today; the title's rating is sent as
  `requiredAge` (follows from "faithful").

## My calls (flagged for review)

- App directory `apps/ardav`, package `@demo/ardav`, port 3002.
- Drop Supabase, the two dead `dc-verify-*` functions, react-router (one
  route becomes `app/page.tsx`; the 404 becomes Next's `not-found`),
  `@tanstack/react-query`, the toasters, and every unused shadcn component.
- Silver Bullet URL moves into env with today's value as default; TMDB key is
  optional.
- The keyword **category** filter (never called with a category) is dead
  code and is **not** ported.
- **The poster rule is unchanged (user, 2026-12-02: "copy the exact
  behaviour as before if no key is found or the request fails").** Browse
  returns only titles with a TMDB poster; search returns every title. With
  no key, or when a title's TMDB request fails, that title has no poster —
  so locally without a key **browse shows the client fallback list** and
  **search shows live titles** (rated by keyword guess, so a 16+ guess can
  trigger the age check). No poster source other than TMDB is added: TMDB
  needs a key for every request, and mediathekviewweb.de returns no images
  (from knowledge, not measured — `curl`/WebFetch are blocked here).
- **Search results without a poster use a bundled "Kein Bild" image, not
  the `via.placeholder.com` URL** (user approved, 2026-12-02). The old URL
  asked that service for a 500×750 image, background `#1a1a2e`, white text
  "Kein Bild"; the service is believed offline since 2024 (from knowledge,
  not measured), so the old app likely shows a broken image there today.
  The port ships an equivalent static file in `apps/ardav/public/` (an SVG
  is fine) and the search path points at it. The client fallback list keeps
  its empty `imageUrl`, which `MovieCard`/`DetailScreen` render as the
  existing `movie-placeholder.jpg` — unchanged from today.
- Catalogue logic that is worth trusting is extracted into tested `.ts`
  modules: the keyword age guess, title cleaning / de-duplication / TMDB
  title matching, TMDB certification extraction, the rating rule
  (certification, else guess), the poster rule (browse vs search), the
  age-chip filter, and the age-gate predicate (`>= 16`).
  Network calls stay thin and are stubbed in tests
  (`vi.stubGlobal("fetch")`).
- Both fallback lists are kept as they behave today.
- The age-verification error mapping (unsupported / cancelled / other) moves
  into a `.ts` function with tests, since it is a decision; the sheet renders
  its result.
- No Dockerfile change; documented as not yet in the image.

## Documentation to update

- Root `AGENTS.md`: the opening "What this is" (now: the home for all s-you
  wallet showcases, with the payment demo as one of them), the Layout block,
  the Commands table/note, the test-count baseline (measured, not projected,
  per that file's own rule), a short ardav entry under Known-unverifiable,
  and a note that ardav is not in the Docker image.
- New `apps/ardav/AGENTS.md`, in the style of the other two: what the app is,
  where the catalogue comes from, the Silver Bullet dependency and its
  "accepts any answer" status, the local wallet-step limitation, the
  activation-consuming `await`, and what the next session must change.
- Root `README.md`: list the third app, its port, and how to run it.

## Left to the builder

- Exact file layout inside `apps/ardav/src` (follow the merchant's shape:
  `app/`, `components/`, `lib/`, `env.ts`).
- Whether the catalogue route is `GET /api/movies?search=…` or similar.
- Whether screens stay one client-side state machine (as today) or gain URLs —
  default to today's state machine, since URLs would change the feel.
- How images move (`next/image` vs plain `<img>` from `public/`); pick
  whichever keeps the look identical.
- Order of work and commit boundaries.

## Definition of done

- `pnpm check` green, with the new count measured and written down.
- `pnpm build` green for all three apps.
- `pnpm dev` serves ardav on 3002; in real headless Chrome via `tools/cdp`:
  without a TMDB key the home screen shows the fallback list (as the old
  app does), a search returns live titles with guessed ratings and the
  spread of those ratings is recorded (if none guesses to 16+, say so — the
  age check is then reached via the fallback list), the age
  chips work, a detail screen opens, a 16-rated title opens the age-check
  sheet, and pressing its button ends on the "failed" sheet locally.
- A side-by-side visual comparison against the old app (screenshots of home,
  detail, and the age-check sheet), with any differences listed.
- Docs updated as above. Commits state what was verified and what was not.
