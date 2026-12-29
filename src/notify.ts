// Copyright (C) 2026 Crychic Contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

// Handles POST /_matrix/push/v1/notify. Each message carries the Matrix
// notification as UnifiedPush gateways forward it, so the app handles it as it
// handles UnifiedPush messages.

import { parseEndpoint } from "./endpoint";
import type { Env } from "./env";
import { authorization, sendWebPush } from "./webpush";

const MAX_BODY = 16 * 1024;
const MAX_DEVICES = 20;
// Workers keep at most six outgoing connections open per request.
const PARALLEL = 6;

export async function notify(request: Request, env: Env, host: string): Promise<Response> {
  const text = await request.text();
  if (text.length > MAX_BODY) return new Response("too large", { status: 413 });
  let notification: any;
  try {
    notification = JSON.parse(text)?.notification;
  } catch {
    return new Response("bad json", { status: 400 });
  }
  if (!notification || !Array.isArray(notification.devices)) {
    return new Response("bad request", { status: 400 });
  }

  const { devices, room_id, event_id, prio } = notification;
  const message = JSON.stringify({ notification: { room_id, event_id } });
  const urgent = prio !== "low" && typeof event_id === "string";
  let vapid: Promise<string> | undefined;

  const rejected: string[] = [];
  let retry = false;
  const list = devices.slice(0, MAX_DEVICES);
  for (let i = 0; i < list.length; i += PARALLEL) {
    await Promise.all(
      list.slice(i, i + PARALLEL).map(async (device: any) => {
        const pushkey = device?.pushkey;
        if (typeof pushkey !== "string") return;
        const token = parseEndpoint(pushkey, host);
        if (!token) {
          rejected.push(pushkey);
          return;
        }
        try {
          if (!env.VAPID_PRIVATE_JWK) throw new Error("missing VAPID key");
          vapid ??= authorization(env.VAPID_PRIVATE_JWK, host);
          const outcome = await sendWebPush(await vapid, token, message, urgent);
          if (outcome === "gone") rejected.push(pushkey);
          if (outcome === "retry") retry = true;
        } catch {
          retry = true;
        }
      }),
    );
  }
  // The homeserver retries with backoff; the app drops events it already has.
  if (retry) return new Response("upstream unavailable", { status: 503 });
  return Response.json({ rejected });
}
