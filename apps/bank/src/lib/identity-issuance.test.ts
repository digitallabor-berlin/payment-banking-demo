import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { eq } from "drizzle-orm";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { FoundryClient } from "@demo/foundry-client";
import { createDb, type Db } from "../db/index.js";
import { credentials, users, type User } from "../db/schema.js";
import { seed } from "../db/seed.js";
import {
  BANK_ID_CREDENTIAL_TYPE_ID,
  PID_CREDENTIAL_TYPE_ID,
  type IdentityCredentialTypeId,
} from "./credential-types.js";
import {
  bankIdClaims,
  identityIssuanceHttp,
  parsePidSource,
  pidClaims,
  startIdentityIssuance,
} from "./identity-issuance.js";

let dir: string;
let db: Db;

beforeEach(() => {
  dir = mkdtempSync(path.join(tmpdir(), "bank-identity-"));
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

function offerOkFor(typeId: string) {
  return {
    status: 200,
    body: {
      transaction_id: "tx_identity_1",
      credential_offer_uri: "openid-credential-offer://?identity=1",
      dc_api_offer: {
        credential_issuer: "https://foundry.example",
        credential_configuration_ids: [typeId],
      },
    },
  };
}

function userRow(id: string): User {
  const row = db.select().from(users).where(eq(users.id, id)).get();
  if (!row) throw new Error(`no fixture user ${id}`);
  return row;
}

function rowsFor(userId: string) {
  return db
    .select()
    .from(credentials)
    .where(eq(credentials.userId, userId))
    .all();
}

describe("pidClaims", () => {
  it("builds the spec's PID claims for Anna", () => {
    expect(pidClaims(userRow("user_anna"))).toEqual({
      given_name: "Anna",
      family_name: "Schmidt",
      birthdate: "1988-04-12",
      place_of_birth: { locality: "Hamburg" },
      address: {
        street_address: "Lindenweg 5",
        postal_code: "20095",
        locality: "Hamburg",
        country: "DE",
      },
      nationalities: ["DE"],
    });
  });

  // foundry only checks that a required top-level key is PRESENT, and a key
  // holding null is present, so this guard is the only thing standing between
  // a NULL column and an issued PID carrying a null claim.
  it.each([
    "givenName",
    "familyName",
    "birthdate",
    "placeOfBirth",
    "nationality",
  ] as const)("returns null when %s is missing", (field) => {
    expect(pidClaims({ ...userRow("user_anna"), [field]: null })).toBeNull();
  });

  it.each(["", "   "])("treats a blank value (%j) as missing", (blank) => {
    expect(pidClaims({ ...userRow("user_anna"), givenName: blank })).toBeNull();
  });

  it.each(["streetAddress", "postalCode", "locality", "country"] as const)(
    "leaves the whole address out when %s is missing",
    (field) => {
      const anna = userRow("user_anna");
      const { address: _address, ...rest } = pidClaims(anna) ?? {};
      expect(pidClaims({ ...anna, [field]: null })).toEqual(rest);
      expect(pidClaims({ ...anna, [field]: " " })).toEqual(rest);
    },
  );
});

describe("bankIdClaims", () => {
  it("builds the spec's Bank-ID claims for Ben", () => {
    expect(bankIdClaims(userRow("user_ben"))).toEqual({
      given_name: "Ben",
      family_name: "Müller",
      birthdate: "1979-11-03",
      address: {
        street_address: "Ahornstraße 21",
        postal_code: "80331",
        locality: "München",
        country: "DE",
      },
      nationalities: ["DE"],
    });
  });

  it.each([
    "givenName",
    "familyName",
    "birthdate",
    "streetAddress",
    "postalCode",
    "locality",
    "country",
    "nationality",
  ] as const)("returns null when %s is missing", (field) => {
    expect(bankIdClaims({ ...userRow("user_ben"), [field]: null })).toBeNull();
  });

  it.each(["", "   "])("treats a blank value (%j) as missing", (blank) => {
    expect(bankIdClaims({ ...userRow("user_ben"), locality: blank })).toBeNull();
  });

  it("ignores the place of birth, which a Bank-ID does not carry", () => {
    const ben = userRow("user_ben");
    expect(bankIdClaims({ ...ben, placeOfBirth: null })).toEqual(
      bankIdClaims(ben),
    );
  });
});

describe.each<IdentityCredentialTypeId>([
  PID_CREDENTIAL_TYPE_ID,
  BANK_ID_CREDENTIAL_TYPE_ID,
])(
  "startIdentityIssuance (%s)",
  (typeId) => {
    const offerOk = offerOkFor(typeId);

    it("returns the offer, its DC API rendering and exactly the claims sent", async () => {
      const captures: Capture[] = [];
      const result = await startIdentityIssuance(
        db,
        stubClient(captures, offerOk),
        "user_anna",
        typeId,
      );
      expect(result).toEqual({
        ok: true,
        sessionId: expect.any(String),
        offerUri: "openid-credential-offer://?identity=1",
        dcApiOffer: offerOk.body.dc_api_offer,
        claims: expect.any(Object),
      });
      expect(result.ok && result.claims).toEqual(captures[0]?.body.claims);
    });

    it("asks foundry for the credential_type_id it was given", async () => {
      const captures: Capture[] = [];
      await startIdentityIssuance(
        db,
        stubClient(captures, offerOk),
        "user_anna",
        typeId,
      );
      expect(captures).toHaveLength(1);
      expect(captures[0]?.body.credential_type_id).toBe(typeId);
    });

    it("sends no display metadata at all", async () => {
      const captures: Capture[] = [];
      await startIdentityIssuance(
        db,
        stubClient(captures, offerOk),
        "user_anna",
        typeId,
      );
      expect(captures[0]?.body).not.toHaveProperty("offer_display");
      expect(captures[0]?.body).not.toHaveProperty(
        "credential_response_display",
      );
    });

    it("writes an offered row with no card, no join key, and this type", async () => {
      const result = await startIdentityIssuance(
        db,
        stubClient([], offerOk),
        "user_anna",
        typeId,
        1234,
      );
      if (!result.ok) throw new Error("expected ok");
      const row = db
        .select()
        .from(credentials)
        .where(eq(credentials.id, result.sessionId))
        .get();
      expect(row).toMatchObject({
        userId: "user_anna",
        cardId: null,
        credentialId: null,
        credentialTypeId: typeId,
        foundryTxId: "tx_identity_1",
        state: "offered",
        createdAt: 1234,
      });
    });

    it("marks the row failed when foundry refuses", async () => {
      const result = await startIdentityIssuance(
        db,
        stubClient([], { status: 500, body: { error: "boom" } }),
        "user_anna",
        typeId,
      );
      expect(result).toEqual({ ok: false, reason: "foundry_unavailable" });
      const rows = rowsFor("user_anna");
      expect(rows).toHaveLength(1);
      expect(rows[0]?.state).toBe("failed");
      expect(rows[0]?.credentialTypeId).toBe(typeId);
    });

    it("marks the row failed when foundry answers 2xx without an offer link", async () => {
      const result = await startIdentityIssuance(
        db,
        stubClient([], { status: 200, body: { transaction_id: "tx_identity_1" } }),
        "user_anna",
        typeId,
      );
      expect(result).toEqual({ ok: false, reason: "foundry_unavailable" });
      const rows = rowsFor("user_anna");
      expect(rows).toHaveLength(1);
      expect(rows[0]?.state).toBe("failed");
    });

    it("refuses a customer without identity data before writing or calling anything", async () => {
      db.insert(users)
        .values({
          id: "user_x",
          username: "x",
          passwordHash: "h",
          displayName: "X",
        })
        .run();
      const captures: Capture[] = [];
      const result = await startIdentityIssuance(
        db,
        stubClient(captures, offerOk),
        "user_x",
        typeId,
      );
      expect(result).toEqual({ ok: false, reason: "identity_data_missing" });
      expect(captures).toHaveLength(0);
      expect(rowsFor("user_x")).toHaveLength(0);
    });

    it("refuses a session whose user row is gone, before writing or calling anything", async () => {
      const captures: Capture[] = [];
      const result = await startIdentityIssuance(
        db,
        stubClient(captures, offerOk),
        "user_gone",
        typeId,
      );
      expect(result).toEqual({ ok: false, reason: "identity_data_missing" });
      expect(captures).toHaveLength(0);
      expect(db.select().from(credentials).all()).toHaveLength(0);
    });

    it("refuses a customer missing only a shared field, before writing or calling anything", async () => {
      db.update(users)
        .set({ givenName: null })
        .where(eq(users.id, "user_anna"))
        .run();
      const captures: Capture[] = [];
      const result = await startIdentityIssuance(
        db,
        stubClient(captures, offerOk),
        "user_anna",
        typeId,
      );
      expect(result).toEqual({ ok: false, reason: "identity_data_missing" });
      expect(captures).toHaveLength(0);
      expect(rowsFor("user_anna")).toHaveLength(0);
    });

    it("refuses a customer whose shared field is blank, before writing or calling anything", async () => {
      db.update(users)
        .set({ familyName: " " })
        .where(eq(users.id, "user_anna"))
        .run();
      const captures: Capture[] = [];
      const result = await startIdentityIssuance(
        db,
        stubClient(captures, offerOk),
        "user_anna",
        typeId,
      );
      expect(result).toEqual({ ok: false, reason: "identity_data_missing" });
      expect(captures).toHaveLength(0);
      expect(rowsFor("user_anna")).toHaveLength(0);
    });

    it("sends Ben's umlauts and ß to foundry as they are", async () => {
      const captures: Capture[] = [];
      await startIdentityIssuance(
        db,
        stubClient(captures, offerOk),
        "user_ben",
        typeId,
      );
      const claims = captures[0]?.body.claims as Record<string, unknown>;
      expect(claims.family_name).toBe("Müller");
      if (typeId === BANK_ID_CREDENTIAL_TYPE_ID) {
        expect(claims.address).toMatchObject({
          street_address: "Ahornstraße 21",
          locality: "München",
        });
      } else {
        expect(claims.place_of_birth).toEqual({ locality: "München" });
      }
    });
  },
);

describe("parsePidSource", () => {
  function post(body?: string): Request {
    return new Request("http://bank.test/api/credentials/pid", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body,
    });
  }

  it("accepts the simulated eID scan", async () => {
    expect(await parsePidSource(post(JSON.stringify({ source: "eid" })))).toBe(
      "eid",
    );
  });

  it.each([
    ["the reserved in-person source", JSON.stringify({ source: "in_person" })],
    ["a number", JSON.stringify({ source: 1 })],
    ["a missing source", JSON.stringify({})],
    ["a JSON array", JSON.stringify(["eid"])],
    ["JSON null", "null"],
    ["a body that is not JSON", "not json"],
  ])("refuses %s", async (_name, body) => {
    expect(await parsePidSource(post(body))).toBe("unsupported");
  });

  it("refuses an empty body", async () => {
    expect(await parsePidSource(post())).toBe("unsupported");
  });
});

describe("identityIssuanceHttp", () => {
  it("answers 200 with the offer and the claims", () => {
    const claims = { given_name: "Anna" };
    expect(
      identityIssuanceHttp({
        ok: true,
        sessionId: "cred_1",
        offerUri: "openid-credential-offer://?x",
        dcApiOffer: { a: 1 },
        claims,
      }),
    ).toEqual({
      status: 200,
      body: {
        sessionId: "cred_1",
        offerUri: "openid-credential-offer://?x",
        dcApiOffer: { a: 1 },
        claims,
      },
    });
  });

  it("answers 409 when the customer has no identity data", () => {
    expect(
      identityIssuanceHttp({ ok: false, reason: "identity_data_missing" }),
    ).toEqual({ status: 409, body: { error: "identity_data_missing" } });
  });

  it("answers 502 when foundry could not make the offer", () => {
    expect(
      identityIssuanceHttp({ ok: false, reason: "foundry_unavailable" }),
    ).toEqual({ status: 502, body: { error: "foundry_unavailable" } });
  });
});
