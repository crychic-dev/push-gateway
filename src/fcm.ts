// Copyright (C) 2026 Crychic Contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

import type { FcmTarget } from "./endpoint";
import type { Env } from "./env";
import { forgetAccessToken } from "./oauth";

export type Outcome = "sent" | "gone" | "dropped" | "retry";

const MESSAGE_TTL = "86400s";

// send delivers message to target as a data message, which the app handles
// itself, so FCM never shows a notification of its own.
export async function send(
  env: Env,
  project: string,
  access: string,
  target: FcmTarget,
  message: string,
  urgent: boolean,
): Promise<Outcome> {
  const response = await fetch(`https://fcm.googleapis.com/v1/projects/${project}/messages:send`, {
    method: "POST",
    headers: { authorization: `Bearer ${access}`, "content-type": "application/json" },
    body: JSON.stringify({
      message: {
        token: target.token,
        data: { t: target.registration, m: message },
        android: { priority: urgent ? "HIGH" : "NORMAL", ttl: MESSAGE_TTL },
      },
    }),
  });
  if (response.ok) return "sent";
  if (response.status === 404) return "gone";
  if (response.status === 401) {
    await forgetAccessToken(env);
    return "retry";
  }
  if (response.status === 400) {
    const error = await response.text();
    return /registration token/i.test(error) ? "gone" : "dropped";
  }
  return response.status === 429 || response.status >= 500 ? "retry" : "dropped";
}
