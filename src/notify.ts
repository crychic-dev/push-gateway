// Copyright (C) 2026 Crychic Contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

import { parseEndpoint } from "./endpoint";
import type { Env } from "./env";
import { readNotification } from "./notification";
import { authorization, sendWebPush } from "./webpush";

// Workers keep at most six outgoing connections open per request.
const PARALLEL = 6;

export async function notify(request: Request, env: Env, host: string): Promise<Response> {
  const notification = await readNotification(request);
  if (notification instanceof Response) return notification;
  const { devices, message, urgent } = notification;

  // Matrix expects the original pushkeys back, even when two URLs encode the same subscription.
  const targets = new Map<string, Set<string>>();
  const rejected = new Set<string>();
  for (const { pushkey } of devices) {
    const token = parseEndpoint(pushkey, host);
    if (!token) {
      rejected.add(pushkey);
      continue;
    }
    const keys = targets.get(token);
    if (keys) keys.add(pushkey);
    else targets.set(token, new Set([pushkey]));
  }

  let retry = false;
  let vapid: Promise<string> | undefined;
  const list = [...targets];
  for (let offset = 0; offset < list.length; offset += PARALLEL) {
    await Promise.all(list.slice(offset, offset + PARALLEL).map(async ([token, keys]) => {
      try {
        if (!env.VAPID_PRIVATE_JWK) throw new Error("missing VAPID key");
        vapid ??= authorization(env.VAPID_PRIVATE_JWK, host);
        const outcome = await sendWebPush(await vapid, token, message, urgent);
        if (outcome === "gone") {
          for (const key of keys) rejected.add(key);
        }
        if (outcome === "retry") retry = true;
      } catch {
        retry = true;
      }
    }));
  }
  if (retry) return new Response("upstream unavailable", { status: 503 });
  return Response.json({ rejected: [...rejected] });
}
