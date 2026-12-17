# AGENTS.md — apps/landlord

The demo landlord ("Hausverwaltung Musterstadt"). Read the root `AGENTS.md`
first — every constraint there applies here. This file covers only what is
specific to the landlord.

## Role in the repo

A fictional property manager offers a flat and asks the applicant to prove
creditworthiness from the wallet before the lease is sent. It is the verifier
half of the "proving creditworthiness to the demo landlord" feature; the design
is in `/projects/s-you-ios/docs/superpowers/specs/2026-12-17-creditworthiness-proof-design.md`
(section "Proving creditworthiness to the demo landlord"). The listing is one
page with an invented flat (`LISTING` in `lib/check-copy.ts`). Every name,
address and figure on it is fictional, but the page no longer says it is a
demo: the user asked on 2026-12-17 for the demo notice and the long intro
sentence to go, overriding the plan's "the page says it is a demo" rule.

The page shows a card, `CreditworthinessCheck`, that asks the wallet for a
**Bonitätsnachweis**. On success the card is replaced by "Bonität bestätigt"
and the two confirmed statements. Signing the lease is not built; see
"The `onVerified` seam".

## The page

`ListingPage` renders a sticky header (`Logo`: an inline-SVG roof-and-door mark
plus the two-line wordmark, exposed as one `role="img"` named "Hausverwaltung
Musterstadt" and a muted fictional tagline, no nav links), a hero
with `FlatIllustration` (an inline SVG of the building, `aria-hidden`), the
title as the page's only `h1` and the four facts as chips with lucide icons,
then the check card beside a "So geht’s" step list and the features card, and a
footer. Mobile first; two columns from 880 px. No external images or fonts: the
font is the system stack and the drawing is SVG.

The look follows the shop (cards, rounded controls, generous spacing) in its own
palette, defined as custom properties at the top of `app/globals.css`: petrol
`#0f4c5c` for brand and actions, amber `#e8a33d` as the one accent (never under
text), off-white `#f6f3ee` ground. Text and button colours were checked against
WCAG AA by calculation, not with a tool. Plain CSS, no Tailwind. The spinner
stops under `prefers-reduced-motion`.

Every string is in `lib/check-copy.ts` (`SITE`, `LISTING`, `STEPS`,
`CHECK_COPY`); `check-copy.test.ts` pins each object whole and asserts that no
string says "Demo" or carries the removed intro sentence.

## Identity

- Port **3003**. German UI. Package `@demo/landlord`.
- **No database**: no `migrate`, no `seed`, no `better-sqlite3`, no edge
  `IgnorePlugin`. `next.config.ts` sets the `extensionAlias` hook (see the root
  file).
- **In the root Docker image** as `args: ["landlord"]`; the entrypoint defaults
  `PORT` to 3003 and sets no `DATABASE_PATH`.
- Deployed host: `hausverwaltung-musterstadt.digitallabor.dev`, **only after the
  branch is merged to main** (the cluster builds main). Nothing has been built
  into an image or applied to the cluster from this repo.

## Environment

| Variable | Required | Default | Purpose |
| --- | --- | --- | --- |
| `PORT` | no | `3003` | Listen port (`pnpm start`; the entrypoint defaults it) |
| `FOUNDRY_ADMIN_URL` | no | `http://127.0.0.1:9000` | foundry's admin API, called by the landlord's **server** only |
| `FOUNDRY_ADMIN_KEY` | **yes** | — | Bearer key for that API; never reaches the browser |

`FOUNDRY_ADMIN_KEY` has no default, so the process exits 1 at boot without it.
`pnpm dev` needs `apps/landlord/.env.local`; `pnpm build` needs a placeholder
(`FOUNDRY_ADMIN_KEY=build-placeholder`); in the Docker image the build-stage
`ENV` block's placeholder covers it. Agents cannot read `.env.example`
(permission-denied), so a person edits it.

`app/page.tsx` reads `?dcapi=` from `searchParams` on the server and passes the
parsed form to the client as a prop, so the button has its answer before the
click.

## The check

The server asks foundry for a verification request, the browser hands it to a
wallet, and the page confirms only on foundry's verdict. The admin key never
reaches the browser: `FoundryClient` is constructed only in `lib/foundry.ts`.

Three routes under `app/api/creditworthiness-checks/`, all `force-dynamic`:

- `POST /api/creditworthiness-checks` — body `{ transport }`
  (`request_uri`, `dc_api` or `dc_api_signed`). 201 with the start projection;
  400 `invalid_request` for an unreadable body or unknown transport; 502
  `foundry_unavailable`. What is asked for is fixed on the server.
- `GET /api/creditworthiness-checks/[id]` — the poll. Returns only
  `{ state[, failureReason] }`, never the URI or the claims. 404 `not_found` for
  an unknown or expired id; 503 `foundry_unavailable` when foundry cannot be
  asked, which leaves the check pending and counts as a failed attempt on the
  client.
- `POST /api/creditworthiness-checks/[id]/dc-api-response` — relays the wallet's
  `response` string to foundry for a DC API check: 204; 400 `invalid_request`;
  404 `not_found`; 409 `not_dc_api` for a `request_uri` check; 502
  `foundry_unavailable`.

**Open checks live in memory** (`lib/check-store.ts`, on `globalThis`):
`CHECK_PENDING_MS` = 300 000 and `CHECK_RETAIN_MS` = 900 000. A restart loses open
checks, and the panel then reads 404 and shows the failed face. One replica only.

**The query is inline.** `lib/creditworthiness-query.ts` builds one credential
query with id `creditworthiness`, `format: "dc+sd-jwt"`, the vct
`https://creds.digitallabor.dev/vct/creditworthiness` and the claims
`keine_negativmerkmale` and `einkommen_ueber_2000`. This needs the credential
type in foundry's config, which is part 1 (the bank plan), not this repo.

**The verdict** (`lib/creditworthiness-verdict.ts`) is `verified` only when
foundry's state is `verified`, `result.verified === true`, a credential in
`result.credentials` has `query_id === "creditworthiness"`, and both claims are
`=== true` flat on it. A string `"true"`, a nested claim or another query id is
`failed` with `not_confirmed`. The other reasons are `not_verified`, `expired`
and `foundry_unavailable`; `checkFailureMessage` turns them into German
sentences that never show the reason name.

**Nothing starts until the applicant clicks.** `selectCheckPhase(started,
outcome)` in `lib/check-panel-state.ts` gives the card's face: `idle` (lead
text, "Bonität nachweisen" button, privacy note) until the button is pressed,
then `running` (preparing → QR, wallet link or wallet button → waiting), then
`verified` or `failed`. A decided outcome outranks `idle`. "Erneut versuchen"
resets the check and starts the next one directly; it does not return to
`idle`. `selectRetryTransport` picks the transport: after a failed DC API
*start* (the POST failed) it asks for `request_uri`, so the applicant reaches the
QR instead of looping on the same failure; after a failed wallet step or a
failed or expired check it re-selects by device as at the first click. The
component records the last requested transport in a ref.

**Transport is chosen at that click**, by `selectStartTransport(dcSupported,
form)`: the DC API (`dc_api_signed`, or `dc_api` with `?dcapi=unsigned`,
through `selectTransport` from `lib/transport.ts`) whenever
`useDcApiSupport("get", …)` resolved true, on desktop and touch alike;
`request_uri` otherwise, and an unresolved detection counts as unsupported. On
the DC API path the start is the first click and "Wallet öffnen" the second,
which is what keeps the request object in state before `invokeDcGet`.

Why: on 2026-12-17 the user reported that the request does not work on Chrome,
and a touch-only rule was added on the guess that desktop Chrome's cross-device
hand-over was the cause. The user then reported that the real cause was a
certificate bug, now fixed on their side, and asked for the DC API back on
desktop browsers, so the touch-only rule was removed. The earlier diagnosis was
therefore wrong or at least unconfirmed. Starting on mount also let the request
expire (300 s) while the applicant read the page; the click-first flow stays.
**None of this has been checked in a browser.** The DC API still needs the
origin in foundry's `dc_api_expected_origins`; when the relay fails the card
offers "QR-Code anzeigen". The cross-device DC API failure recorded for ardav
and the bank (root AGENTS.md, Known-unverifiable) is a separate, undiagnosed
limitation.

The ardav constraints carry over unchanged:

- No `await` between the click and `invokeDcGet(...)`; the request object is
  already a prop.
- `dcError` is never cleared when the "QR-Code anzeigen" session arrives; that
  routes the new session to the QR branch.
- A refused DC session is not polled (`pollsSession`).
- A touch device gets the "In Wallet öffnen" link and the QR beneath it, never
  the link alone.
- The browser POSTs once per click: the `startInFlight` ref turns a double
  click into one POST, and no effect starts a check on mount.

## The `onVerified` seam

`CreditworthinessCheck({ dcApiForm, onVerified })` calls `onVerified` once per
check, when the poll reports `verified`. `ListingPage` uses it to swap the card
for the confirmation. The later document-signing step plugs in here; it does not exist.

## Not done, by decision or observation

- **Open minors.** A wallet error (`dcError`) is shown in the recovery area
  above "QR-Code anzeigen", not on the failed face, because `pollsSession` and
  `selectCheckAffordance` route `dcError` to recovery.
- **The inline panel has no cancel.** If `navigator.credentials.get()` neither
  resolves nor rejects (seen once in headless Chrome, recorded in the root
  AGENTS.md), the button stays on "Wird verifiziert…" until the check expires
  after 300 s. Relevant to checklist item (c): real Chrome shows a dismissable
  dialog.
- **`describeWalletError` appends a JS stack trace**, shown on the page
  (inherited from ardav). It is the only non-German text.
- **A server restart loses the in-memory check.** The poll then gets 404s and
  the failed face shows the `foundry_unavailable` text, which is inaccurate for
  that cause.
- **Dependencies on other parts.** Part 1 (the bank plan) must add the
  creditworthiness credential type to foundry's config and the origin
  `https://hausverwaltung-musterstadt.digitallabor.dev` to foundry's
  `verifier.dc_api_expected_origins`; part 2 is the s-you app. On 2026-12-17 the
  `dl-infra-k8s` working tree held no `creditworthiness` or `hausverwaltung`
  string in its foundry config, while its payment-banking-demo README claims the
  origin is listed. Confirm that change before testing; without the origin the
  DC API relay answers 502.

## Known-unverifiable

**No real wallet has answered the landlord.** Nothing in `.tsx` or CSS is covered
by a test (every vitest project is `environment: "node"`), and no browser run
has happened: the dev container has no Chrome, and plan Task 6 step 5 is open.
So the new look, the click-first flow and the Chrome fix have never been seen
or clicked; nobody has checked the layout on an iPhone.

Verified in the scratch copy after the redesign, 2026-12-17: typecheck, the
suite, `next build` with a placeholder key, and over real HTTP against `next
start` with a closed `FOUNDRY_ADMIN_URL`: `GET /` → 200 with the logo's
accessible name, the tagline, one `h1`, the "So geht’s" list, the start button
and the footer, and without "Demo", the removed intro or "Nachweis wird
vorbereitet"; `POST /api/creditworthiness-checks` → 502 `foundry_unavailable`.
That no POST happens on page load rests on the code (only the two click handlers
call `startCheck`): without a browser no client code ran. No image was built and
nothing was applied to the cluster.

## End-to-end checklist

For the user, once parts 1 and 2 are deployed. None of it has been run.

1. **Firefox, desktop.** No request on page load. Press "Bonität nachweisen":
   the QR shows, with exactly one `POST /api/creditworthiness-checks`. Scan it
   with s-you, consent → the card reads "Bonität bestätigt".
2. **Chrome, desktop** (the reported bug). Press "Bonität nachweisen": a "Wallet
   öffnen" button appears (no QR), and pressing it opens Chrome's wallet
   dialog; with s-you not answering, "QR-Code anzeigen" appears and the QR path
   works.
3. **iPhone, Safari.** Press "Bonität nachweisen" → "In Wallet öffnen" (with the
   QR beneath it) → s-you → switch back to Safari by hand (foundry sends no
   `redirect_uri`, see the root README) → the page shows the confirmation. Look
   at the layout on the way.
4. **Android, Chrome with the DC API.** "Bonität nachweisen", then "Wallet
   öffnen"; with s-you not answering, "QR-Code anzeigen" appears and the QR path
   then works.
5. **A wallet without a Bonitätsnachweis.** s-you offers to request it.
6. **`?dcapi=unsigned`** on any DC API browser, desktop included, produces a
   `dc_api` check and still works (diagnostic only; browsers without the DC API
   ignore it and use the QR).

## Testing

`pnpm --filter @demo/landlord test` → **132 tests**, measured 2026-12-17 in the
scratch copy. Per file: `env.test.ts` 4, `lib/transport.test.ts` 16 (copied from
the merchant), `lib/creditworthiness-query.test.ts` 2,
`lib/creditworthiness-verdict.test.ts` 17, `lib/check-store.test.ts` 10,
`lib/checks.test.ts` 20, `lib/check-panel-state.test.ts` 30,
`lib/check-copy.test.ts` 7, `lib/wallet-error.test.ts` 9,
`app/api/creditworthiness-checks/route.test.ts` 17. Network calls are stubbed.

After the redesign review, the retry fix added 4 (`selectRetryTransport`, all
red first: "is not a function"); the nav removal changed the `SITE` pin
(`nav` → `tagline`) without adding a case, 129 → 133. Not browser-verified.

Re-enabling the DC API on desktop removed the `isTouch` parameter from both
transport selectors and changed 133 → 132: the five `selectStartTransport`
cases became three (the desktop-gets-QR case is gone), and the retry cases were
re-keyed to support instead of device. Four of the changed cases were red first
against the touch-only rule; no case guarding that rule remains.

The baseline before the redesign was 118 measured, not the 117 this file said:
`51a04ac` added a `CHECK_COPY.verifying` test. The redesign added 11: 8 in
`check-panel-state.test.ts` (4 `selectStartTransport`, 4 `selectCheckPhase`)
and 3 net in `check-copy.test.ts` (the demo-notice test replaced by whole-object
pins of `SITE`, `LISTING`, `STEPS`, `CHECK_COPY` and a no-"Demo" guard). All 13
new or rewritten cases were red first. The desktop transport test was also run
against the old rule (`selectTransport(dcSupported === true, form)`) and fails,
so it guards the Chrome fix.
