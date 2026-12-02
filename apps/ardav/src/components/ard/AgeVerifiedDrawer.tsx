"use client";

import { BottomSheet } from "@/components/ui/BottomSheet.js";

interface AgeVerifiedDrawerProps {
  show: boolean;
  onClose?: () => void;
}

export const AgeVerifiedDrawer = ({ show, onClose }: AgeVerifiedDrawerProps) => {
  return (
    <BottomSheet isOpen={show} onClose={onClose}>
      <div className="space-y-6 text-white">
        <div className="space-y-4">
          <p className="font-medium leading-6 w-full text-2xl text-center">Altersnachweis</p>
          <svg
            className="mx-auto"
            width="110"
            height="110"
            viewBox="0 0 110 110"
            fill="none"
            xmlns="http://www.w3.org/2000/svg"
          >
            <circle cx="55" cy="55" r="52.7083" stroke="#7198F8" strokeWidth="4.58333" />
            <path
              d="M48.9861 71.7852L78.3332 32.5736L81.7209 35.1091L49.8383 77.7084L27.8218 61.2305L30.3572 57.8428L48.9861 71.7852Z"
              fill="#7198F8"
            />
          </svg>

          <p className="w-full text-center">Alter erfolgreich nachgewiesen</p>
        </div>

        <div className="content-stretch flex flex-col gap-[9.886px] items-start w-full">
          <button
            onClick={onClose}
            className="bg-[#7198f8] rounded-full w-full hover:bg-primary/90 transition-colors py-4"
          >
            <span className="flex flex-col items-center justify-center w-full text-md font-bold text-primary-foreground">
              Film abspielen
            </span>
          </button>
        </div>
      </div>
    </BottomSheet>
  );
};
