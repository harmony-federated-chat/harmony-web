// SPDX-FileCopyrightText: 2026 Harmony contributors
// SPDX-License-Identifier: Apache-2.0 OR MIT

// The message list as one stop for Tab (the keys are decided in logic/roving.ts). A Svelte action
// for the scrolling list: one observer and two listeners, however many messages there are.

import { isField, paneField } from './field';
import { rove } from './logic/roving';

const STOP = '.msg, .blocked button';
const FOCUSABLE = 'a[href], button, input, select, textarea, summary, audio, video, [tabindex]';

export interface Ends {
	/** Arrow up on the first message that is loaded, down on the last. */
	past(end: 'start' | 'end'): void;
}

/** The buttons of a message and of the line of readers under it, those that are shown. */
function inner(stop: HTMLElement): HTMLElement[] {
	const under = stop.nextElementSibling?.matches('.readers') ? [stop.nextElementSibling as HTMLElement] : [];
	return [...stop.querySelectorAll<HTMLElement>(FOCUSABLE), ...under].filter((el) => el.checkVisibility() && !el.matches(':disabled'));
}

export function roving(list: HTMLElement, ends: Ends) {
	let current: HTMLElement | undefined;
	const stops = () => [...list.querySelectorAll<HTMLElement>(STOP)];

	/** Nothing in the list is reached by Tab by itself; the field being edited and a picker are. */
	function quiet(root: Element) {
		const all = root.matches(FOCUSABLE) ? [root] : [];
		for (const el of [...all, ...root.querySelectorAll(FOCUSABLE)]) {
			if (el !== current && !el.matches('textarea') && !el.closest('.picker, dialog')) (el as HTMLElement).tabIndex = -1;
		}
		for (const el of [root, ...root.querySelectorAll('.msg')]) {
			if (el !== current && el.matches('.msg')) (el as HTMLElement).tabIndex = -1;
		}
	}

	function choose(stop: HTMLElement | undefined) {
		if (current && current !== stop) current.tabIndex = -1;
		current = stop;
		if (stop) stop.tabIndex = 0;
	}

	/** Without the focus in the list, the stop is the newest message. */
	function settle() {
		if (current?.isConnected && list.contains(document.activeElement)) return;
		choose([...list.querySelectorAll<HTMLElement>('.msg')].at(-1));
	}

	const observer = new MutationObserver((changes) => {
		for (const change of changes) for (const node of change.addedNodes) if (node instanceof Element) quiet(node);
		settle();
	});

	function focusin(e: FocusEvent) {
		const stop = (e.target as Element).closest<HTMLElement>(STOP);
		if (stop) choose(stop);
	}

	function keydown(e: KeyboardEvent) {
		if (e.ctrlKey || e.metaKey || e.altKey || e.shiftKey || e.isComposing) return;
		const target = e.target as HTMLElement;
		if (isField(target) || target.closest('.picker, dialog')) return;
		// Sound and video use the arrows themselves; Escape leads out.
		if (target.matches('audio, video') && e.key.startsWith('Arrow')) return;
		const all = stops();
		const stop = target.closest<HTMLElement>(STOP) ?? (target.matches('.readers') ? (target.previousElementSibling as HTMLElement) : null);
		const at = stop ? all.indexOf(stop) : -1;
		if (!stop || at < 0) return;
		if (e.key === 'Tab') {
			// Tab goes on to where one writes, not to the button before it.
			const field = paneField(list);
			if (!field) return;
			e.preventDefault();
			field.focus();
			return;
		}
		const buttons = inner(stop);
		const index = buttons.indexOf(target);
		const move = rove(e.key, at, { inner: index < 0 ? null : index, count: buttons.length }, all.length);
		// Enter and the arrows on a line of its own (blocked messages) press and move as usual.
		if (!move || (e.key === 'Enter' && target !== stop)) return;
		e.preventDefault();
		e.stopPropagation();
		if ('stop' in move) all[move.stop].focus();
		else if ('inner' in move) buttons[move.inner].focus();
		else ends.past(move.past);
	}

	quiet(list);
	settle();
	observer.observe(list, { childList: true, subtree: true });
	list.addEventListener('focusin', focusin);
	list.addEventListener('keydown', keydown);
	return {
		destroy() {
			observer.disconnect();
			list.removeEventListener('focusin', focusin);
			list.removeEventListener('keydown', keydown);
		}
	};
}
