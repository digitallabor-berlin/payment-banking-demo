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
import { Loader2 } from "lucide-react";
import { BottomSheet } from "@/components/ui/BottomSheet.js";
import { AGE_CHECK_COPY, ageCheckFailureMessage } from "@/lib/age-check-copy.js";
import type { AgeCheckStart } from "@/lib/age-checks.js";
import { requiredAgeFor } from "@/lib/age-query.js";
import {
  isAgeCheckTerminal,
  pollsSession,
  selectAgeAffordance,
  selectAgeOutcome,
  showsDcButton,
  showsQr,
  showsQrRecovery,
  showsWalletLink,
} from "@/lib/age-sheet-state.js";
import { DC_NOT_SUPPORTED, describeAgeVerificationError } from "@/lib/age-verification-error.js";
import type { AgeCheckStatus } from "@/lib/age-verdict.js";
import {
  presentationProtocolFor,
  selectTransport,
  type DcApiForm,
  type PresentationTransport,
} from "@/lib/transport.js";

const QR_DARK = "#0c1428";

interface AgeVerificationDrawerProps {
  show: boolean;
  requiredAge: string;
  dcApiForm: DcApiForm;
  onClose?: () => void;
  onVerified: () => void;
  onFailed: (errorMessage: string) => void;
}

interface PollSnapshot {
  value: AgeCheckStatus | null;
  outcome: PollOutcome<AgeCheckStatus> | null;
}

/**
 * The "Altersnachweis" bottom sheet: proves the viewer's age through foundry
 * before a film rated 16 or higher plays.
 *
 * Opening it starts one age-check session on ardav's server as soon as DC API
 * detection has resolved, so a DC API request object is already a prop when
 * "Alter nachweisen" is pressed and a QR is on screen at once. The sheet then
 * polls the session; only a `verified` verdict from the server calls
 * `onVerified`, never the wallet merely answering. Which action the sheet
 * offers and what the outcome is are decided in `lib/age-sheet-state.ts`.
 *
 * @param show whether the sheet is open; closing it discards the session, its
 *   poll and any wallet error, so the next opening starts fresh.
 * @param requiredAge the film's rating string, e.g. "16"; mapped by
 *   `requiredAgeFor`. A rating below 16 never starts a session and leaves the
 *   sheet in its preparing state (the detail screen does not open it then).
 * @param dcApiForm which DC API request form to ask for, from `?dcapi=`.
 * @param onClose called by "Abbrechen" and by dismissing the sheet.
 * @param onVerified called at most once per opening, when the server reports
 *   the age as verified.
 * @param onFailed called at most once per opening with the German message for
 *   the failed sheet: the verdict's reason, or the "not reachable" text when the
 *   session could not be started or the poll gave up.
 */
export const AgeVerificationDrawer = ({
  show,
  requiredAge,
  dcApiForm,
  onClose,
  onVerified,
  onFailed,
}: AgeVerificationDrawerProps) => {
  const dcSupported = useDcApiSupport("get", presentationProtocolFor(dcApiForm));
  const isTouch = useIsTouch();
  const age = requiredAgeFor(requiredAge);
  const ageLabel = `${requiredAge}+`;

  const [session, setSession] = useState<AgeCheckStart | null>(null);
  const [startFailed, setStartFailed] = useState(false);
  const [dcError, setDcError] = useState<string | null>(null);
  const [dcBusy, setDcBusy] = useState(false);
  const [dcSubmitted, setDcSubmitted] = useState(false);
  const [poll, setPoll] = useState<PollSnapshot | null>(null);
  const startInFlight = useRef(false);
  const reported = useRef(false);
  // Bumped on every close, so a request still running from a previous opening
  // cannot write its result into the next one.
  const opening = useRef(0);

  useEffect(() => {
    if (show) return;
    opening.current += 1;
    startInFlight.current = false;
    reported.current = false;
    setSession(null);
    setStartFailed(false);
    setDcError(null);
    setDcBusy(false);
    setDcSubmitted(false);
    setPoll(null);
  }, [show]);

  const startSession = useCallback(
    async (transport: PresentationTransport) => {
      if (age === null || startInFlight.current) return;
      startInFlight.current = true;
      const current = opening.current;
      let started: AgeCheckStart | null = null;
      try {
        const response = await fetch("/api/age-checks", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ requiredAge: age, transport }),
        });
        if (response.ok) started = (await response.json()) as AgeCheckStart;
      } catch {
        started = null;
      }
      if (opening.current !== current) return;
      startInFlight.current = false;
      if (started) {
        // The snapshot belongs to the session being replaced; only the new
        // session's poll may decide the outcome.
        setPoll(null);
        setSession(started);
      } else {
        setStartFailed(true);
      }
    },
    [age],
  );

  // No cleanup that cancels the request: StrictMode's second run must find the
  // first one still in flight rather than abandon it (one POST per opening).
  useEffect(() => {
    if (!show || dcSupported === null || session !== null || startFailed) return;
    void startSession(selectTransport(dcSupported, dcApiForm));
  }, [show, dcSupported, session, startFailed, dcApiForm, startSession]);

  const result = selectAgeOutcome(poll?.value ?? null, poll?.outcome ?? null, startFailed);

  useEffect(() => {
    if (!show || age === null || result === "waiting" || reported.current) return;
    reported.current = true;
    if (result === "verified") {
      onVerified();
      return;
    }
    const verdict = poll?.value;
    const reason = verdict?.state === "failed" ? verdict.failureReason : "foundry_unavailable";
    onFailed(ageCheckFailureMessage(reason, age));
  }, [show, age, result, poll, onVerified, onFailed]);

  const affordance = selectAgeAffordance(session, dcError, isTouch);

  const handleDcApiVerification = async () => {
    if (!session) return;
    const current = opening.current;
    if (!session.dcApiProtocol) {
      setDcError(describeAgeVerificationError(new Error(DC_NOT_SUPPORTED)));
      return;
    }
    // Must stay ahead of every `await`: Chrome consumes the click's transient
    // activation otherwise (root AGENTS.md, DC API).
    const pending = invokeDcGet(prepareDcApiRequest(session.dcApiRequest, session.dcApiProtocol));
    setDcBusy(true);
    try {
      const { response } = await pending;
      const relayed = await fetch(`/api/age-checks/${session.id}/dc-api-response`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ response }),
      });
      if (opening.current !== current) return;
      if (!relayed.ok) {
        setDcError(describeAgeVerificationError(new Error(`Relay ${relayed.status}`)));
        return;
      }
      setDcSubmitted(true);
    } catch (err: unknown) {
      const e = (typeof err === "object" && err !== null ? err : {}) as Record<string, unknown>;
      console.error("DC API verification error:", err);
      console.error("Error name:", e.name);
      console.error("Error message:", e.message);
      console.error("Error stack:", e.stack);
      console.error("Error code:", e.code);
      console.error(
        "Full error object:",
        JSON.stringify(err, Object.getOwnPropertyNames(err), 2),
      );

      if (opening.current === current) setDcError(describeAgeVerificationError(err));
    } finally {
      if (opening.current === current) setDcBusy(false);
    }
  };

  // `dcError` stays set: it is what keeps the new `request_uri` session from
  // routing back to the wallet button that just failed (age-sheet-state.ts).
  const handleShowQr = () => {
    void startSession("request_uri");
  };

  const dcPending = dcBusy || dcSubmitted;

  return (
    <>
      {session && pollsSession(session, dcError) && (
        <AgeCheckPoll key={session.id} id={session.id} onUpdate={setPoll} />
      )}
      <BottomSheet isOpen={show} onClose={onClose}>
        <div className="space-y-6 text-white">
          <div className="flex flex-col items-center gap-4 text-center">
            <p className="text-2xl font-medium leading-6">Altersnachweis</p>

            <div className="flex h-28 w-28 items-center justify-center rounded-full border-4 border-primary bg-primary/10 shadow-lg shadow-primary/20">
              <span className="text-4xl font-bold text-primary">{ageLabel}</span>
            </div>

            <p>
              Dieser Inhalt ist erst ab {requiredAge} Jahren freigegeben und kann nur nach erfolgreichem Altersnachweis
              abgespielt werden.
            </p>

            <p className="font-bold leading-5 text-primary-foreground">Möchten Sie Ihr Alter jetzt nachweisen?</p>

            <p className="text-sm opacity-80">
              Sie können Ihr Alter mit einem digitalen Ausweis aus Ihrer Wallet bestätigen. Der Nachweis erfolgt über die
              Digital Credentials API – es werden nur die minimal nötigen Daten übermittelt.
            </p>
          </div>

          <div className="flex flex-col gap-[9.886px] items-start w-full">
            {affordance === "preparing" && (
              <p className="flex items-center justify-center gap-2 w-full py-4 text-sm opacity-80">
                <Loader2 className="w-5 h-5 animate-spin" />
                {AGE_CHECK_COPY.preparing}
              </p>
            )}

            {showsDcButton(affordance) && (
              <button
                onClick={handleDcApiVerification}
                disabled={dcPending}
                className="bg-[#7198f8] rounded-full w-full hover:bg-primary/90 transition-colors py-4 disabled:opacity-50"
              >
                <span className="flex items-center justify-center gap-2 w-full text-md font-bold text-primary-foreground">
                  {dcPending && <Loader2 className="w-5 h-5 animate-spin" />}
                  {dcPending ? "Wird verifiziert…" : "Alter nachweisen"}
                </span>
              </button>
            )}

            {showsQrRecovery(affordance) && (
              <>
                <p className="w-full whitespace-pre-line text-left text-xs opacity-80">{dcError}</p>
                <button
                  onClick={handleShowQr}
                  className="bg-[#7198f8] rounded-full w-full hover:bg-primary/90 transition-colors py-4"
                >
                  <span className="flex items-center justify-center w-full text-md font-bold text-primary-foreground">
                    {AGE_CHECK_COPY.showQr}
                  </span>
                </button>
              </>
            )}

            {showsWalletLink(affordance) && session?.openid4vpUri && (
              <a
                href={session.openid4vpUri}
                className="bg-[#7198f8] rounded-full w-full hover:bg-primary/90 transition-colors py-4"
              >
                <span className="flex items-center justify-center w-full text-md font-bold text-primary-foreground">
                  {AGE_CHECK_COPY.openInWallet}
                </span>
              </a>
            )}

            {showsQr(affordance) && session?.openid4vpUri && (
              <div className="flex flex-col items-center gap-3 w-full text-center">
                <div className="rounded-lg bg-white p-3">
                  <QrCanvas
                    value={session.openid4vpUri}
                    size={200}
                    darkColor={QR_DARK}
                    ariaLabel={AGE_CHECK_COPY.qrAlt}
                  />
                </div>
                <p className="text-sm opacity-80">{AGE_CHECK_COPY.scanQr}</p>
                <p className="flex items-center gap-2 text-sm opacity-80">
                  <Loader2 className="w-4 h-4 animate-spin" />
                  {AGE_CHECK_COPY.waiting}
                </p>
              </div>
            )}

            <button
              onClick={onClose}
              className="rounded-full w-full border-[#7198f8] border-2 border-solid hover:bg-[#7198f8]/10 transition-colors py-4 disabled:opacity-50"
            >
              <span className="flex flex-col items-center justify-center w-full text-md font-bold text-[#7198f8]">
                Abbrechen
              </span>
            </button>
          </div>
        </div>
      </BottomSheet>
    </>
  );
};

/**
 * Polls one age-check session and reports every new status and the poll's
 * final outcome to the drawer. Renders nothing.
 *
 * Mounted with `key={id}` so a recovery session gets a fresh poll:
 * `useStatusPoll` does not restart when its `fetchOnce` changes.
 *
 * @param id the session id from `POST /api/age-checks`.
 * @param onUpdate receives the latest status (null before the first answer)
 *   and the poll outcome (null while polling); a non-2xx answer counts as a
 *   failed attempt.
 */
function AgeCheckPoll({ id, onUpdate }: { id: string; onUpdate: (poll: PollSnapshot) => void }) {
  const fetchOnce = useCallback(async () => {
    const response = await fetch(`/api/age-checks/${id}`, { cache: "no-store" });
    if (!response.ok) throw new Error(`status ${response.status}`);
    return (await response.json()) as AgeCheckStatus;
  }, [id]);

  const { value, outcome } = useStatusPoll<AgeCheckStatus>({
    enabled: true,
    fetchOnce,
    isTerminal: isAgeCheckTerminal,
  });

  useEffect(() => {
    onUpdate({ value, outcome });
  }, [value, outcome, onUpdate]);

  return null;
}
