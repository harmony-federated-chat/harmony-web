// SPDX-FileCopyrightText: 2026 Harmony contributors
// SPDX-License-Identifier: Apache-2.0 OR MIT

// What this device's notifications say, kept in a small IndexedDB database of its own: the service
// worker, which writes them, cannot read localStorage. It holds nothing but this choice.
import { asChoice, type PushChoice } from './push-content';

const DB = 'harmony-push';
const STORE = 'settings';
const KEY = 'show';

const done = <T>(r: IDBRequest<T>) =>
	new Promise<T>((ok, fail) => {
		r.onsuccess = () => ok(r.result);
		r.onerror = () => fail(r.error);
	});

async function withStore<T>(mode: IDBTransactionMode, use: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
	const open = indexedDB.open(DB, 1);
	open.onupgradeneeded = () => open.result.createObjectStore(STORE);
	const db = await done(open);
	try {
		return await done(use(db.transaction(STORE, mode).objectStore(STORE)));
	} finally {
		db.close();
	}
}

export async function readPushChoice(): Promise<PushChoice> {
	return asChoice(await withStore('readonly', (s) => s.get(KEY)));
}

export async function savePushChoice(choice: PushChoice): Promise<void> {
	await withStore('readwrite', (s) => s.put(choice, KEY));
}
