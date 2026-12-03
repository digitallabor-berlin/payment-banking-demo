import { ArdApp } from "@/components/ArdApp.js";
import { DC_API_FORM_PARAM, parseDcApiForm } from "@/lib/transport.js";

// `?dcapi=` is read here rather than with useSearchParams so no client component
// needs a Suspense boundary and the drawer knows the DC API form before it opens.
export const dynamic = "force-dynamic";

/**
 * The single page: renders the client-side screen state machine.
 *
 * @param searchParams the request's query; only `dcapi` is read; the first
 *   value counts when it is repeated, and only `unsigned` opts out of the
 *   signed DC API request.
 */
export default async function Home({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const raw = (await searchParams)[DC_API_FORM_PARAM];
  const dcApiForm = parseDcApiForm(Array.isArray(raw) ? raw[0] : raw);
  return <ArdApp dcApiForm={dcApiForm} />;
}
