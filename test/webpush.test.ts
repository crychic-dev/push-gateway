// Copyright (C) 2026 Crychic Contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

import { afterEach, expect, it, vi } from "vitest";
import worker from "../src/index";
import { ENDPOINT, HOST, post, TOKEN } from "./helpers";

const upstream = "https://fcm.googleapis.com/fcm/send/" + TOKEN;
const event = { event_id: "$event", room_id: "!room:example.org", counts: { unread: 1 } };

function base64urlDecode(text: string): Uint8Array {
  return Uint8Array.from(atob(text.replace(/-/g, "+").replace(/_/g, "/")), (c) => c.charCodeAt(0));
}

async function keys() {
  const pair = await crypto.subtle.generateKey({ name: "ECDSA", namedCurve: "P-256" }, true, ["sign", "verify"]) as CryptoKeyPair;
  const jwk = await crypto.subtle.exportKey("jwk", pair.privateKey);
  return { pair, bindings: { VAPID_PRIVATE_JWK: JSON.stringify(jwk) } };
}

function request(endpoints = [ENDPOINT], prio = "high") {
  const notification = { ...event, prio, devices: endpoints.map((pushkey) => ({ app_id: "moe.crychic.android", pushkey })) };
  return post(JSON.stringify({ notification }));
}

afterEach(() => { vi.restoreAllMocks(); });

it("signs for FCM and sends only the Matrix target", async () => {
  const { pair, bindings } = await keys();
  const fetch = vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response(null, { status: 201 }));
  expect(await (await worker.fetch(request(), bindings)).json()).toEqual({ rejected: [] });
  expect(fetch).toHaveBeenCalledTimes(1);
  const [url, init] = fetch.mock.calls[0];
  expect(url).toBe(upstream);
  // Let workerd validate the options that the fetch mock bypasses.
  expect(new Request(url, init).redirect).toBe("error");
  expect(init?.method).toBe("POST");
  const headers = new Headers(init?.headers);
  expect(headers.get("urgency")).toBe("high");
  expect(headers.get("ttl")).toBe("86400");
  expect(headers.get("content-encoding")).toBe("aes128gcm");
  const [, jwt, pub] = /^vapid t=([^,]+), k=(.+)$/.exec(headers.get("authorization")!)!;
  expect(base64urlDecode(pub)).toEqual(new Uint8Array(await crypto.subtle.exportKey("raw", pair.publicKey) as ArrayBuffer));
  const [header, claims, sig] = jwt.split(".");
  const decode = (s: string) => JSON.parse(new TextDecoder().decode(base64urlDecode(s)));
  expect(decode(header).alg).toBe("ES256");
  expect(decode(claims)).toMatchObject({ aud: "https://fcm.googleapis.com", sub: "https://" + HOST });
  expect(decode(claims).exp).toBeGreaterThan(Date.now() / 1000);
  expect(await crypto.subtle.verify({ name: "ECDSA", hash: "SHA-256" }, pair.publicKey,
    base64urlDecode(sig), new TextEncoder().encode(header + "." + claims))).toBe(true);
  expect(JSON.parse(new TextDecoder().decode(init?.body as Uint8Array))).toEqual({
    notification: { room_id: event.room_id, event_id: event.event_id },
  });
});

it("rejects retired FCM endpoints while delivering Web Push in the same request", async () => {
  const { bindings } = await keys();
  const fetch = vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response(null, { status: 201 }));
  const legacy = "https://" + HOST + "/fcm/reg-1/" + encodeURIComponent(TOKEN);
  const response = await worker.fetch(request([legacy, ENDPOINT], "low"), bindings);
  expect(response.status).toBe(200);
  expect(await response.json()).toEqual({ rejected: [legacy] });
  expect(fetch).toHaveBeenCalledTimes(1);
  expect(fetch.mock.calls[0][0]).toBe(upstream);
  expect(new Headers(fetch.mock.calls[0][1]?.headers).get("urgency")).toBe("normal");
});

it("delivers count-only updates at normal priority", async () => {
  const { bindings } = await keys();
  const fetch = vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response(null, { status: 201 }));
  const notification = { counts: { unread: 0 }, devices: [{ app_id: "moe.crychic.android", pushkey: ENDPOINT }] };
  const response = await worker.fetch(post(JSON.stringify({ notification })), bindings);
  expect(await response.json()).toEqual({ rejected: [] });
  expect(new Headers(fetch.mock.calls[0][1]?.headers).get("urgency")).toBe("normal");
});

it("rejects expired subscriptions and retries auth and service failures", async () => {
  const { bindings } = await keys();
  const fetch = vi.spyOn(globalThis, "fetch");
  for (const status of [404, 410, 400, 413, 401, 403, 429, 503]) {
    fetch.mockResolvedValueOnce(new Response(null, { status }));
    const response = await worker.fetch(request(), bindings);
    if (status === 404 || status === 410) expect(await response.json()).toEqual({ rejected: [ENDPOINT] });
    else if (status === 400 || status === 413) expect(await response.json()).toEqual({ rejected: [] });
    else expect(response.status).toBe(503);
  }
  expect((await worker.fetch(request(), {})).status).toBe(503);
});

it("rejects malformed paths before any upstream request", async () => {
  const fetch = vi.spyOn(globalThis, "fetch").mockRejectedValue(new Error("unexpected request"));
  const invalid = ["/webpush/", "/webpush/a/b", "/webpush/a%2Fb", "/webpush/%ZZ", "/webpush/x?y"]
    .map((path) => "https://" + HOST + path);
  expect(await (await worker.fetch(request(invalid), {})).json()).toEqual({ rejected: invalid });
  expect(fetch).not.toHaveBeenCalled();
});

it("sends once per subscription and rejects every spelling of an expired subscription", async () => {
  const { bindings } = await keys();
  const fetch = vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response(null, { status: 410 }));
  const alias = decodeURIComponent(ENDPOINT);
  const response = await worker.fetch(request([ENDPOINT, alias, ENDPOINT]), bindings);
  expect(await response.json()).toEqual({ rejected: [ENDPOINT, alias] });
  expect(fetch).toHaveBeenCalledTimes(1);
});

it("validates the whole batch before delivery", async () => {
  const { bindings } = await keys();
  const fetch = vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response(null, { status: 201 }));
  const endpoints = Array.from({ length: 21 }, (_, index) => ENDPOINT + index);
  expect((await worker.fetch(request(endpoints), bindings)).status).toBe(413);
  const devices = [{ app_id: "moe.crychic.android", pushkey: ENDPOINT }, null];
  expect((await worker.fetch(post(JSON.stringify({ notification: { ...event, devices } })), bindings)).status).toBe(400);
  expect(fetch).not.toHaveBeenCalled();
  expect((await worker.fetch(request(endpoints.slice(0, 20)), bindings)).status).toBe(200);
  expect(fetch).toHaveBeenCalledTimes(20);
});

it("keeps subscriptions on transport failures", async () => {
  const { bindings } = await keys();
  vi.spyOn(globalThis, "fetch").mockRejectedValue(new Error("connection reset"));
  expect((await worker.fetch(request(), bindings)).status).toBe(503);
});

it("summarizes mixed upstream results without logging push data", async () => {
  const { bindings } = await keys();
  const log = vi.spyOn(console, "log").mockImplementation(() => {});
  vi.spyOn(globalThis, "fetch")
    .mockResolvedValueOnce(new Response(null, { status: 201 }))
    .mockResolvedValueOnce(new Response(null, { status: 410 }))
    .mockResolvedValueOnce(new Response(null, { status: 429 }))
    .mockRejectedValueOnce(new Error(ENDPOINT));
  const devices = [ENDPOINT, ENDPOINT, ENDPOINT + "2", ENDPOINT + "3", ENDPOINT + "4", "invalid"]
    .map((pushkey, index) => ({ app_id: index ? "moe.crychic.android" : "unknown-app", pushkey }));
  const response = await worker.fetch(post(JSON.stringify({ notification: { ...event, devices } })), bindings);
  expect(response.status).toBe(503);
  expect(log).toHaveBeenCalledTimes(1);
  expect(log).toHaveBeenCalledWith({
    message: "matrix_push", status: 503, duration_ms: expect.any(Number),
    devices: 6, other_app_ids: 1, rejected: 0, priority: "high", invalid: 1, targets: 4,
    sent: 1, gone: 1, dropped: 0, retry: 1, transport_errors: 1, auth_error: false,
    upstream: { 201: 1, 410: 1, 429: 1 },
  });
});

it("reports invalid requests and missing VAPID configuration without logging their contents", async () => {
  const log = vi.spyOn(console, "log").mockImplementation(() => {});
  await worker.fetch(post("malformed"), {});
  await worker.fetch(request(), {});
  expect(log.mock.calls[0]).toEqual([{ message: "matrix_push", status: 400, duration_ms: expect.any(Number) }]);
  expect(log.mock.calls[1][0]).toMatchObject({ status: 503, auth_error: true, targets: 1, upstream: {} });
  expect(JSON.stringify(log.mock.calls)).not.toContain(TOKEN);
});
