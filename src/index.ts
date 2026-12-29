// Copyright (C) 2026 Crychic Contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

// Matrix push gateway that delivers to Android through FCM Web Push.

import type { Env } from "./env";
import { notify } from "./notify";

const NOTIFY = "/_matrix/push/v1/notify";

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);
    if (url.pathname === NOTIFY && request.method === "GET") {
      // What a client asks to learn that this host is a Matrix gateway.
      return Response.json({ unifiedpush: { gateway: "matrix" } });
    }
    if (url.pathname === NOTIFY && request.method === "POST") {
      return notify(request, env, url.host);
    }
    if (url.pathname === "/health") return new Response("ok");
    return new Response("not found", { status: 404 });
  },
} satisfies ExportedHandler<Env>;
