import type { PollOutcome } from "@demo/ui";
import type { CheckStatus } from "./creditworthiness-verdict.js";
import { isDcApiTransport, selectTransport, type DcApiForm, type PresentationTransport } from "./transport.js";

/**
 * Chooses the transport for a check the applicant has just started.
 *
 * The DC API is asked for only on a touch device, where the wallet opens on the
 * same device. On a desktop the browser would hand a DC API request to a phone
 * through its own cross-device flow, which failed with a real wallet (root
 * AGENTS.md, Known-unverifiable), so the desktop gets the QR code that s-you
 * scans directly.
 *
 * @param dcSupported the `useDcApiSupport` result; null while detection has not
 *   resolved, which counts as unsupported.
 * @param isTouch whether the primary pointer is coarse.
 * @param form the DC API wire form from `?dcapi=`; ignored for `request_uri`.
 * @returns `dc_api_signed` (or `dc_api` for the unsigned form) only when the
 *   DC API is supported AND the device is touch; `request_uri` otherwise.
 */
export function selectStartTransport(
  dcSupported: boolean | null,
  isTouch: boolean,
  form: DcApiForm,
): PresentationTransport {
  return selectTransport(dcSupported === true && isTouch, form);
}

/**
 * Chooses the transport for "Erneut versuchen".
 *
 * @param lastRequested the transport the previous start asked for, or null if
 *   none was started.
 * @param startFailed whether creating that session failed at the server.
 * @param dcSupported see `selectStartTransport`.
 * @param isTouch see `selectStartTransport`.
 * @param form see `selectStartTransport`.
 * @returns `request_uri` when a DC API start just failed, so the applicant
 *   reaches the QR code instead of looping on the same failure; otherwise the
 *   device-based choice of `selectStartTransport`, which also covers a retry
 *   after a failed wallet step or a failed or expired check.
 */
export function selectRetryTransport(
  lastRequested: PresentationTransport | null,
  startFailed: boolean,
  dcSupported: boolean | null,
  isTouch: boolean,
  form: DcApiForm,
): PresentationTransport {
  if (startFailed && lastRequested !== null && isDcApiTransport(lastRequested)) return "request_uri";
  return selectStartTransport(dcSupported, isTouch, form);
}

/**
 * What the check panel offers the applicant for starting the wallet step.
 * `preparing` = no session yet; `dc-api` = same-device wallet button;
 * `recovery` = the DC API wallet failed, offer a fresh QR session;
 * `deep-link` = wallet link with a QR beneath it (touch); `qr` = QR only.
 */
export type CheckAffordance = "preparing" | "dc-api" | "recovery" | "deep-link" | "qr";

/** The part of a started check session the affordance depends on. */
export interface PanelSessionLike {
  /** Transport foundry served; DC API forms are recognised via `isDcApiTransport`. */
  transport: string;
  /** `openid4vp://` URI; null for DC API sessions, which have none. */
  openid4vpUri: string | null;
}

/**
 * Chooses the affordance for the current session.
 *
 * @param session the started session, or null while none exists.
 * @param dcError the DC API failure kind, or null. It is deliberately never
 *   cleared when the recovery session arrives: a `request_uri` session ignores
 *   it, and clearing it would route back to the wallet button that just failed.
 * @param isTouch whether the primary pointer is coarse; decides link vs. QR only.
 * @returns `preparing` for a null session; for a DC API session `dc-api`, or
 *   `recovery` once `dcError` is set; for a `request_uri` session `deep-link`
 *   on touch and `qr` otherwise.
 */
export function selectCheckAffordance(
  session: PanelSessionLike | null,
  dcError: string | null,
  isTouch: boolean,
): CheckAffordance {
  if (session === null) return "preparing";
  if (isDcApiTransport(session.transport)) return dcError === null ? "dc-api" : "recovery";
  return isTouch ? "deep-link" : "qr";
}

/**
 * Whether the panel polls the current session.
 *
 * @param session the started session, or null while none exists.
 * @param dcError the DC API failure kind, or null.
 * @returns false without a session, and false for a DC API session whose
 *   wallet step failed: foundry may already record that session as failed
 *   (e.g. after refusing a relayed answer), and polling it would replace the
 *   "QR-Code anzeigen" recovery with the failed panel. True otherwise,
 *   including a `request_uri` recovery session while `dcError` stays set.
 */
export function pollsSession(session: PanelSessionLike | null, dcError: string | null): boolean {
  return session !== null && !(dcError !== null && isDcApiTransport(session.transport));
}

/** True when the same-device "Wallet öffnen" button is shown. */
export const showsDcButton = (a: CheckAffordance): boolean => a === "dc-api";

/** True when the "QR-Code anzeigen" recovery button is shown. */
export const showsQrRecovery = (a: CheckAffordance): boolean => a === "recovery";

/** True when the "In Wallet öffnen" link is shown; always together with a QR. */
export const showsWalletLink = (a: CheckAffordance): boolean => a === "deep-link";

/**
 * True when a QR code is drawn. Only `request_uri` sessions have a URI to
 * encode, so this is false for `preparing`, `dc-api` and `recovery`; it is
 * also true for `deep-link` because the link is never offered alone.
 */
export const showsQr = (a: CheckAffordance): boolean => a === "qr" || a === "deep-link";

/**
 * Whether polling can stop.
 *
 * @param status the check status as polled.
 * @returns true for `verified` and `failed`.
 */
export function isCheckTerminal(status: CheckStatus): boolean {
  return status.state === "verified" || status.state === "failed";
}

/** The panel's overall result: still waiting, or one of the two final faces. */
export type CheckOutcome = "waiting" | "verified" | "failed";

/**
 * Reduces start, status and poll results to the panel's face.
 *
 * @param status the latest polled status, or null before the first one.
 * @param poll the poll loop's outcome, or null while it runs.
 * @param startFailed whether creating the session failed.
 * @returns `failed` if the start failed (outranks everything); else `verified`
 *   or `failed` per the status state, which outranks the poll outcome so a
 *   late timeout cannot undo a verdict; else `failed` on poll `timeout` or
 *   `failed`; otherwise `waiting`.
 */
export function selectCheckOutcome(
  status: CheckStatus | null,
  poll: PollOutcome<unknown> | null,
  startFailed: boolean,
): CheckOutcome {
  if (startFailed) return "failed";
  if (status?.state === "verified") return "verified";
  if (status?.state === "failed") return "failed";
  if (poll?.status === "timeout" || poll?.status === "failed") return "failed";
  return "waiting";
}

/**
 * The panel's face: the start button, the running check, or a final face.
 * `idle` = nothing requested yet; `running` = a check was started and has no
 * outcome yet (preparing, QR, wallet button or waiting).
 */
export type CheckPhase = "idle" | "running" | "verified" | "failed";

/**
 * Reduces whether the applicant has started the check and its outcome to the
 * panel's face.
 *
 * @param started whether the start button was pressed for the current check;
 *   "Erneut versuchen" starts the next check directly, so it stays true.
 * @param outcome the result of `selectCheckOutcome`.
 * @returns `verified` or `failed` whenever the outcome says so, even if
 *   `started` is false, so a decided outcome is never hidden behind the start
 *   button; otherwise `running` once started and `idle` before.
 */
export function selectCheckPhase(started: boolean, outcome: CheckOutcome): CheckPhase {
  if (outcome !== "waiting") return outcome;
  return started ? "running" : "idle";
}
