// Copyright (C) 2026 Crychic Contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

import type { Env } from "./env";

export interface ServiceAccount {
  project_id: string;
  client_email: string;
  private_key: string;
}

const TOKEN_URL = "https://oauth2.googleapis.com/token";
const SCOPE = "https://www.googleapis.com/auth/firebase.messaging";
const TOKEN_KEY = "fcm-access-token";
const ASSERTION_LIFETIME = 3600;
// Refresh the token this long before Google expires it.
const REFRESH_MARGIN = 300;
const KV_MIN_TTL = 60;

let memo: { token: string; expires: number } | undefined;

export async function accessToken(env: Env, account: ServiceAccount): Promise<string> {
  const now = Math.floor(Date.now() / 1000);
  if (memo && memo.expires > now) return memo.token;
  const cached = await env.TOKENS.get(TOKEN_KEY, { cacheTtl: KV_MIN_TTL });
  if (cached) {
    memo = { token: cached, expires: now + KV_MIN_TTL };
    return cached;
  }

  const assertion = await signJwt(account, {
    iss: account.client_email,
    scope: SCOPE,
    aud: TOKEN_URL,
    iat: now,
    exp: now + ASSERTION_LIFETIME,
  });
  const response = await fetch(TOKEN_URL, {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer", assertion }),
  });
  if (!response.ok) throw new Error(`oauth token: ${response.status}`);
  const { access_token, expires_in } = await response.json<{ access_token: string; expires_in: number }>();
  const ttl = Math.max(KV_MIN_TTL, expires_in - REFRESH_MARGIN);
  await env.TOKENS.put(TOKEN_KEY, access_token, { expirationTtl: ttl });
  memo = { token: access_token, expires: now + ttl };
  return access_token;
}

// forgetAccessToken drops a token Google refused, so the next request signs in again.
export async function forgetAccessToken(env: Env): Promise<void> {
  memo = undefined;
  await env.TOKENS.delete(TOKEN_KEY);
}

function base64url(bytes: Uint8Array): string {
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

async function signJwt(account: ServiceAccount, claims: object): Promise<string> {
  const pem = account.private_key.replace(/-----[^-]+-----|\s/g, "");
  const der = Uint8Array.from(atob(pem), (c) => c.charCodeAt(0));
  const key = await crypto.subtle.importKey(
    "pkcs8",
    der,
    { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const encode = (value: object) => base64url(new TextEncoder().encode(JSON.stringify(value)));
  const input = `${encode({ alg: "RS256", typ: "JWT" })}.${encode(claims)}`;
  const signature = await crypto.subtle.sign("RSASSA-PKCS1-v1_5", key, new TextEncoder().encode(input));
  return `${input}.${base64url(new Uint8Array(signature))}`;
}
