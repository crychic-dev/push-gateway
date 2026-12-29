// Copyright (C) 2026 Crychic Contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

import { describe, expect, it } from "vitest";
import { parseEndpoint } from "../src/endpoint";
import { ENDPOINT, TOKEN, HOST } from "./helpers";

describe("parseEndpoint", () => {
  it("decodes the Web Push subscription token", () => {
    expect(parseEndpoint(ENDPOINT, HOST)).toBe(TOKEN);
  });

  it("applies the Matrix 512-byte limit to the complete pushkey", () => {
    const prefix = "https://" + HOST + "/webpush/";
    const token = "x".repeat(512 - prefix.length);
    expect(parseEndpoint(prefix + token, HOST)).toBe(token);
    expect(parseEndpoint(prefix + token + "x", HOST)).toBeNull();
  });

  it("refuses foreign, retired and invalid endpoints", () => {
    for (const pushkey of [
      "https://other.example/webpush/token",
      `http://${HOST}/webpush/token`,
      `https://${HOST}/up/reg/token`,
      `https://${HOST}/fcm/reg/token`,
      `https://${HOST}/webpush/token/extra`,
      "junk",
    ]) {
      expect(parseEndpoint(pushkey, HOST), pushkey).toBeNull();
    }
  });
});
