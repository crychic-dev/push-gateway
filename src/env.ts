// Copyright (C) 2026 Crychic Contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

export interface Env {
  FCM_SERVICE_ACCOUNT?: string;
  VAPID_PRIVATE_JWK?: string;
  TOKENS: KVNamespace;
}
