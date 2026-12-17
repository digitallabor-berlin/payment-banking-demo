import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    environment: "node",
    include: ["src/**/*.test.ts"],
    env: {
      FOUNDRY_ADMIN_URL: "http://foundry.test:9000",
      FOUNDRY_ADMIN_KEY: "test-admin-key",
    },
  },
  resolve: {
    alias: { "@": new URL("./src/", import.meta.url).pathname },
  },
});
