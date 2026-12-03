// SPDX-FileCopyrightText: 2026 Harmony contributors
// SPDX-License-Identifier: Apache-2.0 OR MIT

import { getContext, setContext } from 'svelte';
import type { AppState } from './app.svelte';

const KEY = Symbol('harmony.app');

export const provideApp = (app: AppState) => setContext(KEY, app);
export const useApp = () => getContext<AppState>(KEY);
