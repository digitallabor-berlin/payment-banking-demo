import { NextResponse } from "next/server";
import { getAgeCheckStore } from "@/lib/age-check-store.js";
import { refreshAgeCheck } from "@/lib/age-checks.js";
import { getFoundry } from "@/lib/foundry.js";

export const dynamic = "force-dynamic";

/**
 * `GET /api/age-checks/{id}`: the poll.
 *
 * 200 with the `AgeCheckStatus` (`{ state }`, plus `failureReason` when
 * failed); 404 `not_found` for an unknown or expired id.
 */
export async function GET(_request: Request, context: { params: Promise<{ id: string }> }) {
  const { id } = await context.params;
  const status = await refreshAgeCheck(getFoundry(), getAgeCheckStore(), id, Date.now());
  if (!status) {
    return NextResponse.json({ error: "not_found" }, { status: 404 });
  }
  return NextResponse.json(status);
}
