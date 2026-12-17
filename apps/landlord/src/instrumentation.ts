/**
 * Forces env validation at server boot rather than on the first route that
 * imports `env.ts`. The reasoning, including why a bare throw is not enough, is
 * in the merchant's `instrumentation.ts`.
 */
export async function register() {
  if (process.env.NEXT_RUNTIME === "edge") return;

  try {
    await import("./env.js");
  } catch (error) {
    console.error(
      "[landlord] Fatal: invalid environment configuration — refusing to serve requests.",
      error,
    );
    process.exit(1);
  }
}
