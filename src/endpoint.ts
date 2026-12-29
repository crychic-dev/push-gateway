// Copyright (C) 2026 Crychic Contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

const MAX_PUSHKEY_BYTES = 512;

export function parseEndpoint(pushkey: string, host: string): string | null {
  if (new TextEncoder().encode(pushkey).length > MAX_PUSHKEY_BYTES) return null;
  try {
    const url = new URL(pushkey);
    if (url.protocol !== "https:" || url.host !== host || url.username || url.password || url.search || url.hash) {
      return null;
    }
    const [, route, encoded, extra] = url.pathname.split("/");
    if (route !== "webpush" || !encoded || extra !== undefined) return null;
    const token = decodeURIComponent(encoded);
    return /^[A-Za-z0-9_:=\-]+$/.test(token) ? token : null;
  } catch {
    return null;
  }
}
