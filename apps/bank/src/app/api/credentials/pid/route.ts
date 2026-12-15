import { NextResponse } from "next/server";
import { getDb } from "@/db/index.js";
import { withSession } from "@/lib/api.js";
import { PID_CREDENTIAL_TYPE_ID } from "@/lib/credential-types.js";
import { getFoundry } from "@/lib/foundry.js";
import {
  identityIssuanceHttp,
  parsePidSource,
  startIdentityIssuance,
} from "@/lib/identity-issuance.js";

export const dynamic = "force-dynamic";

/**
 * Starts a PID issuance for the signed-in customer, from the identity stored
 * on their `users` row.
 *
 * Body `{"source":"eid"}`; anything else is 400 `unsupported_source` (see
 * `parsePidSource`). Responses: 200 `{ sessionId, offerUri, dcApiOffer,
 * claims }`, 409 `identity_data_missing`, 502 `foundry_unavailable`, and 401
 * `unauthenticated` from `withSession`. The status poll is
 * `GET /api/credentials/[id]/status`, shared with every other credential.
 */
export const POST = withSession(async (session, request) => {
  if ((await parsePidSource(request)) === "unsupported") {
    return NextResponse.json({ error: "unsupported_source" }, { status: 400 });
  }

  const { status, body } = identityIssuanceHttp(
    await startIdentityIssuance(
      getDb(),
      getFoundry(),
      session.userId,
      PID_CREDENTIAL_TYPE_ID,
    ),
  );
  return NextResponse.json(body, { status });
});
