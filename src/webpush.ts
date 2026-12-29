// Copyright (C) 2026 Crychic Contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

import { base64url, signJwt } from "./jwt";

type Outcome = "sent" | "gone" | "dropped" | "retry";

const ORIGIN = "https://fcm.googleapis.com";

export async function authorization(privateJwk: string, host: string): Promise<string> {
  const jwk: JsonWebKey = JSON.parse(privateJwk);
  const key = await crypto.subtle.importKey("jwk", jwk, { name: "ECDSA", namedCurve: "P-256" }, false, ["sign"]);
  const publicKey = await crypto.subtle.importKey(
    "jwk", { kty: jwk.kty, crv: jwk.crv, x: jwk.x, y: jwk.y },
    { name: "ECDSA", namedCurve: "P-256" }, true, ["verify"],
  );
  const raw = await crypto.subtle.exportKey("raw", publicKey);
  const token = await signJwt(key, {
    aud: ORIGIN,
    exp: Math.floor(Date.now() / 1000) + 3600,
    sub: "https://" + host,
  });
  return "vapid t=" + token + ", k=" + base64url(new Uint8Array(raw as ArrayBuffer));
}

export async function sendWebPush(auth: string, token: string, message: string, urgent: boolean): Promise<{ status: number; outcome: Outcome }> {
  const response = await fetch(ORIGIN + "/fcm/send/" + token, {
    method: "POST",
    redirect: "error",
    headers: {
      authorization: auth,
      ttl: "86400",
      urgency: urgent ? "high" : "normal",
      "content-type": "application/octet-stream",
      // Like UnifiedPush's wpfcm bridge, GMS delivers these bytes unchanged as rawData.
      // FCM requires this header. VAPID authenticates the gateway; the JSON is not encrypted.
      "content-encoding": "aes128gcm",
    },
    body: new TextEncoder().encode(message),
  });
  return { status: response.status, outcome: classify(response) };
}

function classify(response: Response): Outcome {
  if (response.ok) return "sent";
  if (response.status === 404 || response.status === 410) return "gone";
  if (response.status === 400 || response.status === 413) return "dropped";
  return "retry";
}
