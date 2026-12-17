import { randomUUID } from "node:crypto";
import { eq } from "drizzle-orm";
import type { FoundryClient } from "@demo/foundry-client";
import type { Db } from "../db/index.js";
import { credentials } from "../db/schema.js";
import { CREDITWORTHINESS_CREDENTIAL_TYPE_ID } from "./credential-types.js";

/** The five claims of the creditworthiness credential, all booleans. */
export interface CreditworthinessClaims {
  keine_negativmerkmale: boolean;
  einkommen_ueber_1000: boolean;
  einkommen_ueber_2000: boolean;
  einkommen_ueber_3500: boolean;
  einkommen_ueber_5000: boolean;
}

/**
 * The invented creditworthiness values per customer. There is no column: the
 * bank holds no income data, and a table in code needs no migration.
 */
const CREDITWORTHINESS_BY_USER: Readonly<
  Record<string, Readonly<CreditworthinessClaims>>
> = {
  user_anna: {
    keine_negativmerkmale: true,
    einkommen_ueber_1000: true,
    einkommen_ueber_2000: true,
    einkommen_ueber_3500: true,
    einkommen_ueber_5000: false,
  },
  user_ben: {
    keine_negativmerkmale: true,
    einkommen_ueber_1000: true,
    einkommen_ueber_2000: true,
    einkommen_ueber_3500: false,
    einkommen_ueber_5000: false,
  },
};

export type StartCreditworthinessIssuanceResult =
  | { ok: true; sessionId: string; offerUri: string; dcApiOffer: unknown }
  | { ok: false; reason: "creditworthiness_data_missing" | "foundry_unavailable" };

/**
 * The creditworthiness claims for a customer.
 *
 * @param userId A `users.id`.
 * @returns A fresh copy of the customer's claims, so a caller cannot change what
 *   the next call returns; `null` for a customer the table does not know.
 */
export function creditworthinessClaims(
  userId: string,
): CreditworthinessClaims | null {
  const entry = Object.hasOwn(CREDITWORTHINESS_BY_USER, userId)
    ? CREDITWORTHINESS_BY_USER[userId]
    : undefined;
  return entry ? { ...entry } : null;
}

/**
 * Offers the customer a creditworthiness credential with a pre-authorized code.
 *
 * Follows `startIdentityIssuance` line for line: the values are checked before
 * the row is written, the row is written before foundry is called so an outage
 * leaves a visible `failed` row, and no card or join key is involved. Sends NO
 * `offer_display` and NO `credential_response_display`: foundry rejects both
 * for any vct but the DPC's (`create_offer.rs`).
 *
 * @param userId The signed-in customer. An id with no entry in the values table
 *   is refused.
 * @param now Creation time written to the row, in epoch milliseconds.
 * @returns `ok: true` with the `credentials` row id as `sessionId` (pollable
 *   through `GET /api/credentials/{id}/status`), the offer URI and the DC API
 *   rendering of the same offer; otherwise `creditworthiness_data_missing` (no
 *   row written, foundry not called) or `foundry_unavailable` (row marked
 *   `failed`), which includes a 2xx reply carrying no `credential_offer_uri`.
 *   The claims are deliberately not returned: the app shows no value preview.
 */
export async function startCreditworthinessIssuance(
  db: Db,
  client: FoundryClient,
  userId: string,
  now: number = Date.now(),
): Promise<StartCreditworthinessIssuanceResult> {
  const claims = creditworthinessClaims(userId);
  if (claims === null) {
    return { ok: false, reason: "creditworthiness_data_missing" };
  }

  const rowId = `cred_${randomUUID()}`;

  db.insert(credentials)
    .values({
      id: rowId,
      userId,
      cardId: null,
      credentialTypeId: CREDITWORTHINESS_CREDENTIAL_TYPE_ID,
      credentialId: null,
      foundryTxId: null,
      state: "offered",
      issuedAt: null,
      createdAt: now,
    })
    .run();

  try {
    const offer = await client.createIssuanceOffer({
      credential_type_id: CREDITWORTHINESS_CREDENTIAL_TYPE_ID,
      claims: { ...claims },
    });
    // FoundryClient rejects only a non-2xx or non-JSON reply; the response
    // type is an unchecked cast, so a 2xx can still lack the link.
    if (typeof offer.credential_offer_uri !== "string") {
      throw new Error("foundry answered without credential_offer_uri");
    }

    db.update(credentials)
      .set({ foundryTxId: offer.transaction_id })
      .where(eq(credentials.id, rowId))
      .run();

    return {
      ok: true,
      sessionId: rowId,
      offerUri: offer.credential_offer_uri,
      dcApiOffer: offer.dc_api_offer,
    };
  } catch {
    db.update(credentials)
      .set({ state: "failed" })
      .where(eq(credentials.id, rowId))
      .run();
    return { ok: false, reason: "foundry_unavailable" };
  }
}

/**
 * The HTTP answer for a `startCreditworthinessIssuance` result, so the route is
 * wiring only and the contract is under test.
 *
 * @returns 200 with `{ sessionId, offerUri, dcApiOffer }`; 409
 *   `{ error: "creditworthiness_data_missing" }`; 502
 *   `{ error: "foundry_unavailable" }`.
 */
export function creditworthinessIssuanceHttp(
  result: StartCreditworthinessIssuanceResult,
): { status: 200 | 409 | 502; body: Record<string, unknown> } {
  if (!result.ok) {
    return {
      status: result.reason === "creditworthiness_data_missing" ? 409 : 502,
      body: { error: result.reason },
    };
  }
  return {
    status: 200,
    body: {
      sessionId: result.sessionId,
      offerUri: result.offerUri,
      dcApiOffer: result.dcApiOffer,
    },
  };
}
