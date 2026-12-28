// Copyright (C) 2026 Crychic Contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

import { env } from "cloudflare:test";
import { afterEach, expect, it, vi } from "vitest";
import worker from "../src/index";
import { base64urlDecode, ENDPOINT, event, FCM, FCM_TOKEN, HOST, NOTIFY, OAUTH, serviceAccount } from "./helpers";

const endpoint = "https://" + HOST + "/webpush/" + encodeURIComponent(FCM_TOKEN);
const upstream = "https://fcm.googleapis.com/fcm/send/" + FCM_TOKEN;

async function keys() {
  const pair = await crypto.subtle.generateKey({ name: "ECDSA", namedCurve: "P-256" }, true, ["sign", "verify"]) as CryptoKeyPair;
  const jwk = await crypto.subtle.exportKey("jwk", pair.privateKey);
  return { pair, bindings: { ...env, VAPID_PRIVATE_JWK: JSON.stringify(jwk) } };
}

function request(endpoints = [endpoint], prio = "high") {
  const notification = { ...event, prio, devices: endpoints.map((pushkey) => ({ pushkey })) };
  return new Request(NOTIFY, { method: "POST", body: JSON.stringify({ notification }) });
}

afterEach(() => { vi.restoreAllMocks(); });

it("signs for FCM and sends only the Matrix target without OAuth", async () => {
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

it("can deliver old and new subscriptions in one request", async () => {
  const { bindings } = await keys();
  const { json } = await serviceAccount();
  const fetch = vi.spyOn(globalThis, "fetch").mockImplementation(async (url) => {
    if (url === OAUTH) return Response.json({ access_token: "test", expires_in: 3600 });
    if (url === FCM || url === upstream) return new Response(null, { status: 201 });
    throw new Error("unexpected upstream");
  });
  const response = await worker.fetch(request([ENDPOINT, endpoint], "low"), { ...bindings, FCM_SERVICE_ACCOUNT: json });
  expect(await response.json()).toEqual({ rejected: [] });
  expect(fetch.mock.calls.map(([url]) => url)).toContain(FCM);
  const web = fetch.mock.calls.find(([url]) => url === upstream)!;
  expect(new Headers(web[1]?.headers).get("urgency")).toBe("normal");
});

it("rejects expired subscriptions and retries auth and service failures", async () => {
  const { bindings } = await keys();
  const fetch = vi.spyOn(globalThis, "fetch");
  for (const status of [404, 410, 401, 403, 429, 503]) {
    fetch.mockResolvedValueOnce(new Response(null, { status }));
    const response = await worker.fetch(request(), bindings);
    if (status === 404 || status === 410) expect(await response.json()).toEqual({ rejected: [endpoint] });
    else expect(response.status).toBe(503);
  }
  expect((await worker.fetch(request(), env)).status).toBe(503);
});

it("rejects malformed paths before any upstream request", async () => {
  const fetch = vi.spyOn(globalThis, "fetch").mockRejectedValue(new Error("unexpected request"));
  const invalid = ["/webpush/", "/webpush/a/b", "/webpush/a%2Fb", "/webpush/%ZZ", "/fcm/reg/%ZZ", "/webpush/x?y"]
    .map((path) => "https://" + HOST + path);
  expect(await (await worker.fetch(request(invalid), env)).json()).toEqual({ rejected: invalid });
  expect(fetch).not.toHaveBeenCalled();
});
