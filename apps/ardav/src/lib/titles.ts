/**
 * Strips the decorations MediathekViewWeb adds to a title — accessibility
 * markers, a "- Spielfilm, Land Jahr" suffix, a trailing year — so the result
 * can be searched on TMDB or compared with another title.
 *
 * @param title a raw MediathekViewWeb title
 * @returns the trimmed title without those decorations
 */
export function cleanTitleForSearch(title: string): string {
  return title
    .replace(/\s*\(Audiodeskription\)/gi, "")
    .replace(/\s*\(Originalversion\s*(mit\s*Untertitel)?\)/gi, "")
    .replace(/\s*\(OV\)/gi, "")
    .replace(/\s*\(AD\)/gi, "")
    .replace(/\s*\(mit Untertitel\)/gi, "")
    .replace(/\s*\(UT\)/gi, "")
    .replace(/\s*\(Hörfassung\)/gi, "")
    .replace(/\s*\(Gebärdensprache\)/gi, "")
    .replace(/\s*\(Englisch\)/gi, "")
    .replace(/\s*\(Französisch\)/gi, "")
    .replace(/\s*\(Deutsch\)/gi, "")
    .replace(/\s*-\s*(Spielfilm|Fernsehfilm|Fernsehkrimi|Drama|Thriller|Komödie),?\s*[A-Za-zÄÖÜäöü/\s]+\d{4}(\s*\([^)]+\))?$/gi, "")
    .replace(/\s*-\s*Spielfilm$/gi, "")
    .replace(/\s*-\s*Fernsehfilm$/gi, "")
    .replace(/\s*\|\s*Spielfilm$/gi, "")
    .replace(/\s*:\s*Spielfilm$/gi, "")
    .replace(/\s*\|\s*Drama$/gi, "")
    .replace(/\s*\(\d{4}\)$/gi, "")
    .trim();
}

/**
 * Reduces a title to lowercase letters and digits so two renderings of one
 * film collapse to the same key.
 *
 * @param title a raw MediathekViewWeb title
 * @returns the de-duplication key
 */
export function normalizeForDedup(title: string): string {
  return cleanTitleForSearch(title)
    .toLowerCase()
    .replace(/[^a-z0-9äöüß]/g, "")
    .trim();
}

/**
 * Decides whether a TMDB result is the film that was searched for: containment
 * of either title, or at least 40% of the searched words (three letters or
 * more) found in the TMDB or original title.
 *
 * @param searchTitle the cleaned MediathekViewWeb title
 * @param tmdbTitle the localised TMDB title
 * @param originalTitle the TMDB original title, when it has one
 * @returns true when the result is accepted as the same film
 */
export function isTitleMatch(searchTitle: string, tmdbTitle: string, originalTitle?: string): boolean {
  const normalize = (s: string) =>
    s
      .toLowerCase()
      .replace(/[^a-z0-9äöüß\s]/g, "")
      .replace(/ä/g, "a")
      .replace(/ö/g, "o")
      .replace(/ü/g, "u")
      .replace(/ß/g, "ss")
      .trim();

  const searchNorm = normalize(searchTitle);
  const tmdbNorm = normalize(tmdbTitle);
  const originalNorm = originalTitle ? normalize(originalTitle) : "";

  if (tmdbNorm.includes(searchNorm) || searchNorm.includes(tmdbNorm)) {
    return true;
  }

  if (originalNorm && (originalNorm.includes(searchNorm) || searchNorm.includes(originalNorm))) {
    return true;
  }

  const searchWords = searchNorm.split(/\s+/).filter((w) => w.length >= 3);
  const tmdbWords = tmdbNorm.split(/\s+/).filter((w) => w.length >= 3);
  const originalWords = originalNorm.split(/\s+/).filter((w) => w.length >= 3);

  const [onlyWord] = searchWords;
  if (onlyWord !== undefined) {
    if (searchWords.length === 1) {
      const matchInTmdb = tmdbWords.some((w) => w.includes(onlyWord) || onlyWord.includes(w));
      const matchInOriginal = originalWords.some((w) => w.includes(onlyWord) || onlyWord.includes(w));
      if (matchInTmdb || matchInOriginal) {
        return true;
      }
    }

    const matchCount = searchWords.filter(
      (w) =>
        tmdbWords.some((tw) => tw.includes(w) || w.includes(tw)) ||
        originalWords.some((ow) => ow.includes(w) || w.includes(ow)),
    ).length;
    return matchCount / searchWords.length >= 0.4;
  }

  return false;
}
