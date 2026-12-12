// SPDX-FileCopyrightText: 2026 Harmony contributors
// SPDX-License-Identifier: Apache-2.0 OR MIT

/** The tabs of the Moderate screen: reports, audit log, content rules, slow mode, webhooks
 * (desktop `moderation.rs`, `integrations.rs`). Each takes its backend calls as an `api`. */

import type { AuditPage, Id, ReportAction, ReportItem, RuleSpec, WebhookInfo } from '../backend/types';

const message = (e: unknown) => (e instanceof Error ? e.message : String(e));

/** Longest slow mode, as the host allows (spec §2.13). */
export const MAX_SLOWMODE = 21_600;

/** The seconds typed for slow mode: empty or `0` is off. */
export function parseSlowmode(s: string): { value: number } | { error: string } {
	const t = s.trim();
	if (!t) return { value: 0 };
	if (!/^\d+$/.test(t)) return { error: 'Type a number of seconds.' };
	const n = Number(t);
	return n <= MAX_SLOWMODE ? { value: n } : { error: `At most ${MAX_SLOWMODE} seconds (6 hours).` };
}

/** The reasons offered when reporting a message (desktop `REPORT_REASONS`). */
export const REPORT_REASONS: [string, string][] = [
	['spam', 'Spam'],
	['harassment', 'Harassment'],
	['illegal', 'Illegal content'],
	['self_harm', 'Self harm'],
	['other', 'Something else']
];
export const reasonLabel = (r: string) => REPORT_REASONS.find(([k]) => k === r)?.[1] ?? r;
export const isOpen = (r: ReportItem) => r.status === 'open';

export class SlowTab {
	/** What is typed per channel. */
	typed = $state<Record<Id, string>>({});
	notice = $state<string | null>(null);
	constructor(
		private api: {
			setSlowmode(channel: Id, seconds: number): Promise<void>;
			changed(): Promise<void>;
		}
	) {}

	/** The text of a channel's field: what is typed, else the current value. */
	value(channel: Id, current: number): string {
		return this.typed[channel] ?? String(current);
	}

	async set(channel: Id, current: number) {
		const r = parseSlowmode(this.value(channel, current));
		if ('error' in r) {
			this.notice = r.error;
			return;
		}
		try {
			await this.api.setSlowmode(channel, r.value);
			this.notice = r.value === 0 ? 'Slow mode is off.' : `Slow mode is ${r.value} seconds.`;
			delete this.typed[channel];
			await this.api.changed();
		} catch (e) {
			this.notice = message(e);
		}
	}
}

export class ReportsTab {
	reports = $state.raw<ReportItem[] | null>(null);
	onlyOpen = $state(true);
	selected = $state<Id | null>(null);
	busy = $state(false);
	notice = $state<string | null>(null);
	constructor(
		private api: {
			list(): Promise<ReportItem[]>;
			act(r: ReportItem, a: ReportAction): Promise<void>;
		}
	) {}

	loaded(list: ReportItem[]) {
		if (this.selected === null) this.selected = list.find(isOpen)?.id ?? null;
		this.reports = list;
	}
	visible(): ReportItem[] {
		return (this.reports ?? []).filter((r) => !this.onlyOpen || isOpen(r));
	}
	selectedReport(): ReportItem | undefined {
		return this.reports?.find((r) => r.id === this.selected);
	}

	async load() {
		try {
			this.loaded(await this.api.list());
		} catch (e) {
			this.notice = `Could not load reports: ${message(e)}`;
		}
	}

	async act(action: ReportAction) {
		const r = this.selectedReport();
		if (!r || this.busy || !isOpen(r)) return;
		this.busy = true;
		this.notice = null;
		try {
			await this.api.act(r, action);
			this.notice = 'Done. The audit log has it.';
		} catch (e) {
			this.notice = message(e);
		} finally {
			this.busy = false;
		}
		await this.load();
	}
}

export class AuditTab {
	page = $state.raw<AuditPage | null>(null);
	notice = $state<string | null>(null);
	constructor(private api: { page(before?: string): Promise<AuditPage> }) {}

	loaded(page: AuditPage, append: boolean) {
		this.page = append && this.page ? { items: [...this.page.items, ...page.items], next: page.next } : page;
	}
	async load() {
		try {
			this.loaded(await this.api.page(), false);
		} catch (e) {
			this.notice = `Could not load the audit log: ${message(e)}`;
		}
	}
	async more() {
		const next = this.page?.next;
		if (!next) return;
		try {
			this.loaded(await this.api.page(next), true);
		} catch (e) {
			this.notice = `Could not load the audit log: ${message(e)}`;
		}
	}
}

export class RulesTab {
	rules = $state.raw<RuleSpec[]>([]);
	/** The rule being written: name, patterns (one per line). */
	newName = $state('');
	newPatterns = $state('');
	regex = $state(false);
	block = $state(true);
	flag = $state(true);
	busy = $state(false);
	notice = $state<string | null>(null);
	constructor(
		private api: { save(rules: RuleSpec[]): Promise<void> },
		rules: RuleSpec[]
	) {
		this.rules = rules;
	}

	add() {
		const patterns = this.newPatterns
			.split('\n')
			.map((l) => l.trim())
			.filter(Boolean);
		if (!this.newName.trim() || patterns.length === 0) {
			this.notice = 'Give the rule a name and at least one pattern.';
			return;
		}
		if (!this.block && !this.flag) {
			this.notice = 'Choose what the rule does: block, flag or both.';
			return;
		}
		const rule: RuleSpec = {
			id: `rule-${Date.now()}`,
			name: this.newName.trim(),
			regex: this.regex,
			patterns,
			block: this.block,
			flag: this.flag
		};
		this.rules = [...this.rules, rule];
		this.newName = this.newPatterns = '';
		this.notice = 'Rule added. Save to apply it.';
	}

	remove(i: number) {
		if (i < 0 || i >= this.rules.length) return;
		this.rules = this.rules.filter((_, j) => j !== i);
		this.notice = 'Rule removed. Save to apply it.';
	}

	async save() {
		this.busy = true;
		try {
			await this.api.save(this.rules);
			this.notice = "Rules saved. Members' apps pick them up now.";
		} catch (e) {
			this.notice = message(e);
		} finally {
			this.busy = false;
		}
	}
}

export const HOOK_NAME_MAX = 80;
export const HOOK_AVATAR_MAX = 512;

/** A new webhook's name and picture address, checked. */
export function checkNewHook(name: string, avatar: string): { name: string; avatar?: string } | { error: string } {
	const n = name.trim();
	if (!n || [...n].length > HOOK_NAME_MAX) return { error: `Give it a name of 1 to ${HOOK_NAME_MAX} characters.` };
	const a = avatar.trim();
	if (!a) return { name: n };
	if (!a.startsWith('https://') || a.length > HOOK_AVATAR_MAX)
		return {
			error: `The picture must be an https address of at most ${HOOK_AVATAR_MAX} characters.`
		};
	return { name: n, avatar: a };
}

/** A webhook that was created or renamed: replaces the old one or is added. */
export function upsertHook(list: WebhookInfo[], hook: WebhookInfo): WebhookInfo[] {
	return list.some((h) => h.id === hook.id) ? list.map((h) => (h.id === hook.id ? hook : h)) : [...list, hook];
}

export interface HooksApi {
	list(): Promise<WebhookInfo[]>;
	create(channel: Id, name: string, avatar?: string): Promise<{ webhook: WebhookInfo; url: string }>;
	rename(id: Id, name: string): Promise<WebhookInfo>;
	remove(id: Id): Promise<void>;
}

export class HooksTab {
	hooks = $state.raw<WebhookInfo[]>([]);
	channel = $state<Id | null>(null);
	name = $state('');
	avatar = $state('');
	/** The webhook just made: its link is shown once. */
	created = $state<{ webhook: WebhookInfo; url: string } | null>(null);
	renaming = $state<{ id: Id; name: string } | null>(null);
	confirmDelete = $state<Id | null>(null);
	busy = $state(false);
	notice = $state<string | null>(null);

	/** `channels`: the ids of the community's text channels. */
	constructor(
		private api: HooksApi,
		public channels: Id[]
	) {}

	loaded(list: WebhookInfo[]) {
		this.hooks = list;
	}
	async load() {
		try {
			this.hooks = await this.api.list();
		} catch (e) {
			this.notice = `Could not load the webhooks: ${message(e)}`;
		}
	}

	async create() {
		const channel = this.channel ?? this.channels[0];
		if (!channel) {
			this.notice = 'Choose a channel.';
			return;
		}
		const checked = checkNewHook(this.name, this.avatar);
		if ('error' in checked) {
			this.notice = checked.error;
			return;
		}
		if (this.busy) return;
		this.busy = true;
		this.notice = null;
		try {
			const made = await this.api.create(channel, checked.name, checked.avatar);
			this.name = this.avatar = '';
			this.created = made;
			this.hooks = upsertHook(this.hooks, made.webhook);
		} catch (e) {
			this.notice = `Could not make the webhook: ${message(e)}`;
		} finally {
			this.busy = false;
		}
	}
	hide() {
		this.created = null;
	}

	startRename(h: WebhookInfo) {
		this.renaming = { id: h.id, name: h.name };
	}
	async saveRename() {
		const r = this.renaming;
		if (!r) return;
		const checked = checkNewHook(r.name, '');
		if ('error' in checked) {
			this.notice = checked.error;
			return;
		}
		try {
			this.hooks = upsertHook(this.hooks, await this.api.rename(r.id, checked.name));
			this.renaming = null;
			this.notice = null;
		} catch (e) {
			this.notice = `Could not rename it: ${message(e)}`;
		}
	}
	askDelete(id: Id) {
		this.confirmDelete = id;
	}
	async remove(id: Id) {
		this.confirmDelete = null;
		try {
			await this.api.remove(id);
			if (this.created?.webhook.id === id) this.created = null;
			this.hooks = this.hooks.filter((h) => h.id !== id);
		} catch (e) {
			this.notice = `Could not delete it: ${message(e)}`;
		}
	}
}
