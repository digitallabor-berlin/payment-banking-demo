import type { ArdMovie } from "./movie.js";

/** Shown when the first catalogue fetch fails or comes back empty. Carries no images, so cards render the bundled placeholder. */
export const CLIENT_FALLBACK_MOVIES: ArdMovie[] = [
  { id: "1", title: "Tatort: Der letzte Fall", imageUrl: "", ageRating: "16", duration: "90 Min.", description: "Krimi" },
  { id: "2", title: "Im Visier des Killers", imageUrl: "", ageRating: "16", duration: "88 Min.", description: "Thriller" },
  { id: "3", title: "Dreizehn Leben", imageUrl: "", ageRating: "12", duration: "147 Min.", description: "Drama" },
  { id: "4", title: "Vena", imageUrl: "", ageRating: "12", duration: "95 Min.", description: "Drama" },
  { id: "5", title: "Der Tote aus dem Eis", imageUrl: "", ageRating: "16", duration: "89 Min.", description: "Krimi" },
  { id: "6", title: "Das Mädchen ohne Namen", imageUrl: "", ageRating: "12", duration: "92 Min.", description: "Drama" },
  { id: "7", title: "Polizeiruf 110: Dunkle Zeit", imageUrl: "", ageRating: "16", duration: "88 Min.", description: "Krimi" },
  { id: "8", title: "Krauses Fest", imageUrl: "", ageRating: "6", duration: "90 Min.", description: "Komödie" },
  { id: "9", title: "Der kleine Lord", imageUrl: "", ageRating: "6", duration: "103 Min.", description: "Familie" },
  { id: "10", title: "Swan Song", imageUrl: "", ageRating: "12", duration: "105 Min.", description: "Drama" },
  { id: "11", title: "Verschollen", imageUrl: "", ageRating: "12", duration: "94 Min.", description: "Thriller" },
  { id: "12", title: "Das verschwundene Kind", imageUrl: "", ageRating: "16", duration: "91 Min.", description: "Krimi" },
  { id: "13", title: "Mord mit Aussicht", imageUrl: "", ageRating: "12", duration: "45 Min.", description: "Komödie" },
  { id: "14", title: "Ein starkes Team", imageUrl: "", ageRating: "16", duration: "90 Min.", description: "Krimi" },
  { id: "15", title: "Die Schöne und das Biest", imageUrl: "", ageRating: "6", duration: "95 Min.", description: "Familie" },
  { id: "16", title: "Rosamunde Pilcher: Herbststürme", imageUrl: "", ageRating: "6", duration: "88 Min.", description: "Drama" },
];

/**
 * Builds the catalogue URL for a search term.
 *
 * @param search the raw search box text
 * @returns `/api/movies` for a blank term, else the URL with the trimmed, encoded term
 */
export function moviesUrl(search: string): string {
  const term = search.trim();
  return term ? `/api/movies?search=${encodeURIComponent(term)}` : "/api/movies";
}

/**
 * Decides what the grid shows after a fetch finished.
 *
 * @param fetched the movies the server answered, or null if the request failed
 * @param cached what is already on screen for this search, if anything
 * @returns the movies to show; undefined means keep what is on screen
 */
export function nextMovies(fetched: ArdMovie[] | null, cached: ArdMovie[] | undefined): ArdMovie[] | undefined {
  if (fetched && fetched.length > 0) return fetched;
  return cached ? undefined : CLIENT_FALLBACK_MOVIES;
}

/**
 * Decides what the grid shows the moment the search key changes, before any
 * fetch finishes.
 *
 * @param cached the list cached for the new key, if any
 * @returns the cached list with no skeletons, or an empty list with skeletons
 */
export function screenFor(cached: ArdMovie[] | undefined): { movies: ArdMovie[]; loading: boolean } {
  return cached ? { movies: cached, loading: false } : { movies: [], loading: true };
}
