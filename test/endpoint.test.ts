// Copyright (C) 2026 Crychic Contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

import { describe, expect, it } from "vitest";
import { parseEndpoint } from "../src/endpoint";
import { ENDPOINT, FCM_TOKEN, HOST } from "./helpers";

describe("parseEndpoint", () => {
  it("reads the registration and the FCM token", () => {
    expect(parseEndpoint(ENDPOINT, HOST)).toEqual({ registration: "reg-1", token: FCM_TOKEN });
  });

  it("refuses endpoints that are not this host's", () => {
    for (const pushkey of [
      "https://other.example/fcm/reg/token",
      `http://${HOST}/fcm/reg/token`,
      `https://${HOST}/up/reg/token`,
      `https://${HOST}/fcm/reg`,
      `https://${HOST}/fcm/reg/token/extra`,
      "junk",
    ]) {
      expect(parseEndpoint(pushkey, HOST), pushkey).toBeNull();
    }
  });
});
