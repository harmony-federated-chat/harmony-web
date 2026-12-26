// SPDX-FileCopyrightText: 2026 Harmony contributors
// SPDX-License-Identifier: Apache-2.0 OR MIT
import { describe, expect, it } from 'vitest';
import { lastPress, pressed, watchPresses } from './last-press';

const edges = { left: 1, top: 2, right: 3, bottom: 4 };

/** A window that keeps the listeners, to call them. */
function fakeWindow() {
	const on: Record<string, (e: unknown) => void> = {};
	watchPresses({ addEventListener: (t: string, f: (e: unknown) => void) => (on[t] = f), removeEventListener: () => {} } as unknown as Window);
	return on;
}
const target = (inDialog: boolean) => {
	const button = { getBoundingClientRect: () => ({ left: 10, top: 20, right: 30, bottom: 40 }), closest: (s: string) => (s === 'dialog' && inDialog ? {} : null) };
	return { target: { closest: () => button } };
};

describe('the last press', () => {
	it('is remembered for a while', () => {
		pressed(edges, 1000);
		expect(lastPress(5000)).toEqual(edges);
		expect(lastPress(12_000)).toBeNull();
	});
	it('is the button that was pressed, not one inside a dialog', () => {
		const on = fakeWindow();
		on.click(target(false));
		expect(lastPress()).toEqual({ left: 10, top: 20, right: 30, bottom: 40 });
		pressed(edges);
		on.click(target(true));
		expect(lastPress()).toEqual(edges);
	});
	it('is forgotten with a shortcut', () => {
		const on = fakeWindow();
		pressed(edges);
		on.keydown({ ctrlKey: false });
		expect(lastPress()).toEqual(edges);
		on.keydown({ ctrlKey: true });
		expect(lastPress()).toBeNull();
	});
});
