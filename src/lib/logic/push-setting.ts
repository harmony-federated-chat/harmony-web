// SPDX-FileCopyrightText: 2026 Harmony contributors
// SPDX-License-Identifier: Apache-2.0 OR MIT

// What this device's notifications say, kept in a small IndexedDB database of its own: the service
// worker, which writes them, cannot read localStorage. It holds this choice, and per conversation the
// ID of the newest message that a notification told of, with a mark of the last sign-out. No content and no
// secrets.
import { asChoice, type PushChoice } from './push-content';

const DB = 'harmony-push';
const STORE = 'settings';
const KEY = 'show';
const CLEARED = 'cleared';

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
	// Without IndexedDB nothing was ever chosen; one that fails to read may hold a stricter choice.
	if (typeof indexedDB === 'undefined') return 'message';
	return asChoice(await withStore('readonly', (s) => s.get(KEY)));
}

export async function readTold(tag: string): Promise<string | undefined> {
	const id: unknown = await withStore('readonly', (s) => s.get(`told:${tag}`));
	return typeof id === 'string' ? id : undefined;
}

/** What `saveTold` takes, read before asking who is signed in. */
export async function toldMark(): Promise<unknown> {
	return withStore('readonly', (s) => s.get(CLEARED));
}

/** Keeps nothing if what was told has been forgotten since `mark` was read. */
export async function saveTold(tag: string, id: string, mark: unknown): Promise<void> {
	await withStore('readwrite', (s) => {
		const now = s.get(CLEARED);
		now.addEventListener('success', () => {
			if (now.result === mark) s.put(id, `told:${tag}`);
		});
		return now;
	});
}

/** Forgets what was told (at the sign-out); the choice stays. */
export async function clearTold(): Promise<void> {
	if (typeof indexedDB === 'undefined') return;
	await withStore('readwrite', (s) => {
		s.delete(IDBKeyRange.bound('told:', 'told:\uffff'));
		return s.put(crypto.randomUUID(), CLEARED);
	});
}

export async function savePushChoice(choice: PushChoice): Promise<void> {
	await withStore('readwrite', (s) => s.put(choice, KEY));
}
