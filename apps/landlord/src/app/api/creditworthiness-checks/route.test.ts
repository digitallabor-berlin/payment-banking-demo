/**
 * The wire contract of the three creditworthiness-check routes, asserted on
 * parsed JSON. A route body is a hand-maintained projection, and
 * `JSON.stringify` silently drops `undefined`, so member sets are compared
 * exactly rather than as subsets.
 */

import { beforeEach, describe, expect, it, vi } from "vitest";
import { buildCreditworthinessQuery } from "@/lib/creditworthiness-query.js";

/** `vi.hoisted` because the `vi.mock` factory is lifted above the imports. */
const foundryStub = vi.hoisted(() => ({
  replies: [] as Array<{ status: number; body: unknown }>,
  sent: [] as unknown[],
}));

// Replaced wholesale so no HTTP leaves this test; replies play in order.
vi.mock("@/lib/foundry.js", async () => {
  const { FoundryClient } = await import("@demo/foundry-client");
  const fetchImpl = (async (_input: unknown, init?: RequestInit) => {
    if (typeof init?.body === "string") foundryStub.sent.push(JSON.parse(init.body));
    const reply = foundryStub.replies.shift();
    if (!reply) throw new Error("no foundry reply scripted for this test");
    return new Response(JSON.stringify(reply.body), {
      status: reply.status,
      headers: { "content-type": "application/json" },
    });
  }) as unknown as typeof fetch;

  return {
    getFoundry: () =>
      new FoundryClient({ adminUrl: "http://f:9000", adminKey: "k", fetchImpl }),
  };
});

const start = await import("./route.js");
const status = await import("./[id]/route.js");
const relay = await import("./[id]/dc-api-response/route.js");

const requestUriOk = {
  status: 200,
  body: {
    verification_id: "ver_1",
    openid4vp_uri: "openid4vp://?x=1",
    request_uri: "https://foundry.example/req/1",
  },
};
const dcApiUnsignedOk = {
  status: 200,
  body: {
    verification_id: "ver_dc",
    protocol: "openid4vp-v1-unsigned",
    dc_api_request: { client_id: "x509_hash:abc", nonce: "n1" },
  },
};
const dcApiSignedOk = {
  status: 200,
  body: {
    verification_id: "ver_dcs",
    protocol: "openid4vp-v1-signed",
    dc_api_request: { request: "eyJ0eXAi.eyJhdWQi.c2ln" },
  },
};

function verifiedWith(claims: Record<string, unknown>) {
  return {
    status: 200,
    body: {
      state: "verified",
      result: {
        verified: true,
        credentials: [{ query_id: "creditworthiness", claims }],
      },
    },
  };
}

beforeEach(() => {
  foundryStub.replies = [];
  foundryStub.sent = [];
});

function postStart(body: unknown, raw = false): Promise<Response> {
  return start.POST(
    new Request("http://localhost/api/creditworthiness-checks", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: raw ? (body as string) : JSON.stringify(body),
    }),
  );
}

function getStatus(id: string): Promise<Response> {
  return status.GET(new Request(`http://localhost/api/creditworthiness-checks/${id}`), {
    params: Promise.resolve({ id }),
  });
}

function postRelay(id: string, body: unknown): Promise<Response> {
  return relay.POST(
    new Request(`http://localhost/api/creditworthiness-checks/${id}/dc-api-response`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
    }),
    { params: Promise.resolve({ id }) },
  );
}

const START_KEYS = ["dcApiProtocol", "dcApiRequest", "id", "openid4vpUri", "transport"];

describe("POST /api/creditworthiness-checks", () => {
  it.each([
    ["request_uri", requestUriOk],
    ["dc_api", dcApiUnsignedOk],
    ["dc_api_signed", dcApiSignedOk],
  ])("answers 201 with every member for %s", async (transport, reply) => {
    foundryStub.replies = [reply];
    const response = await postStart({ transport });
    const body = (await response.json()) as Record<string, unknown>;

    expect(response.status).toBe(201);
    expect(Object.keys(body).sort()).toEqual(START_KEYS);
    expect(body.transport).toBe(transport);
  });

  it("ignores a level sent by the browser", async () => {
    foundryStub.replies = [requestUriOk];
    const response = await postStart({ transport: "request_uri", einkommen: 1000 });

    expect(response.status).toBe(201);
    const sent = foundryStub.sent[0] as { dcql_query: unknown };
    expect(sent.dcql_query).toEqual(buildCreditworthinessQuery());
  });

  it("answers 400 invalid_request for an unknown transport", async () => {
    const response = await postStart({ transport: "qr" });
    expect(response.status).toBe(400);
    expect(await response.json()).toEqual({ error: "invalid_request" });
  });

  it("answers 400 invalid_request for a non-JSON body", async () => {
    const response = await postStart("not json", true);
    expect(response.status).toBe(400);
    expect(await response.json()).toEqual({ error: "invalid_request" });
  });

  it("answers 502 when foundry fails", async () => {
    foundryStub.replies = [{ status: 500, body: { error: "boom" } }];
    const response = await postStart({ transport: "request_uri" });
    expect(response.status).toBe(502);
    expect(await response.json()).toEqual({ error: "foundry_unavailable" });
  });
});

describe("GET /api/creditworthiness-checks/{id}", () => {
  async function started(reply: { status: number; body: unknown } = requestUriOk): Promise<string> {
    foundryStub.replies = [reply];
    const response = await postStart({ transport: "request_uri" });
    return ((await response.json()) as { id: string }).id;
  }

  it("answers exactly { state } while pending", async () => {
    const id = await started();
    foundryStub.replies = [{ status: 200, body: { state: "pending" } }];
    const response = await getStatus(id);
    const body = (await response.json()) as Record<string, unknown>;

    expect(response.status).toBe(200);
    expect(Object.keys(body)).toEqual(["state"]);
  });

  it("answers exactly { state } when verified, without claims or a link", async () => {
    const id = await started();
    foundryStub.replies = [
      verifiedWith({ keine_negativmerkmale: true, einkommen_ueber_2000: true }),
    ];
    const body = (await (await getStatus(id)).json()) as Record<string, unknown>;
    expect(Object.keys(body)).toEqual(["state"]);
    expect(body.state).toBe("verified");
  });

  it("answers exactly { state, failureReason } when a claim is false", async () => {
    const id = await started();
    foundryStub.replies = [
      verifiedWith({ keine_negativmerkmale: true, einkommen_ueber_2000: false }),
    ];
    const body = (await (await getStatus(id)).json()) as Record<string, unknown>;
    expect(Object.keys(body)).toEqual(["state", "failureReason"]);
    expect(body).toEqual({ state: "failed", failureReason: "not_confirmed" });
  });

  it("answers 503 foundry_unavailable when foundry cannot be reached, and the check survives", async () => {
    const id = await started();
    foundryStub.replies = [];
    const response = await getStatus(id);
    expect(response.status).toBe(503);
    expect(await response.json()).toEqual({ error: "foundry_unavailable" });

    foundryStub.replies = [{ status: 200, body: { state: "pending" } }];
    const retry = await getStatus(id);
    expect(retry.status).toBe(200);
    expect(await retry.json()).toEqual({ state: "pending" });
  });

  it("answers 404 for an unknown id", async () => {
    const response = await getStatus("nope");
    expect(response.status).toBe(404);
    expect(await response.json()).toEqual({ error: "not_found" });
  });
});

describe("POST /api/creditworthiness-checks/{id}/dc-api-response", () => {
  async function startedAs(transport: string, reply: { status: number; body: unknown }): Promise<string> {
    foundryStub.replies = [reply];
    const response = await postStart({ transport });
    return ((await response.json()) as { id: string }).id;
  }

  it("answers 404 for an unknown id", async () => {
    const response = await postRelay("nope", { response: "r" });
    expect(response.status).toBe(404);
    expect(await response.json()).toEqual({ error: "not_found" });
  });

  it("answers 409 for a request_uri session", async () => {
    const id = await startedAs("request_uri", requestUriOk);
    const response = await postRelay(id, { response: "r" });
    expect(response.status).toBe(409);
    expect(await response.json()).toEqual({ error: "not_dc_api" });
  });

  it("answers 204 with an empty body for a DC API session", async () => {
    const id = await startedAs("dc_api_signed", dcApiSignedOk);
    foundryStub.replies = [{ status: 200, body: {} }];
    const response = await postRelay(id, { response: "r" });
    expect(response.status).toBe(204);
    expect(await response.text()).toBe("");
  });

  it("answers 502 when foundry refuses the answer", async () => {
    const id = await startedAs("dc_api_signed", dcApiSignedOk);
    foundryStub.replies = [
      { status: 400, body: { error: "verification failed: KB-JWT audience mismatch" } },
    ];
    const response = await postRelay(id, { response: "r" });
    expect(response.status).toBe(502);
    expect(await response.json()).toEqual({ error: "foundry_unavailable" });
  });

  it("answers 400 for a body without response", async () => {
    const response = await postRelay("whatever", {});
    expect(response.status).toBe(400);
    expect(await response.json()).toEqual({ error: "invalid_request" });
  });
});
