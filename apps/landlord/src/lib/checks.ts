import type { FoundryClient } from "@demo/foundry-client";
import {
  CHECK_PENDING_MS,
  type CheckStore,
} from "./check-store.js";
import { buildCreditworthinessQuery } from "./creditworthiness-query.js";
import { creditworthinessVerdict, type CheckStatus } from "./creditworthiness-verdict.js";
import {
  isDcApiTransport,
  resolveDcApiProtocol,
  type PresentationTransport,
} from "./transport.js";

/** What the browser needs to present a freshly opened creditworthiness check to a wallet. */
export interface CheckStart {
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

/** Outcome of {@link startCheck}. */
export type StartCheckResult =
  | { ok: true; start: CheckStart }
  | { ok: false; reason: "foundry_unavailable" };

/** Outcome of {@link relayCheckResponse}. */
export type RelayCheckResult =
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
): CheckStart {
  return { id, transport, openid4vpUri, dcApiRequest, dcApiProtocol };
}

/**
 * Opens a creditworthiness verification request at foundry and remembers it.
 *
 * The DC API counts as served only when foundry returned both an inline request
 * object and a protocol; otherwise the check is recorded and returned as
 * `request_uri`, because offering a DC API button the browser cannot invoke
 * while hiding the QR that would work is worse than the downgrade.
 *
 * @param foundry client for foundry's admin API
 * @param store where the session is kept
 * @param requested the transport the browser asked for
 * @param now current time in epoch milliseconds, recorded as the session's start
 * @returns the start data, or `foundry_unavailable` when foundry fails, throws,
 *   or answers with no usable URI; nothing is stored in that case
 */
export async function startCheck(
  foundry: FoundryClient,
  store: CheckStore,
  requested: PresentationTransport,
  now: number,
): Promise<StartCheckResult> {
  let res;
  try {
    res = await foundry.createVerificationRequest({
      transport: requested,
      dcql_query: buildCreditworthinessQuery(),
    });
  } catch {
    return { ok: false, reason: "foundry_unavailable" };
  }

  const protocol = resolveDcApiProtocol(requested, res.protocol);
  const dcApiRequest = res.dc_api_request ?? null;
  const dcApiServed =
    isDcApiTransport(requested) && dcApiRequest !== null && protocol !== null;

  let start: CheckStart;
  if (dcApiServed) {
    start = toStart(res.verification_id, requested, null, dcApiRequest, protocol);
  } else {
    if (!res.openid4vp_uri) return { ok: false, reason: "foundry_unavailable" };
    start = toStart(res.verification_id, "request_uri", res.openid4vp_uri, null, null);
  }

  store.put({
    id: start.id,
    transport: start.transport,
    createdAt: now,
    verdict: null,
  });
  return { ok: true, start };
}

/** Outcome of {@link refreshCheck}. */
export type RefreshCheckResult =
  | { ok: true; status: CheckStatus }
  | { ok: false; reason: "not_found" | "foundry_unavailable" };

/**
 * Brings one creditworthiness check up to date.
 *
 * A cached terminal verdict is returned without contacting foundry, so a late
 * poll still reads the answer. Otherwise foundry is asked first, so an answer
 * that arrived just before the deadline is not reported as `expired`; only a
 * check that foundry still calls pending, or cannot be asked about, past
 * `CHECK_PENDING_MS` becomes `expired`. A foundry failure inside the window
 * leaves the check pending and uncached: one transient error must not end it.
 *
 * @param foundry client for foundry's admin API
 * @param store where the session is kept
 * @param id the verification id
 * @param now current time in epoch milliseconds
 * @returns the status; `not_found` when the id is unknown or past retention;
 *   `foundry_unavailable` when foundry threw and the deadline has not passed
 */
export async function refreshCheck(
  foundry: FoundryClient,
  store: CheckStore,
  id: string,
  now: number,
): Promise<RefreshCheckResult> {
  const session = store.get(id, now);
  if (!session) return { ok: false, reason: "not_found" };
  if (session.verdict) return { ok: true, status: session.verdict };

  const pastDeadline = now - session.createdAt > CHECK_PENDING_MS;
  const expired: CheckStatus = { state: "failed", failureReason: "expired" };

  let verdict: CheckStatus;
  try {
    const transaction = await foundry.getVerificationStatus(id);
    verdict = creditworthinessVerdict(transaction);
  } catch {
    if (!pastDeadline) return { ok: false, reason: "foundry_unavailable" };
    store.settle(id, expired);
    return { ok: true, status: expired };
  }

  if (verdict.state === "pending" && pastDeadline) verdict = expired;
  store.settle(id, verdict);
  return { ok: true, status: verdict };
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
export async function relayCheckResponse(
  foundry: FoundryClient,
  store: CheckStore,
  id: string,
  response: string,
  now: number,
): Promise<RelayCheckResult> {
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
