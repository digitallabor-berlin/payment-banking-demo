"use client";

import { ARDHeader } from "./ard/ARDHeader.js";
import { HomeScreen } from "./ard/HomeScreen.js";
import { DetailScreen } from "./ard/DetailScreen.js";
import { PlayingScreen } from "./ard/PlayingScreen.js";
import type { ArdMovie } from "@/lib/movie.js";
import type { DcApiForm } from "@/lib/transport.js";

interface ARDMediathekAppProps {
  screen: "home" | "detail" | "playing";
  selectedMovie: ArdMovie | null;
  dcApiForm: DcApiForm;
  onMovieClick: (movie: ArdMovie) => void;
  onBack: () => void;
  onPlay: () => void;
}

/**
 * Renders the current screen: the catalogue, a title's detail page, or the
 * full-screen player.
 *
 * @param dcApiForm which DC API request form the age check asks for; passed
 *   through to the detail page.
 */
export const ARDMediathekApp = ({
  screen,
  selectedMovie,
  dcApiForm,
  onMovieClick,
  onBack,
  onPlay,
}: ARDMediathekAppProps) => {
  if (screen === "playing" && selectedMovie) {
    return (
      <div className="h-screen w-screen bg-black">
        <PlayingScreen movie={selectedMovie} onBack={onBack} />
      </div>
    );
  }

  return (
    <div className="h-screen w-screen overflow-y-auto bg-[#0c1428]">
      <ARDHeader onBack={screen !== "home" ? onBack : undefined} />
      {screen === "home" && <HomeScreen onMovieClick={onMovieClick} />}
      {screen === "detail" && selectedMovie && (
        <DetailScreen
          movie={selectedMovie}
          dcApiForm={dcApiForm}
          onPlay={onPlay}
          onBack={onBack}
        />
      )}
    </div>
  );
};
