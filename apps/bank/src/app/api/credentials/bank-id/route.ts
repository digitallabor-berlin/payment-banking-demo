import { NextResponse } from "next/server";
import { getDb } from "@/db/index.js";
import { withSession } from "@/lib/api.js";
import { BANK_ID_CREDENTIAL_TYPE_ID } from "@/lib/credential-types.js";
import { getFoundry } from "@/lib/foundry.js";
import {
  identityIssuanceHttp,
  startIdentityIssuance,
} from "@/lib/identity-issuance.js";

export const dynamic = "force-dynamic";

/**
 * Starts a Bank-ID issuance for the signed-in customer, from the identity
 * stored on their `users` row.
 *
 * Deliberately has NO body parser, like the authenticator route: there is one
 * format and no source to name, so any body is ignored and a parser would only
 * add a 400 no caller can reach.
 *
 * Responses: 200 `{ sessionId, offerUri, dcApiOffer, claims }`, 409
 * `identity_data_missing`, 502 `foundry_unavailable`, and 401
 * `unauthenticated` from `withSession`.
 */
export const POST = withSession(async (session) => {
  const { status, body } = identityIssuanceHttp(
    await startIdentityIssuance(
      getDb(),
      getFoundry(),
      session.userId,
      BANK_ID_CREDENTIAL_TYPE_ID,
    ),
  );
  return NextResponse.json(body, { status });
});
