// Copyright (C) 2026 Crychic Contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

import { signJwt } from "./jwt";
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

  const assertion = await signJwt(await signingKey(account), {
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

async function signingKey(account: ServiceAccount): Promise<CryptoKey> {
  const pem = account.private_key.replace(/-----[^-]+-----|\s/g, "");
  const der = Uint8Array.from(atob(pem), (c) => c.charCodeAt(0));
  return crypto.subtle.importKey(
    "pkcs8",
    der,
    { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" },
    false,
    ["sign"],
  );
}
