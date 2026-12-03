import { describe, expect, it } from "vitest";
import { parseEnv } from "./env.js";

const SILVER_BULLET = "https://silver-bullet-api.digitallabor.dev/api/requests/age-verification";

const base = { FOUNDRY_ADMIN_KEY: "k" };

describe("parseEnv", () => {
  it("defaults the age-verification endpoint to today's Silver Bullet URL", () => {
    expect(parseEnv(base).AGE_VERIFICATION_REQUEST_URL).toBe(SILVER_BULLET);
  });
  it("accepts an explicit endpoint", () => {
    expect(parseEnv({ ...base, AGE_VERIFICATION_REQUEST_URL: "https://x.test/av" }).AGE_VERIFICATION_REQUEST_URL).toBe("https://x.test/av");
  });
  it("rejects a malformed endpoint with a named error", () => {
    expect(() => parseEnv({ ...base, AGE_VERIFICATION_REQUEST_URL: "not a url" })).toThrow(/AGE_VERIFICATION_REQUEST_URL/);
  });
  it("treats a missing TMDB key as absent", () => {
    expect(parseEnv(base).TMDB_API_KEY).toBeUndefined();
  });
  it("treats an empty TMDB key as absent, so the .env.example line is harmless", () => {
    expect(parseEnv({ ...base, TMDB_API_KEY: "" }).TMDB_API_KEY).toBeUndefined();
  });
  it("keeps a TMDB key that is set", () => {
    expect(parseEnv({ ...base, TMDB_API_KEY: "abc" }).TMDB_API_KEY).toBe("abc");
  });
  it("defaults the foundry admin URL to the local admin listener", () => {
    expect(parseEnv(base).FOUNDRY_ADMIN_URL).toBe("http://127.0.0.1:9000");
  });
  it("requires the foundry admin key, naming it", () => {
    expect(() => parseEnv({})).toThrow(/FOUNDRY_ADMIN_KEY/);
  });
  it("rejects an empty foundry admin key", () => {
    expect(() => parseEnv({ FOUNDRY_ADMIN_KEY: "" })).toThrow(/FOUNDRY_ADMIN_KEY/);
  });
  it("rejects a malformed foundry admin URL, naming it", () => {
    expect(() => parseEnv({ ...base, FOUNDRY_ADMIN_URL: "nope" })).toThrow(/FOUNDRY_ADMIN_URL/);
  });
});
