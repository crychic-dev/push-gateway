// Copyright (C) 2026 Crychic Contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

// Handles POST /_matrix/push/v1/notify. Each message carries the Matrix
// notification as UnifiedPush gateways forward it, so the app handles it as it
// handles UnifiedPush messages.

import { parseEndpoint } from "./endpoint";
import type { Env } from "./env";
import { send } from "./fcm";
import { accessToken, type ServiceAccount } from "./oauth";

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

  const { devices, ...rest } = notification;
  const message = JSON.stringify({ notification: rest });
  const urgent = rest.prio !== "low" && typeof rest.event_id === "string";
  const account: ServiceAccount = JSON.parse(env.FCM_SERVICE_ACCOUNT);
  const access = await accessToken(env, account);

  const rejected: string[] = [];
  let retry = false;
  const list = devices.slice(0, MAX_DEVICES);
  for (let i = 0; i < list.length; i += PARALLEL) {
    await Promise.all(
      list.slice(i, i + PARALLEL).map(async (device: any) => {
        const pushkey = device?.pushkey;
        if (typeof pushkey !== "string") return;
        const target = parseEndpoint(pushkey, host);
        if (!target) {
          rejected.push(pushkey);
          return;
        }
        const outcome = await send(env, account.project_id, access, target, message, urgent);
        if (outcome === "gone") rejected.push(pushkey);
        if (outcome === "retry") retry = true;
      }),
    );
  }
  // The homeserver retries with backoff; the app drops events it already has.
  if (retry) return new Response("upstream unavailable", { status: 503 });
  return Response.json({ rejected });
}
