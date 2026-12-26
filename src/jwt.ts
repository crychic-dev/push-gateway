// Copyright (C) 2026 Crychic Contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

export function base64url(bytes: Uint8Array): string {
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

export async function signJwt(key: CryptoKey, claims: object): Promise<string> {
  const ec = key.algorithm.name === "ECDSA";
  const encode = (value: object) => base64url(new TextEncoder().encode(JSON.stringify(value)));
  const input = encode({ alg: ec ? "ES256" : "RS256", typ: "JWT" }) + "." + encode(claims);
  const algorithm = ec ? { name: "ECDSA", hash: "SHA-256" } : "RSASSA-PKCS1-v1_5";
  const signature = await crypto.subtle.sign(algorithm, key, new TextEncoder().encode(input));
  return input + "." + base64url(new Uint8Array(signature));
}
