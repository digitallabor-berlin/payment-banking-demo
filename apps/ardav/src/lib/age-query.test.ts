import { describe, expect, it } from "vitest";
import { AGE_FILTERS, requiresAgeVerification } from "./age.js";
import { ageClaimName, buildAgeQuery, parseRequiredAge, requiredAgeFor } from "./age-query.js";

describe("requiredAgeFor", () => {
  it.each([
    ["16", 16],
    ["18", 18],
    ["17", 16],
    ["21", 18],
    ["12", null],
    ["0", null],
    ["", null],
    ["abc", null],
  ])("maps %j to %j", (rating, expected) => {
    expect(requiredAgeFor(rating)).toBe(expected);
  });

  it.each(AGE_FILTERS.map((f) => f.value))(
    "agrees with requiresAgeVerification for filter %s",
    (value) => {
      expect(requiredAgeFor(value) !== null).toBe(requiresAgeVerification(value));
    },
  );
});

describe("parseRequiredAge", () => {
  it.each([
    [16, 16],
    [18, 18],
    [17, null],
    ["16", null],
    [16.5, null],
    [null, null],
    [undefined, null],
  ])("maps %j to %j", (value, expected) => {
    expect(parseRequiredAge(value)).toBe(expected);
  });
});

describe("ageClaimName", () => {
  it("names the claim per age", () => {
    expect(ageClaimName(16)).toBe("age_over_16");
    expect(ageClaimName(18)).toBe("age_over_18");
  });
});

describe("buildAgeQuery", () => {
  it.each([16, 18] as const)("builds exactly the SD-JWT query for %i", (age) => {
    expect(buildAgeQuery(age)).toEqual({
      credentials: [
        {
          id: "av_sdjwt",
          format: "dc+sd-jwt",
          meta: { vct_values: ["https://creds.digitallabor.dev/vct/av"] },
          claims: [{ path: [`age_over_${age}`] }],
        },
      ],
    });
  });

  it("carries no credential_sets and no mdoc", () => {
    const json = JSON.stringify(buildAgeQuery(18));
    expect(json).not.toContain("credential_sets");
    expect(json).not.toContain("mso_mdoc");
    expect(json).not.toContain("eu.europa.ec.av.1");
  });
});
