// Copyright (C) 2026 Crychic Contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

import { afterEach, describe, expect, it, vi } from "vitest";
import { base64urlDecode, event, mockUpstream, notify, OAUTH, SENDER, serviceAccount } from "./helpers";

afterEach(() => {
  vi.restoreAllMocks();
});

// The tests share the module's cached token, so they run in order.
describe("access token", () => {
  it("signs in with the service account", async () => {
    const upstream = mockUpstream();
    await notify(event);

    const [oauth] = upstream.oauth();
    const assertion = new URLSearchParams(String(oauth.init.body)).get("assertion")!;
    const [header, claims, signature] = assertion.split(".");
    const { publicKey } = await serviceAccount();
    const signed = await crypto.subtle.verify(
      "RSASSA-PKCS1-v1_5",
      publicKey,
      base64urlDecode(signature),
      new TextEncoder().encode(`${header}.${claims}`),
    );
    expect(signed).toBe(true);
    expect(JSON.parse(new TextDecoder().decode(base64urlDecode(claims)))).toMatchObject({
      iss: SENDER,
      scope: "https://www.googleapis.com/auth/firebase.messaging",
      aud: OAUTH,
    });
    expect(upstream.sends()).toHaveLength(1);
  });

  it("is reused", async () => {
    const upstream = mockUpstream();
    await notify(event);
    expect(upstream.oauth()).toHaveLength(0);
  });

  it("is replaced after FCM refuses it", async () => {
    mockUpstream(() => new Response("unauthorized", { status: 401 }));
    expect((await notify(event)).status).toBe(503);
    const upstream = mockUpstream();
    await notify(event);
    expect(upstream.oauth()).toHaveLength(1);
  });
});
