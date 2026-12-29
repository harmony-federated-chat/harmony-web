// SPDX-FileCopyrightText: 2026 Harmony contributors
// SPDX-License-Identifier: Apache-2.0 OR MIT

/** The state of the two "Servers" pages: the administration's (`AdminServers.svelte`) and the
 * community settings tab (`ModServers.svelte`). */

import type { Backend } from '../backend/backend';
import type { FederationPolicy, ServerInfo } from '../backend/types';
import { cleanDomain } from './servers';
import { plainText } from './errors';

const NOT_A_DOMAIN = 'That is not a domain name, like example.org.';

/** The "Block a server" dialog; `fixed` when it was opened from a server's details. */
export interface BlockForm {
	domain: string;
	fixed: boolean;
	subdomains: boolean;
	note: string;
	error: string | null;
}

export class AdminServers {
	search = $state('');
	page = $state(1);
	pages = $state(1);
	servers = $state.raw<ServerInfo[] | null>(null);
	/** The server whose details show in place of the list. */
	selected = $state.raw<ServerInfo | null>(null);
	form = $state<BlockForm | null>(null);
	busy = $state(false);
	notice = $state<string | null>(null);
	/** Only the answer to the last question counts. */
	private asked = 0;

	constructor(private backend: Backend) {}

	async load(): Promise<void> {
		const ask = ++this.asked;
		try {
			const list = await this.backend.adminServers(this.search, this.page);
			if (ask !== this.asked) return;
			// The last one of the last page went away.
			if (this.page > Math.max(1, list.pages)) return this.turn(list.pages);
			this.servers = list.servers;
			this.pages = list.pages;
		} catch (e) {
			if (ask === this.asked) this.notice = `Could not load the servers: ${plainText(e)}`;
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

	open(server: ServerInfo | null): void {
		this.selected = server;
		this.notice = null;
	}

	/** Asks about blocking `domain`, or with none about a server that is typed in. */
	ask(domain?: string): void {
		this.form = { domain: domain ?? '', fixed: !!domain, subdomains: true, note: '', error: null };
	}

	async block(): Promise<void> {
		const form = this.form;
		if (!form || this.busy) return;
		const domain = form.fixed ? form.domain : cleanDomain(form.domain);
		if (!domain) {
			form.error = NOT_A_DOMAIN;
			return;
		}
		this.busy = true;
		form.error = null;
		try {
			const server = await this.backend.adminBlockServer(domain, form.subdomains, form.note);
			this.form = null;
			this.open(server);
		} catch (e) {
			form.error = plainText(e);
			return;
		} finally {
			this.busy = false;
		}
		await this.load();
	}

	/** Lifts the block that covers the selected server, which may be one on a domain above it. */
	async unblock(): Promise<void> {
		const server = this.selected;
		if (!server?.coveredBy || this.busy) return;
		this.busy = true;
		this.notice = null;
		try {
			await this.backend.adminUnblockServer(server.coveredBy);
			// Asked for by name: what is left of it, if the server still lists it.
			const list = await this.backend.adminServers(server.domain, 1);
			if (this.selected?.domain === server.domain) this.selected = list.servers.find((s) => s.domain === server.domain) ?? null;
			await this.load();
		} catch (e) {
			this.notice = plainText(e);
		} finally {
			this.busy = false;
		}
	}
}

export class CommunityServers {
	/** The policy the community has; `null` while it loads. */
	saved = $state.raw<FederationPolicy | null>(null);
	mode = $state<FederationPolicy['mode']>('open');
	domains = $state.raw<string[]>([]);
	/** The domain being typed. */
	typed = $state('');
	busy = $state(false);
	error = $state<string | null>(null);
	note = $state<string | null>(null);

	constructor(private api: { load(): Promise<FederationPolicy>; save(policy: FederationPolicy): Promise<void> }) {}

	/** What the form says; "Everyone" keeps no list. */
	get draft(): FederationPolicy {
		return { mode: this.mode, domains: this.mode === 'open' ? [] : this.domains };
	}

	get dirty(): boolean {
		const s = this.saved;
		if (!s) return false;
		const domains = this.draft.domains;
		return s.mode !== this.mode || (this.mode !== 'open' && (s.domains.length !== domains.length || domains.some((d) => !s.domains.includes(d))));
	}

	async load(): Promise<void> {
		// What was typed and not saved stays when the tab is chosen again.
		if (this.dirty) return;
		try {
			this.saved = await this.api.load();
			this.reset();
		} catch (e) {
			this.error = `Could not load the servers: ${plainText(e)}`;
		}
	}

	reset(): void {
		if (!this.saved) return;
		this.mode = this.saved.mode;
		this.domains = this.saved.domains;
		this.typed = '';
		this.error = null;
		this.note = null;
	}

	choose(mode: FederationPolicy['mode']): void {
		this.mode = mode;
		this.note = null;
	}

	add(): void {
		const domain = cleanDomain(this.typed);
		if (!domain) {
			this.error = NOT_A_DOMAIN;
			return;
		}
		if (!this.domains.includes(domain)) this.domains = [...this.domains, domain];
		this.typed = '';
		this.error = null;
		this.note = null;
	}

	remove(domain: string): void {
		this.domains = this.domains.filter((d) => d !== domain);
		this.note = null;
	}

	async save(): Promise<void> {
		if (this.busy) return;
		// A domain still in the field is meant too.
		if (this.mode !== 'open' && this.typed.trim()) {
			this.add();
			if (this.error) return;
		}
		const policy = this.draft;
		this.busy = true;
		this.error = null;
		try {
			await this.api.save(policy);
			this.saved = policy;
			this.reset();
			this.note = 'Saved.';
		} catch (e) {
			this.error = plainText(e);
		} finally {
			this.busy = false;
		}
	}
}
