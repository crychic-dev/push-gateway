// Copyright (C) 2026 Crychic Contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

import { expect, it } from "vitest";
import { call, ENDPOINT, post } from "./helpers";

const device = { app_id: "moe.crychic.android", pushkey: ENDPOINT };
const notification = { devices: [device], counts: {} };

it("checks JSON media type and encoding", async () => {
  const body = JSON.stringify({ notification: { ...notification, devices: [] } });
  expect((await call(post(body, "Application/JSON; charset=utf-8"))).status).toBe(200);
  expect((await call(post(body, "text/plain"))).status).toBe(415);
  expect((await call(post(body, "application/jsonp"))).status).toBe(415);
  expect((await call(post("{"))).status).toBe(400);
  const invalidUtf8 = new TextEncoder().encode(JSON.stringify({ notification: { devices: [], counts: {}, sender: "X" } }));
  invalidUtf8[invalidUtf8.indexOf("X".charCodeAt(0))] = 0xff;
  expect((await call(post(invalidUtf8))).status).toBe(400);
});

it("limits streamed UTF-8 bytes even without Content-Length and cancels excess input", async () => {
  const prefix = JSON.stringify({ notification: { ...notification, devices: [] } });
  const body = prefix.padEnd(16 * 1024);
  expect((await call(post(body))).status).toBe(200);
  const oversized = post(body + " ");
  oversized.headers.set("content-length", String(body.length + 1));
  expect((await call(oversized)).status).toBe(413);
  expect(oversized.bodyUsed).toBe(false);
  let cancelled = false;
  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      controller.enqueue(new TextEncoder().encode("中".repeat(5000)));
      controller.enqueue(new TextEncoder().encode("中".repeat(500)));
    },
    cancel() { cancelled = true; },
  });
  const request = post(stream);
  expect(request.headers.has("content-length")).toBe(false);
  expect((await call(request)).status).toBe(413);
  expect(cancelled).toBe(true);
});

it("refuses malformed devices, event targets and empty wakeups", async () => {
  for (const invalid of [
    {}, { devices: [device] }, { ...notification, devices: [{}] },
    { ...notification, devices: [{ ...device, app_id: "" }] },
    { ...notification, devices: [{ ...device, pushkey: 1 }] },
    { ...notification, counts: [] }, { ...notification, counts: { unread: -1 } },
    { ...notification, prio: "urgent" }, { ...notification, event_id: "$event" },
    { ...notification, room_id: "!room" }, { ...notification, event_id: {}, room_id: "!room" },
    { ...notification, event_id: "$event", room_id: "!" + "中".repeat(85) },
    { ...notification, event_id: "$" + "x".repeat(255), room_id: "!room" },
  ]) {
    expect((await call(post(JSON.stringify({ notification: invalid })))).status).toBe(400);
  }
});
