import type { ArdMovie } from "./movie.js";
import {
  fetchMediathekResults,
  mediathekQueries,
  toCatalogueEntries,
  type CatalogueEntry,
} from "./mediathek.js";
import { fetchTmdbData, type TmdbResult } from "./tmdb.js";

/** Poster shown for a search result TMDB has no poster for; served from `public/`. */
export const NO_POSTER_IMAGE = "/kein-bild.svg";

/** Returned only when assembling the catalogue throws; the client has its own list for the usual empty case. */
export const SERVER_FALLBACK_MOVIES: ArdMovie[] = [
  { id: "1", title: "Old Henry", imageUrl: "https://image.tmdb.org/t/p/w500/65M5O4SXVp6T5Q3KMIxV8wnF7vR.jpg", ageRating: "16", duration: "99 Min.", description: "Western" },
  { id: "2", title: "Benedetta", imageUrl: "https://image.tmdb.org/t/p/w500/wsNYQCQv5Pp5vpPMb2yIFqmIc6V.jpg", ageRating: "16", duration: "131 Min.", description: "Drama" },
  { id: "3", title: "Tatort: Der letzte Fall", imageUrl: "https://image.tmdb.org/t/p/w500/6XDVZ8Q8hUNHPmzMNuNfKDZMXgL.jpg", ageRating: "16", duration: "90 Min.", description: "Krimi" },
  { id: "4", title: "Im Visier des Killers", imageUrl: "https://image.tmdb.org/t/p/w500/wXSnajAZ5ppTKa8Z5ztAqv5xIE.jpg", ageRating: "16", duration: "88 Min.", description: "Thriller" },
  { id: "5", title: "Dreizehn Leben", imageUrl: "https://image.tmdb.org/t/p/w500/tzMAmj1CtIzegN9bnYZAdWxrKHM.jpg", ageRating: "12", duration: "147 Min.", description: "Drama" },
  { id: "6", title: "Das Boot", imageUrl: "https://image.tmdb.org/t/p/w500/bS3Fq2g7Hf7xdlJlMxqNhGLGKYB.jpg", ageRating: "12", duration: "149 Min.", description: "Kriegsfilm" },
  { id: "7", title: "Der Untergang", imageUrl: "https://image.tmdb.org/t/p/w500/6F9RMnKGFMT7hRqYL9aGwGhYKTv.jpg", ageRating: "16", duration: "155 Min.", description: "Drama" },
  { id: "8", title: "Good Bye, Lenin!", imageUrl: "https://image.tmdb.org/t/p/w500/4Py5gZDRHuIMGWVjd0gRN5YQBNO.jpg", ageRating: "6", duration: "121 Min.", description: "Komödie" },
  { id: "9", title: "Das Leben der Anderen", imageUrl: "https://image.tmdb.org/t/p/w500/7hkSnaOGMxPKDdU2a1fIg5JZdQh.jpg", ageRating: "12", duration: "137 Min.", description: "Drama" },
  { id: "10", title: "Lola rennt", imageUrl: "https://image.tmdb.org/t/p/w500/1K4f2K06KrJwvpDwsLECiTfXVBp.jpg", ageRating: "12", duration: "81 Min.", description: "Thriller" },
  { id: "11", title: "Der kleine Lord", imageUrl: "https://image.tmdb.org/t/p/w500/qXxm0x9Xaox4m0nK0E9PJkNHuoL.jpg", ageRating: "6", duration: "103 Min.", description: "Familie" },
  { id: "12", title: "Die Welle", imageUrl: "https://image.tmdb.org/t/p/w500/yT0vf5gUiKvT1Z3gXmYwTVqoaYP.jpg", ageRating: "12", duration: "107 Min.", description: "Drama" },
];

const TMDB_BATCH_SIZE = 5;
const TMDB_DEADLINE_MS = 20_000;

/**
 * Joins catalogue entries with their TMDB data. The rating is TMDB's
 * certification, else the entry's keyword guess. Browsing keeps only titles
 * with a poster; searching keeps every title and gives the poster-less ones
 * {@link NO_POSTER_IMAGE}.
 *
 * @param entries entries from MediathekViewWeb
 * @param tmdb TMDB data by entry id; a missing id means no poster and no certification
 * @param isSearch true when the request carried a search term
 * @returns the movies to show
 */
export function assembleCatalogue(
  entries: CatalogueEntry[],
  tmdb: Map<string, TmdbResult>,
  isSearch: boolean,
): ArdMovie[] {
  const movies: ArdMovie[] = [];
  for (const entry of entries) {
    const data = tmdb.get(entry.id);
    const posterUrl = data?.posterUrl || "";
    const ageRating = data?.certification || entry.ageRating;
    if (isSearch) {
      movies.push({ ...entry, imageUrl: posterUrl || NO_POSTER_IMAGE, ageRating });
    } else if (posterUrl) {
      movies.push({ ...entry, imageUrl: posterUrl, ageRating });
    }
  }
  return movies;
}

/**
 * Builds the catalogue for one request: queries MediathekViewWeb, looks each
 * title up on TMDB (only when a key is set, five at a time to stay under its
 * rate limit, all under one 20-second deadline after which the rest get no
 * poster) and assembles the result.
 *
 * @param search the raw search term; surrounding whitespace is trimmed and an empty term means browse
 * @param tmdbApiKey the TMDB key, or undefined to skip TMDB entirely
 * @returns the movies, or the server fallback list with `fallback: true` if anything throws
 */
export async function loadCatalogue(
  search: string,
  tmdbApiKey: string | undefined,
): Promise<{ movies: ArdMovie[]; fallback?: true }> {
  const term = search.trim();
  try {
    const entries = toCatalogueEntries(await fetchMediathekResults(mediathekQueries(term)));

    const tmdb = new Map<string, TmdbResult>();
    if (tmdbApiKey) {
      const deadline = AbortSignal.timeout(TMDB_DEADLINE_MS);
      for (let i = 0; i < entries.length; i += TMDB_BATCH_SIZE) {
        const batch = entries.slice(i, i + TMDB_BATCH_SIZE);
        const results = await Promise.all(batch.map((entry) => fetchTmdbData(entry.title, tmdbApiKey, deadline)));
        batch.forEach((entry, index) => {
          const result = results[index];
          if (result) tmdb.set(entry.id, result);
        });
      }
    }

    return { movies: assembleCatalogue(entries, tmdb, term !== "") };
  } catch {
    return { movies: SERVER_FALLBACK_MOVIES, fallback: true };
  }
}
