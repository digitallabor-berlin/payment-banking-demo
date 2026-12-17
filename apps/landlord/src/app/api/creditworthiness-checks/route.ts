import { NextResponse } from "next/server";
import { z } from "zod";
import { getCheckStore } from "@/lib/check-store.js";
import { startCheck } from "@/lib/checks.js";
import { getFoundry } from "@/lib/foundry.js";

export const dynamic = "force-dynamic";

const transportSchema = z.enum(["request_uri", "dc_api", "dc_api_signed"]);

/**
 * `POST /api/creditworthiness-checks`, body `{ transport }`.
 *
 * 201 with the `CheckStart`; 400 `invalid_request` for an unreadable body or
 * unknown transport; 502 `foundry_unavailable` when foundry cannot open the
 * request. Any other body member is ignored: what the landlord asks for is
 * fixed on the server and never taken from the browser.
 */
export async function POST(request: Request) {
  const raw = await request.json().catch(() => null);
  const body = typeof raw === "object" && raw !== null ? (raw as Record<string, unknown>) : null;
  const transport = transportSchema.safeParse(body?.transport);
  if (!transport.success) {
    return NextResponse.json({ error: "invalid_request" }, { status: 400 });
  }

  const result = await startCheck(getFoundry(), getCheckStore(), transport.data, Date.now());
  if (!result.ok) {
    return NextResponse.json({ error: result.reason }, { status: 502 });
  }
  return NextResponse.json(result.start, { status: 201 });
}
