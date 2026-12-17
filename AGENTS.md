# AGENTS.md — payment-banking-demo

Instructions for AI agents working in this repository. Read this before making
changes. Per-app specifics live in `apps/bank/AGENTS.md` and
`apps/merchant/AGENTS.md`, `apps/ardav/AGENTS.md` and `apps/landlord/AGENTS.md`.

## What this is

The home for every s-you wallet showcase, so that a change to `foundry` or its
client lands in one place. The first is a demo proving the EUDI wallet works as a
**payment instrument**; the third app, `apps/ardav`, is an age-verification
showcase (see below). The payment flow is two Next.js apps that talk to an
external Rust issuer/verifier (`foundry`, at `../foundry`):

1. `apps/bank` issues an EMVCo Digital Payment Credential (`com.emvco.dpc.card`)
   into a user's wallet.
2. `apps/merchant` requests it at checkout with `transaction_data` amount
   binding, verifies via `foundry`, then debits the bank over REST.
3. The purchase appears in the bank's transaction list.

`credential_id` is the join key between the two apps. The bank is the **sole
owner** of credential state — the merchant never persists it.

`apps/ardav` is the ARD Videothek age-verification demo, moved in from
`../ardav` (a Vite + Supabase app) on 2026-12-02. It has no database. Since
2026-12-03 its server drives `foundry` through `@demo/foundry-client` with an
inline `av_sdjwt` DCQL query for 16 or 18, relays a DC API answer to foundry,
and plays a film only on foundry's `verified` verdict plus a strict
`age_over_<N> === true`; the Silver Bullet API is gone. Open sessions live in
memory. A real wallet has passed the QR path and the same-device DC API path on
Android; the DC API path failed cross-device and is a known limitation (see
Known-unverifiable).

`apps/landlord` is the demo landlord of the creditworthiness proof: a German
listing page whose panel asks the wallet for a Bonitätsnachweis (query id
`creditworthiness`, claims `keine_negativmerkmale` and `einkommen_ueber_2000`,
both required `=== true`). It has no database, drives `foundry` through
`@demo/foundry-client` like ardav, keeps open checks in memory and exposes
`onVerified` as the seam for a later document-signing step. It needs the
credential type and its own origin in foundry's config, which belong to the bank
plan, and no real wallet has answered it (see `apps/landlord/AGENTS.md`).

## Layout

```
Dockerfile          ONE image containing bank, merchant, ardav and landlord
docker-entrypoint.sh  Takes `bank`, `merchant`, `ardav` or `landlord`; anything else exits 64
.dockerignore       Must live here, at the build-context root
apps/bank/          Next.js 15, port 3001, English by default + German switcher
apps/merchant/      Next.js 15, port 3000, English UI
apps/ardav/         Next.js 15, port 3002, German UI, no database; verifies through foundry
apps/landlord/      Next.js 15, port 3003, German UI, no database; creditworthiness check through foundry
packages/foundry-client/   Typed client for foundry's admin API
packages/ui/        Shared hooks + QrCanvas (NOT shared design tokens)
docs/superpowers/specs/    Design spec — the source of truth
docs/superpowers/plans/    Implementation plans 1-3 (all executed)
tools/cdp/          Headless-Chrome driver for ad hoc browser verification
```

There are no per-app Dockerfiles. `apps/bank/Dockerfile` and
`apps/merchant/Dockerfile` were deleted in favour of the root one.

Reference apps at `../foundry`, `../eudipay-merchant-mock`,
`../banking-frontend`, `../eudipay-frontend` are **visual/UX references only**.
Copy the design, not the architecture.

## Commands

Run from the repo root. `pnpm`, never `npm`.

| Command | Effect |
| --- | --- |
| `pnpm dev` | All four apps in parallel, prefixed output. ardav and landlord each need `.env.local` with `FOUNDRY_ADMIN_KEY` and exit 1 at boot without it; whether `--parallel` then stops bank and merchant too was not measured |
| `pnpm check` | `typecheck && test` across all 6 projects — **the gate** |
| `pnpm migrate` | Apply migrations to both databases (ardav and landlord have none) |
| `pnpm seed` | Reset both databases to fixtures (idempotent, destructive; ardav and landlord have none) |
| `pnpm build` | Production build of every app. bank and merchant need their required env (the Dockerfile's build-stage placeholders); ardav and landlord need `FOUNDRY_ADMIN_KEY` (any placeholder) |

`pnpm check` must be green before you claim work is done. Current baseline:
**1774 tests** (1069 bank + 295 merchant + 225 ardav + 16 foundry-client + 37 ui
+ 132 landlord). The first five were measured on 2026-12-17 with `pnpm check` in
the container's scratch copy (a tar copy of the repo, installed with
`--ignore-scripts`; typecheck of all six projects green then); the landlord's 132
is its own suite measured later that day, after the redesign, and was not part
of a repeated full `pnpm check`. The bank's 1069 is
the figure measured earlier that day after the creditworthiness proof's bank
tasks; the 83 difference to the 986 carried before was never reconciled per task.

That was **1642** before the landlord, which added **132**, all in the new
`apps/landlord`: 4 in `env.test.ts`, 16 in `lib/transport.test.ts` (copied from
the merchant), 2 in `lib/creditworthiness-query.test.ts`, 17 in
`lib/creditworthiness-verdict.test.ts`, 10 in `lib/check-store.test.ts`, 20 in
`lib/checks.test.ts`, 30 in `lib/check-panel-state.test.ts`, 7 in
`lib/check-copy.test.ts`, 9 in `lib/wallet-error.test.ts` and 17 in
`app/api/creditworthiness-checks/route.test.ts`. 4+16+2+17+10+20+30+7+9+17 = 132
= 1642 → 1774; the per-file counts are the landlord suite's own run. Nothing in `.tsx` or
CSS is covered, so the panel, the listing page and the stylesheet rest on a
browser check nobody has run; the checklist is in `apps/landlord/AGENTS.md`.

That was **1552** before the final review's fix round, which added **7**, all in
`apps/ardav` and measured in the scratch copy: +2 in `lib/age-check-store.test.ts`
(8 → 10, the `put` sweep), +2 in `lib/age-checks.test.ts` (19 → 21; the seven
`refreshAgeCheck` cases were rewritten for its new result shape and two net cases
added), +1 in `app/api/age-checks/route.test.ts` (18 → 19, the 503) and +2 in
`lib/age-verdict.test.ts` (17 → 19). 2+2+1+2 = 7 = 218 → 225. The two verdict
tests were green on arrival, because the code was already strict; they pin it.
The store tests were written together with the sweep and shown red afterwards, by
neutralising it in the scratch copy. The `refreshAgeCheck` signature changed
from `AgeCheckStatus | null` to a discriminated result, so its existing tests were
edited for shape rather than only added to.

That was **1424** before the foundry age-check work, which added **128**, all
in `apps/ardav`: +2 net in `env.test.ts` (four added for `FOUNDRY_*`, three
Silver Bullet tests deleted, one added asserting the old variable is gone), 16
in the copied `lib/transport.test.ts`, 25 in the new `lib/age-query.test.ts`,
17 in `lib/age-verdict.test.ts`, 8 in `lib/age-check-store.test.ts`, 19 in
`lib/age-checks.test.ts`, 18 in `app/api/age-checks/route.test.ts`, 15 in
`lib/age-sheet-state.test.ts` plus 4 more for `pollsSession` from the review's
fix pass, and 4 in `lib/age-check-copy.test.ts`. 2+16+25+17+8+19+18+15+4+4 = 128
= 90 → 218, and the per-task running totals (110, 152, 179, 197, 216, 214, 218)
agree with it. The per-file counts and the 218 total were measured in the
container's scratch copy, not by a repo-root `pnpm check`.

Three things that number hides. **The bank's 986 and the merchant's 295 are
carried, not measured**: `better-sqlite3` does not build in the dev container,
so those two projects' tests could not run there. No task touched either app,
but the figure is an assumption until someone runs `pnpm check` on the host.
The user did, on Windows on 2026-12-04, after `fa34da3` closed each test
database before deleting its temp folder (the EPERM fix), and reported it
green. The per-project counts were not reported, so 986 and 295 remain carried.
Typecheck of all five projects was green. **Nothing in
`.tsx` or CSS is covered**, so the rewritten `AgeVerificationDrawer`, its
StrictMode single-start guard, the close/reopen reset, the QR colours and the
"QR-Code anzeigen" recovery rest on a browser check nobody has run; the
checklist is in `apps/ardav/AGENTS.md`. And the review's fix pass added `pollsSession` because a refused DC API
session was still being polled and the next tick pre-empted the recovery button
— a behaviour found by reading, which is why four new tests were red only
because the function did not exist yet; the pinned decisions that carry weight
are the verdict's strict `=== true`, the cached-verdict re-read and the
`await`-free click path.

That was **1334** before the ARD Videothek move, and for the fourth time
running every one of the four figures this file asserted was correct (986, 295,
16, 37 — measured at both ends, so nothing is projected). It added **86**, all
in the new `apps/ardav`: 6 in `env.test.ts`, 7 in `lib/titles.test.ts`, 7 in
`lib/age-guess.test.ts`, 11 in `lib/tmdb.test.ts`, 15 in
`lib/mediathek.test.ts`, 12 in `lib/catalogue.test.ts`, 3 in
`app/api/movies/route.test.ts`, 9 in `lib/client-catalogue.test.ts`, 7 in
`lib/age.test.ts` and 9 in `lib/age-verification-error.test.ts`.
6+7+7+11+15+12+3+9+7+9 = 86 = 1334 → 1420, and the per-task running totals
(20, 31, 46, 61, 86) agree with it.

The final **4** (86 → 90, 1420 → 1424) came from the whole-branch review's fix
pass: 2 `screenFor` cases in `lib/client-catalogue.test.ts` (clearing a search
showed the previous search's results, and left skeletons over a cached list), 1
in `lib/mediathek.test.ts` and 1 in `lib/tmdb.test.ts` (a host that never
answers used to stall the grid for minutes; every upstream fetch now carries a
deadline). One of the two timeout tests was **vacuously green** on its first
version: its `fetch` stub read `init.signal` and the unfixed code passes no
`init`, so the stub threw a `TypeError` that the code swallowed into an empty
result — exactly the passing outcome. It only became a real guard once the stub
tolerated an absent `init` and was seen to fail against the unfixed file.

Three things that number hides. Every one of the 86 was red only because its
module did not exist yet, so none of them proves a *behaviour* was red-then-green
in the way the `dcSubmitted` entry below means; the ones that carry weight are
the pinned decisions — the rating rule `tmdb certification || keyword guess`,
the browse/search poster rule, the whole-catalogue fallback and the 5-at-a-time
TMDB batching. Nothing in `.tsx` or CSS is covered (every vitest project is
`environment: "node"`), so all of `apps/ardav/src/components`, the hook, the
Tailwind 3→4 translation in `globals.css` and `public/kein-bild.svg` rest on
a browser check the agent could not run — there is no Chrome in the dev
container (see Known-unverifiable). And the keyword lists in `age-guess.ts` and
both fallback lists were verified by comparing against `../ardav`
programmatically, not by a test.

That was **1323** before the iPad QR fix, and for the third time running every
one of the four figures this file asserted was correct, so nothing had to be
re-measured at the far end. It added **11**: +7 in `apps/bank`
(`lib/login-dialog-state.test.ts`, 22 → 29, one new `showsWalletButton /
showsQr` describe) and +4 **net** in `apps/merchant`
(`lib/sheet-state.test.ts`, 28 → 32 — five added against one deleted).

That deletion is the arithmetic's only trap and it is worth more than the
number: `shows no QR while redirecting to a wallet deep link` pinned the
BUG directly, in its name and its assertion, so it had to be inverted rather
than extended. A grep for `redirecting` in that file before starting would
have found it; a grep for the feature name would not. This is the same shape
as the login-`transaction_data` entry below.

Three things that number hides. Only **3 of the 5** new merchant tests were
red — `NEVER offers the deep link without a QR beside it` was **vacuously
green**, because `if (view.showWalletLink)` with an absent member never enters
its body, which is the `toThrow()` trap this file records twice already. It
was re-run against a deliberate mutation (`showQr: !input.isTouch`, i.e. the
original bug) and does now fail, so it is a real regression guard rather than
decoration. Nothing in `.tsx` or CSS is covered at all, so the removed
auto-redirect, the new `.eudipay-wallet-link` anchor and all five bank dialogs
rest entirely on the browser verification. And `messages.test.ts` added
**zero** against zero new leaves — the fix needed no new copy in either
catalog, because `confirmInApp`, `openInWallet`, `scanCode` and `qrAlt`
already exist in all five blocks.

That was **1182** before the phone-change work — and for the second time
running, every one of the four figures this file asserted was correct, so
nothing had to be re-measured at the far end. It added **141**, all in
`apps/bank`, measured per task and reconciled against the run's own total
before being written down: +6 in `db/schema.test.ts` (2 for the column, 4 for
the new table), +3 in `db/seed.test.ts`, 18 in the new
`lib/phone-validation.test.ts`, 20 in the new
`lib/phone-transaction-data.test.ts`, +4 in `lib/queries.test.ts`, 52 across
three passes over the new `lib/phone-change-sessions.test.ts` (20 start, 18
poll, 14 apply/relay), 16 in the new `lib/phone-dialog-state.test.ts`, and 22
in the new `app/api/profile/phone-change/route.test.ts`.
6+3+18+20+4+52+16+22 = 141 = 838 → 979.

Four things that number hides. `messages.test.ts` added **zero** against 29 new
leaves in both catalogs — the same result the limit change and the transfer
produced, so `pnpm typecheck` is once again the real gate for copy. All three
new `.tsx` files (`ProfilePanel`, `PhoneNumberRow`, `PhoneChangeDialog`) are
covered by **nothing**, so they rest entirely on the browser verification. The
two `toThrow()` schema tests were written to match on the MESSAGE
(`/FOREIGN KEY/i`, `/NOT NULL/i`) rather than on a bare throw, which is why
they were genuinely red before the table existed instead of vacuously green —
the trap the limit-change and send-money entries below both record. And
`rolls both writes back together` does not force the compare-and-swap to miss
at all: that branch is unreachable in-process, so the test installs a SQLite
trigger that aborts the second write and asserts the first did not survive it,
which is a strictly broader claim.

That was **1178** before the merchant-`seed()` fix, which added 4, all in
`apps/merchant/src/db/seed.test.ts` — a `seed` describe beside the existing
`seedIfEmpty` one, which had never tested `seed()` at all. **Only 2 of the 4
were red**, and which 2 were already green is the whole shape of the fix: the
green pair (`resets a modified fixture back to its documented values`, `seeds
every fixture exactly once across repeated runs`) pins the CONTRACT the fix had
to preserve, not the bug. Without them, "simplifying" the upsert back to
delete-then-insert would pass them and fail only the other two — with them, the
reason the upsert exists is visible from the test file. Tests that are green on
arrival are not necessarily tests that were unnecessary.

That was **1051** before the send-money work, not the **1050** this file
asserted — and the correction is *provable* rather than argued, which is worth
more than the delta. The very first task of that work added a file with exactly
three `it()` blocks and left `limit-transaction-data.test.ts` byte-unedited at
29; the run then measured 714. 714 − 3 = **711**, so the bank's figure at HEAD
was 711 and not the 710 recorded here. The other three projects were exact. That
is the **third** time the bank's figure alone has drifted. When a count
disagrees, measure both ends.

The work itself added **127**, all in `apps/bank`, measured per task and
reconciled against the run's own totals before being written down: +3
(`lib/iso-currency-amount.test.ts`), +8 (`db/schema.test.ts`, the new table),
+22 (`lib/transfer-validation.test.ts`), +21
(`lib/transfer-transaction-data.test.ts`), +52 across three passes over
`lib/transfer-sessions.test.ts` (16 start, 17 poll, 19 apply/relay), +10 in the
new `app/api/accounts/[id]/transfer/route.test.ts`, +11
(`lib/transfer-dialog-state.test.ts`). 3+8+22+21+52+10+11 = 127 = 711 → 838.

Four things that number hides. `messages.test.ts` added **zero** against 31 new
leaves in both catalogs — its invariants cover new leaves without new cases, so
`pnpm typecheck` is once again the real gate for copy. Both new `.tsx` files
(`SendMoneyDialog`, `SendMoneyRow`) are covered by **nothing**
(`environment: "node"` matches no `.tsx`), so they rest entirely on the browser
verification. Three of the eight new schema tests were **green on arrival** and
meaningless at the time, for the reason the limit-change entry below already
records: a `toThrow()` assertion passes vacuously while the table is
`undefined`. And one apply test passed before `applyTransfer` existed at all,
for exactly the same reason — calling `undefined` throws too; it was re-asserted
on `/UNIQUE constraint/i` so it cannot pass vacuously again.

That was **872** before the account-limit-change work — and for once this file
was right about every one of the four figures, which is the first time in this
project's history. It added **165**: +162 in `apps/bank`, +3 in
`packages/foundry-client`, nothing in the other two. The bank's split, measured
per task and reconciled against the run's own total before being written down:
+3 (`db/schema.test.ts` 2, `lib/queries.test.ts` 1), +10 (`schema.test.ts`
again, the new table), +19 in the new `lib/limit-presets.test.ts`, +28 in the
new `lib/limit-transaction-data.test.ts`, +52 across three passes over the new
`lib/limit-change-sessions.test.ts` (14 start, 20 poll, 18 apply/relay), +28 in
the new `app/api/accounts/[id]/limit-change/route.test.ts`, +22 in the new
`lib/limit-dialog-state.test.ts`. 3+10+19+28+52+28+22 = 162 = 535 → 697.

Four things that number hides. `messages.test.ts` added **zero** against 23 new
leaves in both catalogs — its invariants (identical key sets, no empty leaf, no
German orthography in `en`, no leaf byte-identical across locales) cover new
leaves without new cases, so `pnpm typecheck` is again the real gate for copy
and the suite is silent on it. Six of the ten `limit_change_sessions` schema
tests were **green on arrival** and meaningless at the time: a `toThrow()`
assertion passes vacuously while the table is `undefined`, because inserting on
`undefined` throws too — they only became real once the table existed, and were
re-run against it. Nothing in `apps/bank/src/components` is covered at all
(`environment: "node"`), so both new `.tsx` files rest entirely on the browser
verification below. And one red run was a *fixture* bug rather than an
implementation one: the test helper defaulted `now` to `1000` while the poll
defaults to `Date.now()`, so eleven cases read `expired` instead of what they
were about.

The final **13** of those 165 came from the review's own fix pass, and they are
the interesting ones: 2 proving `pnpm seed` survives a limit-change row, 4
proving a 200 mint with no `jwt` still aborts, 4 proving a failed start says
something, and 3 proving the QR recovery is offered. Two further tests in that
pass added **zero** to the count and were the most valuable work in it — two
existing assertions were *rewritten* because they were green for the wrong
reason. `gates the binding before resolving the sub` used anna's own `sub`,
which fails the binding check under **either** ordering, so it pinned nothing;
it now uses a `sub` no credential carries, where the two orderings give
different answers. `writes the limit exactly once` left the account at a value
the stale-snapshot gate would refuse on its own, so it would have passed with
the single-use guard deleted; it now replays with the account back at the
snapshot. Both named a security property and tested neither.

That was **861** before the `dcSubmitted` fix, which added 11, all in one
`apps/merchant` file — a single new describe in `lib/sheet-state.test.ts`
(17 → 28). The per-file delta is the run's own merchant delta, 276 → 287, so it
reconciles rather than being asserted.

Only **4 of the 11 were red**, and which 7 were already green is the whole
shape of the bug. The seven that passed before the implementation existed are
the *ordering* cases — `settling`, `completed`, `failed` and `dcError` each
outrank the new state, and a `request_uri` session ignores it — because they
assert precedence that already held. They are there because `dcSubmitted` is
**never cleared**: if any later state stopped outranking it, the sheet would
report "Confirming your payment…" over a finished payment forever, and nothing
else in the suite would notice. Tests that are green on arrival are not
necessarily tests that were unnecessary.

What the count does not cover, as usual: the `.tsx` change that sets the flag
and the relay's new `!response.ok` guard are both untestable here
(`environment: "node"`), so they rest entirely on the browser verification —
see the `dcSubmitted` bullet under **The payment sheet**.

That was **851** before the neutral-checkout work, not the **847** this file
asserted — and as with the signed-DC-API entry below, the discrepancy is worth
more than the delta. The bank measured **535** at HEAD against the 531 recorded
here, and that correction is *provable* rather than argued: `git status` showed
zero changed files under `apps/bank` or `packages/`, so those four tests cannot
be mine. The other three projects' figures were exact. This is the second time
the bank's figure alone has drifted; when a count disagrees, measure both ends.

The work itself added 10, all in `apps/merchant`: 6 in the new
`lib/neutral-checkout.test.ts`, +2 in `lib/payment-sessions.test.ts` and +2 in
`lib/checkout-session.test.ts`. 266 + 10 = 276, which is the run's own merchant
total, so the per-file split reconciles rather than being asserted.

Two things that number hides, both about tests that did **not** grow.
`route.test.ts` gained **zero** — its exact key-set assertion simply took one
more string, which is the honest edit: the body gained a member, it did not gain
a behaviour. And four *existing* whole-object `toEqual` assertions had to be
amended by hand (two in `payment-sessions.test.ts`, two in
`checkout-session.test.ts`), which is exactly what those assertions are for —
a subset check would have let `neutralChrome` land unnoticed in both
constructors of `SheetSession`. Nothing in `.tsx` or CSS is covered at all here,
so the progress bar, the chrome swap and every override in `globals.css` rest
entirely on the browser verification below, not on the suite.

That was **756** before the PaSO proof-package work, which added 91 — and this
is the first entry here whose two ends were reconciled *before* being written
down rather than after: the per-project deltas (+54 merchant, +37 bank) sum to
the run's own total, so neither number is a guess. `apps/merchant` (+54): 18 new
in `lib/verifier-events.test.ts`, 9 new in `lib/proof-package.test.ts`, 7 new in
`lib/proof-wait.test.ts`, 7 new in `app/api/verifier-events/route.test.ts`, 3 new
in `lib/bank.test.ts`, +5 in `lib/settle.test.ts`, +4 in `db/schema.test.ts`, +1
in `env.test.ts`. `apps/bank` (+37): 18 new in `lib/proof-decode.test.ts`, 4 new
in `app/api/transactions/[id]/proof/route.test.ts`, +9 in `lib/queries.test.ts`,
+4 in `lib/payments.test.ts`, +2 in `db/schema.test.ts`.

Three things that number hides. `lib/bank.test.ts` is a file **the plan did not
ask for**, and without it the snake_case `POST /api/payments` body would have had
no test at all — `settle.test.ts` stubs `BankClient.pay` wholesale, so it only
ever sees the camelCase `BankPayInput`, and the wire projection beneath it is
exactly the seam that lost `dcApiProtocol`. `messages.test.ts` again added
**zero** against eighteen new leaves in both catalogs, so `pnpm typecheck` is once
more the real gate for copy. And the +5 in `settle.test.ts` is net of a *fixture*
rewrite: `seedSession` now seeds a complete proof package, because every settle
test that reaches the bank would otherwise sit out the grace window — the
fixture changed, never an assertion.

The count is also the least interesting part of that work. See the
`Buffer`-in-a-browser bullet under **The PaSO proof package**: a decoder with 16
green tests was a total no-op in the only place it runs.

That was **752** before the `SheetSession` de-duplication that followed the fix
below, which added 4, all in `apps/merchant/src/lib/checkout-session.test.ts`
(a `sheetSessionFromStart` describe). `route.test.ts` gained **none** — its
key-set test was re-keyed to the sheet's own prop names rather than duplicated,
which is the honest edit: the body did not gain a member, it stopped renaming
two. Note the one test worth more than the other three: `agrees member for
member with loadCheckoutSession` compares the two constructors of one type as
whole objects, so it fails for *any* future divergence rather than for a named
member. That is the test the original bug would have failed.

That was **747** before the `dcApiProtocol` route fix, which added 5, all in
`apps/merchant` and all in one new file: `src/app/api/payment-sessions/route.test.ts`,
this app's **first route-handler test**. The count is the least interesting part;
what matters is which one was already green. `agrees with the row it wrote`
passed before the fix existed, because the database write was never broken —
only the JSON projection over it — and that single fact is the whole diagnosis.
A suite that only checked persistence would have reported this bug as absent.
The other four were red for one reason: `dcApiProtocol` was not a member of the
response body at all, so it read `undefined` rather than a wrong value.

Note also what did **not** need a test: nothing in `packages/ui`, nothing in
`sheet-state.ts`, nothing in `payment-sessions.test.ts`. Every one of those was
already correct and already covered. The gap was exactly the seam between two
tested things, which is the class of gap a per-file test count cannot see.

That was **705** before the signed-DC-API work — not the **702** this file
asserted, and the discrepancy is the point. The bank measured **477** at HEAD,
not the 474 recorded here; the other three projects' figures were exact. So the
correction is +3 in one project, found only because the per-file `it()` deltas
refused to reconcile with the run's own totals. Measure both ends.

The work itself added 42: +13 in `transport.test.ts` in **each** app (3 → 16
apiece — both already existed, holding only `selectTransport`'s old one-argument
contract, and both were rewritten because that contract is gone), +4 in the
merchant's `payment-sessions.test.ts`, +3 in the bank's `login-sessions.test.ts`,
+2 each in `sheet-state.test.ts`, the merchant's `schema.test.ts` and
`packages/foundry-client/src/client.test.ts`, and +1 each in
`checkout-session.test.ts`, the bank's `schema.test.ts` and
`packages/ui/src/dcApi.test.ts`.

Two traps. `packages/ui` added **one** case for two new facts: the existing
`uses the exact identifiers foundry and Chrome expect` test simply gained an
assertion, so a count of `it()` blocks understates what was pinned. And the
bank's `transport.test.ts` is a *copy* of the merchant's, including its
`@demo/ui` cross-check — the two files are byte-identical by intent, so a
change to one that is not made to the other is invisible to both suites. No
plan; the work was a bounded request.

That was **678** before the login-`transaction_data` work, which added 24, all
in `apps/bank`: 12 in the new `login-transaction-data.test.ts`, +8 in
`login-checks.test.ts` (a whole `passedLoginBinding` describe) and only **+4
net** in `login-sessions.test.ts` — five added against one *deleted*. That
deletion is the arithmetic's only trap and it is worth more than the number:
`sends no transaction_data — a login binds no amount` pinned the old contract
directly, in both its name and its comment, so it had to be inverted rather
than extended. A grep for `transaction_data` in that file before starting would
have found it; a grep for the feature name would not.

Two changes that added **zero** tests and were load-bearing anyway. The
`authVerdict` helper gained a third `bound = true` parameter carrying the
binding check — without it every existing `verified` test fails once the gate
lands, which reads as 6 regressions rather than one stale fixture. And
`messages.test.ts` again added nothing: the new `transaction_data_binding_failed`
reason needs no copy, because `loginFailureKey` falls everything it does not
recognise through to `verificationFailed` deliberately.

The gate's *placement* was wrong on the first attempt, and one existing test
caught it. Putting `passedLoginBinding` before `extractAuthSubject` — which is
what "fail before naming a customer" suggests — collapsed two distinct wallet
failures into one reason and broke `fails when only a payment credential
answered`. The gate belongs between reading the `sub` and *resolving* it: no
authenticator answered at all is `verification_failed`, one that answered
without signing the datetime is `transaction_data_binding_failed`. Reading a
claim out of a JSON blob is inert; turning it into a customer is the act. No
plan; the work was a bounded request.

That was **673** before the Safari issuance fix, which added 5, all in
`packages/ui`: a whole new `invokeDcCreate` describe in `dcApi.test.ts`. Note
what that number reveals — `invokeDcCreate` and `invokeDcGet` had **no tests at
all** before it, which is exactly how a silent no-op shipped: `dcApi.test.ts`
covered `supportsDcApi`, `isDcApiNotSupportedError`, `prepareDcApiRequest` and
the protocol constants, i.e. everything *except* the two functions that touch
`navigator`. They were untested because they read the real global rather than
taking injected `globals` like `supportsDcApi` does; `vi.stubGlobal("navigator",
…)` is all it took. Only 3 of the 5 were red — the two that pin the *limits* of
the fix (a non-null return of any shape still resolves; a genuine throw
propagates unchanged) passed before the implementation existed, and are there to
stop the null check being "tidied" into a return-shape assertion. No plan; the
work was a reported bug.

That was **591** before the wallet-login work, which added 82, all in
`apps/bank`: 33 in the new `login-sessions.test.ts`, 22 in the new
`login-dialog-state.test.ts`, 12 in the new `login-checks.test.ts`, 4 in the new
`dc-api-relay.test.ts`, 3 in the new `transport.test.ts`, +3 in
`credential-types.test.ts`, +3 in `schema.test.ts` and +2 in
`authenticator-issuance.test.ts`. Two traps in that arithmetic. First,
`messages.test.ts` added **zero** despite both locales gaining an entire
`walletLogin` block plus two `login` keys — its invariants (identical key sets,
no empty leaf, no leaf byte-identical across locales) cover new leaves without
new cases, and a key present in one catalog and missing from the other is a
*compile* error rather than a test failure, so `pnpm typecheck` is the real gate
for copy and the test count is silent on it. Second, the +2 in
`authenticator-issuance.test.ts` is net of a rewrite: two existing tests
(`never persists the sub it sent`, and the join-key assertion in
`writes an offered row…`) pinned the old contract *directly* and had to be
inverted, because persisting the `sub` is the change. `payments.test.ts` was the
load-bearing cross-check there and did **not** change — it still proves an
`active` `sparkassen_auth` row, now carrying a non-NULL `credential_id`, is
refused a debit. No plan projection to compare against: the plan deliberately
refused to project one and said measure.

That was **587** before the Wero-payment fix, which added 4, all in
`apps/merchant`: +2 in `checks.test.ts` (a Wero-only binding pass and a Wero
`psu_id` read) and +2 in `settle.test.ts` (a Wero settle, alone and paired with
an age attestation) — the same two-file, same-shape split the Sparkassen-Card
work produced, because it is the same widening one option further along. Four
existing tests changed rather than being added, in three files: the two
`credential_ids` expectations in `payment-sessions.test.ts` and one each in
`dcql.test.ts` and `checks.test.ts`, all re-keyed to the three-element list.
Watch for the self-contradiction that showed up in the red run — a new
assertion asserted Wero outranks `sparkassencard` while the assertion beside it
assumed the opposite; the preference order is `PAYMENT_JOIN_KEY_CLAIM`'s
declaration order, `dpc > sparkassencard > wero`, and nothing else. No plan; the
work was a reported bug.

That was **546** before the Sparkassen Authenticator work, which added 41, all
in `apps/bank`: +11 in the new `authenticator-issuance.test.ts`, +11 in
`queries.test.ts` (a whole `getAuthenticatorCredentialState` describe), +9 in
`credential-types.test.ts` (the new id, the new `isAuthenticatorCredentialType`
block, and two exclusions in the existing predicates' describes), +8 in
`credential-copy.test.ts`, +1 in `payments.test.ts` and +1 in
`schema.test.ts`. Note the trap in that arithmetic: `credential-types.test.ts`
held **26** tests at HEAD, not the 29 an intermediate red run's "29 passed of
35" suggests — three of the nine additions passed before the implementation
existed, because they only assert that a plain string is rejected by predicates
that already existed. Two existing tests changed rather than being added: the
`FACE_COPY` keyed-by-kind assertion, which now compares against the test file's
own `KINDS` array instead of a hardcoded three-element list, and nothing else —
every `KINDS`/`FLAVOURS` loop picked the new kind up for free. No plan; the work
was a bounded request.

That was **499** before the Wero work, which added 47, all in `apps/bank`, and
the per-file split was measured rather than projected: +12 in `queries.test.ts`
(the new `getWeroCredentialState` block plus two `listCards` exclusions), +10 in
`issuance.test.ts` (a whole `startIssuance for Wero` describe), +8 in
`credential-copy.test.ts`, +7 in `credential-types.test.ts` (the new
`CARD_FORMAT_TYPE_IDS` block and the widened payment list), +4 in
`payment-claims.test.ts`, +3 in `payments.test.ts`, +2 in
`credential-id.test.ts` and +1 in `schema.test.ts`. Several existing tests
changed rather than being added — `isPaymentCredentialType`'s list assertion,
`isAgeCredentialType`'s "rejects both payment formats", and the
never-discloses-a-full-IBAN and unique-join-key loops, all of which now iterate
`PAYMENT_CREDENTIAL_TYPE_IDS` instead of naming two ids. No plan; the work was a
bounded request.

That was **489** before the `payment`/`payment_av` named-query work, which added
10, all in `apps/merchant`: +8 net in `checks.test.ts` and +2 in
`settle.test.ts` (a Sparkassen-Card settle, alone and paired with an age
attestation). `checks.test.ts` gained more than 8 `it()` blocks but lost some
too — several existing single-shape tests became two-format assertions inside
one block rather than new blocks. Every other affected suite changed without
growing: `dcql.test.ts`, `payment-sessions.test.ts` and
`checkout-session.test.ts` only had their expected strings re-keyed. No plan;
the work was a bounded request whose premise ("a rename") turned out to be
wrong.

That was **460** before the two-age-format work, which added 29, all in
`apps/bank`: +8 in `credential-types.test.ts` (the new `av` id and
`isAgeCredentialType`), +9 in `av-issuance.test.ts`, +8 in `queries.test.ts`
(a `getAgeCredentialState per format` block), and only +4 net in
`credential-copy.test.ts` — that file gained seven `age-google` assertions but
lost three, because two existing single-kind tests became loops over both kinds
once the age copy stopped naming a wallet, and the age-dialog tests were re-keyed
rather than duplicated. Existing tests changed rather than being added: every
`getAgeCredentialState` DTO assertion gained `formats`, and the age active
`explain` no longer names EUDI Wallet. No plan; the work was a bounded request.

That was **405** before the two-card-format work, which added 55, all in
`apps/bank`: 11 in the new `credential-types.test.ts`, 12 in the new
`payment-claims.test.ts`, 3 in `credential-id.test.ts` (`mintJoinKey`), 10 in
`issuance.test.ts` (a whole `sparkassencard` describe block), 9 in
`queries.test.ts` (a `listCards per format` block), 3 in `payments.test.ts`, and
+7 net in `credential-copy.test.ts`, which was rewritten rather than extended
because both its copy maps were re-keyed. Two existing tests changed rather than
being added: the verbatim English active-`explain` assertion in
`card-state.test.ts` and its twin in `credential-copy.test.ts`, both because the
card's active copy stopped naming a specific wallet. No plan; the work was a
bounded request.

That was **397** before the re-issuance work, which added 8, all in `apps/bank`:
5 in `credential-copy.test.ts` (4 for the new `walletActionLabel`, 1 asserting
the active-state `explain` invites a re-add) and 3 in `queries.test.ts` (2 for
`listCards`, 1 for `getAgeCredentialState`). Two existing tests changed rather
than being added: the verbatim English active-`explain` assertion in
`card-state.test.ts`, and — in both query suites — the "prefers the newest
non-failed row" tests, which asserted exactly the behaviour that produced the
second defect. No plan; the work was a reported bug.

That was **357** before the bank i18n work, which added 40, all in `apps/bank`:
12 in the new `src/lib/i18n/locale.test.ts`, 7 in the new
`src/lib/i18n/messages.test.ts`, and — because the existing suites gained a
second locale rather than new files — +10 in `format.test.ts`, +8 in
`credential-copy.test.ts`, +2 in `ledger.test.ts` and +1 in
`card-state.test.ts`. Its plan never projected a total, only per-task running
subtotals for Tasks 1-2; the rest was measured.

That was **329** before the age-verification-credential work, which added 28,
all in `apps/bank`: 5 in `src/db/schema.test.ts`, 2 in `payments.test.ts`, 7 in
`queries.test.ts`, 7 in the new `av-issuance.test.ts`, and 7 in the new
`credential-copy.test.ts`. Its plan projected 356 and was off by one — its
Task 6 specified a test asserting the two credentials' `explain` string differs
in all three face states, which was unsatisfiable against the plan's own copy
table (both types share the `offered` string deliberately), so that one test
became two. Measure.

That was **305** before the DPC display-metadata work, which added 24: 19 in
`apps/bank/src/lib/display-metadata.test.ts`, 2 seed-invariant tests, 2 issuance
tests, and 1 forwarding test in `packages/foundry-client`.

That was **295** before the card-artwork / session-scoped-issuing work, which
added 10 (all in `apps/bank/src/lib/card-state.test.ts`).

That was **253** before the payment-sheet / 18+-marking work, which added 42.
That plan projected 294. It was off by one for the ordinary reason: its Task 4
specifies 15 `it()` blocks while its running total assumed 14. Every subsequent
task's projection inherited the error. Measure.

That was **218** before the named-query / age-verification work, which added 35.

That was **186** before the DC API transport work, which added 32. The plan for
that work projected 210 and was simply wrong — its per-task arithmetic did not
match the number of `it()` blocks actually written. Measure.

That number was **162** for most of this project's life, and a stale `162` is
still quoted in the Plan 3 document. The difference is not drift: 20 of those
tests arrived with in-flight UI work that sat uncommitted in the working tree
for a long stretch, and 4 are the `seedIfEmpty` tests. If a count disagrees with
yours, measure — do not trust a number written in a plan.

## Hard-won constraints

Every item below was discovered by something breaking. Do not "clean up" any of
them without reading the linked reasoning first.

### The account limit change

- **The ad-hoc metadata JWT is the whole feature, and a missing `metadata` is
  the anti-goal rather than a degraded mode.** PaSO Proof Metadata §5 lets the
  bank mint a short-lived issuer-signed JWT describing how to render *this*
  transaction data type, and §5.4 says a type covered by one is "considered
  supported … even if it is absent from the signed credential metadata". That
  is what lets `urn:paso:sca:dev.digitallabor:limit-change:1` exist with **no
  foundry config change at all** — `sparkassen_auth` is the only configuration
  on the deployed foundry carrying a `credential_metadata_uri`, and that
  document declares only the *login* type, so limit-change is a type absent
  from a credential metadata document that exists, the literal §5.4 case.

  `startLimitChange` therefore mints **before** creating the verification
  request and aborts the whole thing if the mint fails, with its own
  `metadata_unavailable` reason. An entry with no `metadata` for a type nothing
  declares is PaSO Core §7.4.2 "incompatible": best case a refusal, worst case a
  wallet showing `old_limit: 1000.00 EUR` to a human, which *looks like the
  feature working*.

  **Nothing server-side enforces this.** Measured 2026-10-19 against the
  deployed foundry: an entry with `metadata` deliberately omitted is accepted,
  HTTP 200. So the bank's own ordering is the only thing standing between this
  demo and its anti-goal, which makes `creates NO verification request when the
  mint fails` load-bearing rather than belt-and-braces — and it is written to
  script the verification reply as a perfectly good 200, so the only thing that
  can stop the call is the code.

- **The ownership gate lives in the POLL, not in apply.** This is the one thing
  the flow adds over wallet login, and it is easy to get subtly wrong. Login
  resolves a `sub` to *whoever* owns that authenticator — nobody is signed in
  yet, so that is the point. Here somebody is, and without the owner check any
  valid Sparkassen Authenticator presentation could approve any logged-in
  customer's limit change.

  In apply it would need a second `getVerificationStatus` after the session had
  already gone terminal and — worse — a *stranger's* valid presentation would
  drive the session to `verified`, showing the holder a success-shaped dialog
  that apply then rejects. `verified` must mean *the right person approved*, or
  the state name is a lie. The binding gate sits between **reading** the `sub`
  and **resolving** it, for the reason `login-sessions.ts` already documents.

  `wrong_customer` is its own reason, distinct from `unknown_credential`, so an
  operator can tell a credential issued to the wrong person from one the bank
  cannot place at all. The holder sees the same generic copy for both:
  spelling out `wrong_customer` would tell whoever holds the phone that their
  presentation was valid but for somebody else's account.

- **`old_limit_cents` is a snapshot, and the stale-snapshot gate must come
  BEFORE the guarded write.** It is half of what the holder signed over. If the
  account moved underneath — two dialogs open on one account — applying
  `new_limit_cents` anyway would honour an approval of a transition that is no
  longer the one happening. Refusing *before* the `verified → applied` UPDATE
  leaves the session claimable, so a refused apply does not burn the holder's
  approval for nothing; put the gate after it and one transient mismatch
  destroys the session.

  The transition itself is a **guarded UPDATE** whose `.changes` decides the
  winner, exactly as `claimLoginSession`'s is. `writes the limit exactly once`
  moves the account underneath between two applies, because asserting the final
  value alone cannot distinguish a no-op from a re-write.

- **The amount string is `AMOUNT FIRST`, and `toFixed`, never `Intl`.**
  `limitAmountString` produces `"1000.00 EUR"` — a decimal number, a space,
  then the ISO 4217 Alpha-3 code, which is what paso-view §3 defines and what
  the example in it (`"49.99 EUR"`) shows.

  It produced `"EUR 1000.00"` until 2026-10-20 and that made a real wallet
  refuse every limit change: `VALUE_TYPE_MISMATCH — claim 'old_limit' is not an
  '<amount> <ISO4217>' string`. A consumer parses on the **last space**, so
  currency-first makes the amount parse as `"EUR"` and throw. §7.4.2 step 2
  settles `value_type` conformance during entry *selection*, so this is a hard
  refusal of the whole presentation, not a label degrading to plain text.

  The wrong order was justified in the design by a citation to "§A.4 uses
  `EUR 45.00`". **No such example exists in PaSO.** That is the more useful
  lesson than the constant: a fabricated citation reads exactly like a checked
  one, and the specs are vendored at `../paso-specs/docs/specs/` — read them
  rather than recalling them.

  `toFixed` and never `Intl` for the original reason, which still holds: the
  string is hashed byte-for-byte into `transaction_data_hashes`, so a localised
  separator would make the signed artefact depend on the browser's locale. The
  wallet localises it from `iso_currency_amount` — verified against the real
  wallet's formatter, which renders `2000.00 EUR` as `$2,000.00` under `en-US`
  and `2.000,00 €` under `de-DE`.

  **The locale tags must be the SHORTEST tag that names the language — bare
  `en` and `de`, never `en-US`/`de-DE`.** This file asserted the opposite until
  2026-10-19 and the assertion broke every real presentation.

  The wrong reasoning was: foundry publishes region-tagged locales everywhere,
  so match it, since "a wallet doing RFC4647 lookup degrades `de-DE` to `de`
  but is not obliged to promote `de` to `de-DE`". That clause is a correct
  description of RFC4647 §3.4 and the opposite of the conclusion to draw from
  it: Lookup only ever **shortens** the user's range, so a region tag is
  strictly *less* reachable. `en-US` is reachable only from `en-US`; `en` is
  reachable from `en`, `en-US`, `en-GB`, `en-IE` and every other variant.

  Measured against El Paso's own `LocaleSelector`: with `en-US`/`de-DE`, phones
  on `en-GB`, `de-AT`, `de-CH`, bare `en` or `fr-FR` selected **no** locale.
  PaSO View §4 is all-or-nothing, so that refuses the WHOLE presentation rather
  than degrading one label, and the holder reads *"Transaction can't be
  displayed"*. The wallet's last-resort fallback is bare `en`, which missed too.
  A bare-tag document resolves for every one of those, and a `de-AT` phone still
  reads German rather than falling through to English.

  Both locales are always sent regardless of the bank's current UI locale — the
  wallet picks by its own priority list, which the bank cannot observe, and
  §5.4 lets it treat an entry with no compatible locale as incompatible. The
  tags now coincide with this app's `Locale` values, which is a coincidence and
  not a derivation.

  A locale-less default entry (PaSO View §4 defines the entry with no `locale`
  as the default) is the other half of the belt-and-braces and is deliberately
  NOT sent: with bare tags, every wallet whose fallback is English already
  resolves. Add it if a wallet turns up whose fallback is neither `en` nor the
  device language.

- **Two places hold limit-change copy and they answer to different
  authorities.** `MESSAGES[locale].limits` is the bank's own dialog; the consent
  screen's strings live in the ad-hoc metadata JWT. Do not unify them. The
  `security_hint` in particular — *"Sparkasse will never ask you to raise your
  limit."* — is there because raising a transfer limit is a standard step in an
  authorised push payment scam, and PaSO §3.2 requires the wallet to display it
  verbatim and forbids altering or removing it. That is exactly the property
  wanted: the bank's warning cannot be dressed up by whatever is driving the
  browser.

- **`ttl_secs` is sent explicitly as `900`, and the reason is a race nobody
  could diagnose.** foundry's default is 300 seconds — *exactly*
  `LIMIT_CHANGE_SESSION_TTL_MS` — and the JWT is minted after the session row is
  written, so a holder approving at T+295 would hand the wallet a metadata JWT
  with seconds left. A §5.3 `exp` failure and a holder pressing Cancel are
  indistinguishable from the bank's side. Measured: the deployed foundry honours
  900 exactly (`exp - iat` is 900 in the served request object).

- **The Change control is NOT suppressed when the customer holds no
  authenticator**, and the reason is stronger than friendliness:
  `getAuthenticatorCredentialState` cannot tell a usable credential from an
  unusable one. A credential issued before the bank started persisting `sub`
  reads as `active` and can **never** satisfy the ownership gate — there is no
  backfill — so a suppression check would hide the control from people who could
  use it and show it to people who cannot. The `unknownCredential` copy names
  the exact remedy and the authenticator tile is on the same page.

- **A new table with an FK to `users` or `accounts` MUST be deleted in
  `seed()`, or `pnpm seed` breaks the first time anything writes to it.**
  `createDb` sets `foreign_keys = ON`, and `seed()` deletes both parents — so
  `limit_change_sessions`, which has NOT NULL FKs to each, made the delete
  sequence throw partway through. One abandoned limit-change attempt was
  enough, and locally that is *every* attempt, because no local foundry
  declares `sparkassen_auth`.

  The damage was not the throw. `seed()` was not atomic, so it died having
  already destroyed every transaction, credential and card: the documented
  reset command left a dashboard with accounts and nothing else, and failed
  identically forever after. It is now wrapped in `db.transaction`, which is
  the real fix — the missing `delete` was only the first table to expose it,
  and `transaction_proofs` and `login_sessions` were latent behind it.

  Found by the final review, measured before being fixed, and it is exactly the
  class of defect a green suite cannot see: nothing tested `seed()` twice.

- **The MERCHANT's `seed()` had the mirror-image defect, and the obvious fix
  was wrong.** `order_items.product_id` references `products.id` with ON DELETE
  NO ACTION, so its `DELETE FROM products` threw `FOREIGN KEY constraint
  failed` the moment any order had ever been placed — which is every database a
  human has ever shopped against. Permanently: the documented reset command
  could never run again on that file.

  **Do not fix it the way the bank's was fixed.** Deleting `order_items` first,
  children-before-parents, contradicts that function's own contract — the
  merchant's `seed()` deliberately *preserves* orders and payment sessions
  ("runtime data, not fixtures"), while the bank's is allowed to destroy
  everything because "reset the demo" is the whole of its contract. The fix was
  to stop **removing** rows it is not permitted to remove: it now UPSERTS each
  fixture (`onConflictDoUpdate` on the primary key), so no row is ever deleted,
  no FK is ever violated, and an in-progress order survives. Verified on the
  real broken database: `pnpm seed` twice in a row, with 16 orders, 22
  order_items and 2 payment_sessions all intact afterwards.

  It is also now wrapped in `db.transaction`, for the reason the bank's is.
  Two of the four new tests were **green before the fix** and are the ones that
  matter most — they pin the contract the fix had to not break (a modified
  fixture is reset; repeated runs do not duplicate), so a future "simplification"
  back to delete-then-insert fails on the other two rather than passing quietly.

  One consequence, stated rather than coded around: a product no longer in
  `FIXTURES` now survives a reset. Nothing can produce one — `seed()` is the
  only writer of that table — so handling it would be an unreachable branch.

- **A 2xx is not a successful mint.** `FoundryClient.request` does
  `JSON.parse(text) as T` and throws only on a non-2xx or a non-JSON body, so a
  200 carrying `{}`, a null, or a renamed field leaves `minted.jwt` undefined
  with nothing raised — and `JSON.stringify` then silently DROPS `metadata`
  from the entry. Since foundry accepts an entry with no `metadata` (measured),
  that is the anti-goal shipping as a 200. `startLimitChange` checks
  `typeof minted.jwt === "string"` explicitly. The `metadataJwt: string`
  parameter is a compile-time claim an `as` cast makes on an untyped wire body,
  which is the same trap this file already records about `as` over `.json()`.

- **A DC API session has no URI, so a wallet failure needs a NEW session rather
  than a different rendering.** `selectLoginAffordance` answers `"qr"` or
  `"deep-link"` as soon as `dcError` is set, but both of the dialog's branches
  for those need a `uri` — which a DC API session never has. The dialog
  therefore lost its only button and showed no message at all, until the
  session expired five minutes later and the holder read copy blaming time for
  a dismissed wallet picker. `needsQrRecovery` is the predicate; the button
  POSTs a fresh `transport: "request_uri"` session.

  **`dcError` must NOT be cleared when that session arrives.** Clearing it is
  the obvious-looking thing and it sends the affordance straight back to the
  wallet button the holder just watched fail — verified in a browser, where the
  QR count went 0 → 0 instead of 0 → 1. Leaving it set routes the new session
  to the QR branch, and `needsQrRecovery` goes false on its own because the URI
  now exists. Nothing in the suite can see any of this: `.tsx` is matched by no
  vitest project here.

  Note `WalletLoginDialog` still has the identical gap. It was not touched —
  fixing it is a separate change to a separate flow — so a wallet failure
  during *login* still strands that dialog.

- **`daily_limit_cents` GATED NOTHING, and now it does.** This bullet said "there
  is no transfer feature in this demo to enforce it against", and the send-money
  transfer is that feature — `startTransfer` refuses an over-limit amount before
  the wallet opens and `applyTransfer` re-checks it before the debit. The limit
  change stopped being a demo of a number and became a demo of a control.
  `schema.ts`'s own doc comment has been corrected too. Unlike this repo's
  `credential_type_id` and `transport` widenings, which were TypeScript claims
  about untyped text columns, this one is a real `ALTER TABLE … ADD COLUMN`;
  drizzle-kit emitted a plain ADD rather than the unrunnable table rebuild it
  has produced twice before here, and the `0006` CREATE TABLE came out clean
  too. Both were applied to a real SQLite file before being committed.

### The send money transfer

- **The two money gates are checked TWICE, and the second check must not
  consume the session.** `startTransfer` refuses an over-limit or unaffordable
  amount *before* the row is written and before any foundry traffic: there is no
  reason to ask a human to approve something the bank has already decided to
  reject, and no reason to spend an ad-hoc mint on it. `applyTransfer` re-checks
  both against the **live** account, because either can move during the wallet
  round trip — and one of them can move *because of this app*, since a limit
  change in another tab can lower the limit underneath a transfer already in the
  wallet.

  A re-check refusal returns **before** the guarded UPDATE, leaving the session
  `verified` and therefore claimable. Put it after and one transient refusal
  destroys the holder's approval for nothing. Two tests pin the still-claimable
  half specifically, and one of them re-applies successfully after restoring the
  limit — asserting the refusal alone would pass with the session consumed.

  **Both gates are `>`, so equality passes.** A customer can send their whole
  balance, and an amount exactly equal to the daily limit is allowed. Four tests
  pin the boundary (two in start, two in apply) because `>=` is the natural
  typo and it silently forbids the last cent.

- **The limit and the balance are NOT part of what the holder signed, and that
  is why `transfer_sessions` has no amount snapshot.** `limit_change_sessions`
  carries `old_limit_cents` because it is half of the signed transition. Here
  everything signed — amount, name, IBAN, purpose — is already a column, so
  there is nothing to snapshot; the limit and the balance are *preconditions*,
  re-read rather than compared against a remembered value. Do not add an
  `old_balance_cents` by analogy with the limit change: it would turn a
  precondition into a signed term and refuse transfers that are perfectly fine.

- **Single-debit is enforced TWICE, independently.** The guarded
  `verified → applied` UPDATE's `.changes` decides the winner, and the
  `transactions` row is inserted with `idempotency_key = <session id>` against
  the unique index that column already carries. The two mechanisms fail
  independently, which is the point. `debits exactly ONCE across two applies`
  **restores the balance between the two calls** — leave the account short and
  the money gate refuses the replay, and the test then passes with the guarded
  UPDATE deleted.

  All three writes — the UPDATE, the balance decrement and the insert — plus the
  `transaction_id` write-back are in **one** `db.transaction`. Without it a
  throw partway leaves the session `applied` with no debit behind it, the retry
  answers 410, and the holder is told their transfer did not happen with no way
  to make it happen. Verified by squatting on the idempotency key and asserting
  the rollback left the balance, the state and the `transaction_id` untouched.

- **`value_type` goes on `amount` and on NOTHING else, and an invented one for
  the IBAN would refuse the whole presentation.** PaSO Proof Metadata §3.1 makes
  `value_type` optional and says an omitted one means plain text; PaSO View §3
  says a wallet **shall exclude** an entry whose declared `value_type` it does
  not support. Exclusion is of the *entry*, not the label — so a plausible-looking
  `iban` type is a hard refusal of the transfer, not a row that degrades to
  text. Three `not.toHaveProperty("value_type")` assertions are the load-bearing
  tests in `transfer-transaction-data.test.ts`.

  This is also why `TransferAdHocMetadata` is declared locally rather than
  reusing `LimitChangeAdHocMetadata`: that interface makes `value_type`
  **required** on every claim (both of its claims are amounts), which would make
  the required absence untypeable. `LocalisedName` and `LocalisedValue` *are*
  imported from there — those two genuinely are the same shape.

- **The IBAN is stored normalised and sent grouped in fours.** The column holds
  `DE89370400440532013000`; the payload carries `DE89 3704 0044 0532 0130 00`,
  derived at build time through the existing `formatIban`. The payload is what
  the holder *reads*, and the entire point of the consent screen is that they
  can compare it against what they typed — but there is still one stored source
  and one deterministic derivation, so the hash is stable. Do not add a second
  column for the formatted form: two columns for one IBAN can disagree.

- **`isValidIban`'s checksum is the whole reason the field is worth a consent
  screen.** Shape plus ISO 13616 mod-97, and *nothing* else — no country length
  table, no bank directory, no name/IBAN match, all explicit non-goals. A single
  transposed digit passes the shape regex and fails the checksum, which is
  exactly the typo a human is being asked to notice. The mod-97 is taken
  chunk-wise, **seven digits at a time**: a remainder is at most two digits, so
  each step evaluates at most nine digits and no `BigInt` is needed.

- **`parseAmountCents` is ONE regex over the trimmed string, and nothing is
  pre-stripped.** `^\d+([.,]\d{1,2})?$` rejects grouping separators, three
  decimal places and every sign character at once. Then integer arithmetic on
  the two halves, **never `parseFloat`** — a float round-trip is how `1.005`
  becomes 100 cents instead of being refused, and how a grouped `1.250,00`
  becomes €1.25, a silent hundredfold error in the one number a defrauded person
  is meant to check. A comma is accepted because the bank's UI is bilingual and
  a German speaker types `250,00`.

- **The ownership gate lives in the POLL, exactly as the limit change's does,
  and for the same reason.** Without it any valid Sparkassen Authenticator
  presentation could approve any signed-in customer's transfer. In apply it
  would need a second `getVerificationStatus` after the session had gone
  terminal and — worse — a stranger's valid presentation would drive the session
  to `verified`, showing the holder a success-shaped dialog that apply then
  rejects. `verified` must mean *the right person approved*. The binding gate
  sits between **reading** the `sub` and **resolving** it, and one test pins
  that order with a `sub` **no credential carries** plus a failing binding —
  the only input where the two orderings give different answers.

- **A thrown `getVerificationStatus` leaves the session PENDING, not failed.**
  One transient 503 inside a five-minute window must not destroy a holder's
  approval; the client's consecutive-failure counter is what gives up.
  `refreshLimitChangeState` behaves identically. `foundry_unavailable` is still
  a real `failure_reason` — `startTransfer` writes it when the verification
  *request* throws, which is a different event.

- **`applyTransfer` resolves the authenticator `sub` from `approved_by_user_id`
  rather than from a column, and the limitation is real.** §7.1's columns are
  what the holder signed plus session machinery, so the approving credential is
  not among them; `approvingAuthenticatorSub` re-resolves it from the customer
  the poll already settled, newest first. The gate guarantees that customer is
  the one who started the session, so this can never name a *stranger's*
  credential — what it does not guarantee is **which** of that customer's
  authenticators, if they hold more than one. In this demo they hold one, and
  the weaker claim the ledger row makes is "an authenticator this customer holds
  stands behind this debit".

- **The debit is a NEGATIVE `amount_cents`, with the recipient in
  `counterparty` and the purpose in `reference`** — the same shape
  `processPayment` writes, so the transfer appears in the existing ledger with
  no new rendering. There is **no credit side**: the recipient is external and
  nothing is credited anywhere.

- **The dialog opens on a FORM, and `startFailed` outranks `state === null`.**
  The limit change shipped this bug once: checking `state === null` first made a
  failed start render the chooser again — the holder pressed the button, it
  greyed out for a moment and came back, with no message anywhere. That is
  *every* local attempt, since no local foundry declares `sparkassen_auth`.
  `selectTransferPhase` therefore consults `startFailed` before the null check,
  and a test pins it by name.

- **`verified` is still `waiting`, not `success`.** No money moves until the
  client's POST to `…/apply` returns 2xx, and apply can still refuse with
  `limit_exceeded` or `insufficient_funds`. Showing success on `verified` would
  tell a holder their money had gone before the debit was written. A successful
  apply outranks everything after it, so a late poll failure cannot un-debit
  money that is already gone.

- **`limit_exceeded` and `insufficient_funds` reach the dialog ONLY through a
  non-2xx response body**, never through the session's `failure_reason` — the
  poll structurally cannot write either. A dialog fed only the session's reason
  would leave both strings dead and show the generic "could not be verified" for
  the two failures a holder can actually act on. `transferFailureKey` takes a
  plain string for exactly that reason, and the dialog feeds it
  `startError ?? applyError ?? value?.failureReason`.

- **The QR recovery works here, and it was verified by clicking.** The dialog
  imports `needsQrRecovery` from `limit-dialog-state.ts` and
  `selectLoginAffordance` from `login-dialog-state.ts` rather than copying
  either. **`dcError` must NOT be cleared** when the recovery session arrives —
  measured in a real browser: with the flag left set the QR count goes 0 → 1 and
  the recovery button withdraws itself (because `needsQrRecovery` goes false once
  the URI exists); clearing it would route the affordance straight back to the
  wallet button the holder just watched fail.

- **`SendMoneyRow`'s `dailyLimitCents` and `balanceCents` are for DISPLAY
  ONLY.** They render a line under the amount field so the holder knows the
  ceiling before typing. They deliberately gate nothing in `.tsx`: both refusals
  belong to the server, which re-reads the live account, and a money comparison
  in a file no vitest project matches is a decision with no test.

- **`transfer_sessions` is deleted FIRST in `seedWithin`** — before
  `limit_change_sessions` — because it references `users`, `accounts` **and**
  `transactions`, so it is the deepest child in that sequence. The migration
  (`0007`) came out as a clean plain `CREATE TABLE` with all four FKs and no
  CHECK on `state`/`transport`, was hand-read before committing, and was applied
  to a real SQLite file with `pnpm seed` run twice.

### The phone number change

- **NO `value_type` ON EITHER CLAIM, and inventing one is the single most
  likely way to break this feature.** PaSO Proof Metadata §3.1 makes
  `value_type` optional and defines an omitted one as plain text; PaSO View §3
  says a wallet **shall exclude** an entry whose declared `value_type` it does
  not support — the **entry**, not the label. There is no registered value type
  for a telephone number, so a plausible-looking `"phone_number"` or `"e164"`
  is a hard refusal of the whole presentation: the holder reads *"Transaction
  can't be displayed"* and the change cannot be approved at all.

  This is why `PhoneChangeAdHocMetadata` is declared **locally** rather than
  reusing `LimitChangeAdHocMetadata` or `TransferAdHocMetadata`: both of those
  make `value_type` **required** on every claim, which would make the required
  absence untypeable. `LocalisedName` and `LocalisedValue` *are* imported from
  `limit-transaction-data.ts` — those two genuinely are the same shape. Two
  `not.toHaveProperty("value_type")` assertions are the load-bearing tests, and
  the deployed foundry's served request object was checked for the same thing.

- **The number is stored VERBATIM — trimmed, internal whitespace collapsed to
  one space, and nothing else.** No E.164 canonicalisation, no re-grouping. The
  column, the signed `transaction_data` payload and the dashboard row are the
  same string with **no derivation between them**, which is a deliberate
  contrast with the transfer (one stored IBAN, one specified grouping rule).
  There is no such rule for a telephone number: German mobile grouping is
  conventional, varies by prefix length, and a wrong guess shows the holder a
  number that does not look like the one they typed.

  The accepted cost, stated rather than coded around: `+49 171 5555555` and
  `+491715555555` are different strings here. Nothing compares two numbers for
  equality except `phone_unchanged` and the stale-snapshot gate — and the
  latter compares a stored string against *the same stored string*, so it uses
  **exact equality deliberately**, not `isSamePhoneNumber`. A digits-only
  comparison there would let a reformat pass as "unmoved" while the holder had
  approved a transition from the old formatting.

- **`phone_unchanged` compares DIGITS ONLY, and it is the one place a number is
  normalised beyond whitespace.** Strip everything but `+` and the digits from
  both sides. Without it, retyping the stored number without its spaces passes
  the gate and the wallet then asks a human to approve a change from
  `+49 171 5555555` to `+491715555555` — two renderings of one number, which is
  exactly the screen this feature exists to make meaningful. It cannot leak
  into the payload: it feeds a boolean and never a value that is stored or sent.

- **`isValidPhoneNumber` is ONE regex over the collapsed string**,
  `^\+[0-9](?:[0-9 ]*[0-9])?$`, then 7–15 digits once spaces are removed.
  Nothing is pre-stripped before it, for the reason `parseAmountCents` records.
  The leading `+` is **required by decision**: a demo whose point is a human
  comparing two numbers on a screen should not also ask them to reconcile
  `0171 …` against `+49 171 …`. Explicit non-goals: no country-prefix table, no
  carrier lookup, no reachability check, no mobile-vs-landline check. It is a
  type predicate (`value is string`) so `startPhoneChange` can narrow an
  `unknown` straight off the wire without a cast.

- **`users.phone_number`, not an `accounts` column** — a customer has one
  mobile number however many accounts they hold, which is the opposite of
  `daily_limit_cents`. That is why this flow has **no account id anywhere**:
  `loadSession` scopes two ways rather than three, and the routes are
  `/api/profile/…` rather than `/api/accounts/[id]/…`. Do not invent an account
  to match the limit change's URL shape. It is a real `ALTER TABLE … ADD`
  (`0008`, a clean plain ADD, read before committing); the DEFAULT only
  backfills a developer's pre-existing rows, because `seed()` re-inserts every
  user. It is a real German prefix rather than an empty string because a NOT
  NULL empty string renders a blank "Current mobile number" on the consent
  screen, which is the design's first anti-goal. Deliberately **not** in the
  session cookie: a 12-hour cookie would serve a stale number the moment this
  works.

- **`phone_change_sessions` MUST be deleted in `seedWithin`**, like
  `limit_change_sessions` and `transfer_sessions` before it. It has a NOT NULL
  FK to `users`, `createDb` sets `foreign_keys = ON`, and `seed()` deletes
  `users` — so one abandoned attempt would make `pnpm seed` throw partway
  through, and locally that is *every* attempt because no local foundry
  declares `sparkassen_auth`. It references only `users`, so it may go anywhere
  before that delete. Two tests cover it, one in each file. The migration
  (`0009`) came out as a clean plain `CREATE TABLE` with both FKs and no CHECK
  on `state`/`transport`, was hand-read, and was applied to a real SQLite file
  with `pnpm seed` run twice.

- **The ownership gate lives in the POLL, exactly as the limit change's and the
  transfer's do.** Without it any valid Sparkassen Authenticator presentation
  could change any signed-in customer's number — which is the pivot of nearly
  every account takeover. The binding gate sits between **reading** the `sub`
  and **resolving** it, and one test pins that order with a `sub` **no
  credential carries** plus a failing binding: the only input where the two
  orderings give different answers.

- **The stale-snapshot gate comes BEFORE the guarded UPDATE**, and the test
  that proves the single write **restores the number between the two applies**.
  Leave it changed and the stale-snapshot gate refuses the replay on its own,
  and the test then passes with the guarded UPDATE deleted. A separate test
  re-applies successfully after restoring the number, which is what proves a
  refusal leaves the session claimable rather than consumed.

  The compare-and-swap on `users.phone_number` is **unreachable from any test
  in this suite** — within one process better-sqlite3 is synchronous and the
  pre-check and the CAS test the identical condition — and says so in a
  comment, exactly as `applyLimitChange`'s does. What IS tested is the property
  it serves: a SQLite `BEFORE UPDATE` trigger aborts the second write and the
  first does not survive it, which covers *any* failure of the second write
  rather than only a CAS miss.

- **`phone_changed`, `invalid_phone` and `phone_unchanged` reach the dialog
  ONLY through a non-2xx response body**, never through the session's
  `failure_reason` — the poll structurally cannot write any of the three. A
  dialog fed only the session's reason would leave all three strings dead and
  show the generic "could not be verified" for the failures a holder can act
  on. `phoneFailureKey` takes a plain string for that reason, and the dialog
  feeds it `startError ?? applyError ?? value?.failureReason`.

- **The first phase is named `form`, not `choose`.** This dialog asks for a
  value rather than offering a choice, and two modules in one codebase using
  one name for two different first screens is how a reader starts assuming they
  are interchangeable. `startFailed` outranks `state === null` as everywhere
  else, and `verified` is still `waiting` — no number changes until apply
  returns 2xx, and apply can still refuse with `phone_changed`.

- **The field is ONE input, pre-filled with the number in force.** The
  customer's own choice over a read-only "current" line plus an empty "new"
  one. The consequence is accepted: the old value disappears as soon as they
  type, and the only place both numbers appear together is the wallet — which
  is where the comparison is supposed to happen. `ProfilePanel` renders the
  number itself rather than delegating to `PhoneNumberRow`, so it comes off the
  server render and `router.refresh()` updates it; `AccountPanel` and
  `AccountLimitRow` split the same way for the same reason.

- **The Change control is NOT suppressed when the customer holds no
  authenticator**, for the reason `AccountLimitRow` documents at length:
  `getAuthenticatorCredentialState` cannot tell a usable credential from an
  unusable one, so a suppression check would hide the control from people who
  could use it and show it to people who cannot.

- **The QR recovery works here, and it was verified by clicking.** `dcError`
  must **not** be cleared when the recovery session arrives. Measured in real
  headless Chrome against the deployed foundry:
  `navigator.credentials.get()` **rejected** within the window (as the
  send-money flow saw, and unlike the limit change, where it neither resolved
  nor rejected within 8 seconds), the dialog offered **Show QR code**, and
  clicking it took the QR count **0 → 1** while the recovery button withdrew
  itself. Do not generalise either observation into a claim about Chrome;
  record which one you saw.

### Credentials and credential types

- **Display metadata is DPC-only.** `foundry-issuer/src/create_offer.rs` gates
  both `offer_display` and `credential_response_display` on
  `ct.vct == "com.emvco.dpc.card"` and *rejects* them for every other credential
  type. A non-DPC credential's wallet appearance can therefore come only from
  foundry's static `display:` config — the issuer cannot influence it. Sending
  the bank's card display metadata on an `av-sparkasse` or `sparkassencard`
  offer would turn every issuance into a `failed` row. `sendsDpcDisplayMetadata`
  in `lib/credential-types.ts` is the guard, and it is a named predicate with
  its own test rather than an inline comparison precisely because the failure is
  a `failed` row and not a card missing its artwork.

- **There are THREE payment credentials but only TWO girocard formats, and
  conflating those two questions is a visible defect.** `CARD_FORMAT_TYPE_IDS`
  (`com.emvco.dpc.card`, `sparkassencard`) is what the girocard tile and
  `CardDto.formats` read; `PAYMENT_CREDENTIAL_TYPE_IDS` is that list plus `wero`
  and is what the debit guard and the card route's parser read. They were the
  same list while the girocard was the only instrument. Scoping `listCards` to
  the wider one makes the *girocard's* face read "In wallet" because a Wero
  credential exists — and unlike an age credential, a Wero row genuinely carries
  a `card_id`, so the card-scoped query really would sweep it in. Verified in a
  real browser: with an `active` Wero row present the girocard tile still reads
  `Nicht im Wallet` with no stars and both its buttons intact.

- **Wero is a payment credential with ONE button, and it reuses the Sparkasse
  card's claim set.** `wero` needed no new route, no new issuance function and no
  new claim builder: admitting it to `PAYMENT_CREDENTIAL_TYPE_IDS` is the whole
  of what makes `POST /api/cards/{id}/credential` accept it, and
  `startIssuance`'s existing non-DPC branch already mints a bare-UUID join key,
  builds `{ sub, masked_iban, psu_id }` and suppresses the display metadata.
  That claim set is **confirmed** as of 2026-08-24: the deployed foundry declares
  `wero` with vct `https://creds.digitallabor.dev/vct/wero` and requires exactly
  `sub` and `masked_iban` (`psu_id` optional) — the three the bank already sends.
  It is offered for the EUDI
  Wallet only, which is why `WeroCredentialTile` has no `formats` record and no
  `FLAVOUR` map: those exist on the other two tiles because two buttons can lie
  to each other about what the other issued, and there is no second button here.

- **`.card-object-wero`'s overrides are corrections, not decoration.**
  `.card-object` is tuned for white printing on dark red artwork, and Wero's face
  is a flat `#fdf494` ground, so four of its declarations are wrong here rather
  than merely off-key: `color: #fff` (invisible type), the `box-shadow`'s
  `color-mix(--color-primary 70%, black)` (a **red** cast under a yellow card —
  Sparkasse red is the girocard's colour, not this instrument's), `.card-label`'s
  `rgb(255 255 255 / 0.62)` (invisible, not faint) and `.card-iban`'s
  `text-shadow` (smears dark glyphs on a flat ground). The neutral shadow reuses
  `rgb(16 24 40)`, the ink the inherited contact shadow already uses, so the two
  layers agree rather than merely both being dark.

- **A card face carries EU stars OR a brand mark, never both.** The corner fits
  one. The girocard draws `.card-stars` there; Wero draws `.card-brand` — its
  wordmark, `public/wero-logo.svg`, an `<img>` served verbatim because the file
  carries two `<linearGradient>` ids that inlining would expose to collision. The
  consequence is deliberate: a brand mark is present in *every* state, so Wero's
  `active` is reported by the badge beside the tile alone, exactly as the age
  credential's is. The age face has neither — its artwork prints its own wordmark
  in that same corner.

- **Wero's ground is `#fdf494` and nothing else, which takes TWO declarations
  beyond the colour.** Both were defects reported from a browser, not
  theory. `background-image: none` is required: omitting the property does not
  clear it, and `.card-object` sets `url("/card-face.webp")`, so the girocard's
  photograph shows through under the yellow. And
  `.card-object-wero[data-state="none"]` must set `filter: none`, because the
  shared `saturate(0.82)` sits back a *photograph* on the girocard but simply
  dulls a flat brand colour here. The affordance that filter provided is carried
  by the badge and the button copy instead — where the age face already leaves
  it. There is no `wero-face.svg`: the deleted asset's wordmark would only have
  printed the mark twice.

- **The bank dashboard's first section is *Payments*, not *Cards*.** It holds the
  girocard tiles and the Wero tile; *Credentials* holds the age attestation and
  the Sparkassen Authenticator. The catalog key was **renamed**
  `dashboard.cards` → `dashboard.payments`
  rather than re-worded in place — a key called `cards` holding "Payments" is the
  drift this catalog is strict about. en `Payments`, de `Zahlungsmittel`.

- **The Sparkassen Authenticator is the THIRD disjoint capability, and its
  claim set is ONE claim.** `sparkassen_auth` (underscore — foundry's spelling,
  not a choice) attests that the holder is an authenticated customer and nothing
  else: `{ sub: randomUUID() }`, minted per issuance, sent, **and — since wallet
  login — persisted** to `credential_id`. Still fresh per issuance, so two of
  these credentials cannot be correlated to each other by anyone; what changed is
  that the *bank* can now link a presentation to the customer it issued to, which
  is exactly what logging in requires. A credential issued **before** that change
  has an unrecoverable `sub` and can never log in — there is no backfill. It is in
  **none** of `CARD_FORMAT_TYPE_IDS`, `PAYMENT_CREDENTIAL_TYPE_IDS` or
  `AGE_CREDENTIAL_TYPE_IDS`; `isAuthenticatorCredentialType` is its predicate
  and `credential-types.test.ts` pins the disjointness in both directions
  against both other predicates. That matters because one of the three gates
  money: `payments.test.ts` proves an `active` `sparkassen_auth` row carrying a
  non-NULL `credential_id` is still refused with `unknown_credential`.

  Unlike Wero it needed its own route and its own issuance function.
  `POST /api/credentials/authenticator` and `startAuthenticatorIssuance` exist
  because Wero could reuse the card route only by virtue of being *payable* —
  a Wero row hangs off a `card_id` so `processPayment` can resolve an account.
  This credential has no card at all (`cardId: null`, `credentialId: null`,
  the age credential's row shape), so the card route would reject it and
  `startIssuance`'s IBAN join has nothing to do. Its route deliberately has **no
  body parser**: one format means nothing to name, so a parser would add a 400
  branch no caller can reach.

  The claim set is **confirmed** as of 2026-08-24, and is no longer the
  assumption this file recorded. `dl-infra-k8s/foundry/foundry_config.yml`
  declares `sparkassen_auth` with vct
  `https://creds.digitallabor.dev/vct/sparkassen_auth` and exactly one claim —
  `path: [sub]`, `required: true`, `selectively_disclosable: false` — so it wants
  `sub` and wants only `sub`. It is also the subject of
  `SPARKASSEN_AUTH_QUERY_ID` and `login-checks.ts`: the same id names a *named
  query* whose DCQL credential query id is likewise `sparkassen_auth`, and the
  bank keeps those as two separate constants because nothing forces the two
  registries to agree.

- **The wallet login sends `transaction_data`, and REQUIRES the binding back.**
  This file and `startLoginSession`'s docstring both used to say the opposite —
  "no `transaction_data`, because that binds an AMOUNT to a presentation and a
  login has none" — and the premise was wrong, not just the conclusion.
  `transaction_data` binds *whatever the holder is approving*; OpenID4VP leaves
  the `type` open precisely so a non-payment approval can name itself. For a
  login the thing approved is the moment, so `buildLoginTransactionData`
  (`lib/login-transaction-data.ts`) sends one entry of type
  `urn:paso:sca:dev.digitallabor:login:1` carrying a single
  `payload.login_datetime`.

  Without it a verified `vp_token` is a bearer token for this bank's session
  cookie for as long as the credential lives — **365 days** for
  `sparkassen_auth`, not 12 hours. That is why `refreshLoginSessionState` gates
  on `passedLoginBinding` and does not merely send the entry: sending a datetime
  the bank never confirms was signed over buys exactly nothing. The accepted
  cost is stated plainly — a wallet that ignores `transaction_data` can no
  longer log in at all, and since no wallet has ever answered this query, that
  risk ships unmeasured.

  `credential_ids` is `["sparkassen_auth"]`, which is the *DCQL query id* and
  reuses `SPARKASSEN_AUTH_QUERY_ID` rather than the credential type constant —
  the two are deliberately separate constants that happen to share a spelling,
  and foundry validates this list against the resolved query. The datetime is
  `2026-08-25T16:45:00Z`: UTC, seconds precision, **truncated not rounded**, and
  the `Z` is mandatory. It is hashed byte-for-byte, so `.999` must stay `:00`
  rather than ticking forward; and a bare `2026-08-25T16:45:00` looks local
  while being UTC, which is how a wallet shows a login an hour off. `loginDatetime`
  takes the instant rather than reading the clock so the value is a pure
  function of `startLoginSession`'s existing `now`.

  Verified against the deployed foundry 2026-08-25, request leg only: the real
  payload is HTTP **200**, a bogus `credential_ids` entry is HTTP **400**
  `transaction_data[0] references credential id '<id>' which is not present in
  the DCQL query` (so the 200 is evidence, not serde dropping a field), and the
  request object served at `request_uri` carries the entry base64url-encoded,
  decoding byte-exact to what was sent, against a DCQL query whose only
  credential id is `sparkassen_auth`. Note what that last point confirms: we
  send **plain JSON** and foundry does the OpenID4VP §8.4 encoding itself.

- **`#EA0016` is NOT `--color-primary`, despite what this file's CSS said for
  months.** Measured 2026-08-24: `--color-primary` is
  `oklch(0.6279 0.2576 29)` ≈ **`#ff0004`**, while `#EA0016` is
  `oklch(0.5892 0.2405 27.5)` — visibly darker and less saturated. The comment
  above `.card-object-av` asserted the token *was* `#EA0016`; it has been
  corrected. The consequence is load-bearing: `.card-object-auth` states the hex
  literally and must never be "simplified" to `var(--color-primary)`, which
  would silently change the card's colour. `.card-object-av`'s `#ff0000` is
  nearly the token by coincidence, not by intent.

- **`.card-object-auth` needs exactly TWO declarations beyond the colour, and
  both are the lessons Wero's face already taught.** `background-image: none`,
  because omitting the property does not clear `.card-object`'s
  `url("/card-face.webp")` and the girocard's photograph would show through the
  red; and `filter: none` on `[data-state="none"]`, because `saturate(0.82)`
  sits back a *photograph* on the girocard but merely dulls a flat brand colour.
  Nothing else is overridden — unlike Wero's face, the inherited white `color`
  is correct on this ground and the inherited box-shadow's red cast is this
  instrument's *own* colour rather than a borrowed one.

- **The authenticator face reuses the `SparkasseLogo` component, not a new
  `public/` asset.** The mark is drawn in `currentColor` inside `.card-brand`,
  and `.card-object` sets `color: #fff`, so it is already white on the red
  ground; a white-filled copy of the same path in `public/` would be a second
  source of truth for one glyph. (Contrast `wero-logo.svg`, which is an `<img>`
  precisely *because* inlining it would expose two `<linearGradient>` ids to
  collision — this glyph has no gradients.) Height-only sizing, since the mark
  is portrait at 0.769. Being a brand mark, it takes the corner the EU stars
  would occupy, so this face carries **no stars** and `active` is reported by
  the badge alone — the same trade Wero and the age face already make.

  The name is drawn as *type*, in the opposite corner: `.card-wordmark`
  (top-left) prints "Authenticator" as real text, because unlike the girocard
  (photograph) and the age credential (SVG) this face has no artwork to carry a
  name. That is also the one wordmark in this app a screen reader can reach. It
  is deliberately NOT `.card-label`, which is a 0.62-alpha field caption — a
  wordmark set as a caption reads as a label for whatever sits below it. Beyond
  that, only the holder's name is drawn over the ground: no IBAN, because this
  credential attests an identity and printing an account number would claim
  something it does not carry.

- **The girocard is issued in TWO payment formats, and they share no claims.**
  `com.emvco.dpc.card` declares `{ credential_id, network, card_id }`;
  `sparkassencard` (vct `https://creds.digitallabor.dev/vct/sparkassencard`)
  declares `{ sub, masked_iban, psu_id }`. Not a superset, not a rename. Both
  are payable, so `processPayment` asks `isPaymentCredentialType` rather than
  naming one type. `lib/payment-claims.ts` owns the per-format claim shape and
  is the only place that can assert the negatives — that a DPC never carries a
  `psu_id`, and that neither format ever discloses a full IBAN.

- **`psu_id` is the Sparkasse card's join key, and it lands in the same
  `credential_id` column.** The DPC spells that role `credential_id`; there is
  one lookup in `processPayment` either way, which is the whole reason the
  column is not per-format. `mintJoinKey` picks the shape: the DPC keeps the
  `dpc_`-prefixed base64url form, `sparkassencard` gets a bare `randomUUID()`
  because its vct declares a UUID and a prefix there would be malformed. `sub`
  is minted per issuance, sent, and never persisted — nothing resolves a
  credential by it.

- **`masked_iban` is `DE** **** 1234`, and its four digits come from
  `ibanLastFour`.** Not a second `slice`: the Sparkasse card's `masked_iban` and
  the DPC's `card.last_four` must show the same digits, so they share one tested
  derivation — which also means `maskIban` inherits its throw-on-non-numeric-tail
  guard. The mask is a fixed shape rather than one `*` per hidden character; a
  variable-length mask would leak the IBAN's length, which identifies the
  issuing country's format.

- **The card tile's two buttons need per-format state, or they lie.**
  `CardDto.formats` is a `Record<CardFormatTypeId, CardCredentialState>`
  alongside the combined `credentialState` — `CardFormatTypeId`, not
  `PaymentCredentialTypeId`, since Wero joined the latter. Without it, adding the card through
  one button flips the other's label to "add again" for a credential that was
  never issued in that format. The combined state is what draws the EU stars —
  the card is in a wallet, and the face has no opinion about which format got it
  there. Both come from `pickLiveCredential` applied at two scopes rather than
  from a second rule for combining per-format answers.

- **`credential_type_id` has NO CHECK constraint, so widening it needs no
  migration.** The column is plain `text`; the drizzle `enum:` is a TypeScript
  claim about the data, not a database one. Verified against
  `0001_even_bloodscream.sql`. Adding `sparkassencard`, `av-sparkasse`, then
  `wero`, then `sparkassen_auth` was a one-line schema edit and zero SQL each
  time.

- **The copy maps are keyed by what the copy varies with, NOT by credential type
  id.** `FACE_COPY` is keyed by `CredentialKind`
  (`card | age | wero | authenticator | creditworthiness`) because
  one tile shows one badge for all of its formats; `DIALOG_COPY` is keyed by
  `IssuanceFlavour`
  (`card-eudi | card-google | age-eudi | age-google | wero-eudi |
  authenticator-eudi`) because
  a dialog reading "Add card to EUDI Wallet" over a handover started from a
  Google Wallet badge is a visible defect. Keying either by type id would
  duplicate every string in both locales and let the formats drift. `wero` is a
  *kind* rather than a third `card` format precisely because its copy has to name
  it, and there is no `wero-google` flavour — that would be copy for a button
  that does not exist. **No** credential's `active` explain names a wallet: the
  card's and the age credential's because each can arrive through either of its
  tile's two buttons, and Wero's — which has only one button, so naming EUDI
  Wallet there would be defensible — because an OpenID4VCI offer is answered by
  whichever wallet the device hands it to, and the bank never learns which.

- **The Google Wallet badge has no "add again" state.** It is Google's artwork
  and its text is drawn as SVG paths, so `walletActionLabel`'s three-way choice
  has nowhere to render. Both tiles carry one, so both have a format whose
  button cannot report its own state; the tile's badge beside it is what does.
  `AddToGoogleWalletButton` is a sibling of
  `AddToWalletButton` rather than a `variant` on it: that component's contract
  is a resolved `label` *string* inside `.btn.btn-primary`, and this one's
  `label` is the accessible name only (`aria-label` plus the image's `alt`).
  Sized by height alone (`h-11 w-auto`) — Google's brand guidelines forbid
  altering the badge's proportions or colours.

- **A `credentials` row needs neither a card nor a `credential_id`.**
  `credentialTypeId`
  (`com.emvco.dpc.card | sparkassencard | wero | sparkassen_auth | av |
  av-sparkasse | pid | bank-id | creditworthiness`)
  is the discriminator and defaults to the DPC type, so an insert that forgets
  it silently becomes a payment credential. `processPayment` refuses anything
  that is not a *payment* row with a card — three independent ways, one of which
  is that SQL never matches `credential_id = <string>` against NULL. That guard
  is `isPaymentCredentialType`, not a comparison against one id: widening it to
  admit `sparkassencard` and then `wero` was the point, and both age formats are
  still refused even though the column holds them.

- **The age credential is issued in TWO formats, and they share ALL their
  claims.** `av-sparkasse` is the EUDI button's format; `av` is the Google
  Wallet badge's. Neither is `eu.europa.ec.av.1` — that is the mdoc docType
  configured on foundry's side, not an id the admin API takes. Unlike the two
  card formats, which share no claims at all, these two send byte-identical
  `AV_CLAIMS`: they are one attestation in two wrappers, which is why there is
  no age equivalent of `payment-claims.ts` and why `startAvIssuance` takes the
  type as a parameter rather than branching on it. `isAgeCredentialType` is the
  predicate, deliberately disjoint from `isPaymentCredentialType` — an id
  answering true to both would let an age attestation authorize a debit.

- **`av` is no longer a legacy spelling — it is a live format.** It used to be
  the pre-`av-sparkasse` id that nothing issued and `getAgeCredentialState`
  ignored, so a leftover row read as "not in wallet". It now resolves as the
  Google Wallet format, so a **pre-existing `av` row reads as in-wallet**. That
  is a visible behaviour change on old data, and it is correct: the row does
  describe an age credential in a wallet.

- **The age tile's two buttons need per-format state, for the same reason the
  card's do.** `AgeCredentialDto.formats` is a
  `Record<AgeCredentialTypeId, CardCredentialState>` alongside the combined
  `state`. Both come from `pickLiveCredential`/`stateOf` applied at two scopes,
  exactly as `listCards` does it — not from a second rule for combining
  per-format answers. The combined state is what the badge and the face draw:
  the credential is in a wallet, and the face has no opinion about which one.
  That is also why the age tile's `active` explain stopped naming EUDI Wallet.

- **Issuance is repeatable, and an `active` row outranks a newer `offered`
  one.** Nothing behind the UI ever forbade a second issuance — neither route
  guards on state, and both `startIssuance` and `startAvIssuance` just insert
  another row — so the bank offers "add again" on a credential that is already
  in the wallet. A credential's formats are independent under this rule: neither
  supersedes the other, and `CardDto.formats` / `AgeCredentialDto.formats` are
  what keep their buttons from claiming credit for each other's work. `pickLiveCredential` in `lib/queries.ts` is what makes that
  safe: the plain "newest non-failed row wins" rule it replaced meant one
  abandoned re-issue wrote an `offered` row that outranked the `active` one
  *forever* (nothing in this project clears an offered row), and the tile then
  read "Not in wallet" for a credential demonstrably in the wallet. Observed in
  a real browser. Newest still wins within a state, so a completed re-issue
  does supersede its predecessor.

- **The button label is a decision, so it lives in `.ts`.**
  `walletActionLabel` (`lib/credential-copy.ts`) chooses between "add",
  "add again" and "preparing"; `AddToWalletButton` takes a resolved `label`
  string and has no locale. Same reason as `cardFaceState`: vitest is
  `environment: "node"` with `include: ["src/**/*.test.ts"]`, so a ternary in a
  `.tsx` file is untested. It also means the card, age and Wero tiles cannot
  disagree about the wording. It governs the EUDI button only — see the Google
  Wallet badge bullet above for why the badge has no label to choose.

- **Note the local foundry config's *named queries* already reference `av`**,
  which makes its absence as a *credential type* easy to misread as present.
  They are different registries; a named query naming `av` does not declare it.

- **All five of `sparkassencard`, `wero`, `sparkassen_auth`, `av-sparkasse` and
  `av` ARE now declared — on the DEPLOYED foundry, and still on neither local
  one.** The operator's task described here is done. Re-measured 2026-08-24
  against `https://foundry.digitallabor.dev` (admin API via
  `kubectl -n foundry port-forward svc/foundry`), `POST /admin/issuance/offers`,
  the endpoint `createIssuanceOffer` posts to: `sparkassen_auth` with its real
  `{ sub }` claim is HTTP **200** with a live `credential_offer`, and every other
  id fails on *claim validation* — `{"error":"claim validation failed: missing
  required claim '<name>' for credential_type '<id>'"}` — never on
  `unknown credential_type_id`. That distinction is the whole measurement: the
  probe deliberately sent a bare `{ sub }` for all of them, so a declared type
  must complain about the claims it wants and an undeclared one about itself.
  Only `eu.europa.ec.av.1` is still unknown, and correctly so — it is an mdoc
  docType, never an admin-API credential type id.

  What each declared type wants, read off `dl-infra-k8s/foundry/foundry_config.yml`
  and consistent with those errors: `sparkassencard` and `wero` require
  `sub` + `masked_iban` (`psu_id` optional); `sparkassen_auth` requires `sub`
  alone; **both** `av-sparkasse` and `av` require `age_over_16` AND
  `age_over_18`, and both are `dc+sd-jwt` on the *same* vct
  `https://creds.digitallabor.dev/vct/av`. The bank's `AV_CLAIMS` already sends
  both booleans, so nothing is mismatched — but note the consequence for the
  merchant: both bank age formats answer the `av_sdjwt` DCQL query, and nothing
  the bank issues can answer `av_mdoc`, which wants an `mso_mdoc` of docType
  `eu.europa.ec.av.1` from some other issuer.

  The **local** `../foundry/config.yaml` is unchanged and still declares exactly
  three types — `pid`, `com.emvco.dpc.card` and `eu.europa.ec.av.1` — so every
  statement above holds only against the deployed instance, and a local `pnpm
  dev` still degrades each of these to a visible `failed` row (observed: clicking
  each age button wrote one `failed` row of the matching type, and Wero's one
  button wrote a `failed` `wero` row carrying `card_anna` and a bare-UUID join
  key; in the browser that is the tile's own inline
  `Angebot konnte nicht erstellt werden.` with **no dialog**, since
  `IssuanceDialog` only mounts once a 2xx offer exists).
  `com.emvco.dpc.card` is declared on both, and its issuance was
  verified end-to-end: HTTP 200, a real `openid-credential-offer://` deep link,
  and the display metadata echoed back in `credential_offer.display`.

- **The merchant accepts ANY of the THREE payment credentials, and the join key
  is per-format.** `selectNamedQuery` resolves foundry's `payment` / `payment_av`
  named queries (2026-08-24, replacing `dpc` / `dpc_av`). Each declares all three
  payment credentials as the options of one required `credential_sets`
  entry — `[[dpc], [sparkassencard], [wero]]` — so a holder of any can pay, and
  `transaction_data.credential_ids` is
  `["dpc", "sparkassencard", "wero"]` — naming a subset leaves the amount unbound
  whenever the wallet answers with one of the others. `extractCredentialId`
  (`apps/merchant/src/lib/checks.ts`) reads `credential_id` from a `dpc` answer
  and `psu_id` from a `sparkassencard` or `wero` one: a **map keyed by query id,
  never a fallback chain**. For `dpc` that is because the claim sets are disjoint
  and a claim-name collision must not decide who gets debited; for
  `sparkassencard` vs `wero` it is stronger than that — their claim sets are
  *identical*, so the query id is the only thing that tells them apart at all.
  `passedTransactionDataBinding` and
  `extractCredentialId` resolve **one** payment credential through a single
  shared helper, so the amount can never be bound to one card while the debit is
  keyed to another — which also means there is no "try the next payment
  credential" fallback when the resolved one's binding check failed.

- **A payment credential the merchant does not name is a DECLINE, not a gap —
  this is how every Wero payment broke.** Reported from a real wallet on
  2026-08-24: a `sparkassencard` checkout succeeded while a Wero one showed
  `The amount could not be confirmed against your wallet's approval.` The
  deployed foundry config had gained `wero` — as a credential type *and* as a
  third option in both named queries' `credential_sets` — and neither of the
  merchant's two lists had been widened with it. Two independent defects, and
  fixing only the second would have been worse than the bug:

  1. `PAYMENT_JOIN_KEY_CLAIM` in `checks.ts` knew only `dpc` and
     `sparkassencard`, so `findPaymentCredential` resolved **nothing** in a
     Wero-only verdict, `passedTransactionDataBinding` failed closed as designed,
     and `payment-sessions.ts` wrote `transaction_data_binding_failed` — the
     exact string the shopper saw.
  2. `buildTransactionData`'s `credential_ids` named only those same two.
     `transaction_data` binds **only** to the credentials it names, so a Wero
     KB-JWT carries no `transaction_data_hashes` and foundry genuinely cannot
     report the binding as passed on it.

  So the two lists are widened **together**, always: the first decides whether
  the amount can be confirmed, the second whether the merchant can tell the bank
  who to debit. Widening only the join-key map turns a decline into a settlement
  against an *unbound* amount, which is the one outcome `transaction_data` exists
  to prevent.

  Verified against the deployed foundry, not just in tests: the new payload is
  HTTP 200 under both `payment` and `payment_av`, a deliberately bogus id is
  still `400 transaction_data[0] references credential id '<id>' which is not
  present in the DCQL query` (so the 200s are evidence, not serde dropping an
  unknown field), and the request object fetched from the wallet-facing
  `request_uri` carries `credential_ids: [dpc, sparkassencard, wero]` against a
  query whose payment set is `[[dpc], [sparkassencard], [wero]]`. What remains
  unverified is the wallet's answer itself — see Known-unverifiable.

- **`payment_av` accepts either AGE format too, and their claim nestings
  differ.** `av_sdjwt` is a `dc+sd-jwt` VC whose `age_over_18` lands flat, like
  the DPC's claims; `av_mdoc` is an mdoc whose element is nested under
  `eu.europa.ec.av.1`. `passedAgeVerification` pins each format to its own
  shape rather than accepting both shapes for both formats — a wallet that put
  the element in the wrong place must fail. Nothing answers the retired `av`
  query id, so a verdict stored under `dpc_av` cannot clear the new gate.

- **Read `drizzle-kit generate`'s output before committing it.** For the `0001`
  migration it emitted a table rebuild whose `INSERT … SELECT` listed the
  newly-added `credential_type_id` on both sides, selecting a column the old
  table does not have. That is unrunnable (`no such column`) and broke every
  test in `schema.test.ts`, not just the new ones. The committed SQL is
  hand-edited to omit it so the column DEFAULT backfills.

### Build and tooling

- **Every Next app's `next.config.ts` must set**
  `config.resolve.extensionAlias = { ".js": [".ts", ".tsx", ".js"] }` in its
  `webpack()` hook. Local imports are written `./foo.js` for a `./foo.ts` file
  (correct Node ESM form, needed so vitest and tsc agree). Next's webpack
  resolver does not handle that, and every such import fails with "Module not
  found" without it.

- **Turbopack does NOT resolve that mapping natively.** This file claimed it did
  until 2026-08-20; the claim was false. `next dev --turbopack` compiles both
  instrumentation targets cleanly and then dies at *runtime* with `Cannot find
  module './env.js'` from instrumentation's dynamic import, hitting the
  `process.exit(1)` path — `extensionAlias` is webpack-only and has no
  Turbopack equivalent configured here. Measured on Next 15.5.22. Do not reach
  for `--turbopack` as a workaround for anything.

- **Next compiles `src/instrumentation.ts` for the EDGE runtime too**, always,
  even though neither app has middleware or an edge route, so that bundle is
  never executed. Its build failure is not harmless: in dev a stored compiler
  error is served for **every** route, which is what made `pnpm dev` answer 500
  everywhere while the node server had in fact booted and seeded fine. Each
  `next.config.ts` therefore cuts the edge graph at our own db boundary:
  `if (nextRuntime === "edge")` push a
  `webpack.IgnorePlugin({ resourceRegExp: /^\.\/db\/(index|seed)\.js$/ })`
  (the `webpack` instance comes from the hook's second argument — do not add a
  bare `import webpack`, it is not a declared dependency). Stubbing the node
  builtins underneath instead is unbounded whack-a-mole: hiding `fs` merely
  promotes `node:crypto` (via `src/lib/password.ts` ← `src/db/seed.ts`) to the
  next failure. `register()` pairs this with an `=== "edge"` early return so
  nothing calls into the empty stubs.

- **`better-sqlite3` must be `^13.0.3`.** The `^11.x` line fails to compile
  against current Node's V8 (`GetPrototype`, `Context::GetIsolate`,
  `PropertyCallbackInfo::This` were removed).

- **There is ONE Dockerfile, at the repo root, producing ONE image for all
  four apps.** The entrypoint takes `bank`, `merchant`, `ardav` or `landlord`. Its `pnpm install` runs
  *after* `COPY . .` on purpose: `.npmrc` sets `node-linker=hoisted`, so
  third-party packages hoist to the root `node_modules` but the `@demo/*`
  workspace links exist only in `apps/<app>/node_modules` (verified:
  `node_modules/@demo` does not exist). A `deps` stage that copies just
  `/repo/node_modules` drops them and `next build` cannot resolve `@demo/ui`.
  Do not "optimise" this back into a separate deps stage.

  **`apps/ardav` is in the image** (standalone tree at `/app/ardav/`, port
  3002). It has no database, so it copies no `drizzle/` and the entrypoint sets
  no `DATABASE_PATH` for it. Its one required env var, `FOUNDRY_ADMIN_KEY`, is
  already covered by the build-stage `ENV` block's placeholder. Built by the
  in-cluster Job and deployed at `https://ard-mediathek.digitallabor.dev` on
  2026-12-07 (see `apps/ardav/AGENTS.md`, "Deployed").

  **`apps/landlord` is in the image too** (standalone tree at `/app/landlord/`,
  port 3003, no database, no `public/`); `FOUNDRY_ADMIN_KEY` is covered by the
  same build-stage placeholder. Nothing has built that image or applied it to
  the cluster; the host `hausverwaltung-musterstadt.digitallabor.dev` exists only
  after a merge to main (see `apps/landlord/AGENTS.md`).

- **Adding a no-default env var means editing the Dockerfile's build-stage
  `ENV` block too.** `env.ts` validates at import time and `**/.env.local` is
  dockerignored, so that block is the only thing satisfying required variables
  during `next build`. Miss one and the build fails *remotely from its cause* —
  `MERCHANT_PAYEE_ID` surfaced as `Failed to collect configuration for
  /success` / `Failed to collect page data for /api/payment-sessions`, with the
  real reason only inside `[cause]`. It is not a `build-job.yml` problem and no
  build arg is involved. Measured: the placeholders stay confined to the build
  stage and are absent from the runtime image's config, so the deployment
  manifest must supply the real value separately — a pod missing it exits 1 at
  boot (`CrashLoopBackOff`), it does not degrade to 500s.

- **`.dockerignore` must be at the repo root.** Builds use the root as context,
  and Docker only honours `<context>/.dockerignore`. Two per-app `.dockerignore`
  files previously sat at paths Docker never reads and were silently inert,
  which let the host's `node_modules` — including an `arm64` `better-sqlite3`
  addon — leak into the build. That also masked the deps-stage bug above, so the
  earlier "verified in a real podman container" claim for those Dockerfiles only
  held by accident.

- **`docker-entrypoint.sh` defaults `PORT` and `DATABASE_PATH` per app.**
  `env.ts` defaults `DATABASE_PATH` to a *relative* `./data/<app>.db`, which
  resolves under the app directory — owned by root, unwritable by `USER 1000`,
  so both apps exited 1 at boot with `EACCES` until the entrypoint pointed them
  at `/data`. `PORT` is defaulted for the same class of reason: Next uses 3000
  for both apps, so `podman run -p 3001:3001 <image> bank` would otherwise
  listen on the wrong port and every request would hang. Explicit values win.

- **Root `package.json` needs `pnpm.onlyBuiltDependencies: ["better-sqlite3"]`.**
  pnpm 10 blocks native postinstall scripts by default.

- **App `package.json` files deliberately have NO `"type": "module"`.** Next's
  generated standalone `server.js` is CommonJS and ships alongside that same
  manifest; adding it crashes the container at boot. The *root* package.json
  does have it — that is correct and different.

- **`instrumentation.ts` must live under `src/`, not the package root**, for the
  `src/app` layout. Next computes the hook root as the parent of `app/`. A file
  at the package root is silently ignored with no build warning.

- **That hook must call `process.exit(1)` itself** on env-validation failure. A
  bare `throw` is not reliably fatal — it can degrade to permanent per-request
  500s without the process ever exiting, which is a far weaker signal for an
  orchestrator than a hard crash.

- **TypeScript is strict with `noUnusedLocals` and `noUnusedParameters`.** An
  intentionally-unused parameter must be prefixed `_` (see
  `refreshPaymentSessionState`'s `_now`).

- **`vitest.config.ts` needs an explicit `test.env` block** in each app —
  `env.ts` validates at import time, so tests fail without it.

- **A `next/font` variable must not be named after a Tailwind `@theme` token.**
  Already true of `--font-display-face`; now also of `--font-eudipay-face`.
  `@theme` writes its tokens to `:root`, the same element `next/font` writes to,
  so a token defined as `var(--font-eudipay)` referring to itself resolves to
  nothing.

### The coarse-pointer affordance

- **`pointer: coarse` CANNOT answer "is a wallet installed on this device", and
  both apps bet that it could.** Reported from a real iPad, 2026-11-02: the
  shop and the bank both refused to show a QR. The DC API gate was innocent —
  that iPad runs **Safari 18.7.5**, which predates the Digital Credentials API
  entirely (it shipped in Safari 26), so `supportsDcApi` correctly returned
  `false` and `selectTransport` correctly returned `request_uri`. A *second*,
  unrelated heuristic then threw the QR away.

  The assumption is false for an iPad, for a touchscreen laptop, and for any
  phone without the wallet installed. No browser API can answer the question,
  and user-agent sniffing cannot rescue it — this iPad reported itself as
  `Macintosh; Intel Mac OS X 10_15_7`, which is iPadOS's desktop-class UA. So
  the UI stops betting and **offers both**: the deep link first, the QR
  beneath it. A phone holder loses nothing.

- **The merchant's was the worse half: it auto-navigated ON MOUNT and
  suppressed the QR while doing it.** `PaymentScreen` ran
  `window.location.href = openid4vpUri` for any coarse pointer, and the
  `setRedirecting(true)` beside it drove `selectSheetView` into a branch that
  hard-coded `showQr: false`. Measured at HEAD in real headless Chrome under
  coarse-pointer emulation: **0 QR canvases and 0 links** — nothing on screen
  at all — under a pill reading *"Opening your wallet…"*, while the browser
  had already tried a scheme with no handler. The `redirecting` flag is gone
  and `SheetInput` carries `isTouch` instead; `SheetView.showWalletLink` is
  the anchor, distinct from `showWalletButton`, which is the DC API handover
  and has no URI.

  There is deliberately **no on-mount navigation left**. An auto-redirect that
  fails strands the holder with nothing, which is exactly what the iPad hit.

- **The bank's five dialogs rendered the button and the QR as MUTUALLY
  EXCLUSIVE branches**, so `"deep-link"` structurally excluded the QR.
  `selectLoginAffordance` is unchanged; the rendering decision moved into two
  tested predicates beside it, `showsWalletButton` (touch only) and `showsQr`
  (touch **and** pointer). Keeping them in `.ts` is the usual reason — no
  vitest project here matches `.tsx` — and it also means the five dialogs
  cannot drift apart. `IssuanceDialog` had its own inline `isTouch ?` ternary
  and now goes through the same function.

  Both still answer false for `dc-api`: that session inlines its request
  object and has no URI, so a QR there would encode an empty string.

- **`NEVER offers the wallet button without a QR beside it` is the invariant,
  in both apps, and it is a loop over every affordance rather than a named
  case.** Narrowing `showsQr` back to `a === "qr"` fails it. Without that
  test the fix is one keystroke from being reverted by someone tidying a
  predicate that looks redundant.

- **Verified by A/B in real headless Chrome, not by reading the diff.** Under
  `Emulation.setDeviceMetricsOverride {mobile: true}` +
  `setTouchEmulationEnabled` (`matchMedia("(pointer: coarse)")` confirmed
  `true`), against a seeded `request_uri` session and with the poll held open
  by `Fetch.enable` so the sheet could not go terminal: merchant **0 → 1** QR
  canvas and **0 → 1** wallet link, URL still on `/pay/...` rather than
  navigated away; bank `IssuanceDialog` **0 → 1** QR canvas with the link
  kept. Fine pointer was **identical before and after** in both apps, which is
  what shows the change is scoped to touch.

  The iPad was reproduced by `Page.addScriptToEvaluateOnNewDocument` deleting
  `window.DigitalCredential`, which is Safari 18.7.5 exactly. Note the local
  trap it exposed: the girocard's **EUDI button issues `sparkassencard`**,
  which no local foundry declares (400 → 502 → an inline error and **no
  dialog**), while the **Google Wallet badge issues the EMVCo DPC**, which it
  does. Only the badge opens a real `IssuanceDialog` locally.

- **The four PRESENTATION dialogs were not browser-verified**, and the reason
  is the usual one: `WalletLoginDialog`, `LimitChangeDialog`,
  `SendMoneyDialog` and `PhoneChangeDialog` all need `sparkassen_auth`, which
  no local foundry declares. Their change is a byte-identical two-condition
  swap in each file, confirmed by grep and resting on the shared tested
  predicates — but it is not the same as having clicked them. Ask the operator
  to open one on the iPad.

- **`apps/bank/public/dcapi-probe.html` is a kept diagnostic**, served at
  `/dcapi-probe.html`. It prints `isSecureContext`, the DC API globals, every
  protocol this demo feature-detects against plus a deliberately bogus control
  string, and the two `supportsDcApi` verdicts. Two traps it caught on first
  use, both of which would have sent a diagnosis the wrong way: an
  `isSecureContext: false` reading makes **every** DC API value `undefined`
  regardless of browser, so a probe served over `http://` says nothing at all;
  and the UA string is reliable even then, which is what revealed the Safari
  version and killed the original hypothesis.

### The payment sheet

- **The payment sheet is a modal on `/checkout`, not a route.** It used to render
  on `/pay/[sessionId]` over an empty page, so its scrim dimmed nothing. The
  sheet now opens without navigation, the session id is mirrored into
  `?session=`, and `/pay/[sessionId]` survives only for deep links and reloads —
  where it renders the order's line items as real content behind the sheet.

- **The cart is cleared when a payment completes, not when the form is
  submitted.** The basket is the content the sheet sits over, and a declined
  payment must leave it intact so "Back to the shop" is recoverable. The
  accepted cost is that abandoning and re-submitting creates a second `pending`
  order.

- **The sheet's rendering decision lives in `lib/sheet-state.ts`, not in JSX.**
  Every vitest project is `environment: "node"` with
  `include: ["src/**/*.test.ts"]`, so a `.tsx` file is never covered. Branching
  inside the component is how a spacing defect in one state stayed invisible
  from the others.

- **`.eudipay-*` classes own their padding and vertical rhythm**, unlike every
  other component class in `globals.css`. The sheet has one instance and its
  rhythm is part of the design; the old split between a stylesheet and `mt-*`
  utilities on inline-level buttons is what produced the reported spacing bugs.
  The sheet also carries the file's only `box-shadow`, on purpose.

- **The `18+` glyph is `18+`, never `+18`**, and it is drawn in Larder's palette
  rather than EudiPay's — an age restriction is the grocer's obligation. Its
  source of truth is `AGE_RESTRICTED_PRODUCT_IDS` in `lib/dcql.ts`, read through
  `isAgeRestricted`, which `selectNamedQuery` also calls so the shelf tag and the
  `payment` → `payment_av` escalation cannot disagree. There is no `products`
  column.

- **`John Smith` is a live trigger, not a fixture name.** A checkout under that
  name (trimmed, case-folded — inner whitespace is significant, so `John  Smith`
  is *not* a match) gets two things at once: the **unsigned** DC API wire form
  regardless of `?dcapi=`, and the sheet in the shop's own styling instead of
  EudiPay's. `isNeutralCheckoutCustomer` in `lib/neutral-checkout.ts` is the one
  predicate behind both, and it is one predicate on purpose — a neutral face over
  a signed request object is a demo of something nobody asked for, and two rules
  would drift the first time either was touched. Do not use that name for a
  fixture in a manual test unless you mean it.

  Note what it therefore switches **off**, which the name does not say: the
  unsigned DC API form delivers `presentation_request_delivered` with no
  `request_object_jws` at all, so a `John Smith` payment produces **no PaSO proof
  package** (see the `?dcapi=unsigned` bullet under *The PaSO proof package* —
  this is the same hazard reached by a different door, and this door is not
  labelled).

- **`neutralChrome` is derived from `orders.customer_name`, never carried from
  the browser.** It is not a column and must not become one: a column could
  disagree with the name printed on its own order. Both constructors of
  `SheetSession` set it — `loadCheckoutSession` re-derives it from the row it
  already reads, and `sheetSessionFromStart` forwards what `startPaymentSession`
  derived — which is what makes it survive a reload and the coarse-pointer wallet
  handover, the two paths that come back with nothing but the URL. The `:
  SheetSession` return annotation is again the guard that made adding it safe;
  see the route-projection bullet under **DC API** for what happens without it.

- **The neutral sheet is one `data-chrome="shop"` attribute, not a second
  sheet.** `selectSheetView` is **untouched**: both faces have the same five
  phases, the same copy, the same actions and the same failure table. Only the
  chrome differs — `EudiPayRing` → `PaymentProgressBar`, the `EudiPay` wordmark →
  `LarderMark`, `aria-label` → `"Payment"`, and a block of overrides in
  `globals.css`. Those overrides are `(0,3,0)` selectors against the `(0,1,0)`
  they correct, so **ordering within the file is not load-bearing** — including
  against the later `.eudipay-sheet :where(…):focus-visible` rule, whose `#ffcc00`
  is very nearly invisible on white and is deliberately overridden back to
  `--color-signal`. A duplicated `.shop-*` class set was rejected: it is two
  stylesheets to keep in step for one sheet, which is the split this file's own
  header blames for the original spacing defects.

- **The progress bar's 38% and its `translateX(263%)` are ONE number.**
  `transform` percentages resolve against the *element's* own width, not the
  track's, so clearing a 38%-wide bar across the full track takes 100/38 ≈ 263%
  of itself. Change one and the other is wrong — the bar either stops short or
  overshoots, and neither is visible in a test. Measured in real headless Chrome:
  fill `132.234px` of a `348px` track = 38.0%, and 263% of 132.234 = 347.8px ≈ the
  track. The three `data-tone` values are load-bearing rather than decorative: a
  declined payment still wearing the in-flight blue reads as still running.

- **`dcBusy` and `dcSubmitted` are TWO states, and collapsing them re-opens a
  reported bug.** `payViaDcApi` cleared `dcBusy` in a `finally`, so it fired on
  the **success** path too — and the session row stays `pending` until the
  poll's next tick, so for 2–3s after a real wallet approval `selectSheetView`
  fell through to `authorise`: a live "Approve in your wallet" button over an
  already-approved payment, and a motionless indicator. Reported from a real
  payment.

  `dcBusy` means "the wallet is open"; `dcSubmitted` means "the wallet answered,
  the verdict has not". The success path now sets the second and still clears
  the first, which is correct — the wallet really has closed. They are not one
  sticky flag because the copy differs: **"Opening your wallet…"** is false once
  the wallet has closed, so `dcSubmitted` carries **"Confirming your payment…"**.
  Both withdraw the button outright rather than disabling it; a disabled control
  still says "this is the thing to press".

  `dcSubmitted` is **never cleared**, which is why `sheet-state.test.ts` pins
  that `settling`, `completed`, `failed` and `dcError` all outrank it. Cancel
  deliberately stays available — the money is not in flight yet; `settling` is
  where that becomes true.

- **The relay's `!response.ok` check is load-bearing BECAUSE the success path is
  sticky.** `fetch` does not throw on a non-2xx, so a 500 from
  `POST /api/payment-sessions/{id}/dc-api-response` used to count as success.
  That was survivable while the button came back on its own; with `dcSubmitted`
  it would strand the sheet on "Confirming your payment…" until the poll timed
  out. The guard routes it to `dcError = "failed"` and the existing recovery.
  Verified in a browser by forcing the relay to 500: the sheet answers
  "Couldn't open your wallet" with **Show QR code**, not a hang.

- **A `completed` sheet is only on screen for 1500ms**, and `tools/cdp`'s
  `page.goto` waits 1500ms of its own — so verifying the approved state needs a
  raw `page.send("Page.navigate", …)` or it loses the race to the `/success`
  redirect every time. Likewise, a *local* `settling` sheet goes terminal in
  under a second because the poll fails against a foundry that declares no
  `payment` query; pause the poll with `Fetch.enable` on `*/api/payment-sessions/*`
  and never fulfil it to hold the animating state still. Both were needed to see
  this bar move at all.

### The bank's card face

- **The card face is the real artwork, `apps/bank/public/card-face.webp`.** It
  already contains the logo, wordmark, chip, contactless mark and network mark,
  so `.card-chip`, `.card-network` and the on-card `SparkasseLogo` were deleted
  rather than layered over it. Only the IBAN and the holder are drawn on top.
  `background-color: var(--color-primary)` sits behind it deliberately, so a
  missing asset degrades to Sparkasse red instead of a hole.

- **`next build`'s standalone output does NOT include `public/`.** The bank had
  no `public/` at all until this work, so the Dockerfile only copied the
  merchant's; the bank's needs its own `COPY` line or the artwork 404s in every
  container and the card silently falls back to that flat red.

- **`SparkasseLogo` is portrait (354.126 / 460.684 = 0.769), not square.** Call
  sites must set height only (`h-8 w-auto`); `h-8 w-8` stretches the glyph
  horizontally by ~30%. Measured 25×32 px in the header.

- **"Wird hinzugefügt…" is session-scoped, never read back from the database.**
  Nothing in this project ever clears an `offered` credential row — there is no
  revocation and expiry does not change the row — so a single abandoned attempt
  used to pin the badge and the infinite `card-sheen` animation on forever. The
  decision lives in `lib/card-state.ts` (`cardFaceState`), not in JSX, because
  vitest is `environment: "node"` with `include: ["src/**/*.test.ts"]` and a
  `.tsx` file is never covered. The accepted cost: a genuinely open offer
  becomes invisible after a reload.

### Running ad hoc scripts

- **Use a scratch `.ts` file plus `pnpm exec tsx`.** Not
  `node --experimental-strip-types` (it does not apply the `./foo.js` →
  `./foo.ts` mapping and dies with `ERR_MODULE_NOT_FOUND` on the *transitive*
  `../env.js` import), and not `tsx -e` (evaluates as CJS, chokes on `import`):

  ```bash
  cd apps/merchant
  cat > scratch.ts <<'TS'
  import { createDb } from "./src/db/index.js";
  // ...
  TS
  pnpm exec tsx --env-file-if-exists=.env.local scratch.ts
  rm -f scratch.ts
  ```

- **`tsx` does not auto-load `.env.local`** — hence
  `--env-file-if-exists=.env.local` in every db script.

### Environment notes

- **`pnpm dev` works again as of 2026-08-20.** It used to return HTTP 500 on
  every route with `Module not found: Can't resolve 'fs'`, trace
  `better-sqlite3 → src/db/index.ts → src/instrumentation.ts`. The diagnosis
  recorded here was partly wrong: the node runtime was never broken — it booted,
  seeded, and reached `✓ Ready`. The 500s came from the *edge* compilation of
  the same file, whose error dev serves for every route. See the edge-runtime
  bullet under "Build and tooling" for the fix. An early return alone genuinely
  does not fix it (webpack still traces the dynamic import); it needs the
  `IgnorePlugin` cut as well. Verified: both dev servers answer
  `/api/health` 200, bank `/login` 200, bank `/` 307, merchant `/` and
  `/checkout` 200 with real rendered markup, seeding still runs at boot, and
  `pnpm build` plus `pnpm check` (357) stay green.
- **Use `podman`, not `docker`** — docker is not installed here. Same Dockerfile
  syntax. Container-to-host is `host.containers.internal` (podman) vs
  `host.docker.internal` (docker).
- **Never verify a container with a bare foreground `podman run`** — a Next
  standalone server can hang indefinitely rather than exiting. Use
  `podman run -d` then `podman inspect` / `podman logs`.
- **The `timeout` command is not available** in this shell.
- **Browser verification**: `tools/cdp/cdp.mjs` drives real headless Chrome. Use
  it instead of asserting on server-rendered HTML when checking interaction.

## Conventions

- **All money is integer cents.** Never a float. Column names end in `_cents`.
  The one exception is `transaction_data.amount`, which must be a plain decimal
  string — convert at that boundary only, with `toFixed`, never `Intl` (it is
  machine-read by foundry and must never localize).
- **No hardcoded URLs or secrets.** Everything comes from zod-validated env. A
  missing secret crashes the process at boot with a named error.
- **Design tokens are deliberately NOT shared** between the apps. The bank is
  Sparkasse-styled and **bilingual** (English by default, German via a
  switcher); the merchant is its own brand and English-only. Only behaviour
  (`packages/ui`) is shared. The bank's locale machinery is likewise **not**
  shared — it lives in `apps/bank/src/lib/i18n/`, because the merchant has no
  second language to switch to.
- **No revocation anywhere.** foundry exposes no revoke endpoint. Credentials
  expire on their configured lifetime, which is **per credential type and is not
  12 hours** — this file asserted a blanket 12h until 2026-08-24 and that was
  wrong. Measured from `dl-infra-k8s/foundry/foundry_config.yml`:
  `sparkassen_auth` and `sparkassencard` both carry
  `validity_seconds: 31536000`, i.e. **365 days**. The 12h figure is the *bank
  session cookie's* TTL (`session.ts`), which is a different thing entirely.
  Read the config for the type you care about rather than repeating a number.
- **TDD.** Write the failing test, run it, confirm it fails for the right
  reason, then implement. Both plans were executed this way.
- **Verify against real services, not mocks**, wherever it is possible. Unit
  tests may stub `fetch`; task-completion claims should rest on a real HTTP
  call, a real container, or a real browser.
- **Commits** use conventional prefixes (`feat(scope):`, `fix:`, `chore:`,
  `docs:`). Commit messages state what was *verified*, and state plainly what
  was not.

### DC API

- **`packages/ui/src/dcApi.ts` injects browser globals on purpose.** All four
  vitest projects run `environment: "node"` with `include: ["src/**/*.test.ts"]`
  — there is no jsdom and `.tsx` is not matched. Reading `window` at module
  scope would make detection untestable. Keep decisions in `.ts`, rendering in
  `.tsx`. `selectTransport` in the merchant exists for exactly this reason.
- **No `await` may execute between a click handler starting and
  `navigator.credentials.get()` / `.create()`.** Chrome consumes the click's
  transient activation. This is why both apps have the DC API payload in the
  component as a prop before the click, rather than fetching it in the handler.
- **`userAgentAllowsProtocol` is a RUBBER STAMP on the only build we can
  measure, not a gate.** Re-measured 2026-08-27 in real HeadlessChrome 151 over
  HTTPS against the deployed merchant: it answers `true` for
  `openid4vp-v1-unsigned`, `openid4vp-v1-signed`, `openid4vp-v1-multisigned`,
  `openid4vci-v1` **and for a deliberately bogus string**. This file previously
  said only "returns `true` for both", which understates it — the function is
  supplying no signal at all there, so the `protocol` argument to
  `supportsDcApi` cannot distinguish two wire forms and cannot produce a false
  negative either. Real capability is still answered only by invoking and
  catching the throw. Keep passing the protocol you actually intend to use;
  it is honest wiring rather than a working check.

- **The `create` gate is lenient, the `get` gate is strict** —
  `supportsDcApi` skips `userAgentAllowsProtocol` for `create`. Given the
  measurement above, on that build the leniency is doing no work. It is kept because `openid4vci-v1` is a
  Chrome origin-trial identifier behind
  `chrome://flags/#web-identity-digital-credentials-creation`, not a shipped
  protocol, and a browser that can issue may still answer `false`. The claim
  that "the leniency is currently doing no work" was true only of Chrome —
  see the Safari bullet below, where it does plenty and all of it harmful.

- **Safari has the DC API but CANNOT issue, and `create()` reports that by
  resolving `null` rather than throwing.** This was a reported bug: in Safari the
  dialog's "Add to EUDI Wallet" button did nothing at all, on every credential,
  while Chrome fell back to a QR. Safari 26 ships the Digital Credentials API for
  **presentation only** (`get`, protocol `org-iso-mdoc`); issuance is not
  implemented. But it therefore *has* `window.DigitalCredential`, and it has
  `navigator.credentials.create` because WebAuthn does — which is the whole of
  what `supportsDcApi("create", …)` inspects before its lenient short-circuit.
  So `dcSupported` is `true`, the dialog renders the DC API button instead of the
  QR, and the click goes to a browser that will not issue. Per Credential
  Management, `create()` resolves with `null` when the options carry no
  credential type it recognises, and `invokeDcCreate` used to treat non-throw as
  success outright — so the click was a permanent silent no-op: no error copy, no
  `dcFailed`, and never the QR fallback. Measured in real Safari 26.5.2 by
  monkey-patching `navigator.credentials.create` on the deployed bank:
  `CREATE RESOLVED: null`.

  The fix is a null/undefined check in `invokeDcCreate`, raised as a
  `DOMException` named `NotSupportedError` so `isDcApiNotSupportedError` routes
  it to the "this browser cannot" copy rather than "you cancelled". It must stay
  a **null check** and never grow into a return-SHAPE assertion like
  `invokeDcGet`'s: Chrome's documented issuance example ignores `create()`'s
  return value, so demanding a `DigitalCredential` would manufacture failures on
  a successful handover. "Nothing was created" is strictly weaker than "not the
  type I wanted", and only the former is safe to assert. Two tests exist purely
  to pin that boundary.

  The gate was deliberately **not** tightened. Reading
  `userAgentAllowsProtocol` for `create` would reintroduce exactly the false
  negative the leniency was written to avoid, and the accepted cost of the
  lenient gate — "a false positive costing one visible click" — is now actually
  paid rather than hypothetical: a Safari user clicks once, gets the unsupported
  message, and the QR appears beneath it. Note this also means Safari never had a
  working issuance path and still does not; what changed is that it now degrades
  to the cross-device QR instead of appearing broken.
- **`useDcApiSupport` returning `null` is not `false`.** It means "not yet
  known". Rendering the QR fallback on `null` flashes a QR on Android.
- **A route handler's JSON body is a hand-maintained projection, and it is the
  seam this project keeps losing things in.** Reported bug, 2026-08-27: every
  merchant DC API payment showed `This browser does not support the Digital
  Credentials API` on the **first** attempt and worked after a reload. The
  browser was fine. `POST /api/payment-sessions` simply did not return
  `dcApiProtocol` — `startPaymentSession` returned it, the column stored it, and
  the route's `NextResponse.json({…})` literal omitted it — so `CheckoutForm`
  read `undefined` and `PaymentScreen`'s own `if (!dcApiProtocol)` guard fired.
  That guard's comment read *"Cannot happen for a session this screen renders a
  wallet button for"*, which is the tell: the comment asserted the invariant the
  route was breaking.

  The reload "fixed" it because there are **two** projections of one session and
  only one was wrong: the route's literal, and `loadCheckoutSession`, which reads
  the column directly. `CheckoutPanel` holds the sheet in
  `useState(initialSession)`, so the `router.replace('/checkout?session=…')` that
  follows session creation re-renders the server component with correct data that
  is then **ignored** — only discarding client state (a hard reload) picks it up.
  A bug that disappears on refresh is a strong hint that two code paths compute
  the same value and you have only found one of them.

  Introduced by `8c36e90`, which added the member to the **bank's**
  `wallet-login` route body and never touched the merchant's response literal.
  Both apps, same pattern, one edited. A grep for the new member across every
  `NextResponse.json` would have caught it in seconds; `pnpm check` at 747 could
  not, because `apps/merchant/src/app/**` had **zero** test files.

  Two things conspired to make it invisible. `CheckoutForm` used to do
  `(await response.json()) as { … dcApiProtocol: string | null … }` — an `as`
  cast over `.json()` asserts a shape nothing verifies, so `tsc` typed the member
  as `string | null` while it was `undefined` at runtime. And the field is only
  read inside a click handler, so nothing failed until a human clicked.

  **The three mappings are now two, and the survivor is type-checked.**
  `sheetSessionFromStart` (`lib/checkout-session.ts`) is the named projection
  from a `StartedPaymentSession` to a `SheetSession`, sitting beside
  `loadCheckoutSession`; the route is now `NextResponse.json(
  sheetSessionFromStart(result), { status: 201 })` and the body **is** a
  `SheetSession` under the sheet's own prop names, so `CheckoutForm`'s member-by-
  member re-map is gone. The two renames that forced that third copy — `uri` →
  `openid4vpUri` and `state` → `initialState` — were the whole reason it existed.

  The `: SheetSession` return annotation is the actual guard and **must stay
  written out**; inferring the return type restores the old failure mode
  silently. Verified by deleting the same member the bug lost, this time from the
  named function: `error TS2741: Property 'dcApiProtocol' is missing … but
  required in type 'SheetSession'`. That is the error the object literal could
  never produce.

  Two tests remain load-bearing on top of the type. `route.test.ts`'s exact
  key-set assertion catches what a type cannot — that the member survives
  `JSON.stringify`, which silently drops `undefined` — and is deliberately not a
  subset check, because the defect *is* an absent member. And
  `agrees member for member with loadCheckoutSession` compares the two
  constructors as whole objects. Confirmed over real HTTP against the deployed
  foundry for all three transports: the 201 body is byte-identical to what
  `loadCheckoutSession` rebuilds from the row it just wrote.

  One `as` cast survives, in `CheckoutForm`, and it is irreducible: `.json()` is
  untyped at runtime. What changed is that there is now exactly one, against the
  shared type, with a compile-checked producer on the other end — rather than
  three hand-written copies and a cast asserting a shape no one produced.

  Verified against the **deployed** foundry, not only in tests, and A/B against
  the one-line change: with the fix, all three transports answer HTTP 201 with
  `dcApiProtocol` present and equal to what the row stored
  (`openid4vp-v1-signed`, `openid4vp-v1-unsigned`, `null`); with that single line
  removed and nothing else altered, all three answer 201 with the member
  **absent** and body-vs-row disagreeing. Note this cannot be checked against a
  local `pnpm dev`: the local foundry declares neither `payment` nor
  `payment_av`, so every transport returns `502 foundry_unavailable` and the 201
  body is unreachable. Port-forward the deployed admin API to a **distinct** port
  (9100, not 9000) or you will silently probe the local instance.

- **Neither DC API session can be re-rendered as a QR.** Both are bound to
  `response_mode: dc_api.jwt` with an inlined request object and
  foundry returns neither `openid4vp_uri` nor `request_uri`. Recovery creates a
  *new* `request_uri` session — that is what "Show QR code" does.

- **There are THREE presentation transports, and SIGNED is the default.**
  `request_uri` (QR / cross-device), `dc_api` (unsigned inline parameter object)
  and `dc_api_signed` (inline Request Object signed as a JWS Compact
  Serialization, OpenID4VP 1.0 §A.2). Both apps ask for `dc_api_signed` whenever
  detection says the DC API exists; `?dcapi=unsigned` on `/checkout` or `/login`
  is the per-attempt opt-out, and **only** that exact value opts out — an absent
  param, an empty one and a typo all mean signed, because a debugging affordance
  must not silently downgrade the wire form. The param is read **server-side**
  in each page's `searchParams`, not with `useSearchParams`, so no client
  component needs a Suspense boundary and the button has the answer before the
  click. `parseDcApiForm` / `selectTransport` / `presentationProtocolFor` live in
  each app's `lib/transport.ts` (duplicated on purpose, as `selectTransport`
  already was).

- **`transport === "dc_api"` is now a BUG wherever it means "is this a DC API
  session".** Use `isDcApiTransport`, which mirrors foundry's own
  `VerificationTransaction::is_dc_api` — foundry had to add that predicate for
  exactly this reason when it introduced the transport. The equality test does
  not match `dc_api_signed`, so it falls through to the QR branch and renders a
  QR of an *empty string*: a DC API session has no URI at all. Six sites
  compared it for meaning (`sheet-state.ts`, `PaymentScreen.tsx`,
  `payment-sessions.ts`, `login-sessions.ts`, and both dialogs).

- **The protocol identifier is PERSISTED from foundry's response, never
  derived.** `CreateVerificationResponse.protocol` is the DC API exchange
  protocol identifier (`openid4vp-v1-signed` / `openid4vp-v1-unsigned`, `null`
  for `request_uri`), and foundry emits it precisely so the calling page does not
  compute one: the identifier and the `data` shape are two halves of one wire
  contract and foundry decides the shape. Both apps store it in a new nullable
  `dc_api_protocol` column and replay it verbatim into `prepareDcApiRequest`.
  A signed request object sent under the unsigned identifier fails **inside the
  wallet, with no server-side trace**, which is why the constants in
  `packages/ui` are for feature detection and tests only. The one permitted
  fallback is `resolveDcApiProtocol`'s: a foundry that omits the field predates
  `dc_api_signed` too, so for `dc_api` the omission unambiguously means unsigned
  — and for `dc_api_signed` it returns null rather than guessing.

- **A DC API request FAILS SOFT to `request_uri`, and the row records what was
  SERVED rather than what was asked for.** A foundry too old to know
  `dc_api_signed` does not reject it: unknown transport strings fall through to
  `response_mode: direct_post.jwt`, so such a build answers with a URI and no
  inline request object. Recording the requested value there would leave the
  sheet offering a DC API button it cannot invoke while suppressing the QR that
  would have worked. So `startPaymentSession` / `startLoginSession` treat the
  DC API as usable only when a `dc_api_request` **and** a protocol came back, and
  otherwise persist `request_uri`. The bank's first write still records the
  *attempted* transport, so a `failed` row names the transport that failed.

- **Widening the `transport` enum needed no migration; the protocol column did.**
  Both `transport` columns are plain `text DEFAULT 'request_uri' NOT NULL` with
  no CHECK constraint (`0002_funny_legion.sql`, `0002_gorgeous_natasha_romanoff.sql`),
  so the drizzle `enum:` is a TypeScript claim about the data, exactly as with
  `credential_type_id`. The new `dc_api_protocol` column is a real `ALTER TABLE
  … ADD`. Read the generated SQL: the **merchant's** `0004` came out as a full
  table rebuild whose `INSERT … SELECT` listed `dc_api_protocol` on both sides —
  unrunnable (`no such column`) — and is hand-edited down to the plain ADD, while
  the bank's `0003` generated correctly. Same generator, same day, two different
  outputs; both were applied to a real SQLite file before being committed.

- **Verified against the deployed foundry 2026-08-27, request leg only.**
  `dc_api_signed` answers HTTP 200 with `protocol: "openid4vp-v1-signed"` and a
  `dc_api_request` of exactly `{ request: <3-segment compact JWS> }`, whose
  header is `typ: oauth-authz-req+jwt`, `alg: ES256`, `x5c` with the **leaf
  only**, and whose payload carries `client_id: x509_hash:…`,
  `response_mode: dc_api.jwt`, `aud: https://self-issued.me/v2`,
  `expected_origins`, and — on the login query — the `transaction_data` entry
  *inside the signature*, with no `response_uri` and no `state`. `dc_api`
  answers `protocol: "openid4vp-v1-unsigned"` and a bare parameter object. Both
  were exercised through the merchant's own `startPaymentSession`, and in real
  headless Chrome: `/checkout` produced a `dc_api_signed` row with the signed
  JWS and rendered the wallet button with no QR canvas, `?dcapi=unsigned`
  produced a `dc_api` row with the parameter object. **No wallet has answered
  either form** — see Known-unverifiable.

  Read that browser check for exactly what it says, because it was later shown
  to be the limit of its own claim. It confirmed the row and the *rendered*
  button; it never **clicked** the button. The merchant's click path was broken
  at the time by the missing `dcApiProtocol` in the route body (see the
  route-projection bullet above), and no amount of asserting on markup would
  have found it. "Renders the wallet button" and "the wallet button works" are
  different claims, and only the second one is the feature.
- **foundry needs `verifier.dc_api_expected_origins` to list the merchant
  origin.** Over the DC API transport the KB-JWT audience MUST be the
  browsing-context Origin. Unset, foundry accepts only an origin derived from
  its own `public_base_url`. Until this is configured, a merchant DC API
  payment fails `transaction_data_binding` *as a payment decline*, not as a
  transport error — nothing throws in the browser, so the "Show QR code"
  recovery never appears. `config.yaml` is gitignored in `../foundry`.
- **OPERATOR DEPENDENCY, RESOLVED: the bank's origin IS now in
  `dc_api_expected_origins`.** This file said the opposite until 2026-08-27, when
  it was re-measured — not from the config repo, which is not checked out here,
  but by reading the value **out of a signed request object** the deployed
  foundry served: `expected_origins` is
  `["https://foundry-admin.digitallabor.dev", "https://larder-shop.digitallabor.dev", "https://sparkasse-musterstadt.digitallabor.dev"]`.
  That is a better source than the YAML, because it is what foundry actually
  signs. So a same-device (DC API) wallet login is no longer guaranteed to
  decline on the audience check.

  Note this list is now load-bearing in a second way. `dc_api_signed` is
  **rejected outright** — a hard request-creation failure, not a `verified:
  false` verdict — when `verifier.dc_api_expected_origins` is empty, because
  OpenID4VP 1.0 L2442 requires the parameter and foundry refuses to sign an
  assertion about which Origins are legitimate rather than guess one from its
  `public_base_url` (which is what the verify side does). An origin missing from
  a non-empty list still fails the way it always did: silently, inside the
  wallet.

### The PaSO proof package

- **A decoder that runs in a browser must not touch `Buffer`, and a green test
  suite cannot tell you it does.** `apps/bank/src/lib/proof-decode.ts` originally
  used `Buffer.from(segment, "base64url")`. Its only consumer is `ProofDialog`, a
  **client** component, where `Buffer` does not exist — so every call raised a
  `ReferenceError` that landed in the function's own `try/catch` and became
  `{ ok: false, reason: "could not decode base64url" }`. The decoder was a total
  no-op in the only place it runs, while all sixteen of its unit tests passed,
  because every vitest project here is `environment: "node"`. Found by opening the
  dialog in real headless Chrome, where the whole thing read *"Could not be
  decoded — shown as received."*

  It is now `atob` + `TextDecoder`, which both Node 18+ and every browser have,
  and two tests `vi.stubGlobal("Buffer", undefined)` — the only tests in the suite
  that could have caught it. One of them exists for `atob` specifically: it
  returns a **binary** string, one char per byte, so without the `TextDecoder`
  every non-ASCII claim is mangled (`Müller` → `MÃ¼ller`). Both must build their
  fixtures *before* the stub, since the test file's own `b64u` helper uses
  `Buffer` too. The general rule this is an instance of: `environment: "node"`
  means a `.ts` file's tests prove nothing about whether it works in the browser,
  and "decisions in `.ts`" does not by itself make a decision *correct* there.

- **`verifier_events` is an INBOX, and the asymmetry between its two event types
  is the security boundary.** foundry dispatches
  `presentation_request_delivered` *inside* `create_verification_request`, so it
  can arrive before `startPaymentSession` has written `foundry_verification_id`
  onto the session row — which is why the table has no foreign key and why that
  event is stored **unconditionally**. It carries a request *object*, our own or
  the bank's public ask, holding no holder data. A `verification_completed` is
  stored **only** when a payment session already claims its `tx_id`: one foundry
  serves both apps, so an unmatched completion is the **bank's wallet-login
  `vp_token`** — a holder credential from a flow the merchant has nothing to do
  with. Dropping it is the point, not an oversight. The timing is safe in a way
  the other event's is not: a wallet cannot answer a request that was never
  created.

  There is deliberately **no unique constraint on `tx_id`**. On `request_uri` the
  request event fires per *fetch* and ECDSA signing is randomized, so each copy is
  genuinely different bytes. Rows accumulate; `proofPackageFor` picks the newest
  non-NULL.

- **The webhook HMAC covers the RAW body, so `request.json()` must never be
  called first.** foundry signs the exact bytes it transmits (its sink calls
  `.body(..)`), and parse-then-stringify is not byte-preserving — key order,
  whitespace and number formatting all differ. `POST /api/verifier-events` reads
  `request.text()`, verifies, and only then `JSON.parse`s. `verifyWebhookSignature`
  returns false for every rejection rather than throwing, including a length
  mismatch (`timingSafeEqual` throws on those) and a non-hex header
  (`Buffer.from(_, "hex")` silently truncates rather than throwing, so the hex
  shape is checked with a regex instead of inferred from the decode). An
  unauthenticated caller must not be able to produce a 500.

  **Every path but a failed signature answers 2xx.** foundry is fire-and-forget
  and at-most-once: it never retries, and a non-2xx is a `warn` in its log and
  nothing else. So an unknown event type, an unparseable body and a deliberately
  dropped completion all answer 204 — but a bad signature answers **401**, because
  a caller offering us holder credentials must be refused rather than believed.
  Verified over real HTTP against a running merchant: 204 + one row with a valid
  HMAC, 401 + nothing with an invalid one. A 204 for both would mean the check is
  inert.

- **`FOUNDRY_WEBHOOK_SECRET` is required with no default**, like
  `MERCHANT_PAYEE_ID` and unlike `MERCHANT_NAME`. An optional secret degrades that
  route to an unauthenticated endpoint that accepts holder credentials from
  anyone. As always, that means three edits, not one: `env.ts`, the merchant's
  `vitest.config.ts` `test.env` block, and the root `Dockerfile`'s build-stage
  `ENV`.

- **The settle path waits for the package and then gives up, and every branch of
  that decision fails FORWARD.** `shouldWaitForProof` (`lib/proof-wait.ts`) holds
  the debit for `PROOF_GRACE_MS` = **6 s**, three of the browser's ~2s polls. A
  missing `verifiedAt` and a clock that appears to run backwards both mean "debit
  now": the package is an audit artefact, and no artefact is worth a payment that
  never completes. The window closes on wall-clock, so it cannot deadlock waiting
  for an event that never comes.

  `verifiedAt` is **re-read off the row** inside `refreshPaymentSessionState`
  rather than taken from a local, because on every poll after the first the
  function enters through the resume branch, which never writes it. The row is the
  only place that knows. Note the consequence for the tests:
  `settle.test.ts`'s `seedSession` now seeds a complete package by default, or
  every settle test would sit out the grace window and never reach the bank.

- **The bank STORES the package and verifies NOTHING in it (design D4).** None of
  PaSO §3's checks are run — no signature verification, no `request_integrity`, no
  `jti` replay cache — and no UI copy may imply otherwise. That is why the ledger
  glyph is a **seal, not a tick**: a checkmark would read as "the bank verified
  this". The `proof.disclaimer` catalog entry says it in as many words in both
  locales, and every string in that block is written to keep the claim honest.

- **`transaction_proofs` is its own table keyed BY the transaction id.** Not two
  more columns on `transactions`, because a `vp_token` is kilobytes and
  `listTransactions` reads twenty rows on every dashboard render — the ledger
  query must not pay for an artefact only a dialog reads. `TransactionDto` carries
  a `hasProof` **boolean**, filled by **one `IN` query per page** rather than a
  lookup per row, and the package itself is fetched by id when the dialog opens.
  The primary key being the transaction id means the database enforces
  at-most-one-per-transaction rather than a convention in `processPayment`; the
  insert sits **inside that function's existing SQL transaction**, so a package
  can never outlive a rolled-back debit.

- **`GET /api/transactions/{id}/proof` answers 404 for absent, unowned AND
  nonexistent.** A transaction id is guessable and the payload is a holder's
  wallet presentation, so "this is not yours" must not be distinguishable from
  "this does not exist". Ownership is checked in `getTransactionProof`, not in the
  route, for the same reason `listTransactions` scopes by account. The route reads
  its dynamic segment by **plain string splitting**, not `new URL(request.url)`,
  which throws: `withSession` passes `(session, request)` and nothing else, and an
  unreadable id must fall through to the same 404 rather than become a 500.

- **`?dcapi=unsigned` also switches OFF the proof package, and that is not
  obvious from the flag's name.** Measured against the deployed foundry
  2026-08-28: an unsigned DC API request creation delivers
  `presentation_request_delivered` with **no `request_object_jws` at all** —
  there is no JWS in that wire form to send — while `dc_api_signed` delivers a
  real 3361-byte one. PaSO §4.1 requires both members, so `proofPackageFor`
  returns null and the payment settles, after the full grace period, with no
  audit artefact. The code is correct; the *affordance* is the hazard. Reach for
  `?dcapi=unsigned` to isolate a wallet's signature handling, not as a general
  "try the other DC API form" toggle, and never leave it on for a demo whose
  point is the stored proof.

  Note the third transport differs again: `request_uri` fires **no event at
  request creation**, because foundry dispatches that event per `GET
  /vp/request/:id` *fetch*. Nothing arrives until a wallet actually fetches.

- **`lib/bank.test.ts` exists because `settle.test.ts` structurally cannot see the
  wire body.** That file stubs `BankClient.pay` wholesale, so it asserts on the
  camelCase `BankPayInput` and never on the snake_case JSON the bank's zod schema
  parses. `proof_package` / `signed_request` / `vp_token` are PaSO's own member
  names and appear at exactly two boundaries — `BankClient.pay`'s body and the
  bank route's schema. The key is **omitted** rather than sent as null when there
  is no package, because the bank marks it `.optional()` and an explicit null
  would fail that while meaning the same thing.

## Known-unverifiable

The wallet leg cannot be exercised in this environment: no phone and no EUDI
wallet app (`adb devices` shows none attached). Two Definition-of-Done items in
Plan 2 remain open for that reason, including confirming the real nesting shape
of foundry's disclosed verification claims (`apps/merchant/src/lib/checks.ts`
keeps both plausible branches on purpose).

The *reason* narrowed in Plan 3. This used to also say foundry's wallet-facing
listener was bound to `localhost:8443` rather than a public HTTPS origin. That
is no longer true of the deployed system: foundry is reachable at
`https://foundry.digitallabor.dev`, both apps are on public HTTPS origins
(`sparkasse-musterstadt.digitallabor.dev`, `larder-shop.digitallabor.dev`), and
a real checkout there produces an `openid4vp://` URI whose `request_uri` points
at that public foundry host. So the infrastructural blocker is gone and a human
with a device can now run the full flow.

That is a strictly different claim from having run it. **A human has now run
it** — 2026-08-24, reported by the operator rather than measured here: a real
wallet paid a real checkout with a `sparkassencard` credential and it "works
fine", while the same flow with a Wero credential declined with
`The amount could not be confirmed against your wallet's approval.` So the
wallet leg is no longer hypothetical, and the *bug that report describes* was
reproduced from the code and fixed (see the Wero decline bullet under
"Credentials and credential types").

Treat that as one operator report, not as coverage. Nothing in this repo has
observed a `vp_token`, so the actual claim *values* a wallet discloses remain
unseen — only the schema is pinned. Specifically still unobserved: any age
credential in either format, and any Wero presentation, since the fix has only
been verified as far as the request object foundry serves to the wallet. Ask the
operator to re-run the Wero checkout before calling that path proven. The local
`pnpm dev` setup still talks to a `localhost` foundry, which declares neither
the named queries nor four of the five credential types, so none of this is
reproducible locally.

**No wallet has ever answered the `sparkassen_auth` query either**, as of
2026-08-24 — wallet *login* is in exactly the same position as everything above.
What is verified is the request leg, against the deployed foundry:
`POST /admin/verification/requests` with `named_query_ref: sparkassen_auth`
returns **HTTP 200** and a real `openid4vp://` URI, while a bogus named query
returns **HTTP 400 `unknown named_query_ref`**, so the 200 is evidence rather
than serde dropping a field. The request object served at `request_uri` carries
DCQL `id: sparkassen_auth`, vct
`https://creds.digitallabor.dev/vct/sparkassen_auth` and a **flat** `sub` claim
path. So `extractAuthSubject`'s shape is pinned by foundry's config, not by
observation — nothing has seen a `vp_token` answering it, and the whole path
from the wallet's response through `refreshLoginSessionState` to a minted cookie
is unexercised.

That request leg was re-verified on 2026-08-25 with `transaction_data` added,
and the same boundary holds: foundry accepts the login entry (200), rejects a
bogus `credential_ids` (400), and serves it to the wallet base64url-encoded —
but **no wallet has ever returned a `transaction_data_binding` check for it**.
That matters more here than for the payment path, because the bank now *gates*
on that check. A wallet that ignores `transaction_data` will fail login with
`transaction_data_binding_failed` rather than degrading, and nothing in this
environment can tell you whether the real wallet honours it. Ask the operator to
run one wallet login before calling login working at all.

**No wallet has answered a SIGNED request object either**, as of 2026-08-27, and
this is now the *default* path for every same-device payment and login — so the
unverified leg moved from an opt-in to the common case. Everything up to the
handover is verified and was verified: the request object foundry signs (200,
3-segment JWS, `x5c` leaf, `expected_origins` including the bank, the login
`transaction_data` entry inside the signature), the row both apps persist, and
the browser rendering the wallet button rather than a QR. What is unobserved is
the only thing that matters at the end: whether a real wallet accepts an
`x509_hash:` `client_id` it must resolve from that `x5c` chain, and whether it
honours `expected_origins`. Two failure modes to expect if it does not, neither
of which this environment can distinguish from success: the wallet rejects the
signature outright (visible as a cancelled/failed DC API call, which *does* fall
back to the QR), or it answers with a KB-JWT whose audience foundry refuses
(visible only as an ordinary declined payment or failed login). `?dcapi=unsigned`
is the diagnostic to hand the operator — it is the same flow over the previously
exercised unsigned form, so a wallet that succeeds there and fails by default has
localised the problem to the signature.

**foundry's webhook is LIVE and real events ARE arriving**, measured 2026-08-28
against the deployed system — this file claimed the opposite for a few hours and
the claim was simply wrong. `dl-infra-k8s/foundry/foundry_config.yml` declares
`verifier.webhook` with `url:
https://larder-shop.digitallabor.dev/api/verifier-events`, `secret_env:
FOUNDRY_WEBHOOK_SECRET` and **`include_raw_artifacts: true`**, and the running
pod logs `verification event webhook enabled include_raw_artifacts=true` at
startup. So all three operator dependencies the design's §8 listed are
**satisfied**, and the merchant's Deployment now carries the matching secret
(copied from ns `foundry` by `make secrets`; the two are verified byte-identical).

Observed, not inferred: driving real sessions through the deployed merchant
wrote real `verifier_events` rows carrying a **3361-byte** `request_object_jws`
from foundry, HMAC-verified against foundry's own key. The public endpoint
answers **204** on a valid signature and **401** on an invalid one.

Three things that measurement settled, and one of them is a trap:

- **`dc_api_signed` is the ONLY transport that can produce a package today.** It
  delivers a real JWS at request-creation time.
- **`dc_api` (unsigned) delivers the event with NO `request_object_jws` at all** —
  `signed_request` is null, twice out of two trials, because the unsigned DC API
  form has no JWS to send. PaSO §4.1 makes both members required, so
  `proofPackageFor` correctly returns null and **`?dcapi=unsigned` silently
  disables the proof package entirely**. That debugging affordance is therefore
  not neutral any more: it is also a "produce no audit artefact" switch.
- **`request_uri` fires NO event at creation.** foundry dispatches
  `presentation_request_delivered` per `GET /vp/request/:id` *fetch*, so nothing
  arrives until a wallet actually fetches the request object.

**A real wallet has now completed the whole path**, reported by the operator and
then measured here — so the paragraph that used to sit here, saying no complete
package had ever been assembled, is obsolete. `transaction_proofs` on the
deployed bank holds one real row: a **3785-byte** `signed_request` and a
**5107-byte** `vp_token`, from anna's €13.99 Larder payment.

What that one row settles, none of which was previously observed:

- `verification_completed` **is** delivered, and carries the decrypted
  `vp_token`. Both events therefore arrive, and `proofPackageFor` assembles a
  complete package from them.
- The `vp_token` is keyed by DCQL query id with **array** values, exactly as
  `decodeVpToken` assumes — `{ sparkassencard: [...], av_sdjwt: [...] }`. Two
  credentials in one token, kept apart rather than merged.
- Each presentation is `<issuer JWS>~<KB-JWT>` — **two** tilde-separated parts,
  so a real presentation exercises `readPresentation`'s non-trivial branch: a
  KB-JWT present, no disclosures. Note what that means for the decoder's
  trailing-tilde rule — the last segment here is a JWT and must be read as one,
  which is the opposite of the `issuer~disclosure~` case the unit tests pin.
- The claims are **not** selectively disclosed: `sub`, `masked_iban`, `psu_id`
  (and `age_over_16`/`age_over_18`) sit directly in the issuer payload. So the
  disclosures list is legitimately empty on real data, and a viewer that assumed
  disclosures always exist would look broken against the only real package there
  is.

The decoder was written against constructed SD-JWTs and met all of this
unchanged. What is still unobserved is narrower than before: an `mso_mdoc`
presentation (nothing the bank issues can answer `av_mdoc`), a presentation
carrying actual disclosures, and any package produced over `request_uri` rather
than `dc_api_signed`.

One caveat outlives all of that, design D6/§9: on `request_uri` foundry re-signs
per fetch and ECDSA is randomized, so several genuinely different
`signed_request` values may exist for one transaction and nothing records which
the wallet consumed. `proofPackageFor` returns the **newest**, which is the
closest available answer and not a correct one. Anyone implementing PaSO §3's
`request_integrity` against this stored value must read the design's §9 first.

A trap when checking any of this against the deployed admin API: a **local**
foundry may own `127.0.0.1:9000` (IPv4) while `kubectl port-forward svc/foundry
9000:9000` binds only `[::1]:9000`. A curl to `127.0.0.1:9000` then silently hits
the *local* server and answers 401 with the deployed key, which reads as a bad
secret. Forward to a distinct port (e.g. `9100:9000`) rather than trusting the
address.

**A real wallet HAS now answered — and refused.** El Paso (`../elpaso`) was
pointed at a real limit change on 2026-10-19 and reported *"Transaction can't
be displayed"* on every attempt. That is `RefusalCause.Unrenderable`, not the
signature path, so PaSO §5.3 **passed**: the wallet accepted the ad-hoc JWT,
verified it against the credential, and then could not select a locale. Root
cause was the bank's region-tagged locales — see the locale bullet above.

So three things are no longer hypothetical. A real wallet accepts the ad-hoc
metadata JWT this bank mints; it trusts `CN=Foundry Root CA
(foundry.digitallabor.dev)`; and §5.3's signature and credential-binding checks
pass against a real credential. The two §5.3 steps this file listed as
unanswerable are answered, for this wallet.

What is STILL unobserved: whether a wallet renders the consent screen the way
the design's opening mockup draws it, and whether `iso_currency_amount` is
implemented or falls back to the raw `"2000.00 EUR"`. Both need a human with
the device to look at the screen — the fix above was verified against El Paso's
`LocaleSelector` directly, not by watching it render. Nothing has driven
`refreshLimitChangeState` past `pending` against a real verdict either, so the
ownership gate and `applyLimitChange` remain unexercised outside the suite.

**The original claim follows, as the record of what was believed before a
wallet was tried.** No wallet had answered a limit-change presentation as of
2026-10-19, and this flow adds PaSO §5.3 on top of every unknown wallet login
already has. What IS verified, against the deployed foundry and in real headless
Chrome, is everything up to the handover:

- the request object foundry serves at `request_uri` decodes to a
  `transaction_data` entry whose `type` is
  `urn:paso:sca:dev.digitallabor:limit-change:1`, whose `payload` is byte-exact
  the `{ old_limit: "1000.00 EUR", new_limit: "2000.00 EUR" }` that was sent,
  whose `credential_ids` is `["sparkassen_auth"]` against a DCQL query whose
  only credential id is `sparkassen_auth`, and — the member the whole feature
  rests on — whose **`metadata` is present and is the minted JWT**: a 3-segment
  compact JWS, `typ: adhoc-transaction-metadata+jwt`, `alg: ES256`, `iss`
  `https://foundry.digitallabor.dev`, `sub`
  `https://creds.digitallabor.dev/vct/sparkassen_auth`,
  `transaction_data_type` equal to the entry's own `type`, `exp - iat` = 900,
  and an echoed metadata block carrying both claims with
  `iso_currency_amount`, all four `ui_labels` keys including
  `denial_action_label` and `security_hint`, and both `en`/`de` pairs intact
  (re-measured 2026-10-19 after the locale fix; this read `en-US`/`de-DE`
  before it, which is the shape that broke the wallet);
- a deliberately bogus `credential_ids` is **HTTP 400** `transaction_data[0]
  references credential id '<id>' which is not present in the DCQL query`, so
  the 200 above is evidence rather than serde dropping a field;
- `dc_api_signed` serves `protocol: openid4vp-v1-signed` with a 3-segment JWS,
  `response_mode: dc_api.jwt`, `expected_origins` including
  `https://sparkasse-musterstadt.digitallabor.dev`, and the entry — `metadata`
  and all — *inside* the signature;
- in real headless Chrome against a bank pointed at the deployed foundry: the
  panel shows the limit, the dialog offers exactly three chips (the one equal to
  the limit in force is withheld), Continue is disabled until one is picked,
  and the default transport writes a `dc_api_signed` row carrying a 7168-byte
  inline signed request object with **no QR canvas**, while `?dcapi=unsigned`
  writes a `dc_api` row with a 4409-byte bare parameter object. **The wallet
  button was clicked**, not merely rendered — this repo has mistaken the one
  for the other before.

What clicking it showed is itself worth recording: with no wallet installed,
`navigator.credentials.get()` neither resolves nor rejects within 8 seconds, so
the dialog stays on its waiting face and the QR fallback is never reached. That
is the shared DC API path, not anything this flow added, and Cancel remains
available throughout — but it means "the wallet button works" is still unproven
even after the click.

What cannot be verified here: whether a real wallet accepts the ad-hoc metadata
JWT at all. Four of §5.3's steps are structurally settled above (`typ`, `iss`,
`transaction_data_type`, and the credential binding — the ad-hoc JWT's `x5c` is
byte-identical to the credential-metadata JWT's). Two are not: whether the
signature verifies in the wallet's own crypto, and whether the wallet's **trust
store** holds `CN=Foundry Root CA (foundry.digitallabor.dev)`. Either failure
happens *inside the wallet with no server-side trace* — from the bank's side a
rejected metadata JWT and a holder pressing Cancel are the same event. Also
unknown: whether any wallet implements the `iso_currency_amount` value type or
falls back to rendering the raw `"2000.00 EUR"` (survivable; the fallback is to
drop `value_type` and send pre-formatted text, at the cost of baking a locale
into a hashed payload), and whether the consent screen actually looks like the
one the design opens with — which is the entire point of the feature and can
only be confirmed by a human with a device.

Nothing has ever driven `refreshLimitChangeState` past `pending` against a real
verdict, so the ownership gate, `applyLimitChange` and the whole
`verified → applied` path are unexercised outside the suite. `?dcapi=unsigned`
is the diagnostic to hand the operator: it is the same flow over the previously
exercised unsigned form, so a wallet that succeeds there and fails by default
has localised the problem to the signature.

**No wallet has answered a SEND-MONEY presentation**, as of 2026-10-20. This
flow sits on exactly the same unverified leg as the limit change, with one more
thing riding on it: the limit change asks a wallet to approve a *number*, and
this asks it to approve a *payment*, so a consent screen that renders wrongly
here costs money rather than a setting.

What IS verified, 20 assertions out of 20 against the **deployed** foundry
(port-forward 9100), asserting on the request object foundry SERVES rather than
on a 200:

- the `transaction_data` entry served at `request_uri` decodes **byte-exact** to
  what was sent — `{ amount: "250.00 EUR", payee_name: "Max Mustermann",
  payee_iban: "DE89 3704 0044 0532 0130 00", purpose: "Rent October" }` — with
  `metadata` present and equal to the minted JWT;
- the minted JWT is a 3-segment compact JWS, `typ:
  adhoc-transaction-metadata+jwt`, `alg: ES256`, `transaction_data_type` equal
  to the entry's own `type` (`urn:paso:sca:dev.digitallabor:transfer:1`), and
  `exp - iat` = 900;
- its echoed metadata carries the four claims in consent order (amount,
  payee_name, payee_iban, purpose), `value_type: iso_currency_amount` on
  `amount` **and on nothing else**, bare `en`/`de` on every claim display and on
  all four `ui_labels`, and the `security_hint` verbatim in both locales;
- `credential_ids` is `["sparkassen_auth"]` against a DCQL query whose only
  credential id is `sparkassen_auth`, and a deliberately bogus one is **HTTP
  400** — so the 200s are evidence rather than serde dropping a field;
- an entry with `metadata` **deliberately omitted is accepted at HTTP 200**,
  which is the measurement that makes `startTransfer`'s mint-before-request
  ordering load-bearing rather than belt-and-braces: nothing server-side
  prevents the anti-goal.

And in real headless Chrome against a bank pointed at the deployed foundry: the
default transport writes a `dc_api_signed` row carrying a **7676-byte** inline
signed request object with **no QR canvas**, `?dcapi=unsigned` writes a `dc_api`
row with a **4790-byte** bare parameter object, the stored IBAN is the
normalised form of a spaced one typed into the field, and a German-typed
`250,00` is stored as 25000 cents.

**The wallet button was clicked, and here the click told us something new.**
With no wallet installed, `navigator.credentials.get()` **rejected** within ~4
seconds — the opposite of what the limit-change entry above records, where the
same call neither resolved nor rejected within 8 and the QR fallback was never
reached. So this flow's recovery path was exercised end to end: `dcError` was
set, the dialog offered **Show QR code**, and clicking it took the QR count
**0 → 1** while withdrawing the recovery button. Do not generalise either
observation into a claim about how Chrome behaves; record which one you saw.

What is STILL unobserved, and it is the whole feature: whether a real wallet
renders this four-claim consent screen at all, whether it is readable on a
phone, whether `iso_currency_amount` is implemented or falls back to the raw
`"250.00 EUR"`, and whether `security_hint` is honoured verbatim. The strongest
prior available is that El Paso accepted the limit change's ad-hoc JWT over the
same `x5c` chain — that settles PaSO §5.3's signature and credential-binding
steps *for that wallet*, and is not the same as having run this.

Nothing has ever driven `refreshTransferState` past `pending` against a real
verdict, so **the ownership gate, the binding gate, `applyTransfer` and the
whole `verified → applied` path — including every debit this feature can
write — are exercised only by the suite.** No money has moved outside a test.
`?dcapi=unsigned` is the diagnostic to hand the operator.

**No wallet has answered a PHONE-CHANGE presentation**, as of 2026-10-20. This
flow sits on exactly the same unverified leg as the limit change and the
transfer, and it is the first in this repo whose `transaction_data` claims are
**plain text** — two strings and nothing else — so it is also the cleanest test
of whether a wallet renders a consent screen the bank did not have to describe
with a value type.

What IS verified, 26 assertions out of 26 against the **deployed** foundry
(port-forward 9100), asserting on the request object foundry SERVES rather than
on a 200:

- the served `transaction_data` entry decodes **byte-exact** to what was sent —
  `{ old_phone: "+49 171 5555555", new_phone: "+49 172 66666666" }` — with
  `metadata` present and equal to the minted JWT;
- the minted JWT is a 3-segment compact JWS, `typ:
  adhoc-transaction-metadata+jwt`, `alg: ES256`, `transaction_data_type` equal
  to the entry's own `type` (`urn:paso:sca:dev.digitallabor:phone-change:1`),
  and `exp - iat` = 900;
- its echoed metadata carries both claims in consent order (old then new),
  **no `value_type` on either**, bare `en`/`de` on every claim display and on
  all four `ui_labels`, `affirmative_action_label` reading *Confirm number* /
  *Nummer bestätigen*, and the `security_hint` verbatim in both locales;
- `credential_ids` is `["sparkassen_auth"]` against a DCQL query whose only
  credential id is `sparkassen_auth`, and a deliberately bogus one is **HTTP
  400** — so the 200s are evidence rather than serde dropping a field;
- an entry with `metadata` **deliberately omitted is accepted at HTTP 200**,
  re-confirming for a third feature that nothing server-side prevents the
  anti-goal and that `startPhoneChange`'s mint-before-request ordering is the
  only guard;
- `dc_api_signed` serves `protocol: openid4vp-v1-signed`, `response_mode:
  dc_api.jwt`, `expected_origins` including
  `https://sparkasse-musterstadt.digitallabor.dev`, and the entry — `metadata`
  and all — *inside* the signature.

And in real headless Chrome against a bank pointed at the deployed foundry, 29
assertions out of 29: the panel renders below Credentials and above Recent
transactions with both rows; Change opens a dialog whose `input[type=tel]` is
pre-filled with the number in force; Continue is disabled while the number is
unchanged, **stays** disabled for the same number reformatted
(`+491715555555`), stays disabled for one with no `+`, and enables for a
different one; the default transport writes a `dc_api_signed` row carrying a
**6971-byte** inline signed request object with **no QR canvas**;
`?dcapi=unsigned` writes a `dc_api` row with a **4261-byte** bare parameter
object; a number typed as `  +49 172  66666666 ` is stored collapsed; starting
a session does **not** write the user's number; and over real HTTP a
reformatted same number is 409 `phone_unchanged` while a non-string is 400.

**The wallet button was clicked**, not merely rendered, and the QR recovery was
exercised end to end — see the last bullet of **The phone number change**.

What is STILL unobserved, and it is the whole feature: whether a real wallet
renders this two-claim screen at all, whether `security_hint` is honoured
verbatim, and whether `affirmative_action_label` actually reads *"Confirm
number"* on the device. The strongest prior available is that El Paso accepted
the limit change's ad-hoc JWT over the same `x5c` chain — that settles PaSO
§5.3's signature and credential-binding steps *for that wallet*, and is not the
same as having run this.

Nothing has ever driven `refreshPhoneChangeState` past `pending` against a real
verdict, so **the ownership gate, the binding gate and `applyPhoneChange` —
including every write this feature can make to `users.phone_number` — are
exercised only by the suite.** No number has changed outside a test.
`?dcapi=unsigned` is the diagnostic to hand the operator.

Do not fake this. If a change depends on real wallet behaviour, say so.

The DC API work narrowed this further, in a way worth stating precisely.
Headless Chrome **does** expose `window.DigitalCredential` here (the DC API
plan wrongly assumed it does not), so everything up to the wallet handover is
locally verifiable and was verified: detection returns true, the merchant
creates a real `transport: dc_api` verification against a running foundry,
the row stores foundry's inline `dc_api_request` with `response_mode:
dc_api.jwt` and both URIs null, and the pay screen renders the DC API button
rather than a QR.

What remains unverified is only the leg that needs a wallet:
`navigator.credentials.get()` / `.create()` never resolve successfully here —
they throw, which is what exercised the fallback paths. So no wallet has ever
returned a `DigitalCredential`, no response has ever been relayed to
`/dc-api-response`, and `submitDcApiResponse` has never been called against a
real foundry.

**ARD Videothek (`apps/ardav`), as of 2026-12-03.** The wallet step has never
been exercised from this repo and the agent could not open the app in a
browser: the dev container has no Chrome, and `tools/cdp/cdp.mjs` hard-codes a
macOS path. What *was* verified, against real services: `GET /api/movies` under
`pnpm dev` with no TMDB key returned 150 live titles from mediathekviewweb.de
for `search=Tatort`, rated 16 and 6 by the keyword guess (2026-12-02); the unit
suite (225 tests, `fetch` stubbed) pins the rest; and
`FOUNDRY_ADMIN_KEY=placeholder pnpm --filter @demo/ardav build` is green (run
2026-12-03 in the container's scratch copy, with a placeholder rather than a real
key).
**Not verified by the agent:** any rendered screen, the age-chip filter, the
detail and age-check sheets, the player, the side-by-side look against `../ardav`
and TMDB (no key available — the poster and certification path ran only against
stubs).

**The foundry age check has been exercised over HTTP on its failure paths only.**
Against a real `pnpm dev` with `FOUNDRY_ADMIN_URL=http://127.0.0.1:9` (nothing
listening): `POST /api/age-checks` for 16 answered 502 `foundry_unavailable`, for
17 answered 400 `invalid_required_age`, `GET /api/age-checks/nope` answered 404
and `GET /` answered 200. Start and status were reached over HTTP; the DC API
relay route (`dc-api-response`) was not. There was **no foundry behind
it**: there is no foundry build in the dev container, so no verification request
was ever created, no `request_uri` was served, no `dc_api_response` was relayed
and no verdict was read. The expected local failure is a refused relay when
`http://localhost:3002` is missing from foundry's `dc_api_expected_origins`, which
the sheet answers with "QR-Code anzeigen". `apps/ardav/AGENTS.md` carries the
checklist for a person with a foundry, a tunnel and a phone.

**That person ran it on 2026-12-04, reported rather than measured here.** The
setup was a local foundry behind a devtunnel, credentials from the deployed bank,
and the deployed signing leaf pinned as a trust anchor. The **QR path passed end
to end** with s-you: the age check verified and the film played. **The DC API path
failed cross-device** (desktop browser to phone via the browser's own QR code)
with a wallet that supports it, while **same-device on Android worked** once the
origin ardav was served from (a devtunnel) was added to foundry's
`dc_api_expected_origins`; before that, the relay answered 502. The bank's DC API flow failed cross-device
the same way in the same test, so the cross-device failure is recorded as a known
limitation rather than an ardav defect. Its cause was not diagnosed. Details and the unrun items are in
`apps/ardav/AGENTS.md` under "Testing locally".

**Identity credentials (PID, Bank-ID), as of 2026-12-15: no offer has ever
succeeded.** No foundry reachable from here declares either type. The deployed
one will only once `dl-infra-k8s`'s `feature/identity-credentials` branch is
rolled out, and that branch is not pushed. The local
`../foundry/local-dev/config.yaml` declares a different `pid` (vct
`https://localhost:8443/vct/pid`, `given_name` and `birthdate` only) and no
`bank-id`.

What *was* verified, over real HTTP against `next dev` with a fresh seeded
database and `FOUNDRY_ADMIN_URL` pointing at a closed port:

- both routes answer 401 without a session;
- `POST /api/credentials/pid` answers 400 `unsupported_source` for
  `in_person`, `1`, `{}`, a body that is not JSON, and an empty body;
- anna gets 502 `foundry_unavailable` on both, each leaving one `failed` row
  with no card and no join key;
- a customer with no identity data gets 409 `identity_data_missing` on both,
  with no row written.

**Not verified:**

- a 200 carrying a real `openid-credential-offer://` link;
- foundry accepting the claim shapes the bank sends, including nested `address`
  and `place_of_birth`;
- the refusal of a 2xx reply without an offer link, which only the suite
  exercises;
- any wallet redeeming either offer, or how it renders the credential.

Ask the operator to roll out the `dl-infra-k8s` branch and issue one of each
before calling either credential working.

## foundry

Not in this repo. Run it from `../foundry`:

```bash
./target/debug/foundry serve --config config.yaml
```

- Admin API: `127.0.0.1:9000`, `Authorization: Bearer dev-admin-key` — never
  publicly exposed.
- Wallet-facing: `0.0.0.0:8443` — must be publicly reachable over HTTPS for a
  real device.
- Issuance states: `offered | issued`. Verification states:
  `pending | verified | failed`.
- `config.yaml` is gitignored there; it needs the `com.emvco.dpc.card`
  credential type. Validate with `foundry config validate`.
- **A long-running local foundry may silently predate the feature you are
  testing.** The local server here had been up since Aug 5 and returned `200`
  for a deliberately invalid `offer_display` — serde ignores unknown fields, so
  an old binary accepts new request members and drops them. A 200 is therefore
  not evidence that a new field was honoured. Either assert on the echo
  (`credential_offer.display`) or send a known-bad payload and require the
  rejection. `pkill -f 'target/debug/foundry serve'` and restart it after
  pulling.
- **A rejected display payload is HTTP 500, not 400** — body
  `{"error": "invalid request: <path>: <reason>"}`. The error *code* is
  `invalid_request`; the status is not. Verified 2026-08-19 on both the local and
  the deployed instance.
- **Send `transaction_data` as plain JSON.** foundry performs the OpenID4VP
  base64url encoding itself and adds `transaction_data_hashes_alg` when the key
  is absent (`or_insert_with`, so an explicitly sent value wins rather than
  conflicts).
- **foundry validates `transaction_data[].credential_ids` against the resolved
  query's credential ids.** An id no query declares is a hard 400, not a
  `verified: false` verdict. Verified 2026-08-19 against the deployed instance.
- **`VerificationResult` is `{ verified, checks, credentials[] }`.** There is no
  top-level `claims`, and top-level `checks` is cross-cutting only
  (`jwe_decryption`, `requested_credentials_answered`).
  `transaction_data_binding` lives in `credentials[i].checks`, and claims are
  held per credential and never merged. See `apps/merchant/AGENTS.md`.
- **The local and deployed foundry configs differ in their named queries.**
  `../foundry/config.yaml` has only `over18` and `payment-age-loyalty`; the
  deployed `dl-infra-k8s/foundry/foundry_config.yml` has `dpc`, `dpc_av`, `av`,
  `dpc_discovery`, `dpc_by_network`, `payment` and `payment_av`. The merchant
  needs `payment` and `payment_av`, so **neither** of its paths — not even a
  plain basket — can be exercised against a stock local foundry. That is
  stricter than the `dpc` era, when the ordinary path did work locally.
- **foundry now verifies several credentials per `vp_token`.** The deployed
  config's warning that `dpc_av` "CANNOT be fully verified" is stale — the
  openapi serves `credentials[]` and `verify.rs` has `select_presentations`
  (plural). Do not reason from that comment; `payment_av` depends on exactly the
  capability it claims is missing.
- **`credential_sets` swaps a top-level verdict key.** A query carrying
  `credential_sets` reports `credential_sets_satisfied` instead of
  `requested_credentials_answered`; the two are mutually exclusive. `payment`
  and `payment_av` both carry it. No merchant code reads either key — both gates
  read `result.credentials` — so this is a fact to know, not a dependency.
- **The deployed admin key is not `dev-admin-key`.** Read it with
  `kubectl -n foundry get secret foundry-admin -o jsonpath='{.data.admin-api-key}' | base64 -d`.
