// Copyright (C) 2026 Crychic Contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

import { expect, it } from "vitest";
import { call, NOTIFY } from "./helpers";

it("refuses malformed requests", async () => {
  const post = (body: string) => call(new Request(NOTIFY, { method: "POST", body }));
  expect((await post("{")).status).toBe(400);
  expect((await post(JSON.stringify({ notification: {} }))).status).toBe(400);
  expect((await post("x".repeat(17 * 1024))).status).toBe(413);
});
