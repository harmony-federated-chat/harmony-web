// SPDX-FileCopyrightText: 2026 Harmony contributors
// SPDX-License-Identifier: Apache-2.0 OR MIT

/** When the app says that there is no key backup (desktop `devices.rs`). */

import type { BackupStatus } from '../backend/types';

/** How long "Later" keeps the reminder away. */
export const LATER_MS = 7 * 24 * 60 * 60 * 1000;

/** Looked up and none there. One that needs a new way has its own words. */
export const noBackup = (backup: BackupStatus | null): boolean => !!backup && !backup.exists && !backup.needsNewWay;
