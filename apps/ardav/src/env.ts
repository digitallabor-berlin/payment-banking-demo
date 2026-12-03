import { z } from "zod";

const schema = z.object({
  FOUNDRY_ADMIN_URL: z.string().url().default("http://127.0.0.1:9000"),
  FOUNDRY_ADMIN_KEY: z.string().min(1),
  AGE_VERIFICATION_REQUEST_URL: z
    .string()
    .url()
    .default("https://silver-bullet-api.digitallabor.dev/api/requests/age-verification"),
  TMDB_API_KEY: z.preprocess((v) => (v === "" ? undefined : v), z.string().min(1).optional()),
});

export type Env = z.infer<typeof schema>;

/** Exported separately from `env` so tests can exercise validation. */
export function parseEnv(raw: Record<string, string | undefined>): Env {
  const result = schema.safeParse(raw);
  if (!result.success) {
    const detail = result.error.issues
      .map((issue) => `${issue.path.join(".")}: ${issue.message}`)
      .join("; ");
    throw new Error(`Invalid ardav environment configuration — ${detail}`);
  }
  return result.data;
}

/** Validated at module load; `instrumentation.ts` forces that to happen at server boot. */
export const env: Env = parseEnv(process.env);
