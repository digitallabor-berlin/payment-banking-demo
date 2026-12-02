import { guessAgeRating } from "./age-guess.js";
import type { ArdMovie } from "./movie.js";
import { cleanTitleForSearch, normalizeForDedup } from "./titles.js";

/** A film as MediathekViewWeb describes it, before TMDB adds a poster and a certified rating. */
export type CatalogueEntry = Omit<ArdMovie, "imageUrl">;

type Field = "title" | "topic" | "channel";

const field = (fields: Field[], query: string) => ({ fields, query });

function body(queries: Array<ReturnType<typeof field>>, size: number, durationMin?: number): object {
  return {
    queries,
    sortBy: "timestamp",
    sortOrder: "desc",
    future: false,
    offset: 0,
    size,
    ...(durationMin === undefined ? {} : { duration_min: durationMin }),
  };
}

const FILM_MIN = 1800;
const BROWSE_MIN = 2700;

/**
 * Builds the MediathekViewWeb query bodies: a title query and a topic query for
 * a search, or the fixed set of genre queries for browsing.
 *
 * @param search the search term, already trimmed; "" means browse
 * @returns the bodies to POST, in the order they are run
 */
export function mediathekQueries(search: string): object[] {
  if (search) {
    return [
      body([field(["title"], search)], 200, FILM_MIN),
      body([field(["topic"], search)], 100, FILM_MIN),
    ];
  }
  return [
    body([field(["topic"], "Film")], 100, BROWSE_MIN),
    body([field(["topic"], "Spielfilm")], 100, BROWSE_MIN),
    body([field(["topic"], "Fernsehfilm")], 50, BROWSE_MIN),
    body([field(["topic"], "Krimi")], 50, BROWSE_MIN),
    body([field(["topic"], "Tatort")], 30),
    body([field(["topic"], "Polizeiruf")], 30),
    body([field(["topic"], "Thriller")], 50, BROWSE_MIN),
    body([field(["topic"], "Drama")], 50, BROWSE_MIN),
    body([field(["topic"], "Komödie")], 50, BROWSE_MIN),
    body([field(["topic"], "Heimatfilm")], 30, BROWSE_MIN),
    body([field(["topic"], "Liebe")], 30, BROWSE_MIN),
    body([field(["title", "topic"], "Rosamunde Pilcher")], 20),
    body([field(["title", "topic"], "Inga Lindström")], 20),
    body([field(["topic"], "Action")], 30, BROWSE_MIN),
    body([field(["channel"], "ARTE"), field(["topic"], "Spielfilm")], 50, BROWSE_MIN),
    body([field(["topic"], "Thriller")], 40, BROWSE_MIN),
    body([field(["topic"], "Kino")], 40, BROWSE_MIN),
    body([field(["topic"], "Europäischer Film")], 30, BROWSE_MIN),
  ];
}

/**
 * Runs the queries one after another against mediathekviewweb.de and
 * concatenates their results. A query that throws or answers non-2xx is
 * skipped, so the site being down yields an empty list rather than an error.
 *
 * All queries share one deadline, so a host that accepts connections and then
 * stalls costs at most that long, not one timeout per query.
 *
 * @param queries bodies from {@link mediathekQueries}
 * @param signal aborts every remaining query; defaults to 15 seconds in total
 * @returns the raw result items of every query that succeeded before the deadline
 */
export async function fetchMediathekResults(
  queries: object[],
  signal: AbortSignal = AbortSignal.timeout(15_000),
): Promise<unknown[]> {
  const all: unknown[] = [];
  for (const queryBody of queries) {
    try {
      const response = await fetch("https://mediathekviewweb.de/api/query", {
        method: "POST",
        headers: { "Content-Type": "text/plain" },
        body: JSON.stringify(queryBody),
        signal,
      });
      if (response.ok) {
        const data = (await response.json()) as { result?: { results?: unknown[] } };
        if (data.result?.results) {
          all.push(...data.result.results);
        }
      }
    } catch {
      // A failed query only shrinks the catalogue.
    }
  }
  return all;
}

const SERIES_PATTERNS = [
  /\bstaffel\s*\d+/i,
  /\bs\d+\s*e\d+/i,
  /\bfolge\s*\d+/i,
  /\bepisode\s*\d+/i,
  /\bteil\s*\d+\s*von\s*\d+/i,
  /\(\d+\/\d+\)/,
  /\(\d+\)/,
  /\bserie\b/i,
  /\bstaffel\b/i,
];

const MAX_ENTRIES = 150;
const MIN_DURATION_SECONDS = 1800;

const text = (value: unknown): string => (typeof value === "string" ? value : "");

/**
 * Turns raw MediathekViewWeb items into catalogue entries: drops anything under
 * 30 minutes, series and episodes and repeats of an earlier title, guesses an
 * age rating, and stops at 150 entries.
 *
 * @param results raw items from {@link fetchMediathekResults}
 * @returns at most 150 entries, in result order
 */
export function toCatalogueEntries(results: unknown[]): CatalogueEntry[] {
  const entries: CatalogueEntry[] = [];
  const seenTitles = new Set<string>();

  for (const raw of results) {
    const item = raw as Record<string, unknown>;
    const duration = item.duration as number | undefined;
    if (duration && duration < MIN_DURATION_SECONDS) continue;

    const title = text(item.title);
    const topic = text(item.topic);

    const combined = `${title} ${topic}`;
    if (SERIES_PATTERNS.some((pattern) => pattern.test(combined))) continue;

    const normalizedTitle = normalizeForDedup(title);
    if (seenTitles.has(normalizedTitle)) continue;
    seenTitles.add(normalizedTitle);

    entries.push({
      id: text(item.id) || `movie-${entries.length}`,
      title: cleanTitleForSearch(title) || topic || "Unbekannter Film",
      ageRating: guessAgeRating(title, topic),
      videoUrl: text(item.url_video_hd) || text(item.url_video) || text(item.url_video_low) || text(item.url_video_small),
      websiteUrl: text(item.url_website),
      duration: duration ? `${Math.floor(duration / 60)} Min.` : undefined,
      description: text(item.description) || topic,
    });

    if (entries.length >= MAX_ENTRIES) break;
  }

  return entries;
}
