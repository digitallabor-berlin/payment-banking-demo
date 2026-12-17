/** The DCQL credential query id the landlord asks for and reads the answer under. */
export const CREDITWORTHINESS_QUERY_ID = "creditworthiness";

/** The verifiable credential type of the creditworthiness credential. */
export const CREDITWORTHINESS_VCT = "https://creds.digitallabor.dev/vct/creditworthiness";

/** The two flat boolean claims that must both be `true` for a proof to count. */
export const REQUIRED_CLAIMS = ["keine_negativmerkmale", "einkommen_ueber_2000"] as const;

/**
 * Builds the inline DCQL query asking for the creditworthiness credential.
 *
 * @returns a DCQL query requesting exactly the two {@link REQUIRED_CLAIMS} of
 *   a `dc+sd-jwt` credential of type {@link CREDITWORTHINESS_VCT}
 */
export function buildCreditworthinessQuery(): Record<string, unknown> {
  return {
    credentials: [
      {
        id: CREDITWORTHINESS_QUERY_ID,
        format: "dc+sd-jwt",
        meta: { vct_values: [CREDITWORTHINESS_VCT] },
        claims: REQUIRED_CLAIMS.map((claim) => ({ path: [claim] })),
      },
    ],
  };
}
