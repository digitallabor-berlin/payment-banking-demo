import { describe, expect, it } from "vitest";
import { parseEnv } from "./env.js";

const base = { FOUNDRY_ADMIN_KEY: "k" };

describe("parseEnv", () => {
  it("no longer knows the Silver Bullet endpoint", () => {
    expect(parseEnv({ ...base, AGE_VERIFICATION_REQUEST_URL: "https://x.test" })).not.toHaveProperty("AGE_VERIFICATION_REQUEST_URL");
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
