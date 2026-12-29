// Copyright (C) 2026 Crychic Contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

const MAX_BODY_BYTES = 16 * 1024;
const MAX_DEVICES = 20;
const MAX_APP_ID_CHARS = 64;
const MAX_MATRIX_ID_BYTES = 255;

export interface Device {
  app_id: string;
  pushkey: string;
  data?: Record<string, unknown>;
}

interface Notification {
  devices: Device[];
  target: { room_id?: string; event_id?: string };
  urgent: boolean;
}

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isDevice(value: unknown): value is Device {
  return isObject(value) && typeof value.app_id === "string" && value.app_id.length > 0 &&
    value.app_id.length <= MAX_APP_ID_CHARS && typeof value.pushkey === "string";
}

function isID(value: unknown, sigil: string): value is string {
  return typeof value === "string" && value.startsWith(sigil) && value.length > 1 &&
    new TextEncoder().encode(value).length <= MAX_MATRIX_ID_BYTES;
}

function isCount(value: unknown): boolean {
  return value === undefined || (typeof value === "number" && Number.isSafeInteger(value) && value >= 0);
}

export async function readNotification(request: Request): Promise<Notification | Response> {
  if (Number(request.headers.get("content-length")) > MAX_BODY_BYTES) {
    return new Response("too large", { status: 413 });
  }
  const mediaType = request.headers.get("content-type")?.split(";", 1)[0].trim().toLowerCase();
  if (mediaType !== "application/json") return new Response("unsupported media type", { status: 415 });
  if (!request.body) return new Response("missing body", { status: 400 });

  const bytes = new Uint8Array(MAX_BODY_BYTES);
  let size = 0;
  for await (const chunk of request.body) {
    if (size + chunk.length > MAX_BODY_BYTES) return new Response("too large", { status: 413 });
    bytes.set(chunk, size);
    size += chunk.length;
  }
  let notification: unknown;
  try {
    const text = new TextDecoder("utf-8", { fatal: true }).decode(bytes.subarray(0, size));
    notification = JSON.parse(text)?.notification;
  } catch {
    return new Response("bad json", { status: 400 });
  }
  if (!isObject(notification)) return new Response("missing notification", { status: 400 });
  const { devices, room_id, event_id, counts, prio } = notification;
  if (!Array.isArray(devices)) return new Response("missing devices", { status: 400 });
  if (devices.length > MAX_DEVICES) return new Response("too many devices", { status: 413 });
  if (!devices.every(isDevice)) return new Response("invalid device", { status: 400 });
  if (prio !== undefined && prio !== "low" && prio !== "high") return new Response("invalid priority", { status: 400 });

  const event = room_id !== undefined || event_id !== undefined;
  let target: Notification["target"] = {};
  if (event) {
    if (!isID(room_id, "!") || !isID(event_id, "$")) return new Response("invalid target", { status: 400 });
    target = { room_id, event_id };
  } else if (!isObject(counts) || !isCount(counts.unread) || !isCount(counts.missed_calls)) {
    return new Response("invalid counts", { status: 400 });
  }
  return { devices, target, urgent: event && prio !== "low" };
}
