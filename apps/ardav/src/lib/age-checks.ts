import type { FoundryClient } from "@demo/foundry-client";
import {
  AGE_CHECK_PENDING_MS,
  type AgeCheckStore,
} from "./age-check-store.js";
import { buildAgeQuery, type RequiredAge } from "./age-query.js";
import { ageVerdict, type AgeCheckStatus } from "./age-verdict.js";
import {
  isDcApiTransport,
  resolveDcApiProtocol,
  type PresentationTransport,
} from "./transport.js";

/** What the browser needs to present a freshly opened age check to a wallet. */
export interface AgeCheckStart {
  /** foundry's verification id; the handle for polling and relaying. */
  id: string;
  /** The transport foundry actually served, which may differ from the one requested. */
  transport: PresentationTransport;
  /** The `openid4vp://` link for a QR or deep link; null for a DC API session. */
  openid4vpUri: string | null;
  /** The inline request object to pass to the DC API; null for `request_uri`. */
  dcApiRequest: unknown;
  /** The DC API protocol identifier to pair with `dcApiRequest`; null for `request_uri`. */
  dcApiProtocol: string | null;
}

/** Outcome of {@link startAgeCheck}. */
export type StartAgeCheckResult =
  | { ok: true; start: AgeCheckStart }
  | { ok: false; reason: "foundry_unavailable" };

/** Outcome of {@link relayAgeCheckResponse}. */
export type RelayAgeCheckResult =
  | { ok: true }
  | { ok: false; reason: "not_found" | "not_dc_api" | "foundry_unavailable" };

/**
 * The annotation is the guard against a dropped member: leaving one out of this
 * literal is a compile error, which an inline object in the caller would not be.
 */
function toStart(
  id: string,
  transport: PresentationTransport,
  openid4vpUri: string | null,
  dcApiRequest: unknown,
  dcApiProtocol: string | null,
): AgeCheckStart {
  return { id, transport, openid4vpUri, dcApiRequest, dcApiProtocol };
}

/**
 * Opens a verification request at foundry for one age and remembers it.
 *
 * The DC API counts as served only when foundry returned both an inline request
 * object and a protocol; otherwise the check is recorded and returned as
 * `request_uri`, because offering a DC API button the browser cannot invoke
 * while hiding the QR that would work is worse than the downgrade.
 *
 * @param foundry client for foundry's admin API
 * @param store where the session is kept
 * @param requiredAge the age to prove, 16 or 18
 * @param requested the transport the browser asked for
 * @param now current time in epoch milliseconds, recorded as the session's start
 * @returns the start data, or `foundry_unavailable` when foundry fails, throws,
 *   or answers with no usable URI; nothing is stored in that case
 */
export async function startAgeCheck(
  foundry: FoundryClient,
  store: AgeCheckStore,
  requiredAge: RequiredAge,
  requested: PresentationTransport,
  now: number,
): Promise<StartAgeCheckResult> {
  let res;
  try {
    res = await foundry.createVerificationRequest({
      transport: requested,
      dcql_query: buildAgeQuery(requiredAge),
    });
  } catch {
    return { ok: false, reason: "foundry_unavailable" };
  }

  const protocol = resolveDcApiProtocol(requested, res.protocol);
  const dcApiRequest = res.dc_api_request ?? null;
  const dcApiServed =
    isDcApiTransport(requested) && dcApiRequest !== null && protocol !== null;

  let start: AgeCheckStart;
  if (dcApiServed) {
    start = toStart(res.verification_id, requested, null, dcApiRequest, protocol);
  } else {
    if (!res.openid4vp_uri) return { ok: false, reason: "foundry_unavailable" };
    start = toStart(res.verification_id, "request_uri", res.openid4vp_uri, null, null);
  }

  store.put({
    id: start.id,
    requiredAge,
    transport: start.transport,
    createdAt: now,
    verdict: null,
  });
  return { ok: true, start };
}

/**
 * Brings one age check up to date.
 *
 * A cached terminal verdict is returned without contacting foundry, so a late
 * poll still reads the answer. A check pending past `AGE_CHECK_PENDING_MS`
 * becomes `expired` without asking foundry. A foundry failure leaves the check
 * pending and uncached: one transient error must not end it.
 *
 * @param foundry client for foundry's admin API
 * @param store where the session is kept
 * @param id the verification id
 * @param now current time in epoch milliseconds
 * @returns the status, or null when the id is unknown or past retention
 */
export async function refreshAgeCheck(
  foundry: FoundryClient,
  store: AgeCheckStore,
  id: string,
  now: number,
): Promise<AgeCheckStatus | null> {
  const session = store.get(id, now);
  if (!session) return null;
  if (session.verdict) return session.verdict;

  if (now - session.createdAt > AGE_CHECK_PENDING_MS) {
    const expired: AgeCheckStatus = { state: "failed", failureReason: "expired" };
    store.settle(id, expired);
    return expired;
  }

  let verdict: AgeCheckStatus;
  try {
    const transaction = await foundry.getVerificationStatus(id);
    verdict = ageVerdict(transaction, session.requiredAge);
  } catch {
    return { state: "pending" };
  }
  store.settle(id, verdict);
  return verdict;
}

/**
 * Forwards the wallet's DC API answer to foundry, which only accepts it over
 * the admin API the browser must never reach. The verdict is not returned here;
 * it arrives through the poll.
 *
 * @param foundry client for foundry's admin API
 * @param store where the session is kept
 * @param id the verification id
 * @param response the wallet's encrypted response, passed through untouched
 * @param now current time in epoch milliseconds
 * @returns ok; `not_found` for an unknown id; `not_dc_api` for a `request_uri`
 *   session; `foundry_unavailable` when foundry refuses (e.g. an origin mismatch)
 *   or cannot be reached
 */
export async function relayAgeCheckResponse(
  foundry: FoundryClient,
  store: AgeCheckStore,
  id: string,
  response: string,
  now: number,
): Promise<RelayAgeCheckResult> {
  const session = store.get(id, now);
  if (!session) return { ok: false, reason: "not_found" };
  if (!isDcApiTransport(session.transport)) return { ok: false, reason: "not_dc_api" };
  try {
    await foundry.submitDcApiResponse(id, response);
  } catch {
    return { ok: false, reason: "foundry_unavailable" };
  }
  return { ok: true };
}
