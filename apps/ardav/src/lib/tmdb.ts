import { cleanTitleForSearch, isTitleMatch } from "./titles.js";

/** What TMDB knows about a title: a poster URL and a German-style FSK rating, each empty when unknown. */
export interface TmdbResult {
  posterUrl: string;
  certification: string;
}

const EMPTY_RESULT: TmdbResult = { posterUrl: "", certification: "" };
const US_TO_FSK: Record<string, string> = { G: "0", PG: "6", "PG-13": "12", R: "16", "NC-17": "18" };

interface ReleaseCountry {
  iso_3166_1?: string;
  release_dates?: Array<{ certification?: string }>;
}

function firstCertification(country: ReleaseCountry | undefined, map: (c: string) => string | undefined): string {
  for (const rd of country?.release_dates ?? []) {
    if (rd.certification) {
      const mapped = map(rd.certification);
      if (mapped) return mapped;
    }
  }
  return "";
}

/**
 * Reads an FSK rating out of a TMDB `release_dates` response: the first
 * non-empty German certification, else the first US one that maps to an FSK
 * value.
 *
 * @param releaseDates the parsed JSON body of `movie/{id}/release_dates`
 * @returns "0", "6", "12", "16" or "18" (or any German certification TMDB carries); "" when there is none
 */
export function pickCertification(releaseDates: unknown): string {
  const results = (releaseDates as { results?: ReleaseCountry[] } | null)?.results;
  if (!Array.isArray(results)) return "";
  const german = firstCertification(
    results.find((r) => r.iso_3166_1 === "DE"),
    (c) => c,
  );
  if (german) return german;
  return firstCertification(
    results.find((r) => r.iso_3166_1 === "US"),
    (c) => US_TO_FSK[c],
  );
}

async function fetchCertification(movieId: number, apiKey: string, signal?: AbortSignal): Promise<string> {
  try {
    const response = await fetch(`https://api.themoviedb.org/3/movie/${movieId}/release_dates?api_key=${apiKey}`, { signal });
    if (!response.ok) return "";
    return pickCertification(await response.json());
  } catch {
    return "";
  }
}

const posterUrl = (path: string) => `https://image.tmdb.org/t/p/w500${path}`;

interface MovieHit {
  id: number;
  title?: string;
  original_title?: string;
  poster_path?: string | null;
}

interface TvHit {
  name?: string;
  original_name?: string;
  poster_path?: string | null;
}

/**
 * Looks a title up on TMDB — movies first, then TV — and returns the poster
 * and, for a movie, its certification. Any failure (non-2xx, rate limit,
 * network error, no match) yields empty strings rather than throwing, so one
 * bad lookup never breaks the catalogue.
 *
 * @param title a raw MediathekViewWeb title; it is cleaned before searching
 * @param apiKey the TMDB v3 API key
 * @param signal aborts the lookup, which then answers empty; none by default
 * @returns the poster URL and certification, each "" when unknown
 */
export async function fetchTmdbData(title: string, apiKey: string, signal?: AbortSignal): Promise<TmdbResult> {
  try {
    const cleanedTitle = cleanTitleForSearch(title);
    const query = encodeURIComponent(cleanedTitle);

    const movieResponse = await fetch(
      `https://api.themoviedb.org/3/search/movie?query=${query}&api_key=${apiKey}&language=de-DE&include_adult=false`,
      { signal },
    );
    if (movieResponse.ok) {
      const data = (await movieResponse.json()) as { results?: MovieHit[] };
      const results = data.results ?? [];
      for (const result of results) {
        if (result.poster_path && isTitleMatch(cleanedTitle, result.title || "", result.original_title || "")) {
          return {
            posterUrl: posterUrl(result.poster_path),
            certification: await fetchCertification(result.id, apiKey, signal),
          };
        }
      }

      const first = results[0];
      if (first?.poster_path) {
        const firstTitle = (first.title || first.original_title || "").toLowerCase();
        const searchStart = cleanedTitle.toLowerCase().substring(0, 5);
        if (firstTitle.startsWith(searchStart) || firstTitle.includes(cleanedTitle.toLowerCase())) {
          return {
            posterUrl: posterUrl(first.poster_path),
            certification: await fetchCertification(first.id, apiKey, signal),
          };
        }
      }
    }

    // Some ARD content is a TV movie; TV results have no certification endpoint here.
    const tvResponse = await fetch(
      `https://api.themoviedb.org/3/search/tv?query=${query}&api_key=${apiKey}&language=de-DE`,
      { signal },
    );
    if (tvResponse.ok) {
      const data = (await tvResponse.json()) as { results?: TvHit[] };
      for (const result of data.results ?? []) {
        if (result.poster_path && isTitleMatch(cleanedTitle, result.name || "", result.original_name || "")) {
          return { posterUrl: posterUrl(result.poster_path), certification: "" };
        }
      }
    }

    return EMPTY_RESULT;
  } catch {
    return EMPTY_RESULT;
  }
}
