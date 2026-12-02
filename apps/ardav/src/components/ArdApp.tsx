"use client";

import { useState } from "react";
import { ARDMediathekApp } from "@/components/ARDMediathekApp.js";
import type { ArdMovie } from "@/lib/movie.js";

interface ArdAppProps {
  ageVerificationUrl: string;
}

/** The screen state machine: home, a movie's detail page, or the player. No URLs, as in the original. */
export function ArdApp({ ageVerificationUrl }: ArdAppProps) {
  const [ardScreen, setArdScreen] = useState<"home" | "detail" | "playing">("home");
  const [selectedMovie, setSelectedMovie] = useState<ArdMovie | null>(null);

  const handleMovieClick = (movie: ArdMovie) => {
    setSelectedMovie(movie);
    setArdScreen("detail");
  };

  const handleBackToHome = () => {
    setArdScreen("home");
    setSelectedMovie(null);
  };

  const handlePlayMovie = () => {
    setArdScreen("playing");
  };

  return (
    <div className="fixed inset-0 bg-black overflow-hidden">
      <ARDMediathekApp
        screen={ardScreen}
        selectedMovie={selectedMovie}
        ageVerificationUrl={ageVerificationUrl}
        onMovieClick={handleMovieClick}
        onBack={handleBackToHome}
        onPlay={handlePlayMovie}
      />
    </div>
  );
}
