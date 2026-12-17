"use client";

import { Play, Plus } from "lucide-react";
import { AgeVerificationDrawer } from "./AgeVerificationDrawer.js";
import { AgeVerifiedDrawer } from "./AgeVerifiedDrawer.js";
import { AgeVerificationFailedScreen } from "./AgeVerificationFailedScreen.js";
import { useState } from "react";
import type { ArdMovie } from "@/lib/movie.js";
import { requiresAgeVerification } from "@/lib/age.js";
import type { DcApiForm } from "@/lib/transport.js";

const moviePlaceholder = "/movie-placeholder.jpg";

interface DetailScreenProps {
  movie: ArdMovie;
  dcApiForm: DcApiForm;
  onPlay: () => void;
  onBack: () => void;
}

/**
 * A title's detail page. "Abspielen" plays at once, or for a title rated 16 or
 * higher first opens the age-check sheet; a confirmed age shows the "verified"
 * sheet and then plays, a failed one shows the "failed" sheet with its message
 * and returns to the catalogue.
 *
 * @param dcApiForm which DC API request form the age check asks for.
 */
export const DetailScreen = ({ movie, dcApiForm, onPlay, onBack }: DetailScreenProps) => {
  const [showAgeVerification, setShowAgeVerification] = useState(false);
  const [showVerified, setShowVerified] = useState(false);
  const [showFailed, setShowFailed] = useState(false);
  const [failureMessage, setFailureMessage] = useState("");

  const needsAgeVerification = requiresAgeVerification(movie.ageRating);

  const handlePlayClick = () => {
    if (needsAgeVerification) {
      setShowAgeVerification(true);
    } else {
      onPlay();
    }
  };

  const handleVerified = () => {
    setShowAgeVerification(false);
    setShowVerified(true);
  };

  const handleFailed = (errorMessage: string) => {
    setShowAgeVerification(false);
    setFailureMessage(errorMessage);
    setShowFailed(true);
  };

  const handleFailedClose = () => {
    setShowFailed(false);
    setFailureMessage("");
    onBack();
  };

  return (
    <div className="text-white space-y-6 pb-6 select-none">
      <div
        className="aspect-video bg-cover bg-center bg-[#1a2744]"
        style={{ backgroundImage: `url(${movie.imageUrl || moviePlaceholder})` }}
      />
      <div className="px-4 space-y-4">
        <h1 className="text-3xl font-bold">{movie.title}</h1>
        <p className="text-middle">
          {movie.duration && `${movie.duration} · `}
          {movie.description && `${movie.description.slice(0, 50)}...`}
          <span
            className={`ms-2 inline-block px-2 py-1 text-xs rounded-[0.25rem] ${
              parseInt(movie.ageRating) >= 16
                ? "bg-red-600 text-white"
                : parseInt(movie.ageRating) >= 12
                  ? "bg-yellow-500 text-black"
                  : "bg-green-500 text-white"
            }`}
          >
            Ab {movie.ageRating}
          </span>
        </p>
        <div className="flex items-center gap-4">
          <button
            onClick={handlePlayClick}
            className="flex gap-2 items-center rounded-full bg-[#5a87e2] py-2 px-4 text-sm"
          >
            <Play className="w-4 h-4 fill-current" />
            <span>Abspielen</span>
          </button>
          <button className="bg-secondary/0 text-sm rounded-[0.25rem] flex items-center gap-2 justify-center hover:bg-secondary/15 px-4 py-2">
            <Plus className="w-5 h-5" />
            <span>Merken</span>
          </button>
        </div>

        {movie.description && (
          <p className="text-sm opacity-90">{movie.description}</p>
        )}

        {needsAgeVerification && (
          <div className="bg-red-900/30 border border-red-600/50 rounded-lg p-3">
            <p className="text-sm text-red-200">
              ⚠️ Dieser Film ist ab {movie.ageRating} Jahren freigegeben. Zur
              Wiedergabe ist ein Altersnachweis erforderlich.
            </p>
          </div>
        )}

        <div className="flex gap-2 items-center">
          <p className="w-32 font-bold">Sender</p>
          <span className="text-sm">ARD</span>
        </div>
      </div>

      <AgeVerificationDrawer
        requiredAge={movie.ageRating}
        dcApiForm={dcApiForm}
        show={showAgeVerification}
        onClose={() => setShowAgeVerification(false)}
        onVerified={handleVerified}
        onFailed={handleFailed}
      />

      <AgeVerifiedDrawer
        show={showVerified}
        onClose={() => {
          setShowVerified(false);
          onPlay();
        }}
      />

      <AgeVerificationFailedScreen
        show={showFailed}
        requiredAge={movie.ageRating}
        errorMessage={failureMessage}
        onClose={handleFailedClose}
      />
    </div>
  );
};
