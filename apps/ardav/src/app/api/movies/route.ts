import { NextResponse } from "next/server";
import { env } from "../../../env.js";
import { loadCatalogue } from "../../../lib/catalogue.js";

export const dynamic = "force-dynamic";

/** `GET /api/movies?search=<term>` — the live film catalogue; no `search` browses. */
export async function GET(request: Request) {
  const search = new URL(request.url).searchParams.get("search") ?? "";
  return NextResponse.json(await loadCatalogue(search, env.TMDB_API_KEY));
}
