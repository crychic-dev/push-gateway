// Copyright (C) 2026 Crychic Contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

import { bindings, defineConfig } from "cf/config";

export default defineConfig({
  worker: {
    name: "crychic-push",
    compatibilityDate: "2026-12-01",
    compatibilityFlags: ["fetch_redirect_error"],
    entrypoint: "src/index.ts",
    domains: ["push.crychic.moe"],
    env: {
      TOKENS: bindings.kv({
        id: "40c62ec80bfb41bb9fb345dfec760c0a",
      }),
    },
  },
});
