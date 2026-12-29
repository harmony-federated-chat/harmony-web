// SPDX-FileCopyrightText: 2026 Harmony contributors
// SPDX-License-Identifier: Apache-2.0 OR MIT

/** The state of the administration's "Reports" (`AdminReports.svelte`) and "Communities"
 * (`AdminCommunities.svelte`) tabs. */

import type { Backend } from '../backend/backend';
import type { AdminCommunity, OperatorReport, OperatorReportDetail } from '../backend/types';
import { plainText } from './errors';

export class AdminReports {
	view = $state<'open' | 'closed'>('open');
	page = $state(1);
	pages = $state(1);
	/** All open reports. */
	open = $state(0);
	reports = $state.raw<OperatorReport[] | null>(null);
	/** The report that shows in place of the list. */
	selected = $state.raw<OperatorReportDetail | null>(null);
	busy = $state(false);
	notice = $state<string | null>(null);
	/** Only the answer to the last question counts. */
	private asked = 0;

	constructor(private backend: Backend) {}

	async load(): Promise<void> {
		const ask = ++this.asked;
		try {
			const list = await this.backend.adminReports(this.view, this.page);
			if (ask !== this.asked) return;
			// The last one of the last page went away.
			if (this.page > Math.max(1, list.pages)) return this.turn(list.pages);
			this.reports = list.reports;
			this.pages = list.pages;
			this.open = list.open;
		} catch (e) {
			if (ask === this.asked) this.notice = `Could not load the reports: ${plainText(e)}`;
		}
	}

	list(view: 'open' | 'closed'): Promise<void> {
		this.view = view;
		this.reports = null;
		this.close();
		return this.turn(1);
	}

	turn(page: number): Promise<void> {
		this.page = Math.max(1, page);
		return this.load();
	}

	async show(report: OperatorReport): Promise<void> {
		this.notice = null;
		try {
			this.selected = await this.backend.adminReport(report.kind, report.id);
		} catch (e) {
			this.notice = plainText(e);
		}
	}

	close(): void {
		this.selected = null;
		this.notice = null;
	}

	async setStatus(status: OperatorReport['status']): Promise<void> {
		const report = this.selected;
		if (!report || this.busy) return;
		this.busy = true;
		this.notice = null;
		try {
			const changed = await this.backend.adminSetReportStatus(report.kind, report.id, status);
			if (this.selected?.id === report.id) this.selected = changed;
			await this.load();
		} catch (e) {
			this.notice = plainText(e);
		} finally {
			this.busy = false;
		}
	}
}

/** The "Close community" dialog. */
export interface CloseForm {
	id: string;
	name: string;
	note: string;
	error: string | null;
}

export class AdminCommunities {
	search = $state('');
	page = $state(1);
	pages = $state(1);
	communities = $state.raw<AdminCommunity[] | null>(null);
	/** The community whose details show in place of the list. */
	selected = $state.raw<AdminCommunity | null>(null);
	closing = $state<CloseForm | null>(null);
	/** The "Delete for good" dialog, which wants the name typed. */
	deleting = $state<{ typed: string; error: string | null } | null>(null);
	busy = $state(false);
	notice = $state<string | null>(null);
	private asked = 0;

	constructor(private backend: Backend) {}

	async load(): Promise<void> {
		const ask = ++this.asked;
		try {
			const list = await this.backend.adminCommunities(this.search, this.page);
			if (ask !== this.asked) return;
			if (this.page > Math.max(1, list.pages)) return this.turn(list.pages);
			this.communities = list.communities;
			this.pages = list.pages;
		} catch (e) {
			if (ask === this.asked) this.notice = `Could not load the communities: ${plainText(e)}`;
		}
	}

	find(search: string): Promise<void> {
		this.search = search;
		return this.turn(1);
	}

	turn(page: number): Promise<void> {
		this.page = Math.max(1, page);
		return this.load();
	}

	show(community: AdminCommunity | null): void {
		this.selected = community;
		this.notice = null;
	}

	askClose(community: { id: string; name: string }): void {
		this.closing = { id: community.id, name: community.name, note: '', error: null };
	}

	/** Whether it was closed. */
	async close(): Promise<boolean> {
		const form = this.closing;
		if (!form || this.busy) return false;
		this.busy = true;
		form.error = null;
		try {
			const closed = await this.backend.adminCloseCommunity(form.id, form.note);
			this.closing = null;
			if (this.selected?.id === closed.id) this.selected = closed;
		} catch (e) {
			form.error = plainText(e);
			return false;
		} finally {
			this.busy = false;
		}
		await this.load();
		return true;
	}

	async reopen(): Promise<void> {
		const community = this.selected;
		if (!community || this.busy) return;
		this.busy = true;
		this.notice = null;
		try {
			await this.backend.adminOpenCommunity(community.id);
			const { closed: _, ...open } = community;
			if (this.selected?.id === community.id) this.selected = open;
			await this.load();
		} catch (e) {
			this.notice = plainText(e);
		} finally {
			this.busy = false;
		}
	}

	askDelete(): void {
		this.deleting = { typed: '', error: null };
	}

	async delete(): Promise<void> {
		const form = this.deleting;
		const community = this.selected;
		if (!form || !community || this.busy || form.typed.trim() !== community.name) return;
		this.busy = true;
		form.error = null;
		try {
			await this.backend.adminDeleteCommunity(community.id);
			this.deleting = null;
			this.show(null);
		} catch (e) {
			form.error = plainText(e);
			return;
		} finally {
			this.busy = false;
		}
		await this.load();
	}
}
