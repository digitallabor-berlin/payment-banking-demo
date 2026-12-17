import { CREDITWORTHINESS_QUERY_ID, REQUIRED_CLAIMS } from "./creditworthiness-query.js";

/** Why a creditworthiness check failed. */
export type CheckFailureReason =
  | "not_verified"
  | "not_confirmed"
  | "expired"
  | "foundry_unavailable";

/** The state of one creditworthiness check as the browser sees it. */
export type CheckStatus =
  | { state: "pending" }
  | { state: "verified" }
  | { state: "failed"; failureReason: CheckFailureReason };

function asRecord(value: unknown): Record<string, unknown> | null {
  return typeof value === "object" && value !== null && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}

function failed(failureReason: CheckFailureReason): CheckStatus {
  return { state: "failed", failureReason };
}

/**
 * Reads foundry's verification transaction into a creditworthiness status.
 *
 * The transaction is untrusted JSON and is parsed defensively. "Verified"
 * requires foundry's own verdict AND the `creditworthiness` credential's flat
 * claims each being exactly `true`; a string, a nested claim or another query
 * id fails with `not_confirmed`.
 *
 * @param transaction the transaction as returned by foundry; any value
 * @returns pending for "pending" or an unrecognised state (the store's expiry
 *   is the backstop); failed with `not_verified` for an unreadable, failed or
 *   unverified transaction; failed with `not_confirmed` when a claim is not
 *   proven; verified otherwise
 */
export function creditworthinessVerdict(transaction: unknown): CheckStatus {
  const tx = asRecord(transaction);
  if (!tx || typeof tx.state !== "string") return failed("not_verified");
  if (tx.state === "failed") return failed("not_verified");
  if (tx.state !== "verified") return { state: "pending" };

  const result = asRecord(tx.result);
  if (!result || result.verified !== true) return failed("not_verified");

  const credentials = Array.isArray(result.credentials) ? result.credentials : [];
  const answer = credentials
    .map(asRecord)
    .find((c) => c?.query_id === CREDITWORTHINESS_QUERY_ID);
  const claims = asRecord(answer?.claims);
  if (!REQUIRED_CLAIMS.every((c) => claims?.[c] === true)) return failed("not_confirmed");
  return { state: "verified" };
}
