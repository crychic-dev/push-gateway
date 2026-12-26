// Copyright (C) 2026 Crychic Contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

export interface FcmTarget {
  registration: string;
  token: string;
}

// GMS routes Web Push by subscription, so only legacy endpoints need a registration.
export function parseEndpoint(pushkey: string, host: string): FcmTarget | { token: string } | null {
  try {
    const url = new URL(pushkey);
    if (url.protocol !== "https:" || url.host !== host || url.username || url.password || url.search || url.hash) {
      return null;
    }
    const [, route, first, second, extra] = url.pathname.split("/");
    if (route === "webpush" && first && second === undefined) {
      const token = decodeURIComponent(first);
      return /^[A-Za-z0-9_:=\-]+$/.test(token) ? { token } : null;
    }
    if (route === "fcm" && first && second && extra === undefined) {
      return { registration: first, token: decodeURIComponent(second) };
    }
  } catch {
    return null;
  }
  return null;
}
