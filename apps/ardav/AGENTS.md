# AGENTS.md — apps/ardav

The ARD Videothek age-verification demo. Read the root `AGENTS.md` first — every
constraint there applies here. This file covers only what is specific to ardav.

## Role in the repo

A faithful port of `../ardav` (a Lovable-built Vite + Supabase app, now a
read-only reference — never modify, install into or run anything inside it).
It moved here on 2026-12-02 so that every s-you wallet showcase lives in one
repo and a `foundry` or `foundry-client` change lands in one place. **The move
changed the stack, not the behaviour**, with the exceptions listed below.

A viewer browses an ARD-Mediathek-style catalogue, filters by age chip or
search, and picks a title. For a title rated **16 or higher**
(`requiresAgeVerification`, `parseInt(ageRating) >= 16`) the app asks for a
wallet age proof before playing it, sending the title's own rating as
`requiredAge`. Success shows a "verified" sheet and plays the film; failure shows
a "failed" sheet with the reason. All UI copy is German and byte-identical to the
old app.

## Identity

- Port **3002**. German UI.
- Package `@demo/ardav`. **No database**, so no `migrate`, no `seed`, no
  `better-sqlite3`, no edge `IgnorePlugin` — `pnpm migrate` and `pnpm seed` skip
  it. `next.config.ts` keeps only the `extensionAlias` hook (see the root file).
- **Not in the Docker image yet.** The root entrypoint rejects `ardav`.

## Environment

| Variable | Required | Default | Purpose |
| --- | --- | --- | --- |
| `PORT` | no | `3002` | Listen port (`pnpm start`) |
| `AGE_VERIFICATION_REQUEST_URL` | no | `https://silver-bullet-api.digitallabor.dev/api/requests/age-verification` | Endpoint the **browser** POSTs `{ requiredAge }` to |
| `TMDB_API_KEY` | no | — | Posters and ratings from TMDB; empty is treated as absent |

Nothing is required, so a fresh checkout runs without an `.env.local` and the
Dockerfile's build-stage `ENV` block needs no edit for this app. Secrets go in
`apps/ardav/.env.local`, never in source.

`app/page.tsx` is `force-dynamic` **on purpose**: it passes
`env.AGE_VERIFICATION_REQUEST_URL` to the client as a prop, and a statically
prerendered page would freeze the build-time value into the HTML instead of the
deployment's.

## Where the catalogue comes from

`GET /api/movies?search=<term>` replaces the Supabase `ard-mediathek` edge
function, built from small tested `.ts` modules in `src/lib/`:

- `mediathek.ts` — the MediathekViewWeb query bodies (two for a search, eighteen
  for browse), the per-query error swallowing, and the normalisation (under 30
  minutes dropped, nine series patterns dropped, duplicates dropped, 150 cap).
- `tmdb.ts` — the optional poster and certification lookup. Every failure
  (non-2xx, rate limit, throw, no match, no answer before the deadline) yields an
  empty result, never an error. All MediathekViewWeb queries share one 15 s
  deadline and all TMDB lookups of a request share one 20 s deadline; without
  them a host that accepts connections and then stalls would hold the grid on
  skeletons for minutes.
- `catalogue.ts` — assembly and the poster rule.
- `titles.ts`, `age-guess.ts` — title matching and the keyword rating, copied
  from the edge function with the keyword lists compared token-for-token.

**The browser calls the route once** (the old hook called the function twice and
discarded the first result).

### The rule, and the two intended behaviour changes

- **Rating = `tmdb certification || keyword guess`.** The old function computed
  the keyword guess and then overwrote it with a flat `"12"`, so without a TMDB
  key every search result read FSK 12 and the age check could never fire. The
  guess was revived as the fallback by decision (2026-12-02: "bring back the
  guessing"). This is the one catalogue behaviour change.
- **A search result with no poster uses `/kein-bild.svg`**, a bundled 500×750
  `#1a1a2e` image reading "Kein Bild", where the old app used a
  `via.placeholder.com` URL (the service is believed offline — from knowledge,
  not measured).
- **The poster rule is otherwise unchanged:** browse keeps only titles with a
  TMDB poster, search keeps every title. So **with no TMDB key, browse returns an
  empty list and the browser shows its 16-title client fallback**
  (`CLIENT_FALLBACK_MOVIES`, six of them rated 16, which is how the age check is
  reachable), while search shows live titles rated by the guess.
- **Two fallback lists, both kept.** `SERVER_FALLBACK_MOVIES` (12 entries with
  TMDB poster URLs) is returned only if assembling the catalogue throws —
  mediathekviewweb.de being down does *not* reach it, because per-query errors
  are swallowed. The usual "site down" outcome is an empty list, which
  `nextMovies` turns into the client list. `nextMovies` also keeps what is on
  screen when a *refetch* fails.
- The dead keyword **category** filter in the old hook (never called with a
  category) was not ported.

## The age check

`AgeVerificationDrawer.tsx` is the old flow unchanged: the browser POSTs
`{ requiredAge }` to Silver Bullet, takes `authorizationRequestObject`, and calls
`navigator.credentials.get` with protocol `openid4vp-v1-signed`. It requests an
mdoc `eu.europa.ec.av.1` credential and **accepts any wallet answer without
verifying it** — `console.log("… accepting without verification.")` is the whole
verification. The decision of which message a failure shows lives in
`lib/age-verification-error.ts` (unsupported / cancelled / other) so it is tested.

- **The wallet step cannot succeed locally.** Silver Bullet's signed request
  names the origins it may be used from; `localhost:3002` is almost certainly not
  one. The expected local outcome is the "failed" sheet. Do not work around it.
- **There is an `await fetch` between the click and `navigator.credentials.get`.**
  The root `AGENTS.md` (DC API) says no `await` may run in that gap because Chrome
  can consume the click's transient activation. The old app did exactly this and
  the design deferred the fix: preserve today's behaviour and record the hazard.
  Do not "tidy" it away without testing in a real wallet, and do not copy the
  pattern into another app.
- The Silver Bullet URL reaches the client **as a prop** from the server page
  (`ArdApp → ARDMediathekApp → DetailScreen → AgeVerificationDrawer`), not via a
  `NEXT_PUBLIC_` variable.

## Conventions specific to this port

- **Decisions in `.ts`, rendering in `.tsx`.** `age.ts` (chips, `>= 16` gate),
  `client-catalogue.ts`, `age-verification-error.ts` and the whole `lib/`
  catalogue are tested; nothing in `.tsx` is (vitest is `environment: "node"`).
- **The screen state machine is client-side and has no URLs**, as before
  (`ArdApp.tsx`); URLs would change the feel.
- **Plain `<img>` from `public/`**, not `next/image` and not static imports
  (which return objects, not strings).
- **Tailwind 4.** The old `tailwind.config.ts` theme is re-expressed in an
  `@theme inline` block in `globals.css` over the verbatim HSL `:root` variables.
  Renamed utilities were applied in the ported class strings (`shrink-0`,
  `bg-linear-to-*`, `shadow-xs`, `backdrop-blur-xs`/`-sm`, `outline-hidden`).
  **Bare Tailwind-3 `rounded` became `rounded-[0.25rem]`, not `rounded-sm`**:
  `@theme` overrides `--radius-sm` to `calc(var(--radius) - 4px)`, so the renamed
  utility would silently change the radius. `scrollbar-hide` and `text-middle`
  were undefined in the old app too and are left as no-ops. No keyframes were
  ported — nothing uses them.
- Design tokens stay per app, as everywhere in this repo.

## What the next session must change

The reason for the move. None of this is done:

1. Replace the browser-side Silver Bullet call with a server route that uses
   `@demo/foundry-client` (verification request by named query, DC API
   transport, relay of the wallet's response).
2. **Verify the wallet's answer server-side** instead of accepting it.
3. Pick the credential type — the s-you age credential (`av-sparkasse` / `av`
   on the bank side) — and the matching DCQL query.
4. Then move the `await fetch` out of the click handler (the payload becomes a
   prop before the click, as in the other two apps).

## Testing

`pnpm --filter @demo/ardav test` → **90 tests**, measured 2026-12-02. Network
calls are stubbed with `vi.stubGlobal("fetch")`. Verified against real services
rather than stubs: a live `GET /api/movies?search=Tatort` (150 titles, ratings
16 and 6, no TMDB key). Not verified by the agent: every rendered screen — the
dev container has no Chrome, and `tools/cdp/cdp.mjs` hard-codes a macOS path
and was left unchanged. Until that changes, browser verification of this app has
to be run by a person with a browser.
