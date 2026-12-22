// SPDX-FileCopyrightText: 2026 Harmony contributors
// SPDX-License-Identifier: Apache-2.0 OR MIT

// The list "Who can read this channel": the people in the channel's encryption group.

import type { Id } from '../backend/types';

export class Readers {
	open = $state(false);
	/** `undefined` while asking, `null` if it is not known. */
	people = $state<Id[] | null | undefined>(undefined);
	private channel: Id = '';
	private asked = 0;

	constructor(private load: (channel: Id) => Promise<Id[] | null>) {}

	show(channel: Id): void {
		this.channel = channel;
		this.people = undefined;
		this.open = true;
		this.refresh();
	}

	/** Asks again; the list shown stays until the answer is there. */
	refresh(): void {
		if (!this.open) return;
		const n = ++this.asked;
		const take = (people: Id[] | null) => {
			if (n === this.asked) this.people = people;
		};
		void this.load(this.channel).then(take, () => take(null));
	}

	close(): void {
		this.open = false;
		this.asked++;
	}
}
