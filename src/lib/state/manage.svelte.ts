// SPDX-FileCopyrightText: 2026 Harmony contributors
// SPDX-License-Identifier: Apache-2.0 OR MIT

/** Community management (desktop `view/dialog/community.rs`, `app/dialogs.rs`, `app/navigation.rs`
 * channel moves, `app/chanperms.rs`, `moderation.rs`): which dialog or menu is open, and what
 * changing a community, its channels and categories, their order, their permissions and the
 * roles does. The widgets are in `components/`. */

import { plainText } from '../logic/errors';
import type { Channel, Id, MemberAction, ReportAction } from '../backend/types';
import { ChanPermsEditor } from '../logic/chanperms.svelte';
import {
	dropCategory,
	dropChannel,
	dropVoice,
	groupsOf,
	layout,
	moveCategory,
	moveChannel,
	moveChannelTo,
	removeCategory,
	removeChannel,
	withPlacements,
	type DropAt,
	type Group,
	type Step
} from '../logic/chanlayout';
import { firstTab, modTabs, settingsTabs, type ModTab, type Screen } from '../logic/moderation';
import { checkImage } from '../logic/profile';
import { AuditTab, HooksTab, ReportsTab, REPORT_REASONS, RulesTab, SlowTab } from '../logic/modtabs.svelte';
import { doneText, type ModTarget } from '../logic/usermenu';
import { MemberRoles, RolesTab } from '../logic/roles.svelte';
import { CommunityServers } from '../logic/servers.svelte';
import type { AppState } from './app.svelte';

export type ChannelKind = 'text' | 'announcement' | 'forum' | 'voice';
const message = plainText;

/** The Moderate screen of one community. */
export class ModerateState {
	tab = $state<ModTab>('reports');
	roles = $state<RolesTab | null>(null);
	reports = $state<ReportsTab | null>(null);
	audit = $state<AuditTab | null>(null);
	rules = $state<RulesTab | null>(null);
	slow = $state<SlowTab | null>(null);
	hooks = $state<HooksTab | null>(null);
	servers = $state<CommunityServers | null>(null);
	notice = $state<string | null>(null);
	constructor(
		readonly community: Id,
		readonly screen: Screen = 'moderation'
	) {}
}

interface Form {
	busy: boolean;
	error: string | null;
}

export class ManageState {
	/** The community settings dialog: name and description as typed, and a note after saving. */
	settings = $state<
		| (Form & {
				community: Id;
				name: string;
				description: string;
				note: string | null;
		  })
		| null
	>(null);
	/** Confirming the deletion of a community: the name has to be typed. */
	deleteCommunity = $state<(Form & { community: Id; name: string; typed: string }) | null>(null);
	/** New channel: in which community, and the category it starts in. */
	newChannel = $state<
		| (Form & {
				community: Id;
				category: Id | null;
				kind: ChannelKind;
				name: string;
				topic: string;
		  })
		| null
	>(null);
	newCategory = $state<(Form & { community: Id; name: string }) | null>(null);
	/** The community banner dialog (the desktop's `Dialog::CommunityBanner`), opened from the settings. */
	banner = $state<(Form & { community: Id; note: string | null }) | null>(null);
	renaming = $state<(Form & { community: Id; id: Id; name: string; category: boolean }) | null>(null);
	deletingChannel = $state<(Form & { community: Id; id: Id; title: string; body: string }) | null>(null);
	/** The channel, category or community (the menu under its name) whose menu is open. */
	menu = $state<{ kind: 'channel' | 'category' | 'pinned' | 'community'; id: Id } | null>(null);
	chanPerms = $state<{ community: Id; editor: ChanPermsEditor } | null>(null);
	moderate = $state<ModerateState | null>(null);
	/** Reporting a message: the reason (an index into `REPORT_REASONS`) and a comment. */
	reporting = $state<(Form & { channel: Id; message: Id; reason: number; comment: string }) | null>(null);
	/** Reporting a whole server to the administrator of one's own. */
	reportingServer = $state<(Form & { domain: string; reason: number; comment: string }) | null>(null);
	/** The menu on a user, drawn at the pointer. `community` is absent in a DM. */
	userMenu = $state<{
		user: Id;
		community: Id | null; conversationId?: Id;
		x: number;
		y: number;
	} | null>(null);
	/** Confirming a mod action on a member. */
	modConfirm = $state<(Form & { community: Id; user: Id; target: ModTarget; reason: string }) | null>(null);
	/** What the last mod action did, shown as a note. */
	modNote = $state<string | null>(null);

	/** Runs a dialog's job: busy meanwhile, the refusal shown in the dialog. */
	async attempt<T>(form: Form | null, job: () => Promise<T>): Promise<T | undefined> {
		if (!form || form.busy) return undefined;
		form.busy = true;
		form.error = null;
		try {
			return await job();
		} catch (e) {
			form.error = message(e);
			return undefined;
		} finally {
			form.busy = false;
		}
	}

	constructor(private app: AppState) {}

	private get backend() {
		return this.app.backend;
	}

	// --- the community ---------------------------------------------------

	openSettings(community: Id) {
		const c = this.app.communities.find((x) => x.id === community);
		this.settings = {
			community,
			name: c?.name ?? '',
			description: c?.description ?? '',
			note: null,
			busy: false,
			error: null
		};
		const screen = new ModerateState(community, 'settings');
		screen.tab = 'overview';
		this.moderate = screen;
	}

	openDeleteCommunity(community: Id) {
		const name = this.app.communities.find((x) => x.id === community)?.name ?? '';
		this.deleteCommunity = {
			community,
			name,
			typed: '',
			busy: false,
			error: null
		};
	}

	openNewChannel(community: Id, category: Id | null) {
		this.newChannel = {
			community,
			category,
			kind: 'text',
			name: '',
			topic: '',
			busy: false,
			error: null
		};
	}

	openNewCategory(community: Id) {
		this.newCategory = { community, name: '', busy: false, error: null };
	}

	async saveCommunity(community: Id, name: string, description: string) {
		await this.backend.updateCommunity(community, name.trim(), description.trim());
		await this.app.loadCommunity(community);
		const c = this.app.communities.find((x) => x.id === community);
		if (c) {
			c.name = name.trim();
			c.description = description.trim();
		}
	}

	/** A picture chosen for the icon or the banner, checked and set; `form` says what came of it. */
	async pickImage(form: (Form & { community: Id; note: string | null }) | null, kind: 'icon' | 'banner', input: HTMLInputElement) {
		const file = input.files?.[0];
		input.value = '';
		if (!file || !form) return;
		const bad = checkImage(file);
		if (bad) {
			form.error = bad;
			return;
		}
		const ok = await this.attempt(form, async () => {
			if (kind === 'icon') await this.setIcon(form.community, file);
			else await this.setBanner(form.community, file);
			return true;
		});
		if (ok) form.note = kind === 'icon' ? 'Icon set.' : 'Banner set.';
	}

	async setIcon(community: Id, file: File) {
		await this.backend.setCommunityIcon(community, file);
		this.app.forgetCommunityPictures(community);
	}

	openBanner(community: Id) {
		this.banner = { community, note: null, busy: false, error: null };
	}

	async setBanner(community: Id, file: File) {
		await this.backend.setCommunityBanner(community, file);
		this.app.forgetCommunityPictures(community);
	}

	/** Deletes the community once its name is typed exactly. */
	async deleteCommunityConfirmed(community: Id, name: string, typed: string) {
		if (typed !== name) throw new Error("Type the community's name exactly to delete it.");
		await this.backend.deleteCommunity(community);
		this.app.handleEvent({ type: 'community.removed', communityId: community, reason: 'deleted' });
		this.deleteCommunity = null;
		this.closeModerate();
	}

	// --- channels and categories -----------------------------------------

	async createChannel(community: Id, name: string, category: Id | null, kind: ChannelKind, topic: string) {
		if (!name.trim()) throw new Error('Give it a name.');
		const ch = await this.app.createChannel(community, name.trim(), category, {
			kind,
			topic: topic.trim()
		});
		this.newChannel = null;
		return ch;
	}

	async createCategory(community: Id, name: string) {
		if (!name.trim()) throw new Error('Give it a name.');
		await this.backend.createCategory(community, name.trim());
		await this.app.loadCommunity(community);
		this.newCategory = null;
	}

	openRename(community: Id, id: Id, name: string, category: boolean) {
		this.menu = null;
		this.renaming = { community, id, name, category, busy: false, error: null };
	}

	async rename(community: Id, id: Id, name: string) {
		if (!name.trim()) throw new Error('Give it a name.');
		await this.backend.renameChannel(id, name.trim());
		await this.app.loadCommunity(community);
		this.renaming = null;
	}

	/** Asks first: the text is the desktop's. */
	askDeleteChannel(community: Id, id: Id) {
		const s = this.app.structure[community];
		this.menu = null;
		const ch = s?.channels.find((c) => c.id === id);
		if (ch) {
			this.deletingChannel = {
				community,
				id,
				title: `Delete #${ch.name}?`,
				body: 'The channel and all its messages are deleted for everyone. This cannot be undone.',
				busy: false,
				error: null
			};
			return;
		}
		const voice = s?.voice?.find((c) => c.id === id);
		if (voice) {
			this.deletingChannel = {
				community,
				id,
				title: `Delete ${voice.name}?`,
				body: 'The voice channel is deleted for everyone, and anyone in it is disconnected.',
				busy: false,
				error: null
			};
			return;
		}
		const cat = s?.categories.find((c) => c.id === id);
		if (!cat) return;
		const n = s.channels.filter((c) => c.categoryId === id).length;
		this.deletingChannel = {
			community,
			id,
			title: `Delete ${cat.name}?`,
			body: n ? `${n === 1 ? 'Its channel is kept and moves' : `Its ${n} channels are kept and move`} out of the category.` : 'The category is deleted.',
			busy: false,
			error: null
		};
	}

	async deleteChannel(community: Id, id: Id) {
		await this.backend.deleteChannel(id);
		const s = this.app.structure[community];
		if (s?.voice?.some((c) => c.id === id)) {
			this.app.structure[community] = { ...s, voice: s.voice.filter((c) => c.id !== id) };
		} else if (s) {
			// Shown at once; the host's answer follows with the reload.
			const next = removeChannel(groupsOf(s), id);
			const gone = s.categories.some((c) => c.id === id) ? removeCategory(next, id) : next;
			if (gone)
				this.app.structure[community] = withPlacements(
					{
						...s,
						channels: s.channels.filter((c) => c.id !== id),
						categories: s.categories.filter((c) => c.id !== id)
					},
					layout(gone)
				);
		}
		await this.app.loadCommunity(community);
		this.deletingChannel = null;
	}

	// --- channel order -----------------------------------------------------

	groups(community: Id): Group<import('../backend/types').Channel>[] {
		const s = this.app.structure[community];
		return s ? groupsOf(s) : [];
	}

	/** Shows the new order at once and sends it; a refusal brings the old one back. */
	private async place(community: Id, next: Group[] | null) {
		const s = this.app.structure[community];
		if (!next || !s) return;
		const placements = layout(next);
		this.app.structure[community] = withPlacements(s, placements);
		try {
			await this.backend.setChannelLayout(community, placements);
		} catch (e) {
			this.app.error = `Could not move it: ${message(e)}`;
		}
		await this.app.loadCommunity(community);
	}

	async moveChannel(community: Id, id: Id, step: Step) {
		this.menu = null;
		await this.place(community, moveChannel(this.groups(community), id, step));
	}
	async moveChannelTo(community: Id, id: Id, target: Id) {
		this.menu = null;
		await this.place(community, moveChannelTo(this.groups(community), id, target));
	}
	async moveCategory(community: Id, id: Id, step: Step) {
		this.menu = null;
		await this.place(community, moveCategory(this.groups(community), id, step));
	}
	async dropChannel(community: Id, id: Id, at: DropAt) {
		await this.place(community, dropChannel(this.groups(community), id, at));
	}
	async dropCategory(community: Id, id: Id, at: DropAt) {
		await this.place(community, dropCategory(this.groups(community), id, at));
	}

	/** As `place`, for the voice list: its order is saved apart from the text channels'. */
	async dropVoice(community: Id, id: Id, at: DropAt) {
		const s = this.app.structure[community];
		const next = s?.voice && dropVoice(s.voice, id, at);
		if (!s || !next) return;
		this.app.structure[community] = { ...s, voice: next.map((c, position) => ({ ...c, position })) };
		try {
			await this.backend.setVoiceOrder(community, next.map((c) => c.id));
		} catch (e) {
			// Back at once: the reload below may not get through either.
			const now = this.app.structure[community];
			if (now) this.app.structure[community] = { ...now, voice: s.voice };
			this.app.error = `Could not move it: ${message(e)}`;
		}
		await this.app.loadCommunity(community);
	}

	// --- channel permissions -----------------------------------------------

	/** Opens the dialog; the roles and members come from the community, the overwrites from the host. */
	async openChanPerms(community: Id, id: Id, name: string, category: boolean) {
		this.menu = null;
		const r = this.app.roster[community];
		const roles: [string, string][] = (r?.roles ?? []).filter((x) => x.id !== community).map((x) => [x.id, x.name]);
		const members: [string, string][] = (r?.members ?? []).map((m) => [m.userId, this.app.shownIn(community, m.userId).name]);
		const editor = new ChanPermsEditor(community, id, name, category, roles, members);
		this.chanPerms = { community, editor };
		try {
			editor.load(await this.backend.channelPerms(community, id));
			// Without the roles nothing is locked, and the host refuses what it must.
			const set = await this.backend.roles(community).catch(() => null);
			const me = this.app.meId;
			if (set && me) {
				const memberRoles = Object.fromEntries((r?.members ?? []).map((m) => [m.userId, m.roleIds]));
				editor.rights = {
					owner: set.owner,
					me,
					ownerId: this.app.communities.find((c) => c.id === community)?.ownerId ?? '',
					base: set.permissions,
					position: set.position,
					myRoles: memberRoles[me] ?? [],
					rolePositions: Object.fromEntries(set.roles.map((x) => [x.id, x.position])),
					memberRoles
				};
			}
		} catch (e) {
			editor.error = `Could not load the permissions: ${message(e)}`;
		}
	}

	/** Saves what changed and closes; nothing changed just closes. */
	async saveChanPerms() {
		const open = this.chanPerms;
		if (!open || open.editor.busy) return;
		const patch = open.editor.patch();
		if (!patch) {
			this.chanPerms = null;
			return;
		}
		open.editor.busy = true;
		open.editor.error = null;
		try {
			await this.backend.setChannelPerms(open.editor.id, patch);
			this.chanPerms = null;
			await this.app.loadCommunity(open.community);
		} catch (e) {
			open.editor.busy = false;
			open.editor.error = message(e);
		}
	}

	// --- community settings and moderation ---------------------------------------

	async openModerate(community: Id) {
		const tab = firstTab(this.app.permsOf(community));
		if (!tab) return;
		const m = new ModerateState(community);
		m.tab = tab;
		this.moderate = m;
		await this.showTab(tab);
	}

	/** After the permissions or the communities changed: goes to a tab one may still use, and
	 * closes the screen when there is none or the community is gone. */
	async keepTab() {
		const m = this.moderate;
		if (!m) return;
		const tabs = (m.screen === 'settings' ? settingsTabs : modTabs)(this.app.permsOf(m.community));
		if (!this.app.community(m.community) || !tabs.length) this.closeModerate();
		else if (!tabs.includes(m.tab)) await this.showTab(tabs[0]);
	}

	async showTab(tab: ModTab) {
		const m = this.moderate;
		if (!m) return;
		m.tab = tab;
		m.notice = null;
		const c = m.community;
		switch (tab) {
			case 'roles':
				await this.loadRoles(m);
				break;
			case 'reports':
				m.reports ??= new ReportsTab({
					list: () => this.backend.listReports(c),
					act: (r, a: ReportAction) => this.backend.actOnReport(r, a)
				});
				await m.reports.load();
				break;
			case 'audit':
				m.audit ??= new AuditTab({
					page: (before) => this.backend.auditLog(c, before)
				});
				await m.audit.load();
				break;
			case 'rules':
				try {
					m.rules = new RulesTab({ save: (rules) => this.backend.setContentRules(c, rules) }, await this.backend.contentRules(c));
				} catch (e) {
					m.notice = `Could not load the rules: ${message(e)}`;
				}
				break;
			case 'expressions':
				await this.app.loadExpressions(c);
				break;
			case 'channels':
				m.slow ??= new SlowTab({
					setSlowmode: (ch, secs) => this.backend.setSlowmode(ch, secs),
					changed: () => this.app.loadCommunity(c)
				});
				break;
			case 'servers':
				m.servers ??= new CommunityServers({
					load: () => this.backend.federationPolicy(c),
					save: (policy) => this.backend.setFederationPolicy(c, policy)
				});
				await m.servers.load();
				break;
			case 'webhooks':
				m.hooks ??= new HooksTab(
					{
						list: () => this.backend.listWebhooks(c),
						create: (ch, name, avatar) => this.backend.createWebhook(c, ch, name, avatar),
						rename: (id, name) => this.backend.renameWebhook(c, id, name),
						remove: (id) => this.backend.deleteWebhook(c, id)
					},
					[]
				);
				m.hooks.channels = this.textChannels(c).map((ch) => ch.id);
				await m.hooks.load();
				break;
		}
	}

	/** The community's channels that take webhooks: the text ones. */
	textChannels(community: Id): Channel[] {
		return (this.app.structure[community]?.channels ?? []).filter((c) => (c.kind ?? 'text') === 'text');
	}

	/** A webhook was created, renamed or deleted elsewhere: the open list loads again. */
	async webhooksChanged(community: Id) {
		const m = this.moderate;
		if (m?.community === community && m.tab === 'webhooks') await m.hooks?.load();
	}

	// --- reports, the user menu and mod actions ------------------------------

	openReport(channel: Id, message: Id) {
		this.reporting = {
			channel,
			message,
			reason: 0,
			comment: '',
			busy: false,
			error: null
		};
	}

	async submitReport() {
		const r = this.reporting;
		if (!r) return;
		const done = await this.attempt(r, async () => {
			await this.backend.reportMessage(r.channel, r.message, REPORT_REASONS[Math.min(r.reason, REPORT_REASONS.length - 1)][0], r.comment.trim());
			return true;
		});
		if (done) {
			this.reporting = null;
			this.modNote = 'Reported. The moderators will look at it.';
		}
	}

	openServerReport(domain: string) {
		this.reportingServer = { domain, reason: 0, comment: '', busy: false, error: null };
	}

	async submitServerReport() {
		const r = this.reportingServer;
		if (!r) return;
		const done = await this.attempt(r, async () => {
			await this.backend.reportServer(r.domain, REPORT_REASONS[Math.min(r.reason, REPORT_REASONS.length - 1)][0], r.comment.trim());
			return true;
		});
		if (done) {
			this.reportingServer = null;
			this.modNote = 'Reported.';
		}
	}

	/** Opens the menu on a user at the pointer (a DM has no community). */
	openUserMenu(user: Id, community: Id | null, x: number, y: number, conversationId?: Id) {
		this.userMenu = { user, community, x, y, ...(conversationId ? { conversationId } : {}) };
	}

	askMod(community: Id, user: Id, target: ModTarget) {
		this.userMenu = null;
		this.modConfirm = {
			community,
			user,
			target,
			reason: '',
			busy: false,
			error: null
		};
	}

	async confirmMod() {
		const c = this.modConfirm;
		if (!c) return;
		const action: MemberAction = c.target.kind === 'timeout' ? { timeout: c.target.seconds } : c.target.kind;
		const done = await this.attempt(c, async () => {
			await this.backend.moderateMember(c.community, c.user, action, c.reason.trim() || undefined);
			return true;
		});
		if (done) {
			this.modConfirm = null;
			this.modNote = doneText(c.target);
			await this.app.loadCommunity(c.community);
		}
	}

	private async loadRoles(m: ModerateState) {
		const c = m.community;
		try {
			const set = await this.backend.roles(c);
			if (m.roles) m.roles.loaded(set);
			else
				m.roles = new RolesTab(set, {
					saveRole: (id, patch) => this.backend.saveRole(c, id, patch),
					createRole: (name) => this.backend.createRole(c, name),
					moveRoles: (positions) => this.backend.moveRoles(c, positions),
					deleteRole: (id) => this.backend.deleteRole(c, id),
					// After a change: the roles again, and the community (member list, name colours).
					changed: async () => {
						m.roles?.loaded(await this.backend.roles(c));
						await this.app.loadCommunity(c);
					}
				});
		} catch (e) {
			m.notice = `Could not load the roles: ${message(e)}`;
		}
	}

	/** Closes moderation or community settings. */
	closeModerate() {
		this.moderate = null;
		this.settings = null;
	}

	/** The role checklist of a member's profile: `current` are their roles, `highest` the position of the highest. */
	memberRoles(community: Id, user: Id, current: Id[], highest: number): MemberRoles {
		return new MemberRoles(current, highest, async (roles) => {
			await this.backend.setMemberRoles(community, user, roles);
			await this.app.loadCommunity(community);
		});
	}

	/** Loads the roles the checklist offers. */
	async loadMemberRoles(community: Id, list: MemberRoles) {
		try {
			list.loaded(await this.backend.roles(community));
		} catch (e) {
			list.note = message(e);
		}
	}
}
