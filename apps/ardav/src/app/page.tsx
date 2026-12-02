import { ArdApp } from "@/components/ArdApp.js";
import { env } from "@/env.js";

// Read at request time so a deployment's AGE_VERIFICATION_REQUEST_URL is not frozen in at build.
export const dynamic = "force-dynamic";

export default function Home() {
  return <ArdApp ageVerificationUrl={env.AGE_VERIFICATION_REQUEST_URL} />;
}
