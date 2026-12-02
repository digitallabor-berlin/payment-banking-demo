"use client";

import { ArrowLeft, Pause, Play, ExternalLink } from "lucide-react";
import Hls from "hls.js";
import { useEffect, useMemo, useRef, useState } from "react";
import type { ArdMovie } from "@/lib/movie.js";

interface PlayingScreenProps {
  movie: ArdMovie;
  onBack: () => void;
}

export const PlayingScreen = ({ movie, onBack }: PlayingScreenProps) => {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const hlsRef = useRef<Hls | null>(null);

  const [isPlaying, setIsPlaying] = useState(true);
  const [hasError, setHasError] = useState(false);

  const sourceUrl = movie.videoUrl || "";
  const isHls = useMemo(() => sourceUrl.toLowerCase().includes(".m3u8"), [sourceUrl]);

  useEffect(() => {
    setHasError(false);

    const video = videoRef.current;
    if (!video) return;

    if (hlsRef.current) {
      hlsRef.current.destroy();
      hlsRef.current = null;
    }

    if (!sourceUrl) return;

    if (isHls) {
      if (video.canPlayType("application/vnd.apple.mpegurl")) {
        video.src = sourceUrl;
      } else if (Hls.isSupported()) {
        const hls = new Hls({ enableWorker: true });
        hlsRef.current = hls;
        hls.loadSource(sourceUrl);
        hls.attachMedia(video);
      } else {
        video.src = sourceUrl;
      }
    } else {
      video.src = sourceUrl;
    }

    void video.play().catch(() => {
      setIsPlaying(false);
    });

    return () => {
      if (hlsRef.current) {
        hlsRef.current.destroy();
        hlsRef.current = null;
      }
    };
  }, [sourceUrl, isHls]);

  const togglePlay = async () => {
    const video = videoRef.current;
    if (!video) return;

    if (video.paused) {
      try {
        await video.play();
        setIsPlaying(true);
      } catch {
        setIsPlaying(false);
      }
    } else {
      video.pause();
      setIsPlaying(false);
    }
  };

  return (
    <div className="relative h-full w-full bg-black">
      {sourceUrl ? (
        <>
          <video
            ref={videoRef}
            className="absolute inset-0 h-full w-full object-contain"
            controls
            playsInline
            preload="metadata"
            poster={movie.imageUrl || undefined}
            onPlay={() => setIsPlaying(true)}
            onPause={() => setIsPlaying(false)}
            onError={() => setHasError(true)}
          />

          {hasError && (
            <div className="absolute inset-0 flex items-center justify-center bg-black/60 text-white">
              <div className="max-w-md text-center px-6 space-y-3">
                <p className="text-lg font-semibold">Video konnte nicht geladen werden</p>
                <p className="text-sm opacity-80">
                  Manche Streams lassen sich im eingebetteten Player nicht abspielen.
                </p>
                {movie.websiteUrl && (
                  <a
                    href={movie.websiteUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-2 text-sm underline"
                  >
                    <ExternalLink className="h-4 w-4" />
                    In der Mediathek öffnen
                  </a>
                )}
              </div>
            </div>
          )}
        </>
      ) : (
        <div className="absolute inset-0 flex items-center justify-center text-white/80">
          <div className="max-w-md text-center px-6 space-y-3">
            <p className="text-lg font-semibold">Kein Video verfügbar</p>
            <p className="text-sm opacity-80">
              Für diesen Titel liefert die Datenquelle aktuell keine abspielbare Video-URL.
            </p>
            {movie.websiteUrl && (
              <a
                href={movie.websiteUrl}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-2 text-sm underline"
              >
                <ExternalLink className="h-4 w-4" />
                In der Mediathek öffnen
              </a>
            )}
          </div>
        </div>
      )}

      <div className="absolute top-0 left-0 right-0 p-4 bg-gradient-to-b from-black/70 to-transparent">
        <button onClick={onBack} className="text-white flex items-center gap-2" type="button">
          <ArrowLeft className="w-6 h-6" />
          <span>Zurück</span>
        </button>
      </div>

      {sourceUrl && !hasError && (
        <button
          onClick={togglePlay}
          className="absolute h-20 w-20 rounded-full bg-white/20 backdrop-blur-sm flex items-center justify-center hover:bg-white/30 transition-colors"
          style={{ top: "50%", left: "50%", transform: "translate(-50%, -50%)" }}
          type="button"
        >
          {isPlaying ? (
            <Pause className="w-10 h-10 text-white fill-current" />
          ) : (
            <Play className="w-10 h-10 text-white fill-current ml-1" />
          )}
        </button>
      )}

      <div className="pointer-events-none absolute bottom-0 left-0 right-0 p-4 bg-gradient-to-t from-black/70 to-transparent">
        <p className="text-white font-medium">{movie.title}</p>
      </div>
    </div>
  );
};
