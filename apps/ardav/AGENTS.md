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
a "failed" sheet with the reason. All UI copy is German; the copy that existed
in the old app is byte-identical except one sentence, and the age check's new
strings live in `lib/age-check-copy.ts`. The age sheet's "Der Nachweis erfolgt
über die Digital Credentials API" became "Der Nachweis erfolgt über Ihre Wallet"
(2026-12-03), because the QR path does not use that API.

## Identity

- Port **3002**. German UI.
- Package `@demo/ardav`. **No database**, so no `migrate`, no `seed`, no
  `better-sqlite3`, no edge `IgnorePlugin` — `pnpm migrate` and `pnpm seed` skip
  it. `next.config.ts` sets the `extensionAlias` hook (see the root file) and
  `transpilePackages` for the workspace packages.
- **In the root Docker image** as `args: ["ardav"]`; the entrypoint defaults
  `PORT` to 3002 and sets no `DATABASE_PATH`. Deployed at
  `https://ard-mediathek.digitallabor.dev` (see "Deployed" below).

## Environment

| Variable | Required | Default | Purpose |
| --- | --- | --- | --- |
| `PORT` | no | `3002` | Listen port (`pnpm start`) |
| `FOUNDRY_ADMIN_URL` | no | `http://127.0.0.1:9000` | foundry's admin API, called by ardav's **server** only |
| `FOUNDRY_ADMIN_KEY` | **yes** | — | Bearer key for that API; never reaches the browser |
| `TMDB_API_KEY` | no | — | Posters and ratings from TMDB; empty is treated as absent |

`FOUNDRY_ADMIN_KEY` has no default, so the process fails at boot without it.
`pnpm dev` therefore needs `apps/ardav/.env.local` (ardav exits 1 at boot
without it; whether the root `pnpm dev --parallel` then stops bank and merchant
too was not measured). `pnpm build` needs a placeholder
(`FOUNDRY_ADMIN_KEY=build-placeholder`); in the Docker image the build-stage
`ENV` block's `FOUNDRY_ADMIN_KEY=build-only` covers it. Secrets go in
`apps/ardav/.env.local`, never in source.

`apps/ardav/.env.example` lists `FOUNDRY_ADMIN_URL`, `FOUNDRY_ADMIN_KEY`
(pre-filled with a quickstart foundry's `dev-admin-key`) and `TMDB_API_KEY`.
Agents cannot read or write that file (permission-denied), so a person edits it.

`app/page.tsx` is `force-dynamic` **on purpose**: it reads `?dcapi=` from
`searchParams` on the server and passes the parsed form to the client as a prop,
so the button has its answer before the click.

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

ardav's **server** asks foundry for a verification request, the browser hands it
to a wallet, and the film plays only on foundry's verdict. Nothing in the browser
sees the admin key: `FoundryClient` is constructed only in server modules
(`lib/foundry.ts`), and the drawer imports `AgeCheckStart` / `AgeCheckStatus`
with `import type` only.

Three routes under `app/api/age-checks/`, all `force-dynamic`:

- `POST /api/age-checks` — body `{ requiredAge, transport }`. `requiredAge` is
  exactly 16 or 18 (else 400 `invalid_required_age`); an unknown transport is 400
  `invalid_request`; foundry unreachable or refusing is 502 `foundry_unavailable`.
  The body is a named, return-type-annotated projection with its key set pinned
  by a test.
- `GET /api/age-checks/[id]` — polls foundry and returns `{ state,
  failureReason? }` only, never the URI or the claims. An unknown id is 404. A
  foundry call that throws leaves the session `pending` and answers 503
  `foundry_unavailable`, which the client's poll counts as a failed attempt; past
  the 300 s deadline it settles `expired` instead. foundry is asked before the
  deadline is applied, so an answer that arrived late still reads as verified.
- `POST /api/age-checks/[id]/dc-api-response` — relays the wallet's `response` to
  foundry for a DC API session: 204, 400 `invalid_request` for a body without a
  non-empty `response` string, 404 unknown, 409 not a DC API session, 502 when
  foundry refuses it.

**Sessions live in memory** (`lib/age-check-store.ts`, on `globalThis` so Next's
dev reloads keep them), keyed by foundry's verification id and recording the
required age and the transport foundry *served*. Pending lasts 300 s and entries
are retained 900 s (expired entries are swept whenever a new check is stored,
not only when one is read); a terminal verdict is cached on its entry, so a late poll
re-reads it instead of 404ing or re-polling foundry. A restart loses open
sessions and the sheet reads 404 → failed. The required age is **never** taken
from the poll request.

**The query is inline, not a named query.** `lib/age-query.ts` builds one
credential query `av_sdjwt`, `format: "dc+sd-jwt"`,
`meta.vct_values: ["https://creds.digitallabor.dev/vct/av"]` and a single claim
`age_over_<N>`. That departs from the shop's named-queries-only rule on purpose:
the shop's `payment_av` asks only for `age_over_18` and the deployed `av` named
query's contents are unrecorded, and an inline query needs no query config on a
local foundry. `vct_values` must stay present: foundry silently skips the vct
match without it (GAP-VP-03) and any SD-JWT would answer. **`av_sdjwt` only —
mdoc is dropped by decision**, so a wallet holding only an `eu.europa.ec.av.1`
credential cannot unlock a film. No `transaction_data`.

**The verdict** (`lib/age-verdict.ts`, written here rather than shared with the
shop) is `verified` only when foundry's state is `verified`, `result.verified ===
true`, a credential in `result.credentials` has `query_id === "av_sdjwt"`, and
`claims["age_over_<N>"] === true` flat on it. A string `"true"`, a wrong or
nested claim or another query id is `failed` with `age_not_confirmed`.

**Transport** is the shop's and the bank's: `useDcApiSupport("get",
"openid4vp-v1-signed")`, then `selectTransport` (`lib/transport.ts`, a copy of the
merchant's) picks `request_uri`, `dc_api_signed` or, with `?dcapi=unsigned`,
`dc_api`. The session is created when the sheet opens and detection has resolved,
so the request is a prop before the click. The sheet's decisions live in
`lib/age-sheet-state.ts` and `lib/age-check-copy.ts`; `lib/age-verification-error.ts`
still maps client-side DC API errors.

- **The `await` hazard is fixed.** The click handler's first statement after the
  synchronous guards is `invokeDcGet(...)`; the request object arrives as a prop.
  Do not put an `await` back in that gap.
- **`dcError` is never cleared when the "QR-Code anzeigen" session arrives**; that
  is what routes the new session to the QR branch. A DC API session has no URI, so
  recovery mints a fresh `request_uri` session.
- **A refused DC session is no longer polled** (`pollsSession`): foundry records
  `Failed` on a refused relay, and the next tick would otherwise pre-empt the
  recovery button.
- **An `opening` counter** discards start, relay and error results that arrive
  after the sheet was closed, so reopening never shows the previous session.
- **Known residual race, accepted:** a poll landing between foundry recording a
  refused answer and the 502 reaching the browser shows the failed sheet instead
  of "QR-Code anzeigen". Reopening recovers.
- **Playback is gated in the browser.** A person with devtools can still play a
  film; server-gated streaming is out of scope.

## Testing locally

**Run by the user on 2026-12-04, reported rather than measured here.** The setup:
a local foundry in Docker behind a Microsoft devtunnel, verifying only. The
credentials came from the deployed bank, and foundry trusted them through a
`trust_anchors` entry pinning the deployed signing leaf (`CN=Foundry
issuer_sdjwt`, issued by `Foundry Root CA (foundry.digitallabor.dev)`), because
the root itself was not available. foundry's partial-chain validation accepts a
leaf as an anchor. The pin breaks when the deployed key rotates.

- **Item 4 passed:** in foundry's `/console`, the DCQL for 16 answered by s-you
  over QR read `verified`, with `age_over_16` and `age_over_18` both `true`. The
  deployed credential discloses both claims.
- **The QR path works end to end:** the age check in ardav verified and the film
  played.
- **The DC API path FAILED cross-device and is a known limitation.** The request
  was handed from the desktop browser to a phone through the browser's own QR
  code. It failed with a wallet that supports the DC API, and the bank's DC API
  flow failed the same way in the same test.
- **The DC API path works same-device on Android**, with browser and wallet on
  one phone and ardav opened through a devtunnel for port 3002. It first failed
  with `POST /api/age-checks/{id}/dc-api-response` → **502**, because the
  tunnel's origin (`https://<host>-3002.euw.devtunnels.ms`) was not in foundry's
  `verifier.dc_api_expected_origins`. Adding that origin and restarting foundry
  fixed it. Any origin ardav is served from must be listed.
- foundry's `dc_api_accept_legacy_web_origin_audience` was switched on after
  that, for the cross-device retry. It was off for the successful same-device
  run. Cross-device still failed with it on.
- **Same-device over QR or deep link with s-you on iOS does not return to the
  browser.** foundry answers the wallet's `direct_post` with the verification
  result and no `redirect_uri`, and its admin API has no field for one, so the
  wallet has nowhere to send the person. They switch back by hand. The sheet
  keeps polling and should then show the verdict, but that was not reported. This
  is a foundry limitation, written up in
  `docs/foundry-requests/2026-12-04-vp-response-redirect-uri.md`. That points away from ardav, but the cause was not diagnosed: no
  foundry log, no sheet state and no `?dcapi=unsigned` comparison were collected.
  s-you itself cannot answer DC API requests (no iOS support in it yet), so it is
  no use for this path.
- **Not run:** items 8–11 below and the browser-only list.

One trap for the next tester: **the client fallback titles carry no `videoUrl`**,
so without a TMDB key a verified check on a start-page title ends on "Kein Video
verfügbar". Search results come from MediathekViewWeb with a real video URL; use
search (e.g. `Tatort`) or set `TMDB_API_KEY`.

The checklist is for a person with a local foundry, a tunnel and a phone; the dev
container has none of them.

1. A local foundry config with `verifier.dc_api_expected_origins:
   ["http://localhost:3002"]`. foundry rejects `dc_api_signed` outright when the
   list is empty.
2. A stable public HTTPS tunnel to foundry's wallet-facing listener, set as
   `server.wallet_facing.public_base_url`, and a verifier leaf certificate whose
   dNSName SAN is that host. Both the QR and the DC API path need it.
3. `trust_anchors` holding the deployed `Foundry Root CA`, with the status list
   reachable. Issuing an `…/vct/av` SD-JWT locally is the fallback.
4. Prove s-you against foundry first: foundry's `/console`, the DCQL
   `lib/age-query.ts` builds for 16, by QR. If that fails the blocker is the setup, not
   ardav.
5. `apps/ardav/.env.local` with `FOUNDRY_ADMIN_URL` and `FOUNDRY_ADMIN_KEY`.
6. Firefox: a 16 film shows the QR at once and plays after scanning.
7. Chrome: "Alter nachweisen" → Chrome's own QR → plays.
8. Chrome with `http://localhost:3002` removed from the origin list: "QR-Code
   anzeigen" appears, and the QR flow then succeeds.
9. The dev network tab shows one `POST /api/age-checks` per opening.
10. Closing and reopening the sheet starts fresh.
11. An 18 film with a credential lacking `age_over_18` fails with the exact
    `age_not_confirmed` copy.

Browser-only behaviour no test covers (no vitest project matches `.tsx`):

- Chrome shows no QR flash before the "Alter nachweisen" button.
- `?dcapi=unsigned` produces a `dc_api` session and still works.
- On a touch device "In Wallet öffnen" appears with the QR below it.
- "Abbrechen" during preparing and during polling closes the sheet and stops
  polling (network tab).
- "Abbrechen" stays enabled while the wallet is open.
- In dev, StrictMode may show two `GET /api/age-checks/{id}` when the poll mounts.
  That is harmless; `POST` must still happen once per opening.
- The accepted residual race above.
- Visual: the QR colour is `#0c1428` on a white tile, and the link is styled as a
  button.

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

## Deployed

Since 2026-12-07 at `https://ard-mediathek.digitallabor.dev`, from the shared
image, in namespace `payment-banking-demo` of `dl-infra-k8s` (one replica,
because the age-check store is in memory). The deployed foundry lists that
origin in `verifier.dc_api_expected_origins`. No `TMDB_API_KEY` is set there.

**Run by the user on 2026-12-07 against the deployment, reported rather than
measured here:** the site loads and the catalogue renders; an age check
verified and the film played **both over QR and over the DC API**. Whether the
DC API run was same-device or cross-device was not recorded, so the cross-device
failure from the local test (above) is neither confirmed nor ruled out against
the deployed foundry.

## What remains

1. **Pin down the DC API cross-device case and finish the checklist above.** The
   QR path and a DC API run have passed against the deployment (2026-12-07); the
   local cross-device failure (2026-12-04) is undiagnosed, and items 8–11 were
   not run.
2. **TMDB in the deployment.** Not configured; set it with `make secrets
   TMDB_API_KEY=...` in `dl-infra-k8s/payment-banking-demo` if posters and
   ratings are wanted.

## Testing

`pnpm --filter @demo/ardav test` → **225 tests**, measured 2026-12-03 (90 before
the foundry age check). Per-file deltas: `env.test.ts` +2 net, `lib/transport.test.ts`
16 (copied from the merchant), `lib/age-query.test.ts` 25, `lib/age-verdict.test.ts`
19, `lib/age-check-store.test.ts` 10, `lib/age-checks.test.ts` 21,
`app/api/age-checks/route.test.ts` 19, `lib/age-sheet-state.test.ts` 19 (15 plus 4
for `pollsSession`), `lib/age-check-copy.test.ts` 4. Network calls are stubbed
with `vi.stubGlobal("fetch")` or an injected `fetchImpl`.

Verified over real HTTP, 2026-12-03, against `pnpm dev` with
`FOUNDRY_ADMIN_URL=http://127.0.0.1:9` (nothing listening): `POST /api/age-checks`
for 16 → 502 `foundry_unavailable`, for 17 → 400 `invalid_required_age`,
`GET /api/age-checks/nope` → 404, `GET /` → 200. That exercises the failure paths
only; no foundry, wallet or browser was involved. Also earlier: a live
`GET /api/movies?search=Tatort` (150 titles, ratings 16 and 6, no TMDB key).
Not verified by the agent: every rendered screen, and everything on the "Testing
locally" checklist. What the user ran is recorded there. The dev container has no Chrome and `tools/cdp/cdp.mjs`
hard-codes a macOS path, so browser verification has to be run by a person.
