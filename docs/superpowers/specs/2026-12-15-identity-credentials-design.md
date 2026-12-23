# Identity credentials: PID and Bank-ID offers from the bank

Status: approved (2026-12-15, via the s-you spec below)

## Source of intent

This is the bank-side slice of the s-you design
`s-you-ios/docs/superpowers/specs/2026-12-15-identitaetsnachweis-design.md`
(German). That document holds the why, the app flows and the decisions. This
one only fixes what the bank and foundry must do so the app can work. If the
two disagree, the s-you spec wins and this one is corrected.

In short: the s-you app gets two identity credentials. The **PID** is issued
after a *simulated* eID scan in the app. The **Bank-ID** is built from the
customer data the bank holds. foundry has no authorization code flow, and the
"authorization" (the eID scan) happens in the app anyway, so both are issued
with a **pre-authorized code**. The bank requests the offers because only a
server may hold foundry's admin key.

## Goals

- `POST /api/credentials/pid` and `POST /api/credentials/bank-id`, each
  returning a foundry offer plus the claims it will carry.
- Invented identity data for the demo customers.
- Two new credential types in foundry: `pid` and `bank-id`.

## Non-goals

- Showing PID or Bank-ID on the bank's dashboard. `lib/queries.ts` reads each
  credential type explicitly, so new rows are simply not listed.
- In-person identification (later; the PID endpoint reserves `source:
  "in_person"` for it).
- Any verifier-side use of the new credentials.
- Real eID data. The bank never receives data from the app's simulated scan.

## Anti-goals

- Real persons' data anywhere: fixtures, tests or migrations. All identity
  values are invented.
- foundry's admin key leaving the server.

## Endpoints

Both use `withSession` (401 `unauthenticated` without a session), write a
`credentials` row before calling foundry and behave like
`POST /api/credentials/av` (`lib/av-issuance.ts`): a foundry failure marks the
row `failed` and answers **502** `{"error":"foundry_unavailable"}`. The status
poll `GET /api/credentials/[id]/status` works unchanged.

### `POST /api/credentials/pid`

- Body: `{"source":"eid"}`. `"eid"` is the only accepted value today. A
  missing or unreadable body, a missing `source`, any other value, and the
  reserved `"in_person"` answer **400** `{"error":"unsupported_source"}`.
- Claims, from the logged-in customer's stored identity:

  ```json
  {
    "given_name": "Anna",
    "family_name": "Schmidt",
    "birthdate": "1988-04-12",
    "place_of_birth": { "locality": "Hamburg" },
    "address": {
      "street_address": "Lindenweg 5",
      "postal_code": "20095",
      "locality": "Hamburg",
      "country": "DE"
    },
    "nationalities": ["DE"]
  }
  ```

  `address` is optional: it is left out when the stored address is incomplete.

### `POST /api/credentials/bank-id`

- No body; any body is ignored.
- Claims:

  ```json
  {
    "given_name": "Anna",
    "family_name": "Schmidt",
    "birthdate": "1988-04-12",
    "address": {
      "street_address": "Lindenweg 5",
      "postal_code": "20095",
      "locality": "Hamburg",
      "country": "DE"
    },
    "nationalities": ["DE"]
  }
  ```

### Response (both)

**200** `{"sessionId", "offerUri", "dcApiOffer", "claims"}`. `sessionId`,
`offerUri` and `dcApiOffer` mean what they mean for the age credential;
`claims` is exactly the object sent to foundry, so the app can show the
preview from it.

A customer whose identity data is incomplete gets **409**
`{"error":"identity_data_missing"}`, and no `credentials` row is written.

## Identity data

- `users` gets nullable columns `given_name`, `family_name`, `birthdate`
  (`YYYY-MM-DD`), `place_of_birth`, `street_address`, `postal_code`,
  `locality`, `country` (ISO 3166-1 alpha-2), `nationality` (alpha-2).
  `display_name` stays as it is.
- They are nullable on purpose: no default identity would be honest. A real
  migration adds them and backfills the two seeded customers by id, because a
  deployed database is not re-seeded.
- Invented values (no real persons):

  | | `user_anna` | `user_ben` |
  | --- | --- | --- |
  | given / family name | Anna / Schmidt | Ben / Müller |
  | birthdate | 1988-04-12 | 1979-11-03 |
  | place of birth | Hamburg | München |
  | address | Lindenweg 5, 20095 Hamburg, DE | Ahornstraße 21, 80331 München, DE |
  | nationality | DE | DE |

## foundry (`dl-infra-k8s/foundry`)

The shared instance gets both types; verifiers elsewhere that ask for a PID
will accept the test PID, which is accepted.

- `pid`: `format: dc+sd-jwt`, `vct: urn:eudi:pid:1` (the real one, by
  decision), `cryptographic_holder_binding: true`, display "Personalausweis
  (PID)" (de-DE) / "Personal ID (PID)" (en-US), `background_color: "#1F4E79"`,
  white text, no logo: a PID is not a Sparkasse product, so it carries neither
  the Sparkasse red nor its logo. The colours are those of the s-you fake-mode
  PID (`SampleData.pidCredential`) that the app's UI tests issue. Claims
  `given_name`, `family_name`, `birthdate`, `place_of_birth.locality`,
  `address.*` (optional), `nationalities`, selectively disclosable.
- `bank-id`: `format: dc+sd-jwt`,
  `vct: https://creds.digitallabor.dev/vct/bank-id`, display "Bank-ID",
  dark background (`#262626`), white text, logo
  `https://files.digitallabor.dev/logos/sparkasse_white.svg`. Claims
  `given_name`, `family_name`, `birthdate`, `address.*`, `nationalities`,
  selectively disclosable. Its type metadata goes into `vct-manifest.yaml`
  like `sparkassencard`.
- `validity_seconds: 31536000` like the other bank types.
- **Deviation, found during implementation:** foundry discloses claims by
  their top-level key only (its gap GAP-VCI-13). `address` is therefore ONE
  disclosure: a holder who shares the city also shares the street, postal code
  and country. `place_of_birth` is affected the same way, but holds only
  `locality`, so nothing is lost there. Per-field disclosure of `address.*`
  needs nested-claim support in foundry; until then the claims keep the
  standard `address` object rather than being flattened to top-level keys,
  which would break the shape verifiers expect.

## Done

`pnpm check` green, plus one real run against a foundry that has the new
types (see the plan). Rolling out foundry and the bank is the team's step.
