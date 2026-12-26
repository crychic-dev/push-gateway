// Copyright (C) 2026 Crychic Contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

import { env } from "cloudflare:test";
import { vi } from "vitest";
import worker from "../src/index";

export const HOST = "push.crychic.moe";
export const NOTIFY = `https://${HOST}/_matrix/push/v1/notify`;
export const OAUTH = "https://oauth2.googleapis.com/token";
export const PROJECT = "crychic-push";
export const SENDER = "sender@crychic-push.iam.gserviceaccount.com";
export const FCM = `https://fcm.googleapis.com/v1/projects/${PROJECT}/messages:send`;
export const FCM_TOKEN = "dev1ce:APA91b-x_y";
export const ENDPOINT = `https://${HOST}/fcm/reg-1/${encodeURIComponent(FCM_TOKEN)}`;

export const event = {
  event_id: "$event",
  room_id: "!room:example.org",
  counts: { unread: 1 },
  prio: "high",
  devices: [{ app_id: "moe.crychic.android", pushkey: ENDPOINT }],
};

export interface ServiceAccountKey {
  json: string;
  publicKey: CryptoKey;
}

let key: Promise<ServiceAccountKey> | undefined;

// serviceAccount is a service account with a key made for the test run.
export function serviceAccount(): Promise<ServiceAccountKey> {
  key ??= (async () => {
    const pair = (await crypto.subtle.generateKey(
      { name: "RSASSA-PKCS1-v1_5", modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: "SHA-256" },
      true,
      ["sign", "verify"],
    )) as CryptoKeyPair;
    const der = new Uint8Array((await crypto.subtle.exportKey("pkcs8", pair.privateKey)) as ArrayBuffer);
    let binary = "";
    for (const byte of der) binary += String.fromCharCode(byte);
    const pem = `-----BEGIN PRIVATE KEY-----\n${btoa(binary)}\n-----END PRIVATE KEY-----\n`;
    const json = JSON.stringify({ project_id: PROJECT, client_email: SENDER, private_key: pem });
    return { json, publicKey: pair.publicKey };
  })();
  return key;
}

export async function call(request: Request): Promise<Response> {
  const { json } = await serviceAccount();
  return worker.fetch(request, { ...env, FCM_SERVICE_ACCOUNT: json });
}

export function notify(notification: object): Promise<Response> {
  return call(new Request(NOTIFY, { method: "POST", body: JSON.stringify({ notification }) }));
}

interface Call {
  url: string;
  init: RequestInit;
}

// mockUpstream answers Google's endpoints; fcm decides each send's response.
export function mockUpstream(fcm: () => Response = () => Response.json({ name: "projects/p/messages/1" })) {
  const calls: Call[] = [];
  vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
    const url = String(input instanceof Request ? input.url : input);
    calls.push({ url, init: init ?? {} });
    if (url === OAUTH) return Response.json({ access_token: "access-1", expires_in: 3599 });
    if (url === FCM) return fcm();
    throw new Error(`unexpected fetch ${url}`);
  });
  return {
    oauth: () => calls.filter((c) => c.url === OAUTH),
    sends: () => calls.filter((c) => c.url === FCM).map((c) => JSON.parse(String(c.init.body)).message),
  };
}

export function base64urlDecode(text: string): Uint8Array {
  return Uint8Array.from(atob(text.replace(/-/g, "+").replace(/_/g, "/")), (c) => c.charCodeAt(0));
}
