/** The age thresholds a film can demand: exactly 16 or 18. */
export type RequiredAge = 16 | 18;

/** DCQL credential query id of the accepted SD-JWT age credential. */
export const AV_SDJWT_QUERY_ID = "av_sdjwt";

/** Verifiable credential type of the accepted age credential. */
export const AV_VCT = "https://creds.digitallabor.dev/vct/av";

/**
 * Maps a film's rating to the age a wallet must prove.
 *
 * @param ageRating the title's rating, e.g. "16"; any string is accepted
 * @returns 18 for ratings of 18 and above, 16 for 16 and 17, null for lower or
 *   unparseable ratings (no proof needed)
 */
export function requiredAgeFor(ageRating: string): RequiredAge | null {
  const rating = parseInt(ageRating);
  if (rating >= 18) return 18;
  if (rating >= 16) return 16;
  return null;
}

/**
 * Narrows an untrusted value (e.g. a request body member) to a required age.
 *
 * @param value any value
 * @returns the value when it is the number 16 or 18, otherwise null
 */
export function parseRequiredAge(value: unknown): RequiredAge | null {
  return value === 16 || value === 18 ? value : null;
}

/**
 * Names the claim that attests the given age in the SD-JWT credential.
 *
 * @param age the required age
 * @returns "age_over_16" or "age_over_18"
 */
export function ageClaimName(age: RequiredAge): "age_over_16" | "age_over_18" {
  return age === 18 ? "age_over_18" : "age_over_16";
}

/**
 * Builds the inline DCQL query asking a wallet for one age claim.
 *
 * `meta.vct_values` is load-bearing: foundry skips the vct match when it is
 * absent, so any SD-JWT credential carrying the claim would be accepted. The
 * query deliberately has no `credential_sets` and no mdoc option.
 *
 * @param age the required age
 * @returns the DCQL query object to send as the verification request's query
 */
export function buildAgeQuery(age: RequiredAge): Record<string, unknown> {
  return {
    credentials: [
      {
        id: AV_SDJWT_QUERY_ID,
        format: "dc+sd-jwt",
        meta: { vct_values: [AV_VCT] },
        claims: [{ path: [ageClaimName(age)] }],
      },
    ],
  };
}
