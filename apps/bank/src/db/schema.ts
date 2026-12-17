import {
 integer,
 sqliteTable,
 text,
 uniqueIndex,
} from "drizzle-orm/sqlite-core";

export const users = sqliteTable("users", {
 id: text("id").primaryKey(),
 username: text("username").notNull().unique(),
 passwordHash: text("password_hash").notNull(),
 displayName: text("display_name").notNull(),
 /**
  * The customer's mobile number, changed only through a wallet-approved
  * presentation (`lib/phone-change-sessions.ts`).
  *
  * On `users` rather than `accounts`, by decision: a customer has ONE mobile
  * number however many accounts they hold, which is the opposite of
  * `daily_limit_cents`. That is also why the whole phone-change flow carries
  * no account id anywhere.
  *
  * Stored EXACTLY as the customer typed it, trimmed, with runs of internal
  * whitespace collapsed to one space — nothing else. No E.164 canonicalisation
  * and no re-grouping, so this column, the signed `transaction_data` payload
  * and the dashboard row are the same string with no derivation between them.
  * (`isSamePhoneNumber` compares digits only, but it feeds a boolean and never
  * a value that is stored or sent.)
  *
  * Unlike this repo's `credential_type_id` and `transport` widenings — which
  * were TypeScript claims about untyped text columns — this is a REAL
  * `ALTER TABLE … ADD COLUMN`. The DEFAULT backfills a developer's pre-existing
  * rows and nothing else: `seed()` deletes and re-inserts every user, so no
  * seeded row ever carries it. It is a real German mobile prefix rather than an
  * empty string because a NOT NULL empty string would render a blank "Current
  * mobile number" on the consent screen — the design's first anti-goal.
  *
  * Deliberately NOT added to the session cookie: `SessionPayload` stays
  * `{ userId, displayName }`, because a 12-hour cookie would serve a stale
  * number the moment this feature works.
  */
 phoneNumber: text("phone_number").notNull().default("+49 171 5555555"),
 /**
  * The customer's identity, the source of the PID and Bank-ID claims. Read
  * only by `lib/identity-issuance.ts`; `displayName` stays independent of it.
  *
  * Nullable on purpose: no default identity would be honest. A customer with
  * any of these missing cannot be issued either credential
  * (`identity_data_missing`). Migration `0010` backfills the two seeded
  * customers by id, because a deployed database is migrated, never re-seeded.
  * Every value in this demo is invented.
  *
  * `birthdate` is `YYYY-MM-DD`; `country` and `nationality` are ISO 3166-1
  * alpha-2 codes. One nationality per customer: the credentials'
  * `nationalities` array is built from it.
  */
 givenName: text("given_name"),
 familyName: text("family_name"),
 birthdate: text("birthdate"),
 placeOfBirth: text("place_of_birth"),
 streetAddress: text("street_address"),
 postalCode: text("postal_code"),
 locality: text("locality"),
 country: text("country"),
 nationality: text("nationality"),
});

export const accounts = sqliteTable("accounts", {
 id: text("id").primaryKey(),
 userId: text("user_id")
  .notNull()
  .references(() => users.id),
 iban: text("iban").notNull(),
 currency: text("currency").notNull().default("EUR"),
 balanceCents: integer("balance_cents").notNull(),
 /**
  * The daily transfer limit, in integer cents like every other money column.
  *
  * THIS IS NOW A REAL CONTROL. It gated nothing until the send-money transfer
  * existed; `startTransfer` refuses an amount above it before the wallet is
  * opened, and `applyTransfer` re-checks it against the live account before
  * the debit — because a limit change in another tab can lower it underneath a
  * transfer already in the holder's wallet. Both gates are `>`, so an amount
  * exactly equal to the limit is allowed.
  *
  * It is a cap on a SINGLE transfer, by explicit decision, not a cumulative
  * daily total: three €400 transfers against a €1,000 limit all succeed.
  * Nothing in this demo tracks a day's worth of spending.
  *
  * It is also still what the limit-change flow is *about* — the wallet
  * approving a non-payment decision about an account.
  *
  * Per-account rather than per-customer, by requirement: a customer with two
  * accounts sees two rows and changes them independently.
  *
  * Unlike this repo's `credential_type_id` and `transport` widenings — which
  * were TypeScript claims about untyped text columns and needed no SQL — this
  * is a REAL migration. The DEFAULT backfills every existing row to 1.000,00 €.
  */
 dailyLimitCents: integer("daily_limit_cents").notNull().default(100_000),
});

export const cards = sqliteTable("cards", {
 id: text("id").primaryKey(),
 userId: text("user_id")
  .notNull()
  .references(() => users.id),
 accountId: text("account_id")
  .notNull()
  .references(() => accounts.id),
 panLast4: text("pan_last4").notNull(),
 network: text("network").notNull(),
 cardAlias: text("card_alias").notNull(),
 createdAt: integer("created_at").notNull(),
});

/**
 * A digital credential instance issued into the user's wallet. One card may
 * yield several rows over time (re-issue after expiry); there is no `revoked`
 * state (spec 2). Not every credential has a card behind it — the age
 * attestation is issued to the person.
 */
export const credentials = sqliteTable("credentials", {
 id: text("id").primaryKey(),
 userId: text("user_id")
  .notNull()
  .references(() => users.id),
 /** NULL for a credential with no payment instrument behind it. */
 cardId: text("card_id").references(() => cards.id),
 /**
  * Which credential type foundry issued. Defaulted to the payment credential
  * because that is the only thing this bank issued before age verification
  * existed, which also makes the 0001 migration's backfill automatic. An
  * insert that means something else must say so: `startAvIssuance` does.
  *
  * `av` is no longer legacy: it once was the age credential's only spelling,
  * then nothing issued it, and it is now that credential's Google Wallet
  * format. Widening this list is free — the column is plain `text` and the
  * 0001 migration emits no CHECK constraint, so the enum is a TypeScript claim
  * about the data, not a database one. `wero` was added on exactly those
  * terms, with no migration, and `sparkassen_auth` after it.
  */
 credentialTypeId: text("credential_type_id", {
  enum: [
   "com.emvco.dpc.card",
   "sparkassencard",
   "wero",
   "sparkassen_auth",
   "av",
   "av-sparkasse",
   "pid",
   "bank-id",
   "creditworthiness",
  ],
 })
  .notNull()
  .default("com.emvco.dpc.card"),
 /**
  * The opaque value a payment credential carries — the loop's join key with
  * the merchant. The DPC spells it `credential_id`; `sparkassencard` has no
  * such claim and spells the same role `psu_id`. Both land here, so
  * `processPayment` has one lookup rather than one per format.
  *
  * NULL for an age credential, which has no payment join key and discloses no
  * identifier at all. SQLite treats NULLs as distinct under a UNIQUE index, so
  * the uniqueness invariant is untouched, and `processPayment`'s
  * `credential_id = ?` lookup can never match a NULL row.
  */
 credentialId: text("credential_id").unique(),
 foundryTxId: text("foundry_tx_id"),
 state: text("state", { enum: ["offered", "active", "failed"] }).notNull(),
 issuedAt: integer("issued_at"),
 createdAt: integer("created_at").notNull(),
});

export const transactions = sqliteTable(
 "transactions",
 {
  id: text("id").primaryKey(),
  accountId: text("account_id")
   .notNull()
   .references(() => accounts.id),
  /** Negative for a debit, positive for a credit. Always integer cents. */
  amountCents: integer("amount_cents").notNull(),
  currency: text("currency").notNull().default("EUR"),
  counterparty: text("counterparty").notNull(),
  reference: text("reference").notNull(),
  bookedAt: integer("booked_at").notNull(),
  /** Set when a wallet presentation authorized this transaction. */
  credentialId: text("credential_id"),
  /** Merchant payment-session id; makes POST /api/payments idempotent. */
  idempotencyKey: text("idempotency_key"),
 },
 (table) => [
  uniqueIndex("transactions_idempotency_key_unique").on(table.idempotencyKey),
 ],
);

/**
 * The PaSO Proof/Verify §4.1 proof package the merchant forwarded with a debit.
 *
 * A separate table rather than two more columns on `transactions`, because a
 * `vp_token` is kilobytes and `listTransactions` reads a page of twenty rows on
 * every dashboard render. The ledger query must not pay for an artefact only a
 * dialog reads.
 *
 * The primary key IS the transaction id: at most one package per transaction,
 * enforced by the database rather than by a convention in `processPayment`. A
 * replayed debit short-circuits before it can write a second one, and if that
 * ever changed the constraint would say so loudly.
 *
 * The bank STORES this and does not verify it (design D4). None of PaSO §3's
 * checks are run here — no signature verification, no `request_integrity`, no
 * `jti` replay cache — and no UI copy may imply otherwise.
 */
export const transactionProofs = sqliteTable("transaction_proofs", {
 transactionId: text("transaction_id")
  .primaryKey()
  .references(() => transactions.id),
 /** The signed Authorization Request, compact JWS, verbatim. */
 signedRequest: text("signed_request").notNull(),
 /** `JSON.stringify` of the `vp_token` exactly as the wallet produced it. */
 vpTokenJson: text("vp_token_json").notNull(),
 receivedAt: integer("received_at").notNull(),
});

/**
 * One row per wallet-login attempt.
 *
 * `state` is a superset of foundry's own verification state, for the reason
 * the merchant's `payment_sessions` is: foundry knows pending/verified/failed
 * and cannot know WHOSE login this resolved to, nor whether a cookie has
 * already been minted from it.
 *
 * `consumed` is a distinct state from `verified` rather than a boolean beside
 * it, exactly as the merchant splits `verified` from `settling`: collapsing
 * them makes "the credential checked out" indistinguishable from "someone
 * already got a session out of this", and that distinction is the whole of
 * what makes a login session single-use.
 *
 * There is no `expired` state. Expiry is a FAILURE REASON on `failed`,
 * computed from `created_at` at read time — nothing in this project runs a
 * background sweep, so a fifth state would be one nothing could ever write.
 */
export const loginSessions = sqliteTable("login_sessions", {
 id: text("id").primaryKey(),
 foundryVerificationId: text("foundry_verification_id"),
 state: text("state", {
  enum: ["pending", "verified", "consumed", "failed"],
 })
  .notNull()
  .default("pending"),
 openid4vpUri: text("openid4vp_uri"),
 requestUri: text("request_uri"),
 /**
  * Recorded rather than inferred: `openid4vp_uri IS NULL` is ambiguous
  * between a dc_api session and a foundry failure.
  *
  * `dc_api_signed` is the signed-Request-Object form of the DC API
  * (OpenID4VP 1.0 §A.2) and is the DEFAULT for a browser that supports the
  * API; `dc_api` is the unsigned form, reachable only via `?dcapi=unsigned`.
  * The two are separate values rather than one plus a flag because they carry
  * different `dc_api_request_json` shapes.
  *
  * Widening this list needed NO migration: the column has no CHECK constraint
  * (`0002_gorgeous_natasha_romanoff.sql` is plain `text DEFAULT 'request_uri'
  * NOT NULL`), so the `enum:` here is a TypeScript claim about the data, not a
  * database one.
  *
  * On a row that reached foundry this holds the transport foundry ACTUALLY
  * served, which is not always the one asked for — see `startLoginSession`. On
  * a `failed` row it holds what was attempted.
  */
 transport: text("transport", {
  enum: ["request_uri", "dc_api", "dc_api_signed"],
 })
  .notNull()
  .default("request_uri"),
 /**
  * foundry's inline request object, verbatim. Only for a DC API transport: a
  * bare parameter object under `dc_api`, the single-member
  * `{ request: "<compact JWS>" }` wrapper under `dc_api_signed`.
  */
 dcApiRequestJson: text("dc_api_request_json"),
 /**
  * The DC API exchange protocol identifier foundry returned alongside
  * `dc_api_request_json` (`openid4vp-v1-signed` / `openid4vp-v1-unsigned`),
  * stored verbatim and replayed verbatim into the browser's DC API call.
  *
  * Persisted rather than derived from `transport` on purpose. The identifier
  * and the request-object shape are two halves of one wire contract and
  * foundry decides the shape, so re-deriving one from our own request is
  * exactly how a signed payload ends up under the unsigned identifier — a
  * failure that happens inside the wallet with no server-side trace. NULL for
  * `request_uri`, which performs no DC API invocation.
  */
 dcApiProtocol: text("dc_api_protocol"),
 /**
  * Resolved by the gate when the state becomes `verified`; NULL before.
  * `displayName` is deliberately NOT stored beside it — the claim re-reads
  * it from `users`, so a name edited mid-flow cannot be served stale.
  */
 userId: text("user_id").references(() => users.id),
 failureReason: text("failure_reason"),
 createdAt: integer("created_at").notNull(),
});

/**
 * One row per attempt to change an account's daily transfer limit.
 *
 * Modelled directly on `login_sessions` — same three transports, same soft
 * fallback, same "write the row before calling foundry" discipline — and
 * deliberately NOT generalised into a shared "approval session" abstraction
 * with it. There are two instances, which is one too few.
 *
 * THE TWO USER COLUMNS ARE DELIBERATELY TWO. `login_sessions.user_id` is
 * nullable and means the *resolved* identity, because at login time nobody is
 * signed in yet. Here somebody is, so there are two distinct facts:
 * `started_by_user_id` is the session cookie's owner at request time, and
 * `approved_by_user_id` is whoever the wallet's disclosed `sub` resolved to.
 * One column serving both would silently conflate them — and the gate that
 * makes this flow safe is precisely that they must be equal.
 *
 * `verified` and `applied` are separate states for the reason `login_sessions`
 * splits `verified` from `consumed`: collapsing them makes "the wallet
 * approved" indistinguishable from "the limit was written", and that
 * distinction is the whole of what makes the session single-use.
 *
 * There is no `expired` state. Expiry is a FAILURE REASON computed from
 * `created_at` at read time, because nothing in this project runs a background
 * sweep — a fifth state would be one nothing could ever write.
 */
export const limitChangeSessions = sqliteTable("limit_change_sessions", {
 /** `limit_<uuid>`. */
 id: text("id").primaryKey(),
 /** Who opened the dialog. From the session cookie, at request time. */
 startedByUserId: text("started_by_user_id")
  .notNull()
  .references(() => users.id),
 /**
  * Who the wallet's `sub` resolved to. NULL until the poll's gate runs, and
  * only ever written equal to `started_by_user_id` — the gate refuses
  * anything else with `wrong_customer`. Recorded rather than merely checked so
  * the row says who approved rather than only that someone did.
  */
 approvedByUserId: text("approved_by_user_id").references(() => users.id),
 accountId: text("account_id")
  .notNull()
  .references(() => accounts.id),
 /**
  * The account's limit at request time — a SNAPSHOT, not a re-read.
  *
  * It is half of what the holder signed over. If the account's limit moved
  * underneath (two dialogs open on one account), applying `new_limit_cents`
  * anyway would honour an approval of a transition that is no longer the one
  * happening, so `applyLimitChange` refuses when the account no longer agrees.
  */
 oldLimitCents: integer("old_limit_cents").notNull(),
 /** The other half of what the holder signed over. */
 newLimitCents: integer("new_limit_cents").notNull(),
 foundryVerificationId: text("foundry_verification_id"),
 state: text("state", {
  enum: ["pending", "verified", "applied", "failed"],
 })
  .notNull()
  .default("pending"),
 failureReason: text("failure_reason"),
 openid4vpUri: text("openid4vp_uri"),
 requestUri: text("request_uri"),
 /**
  * The transport foundry ACTUALLY served, not the one asked for — see
  * `startLimitChange`'s soft fallback. On a `failed` row it holds what was
  * attempted, so the row names the transport that failed.
  */
 transport: text("transport", {
  enum: ["request_uri", "dc_api", "dc_api_signed"],
 })
  .notNull()
  .default("request_uri"),
 /** foundry's inline request object, verbatim. NULL under `request_uri`. */
 dcApiRequestJson: text("dc_api_request_json"),
 /**
  * foundry's DC API exchange protocol identifier, stored verbatim and replayed
  * verbatim. Persisted rather than derived from `transport` for the reason
  * `login_sessions` documents: a signed request object sent under the unsigned
  * identifier fails inside the wallet with no server-side trace.
  */
 dcApiProtocol: text("dc_api_protocol"),
 /** The TTL is computed from this at read time. */
 createdAt: integer("created_at").notNull(),
});

/**
 * One row per attempt to send money to an external IBAN.
 *
 * Modelled directly on `limit_change_sessions` and deliberately NOT
 * generalised into a shared "approval session" abstraction with it and
 * `login_sessions`. Three instances of a pattern is where generalisation
 * starts to pay, and these three differ in exactly the places that matter:
 * what is snapshotted, what the terminal write is, and who may approve.
 *
 * THE TWO USER COLUMNS ARE DELIBERATELY TWO, for the reason
 * `limit_change_sessions` states: `started_by_user_id` is the session
 * cookie's owner at request time, `approved_by_user_id` is whoever the
 * wallet's disclosed `sub` resolved to, and the gate that makes this flow
 * safe is precisely that they must be equal.
 *
 * **THERE IS NO AMOUNT SNAPSHOT COLUMN, and the absence is deliberate.**
 * `limit_change_sessions` carries `old_limit_cents` because it is half of what
 * the holder signed over. Here everything the holder signed is already a
 * column — the amount, the name, the IBAN and the purpose. The daily limit
 * and the balance are NOT signed; they are preconditions, re-checked against
 * the live account at apply time rather than compared against a snapshot.
 *
 * There is no `expired` state, for the same reason: expiry is a FAILURE
 * REASON computed from `created_at` at read time, because nothing in this
 * project runs a background sweep.
 */
/**
 * One attempt to change a customer's mobile number, approved in the wallet by
 * a Sparkassen Authenticator presentation.
 *
 * Modelled directly on `limit_change_sessions` and deliberately NOT generalised
 * into a shared "approval session" abstraction with it, `transfer_sessions` and
 * `login_sessions`. Four instances is where generalisation starts to look
 * tempting, and these four still differ in exactly the places that matter:
 * what is snapshotted, what the terminal write is, and who may approve. The
 * repeated columns are cheap; a wrong abstraction over the gates is not.
 *
 * **THERE IS NO ACCOUNT ID**, unlike `limit_change_sessions` and
 * `transfer_sessions`: the mobile number is a property of the customer, not of
 * an account. That makes `loadSession` scope two ways rather than three.
 *
 * **This table MUST be deleted in `seedWithin`.** It has a NOT NULL FK to
 * `users`, `createDb` sets `foreign_keys = ON`, and `seed()` deletes `users` —
 * so one abandoned attempt would otherwise make `pnpm seed` throw partway
 * through. Locally that is EVERY attempt, because no local foundry declares
 * `sparkassen_auth`.
 */
export const phoneChangeSessions = sqliteTable("phone_change_sessions", {
 /** `phone_<uuid>`. */
 id: text("id").primaryKey(),
 /** Who opened the dialog. From the session cookie, at request time. */
 startedByUserId: text("started_by_user_id")
  .notNull()
  .references(() => users.id),
 /**
  * Who the wallet's `sub` resolved to. NULL until the poll's ownership gate
  * runs, and only ever written equal to `started_by_user_id` — the gate
  * refuses anything else with `wrong_customer`. Recorded rather than merely
  * checked so the row says who approved rather than only that someone did.
  */
 approvedByUserId: text("approved_by_user_id").references(() => users.id),
 /**
  * The customer's number at request time — a SNAPSHOT, not a re-read.
  *
  * It is half of what the holder signed over. If `users.phone_number` moved
  * underneath (two dialogs open), writing `new_phone` anyway would honour an
  * approval of a transition that is no longer the one happening, so
  * `applyPhoneChange` refuses when the user row no longer agrees with it.
  */
 oldPhone: text("old_phone").notNull(),
 /** The other half of what the holder signed over. */
 newPhone: text("new_phone").notNull(),
 foundryVerificationId: text("foundry_verification_id"),
 state: text("state", {
  enum: ["pending", "verified", "applied", "failed"],
 })
  .notNull()
  .default("pending"),
 /** Expiry is a reason, never a fifth state. */
 failureReason: text("failure_reason"),
 openid4vpUri: text("openid4vp_uri"),
 requestUri: text("request_uri"),
 /**
  * The transport foundry ACTUALLY served, not the one asked for — see
  * `startPhoneChange`'s soft fallback. On a `failed` row it holds what was
  * attempted, so the row names the transport that failed.
  */
 transport: text("transport", {
  enum: ["request_uri", "dc_api", "dc_api_signed"],
 })
  .notNull()
  .default("request_uri"),
 /** foundry's inline request object, verbatim. NULL under `request_uri`. */
 dcApiRequestJson: text("dc_api_request_json"),
 /**
  * foundry's DC API exchange protocol identifier, stored verbatim and replayed
  * verbatim. Never derived: a signed request object sent under the unsigned
  * identifier fails inside the wallet with no server-side trace.
  */
 dcApiProtocol: text("dc_api_protocol"),
 /** The TTL is computed from this at read time. */
 createdAt: integer("created_at").notNull(),
});

export const transferSessions = sqliteTable("transfer_sessions", {
 /** `transfer_<uuid>`. */
 id: text("id").primaryKey(),
 /** Who opened the dialog. From the session cookie, at request time. */
 startedByUserId: text("started_by_user_id")
  .notNull()
  .references(() => users.id),
 /**
  * Who the wallet's `sub` resolved to. NULL until the poll's gate runs, and
  * only ever written equal to `started_by_user_id` — the gate refuses
  * anything else with `wrong_customer`. Recorded rather than merely checked so
  * the row says who approved rather than only that someone did.
  */
 approvedByUserId: text("approved_by_user_id").references(() => users.id),
 accountId: text("account_id")
  .notNull()
  .references(() => accounts.id),
 /** Trimmed. One of the four values the holder signed over. */
 payeeName: text("payee_name").notNull(),
 /**
  * NORMALISED: whitespace stripped, upper-cased.
  *
  * The grouped-in-fours form the holder reads on the consent screen is
  * derived from this at payload-build time via `formatIban`, so there is one
  * stored source and one deterministic derivation — never two columns that
  * could disagree about one IBAN.
  */
 payeeIban: text("payee_iban").notNull(),
 /** Integer cents, always positive here. The DEBIT is negative; see below. */
 amountCents: integer("amount_cents").notNull(),
 /** Trimmed, non-empty. A blank row on the consent screen is a defect. */
 purpose: text("purpose").notNull(),
 foundryVerificationId: text("foundry_verification_id"),
 state: text("state", {
  enum: ["pending", "verified", "applied", "failed"],
 })
  .notNull()
  .default("pending"),
 failureReason: text("failure_reason"),
 openid4vpUri: text("openid4vp_uri"),
 requestUri: text("request_uri"),
 /**
  * The transport foundry ACTUALLY served, not the one asked for — see
  * `startTransfer`'s soft fallback. On a `failed` row it holds what was
  * attempted, so the row names the transport that failed.
  */
 transport: text("transport", {
  enum: ["request_uri", "dc_api", "dc_api_signed"],
 })
  .notNull()
  .default("request_uri"),
 /** foundry's inline request object, verbatim. NULL under `request_uri`. */
 dcApiRequestJson: text("dc_api_request_json"),
 /**
  * foundry's DC API exchange protocol identifier, stored verbatim and replayed
  * verbatim. Persisted rather than derived from `transport` for the reason
  * `login_sessions` documents: a signed request object sent under the unsigned
  * identifier fails inside the wallet with no server-side trace.
  */
 dcApiProtocol: text("dc_api_protocol"),
 /**
  * The debit this session produced. NULL until applied, and written in the
  * SAME database transaction as the `verified → applied` UPDATE and the
  * balance decrement — so a session and its debit can never disagree about
  * whether the money moved.
  */
 transactionId: text("transaction_id").references(() => transactions.id),
 /** The TTL is computed from this at read time. */
 createdAt: integer("created_at").notNull(),
});

export type User = typeof users.$inferSelect;
export type Account = typeof accounts.$inferSelect;
export type Card = typeof cards.$inferSelect;
export type Credential = typeof credentials.$inferSelect;
export type Transaction = typeof transactions.$inferSelect;
export type TransactionProof = typeof transactionProofs.$inferSelect;
export type CredentialState = Credential["state"];
export type LoginSession = typeof loginSessions.$inferSelect;
export type LoginSessionState = LoginSession["state"];
export type LimitChangeSession = typeof limitChangeSessions.$inferSelect;
export type PhoneChangeSession = typeof phoneChangeSessions.$inferSelect;
export type PhoneChangeSessionState = PhoneChangeSession["state"];
export type TransferSession = typeof transferSessions.$inferSelect;
export type TransferSessionState = TransferSession["state"];
export type LimitChangeSessionState = LimitChangeSession["state"];
