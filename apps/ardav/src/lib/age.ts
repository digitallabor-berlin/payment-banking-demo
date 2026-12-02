/** The age chips on the home screen; "all" is the unfiltered view. */
export const AGE_FILTERS = [
  { label: "Alle", value: "all" },
  { label: "FSK 0", value: "0" },
  { label: "FSK 6", value: "6" },
  { label: "FSK 12", value: "12" },
  { label: "FSK 16", value: "16" },
  { label: "FSK 18", value: "18" },
] as const;

/**
 * Tells whether a title with this rating is shown under the selected chip.
 *
 * @param ageRating the title's rating, e.g. "16"
 * @param filter an {@link AGE_FILTERS} value
 * @returns true for "all", or when both parse to the same number
 */
export function matchesAgeFilter(ageRating: string, filter: string): boolean {
  if (filter === "all") return true;
  return parseInt(ageRating) === parseInt(filter);
}

/**
 * Tells whether playing a title needs a wallet age proof.
 *
 * @param ageRating the title's rating, e.g. "16"
 * @returns true for 16 and above; false for lower or unparseable ratings
 */
export function requiresAgeVerification(ageRating: string): boolean {
  return parseInt(ageRating) >= 16;
}
