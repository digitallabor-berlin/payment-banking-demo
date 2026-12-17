"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  invokeDcGet,
  prepareDcApiRequest,
  QrCanvas,
  useDcApiSupport,
  useIsTouch,
  useStatusPoll,
  type PollOutcome,
} from "@demo/ui";
import { CircleAlert, Loader2, ShieldCheck } from "lucide-react";
import {
  isCheckTerminal,
  pollsSession,
  selectCheckAffordance,
  selectCheckOutcome,
  selectCheckPhase,
  selectRetryTransport,
  selectStartTransport,
  showsDcButton,
  showsQr,
  showsQrRecovery,
  showsWalletLink,
} from "@/lib/check-panel-state.js";
import { CHECK_COPY, checkFailureMessage } from "@/lib/check-copy.js";
import type { CheckStart } from "@/lib/checks.js";
import type { CheckStatus } from "@/lib/creditworthiness-verdict.js";
import { presentationProtocolFor, type DcApiForm, type PresentationTransport } from "@/lib/transport.js";
import { DC_NOT_SUPPORTED, describeWalletError } from "@/lib/wallet-error.js";

const QR_DARK = "#0b3a46";

interface PollSnapshot {
  value: CheckStatus | null;
  outcome: PollOutcome<CheckStatus> | null;
}

/**
 * The inline creditworthiness check panel: asks the applicant's wallet for the
 * two confirmations through foundry.
 *
 * Nothing is requested on mount. The start button creates one check on the
 * landlord's server, with the transport chosen at that click: the DC API only
 * on a touch device that supports it, the QR transport otherwise. On the DC API
 * path the request object is then already in state when the wallet button is
 * pressed, so that second click reaches `invokeDcGet` without an `await`. The
 * panel polls the check; only a `verified` status from the server calls
 * `onVerified`, never the wallet merely answering. The browser sees only the
 * state and the failure reason, never what was confirmed. Which face and action
 * are shown is decided in `lib/check-panel-state.ts`.
 *
 * @param dcApiForm which DC API request form to ask for, from `?dcapi=`.
 * @param onVerified called when the server reports the check as verified. It
 *   fires once per check: "Erneut versuchen" starts a new check, and that
 *   check's verdict calls it again.
 */
export const CreditworthinessCheck = ({
  dcApiForm,
  onVerified,
}: {
  dcApiForm: DcApiForm;
  onVerified: () => void;
}) => {
  const dcSupported = useDcApiSupport("get", presentationProtocolFor(dcApiForm));
  const isTouch = useIsTouch();

  const [started, setStarted] = useState(false);
  const [session, setSession] = useState<CheckStart | null>(null);
  const [startFailed, setStartFailed] = useState(false);
  const [dcError, setDcError] = useState<string | null>(null);
  const [dcBusy, setDcBusy] = useState(false);
  const [dcSubmitted, setDcSubmitted] = useState(false);
  const [poll, setPoll] = useState<PollSnapshot | null>(null);
  const startInFlight = useRef(false);
  // The transport the latest start asked for; a retry after a failed DC API
  // start must not ask for it again.
  const lastRequested = useRef<PresentationTransport | null>(null);
  const reported = useRef(false);
  // Bumped on every reset, so a request still running for the previous check
  // cannot write its result into the next one.
  const generation = useRef(0);

  const startCheck = useCallback(async (transport: PresentationTransport) => {
    if (startInFlight.current) return;
    startInFlight.current = true;
    lastRequested.current = transport;
    const current = generation.current;
    let startedSession: CheckStart | null = null;
    try {
      const response = await fetch("/api/creditworthiness-checks", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ transport }),
      });
      if (response.ok) startedSession = (await response.json()) as CheckStart;
    } catch {
      startedSession = null;
    }
    if (generation.current !== current) return;
    startInFlight.current = false;
    if (startedSession) {
      // The snapshot belongs to the session being replaced; only the new
      // session's poll may decide the outcome.
      setPoll(null);
      setSession(startedSession);
    } else {
      setStartFailed(true);
    }
  }, []);

  const result = selectCheckOutcome(poll?.value ?? null, poll?.outcome ?? null, startFailed);
  const phase = selectCheckPhase(started, result);

  useEffect(() => {
    if (result !== "verified" || reported.current) return;
    reported.current = true;
    onVerified();
  }, [result, onVerified]);

  const affordance = selectCheckAffordance(session, dcError, isTouch);

  // `startCheck`'s in-flight ref turns a double click into one POST.
  const handleStart = () => {
    setStarted(true);
    void startCheck(selectStartTransport(dcSupported, isTouch, dcApiForm));
  };

  const handleRetry = () => {
    const transport = selectRetryTransport(lastRequested.current, startFailed, dcSupported, isTouch, dcApiForm);
    generation.current += 1;
    startInFlight.current = false;
    reported.current = false;
    setSession(null);
    setStartFailed(false);
    setDcError(null);
    setDcBusy(false);
    setDcSubmitted(false);
    setPoll(null);
    setStarted(true);
    void startCheck(transport);
  };

  const handleDcApiClick = async () => {
    if (!session) return;
    const current = generation.current;
    if (!session.dcApiProtocol) {
      setDcError(describeWalletError(new Error(DC_NOT_SUPPORTED)));
      return;
    }
    // Must stay ahead of every `await`: Chrome consumes the click's transient
    // activation otherwise (root AGENTS.md, DC API).
    const pending = invokeDcGet(prepareDcApiRequest(session.dcApiRequest, session.dcApiProtocol));
    setDcBusy(true);
    try {
      const { response } = await pending;
      const relayed = await fetch(`/api/creditworthiness-checks/${session.id}/dc-api-response`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ response }),
      });
      if (generation.current !== current) return;
      if (!relayed.ok) {
        setDcError(describeWalletError(new Error(`Relay ${relayed.status}`)));
        return;
      }
      setDcSubmitted(true);
    } catch (err: unknown) {
      if (generation.current === current) setDcError(describeWalletError(err));
    } finally {
      if (generation.current === current) setDcBusy(false);
    }
  };

  // `dcError` stays set: it is what keeps the new `request_uri` session from
  // routing back to the wallet button that just failed (check-panel-state.ts).
  const handleShowQr = () => {
    void startCheck("request_uri");
  };

  const dcPending = dcBusy || dcSubmitted;

  if (phase === "failed") {
    const status = poll?.value;
    const reason = status?.state === "failed" ? status.failureReason : "foundry_unavailable";
    return (
      <section className="check-card check-card-failed" role="alert" aria-labelledby="check-heading">
        <div className="check-card-head">
          <span className="check-icon">
            <CircleAlert aria-hidden="true" />
          </span>
          <h2 id="check-heading">{CHECK_COPY.failedHeading}</h2>
        </div>
        <p>{checkFailureMessage(reason)}</p>
        <button type="button" className="btn btn-primary" onClick={handleRetry}>
          {CHECK_COPY.retry}
        </button>
      </section>
    );
  }

  return (
    <section className="check-card" aria-labelledby="check-heading">
      {session && pollsSession(session, dcError) && (
        <CheckPoll key={session.id} id={session.id} onUpdate={setPoll} />
      )}
      <div className="check-card-head">
        <span className="check-icon">
          <ShieldCheck aria-hidden="true" />
        </span>
        <h2 id="check-heading">{CHECK_COPY.heading}</h2>
      </div>

      {phase === "idle" && (
        <>
          <p>{CHECK_COPY.lead}</p>
          <button type="button" className="btn btn-primary" onClick={handleStart}>
            {CHECK_COPY.start}
          </button>
          <p className="fine-print">{CHECK_COPY.privacyNote}</p>
        </>
      )}

      {phase === "running" && affordance === "preparing" && (
        <p className="status-line" role="status">
          <Loader2 className="spinner" aria-hidden="true" />
          {CHECK_COPY.preparing}
        </p>
      )}

      {showsDcButton(affordance) && (
        <button type="button" className="btn btn-primary" onClick={handleDcApiClick} disabled={dcPending}>
          {dcPending && <Loader2 className="spinner" aria-hidden="true" />}
          {dcPending ? CHECK_COPY.verifying : CHECK_COPY.dcButton}
        </button>
      )}

      {showsQrRecovery(affordance) && (
        <>
          <p className="error-text" role="alert">
            {dcError}
          </p>
          <button type="button" className="btn btn-primary" onClick={handleShowQr}>
            {CHECK_COPY.showQr}
          </button>
        </>
      )}

      {showsWalletLink(affordance) && session?.openid4vpUri && (
        <a className="btn btn-primary" href={session.openid4vpUri}>
          {CHECK_COPY.openInWallet}
        </a>
      )}

      {showsQr(affordance) && session?.openid4vpUri && (
        <div className="qr">
          <div className="qr-frame">
            <QrCanvas value={session.openid4vpUri} size={200} darkColor={QR_DARK} ariaLabel={CHECK_COPY.qrAlt} />
          </div>
          <p>{CHECK_COPY.scanQr}</p>
          <p className="status-line" role="status">
            <Loader2 className="spinner" aria-hidden="true" />
            {CHECK_COPY.waiting}
          </p>
        </div>
      )}
    </section>
  );
};

/**
 * Polls one check and reports every new status and the poll's final outcome to
 * the panel. Renders nothing.
 *
 * Mounted with `key={id}` so a recovery session gets a fresh poll:
 * `useStatusPoll` does not restart when its `fetchOnce` changes.
 *
 * @param id the check id from `POST /api/creditworthiness-checks`.
 * @param onUpdate receives the latest status (null before the first answer)
 *   and the poll outcome (null while polling); a non-2xx answer counts as a
 *   failed attempt.
 */
function CheckPoll({ id, onUpdate }: { id: string; onUpdate: (poll: PollSnapshot) => void }) {
  const fetchOnce = useCallback(async () => {
    const response = await fetch(`/api/creditworthiness-checks/${id}`, { cache: "no-store" });
    if (!response.ok) throw new Error(`status ${response.status}`);
    return (await response.json()) as CheckStatus;
  }, [id]);

  const { value, outcome } = useStatusPoll<CheckStatus>({
    enabled: true,
    fetchOnce,
    isTerminal: isCheckTerminal,
  });

  useEffect(() => {
    onUpdate({ value, outcome });
  }, [value, outcome, onUpdate]);

  return null;
}
