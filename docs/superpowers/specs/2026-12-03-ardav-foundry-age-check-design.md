# Connecting the ARD Videothek age check to foundry — design

Date: 2026-12-03. Status: draft. Branch: `develop/connect-foundry` (built on
the `add-ardav` port, whose tests are done).

## Intent

`apps/ardav` moved into this repo so that it could use foundry the way the shop
and the bank do. Today its age check is theatre: the browser asks Silver Bullet
for a signed request, hands it to the wallet, and **accepts whatever comes
back** (`console.log("… accepting without verification.")` is the whole
verification). This work replaces that with a real check, run by foundry,
driven by ardav's own server:

1. ardav's server asks foundry for a verification request.
2. The browser hands that request to the wallet — through the Digital
   Credentials API where the browser has it, otherwise as a QR code.
3. The wallet's answer reaches foundry (directly for the QR, relayed through
   ardav's server for the DC API).
4. ardav's server reads foundry's verdict, and the film plays **only** if
   foundry verified the presentation **and** the credential says the viewer is
   at least the film's age.

Success is concrete: **on a local machine, a person plays a 16- or 18-rated
film after proving their age with a real wallet — once cross-device by
scanning ardav's own QR code (Firefox), and once through Chrome's DC API.**

## Goals

- Server-side verification of the wallet's answer by foundry, through
  `@demo/foundry-client`. No wallet answer is accepted unverified.
- Transport behaviour identical to the shop and the bank: DC API when the
  browser supports it, otherwise a `request_uri` QR with `direct_post`.
- The "QR-Code anzeigen" fallback when the DC API wallet step fails.
- The bank's SD-JWT age credential (`av_sdjwt`), and only that.
- The click-to-wallet path has no `await` in it (the request object is a prop
  before the click), as in the other two apps.

## Non-goals

- Deploying ardav: it stays out of the Docker image and out of the cluster.
- Any change to the shop, the bank, or `packages/foundry-client`'s public
  surface (adding to it is fine if genuinely needed; see "Left to the builder").
- Any change to the deployed foundry's config.
- Remembering a successful check across films. Every 16+ film asks again, as
  today.
- A PaSO proof package, webhooks, or any persisted audit artefact.
- A database. ardav still has none.
- Server-side enforcement of playback. The decision to play stays in the
  browser, as today (see "Accepted limitations").

## Anti-goals

These would make the work a failure even if it technically ran:

- **Playing a film because the wallet answered**, rather than because foundry
  said `verified: true` *and* the age claim is exactly `true`. Any path that
  reaches `onVerified()` without both is the bug this work exists to remove.
- **Reading the verdict loosely.** A truthy `"false"`, a claim found anywhere
  but flat on the `av_sdjwt` credential, or a check read off the top-level
  `checks` array instead of `credentials[]` must all fail closed.
- **The admin key in the browser.** Every foundry call goes through ardav's
  server; the key never appears in client code, props or responses.
- **A QR flashing on Chrome before the button appears**, or a QR of an empty
  string on a DC API session (see the root `AGENTS.md` on `useDcApiSupport`
  returning `null` and on `isDcApiTransport`).
- **A wallet button with no way out.** If the DC API wallet step fails, the
  sheet must offer "QR-Code anzeigen", not strand the viewer.

## Decided by the user

- Test target is **local**: ardav at `http://localhost:3002` against a **local
  foundry** (no deployed admin key is available).
- Both **cross-device** (ardav's own QR, `request_uri`) and **same-device /
  Chrome DC API** (including Chrome's own "use another device" QR, which is
  still the DC API) must work locally.
- Transport selection **replicates the shop and the bank**: DC API only when
  the browser supports it, otherwise QR with `direct_post`. Reference
  screenshots of the bank's dialog: `docs/ui/presentation_flow/` (Firefox → QR
  directly; Chrome → "Open wallet" → Chrome's own QR). Those screenshots are
  **not to be committed**.
- A **"QR-Code anzeigen" fallback** when the DC API wallet step fails.
- The accepted credential is **only the SD-JWT age credential**, `av_sdjwt`
  (vct `https://creds.digitallabor.dev/vct/av`, issued by the bank as
  `av-sparkasse` / `av`). **mdoc support is dropped** (decided 2026-12-03,
  after first choosing "same as the shop"): no `av_mdoc` query, no
  `eu.europa.ec.av.1` nesting, no `credential_sets`.
- The query goes from **ardav's server to foundry**, never directly to the
  wallet; foundry builds and signs the request object.
- The test wallet is **s-you**. For a verifier it does not trust it shows a
  warning rather than refusing, so a local foundry's own verifier CA is
  acceptable.
- **Build now.** The ardav code is written and unit-tested without waiting for
  the local foundry setup; the end-to-end wallet test is done afterwards, in
  testing, by the user.

## How it works

### What the viewer sees

The "Altersnachweis" bottom sheet keeps its title, its 16+/18+ badge, its body
copy and "Abbrechen". Only its action area changes, by affordance:

| Browser | Sheet shows | What happens |
| --- | --- | --- |
| Detection not yet known (`null`) | Neither button nor QR (a neutral waiting state) | Nothing is requested yet |
| No DC API, fine pointer (Firefox desktop) | The QR code, a "scan with your phone" line, a waiting line | Phone scans, fetches the request from foundry, posts the answer to foundry; the sheet polls |
| No DC API, touch (iPad on Safari 18, phone without the API) | An "open wallet" `openid4vp://` link **and** the QR beneath it | As above, or the wallet opens on the same device |
| DC API (Chrome) | "Alter nachweisen" | `navigator.credentials.get()` opens immediately; Chrome may show its own cross-device QR; the answer comes back through the page and is relayed |
| DC API wallet step failed | The failure reason plus **"QR-Code anzeigen"** | Mints a fresh `request_uri` session and shows its QR |

Outcomes are the existing sheets: `verified` → the existing "verified" sheet →
the film plays; anything else → the existing "failed" sheet.

### Transport selection — same as the shop and the bank

1. `useDcApiSupport("get", "openid4vp-v1-signed")` from `@demo/ui`. It is
   `null` until it has run in the browser; `supportsDcApi` requires a secure
   context (`localhost` is one), `window.DigitalCredential`, a function
   `navigator.credentials.get`, and `userAgentAllowsProtocol` not saying no.
2. `selectTransport(supported, form)`: anything but `true` → `request_uri`;
   `true` → `dc_api_signed`; `true` with `?dcapi=unsigned` → `dc_api`. Only the
   exact value `unsigned` opts out. `?dcapi=` is read **server-side** in
   `app/page.tsx`'s `searchParams` and passed down as a prop, as the shop does.
3. The transport travels in the start request's body and is fixed for that
   session. The server persists (in memory) what foundry **served**, not what
   was asked for: if foundry returns no `dc_api_request` or no `protocol`, the
   session is `request_uri` (root `AGENTS.md`, "fails soft").
4. `protocol` is taken from foundry's response and replayed verbatim into
   `prepareDcApiRequest` — never derived (`resolveDcApiProtocol` is the only
   permitted fallback).
5. "Is this a DC API session" is always `isDcApiTransport`, never
   `transport === "dc_api"`.
6. Touch vs pointer: `showsWalletButton` / `showsQr` rules from the bank's
   `login-dialog-state.ts` — a deep link is never offered without a QR beside
   it.

### When the session is created

The request object must be a prop **before** the click (root `AGENTS.md`, DC
API: no `await` between the click and `navigator.credentials.get()`). So the
session is created when the sheet opens **and** detection has resolved — not
on the button press. For `request_uri` that also means the QR is on screen
the moment the sheet opens, as in `firefox_1.png`.

"Abbrechen" closes the sheet and stops polling. The foundry session is left to
expire on its own (there is no cancel endpoint to call).

### The query ardav sends to foundry

An **inline `dcql_query`**, not a `named_query_ref` (designer's call; see
"Calls made by the designer"). One credential query, requesting **only the
claim matching the film**:

```json
{
  "credentials": [
    {
      "id": "av_sdjwt",
      "format": "dc+sd-jwt",
      "meta": { "vct_values": ["https://creds.digitallabor.dev/vct/av"] },
      "claims": [{ "path": ["age_over_<N>"] }]
    }
  ]
}
```

`N` is the film's rating: **16 or 18**. Those are the only values the server
accepts; anything else is a 400. `meta.vct_values` must be present — foundry
silently skips the vct match when it is absent (foundry
`docs/conformance/openid4vc-conformance.md`, GAP-VP-03), which would let any
SD-JWT answer. The id `av_sdjwt` matches the shop's, so a verdict reads the
same way in both apps.

No `transaction_data`: there is nothing being approved beyond the presentation
itself, and none of the anti-goals depend on it.

### The verdict

The film plays only when **all** hold:

1. foundry's verification `state` is `verified` and `result.verified === true`;
2. a credential in `result.credentials` has `query_id === "av_sdjwt"`;
3. on that credential, `claims["age_over_<N>"]` is **strictly `=== true`**
   (flat, as SD-JWT claims arrive; never searched for elsewhere).

`N` comes from the server's own record of the session, not from the poll
request. Everything else is `failed`, with a reason the sheet can map to copy
(at least: not verified, age not confirmed, expired, foundry unavailable).

This is the `av_sdjwt` half of the shop's `passedAgeVerification`, generalised
over `N`. **Write it in ardav** rather than share or change the merchant's —
the shop's gate reads `age_over_18` on two formats and is pinned by its own
tests.

### Server surface

Three routes, all server-side, all using `FoundryClient` with the admin key:

- **Start** — `POST` with `{ requiredAge, transport }`. Builds the query,
  creates the foundry verification, records `{ requiredAge, transport served,
  protocol }` in memory under foundry's `verification_id`, and returns what the
  sheet needs: the id, the served transport, and either the `openid4vp://` URI
  (for `request_uri`) or the DC API request object and protocol. Like the
  shop's `sheetSessionFromStart`, the response body is a **named, return-type-
  annotated projection**, and its key set is pinned by a route test.
- **Status** — `GET` by id. Polls foundry, applies the verdict, and returns
  `{ state, failureReason? }` only — never the URI, never the disclosed claims.
  An unknown id is a 404. A thrown foundry call leaves the session `pending`
  (the poll's failure counter gives up), as in the bank.
- **Relay** — `POST` the wallet's `response` for a DC API session to foundry's
  `dc-api-response`. Returns 204 and discards foundry's result; the verdict
  reaches the sheet through the status poll, so there is one state path. Checks
  `response.ok` on the client side: a non-2xx relay must surface as a DC API
  failure (→ "QR-Code anzeigen"), not as a hang.

In-memory store: a module-level map (survive Next dev's module reloads, e.g.
via `globalThis`). A terminal verdict is cached on its entry, so a late poll
re-reads it rather than re-polling foundry or reading a 404; entries are
dropped only by a TTL. A server
restart loses open sessions; the sheet then reads 404 → failed, which is fine
for a local demo.

### Configuration

- **Add** `FOUNDRY_ADMIN_URL` (default `http://127.0.0.1:9000`) and
  `FOUNDRY_ADMIN_KEY` (**required**, no default), as in the shop. That means
  three edits: `env.ts`, ardav's `vitest.config.ts` `test.env`, and an
  `apps/ardav/.env.example`. The Dockerfile is untouched (ardav is not in the
  image).
- **Remove** `AGE_VERIFICATION_REQUEST_URL` and every Silver Bullet call, and
  stop threading `ageVerificationUrl` through `ArdApp → ARDMediathekApp →
  DetailScreen → AgeVerificationDrawer`.
- ardav now has a required env var, so the root `AGENTS.md` statements that
  "nothing is required" and that `pnpm build` "needs none" for ardav become
  false and must be corrected.

### Local foundry setup (the test environment)

There is **no** `../foundry/config.yaml` on this machine today, and the
deployed config is not available locally. The spec cannot fix the hard parts
of a local setup in code, so they are listed here as setup the operator does,
with the risks stated:

- `verifier.dc_api_expected_origins: ["http://localhost:3002"]` — **mandatory**
  for `dc_api_signed` (foundry rejects a signed request with HTTP 400 when it is
  empty) and the audience the wallet's KB-JWT is checked against
  (foundry `docs/manual/verification/dc-api-origins.md`).
- **A public HTTPS hostname, for BOTH paths.** For `request_uri` the phone
  fetches the request object from foundry's wallet-facing listener and posts
  its answer there, so `localhost:8443` must be reachable through a public
  HTTPS tunnel set as `server.wallet_facing.public_base_url`. The DC API path
  needs the same hostname for a different reason: every signed request object
  — `dc_api_signed` included — is refused unless a dNSName SAN in the
  verifier's `x5c` leaf matches `public_base_url`'s host
  (`foundry-verifier/src/request.rs`, `sign_request_object`). So the tunnel
  hostname must be **stable**, and the verifier leaf certificate must be issued
  for it.
- **Wallet trust of the verifier (risk).** The real wallet trusts the deployed
  foundry's verifier chain (`CN=Foundry Root CA (foundry.digitallabor.dev)`).
  A local foundry signs with its own chain. s-you shows a warning for an
  untrusted verifier rather than refusing, so this is a visible warning in the
  test, not a blocker.
- **Verifier trust of the credential.** foundry verifies a presented
  credential's issuer `x5c` chain against its top-level `trust_anchors`
  (`foundry-verifier/src/verify.rs`, `TrustStore::from_config`); an empty list
  fails every credential. The status-list token
  is checked against the same store, and an unreachable status list is an
  error, not a pass. Two ways to satisfy it: add the deployed `Foundry Root CA`
  certificate to the local `trust_anchors` (the local foundry must then reach
  the deployed status list), or have the local foundry issue the age
  credential itself (declare an `av`-style SD-JWT type with vct `…/vct/av` and
  claims `age_over_16`/`age_over_18`, issue from `/console` or a local bank
  pointed at it). Designer's call: try the trust anchor first; local issuance
  is the fallback.

**First step of testing, not a precondition for coding** (the user decided to
build now): prove s-you ↔ local foundry with foundry's own admin test console
(`/console` on the admin listener), pasting the inline DCQL above for
`N = 16`, by QR. If the wallet will not answer or foundry will not verify, the
blocker is the setup, not ardav. None of this setup can be done from the dev
container (no foundry build, no Chrome, no phone), so the plan's last task
hands the user a checklist rather than claiming the end-to-end test.

## Constraints from the repo (do not relearn)

- Decisions in `.ts`, rendering in `.tsx`: every vitest project is
  `environment: "node"`; `.tsx` is untested. The DCQL builder, the verdict, the
  transport choice, the affordance/QR rules and the sheet's view selection all
  live in tested `.ts` modules.
- TDD, `pnpm check` green, test counts measured not projected.
- `./foo.js` import specifiers; `next.config.ts`'s `extensionAlias` already
  exists in ardav.
- `as` over `.json()` asserts a shape nothing checks — keep it to one cast
  against a shared, compile-checked type, as the shop does.
- Do not clear `dcError` when the "QR-Code anzeigen" session arrives; that is
  what routes the new session to the QR branch and withdraws the button.
- `useDcApiSupport` returning `null` means "not yet known", not "unsupported".
- All UI copy stays German.

## Accepted limitations

- **Playback is gated in the browser.** The server verifies the wallet's
  answer, but a person with devtools can still play a film. Server-gated
  streaming is out of scope.
- **Open sessions live in memory.** A restart loses them.
- **No mdoc.** A wallet holding only an mdoc `eu.europa.ec.av.1` age
  credential cannot unlock a film. By decision.
- **No real wallet has answered ardav.** That is exactly what the local test
  is for; until it has been run, say so in `apps/ardav/AGENTS.md`.

## Left to the builder

- Route paths and names, and the shape of the sheet's state module.
- Whether the transport helpers are copied into ardav (as the bank and shop
  each copy theirs) or imported — copying matches precedent.
- New German copy for: waiting for the wallet, "scan with your phone",
  "QR-Code anzeigen", and each failure reason — in the existing copy's tone.
  The existing `describeAgeVerificationError` text stays for DC API client
  errors.
- How the QR is coloured on the sheet's dark background (`QrCanvas` from
  `@demo/ui`).
- The in-memory TTL, and whether `page.tsx` still needs `force-dynamic` once
  it reads `?dcapi=` (it will, for `searchParams`).
- Updating `apps/ardav/AGENTS.md` ("The age check", "What the next session must
  change", environment table, test count) and the root `AGENTS.md` (baseline
  count, `pnpm build` note, ardav paragraph, Known-unverifiable).

## Calls made by the designer

These were not discussed with the user; check them while reading.

1. **Inline `dcql_query` instead of a named query**, because the shop's
   `payment_av` asks only for `age_over_18` and the contents of the deployed
   `av` named query are unrecorded; an inline query also needs no query config
   on the local foundry. This departs from the shop's "named queries only" rule.
2. **Ask only for `age_over_<N>`** matching the film (16 or 18), not both — the
   sheet's own copy promises only the minimum data. The bank's credential
   carries both claims, so this costs nothing.
3. **Session created when the sheet opens**, not on click, so the request is a
   prop before the click and the QR is visible immediately.
4. **Required age is held server-side** (in memory) and never taken from the
   poll request.
5. **Write, not share,** the age verdict in ardav.
6. **Trust the existing credential first**: add the deployed `Foundry Root CA`
   to the local `trust_anchors`; local issuance only if that fails.
7. **Silver Bullet is removed entirely**, including its env var.
