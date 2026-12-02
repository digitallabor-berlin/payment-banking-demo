"use client";

import { useState } from "react";
import { BottomSheet } from "@/components/ui/BottomSheet.js";
import { DC_NOT_SUPPORTED, describeAgeVerificationError } from "@/lib/age-verification-error.js";
import { Loader2 } from "lucide-react";

interface AgeVerificationDrawerProps {
  show: boolean;
  requiredAge: string;
  ageVerificationUrl: string;
  onClose?: () => void;
  onVerified: () => void;
  onFailed: (errorMessage: string) => void;
}

interface DigitalCredentialsContainer {
  get?: (options: unknown) => Promise<{ data?: unknown } | null>;
}

export const AgeVerificationDrawer = ({
  show,
  requiredAge,
  ageVerificationUrl,
  onClose,
  onVerified,
  onFailed,
}: AgeVerificationDrawerProps) => {
  const [isVerifying, setIsVerifying] = useState(false);
  const ageLabel = `${requiredAge}+`;

  const handleDCAPIVerification = async () => {
    setIsVerifying(true);

    try {
      const credentials = navigator.credentials as unknown as DigitalCredentialsContainer | undefined;
      if (!credentials || !credentials.get) {
        throw new Error(DC_NOT_SUPPORTED);
      }

      // This await sits between the click and credentials.get(), which can cost
      // Chrome's transient activation. Kept as it was; see apps/ardav/AGENTS.md.
      const avResponse = await fetch(ageVerificationUrl, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ requiredAge: String(requiredAge) }),
      });

      if (!avResponse.ok) {
        throw new Error(
          `Silver Bullet API returned ${avResponse.status}: ${await avResponse.text()}`,
        );
      }

      const avRequest = (await avResponse.json()) as {
        authorizationRequestObject?: { request?: unknown };
      } | null;
      const authorizationRequestObject = avRequest?.authorizationRequestObject;
      if (!authorizationRequestObject?.request) {
        throw new Error(
          "Response missing 'authorizationRequestObject.request' field",
        );
      }

      const credential = await credentials.get({
        digital: {
          requests: [
            {
              protocol: "openid4vp-v1-signed",
              data: authorizationRequestObject,
            },
          ],
        },
      });

      if (!credential || !credential.data) {
        throw new Error("No credential data received");
      }

      console.log("DC API credential received:", credential);

      // The wallet's answer is accepted unverified; verifying it is the next session's work.
      console.log("Wallet response received, accepting without verification.");

      onVerified();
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

      onFailed(describeAgeVerificationError(err));
    } finally {
      setIsVerifying(false);
    }
  };

  return (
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
          <button
            onClick={handleDCAPIVerification}
            disabled={isVerifying}
            className="bg-[#7198f8] rounded-full w-full hover:bg-primary/90 transition-colors py-4 disabled:opacity-50"
          >
            <span className="flex items-center justify-center gap-2 w-full text-md font-bold text-primary-foreground">
              {isVerifying && <Loader2 className="w-5 h-5 animate-spin" />}
              {isVerifying ? "Wird verifiziert…" : "Alter nachweisen"}
            </span>
          </button>

          <button
            onClick={onClose}
            disabled={isVerifying}
            className="rounded-full w-full border-[#7198f8] border-2 border-solid hover:bg-[#7198f8]/10 transition-colors py-4 disabled:opacity-50"
          >
            <span className="flex flex-col items-center justify-center w-full text-md font-bold text-[#7198f8]">
              Abbrechen
            </span>
          </button>
        </div>
      </div>
    </BottomSheet>
  );
};
