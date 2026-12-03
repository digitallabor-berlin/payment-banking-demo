# ARD Videothek age check via foundry — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Replace ardav's unverified Silver Bullet age check with a foundry-verified one: DC API where the browser has it, a `request_uri` QR otherwise, a "QR-Code anzeigen" fallback, and playback only on foundry's `verified` plus `age_over_<N> === true`.

**Architecture:** Three server routes under `/api/age-checks` drive `@demo/foundry-client` with an inline DCQL query for the bank's SD-JWT age credential; open sessions live in an in-memory store keyed by foundry's verification id. Every decision (query, verdict, transport, sheet affordance, copy) is a tested `.ts` module; `AgeVerificationDrawer.tsx` only renders them, using `@demo/ui`'s `useDcApiSupport`, `useStatusPoll`, `QrCanvas` and `invokeDcGet`.

**Tech Stack:** Next.js 15 (App Router), TypeScript strict, zod, vitest (`environment: "node"`), pnpm workspaces, `@demo/foundry-client`, `@demo/ui`.

**Spec:** `docs/superpowers/specs/2026-12-03-ardav-foundry-age-check-design.md`

## Global Constraints

- Branch `develop/connect-foundry`. `pnpm`, never `npm`. Commands run from the repo root.
- Read the root `AGENTS.md` and `apps/ardav/AGENTS.md` first; every constraint there applies.
- Subagents: run `ef-context` first (container rules: blocked commands include `curl`, `wget`, `rm`, `git log`, `git show`; source must be outlined with `ast-grep outline` before being read whole).
- Before every `git add`/`git commit`: the container's Kommentar-Pass (read `git diff --cached`, remove narration/banners, document new public members fully, fix comments your change made wrong). End every commit message with a line `Kommentar-Pass: <result>` followed by `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`. Never `--no-verify`. Stage only the files the task names — the working tree holds line-ending-only changes in many files and an untracked `docs/ui/presentation_flow/` that must **not** be committed.
- Local imports are written `./foo.js` for `./foo.ts`.
- Decisions in `.ts`, rendering in `.tsx` (no vitest project matches `.tsx`).
- All UI copy is German. Exact new strings are fixed in Task 5.
- Accepted credential: only `av_sdjwt`, `format: "dc+sd-jwt"`, vct `https://creds.digitallabor.dev/vct/av`. No mdoc anywhere.
- Required age is exactly `16` or `18`. Claim compared with `=== true`, never truthiness.
- The admin key never reaches the browser: `FoundryClient` is only constructed in server modules.
- "Is this a DC API session" is always `isDcApiTransport(t)`, never `t === "dc_api"`.
- No `await` may run between the "Alter nachweisen" click handler starting and `navigator.credentials.get()` (via `invokeDcGet`).
- `dcError` is never cleared when the "QR-Code anzeigen" session arrives.
- TDD: write the failing test, watch it fail for the stated reason, implement, watch it pass. Measure test counts; never project them.
- The gate is `pnpm check` (typecheck + test across all projects). Current baseline 1424 (90 in ardav), measured 2026-12-02 — re-measure at the start of Task 1.

## Review Focus

1. **React StrictMode runs the drawer's start effect twice in `pnpm dev`** → exactly one `POST /api/age-checks` per opening must reach the server, or the QR shown may belong to a session nobody polls. Owned by Task 6 (an in-flight ref) and checked in Task 7's browser checklist.
2. **A poll that arrives after the verdict** (the sheet's last tick, or a second tab) → must re-read the cached verdict, not 404 and not re-poll foundry. Owned by Task 3 (`returns the cached verdict without calling foundry again`).
3. **foundry rejects the relayed DC API answer** (e.g. the KB-JWT audience mismatch you get when `http://localhost:3002` is missing from `dc_api_expected_origins`, which foundry reports as HTTP 400) → the relay answers non-2xx and the sheet offers "QR-Code anzeigen" instead of hanging. Owned by Task 4 (`answers 502 when foundry refuses the answer`) and Task 6 (the `!response.ok` branch).
4. **A presentation that is "almost right"** — `verified: true` but `age_over_18` on a 16 film, `"true"` as a string, the claim nested, or the credential answering a different query id → `failed` with `age_not_confirmed`, never `verified`. Owned by Task 2.
5. **Closing the sheet and opening it again** (same film or another) → a fresh session with fresh `dcError`, never the previous session's QR or verdict. Owned by Task 6 (state reset on `show` → `false`) and checked in Task 7's browser checklist.

---

### Task 1: Wire ardav to foundry — dependencies, env, client, transport

**Files:**
- Modify: `apps/ardav/package.json` (dependencies)
- Modify: `apps/ardav/next.config.ts` (add `transpilePackages`)
- Modify: `apps/ardav/vitest.config.ts` (`test.env`)
- Modify: `apps/ardav/src/env.ts`, `apps/ardav/src/env.test.ts`
- Modify: `apps/ardav/.env.example` (see Step 7)
- Create: `apps/ardav/src/lib/foundry.ts`
- Create: `apps/ardav/src/lib/transport.ts`, `apps/ardav/src/lib/transport.test.ts`

**Interfaces:**
- Produces: `getFoundry(): FoundryClient` (memoised, server-only).
- Produces, from `lib/transport.ts` — a byte-for-byte copy of `apps/merchant/src/lib/transport.ts`, as the bank's is: `type PresentationTransport = "request_uri" | "dc_api" | "dc_api_signed"`, `type DcApiForm = "signed" | "unsigned"`, `DC_API_FORM_PARAM = "dcapi"`, `parseDcApiForm(raw: string | null | undefined): DcApiForm`, `selectTransport(dcApiSupported: boolean | null, form: DcApiForm): PresentationTransport`, `isDcApiTransport(transport: string): boolean`, `presentationProtocolFor(form: DcApiForm): string`, `resolveDcApiProtocol(requested: PresentationTransport, returned: string | null | undefined): string | null`.
- Produces: `env.FOUNDRY_ADMIN_URL: string` (default `http://127.0.0.1:9000`), `env.FOUNDRY_ADMIN_KEY: string` (required). `AGE_VERIFICATION_REQUEST_URL` stays until Task 6.

- [ ] **Step 1: Measure the baseline.** Run `pnpm check`. Record the per-project totals; expect 1424 / ardav 90. If they differ, record what you measured and use it.

- [ ] **Step 2: Add the dependencies.** In `apps/ardav/package.json` add `"@demo/foundry-client": "workspace:*"` and `"@demo/ui": "workspace:*"` to `dependencies`; in `next.config.ts` add `transpilePackages: ["@demo/ui", "@demo/foundry-client"]` (as the merchant has). Run `pnpm install`. Expected: success, lockfile updated.

- [ ] **Step 3: Write the failing env tests** in `env.test.ts`. Every existing `parseEnv({...})` call gains `FOUNDRY_ADMIN_KEY: "k"` (a `const base = { FOUNDRY_ADMIN_KEY: "k" }` spread). Add:

```ts
it("defaults the foundry admin URL to the local admin listener", () => {
  expect(parseEnv(base).FOUNDRY_ADMIN_URL).toBe("http://127.0.0.1:9000");
});
it("requires the foundry admin key, naming it", () => {
  expect(() => parseEnv({})).toThrow(/FOUNDRY_ADMIN_KEY/);
});
it("rejects an empty foundry admin key", () => {
  expect(() => parseEnv({ FOUNDRY_ADMIN_KEY: "" })).toThrow(/FOUNDRY_ADMIN_KEY/);
});
it("rejects a malformed foundry admin URL, naming it", () => {
  expect(() => parseEnv({ ...base, FOUNDRY_ADMIN_URL: "nope" })).toThrow(/FOUNDRY_ADMIN_URL/);
});
```

- [ ] **Step 4: Run** `pnpm --filter @demo/ardav test src/env.test.ts`. Expected: the four new tests FAIL (unknown keys are stripped, so the default test reads `undefined` and the throw tests do not throw).

- [ ] **Step 5: Implement.** Add `FOUNDRY_ADMIN_URL: z.string().url().default("http://127.0.0.1:9000")` and `FOUNDRY_ADMIN_KEY: z.string().min(1)` to the schema; add `FOUNDRY_ADMIN_KEY: "test-admin-key"` and `FOUNDRY_ADMIN_URL: "http://foundry.test:9000"` to `vitest.config.ts`'s `test.env`. Create `lib/foundry.ts` exactly like `apps/merchant/src/lib/foundry.ts` (memoised `getFoundry()` from `env`).

- [ ] **Step 6: Copy the transport module and its test.** Copy `apps/merchant/src/lib/transport.ts` → `apps/ardav/src/lib/transport.ts` and `apps/merchant/src/lib/transport.test.ts` → `apps/ardav/src/lib/transport.test.ts` unchanged. Run `pnpm --filter @demo/ardav test`. Expected: all green, including the copied file's `@demo/ui` cross-check.

- [ ] **Step 7: Document the variables.** Add to `apps/ardav/.env.example`:

```
FOUNDRY_ADMIN_URL=http://127.0.0.1:9000
FOUNDRY_ADMIN_KEY=
```

If the environment refuses the edit (paths matching `.env*` may be protected), do not work around it: report it and hand the two lines to the user.

- [ ] **Step 8: Run** `pnpm check`. Expected: green; ardav total = baseline + 4 + the copied transport tests (count them).

- [ ] **Step 9: Commit** `package.json`, `pnpm-lock.yaml`, `next.config.ts`, `vitest.config.ts`, `src/env.ts`, `src/env.test.ts`, `src/lib/foundry.ts`, `src/lib/transport.ts`, `src/lib/transport.test.ts`, `.env.example` (if edited) — `feat(ardav): add the foundry client, admin env and transport selection`.

---

### Task 2: The age query and the verdict

**Files:**
- Create: `apps/ardav/src/lib/age-query.ts`, `apps/ardav/src/lib/age-query.test.ts`
- Create: `apps/ardav/src/lib/age-verdict.ts`, `apps/ardav/src/lib/age-verdict.test.ts`

**Interfaces:**
- Produces (`age-query.ts`): `type RequiredAge = 16 | 18`; `AV_SDJWT_QUERY_ID = "av_sdjwt"`; `AV_VCT = "https://creds.digitallabor.dev/vct/av"`; `requiredAgeFor(ageRating: string): RequiredAge | null`; `parseRequiredAge(value: unknown): RequiredAge | null`; `ageClaimName(age: RequiredAge): "age_over_16" | "age_over_18"`; `buildAgeQuery(age: RequiredAge): Record<string, unknown>`.
- Produces (`age-verdict.ts`): `type AgeCheckFailureReason = "not_verified" | "age_not_confirmed" | "expired" | "foundry_unavailable"`; `type AgeCheckStatus = { state: "pending" } | { state: "verified" } | { state: "failed"; failureReason: AgeCheckFailureReason }`; `ageVerdict(transaction: unknown, age: RequiredAge): AgeCheckStatus`.

- [ ] **Step 1: Write the failing `age-query.test.ts`.**
  - `requiredAgeFor`: `"16"` → 16; `"18"` → 18; `"17"` → 16; `"21"` → 18; `"12"` → null; `"0"` → null; `""` → null; `"abc"` → null. Plus one case per entry of `AGE_FILTERS` from `lib/age.ts` asserting `requiredAgeFor(v) !== null` exactly when `requiresAgeVerification(v)` — the two must not disagree.
  - `parseRequiredAge`: `16` → 16, `18` → 18; `17`, `"16"`, `16.5`, `null`, `undefined` → null.
  - `ageClaimName(16)` → `"age_over_16"`, `ageClaimName(18)` → `"age_over_18"`.
  - `buildAgeQuery(16)` `toEqual`s exactly (whole object, not a subset):

```ts
{
  credentials: [
    {
      id: "av_sdjwt",
      format: "dc+sd-jwt",
      meta: { vct_values: ["https://creds.digitallabor.dev/vct/av"] },
      claims: [{ path: ["age_over_16"] }],
    },
  ],
}
```
  and `buildAgeQuery(18)` the same with `age_over_18`. One test asserts the query carries no `credential_sets` and no `mso_mdoc` anywhere (`JSON.stringify` does not contain `mso_mdoc` or `eu.europa.ec.av.1`).

- [ ] **Step 2: Run** `pnpm --filter @demo/ardav test src/lib/age-query.test.ts`. Expected: FAIL, module not found.

- [ ] **Step 3: Implement `age-query.ts`.** `requiredAgeFor` parses with `parseInt`, `>= 18` → 18, `>= 16` → 16, else null (NaN falls through to null). Document why `meta.vct_values` is load-bearing (spec: foundry skips the vct match when absent).

- [ ] **Step 4: Run** the same file. Expected: PASS.

- [ ] **Step 5: Write the failing `age-verdict.test.ts`.** A helper `tx(state, result?)` builds `{ id: "v1", state, created_at: 0, result }`; a helper `cred(queryId, claims)` builds `{ query_id: queryId, format: "dc+sd-jwt", claims, checks: [] }`. Cases (age 16 unless stated):
  - `state: "pending"` → `{ state: "pending" }`.
  - `state: "failed"` → `{ state: "failed", failureReason: "not_verified" }`.
  - `verified`, `result.verified: true`, `[cred("av_sdjwt", { age_over_16: true })]` → `{ state: "verified" }`.
  - age 18 with `{ age_over_18: true }` → verified.
  - `result.verified: false` with the claim true → failed `not_verified`.
  - `state: "verified"`, `result` missing → failed `not_verified`.
  - claim `false` → failed `age_not_confirmed`.
  - claim `"true"` (string) → failed `age_not_confirmed`.
  - age 16, only `{ age_over_18: true }` → failed `age_not_confirmed`.
  - claim nested `{ "eu.europa.ec.av.1": { age_over_16: true } }` → failed `age_not_confirmed`.
  - right claim but `query_id: "av_mdoc"` → failed `age_not_confirmed`.
  - `credentials: []` → failed `age_not_confirmed`.
  - non-object inputs (`null`, `"x"`, `{}`, `{ state: 42 }`) → failed `not_verified` (an unreadable verdict fails closed rather than staying pending forever).
  - unrecognised state string `"weird"` → `{ state: "pending" }` (fails open on state, like the bank's `isLoginTerminal`; the store's expiry is the backstop).

- [ ] **Step 6: Run** it. Expected: FAIL, module not found.

- [ ] **Step 7: Implement `ageVerdict`** in `age-verdict.ts`, reading the transaction defensively (it is untrusted JSON). Order: unreadable → `not_verified`; `pending`/unknown state → pending; `failed` → `not_verified`; `verified` → require `result.verified === true` (else `not_verified`), then the `av_sdjwt` credential's flat `claims[ageClaimName(age)] === true` (else `age_not_confirmed`).

- [ ] **Step 8: Run** `pnpm --filter @demo/ardav test`. Expected: PASS.

- [ ] **Step 9: Commit** the four files — `feat(ardav): build the SD-JWT age query and read foundry's verdict`.

---

### Task 3: In-memory sessions and the start / refresh / relay operations

**Files:**
- Create: `apps/ardav/src/lib/age-check-store.ts`, `apps/ardav/src/lib/age-check-store.test.ts`
- Create: `apps/ardav/src/lib/age-checks.ts`, `apps/ardav/src/lib/age-checks.test.ts`

**Interfaces:**
- Consumes: Task 1 transport functions, `FoundryClient`; Task 2 `RequiredAge`, `buildAgeQuery`, `ageVerdict`, `AgeCheckStatus`.
- Produces (`age-check-store.ts`):
  - `AGE_CHECK_PENDING_MS = 300_000` (a pending check older than this is `expired`); `AGE_CHECK_RETAIN_MS = 900_000` (entries older than this are dropped).
  - `interface AgeCheckSession { id: string; requiredAge: RequiredAge; transport: PresentationTransport; createdAt: number; verdict: AgeCheckStatus | null }` — `verdict` holds terminal verdicts only.
  - `class AgeCheckStore { put(session: AgeCheckSession): void; get(id: string, now: number): AgeCheckSession | null; settle(id: string, verdict: AgeCheckStatus): void }` — `get` drops and returns null for an entry older than `AGE_CHECK_RETAIN_MS`; `settle` ignores `pending`.
  - `getAgeCheckStore(): AgeCheckStore` — one instance on `globalThis` so Next dev's module reloads do not lose open sessions.
- Produces (`age-checks.ts`):
  - `interface AgeCheckStart { id: string; transport: PresentationTransport; openid4vpUri: string | null; dcApiRequest: unknown; dcApiProtocol: string | null }` — `dcApiRequest` is `null` for `request_uri`.
  - `type StartAgeCheckResult = { ok: true; start: AgeCheckStart } | { ok: false; reason: "foundry_unavailable" }`
  - `startAgeCheck(foundry: FoundryClient, store: AgeCheckStore, requiredAge: RequiredAge, requested: PresentationTransport, now: number): Promise<StartAgeCheckResult>`
  - `refreshAgeCheck(foundry: FoundryClient, store: AgeCheckStore, id: string, now: number): Promise<AgeCheckStatus | null>` — null means unknown id.
  - `type RelayAgeCheckResult = { ok: true } | { ok: false; reason: "not_found" | "not_dc_api" | "foundry_unavailable" }`
  - `relayAgeCheckResponse(foundry: FoundryClient, store: AgeCheckStore, id: string, response: string, now: number): Promise<RelayAgeCheckResult>`

- [ ] **Step 1: Write the failing `age-check-store.test.ts`**: `put` then `get` returns the session; unknown id → null; `get` at `createdAt + AGE_CHECK_RETAIN_MS + 1` → null and a later `get` at an earlier `now` is still null (dropped, not hidden); `settle(id, { state: "verified" })` is visible through `get`; `settle(id, { state: "pending" })` leaves `verdict` null; `settle` of an unknown id does not throw; `getAgeCheckStore()` returns the same instance twice.

- [ ] **Step 2: Run** it. Expected: FAIL, module not found. **Step 3: Implement** `age-check-store.ts`. **Step 4: Run** it. Expected: PASS.

- [ ] **Step 5: Write the failing `age-checks.test.ts`.** Build a real `FoundryClient` with an injected `fetchImpl` that records each `(url, init)` and replies with scripted `{ status, body }` (the pattern in `apps/merchant/src/app/api/payment-sessions/route.test.ts`). Use the foundry reply shapes from that file (`requestUriOk`, `dcApiUnsignedOk`, `dcApiSignedOk`). Cases:
  - **start, request_uri:** POSTs `/admin/verification/requests` with body exactly `{ transport: "request_uri", dcql_query: buildAgeQuery(16) }` — no `named_query_ref`, no `transaction_data`; returns `{ id: "ver_1", transport: "request_uri", openid4vpUri: "openid4vp://?x=1", dcApiRequest: null, dcApiProtocol: null }`; the store holds `{ requiredAge: 16, transport: "request_uri", verdict: null }`.
  - **start, dc_api_signed:** returns `transport: "dc_api_signed"`, the `dc_api_request` verbatim, `dcApiProtocol: "openid4vp-v1-signed"`, `openid4vpUri: null`.
  - **start, dc_api unsigned with `protocol` omitted:** `dcApiProtocol: "openid4vp-v1-unsigned"` (the `resolveDcApiProtocol` shim).
  - **start, fails soft:** `dc_api_signed` requested, foundry answers with a URI and no `dc_api_request` → served `transport: "request_uri"` with the URI, and the store records `request_uri`.
  - **start, unusable reply:** `request_uri` requested, 200 with no `openid4vp_uri` → `{ ok: false, reason: "foundry_unavailable" }` and nothing stored.
  - **start, foundry 500 or throw:** `{ ok: false, reason: "foundry_unavailable" }`, nothing stored.
  - **refresh, unknown id** → null, no foundry call.
  - **refresh, pending** → `{ state: "pending" }`, verdict not cached.
  - **refresh, verified** with `age_over_16: true` → verified and cached.
  - **`returns the cached verdict without calling foundry again`**: after a verified refresh, a second refresh returns verified and the recorded call count does not grow (Review Focus 2).
  - **refresh uses the STORED age:** a session stored with `requiredAge: 18` and a foundry verdict carrying only `age_over_16: true` → `age_not_confirmed`.
  - **refresh, expired:** at `createdAt + AGE_CHECK_PENDING_MS + 1`, still pending → `{ state: "failed", failureReason: "expired" }`, cached, and no foundry call.
  - **refresh, foundry throws** → `{ state: "pending" }`, not cached (one transient 503 must not end the check; the client's poll failure counter gives up).
  - **relay:** unknown id → `not_found`; a `request_uri` session → `not_dc_api` with no foundry call; DC API session → POSTs `/admin/verification/requests/ver_dcs/dc-api-response` with `{ response }` and returns `{ ok: true }`; foundry 400 or 500 → `foundry_unavailable`.

- [ ] **Step 6: Run** it. Expected: FAIL, module not found.

- [ ] **Step 7: Implement `age-checks.ts`.** In `startAgeCheck`: `protocol = resolveDcApiProtocol(requested, res.protocol)`; the DC API was served only if `isDcApiTransport(requested)`, `res.dc_api_request` is present and `protocol !== null`; otherwise the served transport is `request_uri` and a missing `openid4vp_uri` is `foundry_unavailable`. Store first, then return. Give `startAgeCheck` an explicit `: Promise<StartAgeCheckResult>` and build the `start` member through a helper annotated `: AgeCheckStart` — the annotation is the guard against a dropped member (root `AGENTS.md`, route-projection bullet). In `refreshAgeCheck`: unknown → null; cached verdict → it; pending past `AGE_CHECK_PENDING_MS` → settle `expired`; otherwise `getVerificationStatus` inside `try` (throw → pending), `ageVerdict(tx, session.requiredAge)`, settle if terminal.

- [ ] **Step 8: Run** `pnpm --filter @demo/ardav test`. Expected: PASS.

- [ ] **Step 9: Commit** the four files — `feat(ardav): keep age-check sessions in memory and drive foundry from the server`.

---

### Task 4: The three routes

**Files:**
- Create: `apps/ardav/src/app/api/age-checks/route.ts`, `apps/ardav/src/app/api/age-checks/route.test.ts`
- Create: `apps/ardav/src/app/api/age-checks/[id]/route.ts`
- Create: `apps/ardav/src/app/api/age-checks/[id]/dc-api-response/route.ts`

**Interfaces:**
- Consumes: Task 3 `startAgeCheck`, `refreshAgeCheck`, `relayAgeCheckResponse`, `getAgeCheckStore`; Task 1 `getFoundry`; Task 2 `parseRequiredAge`.
- Produces (the HTTP contract the drawer uses):
  - `POST /api/age-checks`, body `{ requiredAge: 16 | 18, transport: "request_uri" | "dc_api" | "dc_api_signed" }` → **201** `AgeCheckStart`; **400** `{ error: "invalid_request" }` for an unreadable body or transport, `{ error: "invalid_required_age" }` for any other age; **502** `{ error: "foundry_unavailable" }`.
  - `GET /api/age-checks/{id}` → **200** `AgeCheckStatus` (exactly `{ state }` or `{ state, failureReason }`); **404** `{ error: "not_found" }`.
  - `POST /api/age-checks/{id}/dc-api-response`, body `{ response: string }` → **204**; **400** `invalid_request`; **404** `not_found`; **409** `not_dc_api`; **502** `foundry_unavailable`.
  - All three `export const dynamic = "force-dynamic"`; dynamic segments read from `context.params` (a `Promise`).

- [ ] **Step 1: Write the failing `route.test.ts`.** Mock `@/lib/foundry.js` exactly as `apps/merchant/src/app/api/payment-sessions/route.test.ts` does (a hoisted scripted reply, a real `FoundryClient` over a stub `fetchImpl`), then import all three route modules. Cases:
  - Start, for each of the three foundry shapes: status 201 and `Object.keys(body).sort()` equals `["dcApiProtocol", "dcApiRequest", "id", "openid4vpUri", "transport"]` exactly (`JSON.stringify` drops `undefined`, so a subset check would miss an absent member).
  - Start: `requiredAge` `17`, `"16"` and missing → 400 `invalid_required_age`; transport `"qr"` → 400 `invalid_request`; non-JSON body → 400 `invalid_request`; foundry 500 → 502 `foundry_unavailable`.
  - Status: after a start, GET returns 200 with `Object.keys` exactly `["state"]` for pending; a scripted verified-with-claim reply gives `{ state: "verified" }`; a scripted claim-false reply gives keys exactly `["failureReason", "state"]`; an unknown id → 404. The body never contains `openid4vp` anywhere (`JSON.stringify(body)`).
  - Relay: unknown id → 404; a `request_uri` session → 409; DC API session + foundry 200 → 204 with an empty body; **`answers 502 when foundry refuses the answer`** (foundry 400 with `verification failed: … KB-JWT audience mismatch …`) → 502 (Review Focus 3); body without `response` → 400.

- [ ] **Step 2: Run** `pnpm --filter @demo/ardav test src/app/api/age-checks/route.test.ts`. Expected: FAIL, modules not found.

- [ ] **Step 3: Implement the three routes**, each a thin zod-parse → lib call → status mapping, in the shape of `apps/merchant/src/app/api/payment-sessions/[id]/dc-api-response/route.ts`. The start route returns `NextResponse.json(result.start, { status: 201 })`. Pass `Date.now()` as `now`.

- [ ] **Step 4: Run** `pnpm --filter @demo/ardav test`. Expected: PASS.

- [ ] **Step 5: Commit** the four files — `feat(ardav): expose start, status and DC API relay routes for the age check`.

---

### Task 5: The sheet's decisions and its German copy

**Files:**
- Create: `apps/ardav/src/lib/age-sheet-state.ts`, `apps/ardav/src/lib/age-sheet-state.test.ts`
- Create: `apps/ardav/src/lib/age-check-copy.ts`, `apps/ardav/src/lib/age-check-copy.test.ts`

**Interfaces:**
- Consumes: Task 1 `isDcApiTransport`; `PollOutcome` from `@demo/ui`.
- Produces (`age-sheet-state.ts`):
  - `type AgeAffordance = "preparing" | "dc-api" | "recovery" | "deep-link" | "qr"`
  - `interface SheetSessionLike { transport: string; openid4vpUri: string | null }`
  - `selectAgeAffordance(session: SheetSessionLike | null, dcError: string | null, isTouch: boolean): AgeAffordance` — null session → `preparing`; a DC API session → `dc-api` while `dcError` is null, else `recovery`; a `request_uri` session → `deep-link` on touch, else `qr`.
  - `showsDcButton(a)` (`dc-api`), `showsQrRecovery(a)` (`recovery`), `showsWalletLink(a)` (`deep-link`), `showsQr(a)` (`qr` or `deep-link`) — all `(a: AgeAffordance) => boolean`.
  - `isAgeCheckTerminal(status: { state: string }): boolean` — `verified` or `failed`.
  - `type AgeSheetOutcome = "waiting" | "verified" | "failed"`
  - `selectAgeOutcome(status: { state: string } | null, poll: PollOutcome<unknown> | null, startFailed: boolean): AgeSheetOutcome` — `startFailed` → failed; `verified` → verified; `failed` → failed; poll `timeout` or `failed` → failed; otherwise waiting.
- Produces (`age-check-copy.ts`): `AGE_CHECK_COPY` and `ageCheckFailureMessage(reason: string | undefined, requiredAge: number): string`, with exactly these strings:

```ts
export const AGE_CHECK_COPY = {
  preparing: "Altersnachweis wird vorbereitet…",
  scanQr: "Scannen Sie diesen Code mit der Wallet-App auf Ihrem Smartphone.",
  waiting: "Warte auf Ihre Wallet…",
  openInWallet: "In Wallet öffnen",
  showQr: "QR-Code anzeigen",
  qrAlt: "QR-Code für den Altersnachweis",
} as const;
// ageCheckFailureMessage:
//   "age_not_confirmed"   → `Ihr Nachweis bestätigt nicht, dass Sie mindestens ${requiredAge} Jahre alt sind.`
//   "expired"             → "Die Anfrage ist abgelaufen. Bitte versuchen Sie es erneut."
//   "foundry_unavailable" → "Der Altersnachweis ist gerade nicht erreichbar. Bitte versuchen Sie es später erneut."
//   anything else, incl. "not_verified" and undefined → "Ihr Nachweis konnte nicht bestätigt werden."
```

- [ ] **Step 1: Write the failing tests.**
  - `selectAgeAffordance`: the five-way table above, one case each, plus: a `dc_api` (unsigned) session behaves like `dc_api_signed`; `request_uri` with `dcError` set still answers `qr`/`deep-link` (that is how the recovery session takes over — `dcError` is not cleared).
  - **`NEVER offers the wallet link without a QR beside it`**: a loop over every `AgeAffordance` asserting `!showsWalletLink(a) || showsQr(a)`, and the same loop asserting `showsQr` is false for `preparing`, `dc-api` and `recovery` (no URI exists there).
  - `selectAgeOutcome`: each branch above; and `verified` outranks a poll `timeout`.
  - `ageCheckFailureMessage`: each reason gives its exact string; `age_not_confirmed` with 18 contains `18`; `undefined` and `"weird"` give the generic string; every `AGE_CHECK_COPY` value is a non-empty string.

- [ ] **Step 2: Run** both files. Expected: FAIL, modules not found. **Step 3: Implement** both modules. **Step 4: Run** `pnpm --filter @demo/ardav test`. Expected: PASS.

- [ ] **Step 5: Commit** the four files — `feat(ardav): decide the age sheet's affordance, outcome and copy in tested modules`.

---

### Task 6: Rewrite the drawer and remove Silver Bullet

**Files:**
- Modify: `apps/ardav/src/components/ard/AgeVerificationDrawer.tsx` (rewrite)
- Modify: `apps/ardav/src/components/ard/DetailScreen.tsx`, `apps/ardav/src/components/ARDMediathekApp.tsx`, `apps/ardav/src/components/ArdApp.tsx`, `apps/ardav/src/app/page.tsx`
- Modify: `apps/ardav/src/env.ts`, `apps/ardav/src/env.test.ts`, `apps/ardav/vitest.config.ts`, `apps/ardav/.env.example`

**Interfaces:**
- Consumes: Tasks 1–5 (`parseDcApiForm`, `DC_API_FORM_PARAM`, `presentationProtocolFor`, `selectTransport`, `requiredAgeFor`, `AgeCheckStart`, `AgeCheckStatus`, the sheet-state functions, `AGE_CHECK_COPY`, `ageCheckFailureMessage`); `describeAgeVerificationError` (unchanged); from `@demo/ui`: `useDcApiSupport`, `useIsTouch`, `useStatusPoll`, `QrCanvas`, `invokeDcGet`, `prepareDcApiRequest`.
- Produces: `ageVerificationUrl` is replaced by `dcApiForm: DcApiForm` on `ArdApp → ARDMediathekApp → DetailScreen → AgeVerificationDrawer`. The drawer's other props (`show`, `requiredAge` — the rating string, `onClose`, `onVerified`, `onFailed(message: string)`) are unchanged, so `DetailScreen`'s verified/failed sheets keep working.

- [ ] **Step 1: Remove Silver Bullet from the env (test first).** Delete the three `AGE_VERIFICATION_REQUEST_URL` tests in `env.test.ts` and add `it("no longer knows the Silver Bullet endpoint", () => { expect(parseEnv({ ...base, AGE_VERIFICATION_REQUEST_URL: "https://x.test" })).not.toHaveProperty("AGE_VERIFICATION_REQUEST_URL"); })`. Run it: expected FAIL. Remove the key from the schema, `vitest.config.ts` and `.env.example` (same `.env*` caveat as Task 1 Step 7). Run: expected PASS.

- [ ] **Step 2: Thread `dcApiForm`.** `page.tsx` reads `searchParams` (a `Promise` in Next 15), computes `parseDcApiForm(params[DC_API_FORM_PARAM])` (taking the first value if it is an array) and passes `dcApiForm` down; it stays `force-dynamic`. Replace `ageVerificationUrl` with `dcApiForm` in `ArdApp`, `ARDMediathekApp` and `DetailScreen`.

- [ ] **Step 3: Rewrite `AgeVerificationDrawer.tsx`** to render the Task 5 decisions. The title, the `${requiredAge}+` badge, the body paragraphs and "Abbrechen" stay byte-identical. Behaviour:
  - `dcSupported = useDcApiSupport("get", presentationProtocolFor(dcApiForm))`, `isTouch = useIsTouch()`; `age = requiredAgeFor(requiredAge)`.
  - **Start** in an effect when `show && dcSupported !== null && session === null && !startFailed`, POSTing `{ requiredAge: age, transport: selectTransport(dcSupported, dcApiForm) }` to `/api/age-checks`. Guard it with an in-flight `useRef` so StrictMode's double effect sends **one** request (Review Focus 1). Non-2xx or a thrown fetch sets `startFailed`. Parse the 201 body with a single `as AgeCheckStart`.
  - **Reset** `session`, `dcError`, `startFailed`, the busy flag and the in-flight ref whenever `show` becomes false (Review Focus 5).
  - **Poll** `useStatusPoll<AgeCheckStatus>({ enabled: session !== null, fetchOnce: GET /api/age-checks/{id} (throw on non-2xx), isTerminal: isAgeCheckTerminal })`. Key the poll so a recovery session restarts it (e.g. remount the polling child with `key={session.id}`).
  - **Outcome** via `selectAgeOutcome(value, outcome, startFailed)`: in an effect, `verified` → `onVerified()` once; `failed` → `onFailed(ageCheckFailureMessage(reason, age))` once, using `"foundry_unavailable"` when the failure came from `startFailed` or the poll rather than from a verdict.
  - **Affordance** via `selectAgeAffordance(session, dcError, isTouch)`:
    - `preparing`: `AGE_CHECK_COPY.preparing`.
    - `dc-api`: the existing "Alter nachweisen" / "Wird verifiziert…" button.
    - `deep-link`: an `<a href={openid4vpUri}>` labelled `AGE_CHECK_COPY.openInWallet`, with the QR beneath it.
    - `qr`: `<QrCanvas value={openid4vpUri} ariaLabel={AGE_CHECK_COPY.qrAlt} />` on a white tile with `AGE_CHECK_COPY.scanQr`. The QR colours are the builder's call.
    - `recovery`: the `dcError` text (`whitespace-pre-line`, small) and a "QR-Code anzeigen" button.

    Both QR states also show `AGE_CHECK_COPY.waiting`.
  - **Click** (`dc-api`): the first statement is `const pending = invokeDcGet(prepareDcApiRequest(session.dcApiRequest, session.dcApiProtocol))` — no `await` before it. Then `await` it, POST `{ response }` to `/api/age-checks/{id}/dc-api-response`, and if `!res.ok` set `dcError` to `describeAgeVerificationError(new Error(\`Relay ${res.status}\`))` (Review Focus 3). In `catch`, log as today and set `dcError = describeAgeVerificationError(err)`. If `dcApiProtocol` is null, set `dcError` without invoking.
  - **Recovery click**: POST a new start with `transport: "request_uri"` and replace `session`. **Do not clear `dcError`.**
- [ ] **Step 4: Prove Silver Bullet is gone.** Run `grep -rn "silver-bullet\|ageVerificationUrl\|AGE_VERIFICATION_REQUEST_URL\|authorizationRequestObject" apps/ardav/src apps/ardav/vitest.config.ts`. Expected: no output.

- [ ] **Step 5: Run** `pnpm check`. Expected: green.

- [ ] **Step 6: Run** `FOUNDRY_ADMIN_KEY=build-placeholder pnpm --filter @demo/ardav build`. Expected: build succeeds; `/api/age-checks` routes listed as dynamic (`ƒ`).

- [ ] **Step 7: Commit** the drawer, the four threading files, `env.ts`, `env.test.ts`, `vitest.config.ts`, `.env.example` (if edited) — `feat(ardav): verify the age proof through foundry and drop Silver Bullet`.

---

### Task 7: Verify what can be verified here, document the rest

**Files:**
- Modify: `apps/ardav/AGENTS.md`
- Modify: `AGENTS.md` (root)

- [ ] **Step 1: Live HTTP check against a running ardav with no foundry behind it.** Start `FOUNDRY_ADMIN_KEY=x FOUNDRY_ADMIN_URL=http://127.0.0.1:9 pnpm --filter @demo/ardav dev` in the background. From a scratch `.mjs` in the session scratchpad (`curl` is blocked), using `fetch`:
  - `POST /api/age-checks` `{ requiredAge: 16, transport: "request_uri" }` → expected **502** `foundry_unavailable`;
  - `{ requiredAge: 17, … }` → **400** `invalid_required_age`;
  - `GET /api/age-checks/nope` → **404**;
  - `GET /` → **200**.

  Record the four results verbatim. This is the only end-to-end evidence available in the container: there is no foundry build, no Chrome and no phone here. Say so; do not imply more.

- [ ] **Step 2: Update `apps/ardav/AGENTS.md`.**
  - Environment table: add `FOUNDRY_ADMIN_URL` / `FOUNDRY_ADMIN_KEY` (**required**) and remove `AGE_VERIFICATION_REQUEST_URL`; "Nothing is required" becomes false.
  - Rewrite "The age check" to describe the new flow, the routes, the in-memory store, the inline DCQL and why it departs from the shop's named-query rule, `av_sdjwt` only, and the `await` hazard now being fixed.
  - Replace "What the next session must change" with what remains: deployment, and the unverified wallet leg.
  - Add a **"Testing locally"** checklist for the user:
    1. A local foundry config with `verifier.dc_api_expected_origins: ["http://localhost:3002"]`.
    2. A stable public HTTPS tunnel set as `server.wallet_facing.public_base_url`, and a verifier leaf certificate whose dNSName SAN is that host.
    3. `trust_anchors` holding the deployed `Foundry Root CA` (local issuance of an `…/vct/av` SD-JWT is the fallback), with the status list reachable.
    4. foundry's `/console` with the Task 2 DCQL for 16, by QR.
    5. ardav's `.env.local` with the admin URL and key.
    6. Firefox: a 16 film shows the QR at once and plays after scanning.
    7. Chrome: "Alter nachweisen" → Chrome's own QR → plays.
    8. Chrome with `http://localhost:3002` removed from the origin list → "QR-Code anzeigen" appears, and the QR flow then succeeds.
    9. The dev network tab shows one `POST /api/age-checks` per opening.
    10. Closing and reopening the sheet starts fresh.
    11. An 18 film with a credential lacking `age_over_18` fails with the exact `age_not_confirmed` copy.
  - Measure and record the new ardav test count, naming per-file deltas.

- [ ] **Step 3: Update the root `AGENTS.md`.**
  - Baseline line: the measured new total and per-project split, with a short entry naming the per-file deltas, measured rather than projected.
  - Command table: `pnpm build` now needs ardav's `FOUNDRY_ADMIN_KEY` too.
  - The "What this is" ardav paragraph.
  - Known-unverifiable: no wallet has answered ardav; record what Step 1 did verify.

- [ ] **Step 4: Run** `pnpm check`. Expected: green, matching the recorded counts.

- [ ] **Step 5: Commit** both `AGENTS.md` files — `docs(ardav): record the foundry age check and the local test checklist`. The commit body states plainly that only the routes' failure paths were exercised over HTTP, and that the wallet leg is untested.
