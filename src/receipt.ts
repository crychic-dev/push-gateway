// Copyright (C) 2026 Crychic Contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

import { base64url } from "./jwt";
import type { Device } from "./notification";

export const ANDROID_APP = "moe.crychic.android";
export const RECEIPT = "moe.crychic.push_receipt";
const encoder = new TextEncoder();

export async function receiptKey(secret?: string): Promise<CryptoKey | null> {
  const raw = encoder.encode(secret);
  if (raw.length < 32) return null;
  return crypto.subtle.importKey("raw", raw, { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
}

// Only the push payload carries a new receipt. The client can check the fingerprint
// against its current subscription even if delivery was delayed across a rotation.
export async function subscriptionReceipt(key: CryptoKey | null, token: string, devices: Device[]) {
  const eligible = devices.filter(device => device.app_id === ANDROID_APP);
  if (!key || !eligible.length) return { verified: false };

  const digest = await crypto.subtle.digest("SHA-256", encoder.encode(token));
  const id = "v1." + base64url(new Uint8Array(digest));
  const mac = await crypto.subtle.sign("HMAC", key, encoder.encode(ANDROID_APP + ":" + id));
  const receipt = id + "." + base64url(new Uint8Array(mac));
  const expected = encoder.encode(receipt);
  const verified = eligible.some(device => {
    const value = device.data?.[RECEIPT];
    if (typeof value !== "string" || value.length !== receipt.length) return false;
    const candidate = encoder.encode(value);
    return candidate.length === expected.length && crypto.subtle.timingSafeEqual(candidate, expected);
  });
  return { verified, issue: verified ? undefined : receipt };
}
