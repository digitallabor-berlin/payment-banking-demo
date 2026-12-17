import { NextResponse } from "next/server";
import { z } from "zod";
import { getAgeCheckStore } from "@/lib/age-check-store.js";
import { startAgeCheck } from "@/lib/age-checks.js";
import { parseRequiredAge } from "@/lib/age-query.js";
import { getFoundry } from "@/lib/foundry.js";

export const dynamic = "force-dynamic";

const transportSchema = z.enum(["request_uri", "dc_api", "dc_api_signed"]);

/**
 * `POST /api/age-checks`, body `{ requiredAge: 16 | 18, transport }`.
 *
 * 201 with the `AgeCheckStart`; 400 `invalid_request` for an unreadable body
 * or unknown transport; 400 `invalid_required_age` for any age but 16 or 18;
 * 502 `foundry_unavailable` when foundry cannot open the request.
 */
export async function POST(request: Request) {
  const raw = await request.json().catch(() => null);
  const body = typeof raw === "object" && raw !== null ? (raw as Record<string, unknown>) : null;
  const transport = transportSchema.safeParse(body?.transport);
  if (!body || !transport.success) {
    return NextResponse.json({ error: "invalid_request" }, { status: 400 });
  }
  const requiredAge = parseRequiredAge(body.requiredAge);
  if (requiredAge === null) {
    return NextResponse.json({ error: "invalid_required_age" }, { status: 400 });
  }

  const result = await startAgeCheck(
    getFoundry(),
    getAgeCheckStore(),
    requiredAge,
    transport.data,
    Date.now(),
  );
  if (!result.ok) {
    return NextResponse.json({ error: result.reason }, { status: 502 });
  }
  return NextResponse.json(result.start, { status: 201 });
}
