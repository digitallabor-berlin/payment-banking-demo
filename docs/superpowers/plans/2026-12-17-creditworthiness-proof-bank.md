# Creditworthiness Proof (Bonitätsnachweis): Bank and foundry Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** The bank issues a creditworthiness proof (`creditworthiness`, five boolean claims) through foundry with a pre-authorized code, from a new route and a new tile under "Nachweise", for both the s-you app (wallet initiated) and the bank website's QR code or link (issuer initiated).

**Architecture:** One new lib module `lib/creditworthiness-issuance.ts`, a sibling of `lib/av-issuance.ts` and `lib/identity-issuance.ts`, holds the invented values per customer, asks foundry for the offer and maps the result to HTTP. A thin route calls it; the shared status poll `GET /api/credentials/{id}/status` is reused unchanged. The tile follows `SparkassenAuthTile` (one EUDI button, own route). foundry gets the new credential type and the landlord's DC API origin in `dl-infra-k8s`.

**Tech Stack:** Next.js 15 route handlers, drizzle-orm + better-sqlite3, vitest, `@demo/foundry-client`; foundry YAML config and the vct ConfigMap in `dl-infra-k8s`.

**Spec:** `s-you-ios/docs/superpowers/specs/2026-12-17-creditworthiness-proof-design.md` (English; sections "The credential", "Issuing", "Changes per repository"). This is plan 1 of 3; the s-you plan and the landlord plan (`2026-12-17-creditworthiness-proof-landlord.md`) depend on the interfaces below.

## Global Constraints

- Branch `develop/creditworthiness-proof` in this repo (already created from `feature/identity-credentials`) and in `dl-infra-k8s` (created in Task 1 from `feature/identity-credentials`). Nothing goes to `main`, nothing is pushed or fetched without the user's go.
- Both working trees show many ` M` files that differ only in line endings. Stage only the files a task names; never `git add -A` or `git add .`.
- `pnpm`, never `npm`. The gate is `pnpm check` at the repo root. Measure and report the real test count; do not project one.
- Credential type id `creditworthiness` (bank and foundry alike). Format `dc+sd-jwt`. vct `https://creds.digitallabor.dev/vct/creditworthiness`. `validity_seconds: 2592000` (30 days).
- Claims, all JSON booleans, all top-level, all `required: true` and `selectively_disclosable: true`: `keine_negativmerkmale`, `einkommen_ueber_1000`, `einkommen_ueber_2000`, `einkommen_ueber_3500`, `einkommen_ueber_5000`. No other claim (no `sub`, no name).
- Values, invented (order as above): `user_anna` true, true, true, true, false; `user_ben` true, true, true, false, false.
- Labels de-DE: "Keine Negativmerkmale", "Monatliches Nettoeinkommen über 1.000 €", "… über 2.000 €", "… über 3.500 €", "… über 5.000 €". en-US: "No negative entries", "Monthly net income over €1,000", "… over €2,000", "… over €3,500", "… over €5,000". Card name de-DE "Bonitätsnachweis", en-US "Proof of creditworthiness".
- Route `POST /api/credentials/creditworthiness`, session required (`withSession`), no request body read. Answers: 200 `{ sessionId, offerUri, dcApiOffer }` (no `claims`: the app shows no value preview, by spec); 409 `{ "error": "creditworthiness_data_missing" }`; 502 `{ "error": "foundry_unavailable" }`; 401 from `withSession`.
- Never send `offer_display` or `credential_response_display` (foundry rejects both for any vct but the DPC's, `create_offer.rs`).
- Landlord origin for the DC API: `https://hausverwaltung-musterstadt.digitallabor.dev`.
- foundry itself (`/projects/foundry`) is not changed.
- Decisions live in tested `.ts` modules; `.tsx` and route files carry no tests here (every vitest project is `environment: "node"`).
- Commits: conventional prefixes (`feat(bank):`, `feat(foundry):`, `docs:`); the body states what was verified and what was not. Run the container's comment pass before each commit (`ef-context`).

## Review Focus

1. A signed-in customer with no entry in the values table (any user but `anna` and `ben`): 409, no `credentials` row, foundry never called (Task 2).
2. foundry does not know `creditworthiness` yet (bank deployed before the config rollout): 502 and a `failed` row, never a 500, and the tile does not show "Im Wallet" (Tasks 2, 3).
3. The claims object sent to foundry is exactly the five booleans, with no extra key and no string values such as `"true"` (Task 2).
4. The new type gains no other capability: not payable, not an age proof, not an authenticator; a `creditworthiness` row can never settle a payment (Task 2).
5. Tile state with mixed rows: a `failed` attempt is not a credential, a live row outranks an open offer, the newest wins, another customer's rows never count (Task 3).

---

### Task 1: foundry type `creditworthiness` and the landlord origin (repo `dl-infra-k8s`)

**Files:**
- Modify: `/projects/dl-infra-k8s/foundry/foundry_config.yml` (new entry after the `bank-id` entry, before the DPC comment block, ~line 700; `verifier.dc_api_expected_origins`, ~line 1031)
- Modify: `/projects/dl-infra-k8s/foundry/vct-manifest.yaml` (new `creditworthiness` key next to `av`; a `subPath` mount `/usr/share/nginx/html/vct/creditworthiness` next to the `av` one)

**Interfaces:**
- Produces: foundry credential type `creditworthiness` accepting the claims object of Task 2; vct metadata served at `https://creds.digitallabor.dev/vct/creditworthiness`; `https://hausverwaltung-musterstadt.digitallabor.dev` in `dc_api_expected_origins` (used by the landlord plan).

- [ ] **Step 1: Branch.** In `/projects/dl-infra-k8s`: confirm `git branch --show-current` is `feature/identity-credentials`, then `git switch -c develop/creditworthiness-proof`. Line-ending noise in the working tree is expected; any other modification in the two target files: stop and report.
- [ ] **Step 2: Add the type**, modelled on `av-sparkasse` (same `display` frame: `background_color: "#EA0016"`, `text_color: "#FFFFFF"`, logo `https://files.digitallabor.dev/logos/sparkasse_white.svg`) with the id, vct, validity, names and claims of the Global Constraints, `cryptographic_holder_binding: true`, each claim with a de-DE and an en-US display name. Unlike `av-sparkasse`, every claim is `selectively_disclosable: true`. Add a comment block in the file's style: issued by payment-banking-demo's bank from invented values; the income levels are flat top-level claims on purpose, because foundry discloses by top-level key and a nested map would always be shared whole.
- [ ] **Step 3: Add the origin** `https://hausverwaltung-musterstadt.digitallabor.dev` to `verifier.dc_api_expected_origins`.
- [ ] **Step 4: Add the vct metadata** in the shape of the `av` entry: `vct`, `name` "Proof of creditworthiness", `description` "Creditworthiness proof by Sparkasse (demo)", one `claims` item per claim with the en label, `display` for en-US and de-DE (de `description` "Bonitätsnachweis der Sparkasse (Demo)"). Add the matching `subPath` volume mount, mirroring `av`.
- [ ] **Step 5: Verify both files parse.**
  Run: `python3 -c "import yaml,sys; [list(yaml.safe_load_all(open(f))) for f in sys.argv[1:]]; print('ok')" foundry/foundry_config.yml foundry/vct-manifest.yaml`
  Expected: `ok`
- [ ] **Step 6: Commit** only the two files: `feat(foundry): add creditworthiness credential type and landlord origin`. Body: only YAML parsing was verified; foundry's acceptance is checked at rollout (`/.well-known/openid-credential-issuer` lists `creditworthiness`) and by Task 4.

### Task 2: Type id, values and issuance (`lib/creditworthiness-issuance.ts`)

**Files:**
- Modify: `apps/bank/src/db/schema.ts` (`credentials.credentialTypeId` enum, ~line 142: add `"creditworthiness"`)
- Modify: `apps/bank/src/lib/credential-types.ts` (new constant after `BANK_ID_CREDENTIAL_TYPE_ID`)
- Create: `apps/bank/src/lib/creditworthiness-issuance.ts`
- Test: `apps/bank/src/lib/creditworthiness-issuance.test.ts`, `apps/bank/src/lib/credential-types.test.ts`

**Interfaces:**
- Produces:
  - `export const CREDITWORTHINESS_CREDENTIAL_TYPE_ID = "creditworthiness" satisfies CredentialTypeId;`
  - `export interface CreditworthinessClaims { keine_negativmerkmale: boolean; einkommen_ueber_1000: boolean; einkommen_ueber_2000: boolean; einkommen_ueber_3500: boolean; einkommen_ueber_5000: boolean }`
  - `export function creditworthinessClaims(userId: string): CreditworthinessClaims | null` (a copy of the table entry, `null` for an unknown user)
  - `export type StartCreditworthinessIssuanceResult = { ok: true; sessionId: string; offerUri: string; dcApiOffer: unknown } | { ok: false; reason: "creditworthiness_data_missing" | "foundry_unavailable" }`
  - `export async function startCreditworthinessIssuance(db: Db, client: FoundryClient, userId: string, now: number = Date.now()): Promise<StartCreditworthinessIssuanceResult>`
  - `export function creditworthinessIssuanceHttp(result: StartCreditworthinessIssuanceResult): { status: 200 | 409 | 502; body: Record<string, unknown> }`

- [ ] **Step 1: Write the failing tests.** Use the fake-foundry setup of `identity-issuance.test.ts` (seeded test DB plus a stub `FoundryClient`).
  - `creditworthinessClaims`: `user_anna` → `toStrictEqual({ keine_negativmerkmale: true, einkommen_ueber_1000: true, einkommen_ueber_2000: true, einkommen_ueber_3500: true, einkommen_ueber_5000: false })`; `user_ben` → the same with `einkommen_ueber_3500: false`; `"user_nobody"` → `null`; mutating a returned object does not change the next call's result.
  - `startCreditworthinessIssuance` success for `user_anna`: the stub received exactly `{ credential_type_id: "creditworthiness", claims: <anna's object> }` (`toStrictEqual`, so no `offer_display`); result `ok`, `sessionId` is the id of a new `credentials` row with `credentialTypeId: "creditworthiness"`, `cardId: null`, `credentialId: null`, `state: "offered"`, `foundryTxId` set from the offer.
  - unknown user → `{ ok: false, reason: "creditworthiness_data_missing" }`, zero `credentials` rows, stub never called.
  - stub rejects → `foundry_unavailable` and the row is `failed`; stub resolves without `credential_offer_uri` → the same.
  - `creditworthinessIssuanceHttp`: success → 200 with exactly the keys `sessionId`, `offerUri`, `dcApiOffer`; `creditworthiness_data_missing` → 409; `foundry_unavailable` → 502; error bodies `{ error: <reason> }`.
  - `credential-types.test.ts`: `isPaymentCredentialType`, `isAgeCredentialType` and `isAuthenticatorCredentialType` each return `false` for `"creditworthiness"`.
- [ ] **Step 2: Run** `pnpm --filter @demo/bank test -- src/lib/creditworthiness-issuance src/lib/credential-types` → FAIL (module and constant missing).
- [ ] **Step 3: Implement.** Schema enum value, the constant (doc comment: attests creditworthiness, disjoint from payment, age, authenticator and identity types), and the module. `startCreditworthinessIssuance` follows `startIdentityIssuance` line for line: values checked before the row is written, row written before foundry is called, `failed` on any throw or a missing `credential_offer_uri`. The values table is a module constant keyed by user id (`user_anna`, `user_ben`); its doc comment says the values are invented and why there is no column (the bank holds no income data; a table in code needs no migration).
- [ ] **Step 4: Confirm no migration is needed.** Run `pnpm --filter @demo/bank db:generate`. Expected: drizzle-kit reports no schema changes (the enum is a TypeScript claim, as the schema comment says). If it generates a file, stop and report instead of committing it.
- [ ] **Step 5: Run** `pnpm --filter @demo/bank test -- src/lib/creditworthiness-issuance src/lib/credential-types` → PASS.
- [ ] **Step 6: Commit** the four files: `feat(bank): issue the creditworthiness credential`.

### Task 3: Route, tile state, copy and dashboard tile

**Files:**
- Create: `apps/bank/src/app/api/credentials/creditworthiness/route.ts`
- Modify: `apps/bank/src/lib/queries.ts` (new DTO and query after `getAuthenticatorCredentialState`)
- Modify: `apps/bank/src/lib/credential-copy.ts` (`CredentialKind`, `IssuanceFlavour`, `FACE_COPY`, `DIALOG_COPY`)
- Modify: `apps/bank/src/lib/i18n/de.ts`, `apps/bank/src/lib/i18n/en.ts`, and `messages.ts` if it declares the shape (tile wordmark)
- Create: `apps/bank/src/components/CreditworthinessTile.tsx`
- Modify: `apps/bank/src/app/page.tsx` ("Nachweise" section, after `SparkassenAuthTile`)
- Modify: `apps/bank/AGENTS.md`, root `AGENTS.md` (baseline test count)
- Test: `apps/bank/src/lib/queries.test.ts`, `apps/bank/src/lib/credential-copy.test.ts`, `apps/bank/src/lib/i18n/messages.test.ts` (existing parity checks must cover the new keys)

**Interfaces:**
- Consumes: Task 2 (`startCreditworthinessIssuance`, `creditworthinessIssuanceHttp`, `CREDITWORTHINESS_CREDENTIAL_TYPE_ID`).
- Produces: the HTTP contract of the Global Constraints; `export interface CreditworthinessCredentialDto { state: CardCredentialState; credentialRowId: string | null }`; `export function getCreditworthinessCredentialState(db: Db, userId: string): CreditworthinessCredentialDto`; `CredentialKind` gains `"creditworthiness"`, `IssuanceFlavour` gains `"creditworthiness-eudi"`; i18n key `credentialTiles.creditworthiness` (wordmark) in both locales.

- [ ] **Step 1: Write the failing tests.**
  - `getCreditworthinessCredentialState`: no rows → `{ state: "none", credentialRowId: null }`; one `failed` row → `none`; `offered` older plus `active` newer → `active` with the active row's id; two `offered` → the newer; an `active` row of `user_ben` does not count for `user_anna`; an `active` `sparkassen_auth` row does not count.
  - `credential-copy`: `faceCopy("de", "creditworthiness", "none").explain` names "Bonitätsnachweis"; `dialogCopy("de", "creditworthiness-eudi").title === "Bonitätsnachweis zum Wallet hinzufügen"`; `dialogCopy("en", "creditworthiness-eudi").title === "Add proof of creditworthiness to wallet"`; if the file has a test iterating every kind and flavour for both locales, it covers the new ones without change.
- [ ] **Step 2: Run** `pnpm --filter @demo/bank test -- src/lib/queries src/lib/credential-copy` → FAIL.
- [ ] **Step 3: Implement the query and copy.** The query mirrors `getAuthenticatorCredentialState` with the new type id. Copy de-DE, in the existing tone: none "Fügen Sie Ihren Bonitätsnachweis Ihrem Wallet hinzu, um Vermietern Ihre Bonität zu bestätigen."; offered as the other kinds; active "Ihr Bonitätsnachweis ist in Ihrem Wallet und einsatzbereit. Sie können ihn jederzeit erneut hinzufügen."; dialog successTitle "Bonitätsnachweis hinzugefügt", successBody "Ihr Bonitätsnachweis ist jetzt in Ihrem Wallet.", failureBody "Der Bonitätsnachweis konnte nicht hinzugefügt werden." English equivalents with "proof of creditworthiness". Wordmark: de "Bonitätsnachweis", en "Proof of creditworthiness".
- [ ] **Step 4: Run** the same tests → PASS.
- [ ] **Step 5: Route.** `POST` with `withSession`, no body parser (doc comment: one format, nothing to choose, same reasoning as the authenticator route), calls `startCreditworthinessIssuance(getDb(), getFoundry(), session.userId)` and answers `NextResponse.json(body, { status })` from `creditworthinessIssuanceHttp`.
- [ ] **Step 6: Tile.** `CreditworthinessTile` copies `SparkassenAuthTile`'s structure: props `{ credentialState: CardCredentialState; holder?: string; locale: Locale }`, one `AddToWalletButton`, `IssuanceDialog` with `dialogCopy(locale, "creditworthiness-eudi")`, posting to `/api/credentials/creditworthiness`; face `#EA0016` with `SparkasseLogo` top right, the localized wordmark top left, the holder's name, nothing else (no values on the face). `page.tsx` reads `getCreditworthinessCredentialState(db, session.userId)` and renders the tile after `SparkassenAuthTile`.
- [ ] **Step 7: Document.** `apps/bank/AGENTS.md`: a section "Creditworthiness proof" with the route, the error table, where the values live and that they are invented. Root `AGENTS.md`: the measured baseline.
- [ ] **Step 8: Gate.** `pnpm check` → typecheck and all tests pass; record the measured count. Then `pnpm build` (route and tile compile; `pnpm dev` is known broken, see `AGENTS.md`).
- [ ] **Step 9: Commit** the files of this task: `feat(bank): add the creditworthiness tile and route`.

### Task 4: Real run against foundry

No code. Needs a foundry with Task 1's type (a local `../foundry` with the same entry, or the deployed instance after rollout).

- [ ] **Step 1:** `pnpm build`, then `pnpm --filter @demo/bank start`; log in as `anna` / `demo1234` with a small `node` fetch script keeping the session cookie (curl is not available in the dev container).
- [ ] **Step 2:** `POST /api/credentials/creditworthiness` → 200, `offerUri` starts with `openid-credential-offer://`; `GET /api/credentials/{sessionId}/status` → `offered`.
- [ ] **Step 3:** Redeem the offer with s-you (or any EUDI wallet) through the tile's QR code; the status turns `active`, the tile shows "Im Wallet", and the credential carries the five claims with anna's values as separate disclosures. If no foundry with the type is reachable, record that in the final report instead of claiming it.
