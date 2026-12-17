import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { eq } from "drizzle-orm";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { FoundryClient } from "@demo/foundry-client";
import { createDb, type Db } from "../db/index.js";
import { credentials } from "../db/schema.js";
import { seed } from "../db/seed.js";
import { CREDITWORTHINESS_CREDENTIAL_TYPE_ID } from "./credential-types.js";
import {
  creditworthinessClaims,
  creditworthinessIssuanceHttp,
  startCreditworthinessIssuance,
} from "./creditworthiness-issuance.js";

let dir: string;
let db: Db;

beforeEach(() => {
  dir = mkdtempSync(path.join(tmpdir(), "bank-creditworthiness-"));
  db = createDb(path.join(dir, "test.db"));
  seed(db);
});

afterEach(() => {
  rmSync(dir, { recursive: true, force: true });
});

/** One recorded admin-API call, so a test can assert on the exact payload. */
interface Capture {
  url: string;
  body: Record<string, unknown>;
}

function stubClient(
  captures: Capture[],
  reply: { status: number; body: unknown },
): FoundryClient {
  const fetchImpl = (async (
    input: string | URL | Request,
    init?: RequestInit,
  ) => {
    captures.push({
      url: String(input),
      body: JSON.parse(String(init?.body ?? "{}")) as Record<string, unknown>,
    });
    return new Response(JSON.stringify(reply.body), {
      status: reply.status,
      headers: { "content-type": "application/json" },
    });
  }) as unknown as typeof fetch;

  return new FoundryClient({
    adminUrl: "http://f:9000",
    adminKey: "k",
    fetchImpl,
  });
}

const offerOk = {
  status: 200,
  body: {
    transaction_id: "tx_creditworthiness_1",
    credential_offer_uri: "openid-credential-offer://?creditworthiness=1",
    dc_api_offer: {
      credential_issuer: "https://foundry.example",
      credential_configuration_ids: [CREDITWORTHINESS_CREDENTIAL_TYPE_ID],
    },
  },
};

const ANNA = {
  keine_negativmerkmale: true,
  einkommen_ueber_1000: true,
  einkommen_ueber_2000: true,
  einkommen_ueber_3500: true,
  einkommen_ueber_5000: false,
};

function rowsFor(userId: string) {
  return db
    .select()
    .from(credentials)
    .where(eq(credentials.userId, userId))
    .all();
}

describe("creditworthinessClaims", () => {
  it("returns Anna's invented values", () => {
    expect(creditworthinessClaims("user_anna")).toStrictEqual(ANNA);
  });

  it("returns Ben's invented values, one income band lower", () => {
    expect(creditworthinessClaims("user_ben")).toStrictEqual({
      ...ANNA,
      einkommen_ueber_3500: false,
    });
  });

  it("returns null for a user the table does not know", () => {
    expect(creditworthinessClaims("user_nobody")).toBeNull();
  });

  it("hands out a copy, so a caller cannot change the next answer", () => {
    const first = creditworthinessClaims("user_anna");
    if (first === null) throw new Error("expected claims");
    first.einkommen_ueber_5000 = true;
    first.keine_negativmerkmale = false;
    expect(creditworthinessClaims("user_anna")).toStrictEqual(ANNA);
  });
});

describe("startCreditworthinessIssuance", () => {
  it("sends exactly the type id and Anna's claims, with no display metadata", async () => {
    const captures: Capture[] = [];
    await startCreditworthinessIssuance(
      db,
      stubClient(captures, offerOk),
      "user_anna",
    );
    expect(captures).toHaveLength(1);
    expect(captures[0]?.body).toStrictEqual({
      credential_type_id: "creditworthiness",
      claims: ANNA,
    });
  });

  it("returns the offer and the DC API rendering, and writes an offered row", async () => {
    const result = await startCreditworthinessIssuance(
      db,
      stubClient([], offerOk),
      "user_anna",
      1234,
    );
    if (!result.ok) throw new Error("expected ok");
    expect(result).toStrictEqual({
      ok: true,
      sessionId: expect.any(String),
      offerUri: "openid-credential-offer://?creditworthiness=1",
      dcApiOffer: offerOk.body.dc_api_offer,
    });
    const rows = rowsFor("user_anna");
    expect(rows).toHaveLength(1);
    expect(rows[0]?.id).toBe(result.sessionId);
    expect(rows[0]).toMatchObject({
      userId: "user_anna",
      cardId: null,
      credentialId: null,
      credentialTypeId: "creditworthiness",
      foundryTxId: "tx_creditworthiness_1",
      state: "offered",
      createdAt: 1234,
    });
  });

  it("refuses an unknown user before writing or calling anything", async () => {
    const captures: Capture[] = [];
    const result = await startCreditworthinessIssuance(
      db,
      stubClient(captures, offerOk),
      "user_nobody",
    );
    expect(result).toStrictEqual({
      ok: false,
      reason: "creditworthiness_data_missing",
    });
    expect(captures).toHaveLength(0);
    expect(db.select().from(credentials).all()).toHaveLength(0);
  });

  it("marks the row failed when foundry refuses", async () => {
    const result = await startCreditworthinessIssuance(
      db,
      stubClient([], { status: 500, body: { error: "boom" } }),
      "user_anna",
    );
    expect(result).toStrictEqual({ ok: false, reason: "foundry_unavailable" });
    const rows = rowsFor("user_anna");
    expect(rows).toHaveLength(1);
    expect(rows[0]?.state).toBe("failed");
    expect(rows[0]?.credentialTypeId).toBe("creditworthiness");
  });

  it("marks the row failed when foundry answers 2xx without an offer link", async () => {
    const result = await startCreditworthinessIssuance(
      db,
      stubClient([], {
        status: 200,
        body: { transaction_id: "tx_creditworthiness_1" },
      }),
      "user_anna",
    );
    expect(result).toStrictEqual({ ok: false, reason: "foundry_unavailable" });
    const rows = rowsFor("user_anna");
    expect(rows).toHaveLength(1);
    expect(rows[0]?.state).toBe("failed");
  });
});

describe("creditworthinessIssuanceHttp", () => {
  it("answers 200 with the offer and no claims", () => {
    const { status, body } = creditworthinessIssuanceHttp({
      ok: true,
      sessionId: "cred_1",
      offerUri: "openid-credential-offer://?x",
      dcApiOffer: { a: 1 },
    });
    expect(status).toBe(200);
    expect(Object.keys(body).sort()).toStrictEqual([
      "dcApiOffer",
      "offerUri",
      "sessionId",
    ]);
    expect(body).toStrictEqual({
      sessionId: "cred_1",
      offerUri: "openid-credential-offer://?x",
      dcApiOffer: { a: 1 },
    });
  });

  it("answers 409 when the customer has no creditworthiness data", () => {
    expect(
      creditworthinessIssuanceHttp({
        ok: false,
        reason: "creditworthiness_data_missing",
      }),
    ).toStrictEqual({
      status: 409,
      body: { error: "creditworthiness_data_missing" },
    });
  });

  it("answers 502 when foundry could not make the offer", () => {
    expect(
      creditworthinessIssuanceHttp({ ok: false, reason: "foundry_unavailable" }),
    ).toStrictEqual({ status: 502, body: { error: "foundry_unavailable" } });
  });
});
