# Demo landlord (`apps/landlord`) — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A new app `apps/landlord`, the website of a fictional property management company, that asks the s-you wallet for a creditworthiness proof (Bonitätsnachweis) through foundry and shows "Bonität bestätigt" only on foundry's `verified` plus `keine_negativmerkmale === true` and `einkommen_ueber_2000 === true`.

**Architecture:** A copy of ardav's foundry age check, reshaped for one fixed request: three server routes under `/api/creditworthiness-checks` drive `@demo/foundry-client` with an inline DCQL query; open checks live in an in-memory store keyed by foundry's verification id. Every decision (query, verdict, transport, panel affordance, copy) is a tested `.ts` module; one client component renders them inline on the listing page, using `@demo/ui`'s `useDcApiSupport`, `useStatusPoll`, `useIsTouch`, `QrCanvas`, `invokeDcGet` and `prepareDcApiRequest`. The app joins the one container image and gets its own Deployment, Service and host in the cluster.

**Tech Stack:** Next.js 15 (App Router), TypeScript strict, zod, vitest (`environment: "node"`), pnpm workspaces, `@demo/foundry-client`, `@demo/ui`; Kubernetes manifests in `dl-infra-k8s`.

**Spec:** `s-you-ios/docs/superpowers/specs/2026-12-17-creditworthiness-proof-design.md` (section "Proving creditworthiness to the demo landlord"). Template: `docs/superpowers/specs/2026-12-03-ardav-foundry-age-check-design.md` and its plan `docs/superpowers/plans/2026-12-03-ardav-foundry-age-check.md`; the code it produced in `apps/ardav/src/lib/age-*.ts`, `apps/ardav/src/app/api/age-checks/**` and `apps/ardav/src/components/ard/AgeVerificationDrawer.tsx` is what this plan copies.

**Part 3 of 3.** Part 1 (`2026-12-17-creditworthiness-proof-bank.md`) adds the credential type to foundry and the bank, and adds `https://hausverwaltung-musterstadt.digitallabor.dev` to foundry's `dc_api_expected_origins`. Part 2 is the s-you app. Everything here except the end-to-end check in Task 8 works without parts 1 and 2.

## Global Constraints

- Branch `develop/creditworthiness-proof` in `payment-banking-demo` (based on `feature/identity-credentials`). In `dl-infra-k8s`, the same branch part 1 uses. `pnpm`, never `npm`. Commands run from the repo root.
- Read the root `AGENTS.md` and `apps/ardav/AGENTS.md` first; every constraint there applies.
- Subagents: run `ef-context` first (container rules: blocked commands include `curl`, `wget`, `rm`, `git log`, `git show`; source must be outlined with `ast-grep outline` before being read whole).
- Before every `git add`/`git commit`: the container's Kommentar-Pass (read `git diff --cached`, remove narration/banners, document new public members fully, fix comments your change made wrong). End every commit message with a line `Kommentar-Pass: <result>` followed by `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`. Never `--no-verify`. Stage only the files the task names — the working tree holds line-ending-only changes in many files that must **not** be committed. No `git push`/`fetch`/`pull` without the user's explicit consent.
- Local imports are written `./foo.js` for `./foo.ts`. Decisions in `.ts`, rendering in `.tsx` (no vitest project matches `.tsx`).
- All UI copy is German; the exact strings are fixed in Task 5. Only fictional names and data. The page says it is a demo without a real tenant check.
- Accepted credential: query id `creditworthiness`, `format: "dc+sd-jwt"`, vct `https://creds.digitallabor.dev/vct/creditworthiness`. Claims asked for: exactly `["keine_negativmerkmale"]` and `["einkommen_ueber_2000"]`, no `values` constraint. Both compared with `=== true`, never truthiness. The level (2,000 €) is a server constant; the browser never sends it.
- The admin key never reaches the browser: `FoundryClient` is only constructed in server modules. The status route never returns the URI or the disclosed claims.
- "Is this a DC API session" is always `isDcApiTransport(t)`, never `t === "dc_api"`.
- No `await` may run between the "Bonität nachweisen" click handler starting and `invokeDcGet(...)`. `dcError` is never cleared when the "QR-Code anzeigen" session arrives.
- Port `3003`; public host `hausverwaltung-musterstadt.digitallabor.dev`. No database, no PVC.
- TDD: write the failing test, watch it fail for the stated reason, implement, watch it pass. Measure test counts; never project them. The gate is `pnpm check`.

## Review Focus

1. **React StrictMode runs the start effect twice in `pnpm dev`** → exactly one `POST /api/creditworthiness-checks` per page visit, or the QR shown belongs to a check nobody polls. Owned by Task 6 (in-flight ref, as in ardav's drawer) and checked in Task 8.
2. **A presentation that is "almost right"** — `verified: true` but `einkommen_ueber_2000: false`, only one of the two claims disclosed, `"true"` as a string, a claim nested under another key, or the credential answering another query id → `failed` with `not_confirmed`, never `verified`. Owned by Task 2.
3. **foundry rejects the relayed DC API answer** (e.g. the landlord's origin missing from `dc_api_expected_origins` → HTTP 400 at foundry) → the relay answers 502 and the page offers "QR-Code anzeigen" instead of hanging. Owned by Task 3, Task 4 (`answers 502 when foundry refuses the answer`) and Task 6 (the `!relayed.ok` branch).
4. **A poll that arrives after the verdict** (last tick, a second tab) → the cached verdict, not a 404 and not a new foundry call. Owned by Task 3 (`returns the cached verdict without calling foundry again`).
5. **The status response leaking what the wallet disclosed** → the poll answers exactly `{ state }` or `{ state, failureReason }`. Owned by Task 4 (key-set assertions).

---

### Task 1: Scaffold `apps/landlord` — package, configs, env, foundry client, transport

**Files:**
- Create: `apps/landlord/package.json`, `next.config.ts`, `tsconfig.json`, `vitest.config.ts`, `.env.example`, `next-env.d.ts` (generated by Next; commit as ardav does)
- Create: `apps/landlord/src/env.ts`, `src/env.test.ts`, `src/instrumentation.ts`
- Create: `apps/landlord/src/lib/foundry.ts`
- Create: `apps/landlord/src/lib/transport.ts`, `src/lib/transport.test.ts`
- Create: `apps/landlord/src/app/layout.tsx`, `src/app/globals.css`, `src/app/page.tsx` (placeholder heading only; Task 6 replaces it)

**Interfaces:**
- Produces: `getFoundry(): FoundryClient` (memoised, server-only), `env.FOUNDRY_ADMIN_URL: string` (default `http://127.0.0.1:9000`), `env.FOUNDRY_ADMIN_KEY: string` (required, min 1).
- Produces, from `lib/transport.ts` — a byte-for-byte copy of `apps/ardav/src/lib/transport.ts` (itself a copy of the merchant's): `PresentationTransport`, `DcApiForm`, `DC_API_FORM_PARAM`, `parseDcApiForm`, `selectTransport`, `isDcApiTransport`, `presentationProtocolFor`, `resolveDcApiProtocol`. Copy `transport.test.ts` with it.

- [ ] **Step 1: Measure the baseline.** Run `pnpm check`; record the per-project totals.
- [ ] **Step 2: Create the package.** `package.json` as ardav's, name `@demo/landlord`, scripts `dev: next dev --port 3003`, `start: next start --port ${PORT:-3003}`, `build`, `typecheck`, `test`; dependencies `@demo/foundry-client`, `@demo/ui` (`workspace:*`), `next`, `react`, `react-dom`, `zod`, `lucide-react` — same versions as ardav; no Tailwind, no `hls.js`/`motion`. `next.config.ts`, `tsconfig.json` and `vitest.config.ts` copied from ardav (`test.env` sets `FOUNDRY_ADMIN_URL` and `FOUNDRY_ADMIN_KEY` only). Styling is plain CSS in `globals.css` (design tokens are not shared between apps). Run `pnpm install`. Expected: success, lockfile updated.
- [ ] **Step 3: Write the failing env tests** in `env.test.ts`, mirroring ardav's without the TMDB cases: defaults the admin URL to `http://127.0.0.1:9000`; `parseEnv({})` throws matching `/FOUNDRY_ADMIN_KEY/`; an empty key throws; the error message starts with `Invalid landlord environment configuration`.
- [ ] **Step 4: Run** `pnpm --filter @demo/landlord test`. Expected: FAIL, `parseEnv` not found.
- [ ] **Step 5: Implement** `env.ts` (`parseEnv(raw): Env`, `env`), `instrumentation.ts` (log prefix `[landlord]`), `lib/foundry.ts`, the transport copy, `.env.example` (`FOUNDRY_ADMIN_URL=http://127.0.0.1:9000`, `FOUNDRY_ADMIN_KEY=`), `layout.tsx` (`lang="de"`, title `Hausverwaltung Musterstadt – Demo`).
- [ ] **Step 6: Run** `pnpm --filter @demo/landlord test` and `pnpm --filter @demo/landlord typecheck`. Expected: PASS.
- [ ] **Step 7: Commit** `feat(landlord): scaffold the demo landlord app`.

### Task 2: The query and the verdict

**Files:**
- Create: `apps/landlord/src/lib/creditworthiness-query.ts`, `creditworthiness-query.test.ts`
- Create: `apps/landlord/src/lib/creditworthiness-verdict.ts`, `creditworthiness-verdict.test.ts`

**Interfaces:**
- Produces: `CREDITWORTHINESS_QUERY_ID = "creditworthiness"`, `CREDITWORTHINESS_VCT = "https://creds.digitallabor.dev/vct/creditworthiness"`, `REQUIRED_CLAIMS = ["keine_negativmerkmale", "einkommen_ueber_2000"] as const`, `buildCreditworthinessQuery(): Record<string, unknown>`.
- Produces: `type CheckFailureReason = "not_verified" | "not_confirmed" | "expired" | "foundry_unavailable"`, `type CheckStatus = { state: "pending" } | { state: "verified" } | { state: "failed"; failureReason: CheckFailureReason }`, `creditworthinessVerdict(transaction: unknown): CheckStatus`.

- [ ] **Step 1: Write the failing query test:**

```ts
it("asks for exactly the two claims of the creditworthiness credential", () => {
  expect(buildCreditworthinessQuery()).toEqual({
    credentials: [{
      id: "creditworthiness",
      format: "dc+sd-jwt",
      meta: { vct_values: ["https://creds.digitallabor.dev/vct/creditworthiness"] },
      claims: [{ path: ["keine_negativmerkmale"] }, { path: ["einkommen_ueber_2000"] }],
    }],
  });
});
```

- [ ] **Step 2: Write the failing verdict tests**, modelled on ardav's `age-verdict.test.ts`, with `ok = { state: "verified", result: { verified: true, credentials: [{ query_id: "creditworthiness", claims: { keine_negativmerkmale: true, einkommen_ueber_2000: true } }] } }`:
  - `ok` → `{ state: "verified" }`
  - `einkommen_ueber_2000: false` → `failed`/`not_confirmed`; same for `keine_negativmerkmale: false`
  - one claim missing → `not_confirmed`; a claim as `"true"` → `not_confirmed`; claims nested (`claims: { bonitaet: { … } }`) → `not_confirmed`
  - same claims under `query_id: "av_sdjwt"` → `not_confirmed`
  - `result.verified: false` → `not_verified`; `state: "failed"` → `not_verified`; `null`, `"x"`, `{}` → `not_verified`
  - `state: "pending"` and an unknown state string → `{ state: "pending" }`
- [ ] **Step 3: Run** the two test files. Expected: FAIL, modules not found.
- [ ] **Step 4: Implement** both modules. The verdict follows `ageVerdict` line for line, with the claim check being `REQUIRED_CLAIMS.every((c) => claims?.[c] === true)`.
- [ ] **Step 5: Run.** Expected: PASS.
- [ ] **Step 6: Commit** `feat(landlord): add the creditworthiness query and verdict`.

### Task 3: In-memory checks and the start / refresh / relay operations

**Files:**
- Create: `apps/landlord/src/lib/check-store.ts`, `check-store.test.ts`
- Create: `apps/landlord/src/lib/checks.ts`, `checks.test.ts`

**Interfaces:**
- Consumes: Task 1 transport, Task 2 query and verdict.
- Produces, from `check-store.ts` — ardav's `age-check-store.ts` without `requiredAge`: `CHECK_PENDING_MS = 300_000`, `CHECK_RETAIN_MS = 900_000`, `interface CheckSession { id; transport: PresentationTransport; createdAt: number; verdict: CheckStatus | null }`, `class CheckStore { put; get(id, now); size(); settle(id, verdict) }`, `getCheckStore(): CheckStore` on `globalThis` under `Symbol.for("landlord.checkStore")`.
- Produces, from `checks.ts`: `interface CheckStart { id: string; transport: PresentationTransport; openid4vpUri: string | null; dcApiRequest: unknown; dcApiProtocol: string | null }`, `startCheck(foundry, store, requested: PresentationTransport, now: number): Promise<{ ok: true; start: CheckStart } | { ok: false; reason: "foundry_unavailable" }>`, `refreshCheck(foundry, store, id: string, now: number): Promise<{ ok: true; status: CheckStatus } | { ok: false; reason: "not_found" | "foundry_unavailable" }>`, `relayCheckResponse(foundry, store, id: string, response: string, now: number): Promise<{ ok: true } | { ok: false; reason: "not_found" | "not_dc_api" | "foundry_unavailable" }>`.

- [ ] **Step 1: Write the failing tests.** Copy `apps/ardav/src/lib/age-check-store.test.ts` and `age-checks.test.ts` (including the `harness(...replies)` helper around a real `FoundryClient`) and adapt: drop the age argument, expect `buildCreditworthinessQuery()` as the sent `dcql_query`, and use the Task 2 `ok` transaction for "verifies and caches". Drop "reads the verdict against the stored age". Keep every other case by name, in particular `opens a request_uri check with an inline query and nothing else`, `fails soft to request_uri and records what was served`, `returns the cached verdict without calling foundry again`, `asks foundry before expiring and expires a check still pending past the window`, `signals foundry_unavailable when foundry throws inside the window, leaving the check pending`, `refuses a request_uri session without calling foundry`.
- [ ] **Step 2: Run.** Expected: FAIL, modules not found.
- [ ] **Step 3: Implement** both modules by adapting ardav's; `startCheck` sends `{ transport: requested, dcql_query: buildCreditworthinessQuery() }` and nothing else.
- [ ] **Step 4: Run.** Expected: PASS.
- [ ] **Step 5: Commit** `feat(landlord): keep creditworthiness checks in memory and drive foundry`.

### Task 4: The three routes

**Files:**
- Create: `apps/landlord/src/app/api/creditworthiness-checks/route.ts` and `route.test.ts`
- Create: `apps/landlord/src/app/api/creditworthiness-checks/[id]/route.ts`
- Create: `apps/landlord/src/app/api/creditworthiness-checks/[id]/dc-api-response/route.ts`

**Interfaces:**
- Consumes: Task 3 operations, `getCheckStore()`, `getFoundry()`.
- Produces (HTTP):
  - `POST /api/creditworthiness-checks`, body `{ transport }` → 201 `CheckStart`; 400 `invalid_request` (unreadable body, unknown transport); 502 `foundry_unavailable`. Any other body member is ignored.
  - `GET /api/creditworthiness-checks/{id}` → 200 `CheckStatus`; 404 `not_found`; 503 `foundry_unavailable`.
  - `POST /api/creditworthiness-checks/{id}/dc-api-response`, body `{ response: string }` → 204; 400 `invalid_request`; 404; 409 `not_dc_api`; 502 `foundry_unavailable`.

- [ ] **Step 1: Write the failing route tests** in one `route.test.ts`, copied from `apps/ardav/src/app/api/age-checks/route.test.ts` (same way of stubbing foundry) and adapted. Drop the required-age cases; add `ignores a level sent by the browser` (body `{ transport: "request_uri", einkommen: 1000 }` → the `dcql_query` sent to foundry still equals `buildCreditworthinessQuery()`). Status cases assert the exact key set: `expect(Object.keys(body)).toEqual(["state"])` while pending and verified, `["state", "failureReason"]` when failed — never `claims` or `openid4vpUri`. Keep `answers 502 when foundry refuses the answer` and `answers 409 for a request_uri session`.
- [ ] **Step 2: Run.** Expected: FAIL, route modules not found.
- [ ] **Step 3: Implement** the three routes after ardav's, all `export const dynamic = "force-dynamic"`.
- [ ] **Step 4: Run.** Expected: PASS.
- [ ] **Step 5: Commit** `feat(landlord): add the start, status and relay routes`.

### Task 5: The panel's decisions and its German copy

**Files:**
- Create: `apps/landlord/src/lib/check-panel-state.ts`, `check-panel-state.test.ts`
- Create: `apps/landlord/src/lib/check-copy.ts`, `check-copy.test.ts`
- Create: `apps/landlord/src/lib/wallet-error.ts`, `wallet-error.test.ts`

**Interfaces:**
- Produces, from `check-panel-state.ts` — ardav's `age-sheet-state.ts` renamed: `type CheckAffordance = "preparing" | "dc-api" | "recovery" | "deep-link" | "qr"`, `selectCheckAffordance(session, dcError, isTouch)`, `pollsSession(session, dcError)`, `showsDcButton`, `showsQrRecovery`, `showsWalletLink`, `showsQr`, `isCheckTerminal(status)`, `type CheckOutcome = "waiting" | "verified" | "failed"`, `selectCheckOutcome(status, poll, startFailed)`. Copy its tests with it.
- Produces: `LISTING` and `CHECK_COPY` (constants below), `checkFailureMessage(reason: string | undefined): string`.
- Produces: `DC_NOT_SUPPORTED`, `describeWalletError(err: unknown): string` — ardav's `age-verification-error.ts` with "Altersverifikation" replaced by "Der Bonitätsnachweis"; copy its tests.

- [ ] **Step 1: Write the failing tests.** The state tests are ardav's, renamed. `check-copy.test.ts` pins the failure texts:

```ts
it("explains each failure in German, never with an internal reason name", () => {
  expect(checkFailureMessage("not_confirmed")).toBe("Ihr Nachweis bestätigt die geforderten Angaben nicht.");
  expect(checkFailureMessage("expired")).toBe("Die Anfrage ist abgelaufen. Bitte versuchen Sie es erneut.");
  expect(checkFailureMessage("foundry_unavailable")).toBe("Der Nachweis ist gerade nicht erreichbar. Bitte versuchen Sie es später erneut.");
  expect(checkFailureMessage("not_verified")).toBe("Ihr Nachweis konnte nicht bestätigt werden.");
  expect(checkFailureMessage(undefined)).toBe("Ihr Nachweis konnte nicht bestätigt werden.");
  expect(checkFailureMessage("whatever")).toBe("Ihr Nachweis konnte nicht bestätigt werden.");
});
```

- [ ] **Step 2: Run.** Expected: FAIL, modules not found.
- [ ] **Step 3: Implement.** The fixed copy (all fictional):

```ts
export const LISTING = {
  company: "Hausverwaltung Musterstadt",
  demoNotice: "Demo – keine echte Bonitätsprüfung. Alle Angaben sind erfunden.",
  title: "3-Zimmer-Wohnung, Lindenstraße 12, Musterstadt",
  facts: ["78 m²", "2. Obergeschoss", "Kaltmiete 950 €", "frei ab sofort"],
} as const;

export const CHECK_COPY = {
  heading: "Bonität nachweisen",
  intro: "Bevor wir Ihnen den Mietvertrag schicken, benötigen wir nur zwei Angaben aus Ihrer Wallet: dass keine Negativmerkmale vorliegen und dass Ihr monatliches Nettoeinkommen über 2.000 € liegt.",
  preparing: "Nachweis wird vorbereitet…",
  dcButton: "Bonität nachweisen",
  scanQr: "Scannen Sie diesen Code mit der Wallet-App auf Ihrem Smartphone.",
  openInWallet: "In Wallet öffnen",
  showQr: "QR-Code anzeigen",
  waiting: "Warte auf Ihre Wallet…",
  qrAlt: "QR-Code für den Bonitätsnachweis",
  confirmedHeading: "Bonität bestätigt",
  confirmedStatements: ["Keine Negativmerkmale", "Monatliches Nettoeinkommen über 2.000 €"],
  failedHeading: "Nachweis nicht bestätigt",
  retry: "Erneut versuchen",
} as const;
```

- [ ] **Step 4: Run.** Expected: PASS.
- [ ] **Step 5: Commit** `feat(landlord): add the check panel's decisions and copy`.

### Task 6: The listing page and the check panel

**Files:**
- Modify: `apps/landlord/src/app/page.tsx`
- Create: `apps/landlord/src/components/ListingPage.tsx`, `src/components/CreditworthinessCheck.tsx`
- Modify: `apps/landlord/src/app/globals.css`

**Interfaces:**
- Consumes: Tasks 1–5.
- Produces: `CreditworthinessCheck({ dcApiForm, onVerified }: { dcApiForm: DcApiForm; onVerified: () => void })` — the seam for the later agreement step: document signing attaches its step to `onVerified`. Until then `ListingPage` shows the confirmed view (`confirmedHeading` plus both `confirmedStatements`) on `onVerified`.

- [ ] **Step 1: `page.tsx`** — `force-dynamic`, reads `?dcapi=` with `parseDcApiForm` exactly as ardav's `page.tsx`, renders `<ListingPage dcApiForm={…} />`.
- [ ] **Step 2: `CreditworthinessCheck.tsx`** — adapt `AgeVerificationDrawer.tsx` into an inline panel (no bottom sheet, no close): start one check on mount as soon as `useDcApiSupport("get", presentationProtocolFor(dcApiForm))` has resolved, guarded by an in-flight ref so StrictMode's second effect run sends no second POST; poll with `useStatusPoll` while `pollsSession` is true; the DC API click calls `invokeDcGet(prepareDcApiRequest(...))` before any `await`, then relays to `/api/creditworthiness-checks/{id}/dc-api-response` and sets `dcError` on a non-2xx relay; "QR-Code anzeigen" starts a fresh `request_uri` check without clearing `dcError`. On `failed` it shows `failedHeading`, `checkFailureMessage(reason)` (or `describeWalletError` text for a wallet error) and `retry`, which resets the panel and starts a new check. Every page load starts a new check.
- [ ] **Step 3: `ListingPage.tsx`** — header with `LISTING.company` and `demoNotice` always visible, the flat (`title`, `facts`), then the check panel, then the confirmed view after `onVerified`.
- [ ] **Step 4: Build.** Run `pnpm --filter @demo/landlord typecheck && pnpm --filter @demo/landlord build`. Expected: both succeed.
- [ ] **Step 5: Look at it.** With a local foundry (see ardav's AGENTS.md for the local setup) run `pnpm --filter @demo/landlord dev`; open `http://localhost:3003` in Firefox (QR shown at once, one POST in the server log), and in Chrome via `tools/cdp` if available (button "Bonität nachweisen", no QR flash). Record what was and was not checked.
- [ ] **Step 6: Commit** `feat(landlord): add the listing page and the creditworthiness check panel`.

### Task 7: Image, entrypoint and cluster

**Files:**
- Modify: `Dockerfile` (build line `&& pnpm --filter @demo/landlord run build`; COPY of `apps/landlord/.next/standalone`, `.next/static`, `public` if the app has one; `EXPOSE 3000 3001 3002 3003`; header comment "all four apps")
- Modify: `docker-entrypoint.sh` (accept `landlord`; usage text; `PORT` default `3003`; `DATABASE_PATH` only for `bank` and `merchant`)
- Modify (dl-infra-k8s): `payment-banking-demo/manifest.yml` — Deployment `landlord` and Service `landlord` copied from `ardav` (no `TMDB_API_KEY`; `args: ["landlord"]`; `PORT` and `containerPort` `3003`; probes on `/`; `replicas: 1`, `strategy: Recreate`, same comment about in-memory checks); VirtualService host `hausverwaltung-musterstadt.digitallabor.dev` plus its explicit host-match route to `landlord:3003`
- Modify (dl-infra-k8s): `payment-banking-demo/Makefile` (header line and `LANDLORD_HOST := hausverwaltung-musterstadt.digitallabor.dev` where the other hosts are listed), `payment-banking-demo/README.md` and `build-job.yml`'s "all three apps" comment

- [ ] **Step 1: Check the entrypoint by hand.** `sh -n docker-entrypoint.sh`; then `sh docker-entrypoint.sh nope; echo $?` → `64` with the usage naming `landlord`.
- [ ] **Step 2: Validate the manifest.** No cluster access from the container: check with `python3 -c "import yaml,sys; list(yaml.safe_load_all(open(sys.argv[1])))" payment-banking-demo/manifest.yml` (parses) and read the diff against the `ardav` block.
- [ ] **Step 3: Commit** in each repo: `build(landlord): add the landlord to the image and entrypoint` and `feat(payment-banking-demo): deploy the demo landlord at hausverwaltung-musterstadt.digitallabor.dev`. State in the messages that no image was built (no Docker in the container) and nothing was applied to the cluster. The build job builds `main`, so deployment follows the merge.

### Task 8: Documentation and the end-to-end checklist

**Files:**
- Create: `apps/landlord/AGENTS.md` (role, port 3003, no database, env table, the check and its verdict, the `onVerified` seam for document signing, test count, what is unverified)
- Modify: root `AGENTS.md` (opening per-app list, "What this is", Layout block, Dockerfile/entrypoint lines, baseline test count)
- Modify: `README.md` (app list, `cp apps/landlord/.env.example …`, `pnpm dev` ports, env table, container section and the entrypoint's accepted names)

- [ ] **Step 1: Write the docs.** Re-measure `pnpm check` and put the measured totals in both AGENTS files.
- [ ] **Step 2: Write the end-to-end checklist** into `apps/landlord/AGENTS.md`, to be run by the user once parts 1 and 2 are deployed: (a) desktop Firefox → QR → scanned with s-you → consent → "Bonität bestätigt"; (b) iPhone Safari → "In Wallet öffnen" → s-you → back in Safari, page confirmed; (c) Chrome with DC API → "Bonität nachweisen" → s-you does not answer → "QR-Code anzeigen" → QR path works; (d) wallet without a Bonitätsnachweis → s-you offers to request it. Until run, state "No real wallet has answered the landlord" under Known-unverifiable.
- [ ] **Step 3: Run** `pnpm check`. Expected: PASS with the measured counts.
- [ ] **Step 4: Commit** `docs(landlord): document the demo landlord`.
