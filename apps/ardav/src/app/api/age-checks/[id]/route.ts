import { NextResponse } from "next/server";
import { getAgeCheckStore } from "@/lib/age-check-store.js";
import { refreshAgeCheck } from "@/lib/age-checks.js";
import { getFoundry } from "@/lib/foundry.js";

export const dynamic = "force-dynamic";

/**
 * `GET /api/age-checks/{id}`: the poll.
 *
 * 200 with the `AgeCheckStatus` (`{ state }`, plus `failureReason` when
 * failed); 404 `not_found` for an unknown or expired id; 503
 * `foundry_unavailable` when foundry could not be asked, which the client's
 * consecutive-failure counter reads as a failed attempt. The check itself stays
 * pending.
 */
export async function GET(_request: Request, context: { params: Promise<{ id: string }> }) {
  const { id } = await context.params;
  const result = await refreshAgeCheck(getFoundry(), getAgeCheckStore(), id, Date.now());
  if (!result.ok) {
    return result.reason === "not_found"
      ? NextResponse.json({ error: "not_found" }, { status: 404 })
      : NextResponse.json({ error: "foundry_unavailable" }, { status: 503 });
  }
  return NextResponse.json(result.status);
}
