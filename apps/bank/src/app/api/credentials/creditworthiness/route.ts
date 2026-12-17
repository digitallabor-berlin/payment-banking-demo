import { NextResponse } from "next/server";
import { getDb } from "@/db/index.js";
import { withSession } from "@/lib/api.js";
import {
  creditworthinessIssuanceHttp,
  startCreditworthinessIssuance,
} from "@/lib/creditworthiness-issuance.js";
import { getFoundry } from "@/lib/foundry.js";

export const dynamic = "force-dynamic";

/**
 * Starts a creditworthiness proof issuance.
 *
 * Deliberately has NO body parser, for the reason the authenticator route has
 * none: the credential is offered in one format for the EUDI Wallet alone, so
 * there is nothing for a caller to choose and a parser would only add a 400
 * branch no caller can reach.
 *
 * The answer comes from `creditworthinessIssuanceHttp`, so this file is wiring
 * only: 200 `{ sessionId, offerUri, dcApiOffer }`, 409
 * `creditworthiness_data_missing`, 502 `foundry_unavailable`, and 401 from
 * `withSession`. The status poll is the shared
 * `GET /api/credentials/[id]/status`.
 */
export const POST = withSession(async (session) => {
  const result = await startCreditworthinessIssuance(
    getDb(),
    getFoundry(),
    session.userId,
  );
  const { body, status } = creditworthinessIssuanceHttp(result);
  return NextResponse.json(body, { status });
});
