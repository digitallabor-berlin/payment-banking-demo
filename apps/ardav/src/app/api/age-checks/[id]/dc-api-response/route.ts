import { NextResponse } from "next/server";
import { z } from "zod";
import { getAgeCheckStore } from "@/lib/age-check-store.js";
import { relayAgeCheckResponse } from "@/lib/age-checks.js";
import { getFoundry } from "@/lib/foundry.js";

export const dynamic = "force-dynamic";

const bodySchema = z.object({ response: z.string().min(1) });

/**
 * `POST /api/age-checks/{id}/dc-api-response`, body `{ response: string }`.
 *
 * 204 once foundry accepted the wallet's answer (the verdict arrives through
 * the poll); 400 `invalid_request`; 404 `not_found`; 409 `not_dc_api` for a
 * `request_uri` session; 502 `foundry_unavailable` when foundry refuses the
 * answer or cannot be reached.
 */
export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  const parsed = bodySchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: "invalid_request" }, { status: 400 });
  }

  const { id } = await context.params;
  const result = await relayAgeCheckResponse(
    getFoundry(),
    getAgeCheckStore(),
    id,
    parsed.data.response,
    Date.now(),
  );
  if (!result.ok) {
    const status =
      result.reason === "not_found" ? 404 : result.reason === "not_dc_api" ? 409 : 502;
    return NextResponse.json({ error: result.reason }, { status });
  }
  return new NextResponse(null, { status: 204 });
}
