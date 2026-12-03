import { FoundryClient } from "@demo/foundry-client";
import { describe, expect, it } from "vitest";
import { AGE_CHECK_PENDING_MS, AgeCheckStore } from "./age-check-store.js";
import {
  refreshAgeCheck,
  relayAgeCheckResponse,
  startAgeCheck,
} from "./age-checks.js";
import { buildAgeQuery } from "./age-query.js";

interface Call {
  url: string;
  init?: RequestInit;
}
type Reply = { status: number; body: unknown } | "throw";

/** A real FoundryClient whose fetch records calls and plays scripted replies in order. */
function harness(...replies: Reply[]) {
  const calls: Call[] = [];
  const queue = [...replies];
  const fetchImpl = (async (input: unknown, init?: RequestInit) => {
    calls.push({ url: String(input), init });
    const reply = queue.shift();
    if (!reply || reply === "throw") throw new Error("network down");
    return new Response(JSON.stringify(reply.body), {
      status: reply.status,
      headers: { "content-type": "application/json" },
    });
  }) as unknown as typeof fetch;
  const foundry = new FoundryClient({ adminUrl: "http://f:9000", adminKey: "k", fetchImpl });
  return { foundry, calls, store: new AgeCheckStore() };
}

const requestUriOk = {
  status: 200,
  body: {
    verification_id: "ver_1",
    openid4vp_uri: "openid4vp://?x=1",
    request_uri: "https://foundry.example/req/1",
  },
};
const dcApiUnsignedNoProtocol = {
  status: 200,
  body: { verification_id: "ver_dc", dc_api_request: { client_id: "x509_hash:abc", nonce: "n1" } },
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
        checks: [],
        credentials: [{ query_id: "av_sdjwt", claims }],
      },
    },
  };
}

describe("startAgeCheck", () => {
  it("opens a request_uri check with an inline query and nothing else", async () => {
    const { foundry, calls, store } = harness(requestUriOk);
    const result = await startAgeCheck(foundry, store, 16, "request_uri", 5_000);
    expect(calls).toHaveLength(1);
    expect(calls[0]?.url).toBe("http://f:9000/admin/verification/requests");
    expect(JSON.parse(String(calls[0]?.init?.body))).toEqual({
      transport: "request_uri",
      dcql_query: buildAgeQuery(16),
    });
    expect(result).toEqual({
      ok: true,
      start: {
        id: "ver_1",
        transport: "request_uri",
        openid4vpUri: "openid4vp://?x=1",
        dcApiRequest: null,
        dcApiProtocol: null,
      },
    });
    expect(store.get("ver_1", 5_000)).toEqual({
      id: "ver_1",
      requiredAge: 16,
      transport: "request_uri",
      createdAt: 5_000,
      verdict: null,
    });
  });

  it("serves a signed DC API check verbatim", async () => {
    const { foundry, store } = harness(dcApiSignedOk);
    const result = await startAgeCheck(foundry, store, 18, "dc_api_signed", 5_000);
    expect(result).toEqual({
      ok: true,
      start: {
        id: "ver_dcs",
        transport: "dc_api_signed",
        openid4vpUri: null,
        dcApiRequest: { request: "eyJ0eXAi.eyJhdWQi.c2ln" },
        dcApiProtocol: "openid4vp-v1-signed",
      },
    });
    expect(store.get("ver_dcs", 5_000)).toMatchObject({ requiredAge: 18, transport: "dc_api_signed" });
  });

  it("falls back to the unsigned protocol when foundry omits it", async () => {
    const { foundry, store } = harness(dcApiUnsignedNoProtocol);
    const result = await startAgeCheck(foundry, store, 16, "dc_api", 5_000);
    expect(result).toMatchObject({
      ok: true,
      start: { transport: "dc_api", dcApiProtocol: "openid4vp-v1-unsigned" },
    });
  });

  it("fails soft to request_uri and records what was served", async () => {
    const { foundry, store } = harness(requestUriOk);
    const result = await startAgeCheck(foundry, store, 16, "dc_api_signed", 5_000);
    expect(result).toMatchObject({
      ok: true,
      start: {
        transport: "request_uri",
        openid4vpUri: "openid4vp://?x=1",
        dcApiRequest: null,
        dcApiProtocol: null,
      },
    });
    expect(store.get("ver_1", 5_000)?.transport).toBe("request_uri");
  });

  it("reports foundry_unavailable for a reply with no URI, storing nothing", async () => {
    const { foundry, store } = harness({ status: 200, body: { verification_id: "ver_x" } });
    const result = await startAgeCheck(foundry, store, 16, "request_uri", 5_000);
    expect(result).toEqual({ ok: false, reason: "foundry_unavailable" });
    expect(store.get("ver_x", 5_000)).toBeNull();
  });

  it("reports foundry_unavailable on a 500, storing nothing", async () => {
    const { foundry, store } = harness({ status: 500, body: { error: "boom" } });
    expect(await startAgeCheck(foundry, store, 16, "request_uri", 5_000)).toEqual({
      ok: false,
      reason: "foundry_unavailable",
    });
  });

  it("reports foundry_unavailable when the request throws", async () => {
    const { foundry, store } = harness("throw");
    expect(await startAgeCheck(foundry, store, 16, "request_uri", 5_000)).toEqual({
      ok: false,
      reason: "foundry_unavailable",
    });
  });
});

describe("refreshAgeCheck", () => {
  async function started(h: ReturnType<typeof harness>, age: 16 | 18 = 16) {
    await startAgeCheck(h.foundry, h.store, age, "request_uri", 1_000);
    h.calls.length = 0;
  }
  const pastDeadline = 1_000 + AGE_CHECK_PENDING_MS + 1;
  const expired = { state: "failed", failureReason: "expired" };

  it("answers not_found for an unknown id without calling foundry", async () => {
    const h = harness();
    expect(await refreshAgeCheck(h.foundry, h.store, "nope", 2_000)).toEqual({
      ok: false,
      reason: "not_found",
    });
    expect(h.calls).toHaveLength(0);
  });

  it("stays pending and does not cache it", async () => {
    const h = harness(requestUriOk, { status: 200, body: { state: "pending" } });
    await started(h);
    expect(await refreshAgeCheck(h.foundry, h.store, "ver_1", 2_000)).toEqual({
      ok: true,
      status: { state: "pending" },
    });
    expect(h.store.get("ver_1", 2_000)?.verdict).toBeNull();
  });

  it("verifies and caches", async () => {
    const h = harness(requestUriOk, verifiedWith({ age_over_16: true }));
    await started(h);
    expect(await refreshAgeCheck(h.foundry, h.store, "ver_1", 2_000)).toEqual({
      ok: true,
      status: { state: "verified" },
    });
    expect(h.store.get("ver_1", 2_000)?.verdict).toEqual({ state: "verified" });
  });

  it("returns the cached verdict without calling foundry again", async () => {
    const h = harness(requestUriOk, verifiedWith({ age_over_16: true }));
    await started(h);
    await refreshAgeCheck(h.foundry, h.store, "ver_1", 2_000);
    const callsAfterFirst = h.calls.length;
    expect(await refreshAgeCheck(h.foundry, h.store, "ver_1", 3_000)).toEqual({
      ok: true,
      status: { state: "verified" },
    });
    expect(h.calls).toHaveLength(callsAfterFirst);
  });

  it("reads the verdict against the stored age", async () => {
    const h = harness(requestUriOk, verifiedWith({ age_over_16: true }));
    await started(h, 18);
    expect(await refreshAgeCheck(h.foundry, h.store, "ver_1", 2_000)).toEqual({
      ok: true,
      status: { state: "failed", failureReason: "age_not_confirmed" },
    });
  });

  it("asks foundry before expiring and expires a check still pending past the window", async () => {
    const h = harness(requestUriOk, { status: 200, body: { state: "pending" } });
    await started(h);
    expect(await refreshAgeCheck(h.foundry, h.store, "ver_1", pastDeadline)).toEqual({
      ok: true,
      status: expired,
    });
    expect(h.calls).toHaveLength(1);
    expect(h.store.get("ver_1", pastDeadline)?.verdict).toEqual(expired);
  });

  it("reports an answer verified after the window as verified, not expired", async () => {
    const h = harness(requestUriOk, verifiedWith({ age_over_16: true }));
    await started(h);
    expect(await refreshAgeCheck(h.foundry, h.store, "ver_1", pastDeadline)).toEqual({
      ok: true,
      status: { state: "verified" },
    });
    expect(h.store.get("ver_1", pastDeadline)?.verdict).toEqual({ state: "verified" });
  });

  it("expires when foundry throws after the window", async () => {
    const h = harness(requestUriOk, "throw");
    await started(h);
    expect(await refreshAgeCheck(h.foundry, h.store, "ver_1", pastDeadline)).toEqual({
      ok: true,
      status: expired,
    });
    expect(h.store.get("ver_1", pastDeadline)?.verdict).toEqual(expired);
  });

  it("signals foundry_unavailable when foundry throws inside the window, leaving the check pending", async () => {
    const h = harness(requestUriOk, "throw");
    await started(h);
    expect(await refreshAgeCheck(h.foundry, h.store, "ver_1", 2_000)).toEqual({
      ok: false,
      reason: "foundry_unavailable",
    });
    expect(h.store.get("ver_1", 2_000)?.verdict).toBeNull();
  });
});

describe("relayAgeCheckResponse", () => {
  it("answers not_found for an unknown id", async () => {
    const h = harness();
    expect(await relayAgeCheckResponse(h.foundry, h.store, "nope", "jwe", 2_000)).toEqual({
      ok: false,
      reason: "not_found",
    });
  });

  it("refuses a request_uri session without calling foundry", async () => {
    const h = harness(requestUriOk);
    await startAgeCheck(h.foundry, h.store, 16, "request_uri", 1_000);
    h.calls.length = 0;
    expect(await relayAgeCheckResponse(h.foundry, h.store, "ver_1", "jwe", 2_000)).toEqual({
      ok: false,
      reason: "not_dc_api",
    });
    expect(h.calls).toHaveLength(0);
  });

  it("relays the wallet's answer for a DC API session", async () => {
    const h = harness(dcApiSignedOk, { status: 200, body: { verified: true, checks: [], credentials: [] } });
    await startAgeCheck(h.foundry, h.store, 16, "dc_api_signed", 1_000);
    h.calls.length = 0;
    expect(await relayAgeCheckResponse(h.foundry, h.store, "ver_dcs", "jwe", 2_000)).toEqual({ ok: true });
    expect(h.calls[0]?.url).toBe("http://f:9000/admin/verification/requests/ver_dcs/dc-api-response");
    expect(JSON.parse(String(h.calls[0]?.init?.body))).toEqual({ response: "jwe" });
  });

  it.each([400, 500])("answers foundry_unavailable when foundry says %i", async (status) => {
    const h = harness(dcApiSignedOk, { status, body: { error: "no" } });
    await startAgeCheck(h.foundry, h.store, 16, "dc_api_signed", 1_000);
    expect(await relayAgeCheckResponse(h.foundry, h.store, "ver_dcs", "jwe", 2_000)).toEqual({
      ok: false,
      reason: "foundry_unavailable",
    });
  });
});
