# Identity Credentials (PID, Bank-ID) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** The bank offers a PID and a Bank-ID credential through foundry (pre-authorized code) and returns the claims for the app's preview.

**Architecture:** One new lib module `lib/identity-issuance.ts`, a deliberate sibling of `lib/av-issuance.ts`, builds the claims from new identity columns on `users` and asks foundry for the offer. Two thin routes call it. foundry gets two new credential types in `dl-infra-k8s`.

**Tech Stack:** Next.js 15 route handlers, drizzle-orm + better-sqlite3, vitest, `@demo/foundry-client`; foundry YAML config in `dl-infra-k8s`.

**Spec:** `docs/superpowers/specs/2026-12-15-identity-credentials-design.md` (bank slice), intent in `s-you-ios/docs/superpowers/specs/2026-12-15-identitaetsnachweis-design.md`.

## Global Constraints

- Branch `feature/identity-credentials` in this repo and in `dl-infra-k8s`. Nothing goes to `main`, nothing is pushed without the user's go.
- `pnpm`, never `npm`. The gate is `pnpm check` at the repo root.
- Credential type ids: `pid` and `bank-id`. vcts: `urn:eudi:pid:1` and `https://creds.digitallabor.dev/vct/bank-id`.
- Claim names and shapes exactly as in the spec (`given_name`, `family_name`, `birthdate` `YYYY-MM-DD`, `place_of_birth.locality`, `address.{street_address,postal_code,locality,country}`, `nationalities` as an array of alpha-2 codes).
- Error bodies: 400 `unsupported_source`, 409 `identity_data_missing`, 502 `foundry_unavailable`, 401 `unauthenticated` (from `withSession`).
- Invented identity values only, exactly the table in the spec.
- Commits: conventional prefixes; the message states what was verified and what was not.

## Review Focus

1. A customer with any identity column NULL calls either endpoint: 409 `identity_data_missing`, no `credentials` row written (Task 3).
2. foundry does not know the type yet (deployed before the foundry rollout): 502 `foundry_unavailable` and a `failed` row, never a 500 (Task 3).
3. `source` is `"in_person"`, a number, missing, or the body is not JSON: 400 `unsupported_source` (Task 4).
4. `Müller` / `München` / `Ahornstraße` reach foundry byte-identical (UTF-8), not transliterated (Task 3).
5. The migration on an existing database: the two seeded customers get their values, other users stay NULL, nothing else changes (Task 2).

---

### Task 1: foundry credential types `pid` and `bank-id` (repo `dl-infra-k8s`)

**Files:**
- Modify: `/projects/dl-infra-k8s/foundry/foundry_config.yml` (after the `av-sparkasse` entry, ~line 591)
- Modify: `/projects/dl-infra-k8s/foundry/vct-manifest.yaml` (new `bank-id` key next to `sparkassencard`)

**Interfaces:**
- Produces: foundry types `pid` and `bank-id` that accept the claim objects of Task 3.

- [ ] **Step 1: Branch.** In `/projects/dl-infra-k8s`: `git switch -c feature/identity-credentials` (working tree must be clean; stop otherwise).
- [ ] **Step 2: Add `pid`** modelled on `av-sparkasse`: `format: dc+sd-jwt`, `vct: urn:eudi:pid:1`, `validity_seconds: 31536000`, `cryptographic_holder_binding: true`; `display` de-DE "Personalausweis (PID)" and en-US "Personal ID (PID)", `background_color: "#EA0016"`, `text_color: "#FFFFFF"`, logo `https://files.digitallabor.dev/logos/sparkasse_white.svg`; claims with paths `[given_name]`, `[family_name]`, `[birthdate]`, `[place_of_birth, locality]`, `[nationalities]`, all `required: true`, `selectively_disclosable: true`, each with an en-US and a de-DE display name. Add a comment block in the file's style saying the vct is the real EUDI PID one on purpose and that this shared instance therefore serves a test PID to every verifier.
- [ ] **Step 3: Add `bank-id`**: same frame, `vct: https://creds.digitallabor.dev/vct/bank-id`, display "Bank-ID" (both locales), `background_color: "#262626"`, white text, same logo; claims `[given_name]`, `[family_name]`, `[birthdate]`, `[address, street_address]`, `[address, postal_code]`, `[address, locality]`, `[address, country]`, `[nationalities]`.
- [ ] **Step 4: Add `bank-id` to `vct-manifest.yaml`** in the shape of the `sparkassencard` entry (vct, name "Bank-ID", description "Identity data held by your Sparkasse (test)", claims with en labels). If the manifest also lists file names elsewhere (volume items), add `bank-id` there too.
- [ ] **Step 5: Verify both files parse.**
  Run: `python3 -c "import yaml,sys; [list(yaml.safe_load_all(open(f))) for f in sys.argv[1:]]; print('ok')" foundry/foundry_config.yml foundry/vct-manifest.yaml`
  Expected: `ok`
- [ ] **Step 6: Commit** in `dl-infra-k8s`: `feat(foundry): add pid and bank-id credential types`. State in the body that only YAML parsing was verified; whether foundry accepts nested claim paths (`[place_of_birth, locality]`) is checked at rollout by reading `/.well-known/openid-credential-issuer` and by Task 5's real run. If foundry rejects nested paths at config load, fall back to declaring the top-level paths `[place_of_birth]` and `[address]` and say so in the commit.

### Task 2: Identity columns on `users`, migration and seed

**Files:**
- Modify: `apps/bank/src/db/schema.ts` (`users`, ~line 8-42)
- Create: `apps/bank/drizzle/0010_<generated>.sql` + `drizzle/meta/0010_snapshot.json`, `_journal.json` (via `pnpm --filter @demo/bank db:generate`)
- Modify: `apps/bank/src/db/seed.ts` (`Fixture`, `FIXTURES`, user insert)
- Test: `apps/bank/src/db/schema.test.ts`, `apps/bank/src/db/seed.test.ts`

**Interfaces:**
- Produces: `users.givenName`, `familyName`, `birthdate`, `placeOfBirth`, `streetAddress`, `postalCode`, `locality`, `country`, `nationality` — all `text`, nullable (SQL names snake_case as in the spec).

- [ ] **Step 1: Write failing tests.**
  - `seed.test.ts` › `it("gives both customers their invented identity")`: after `seed(db)`, the `user_anna` row equals `{ givenName: "Anna", familyName: "Schmidt", birthdate: "1988-04-12", placeOfBirth: "Hamburg", streetAddress: "Lindenweg 5", postalCode: "20095", locality: "Hamburg", country: "DE", nationality: "DE" }` and `user_ben` equals `{ "Ben", "Müller", "1979-11-03", "München", "Ahornstraße 21", "80331", "München", "DE", "DE" }`.
  - `schema.test.ts` › `describe("users identity columns")` › `it("accepts a user without identity data")`: inserting a user with only the existing required columns succeeds and reads back `givenName === null`.
  - `schema.test.ts` › `it("the 0010 migration backfills only the seeded customers")`: open a raw `better-sqlite3` database, apply migrations `0000`–`0009` from `drizzle/`, insert `user_anna`, `user_ben` and `user_x` with the pre-0010 columns, apply `0010`, then `user_anna.given_name === "Anna"`, `user_ben.street_address === "Ahornstraße 21"`, `user_x.given_name === null`. Follow the existing migration tests in that file for how SQL files are applied.
- [ ] **Step 2: Run.** `pnpm --filter @demo/bank test -- src/db` → FAIL (unknown columns).
- [ ] **Step 3: Add the nine nullable columns** to `users` with one doc comment on the group: nullable because no default identity is honest; read only by `lib/identity-issuance.ts`.
- [ ] **Step 4: Generate the migration** with `pnpm --filter @demo/bank db:generate`, read the SQL (nine `ALTER TABLE users ADD COLUMN`, nothing else), then append two `UPDATE users SET … WHERE id = 'user_anna'` / `'user_ben'` statements with the spec's values, separated by `--> statement-breakpoint` like the generated statements.
- [ ] **Step 5: Extend `Fixture` and `FIXTURES`** with the nine values and write them in the user insert.
- [ ] **Step 6: Run.** `pnpm --filter @demo/bank test -- src/db` → PASS.
- [ ] **Step 7: Commit** `feat(bank): store invented identity data for the demo customers`.

### Task 3: `lib/identity-issuance.ts`

**Files:**
- Create: `apps/bank/src/lib/identity-issuance.ts`
- Modify: `apps/bank/src/lib/credential-types.ts` (constants), `apps/bank/src/db/schema.ts` (`credentialTypeId` enum: add `"pid"`, `"bank-id"`; no migration, the column is plain text)
- Test: `apps/bank/src/lib/identity-issuance.test.ts`, `apps/bank/src/lib/credential-types.test.ts`

**Interfaces:**
- Consumes: Task 2 columns; `FoundryClient.createIssuanceOffer`.
- Produces:
  ```ts
  export const PID_CREDENTIAL_TYPE_ID = "pid" satisfies CredentialTypeId;
  export const BANK_ID_CREDENTIAL_TYPE_ID = "bank-id" satisfies CredentialTypeId;
  export type IdentityCredentialTypeId = typeof PID_CREDENTIAL_TYPE_ID | typeof BANK_ID_CREDENTIAL_TYPE_ID;

  export type StartIdentityIssuanceResult =
    | { ok: true; sessionId: string; offerUri: string; dcApiOffer: unknown; claims: Record<string, unknown> }
    | { ok: false; reason: "identity_data_missing" | "foundry_unavailable" };

  export function pidClaims(user: User): Record<string, unknown> | null;
  export function bankIdClaims(user: User): Record<string, unknown> | null;
  export async function startIdentityIssuance(
    db: Db, client: FoundryClient, userId: string,
    credentialTypeId: IdentityCredentialTypeId, now?: number,
  ): Promise<StartIdentityIssuanceResult>;
  ```

- [ ] **Step 1: Write failing tests** in `identity-issuance.test.ts`, reusing the `stubClient`/`Capture` helpers' shape from `av-issuance.test.ts` (copy them; the test files share no helpers today):
  - `pidClaims(anna)` equals the spec's PID JSON for Anna; `bankIdClaims(ben)` equals `{ given_name: "Ben", family_name: "Müller", birthdate: "1979-11-03", address: { street_address: "Ahornstraße 21", postal_code: "80331", locality: "München", country: "DE" }, nationalities: ["DE"] }`.
  - `pidClaims` returns `null` when `placeOfBirth` is null; `bankIdClaims` returns `null` when any address field is null; both ignore columns they do not use (PID with null address still builds).
  - `describe.each(["pid", "bank-id"])`: returns `{ ok: true, sessionId: any String, offerUri, dcApiOffer, claims }` where `claims` deep-equals the captured `body.claims`; sends `credential_type_id` equal to the type; sends no `offer_display` / `credential_response_display`; writes an `offered` row with `cardId: null`, `credentialId: null`, this type, `foundryTxId` from the reply.
  - Foundry replies 500 → `{ ok: false, reason: "foundry_unavailable" }` and the row is `failed`.
  - User `user_x` without identity → `{ ok: false, reason: "identity_data_missing" }`, foundry not called (`captures` empty), **no** row for `user_x`.
  - `captures[0].body.claims.family_name === "Müller"` for Ben (Review Focus 4).
  - `credential-types.test.ts`: the two constants equal `"pid"` and `"bank-id"`, and neither is a payment, age or authenticator type.
- [ ] **Step 2: Run.** `pnpm --filter @demo/bank test -- src/lib/identity-issuance src/lib/credential-types` → FAIL (module not found).
- [ ] **Step 3: Implement.** Add the constants to `credential-types.ts` and widen the schema enum. In `identity-issuance.ts`: load the user; build claims with the type's builder; `null` → return `identity_data_missing` before any insert; otherwise follow `startAvIssuance` line for line (row first, then foundry, `failed` on catch) and return `claims` alongside. Doc comment on `startIdentityIssuance` in the house style: why it is a sibling of `startAvIssuance`, why no display metadata is sent, why the missing-data check happens before the row.
- [ ] **Step 4: Run.** Same command → PASS.
- [ ] **Step 5: Commit** `feat(bank): issue PID and Bank-ID offers from stored identity data`.

### Task 4: Routes `POST /api/credentials/pid` and `/bank-id`

**Files:**
- Create: `apps/bank/src/app/api/credentials/pid/route.ts`, `apps/bank/src/app/api/credentials/bank-id/route.ts`
- Modify: `apps/bank/src/lib/identity-issuance.ts` (add `parsePidSource`)
- Modify: `apps/bank/AGENTS.md` (new section "Identity credentials (PID, Bank-ID)")
- Test: `apps/bank/src/lib/identity-issuance.test.ts`

**Interfaces:**
- Consumes: Task 3.
- Produces: `export async function parsePidSource(request: Request): Promise<"eid" | "unsupported">` and the HTTP contract of the spec.

- [ ] **Step 1: Write failing tests** for `parsePidSource` (route files have no tests here, by convention, so the decision lives in lib): `{"source":"eid"}` → `"eid"`; `{"source":"in_person"}`, `{"source":1}`, `{}`, an empty body and `"not json"` → `"unsupported"`.
- [ ] **Step 2: Run** `pnpm --filter @demo/bank test -- src/lib/identity-issuance` → FAIL.
- [ ] **Step 3: Implement** `parsePidSource` and both routes with `withSession`, mapping: `unsupported` → 400 `{"error":"unsupported_source"}`; `identity_data_missing` → 409; `foundry_unavailable` → 502; success → 200 `{ sessionId, offerUri, dcApiOffer, claims }`. The Bank-ID route has no body parser (same reasoning as the authenticator route; say so in its doc comment).
- [ ] **Step 4: Document** in `apps/bank/AGENTS.md`: the two endpoints, the error table, that the dashboard does not list these types, and that `in_person` is reserved.
- [ ] **Step 5: Run the gate.** `pnpm check` → typecheck and all tests pass.
- [ ] **Step 6: Commit** `feat(bank): add PID and Bank-ID credential endpoints`.

### Task 5: Real run against foundry

No code. Needs a foundry with Task 1's types (local `../foundry` with the same config, or the deployed instance after the team's rollout).

- [ ] **Step 1:** `pnpm dev`, log in as `anna` / `demo1234` through `tools/cdp` or a small `node` fetch script (curl is not available in the dev container), keep the session cookie.
- [ ] **Step 2:** `POST /api/credentials/pid` with `{"source":"eid"}` → 200, `offerUri` starts with `openid-credential-offer://`, `claims.family_name === "Schmidt"`. Same for `/bank-id` → 200 with `claims.address.locality === "Hamburg"`.
- [ ] **Step 3:** Redeem one offer with a wallet (s-you on a device, or any EUDI wallet) and check the credential carries the claims. If no foundry with the types is reachable yet, record that in the final report instead of claiming it.
