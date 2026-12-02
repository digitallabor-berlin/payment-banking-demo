"use client";

import { ShieldX } from "lucide-react";
import { BottomSheet } from "@/components/ui/BottomSheet.js";

interface AgeVerificationFailedScreenProps {
  show: boolean;
  requiredAge: string;
  errorMessage?: string;
  onClose: () => void;
}

export const AgeVerificationFailedScreen = ({
  show,
  requiredAge,
  errorMessage,
  onClose,
}: AgeVerificationFailedScreenProps) => {
  return (
    <BottomSheet isOpen={show} onClose={onClose}>
      <div className="space-y-6 text-white">
        <div className="space-y-4">
          <p className="font-medium leading-6 w-full text-2xl text-center">
            Altersnachweis fehlgeschlagen
          </p>

          <div className="flex h-28 w-28 items-center justify-center rounded-full border-4 border-red-500 bg-red-500/10 shadow-lg shadow-red-500/20 mx-auto">
            <ShieldX className="w-14 h-14 text-red-500" />
          </div>

          <p className="w-full text-center">
            Ihr Alter konnte nicht verifiziert werden.
          </p>

          {errorMessage && (
            <div className="bg-red-950/50 border border-red-800/50 rounded-lg p-3 mx-2">
              <p className="text-sm text-red-300 text-center whitespace-pre-line">{errorMessage}</p>
            </div>
          )}

          <p className="text-sm text-center opacity-80">
            Sie benötigen einen gültigen Altersnachweis (ab {requiredAge} Jahren),
            um diesen Inhalt wiedergeben zu können. Bitte versuchen Sie es
            mit einer anderen Methode oder wenden Sie sich an den Support.
          </p>
        </div>

        <div className="flex flex-col gap-[9.886px] items-start w-full">
          <button
            onClick={onClose}
            className="bg-[#7198f8] rounded-full w-full hover:bg-primary/90 transition-colors py-4"
          >
            <span className="flex flex-col items-center justify-center w-full text-md font-bold text-primary-foreground">
              Zurück zur Übersicht
            </span>
          </button>
        </div>
      </div>
    </BottomSheet>
  );
};
