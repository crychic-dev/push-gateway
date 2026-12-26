// Copyright (C) 2026 Crychic Contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

// An endpoint is https://<host>/fcm/<registration>/<fcm token>: the app's
// registration token, which the nsgo runtime routes messages by, and the
// device's FCM token.

export interface Target {
  registration: string;
  token: string;
}

const PREFIX = "/fcm/";

export function parseEndpoint(pushkey: string, host: string): Target | null {
  let url: URL;
  try {
    url = new URL(pushkey);
  } catch {
    return null;
  }
  if (url.protocol !== "https:" || url.host !== host || !url.pathname.startsWith(PREFIX)) {
    return null;
  }
  const parts = url.pathname.slice(PREFIX.length).split("/");
  if (parts.length !== 2 || !parts[0] || !parts[1]) return null;
  return { registration: parts[0], token: decodeURIComponent(parts[1]) };
}
