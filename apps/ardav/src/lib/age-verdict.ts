import { ageClaimName, AV_SDJWT_QUERY_ID, type RequiredAge } from "./age-query.js";

/** Why an age check failed. */
export type AgeCheckFailureReason =
  | "not_verified"
  | "age_not_confirmed"
  | "expired"
  | "foundry_unavailable";

/** The state of one age check as the browser sees it. */
export type AgeCheckStatus =
  | { state: "pending" }
  | { state: "verified" }
  | { state: "failed"; failureReason: AgeCheckFailureReason };

function asRecord(value: unknown): Record<string, unknown> | null {
  return typeof value === "object" && value !== null && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}

function failed(failureReason: AgeCheckFailureReason): AgeCheckStatus {
  return { state: "failed", failureReason };
}

/**
 * Reads foundry's verification transaction into an age-check status.
 *
 * The transaction is untrusted JSON and is parsed defensively. "Verified"
 * requires foundry's own verdict AND the `av_sdjwt` credential's flat age claim
 * being exactly `true`; a string, a nested claim, another query id or the wrong
 * age all fail with `age_not_confirmed`.
 *
 * @param transaction the transaction as returned by foundry; any value
 * @param age the age the check was started for
 * @returns pending for "pending" or an unrecognised state (the store's expiry
 *   is the backstop); failed with `not_verified` for an unreadable, failed or
 *   unverified transaction; failed with `age_not_confirmed` when the claim is
 *   not proven; verified otherwise
 */
export function ageVerdict(transaction: unknown, age: RequiredAge): AgeCheckStatus {
  const tx = asRecord(transaction);
  if (!tx || typeof tx.state !== "string") return failed("not_verified");
  if (tx.state === "failed") return failed("not_verified");
  if (tx.state !== "verified") return { state: "pending" };

  const result = asRecord(tx.result);
  if (!result || result.verified !== true) return failed("not_verified");

  const credentials = Array.isArray(result.credentials) ? result.credentials : [];
  const answer = credentials
    .map(asRecord)
    .find((c) => c?.query_id === AV_SDJWT_QUERY_ID);
  const claims = asRecord(answer?.claims);
  if (claims?.[ageClaimName(age)] !== true) return failed("age_not_confirmed");
  return { state: "verified" };
}
