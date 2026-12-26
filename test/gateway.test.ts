// Copyright (C) 2026 Crychic Contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

import { describe, expect, it } from "vitest";
import { call, HOST, NOTIFY } from "./helpers";

describe("gateway", () => {
  it("tells clients it is a Matrix gateway", async () => {
    const response = await call(new Request(NOTIFY));
    expect(await response.json()).toEqual({ unifiedpush: { gateway: "matrix" } });
  });

  it("answers health and nothing else", async () => {
    expect(await (await call(new Request(`https://${HOST}/health`))).text()).toBe("ok");
    expect((await call(new Request(`https://${HOST}/other`))).status).toBe(404);
  });
});
