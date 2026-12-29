// Copyright (C) 2026 Crychic Contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

import worker from "../src/index";

export const HOST = "push.crychic.moe";
export const NOTIFY = `https://${HOST}/_matrix/push/v1/notify`;
export const TOKEN = "dev1ce:APA91b-x_y";
export const ENDPOINT = `https://${HOST}/webpush/${encodeURIComponent(TOKEN)}`;

export function call(request: Request): Promise<Response> {
  return worker.fetch(request, {});
}

export function post(body: BodyInit, contentType = "application/json"): Request {
  return new Request(NOTIFY, { method: "POST", headers: { "content-type": contentType }, body });
}
