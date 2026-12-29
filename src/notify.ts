// Copyright (C) 2026 Crychic Contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

import { parseEndpoint } from "./endpoint";
import type { Env } from "./env";
import { readNotification } from "./notification";
import { authorization, sendWebPush } from "./webpush";

// Workers keep at most six outgoing connections open per request.
const PARALLEL = 6;

export async function notify(request: Request, env: Env, host: string): Promise<Response> {
  const start = Date.now();
  const notification = await readNotification(request);
  if (notification instanceof Response) {
    console.log({ message: "matrix_push", status: notification.status, duration_ms: Date.now() - start });
    return notification;
  }
  const { devices, message, urgent } = notification;

  // Matrix expects the original pushkeys back, even when two URLs encode the same subscription.
  const targets = new Map<string, Set<string>>();
  const rejected = new Set<string>();
  let otherApps = 0;
  for (const { pushkey, app_id } of devices) {
    if (app_id !== "moe.crychic.android") otherApps++;
    const token = parseEndpoint(pushkey, host);
    if (!token) {
      rejected.add(pushkey);
      continue;
    }
    const keys = targets.get(token);
    if (keys) keys.add(pushkey);
    else targets.set(token, new Set([pushkey]));
  }

  const upstream: Record<number, number> = {};
  const results = { sent: 0, gone: 0, dropped: 0, retry: 0, transport_errors: 0, auth_error: false };
  const invalid = rejected.size;
  const vapid = targets.size > 0 && env.VAPID_PRIVATE_JWK
    ? await authorization(env.VAPID_PRIVATE_JWK, host).catch(() => null)
    : null;
  if (vapid) {
    const list = [...targets];
    for (let offset = 0; offset < list.length; offset += PARALLEL) {
      await Promise.all(list.slice(offset, offset + PARALLEL).map(async ([token, keys]) => {
        const result = await sendWebPush(vapid, token, message, urgent).catch(() => null);
        if (!result) {
          results.transport_errors++;
          return;
        }
        const { status, outcome } = result;
        upstream[status] = (upstream[status] ?? 0) + 1;
        results[outcome]++;
        if (outcome === "gone") {
          for (const key of keys) rejected.add(key);
        }
      }));
    }
  } else if (targets.size > 0) {
    results.auth_error = true;
  }

  const retry = results.auth_error || results.retry > 0 || results.transport_errors > 0;
  const response = retry
    ? new Response("upstream unavailable", { status: 503 })
    : Response.json({ rejected: [...rejected] });
  console.log({
    message: "matrix_push", status: response.status, duration_ms: Date.now() - start,
    devices: devices.length, other_app_ids: otherApps, rejected: retry ? 0 : rejected.size,
    priority: urgent ? "high" : "normal", invalid, targets: targets.size, ...results, upstream,
  });
  return response;
}
