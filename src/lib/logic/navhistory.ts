// SPDX-FileCopyrightText: 2026 Harmony contributors
// SPDX-License-Identifier: Apache-2.0 OR MIT

// Back and forward through where the user has been, like a browser. Port of the desktop's
// `navhistory.rs`. The web does not keep its own stack to walk: the browser's history holds the
// pages, and this list mirrors it (one place per history entry) so that the app's buttons know
// whether there is somewhere to go, and how many entries to step (`history.go(delta)`) to skip
// places that are gone.

/** The most places remembered behind the current one. */
export const CAP = 50;

export class Places<T = string> {
	private list: T[] = [];
	private at = -1;

	constructor(private same: (a: T, b: T) => boolean = (a, b) => a === b) {}

	get current(): T | undefined {
		return this.list[this.at];
	}

	/** The user went somewhere new: the places ahead are forgotten. The same place again is not
	 * added. */
	visit(place: T) {
		const cur = this.current;
		if (cur !== undefined && this.same(cur, place)) return;
		this.list.splice(this.at + 1);
		this.list.push(place);
		if (this.list.length > CAP + 1) this.list.shift();
		this.at = this.list.length - 1;
	}

	/** The current place was replaced (a redirect), not left. */
	replace(place: T) {
		if (this.at < 0) this.visit(place);
		else this.list[this.at] = place;
	}

	canBack(): boolean {
		return this.at > 0;
	}

	canForward(): boolean {
		return this.at >= 0 && this.at < this.list.length - 1;
	}

	/** How many entries to step to reach the nearest place before this one that `exists`
	 * (negative), or `null`. Places that are gone are stepped over. */
	back(exists: (p: T) => boolean = () => true): number | null {
		return this.find(-1, exists);
	}

	/** As `back`, forward (positive). */
	forward(exists: (p: T) => boolean = () => true): number | null {
		return this.find(1, exists);
	}

	private find(dir: 1 | -1, exists: (p: T) => boolean): number | null {
		const cur = this.current;
		for (let i = this.at + dir; i >= 0 && i < this.list.length; i += dir) {
			const p = this.list[i];
			if (exists(p) && (cur === undefined || !this.same(p, cur))) return i - this.at;
		}
		return null;
	}

	/** The browser went `delta` entries (a back or forward button, `history.go`). A step to a
	 * place that is not the one remembered there (the list and the history differ) starts over
	 * from `place`. */
	moved(delta: number, place: T) {
		const to = this.at + delta;
		if (to >= 0 && to < this.list.length && this.same(this.list[to], place)) this.at = to;
		else this.visit(place);
	}
}
