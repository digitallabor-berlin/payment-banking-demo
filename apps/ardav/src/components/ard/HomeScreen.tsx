"use client";

import { useState, useMemo, useEffect } from "react";
import { MovieCard } from "./MovieCard.js";
import { useArdMovies } from "@/hooks/useArdMovies.js";
import type { ArdMovie } from "@/lib/movie.js";
import { AGE_FILTERS, matchesAgeFilter } from "@/lib/age.js";
import { Skeleton } from "@/components/ui/skeleton.js";
import { cn } from "@/lib/utils.js";
import { Search, X } from "lucide-react";

interface HomeScreenProps {
  onMovieClick: (movie: ArdMovie) => void;
}

export const HomeScreen = ({ onMovieClick }: HomeScreenProps) => {
  const [selectedFilter, setSelectedFilter] = useState("all");
  const [searchQuery, setSearchQuery] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");

  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedSearch(searchQuery);
    }, 500);
    return () => clearTimeout(timer);
  }, [searchQuery]);

  const { allMovies, loading } = useArdMovies(debouncedSearch);

  const filteredMovies = useMemo(
    () => allMovies.filter((movie) => matchesAgeFilter(movie.ageRating, selectedFilter)),
    [allMovies, selectedFilter],
  );

  return (
    <main className="text-white space-y-6 mb-6">
      <header className="text-center space-y-3 sm:space-y-6">
        <div className="relative">
          <img
            src="/ard-header-img.jpg"
            alt="Filme in der ARD Mediathek"
            className="w-full h-auto max-h-32 sm:max-h-40 md:max-h-48 lg:max-h-56 object-cover object-center"
            loading="lazy"
            decoding="async"
          />
          <div className="absolute bottom-0 left-0 right-0 h-[30%] bg-linear-to-t from-[#0c1428] to-transparent" />
        </div>
        <h1 className="text-xl sm:text-2xl font-bold px-4 sm:px-6">Filme</h1>
        <p className="text-xs sm:text-sm opacity-75 px-4 sm:px-6">
          Entdecke Filme aus der ARD Mediathek
        </p>
      </header>

      <div className="px-6">
        <div className="relative">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-5 h-5 text-white/50" />
          <input
            type="text"
            placeholder="Film suchen..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="w-full bg-white/10 text-white placeholder:text-white/50 rounded-full py-3 pl-10 pr-10 text-sm focus:outline-hidden focus:ring-2 focus:ring-white/30"
          />
          {searchQuery && (
            <button
              onClick={() => setSearchQuery("")}
              className="absolute right-3 top-1/2 -translate-y-1/2 text-white/50 hover:text-white"
            >
              <X className="w-5 h-5" />
            </button>
          )}
        </div>
      </div>

      <div className="px-6">
        <div className="flex gap-2 overflow-x-auto pb-2 scrollbar-hide">
          {AGE_FILTERS.map((filter) => (
            <button
              key={filter.value}
              onClick={() => setSelectedFilter(filter.value)}
              className={cn(
                "px-4 py-2 rounded-full text-sm font-medium whitespace-nowrap transition-colors",
                selectedFilter === filter.value
                  ? "bg-white text-[#0c1428]"
                  : "bg-white/10 text-white hover:bg-white/20"
              )}
            >
              {filter.label}
            </button>
          ))}
        </div>
        <p className="text-xs text-white/60 mt-2">
          {filteredMovies.length} Filme gefunden
        </p>
      </div>

      <section className="px-6">
        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 gap-3">
          {loading
            ? Array.from({ length: 18 }).map((_, i) => (
                <Skeleton
                  key={i}
                  className="w-full aspect-[3/4] rounded-lg bg-[#36415e]"
                />
              ))
            : filteredMovies.map((movie) => (
                <MovieCard
                  key={movie.id}
                  title={movie.title}
                  imageUrl={movie.imageUrl}
                  compact
                  ageRating={movie.ageRating}
                  onClick={() => onMovieClick(movie)}
                />
              ))}
        </div>
      </section>
    </main>
  );
};
