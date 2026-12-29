// Copyright (C) 2026 Crychic Contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

import { defineConfig } from "cf/config";

export default defineConfig({
  worker: {
    name: "crychic-push",
    compatibilityDate: "2026-12-01",
    compatibilityFlags: ["fetch_redirect_error"],
    entrypoint: "src/index.ts",
    observability: {
      enabled: true,
      logs: { enabled: true, headSamplingRate: 1, invocationLogs: false },
      traces: { enabled: false },
    },
    domains: ["push.crychic.moe"],
  },
});
