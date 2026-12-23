import { randomUUID } from "node:crypto";
import { eq } from "drizzle-orm";
import type { FoundryClient } from "@demo/foundry-client";
import type { Db } from "../db/index.js";
import { credentials, users, type User } from "../db/schema.js";
import {
  PID_CREDENTIAL_TYPE_ID,
  type IdentityCredentialTypeId,
} from "./credential-types.js";

export type StartIdentityIssuanceResult =
  | {
      ok: true;
      sessionId: string;
      offerUri: string;
      dcApiOffer: unknown;
      claims: Record<string, unknown>;
    }
  | { ok: false; reason: "identity_data_missing" | "foundry_unavailable" };

/**
 * Whether an identity column holds a usable value: not NULL, and not empty or
 * whitespace-only. foundry accepts any claim whose key is present, so this is
 * the only check standing between a blank column and an issued credential.
 */
function isFilled(value: string | null): value is string {
  return value !== null && value.trim() !== "";
}

/**
 * The `address` claim shared by the PID and the Bank-ID.
 *
 * @param user A `users` row; only the four address columns are read.
 * @returns `{ street_address, postal_code, locality, country }` with the values
 *   passed through verbatim, or `null` when any of them is NULL, empty or
 *   whitespace-only.
 */
function addressClaim(user: User): Record<string, string> | null {
  const { streetAddress, postalCode, locality, country } = user;
  if (
    !isFilled(streetAddress) ||
    !isFilled(postalCode) ||
    !isFilled(locality) ||
    !isFilled(country)
  ) {
    return null;
  }
  return {
    street_address: streetAddress,
    postal_code: postalCode,
    locality,
    country,
  };
}

/**
 * The PID claims for a customer, in the shape foundry's `pid` type declares:
 * `given_name`, `family_name`, `birthdate`, `place_of_birth.locality`,
 * `address.{street_address, postal_code, locality, country}` and
 * `nationalities` (an array built from the one stored nationality).
 *
 * @param user A `users` row. The address is optional in a PID: when any part
 *   of it is missing, the whole `address` claim is left out.
 * @returns The claims object, or `null` when any other column is NULL,
 *   empty or whitespace-only. Values are passed through verbatim (not trimmed),
 *   so non-ASCII characters reach foundry as UTF-8 rather than transliterated.
 */
export function pidClaims(user: User): Record<string, unknown> | null {
  const { givenName, familyName, birthdate, placeOfBirth, nationality } = user;
  if (
    !isFilled(givenName) ||
    !isFilled(familyName) ||
    !isFilled(birthdate) ||
    !isFilled(placeOfBirth) ||
    !isFilled(nationality)
  ) {
    return null;
  }
  const address = addressClaim(user);
  return {
    given_name: givenName,
    family_name: familyName,
    birthdate,
    place_of_birth: { locality: placeOfBirth },
    ...(address && { address }),
    nationalities: [nationality],
  };
}

/**
 * The Bank-ID claims for a customer, in the shape foundry's `bank-id` type
 * declares: `given_name`, `family_name`, `birthdate`,
 * `address.{street_address, postal_code, locality, country}` and
 * `nationalities`.
 *
 * @param user A `users` row. Only the columns listed above are read; the place
 *   of birth may be missing.
 * @returns The claims object, or `null` when any column the Bank-ID needs is
 *   NULL, empty or whitespace-only. Values are passed through verbatim.
 */
export function bankIdClaims(user: User): Record<string, unknown> | null {
  const { givenName, familyName, birthdate, nationality } = user;
  const address = addressClaim(user);
  if (
    !isFilled(givenName) ||
    !isFilled(familyName) ||
    !isFilled(birthdate) ||
    address === null ||
    !isFilled(nationality)
  ) {
    return null;
  }
  return {
    given_name: givenName,
    family_name: familyName,
    birthdate,
    address,
    nationalities: [nationality],
  };
}

/**
 * Offers the customer a PID or a Bank-ID built from the identity stored on
 * their `users` row, with a pre-authorized code.
 *
 * A deliberate sibling of `startAvIssuance`, following it line for line: no
 * card, no join key, the row written BEFORE foundry is called so an outage — or
 * a foundry that does not know the type yet — leaves a visible `failed` row.
 * What differs is that the claims come from the customer, so they can be
 * missing, and that they are returned: the app shows its preview from exactly
 * the object sent to foundry.
 *
 * The missing-data check runs before the row is written. A customer without an
 * identity is a refusal, not an issuance attempt, and a `failed` row would
 * claim foundry was asked.
 *
 * Sends NO `offer_display` and NO `credential_response_display`: foundry
 * rejects both for any vct but the DPC's (`create_offer.rs`), so the wallet's
 * rendering comes from foundry's static `display:` config.
 *
 * @param userId The signed-in customer. An id with no `users` row is treated
 *   like a customer without identity data.
 * @param credentialTypeId Which of the two identity credentials to offer.
 * @param now Creation time written to the row, in epoch milliseconds.
 * @returns `ok: true` with the `credentials` row id as `sessionId` (pollable
 *   through `GET /api/credentials/{id}/status`), the offer URI, the DC API
 *   rendering of the same offer and the claims sent; otherwise
 *   `identity_data_missing` (no row written, foundry not called) or
 *   `foundry_unavailable` (row marked `failed`), which includes a 2xx reply
 *   carrying no `credential_offer_uri`.
 */
export async function startIdentityIssuance(
  db: Db,
  client: FoundryClient,
  userId: string,
  credentialTypeId: IdentityCredentialTypeId,
  now: number = Date.now(),
): Promise<StartIdentityIssuanceResult> {
  const user = db.select().from(users).where(eq(users.id, userId)).get();
  const claims = !user
    ? null
    : credentialTypeId === PID_CREDENTIAL_TYPE_ID
      ? pidClaims(user)
      : bankIdClaims(user);
  if (claims === null) {
    return { ok: false, reason: "identity_data_missing" };
  }

  const rowId = `cred_${randomUUID()}`;

  db.insert(credentials)
    .values({
      id: rowId,
      userId,
      cardId: null,
      credentialTypeId,
      credentialId: null,
      foundryTxId: null,
      state: "offered",
      issuedAt: null,
      createdAt: now,
    })
    .run();

  try {
    const offer = await client.createIssuanceOffer({
      credential_type_id: credentialTypeId,
      claims,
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
      claims,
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
 * Which identification a PID request claims to rest on, read from its JSON
 * body `{"source": "eid"}`.
 *
 * `"eid"` (the s-you app's simulated eID scan) is the only source accepted
 * today. `"in_person"` is reserved for in-person identification and refused
 * like any other value, as are a missing `source`, a body that is not a JSON
 * object, and an empty or unreadable body — a PID must never be issued on an
 * identification nobody named. The decision lives here rather than in the
 * route because route files carry no tests in this app.
 *
 * @param request The incoming request; its body is consumed.
 * @returns `"eid"` when the body names that source, otherwise `"unsupported"`.
 *   Never throws.
 */
export async function parsePidSource(
  request: Request,
): Promise<"eid" | "unsupported"> {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return "unsupported";
  }
  const source =
    body && typeof body === "object" && !Array.isArray(body)
      ? (body as Record<string, unknown>).source
      : undefined;
  return source === "eid" ? "eid" : "unsupported";
}

/**
 * The HTTP answer for a `startIdentityIssuance` result, shared by the PID and
 * the Bank-ID routes so the two cannot map a reason to different statuses.
 *
 * @returns 200 with `{ sessionId, offerUri, dcApiOffer, claims }`; 409
 *   `{ error: "identity_data_missing" }`; 502 `{ error: "foundry_unavailable" }`.
 */
export function identityIssuanceHttp(result: StartIdentityIssuanceResult): {
  status: 200 | 409 | 502;
  body: Record<string, unknown>;
} {
  if (!result.ok) {
    return {
      status: result.reason === "identity_data_missing" ? 409 : 502,
      body: { error: result.reason },
    };
  }
  return {
    status: 200,
    body: {
      sessionId: result.sessionId,
      offerUri: result.offerUri,
      dcApiOffer: result.dcApiOffer,
      claims: result.claims,
    },
  };
}
