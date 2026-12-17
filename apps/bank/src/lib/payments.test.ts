import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { eq } from "drizzle-orm";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createDb, type Db } from "../db/index.js";
import {
  accounts,
  credentials,
  transactionProofs,
  transactions,
} from "../db/schema.js";
import { seed } from "../db/seed.js";
import { processPayment } from "./payments.js";

let dir: string;
let db: Db;

beforeEach(() => {
  dir = mkdtempSync(path.join(tmpdir(), "bank-pay-"));
  db = createDb(path.join(dir, "test.db"));
  seed(db);
  // seed() issues no credentials (Plan 1 Task 6) — insert one active row for
  // anna's card so payments have something valid to resolve against.
  db.insert(credentials)
    .values({
      id: "cred_active",
      userId: "user_anna",
      cardId: "card_anna",
      credentialId: "dpc_active_1",
      state: "active",
      issuedAt: 1,
      createdAt: 1,
    })
    .run();
  db.insert(credentials)
    .values({
      id: "cred_offered",
      userId: "user_anna",
      cardId: "card_anna",
      credentialId: "dpc_offered_1",
      state: "offered",
      issuedAt: null,
      createdAt: 1,
    })
    .run();
});

afterEach(() => {
  db.$client.close();
  rmSync(dir, { recursive: true, force: true });
});

function baseInput(
  overrides: Partial<Parameters<typeof processPayment>[1]> = {},
) {
  return {
    credentialId: "dpc_active_1",
    amountCents: 4_798,
    currency: "EUR",
    merchant: "Demo Shop",
    reference: "Order #1",
    idempotencyKey: "sess_1",
    ...overrides,
  };
}

describe("processPayment", () => {
  it("debits the account and records a transaction", () => {
    const before = db
      .select()
      .from(accounts)
      .where(eq(accounts.id, "acc_anna"))
      .get();

    const result = processPayment(db, baseInput());

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.newBalanceCents).toBe((before?.balanceCents ?? 0) - 4_798);

    const row = db
      .select()
      .from(transactions)
      .where(eq(transactions.id, result.bankTxId))
      .get();
    expect(row?.amountCents).toBe(-4_798);
    expect(row?.credentialId).toBe("dpc_active_1");
    expect(row?.idempotencyKey).toBe("sess_1");
    expect(row?.counterparty).toBe("Demo Shop");
  });

  it("rejects an unknown credential without touching the balance", () => {
    const before = db
      .select()
      .from(accounts)
      .where(eq(accounts.id, "acc_anna"))
      .get();
    const result = processPayment(db, baseInput({ credentialId: "dpc_nope" }));
    expect(result).toEqual({ ok: false, reason: "unknown_credential" });
    const after = db
      .select()
      .from(accounts)
      .where(eq(accounts.id, "acc_anna"))
      .get();
    expect(after?.balanceCents).toBe(before?.balanceCents);
  });

  it("rejects a credential that is only 'offered', not 'active'", () => {
    const result = processPayment(
      db,
      baseInput({ credentialId: "dpc_offered_1" }),
    );
    expect(result).toEqual({ ok: false, reason: "credential_not_active" });
  });

  it("rejects a payment larger than the account balance", () => {
    const result = processPayment(db, baseInput({ amountCents: 999_999_999 }));
    expect(result).toEqual({ ok: false, reason: "insufficient_funds" });
  });

  it("is idempotent — a repeated idempotency key returns the original result without debiting again", () => {
    const first = processPayment(db, baseInput());
    const second = processPayment(db, baseInput());

    expect(second).toEqual(first);
    expect(db.select().from(transactions).all()).toHaveLength(21); // 20 seeded + 1
  });

  it("treats a different idempotency key as a genuinely new payment", () => {
    processPayment(db, baseInput({ idempotencyKey: "sess_1" }));
    processPayment(db, baseInput({ idempotencyKey: "sess_2" }));
    expect(db.select().from(transactions).all()).toHaveLength(22);
  });

  it("refuses to settle against an age credential", () => {
    // Deliberately given a non-null credential_id: nothing in the schema
    // forbids one, so this isolates the credential-type guard rather than
    // passing by accident on a NULL that could never have matched.
    db.insert(credentials)
      .values({
        id: "cred_av_active",
        userId: "user_anna",
        cardId: null,
        credentialTypeId: "av-sparkasse",
        credentialId: "av_pretending_to_be_a_card",
        state: "active",
        issuedAt: 1,
        createdAt: 1,
      })
      .run();

    const result = processPayment(db, {
      credentialId: "av_pretending_to_be_a_card",
      amountCents: 100,
      currency: "EUR",
      merchant: "Larder",
      reference: "order_1",
      idempotencyKey: "idem_av_1",
    });

    expect(result).toEqual({ ok: false, reason: "unknown_credential" });
    expect(
      db
        .select()
        .from(transactions)
        .where(eq(transactions.idempotencyKey, "idem_av_1"))
        .get(),
    ).toBeUndefined();
  });

  it("refuses to settle against a Sparkassen Authenticator credential", () => {
    // Given a non-null credential_id for the same reason the age case is: the
    // schema permits one, so this isolates the credential-type guard rather
    // than passing on a NULL that could never have matched. Proving who you
    // are is not authorizing a debit.
    db.insert(credentials)
      .values({
        id: "cred_auth_active",
        userId: "user_anna",
        cardId: "card_anna",
        credentialTypeId: "sparkassen_auth",
        credentialId: "auth_pretending_to_be_a_card",
        state: "active",
        issuedAt: 1,
        createdAt: 1,
      })
      .run();

    const result = processPayment(
      db,
      baseInput({
        credentialId: "auth_pretending_to_be_a_card",
        idempotencyKey: "idem_auth_1",
      }),
    );

    expect(result).toEqual({ ok: false, reason: "unknown_credential" });
    expect(
      db
        .select()
        .from(transactions)
        .where(eq(transactions.idempotencyKey, "idem_auth_1"))
        .get(),
    ).toBeUndefined();
  });

  it("settles against a Sparkasse card credential", () => {
    // The girocard is issued in two formats and both authorize money to move.
    // The join key arrived in this row's credential_id column as a `psu_id`
    // rather than a `credential_id` claim, which the debit path never sees.
    db.insert(credentials)
      .values({
        id: "cred_sparkassencard",
        userId: "user_anna",
        cardId: "card_anna",
        credentialTypeId: "sparkassencard",
        credentialId: "9f1b2c3d-4e5f-4a6b-8c7d-0e1f2a3b4c5d",
        state: "active",
        issuedAt: 1,
        createdAt: 1,
      })
      .run();

    const result = processPayment(
      db,
      baseInput({
        credentialId: "9f1b2c3d-4e5f-4a6b-8c7d-0e1f2a3b4c5d",
        idempotencyKey: "idem_sk_1",
      }),
    );

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.newBalanceCents).toBeTypeOf("number");
    expect(
      db
        .select()
        .from(transactions)
        .where(eq(transactions.idempotencyKey, "idem_sk_1"))
        .get()?.credentialId,
    ).toBe("9f1b2c3d-4e5f-4a6b-8c7d-0e1f2a3b4c5d");
  });

  it("settles against a Wero credential", () => {
    // Wero is not a girocard format, but it IS money: it is in
    // PAYMENT_CREDENTIAL_TYPE_IDS, so the debit path admits it. Its join key
    // arrived in this column as a `psu_id`, exactly as the Sparkasse card's
    // does — which is the whole reason processPayment needs no per-format
    // branch.
    db.insert(credentials)
      .values({
        id: "cred_wero",
        userId: "user_anna",
        cardId: "card_anna",
        credentialTypeId: "wero",
        credentialId: "7a8b9c0d-1e2f-4a3b-8c4d-5e6f7a8b9c0d",
        state: "active",
        issuedAt: 1,
        createdAt: 1,
      })
      .run();

    const before = db
      .select()
      .from(accounts)
      .where(eq(accounts.id, "acc_anna"))
      .get();

    const result = processPayment(
      db,
      baseInput({
        credentialId: "7a8b9c0d-1e2f-4a3b-8c4d-5e6f7a8b9c0d",
        idempotencyKey: "idem_wero_1",
      }),
    );

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.newBalanceCents).toBe((before?.balanceCents ?? 0) - 4_798);
    expect(
      db
        .select()
        .from(transactions)
        .where(eq(transactions.idempotencyKey, "idem_wero_1"))
        .get()?.credentialId,
    ).toBe("7a8b9c0d-1e2f-4a3b-8c4d-5e6f7a8b9c0d");
  });

  it("still refuses a Wero credential that is not active", () => {
    // Admitting a new instrument to the type guard must not widen the state
    // guard with it.
    db.insert(credentials)
      .values({
        id: "cred_wero_offered",
        userId: "user_anna",
        cardId: "card_anna",
        credentialTypeId: "wero",
        credentialId: "22222222-3333-4444-8555-666666666666",
        state: "offered",
        issuedAt: null,
        createdAt: 1,
      })
      .run();

    expect(
      processPayment(
        db,
        baseInput({
          credentialId: "22222222-3333-4444-8555-666666666666",
          idempotencyKey: "idem_wero_2",
        }),
      ),
    ).toEqual({ ok: false, reason: "credential_not_active" });
  });

  it("still refuses a Wero credential with no card", () => {
    // The second of the three independent guards. Wero is drawn on the account,
    // so a row without a card is conceivable — and must still be refused,
    // because there is nothing to debit.
    db.insert(credentials)
      .values({
        id: "cred_wero_orphan",
        userId: "user_anna",
        cardId: null,
        credentialTypeId: "wero",
        credentialId: "33333333-4444-4555-8666-777777777777",
        state: "active",
        issuedAt: 1,
        createdAt: 1,
      })
      .run();

    expect(
      processPayment(
        db,
        baseInput({
          credentialId: "33333333-4444-4555-8666-777777777777",
          idempotencyKey: "idem_wero_3",
        }),
      ),
    ).toEqual({ ok: false, reason: "unknown_credential" });
  });

  it("still refuses a Sparkasse card credential that is not active", () => {
    // Widening the type guard must not have widened the state guard with it.
    db.insert(credentials)
      .values({
        id: "cred_sparkassencard_offered",
        userId: "user_anna",
        cardId: "card_anna",
        credentialTypeId: "sparkassencard",
        credentialId: "11111111-2222-4333-8444-555555555555",
        state: "offered",
        issuedAt: null,
        createdAt: 1,
      })
      .run();

    expect(
      processPayment(
        db,
        baseInput({
          credentialId: "11111111-2222-4333-8444-555555555555",
          idempotencyKey: "idem_sk_2",
        }),
      ),
    ).toEqual({ ok: false, reason: "credential_not_active" });
  });

  it("refuses a legacy 'av' row even though the column still holds the value", () => {
    db.insert(credentials)
      .values({
        id: "cred_av_legacy",
        userId: "user_anna",
        cardId: null,
        credentialTypeId: "av",
        credentialId: "legacy_av_join_key",
        state: "active",
        issuedAt: 1,
        createdAt: 1,
      })
      .run();

    expect(
      processPayment(
        db,
        baseInput({
          credentialId: "legacy_av_join_key",
          idempotencyKey: "idem_av_legacy",
        }),
      ),
    ).toEqual({ ok: false, reason: "unknown_credential" });
  });

  it("refuses to settle a payment credential that has no card", () => {
    db.insert(credentials)
      .values({
        id: "cred_orphan",
        userId: "user_anna",
        cardId: null,
        credentialId: "dpc_orphan_1",
        state: "active",
        issuedAt: 1,
        createdAt: 1,
      })
      .run();

    const result = processPayment(db, {
      credentialId: "dpc_orphan_1",
      amountCents: 100,
      currency: "EUR",
      merchant: "Larder",
      reference: "order_2",
      idempotencyKey: "idem_orphan_1",
    });

    expect(result).toEqual({ ok: false, reason: "unknown_credential" });
  });
});

describe("processPayment with a proof package", () => {
  it("stores the package against the transaction it wrote", () => {
    const result = processPayment(
      db,
      baseInput({
        proofPackage: {
          signedRequest: "hdr.pay.sig",
          vpToken: { dpc: ["eyJ..."] },
        },
      }),
    );

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    const proofs = db.select().from(transactionProofs).all();
    expect(proofs).toHaveLength(1);
    expect(proofs[0]!.transactionId).toBe(result.bankTxId);
    expect(proofs[0]!.signedRequest).toBe("hdr.pay.sig");
    expect(JSON.parse(proofs[0]!.vpTokenJson)).toEqual({ dpc: ["eyJ..."] });
  });

  it("debits normally when no package is sent", () => {
    const result = processPayment(db, baseInput());

    expect(result.ok).toBe(true);
    expect(db.select().from(transactionProofs).all()).toHaveLength(0);
  });

  it("writes no proof when the debit is refused", () => {
    // Atomicity in the direction that matters: a package must never outlive a
    // transaction that was never created.
    const result = processPayment(
      db,
      baseInput({
        amountCents: 999_999_999,
        idempotencyKey: "sess_broke",
        proofPackage: { signedRequest: "hdr.pay.sig", vpToken: {} },
      }),
    );

    expect(result).toEqual({ ok: false, reason: "insufficient_funds" });
    expect(db.select().from(transactionProofs).all()).toHaveLength(0);
  });

  it("leaves the original package alone on an idempotent replay", () => {
    processPayment(
      db,
      baseInput({ proofPackage: { signedRequest: "first", vpToken: 1 } }),
    );
    processPayment(
      db,
      baseInput({ proofPackage: { signedRequest: "second", vpToken: 2 } }),
    );

    const proofs = db.select().from(transactionProofs).all();
    expect(proofs).toHaveLength(1);
    expect(proofs[0]!.signedRequest).toBe("first");
  });
});
