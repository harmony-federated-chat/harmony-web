// SPDX-FileCopyrightText: 2026 Harmony contributors
// SPDX-License-Identifier: Apache-2.0 OR MIT
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { clearTold, readTold, saveTold, toldMark } from './push-setting';

// Just enough of IndexedDB for one store: requests succeed in the order they were made.
const kept = new Map<string, unknown>();
function request(run: () => unknown) {
	const after: (() => void)[] = [];
	const r = { result: undefined as unknown, onsuccess: undefined as (() => void) | undefined, addEventListener: (_: string, f: () => void) => after.push(f) };
	queueMicrotask(() => {
		r.result = run();
		for (const f of after) f();
		r.onsuccess?.();
	});
	return r;
}
const store = {
	get: (key: string) => request(() => kept.get(key)),
	put: (value: unknown, key: string) => request(() => void kept.set(key, value)),
	delete: (range: { from: string; to: string }) =>
		request(() => {
			for (const key of kept.keys()) if (key >= range.from && key <= range.to) kept.delete(key);
		})
};

beforeAll(() => {
	vi.stubGlobal('indexedDB', { open: () => request(() => ({ transaction: () => ({ objectStore: () => store }), close: () => {} })) });
	vi.stubGlobal('IDBKeyRange', { bound: (from: string, to: string) => ({ from, to }) });
});
afterAll(() => vi.unstubAllGlobals());

describe('what was told', () => {
	it('is kept, unless a sign-out came in between', async () => {
		const before = await toldMark();
		await saveTold('c', 'm1', before);
		expect(await readTold('c')).toBe('m1');
		await clearTold();
		await saveTold('c', 'm2', before);
		expect(await readTold('c')).toBeUndefined();
		await saveTold('c', 'm3', await toldMark());
		expect(await readTold('c')).toBe('m3');
	});
});
