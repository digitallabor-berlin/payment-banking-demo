import { describe, expect, it } from "vitest";
import { parseEnv } from "./env.js";

describe("parseEnv", () => {
  it("defaults the admin URL to the local foundry", () => {
    expect(parseEnv({ FOUNDRY_ADMIN_KEY: "k" }).FOUNDRY_ADMIN_URL).toBe("http://127.0.0.1:9000");
  });

  it("requires the admin key", () => {
    expect(() => parseEnv({})).toThrow(/FOUNDRY_ADMIN_KEY/);
  });

  it("rejects an empty admin key", () => {
    expect(() => parseEnv({ FOUNDRY_ADMIN_KEY: "" })).toThrow(/FOUNDRY_ADMIN_KEY/);
  });

  it("starts the error with the landlord prefix", () => {
    expect(() => parseEnv({})).toThrow(/^Invalid landlord environment configuration/);
  });
});
