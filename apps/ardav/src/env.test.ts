import { describe, expect, it } from "vitest";
import { parseEnv } from "./env.js";

const SILVER_BULLET = "https://silver-bullet-api.digitallabor.dev/api/requests/age-verification";

describe("parseEnv", () => {
  it("defaults the age-verification endpoint to today's Silver Bullet URL", () => {
    expect(parseEnv({}).AGE_VERIFICATION_REQUEST_URL).toBe(SILVER_BULLET);
  });
  it("accepts an explicit endpoint", () => {
    expect(parseEnv({ AGE_VERIFICATION_REQUEST_URL: "https://x.test/av" }).AGE_VERIFICATION_REQUEST_URL).toBe("https://x.test/av");
  });
  it("rejects a malformed endpoint with a named error", () => {
    expect(() => parseEnv({ AGE_VERIFICATION_REQUEST_URL: "not a url" })).toThrow(/AGE_VERIFICATION_REQUEST_URL/);
  });
  it("treats a missing TMDB key as absent", () => {
    expect(parseEnv({}).TMDB_API_KEY).toBeUndefined();
  });
  it("treats an empty TMDB key as absent, so the .env.example line is harmless", () => {
    expect(parseEnv({ TMDB_API_KEY: "" }).TMDB_API_KEY).toBeUndefined();
  });
  it("keeps a TMDB key that is set", () => {
    expect(parseEnv({ TMDB_API_KEY: "abc" }).TMDB_API_KEY).toBe("abc");
  });
});
