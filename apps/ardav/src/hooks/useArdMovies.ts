"use client";

import { useEffect, useState } from "react";
import { moviesUrl, nextMovies, screenFor } from "@/lib/client-catalogue.js";
import type { ArdMovie } from "@/lib/movie.js";

// Module-level so going back to the list does not flash skeletons.
const moviesCache = new Map<string, ArdMovie[]>();

async function fetchMovies(search: string): Promise<ArdMovie[] | null> {
  try {
    const response = await fetch(moviesUrl(search));
    if (!response.ok) return null;
    const data = (await response.json()) as { movies?: ArdMovie[] };
    return data.movies ?? null;
  } catch (err) {
    console.error("Error fetching ARD movies:", err);
    return null;
  }
}

/**
 * Loads the catalogue for a search term from `/api/movies`.
 *
 * @param searchQuery the debounced search text; blank browses
 * @returns the movies on screen and whether the first load is still running
 */
export const useArdMovies = (searchQuery: string) => {
  const cacheKey = searchQuery.trim();
  const initial = screenFor(moviesCache.get(cacheKey));
  const [movies, setMovies] = useState<ArdMovie[]>(initial.movies);
  const [loading, setLoading] = useState(initial.loading);

  useEffect(() => {
    let cancelled = false;
    const load = async () => {
      const current = screenFor(moviesCache.get(cacheKey));
      setMovies(current.movies);
      setLoading(current.loading);
      const fetched = await fetchMovies(cacheKey);
      const next = nextMovies(fetched, moviesCache.get(cacheKey));
      if (next) {
        moviesCache.set(cacheKey, next);
        if (!cancelled) setMovies(next);
      }
      if (!cancelled) setLoading(false);
    };
    void load();
    return () => {
      cancelled = true;
    };
  }, [cacheKey]);

  return { allMovies: movies, loading };
};
