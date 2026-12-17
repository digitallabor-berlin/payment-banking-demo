import { describe, expect, it } from "vitest";
import {
  buildCreditworthinessQuery,
  CREDITWORTHINESS_QUERY_ID,
  CREDITWORTHINESS_VCT,
  REQUIRED_CLAIMS,
} from "./creditworthiness-query.js";

describe("buildCreditworthinessQuery", () => {
  it("asks for exactly the two claims of the creditworthiness credential", () => {
    expect(buildCreditworthinessQuery()).toEqual({
      credentials: [
        {
          id: "creditworthiness",
          format: "dc+sd-jwt",
          meta: { vct_values: ["https://creds.digitallabor.dev/vct/creditworthiness"] },
          claims: [{ path: ["keine_negativmerkmale"] }, { path: ["einkommen_ueber_2000"] }],
        },
      ],
    });
  });

  it("exports the constants the verdict and the query share", () => {
    expect(CREDITWORTHINESS_QUERY_ID).toBe("creditworthiness");
    expect(CREDITWORTHINESS_VCT).toBe("https://creds.digitallabor.dev/vct/creditworthiness");
    expect([...REQUIRED_CLAIMS]).toEqual(["keine_negativmerkmale", "einkommen_ueber_2000"]);
  });
});
