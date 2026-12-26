// Copyright (C) 2026 Crychic Contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

import { afterEach, describe, expect, it, vi } from "vitest";
import { ENDPOINT, event, FCM_TOKEN, HOST, mockUpstream, notify, NOTIFY, call } from "./helpers";

afterEach(() => {
  vi.restoreAllMocks();
});

describe("notify", () => {
  it("sends the notification without its devices", async () => {
    const upstream = mockUpstream();
    expect(await (await notify(event)).json()).toEqual({ rejected: [] });

    const [message] = upstream.sends();
    expect(message.token).toBe(FCM_TOKEN);
    expect(message.android.priority).toBe("HIGH");
    expect(message.data.t).toBe("reg-1");
    const { devices, ...rest } = event;
    expect(JSON.parse(message.data.m)).toEqual({ notification: rest });
  });

  it("sends low priority and count updates at normal priority", async () => {
    const upstream = mockUpstream();
    await notify({ ...event, prio: "low" });
    await notify({ counts: { unread: 0 }, devices: event.devices });
    expect(upstream.sends().map((m) => m.android.priority)).toEqual(["NORMAL", "NORMAL"]);
  });

  it("rejects endpoints that are not its own without sending", async () => {
    const upstream = mockUpstream();
    const foreign = ["https://other.example/fcm/reg/token", `https://${HOST}/fcm/reg`];
    const response = await notify({ ...event, devices: foreign.map((pushkey) => ({ app_id: "a", pushkey })) });
    expect(await response.json()).toEqual({ rejected: foreign });
    expect(upstream.sends()).toHaveLength(0);
  });

  it("rejects tokens FCM no longer knows", async () => {
    mockUpstream(() => Response.json({ error: { status: "NOT_FOUND" } }, { status: 404 }));
    expect(await (await notify(event)).json()).toEqual({ rejected: [ENDPOINT] });

    mockUpstream(() =>
      Response.json({ error: { message: "The registration token is not a valid FCM registration token" } }, { status: 400 }),
    );
    expect(await (await notify(event)).json()).toEqual({ rejected: [ENDPOINT] });
  });

  it("drops other bad requests without rejecting the endpoint", async () => {
    mockUpstream(() => Response.json({ error: { message: "Invalid JSON payload" } }, { status: 400 }));
    expect(await (await notify(event)).json()).toEqual({ rejected: [] });
  });

  it("asks the homeserver to retry when FCM is unavailable", async () => {
    mockUpstream(() => new Response("slow down", { status: 429 }));
    expect((await notify(event)).status).toBe(503);
    mockUpstream(() => new Response("oops", { status: 500 }));
    expect((await notify(event)).status).toBe(503);
  });

  it("refuses malformed requests", async () => {
    mockUpstream();
    const post = (body: string) => call(new Request(NOTIFY, { method: "POST", body }));
    expect((await post("{")).status).toBe(400);
    expect((await post(JSON.stringify({ notification: {} }))).status).toBe(400);
    expect((await post("x".repeat(17 * 1024))).status).toBe(413);
  });
});
