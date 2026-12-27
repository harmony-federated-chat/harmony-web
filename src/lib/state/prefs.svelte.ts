// SPDX-FileCopyrightText: 2026 Harmony contributors
// SPDX-License-Identifier: Apache-2.0 OR MIT

/** What the user keeps on the server for themselves, and the dialogs for it (desktop
 * `app/notif.rs`, `app/rail.rs`, `app/dms.rs`, `real/rail.rs`, `receipts.rs`, `pins.rs`):
 * notification settings, the arrangement of the server rail, pinned channels, read receipts,
 * who may message the user, personal invite links, and message requests. The widgets are in
 * `components/`. */

import { plainText } from '../logic/errors';
import type { Channel, DmInvite, DmPrivacy, Id, Message, RailItem } from '../backend/types';
import type { Step } from '../logic/chanlayout';
import { Settings, updateFor, type Choice, type Scope } from '../logic/notif.svelte';
import { existing, movePin, pin, unpin } from '../logic/pins';
import { Rail, type Target } from '../logic/rail.svelte';
import { Receipts } from '../logic/receipts.svelte';
import { mentionsUser } from '../logic/unread';
import { permission, shouldNotify, type Permission } from '../logic/notify';
import { disablePush, enablePush, pushStatus, syncHostPush, type PushStatus } from '../logic/push';
import { browserHostPush, browserPush, closeShown, preparePush, showOwn } from '../logic/push-browser';
import { ownWords, type PushChoice } from '../logic/push-content';
import { channelPath, dmPath, threadPath } from '../logic/routes';
import { readPushChoice, savePushChoice } from '../logic/push-setting';
import type { AppState } from './app.svelte';

const message = plainText;

interface Form {
	busy: boolean;
	error: string | null;
}

export type RailAction =
	| { newFolder: Id }
	| { addTo: Id; folder: Id }
	| { removeFromFolder: Id }
	| { move: RailItem; delta: number }
	| { toTop: RailItem }
	| { color: Id; value: string | null }
	| { dissolve: Id }
	| { rename: Id };

export class PrefsState {
	notif = new Settings();
	receipts = new Receipts();
	rail = new Rail();
	/** The channels the user pinned, per community, in their order (may name gone channels). */
	pinned = $state<Record<Id, Id[]>>({});
	/** The time, moved on every half minute, so a mute that ends shows in the badges. */
	now = $state(Date.now());
	/** Whether the browser lets the app show notifications. */
	permission = $state<Permission>(permission());
	/** Whether this device gets pushes while the app is closed (Web Push, §2.21). */
	push = $state<PushStatus>('off');
	pushBusy = $state(false);
	/** What the notifications of this device say of a message, also while the app is closed. */
	pushChoice = $state<PushChoice>('message');
	/** Until it is read, notifications say nothing about the message. */
	choiceRead = $state(false);

	/** The notification settings dialog of a community or channel. */
	notifDialog = $state<{ scope: Scope; id: Id } | null>(null);
	/** The message requests dialog. */
	requestsOpen = $state(false);
	/** "Who can message me": the settings once loaded, and a refusal. */
	privacy = $state<{ value: DmPrivacy | null; error: string | null } | null>(null);
	/** "Invite to DM": the personal links once loaded, and a refusal. */
	invites = $state<{ list: DmInvite[] | null; error: string | null } | null>(null);
	/** The folder name dialog. */
	folderName = $state<(Form & { id: Id; name: string }) | null>(null);
	/** The context menu of a rail item. */
	railMenu = $state<{ item: RailItem; y: number } | null>(null);
	/** A refusal of a request action, shown in the requests dialog. */
	requestError = $state<string | null>(null);
	/** The readers of one message, as a dialog. */
	readers = $state<{ conversationId: Id; messageId: Id } | null>(null);

	private railSaving = false;
	private railDirty = false;
	private railTimer: ReturnType<typeof setTimeout> | undefined;
	private timer: ReturnType<typeof setInterval> | undefined;

	constructor(private app: AppState) {}

	private get backend() {
		return this.app.backend;
	}

	/** The arrangement on screen is the server's as of now: only then may it be saved over it. */
	private railFresh = false;
	/** The pins have been read from the server: before that a save would replace them. */
	private pinsKnown = false;
	/** A part of the last load failed. */
	loadFailed = false;

	/** After a break other devices may have changed the arrangement. */
	outdated() {
		this.railFresh = false;
	}

	/** Loads everything, at sign-in and after a break. What fails keeps what was there. With the
	 * list of communities not known the arrangement is not fitted to it. False if a part failed. */
	async load(communitiesKnown = true): Promise<boolean> {
		const ids = this.app.communities.map((c) => c.id);
		await this.readChoice();
		const [notif, layout, pins, receipts] = await Promise.all([
			this.backend.loadNotificationSettings().catch(() => null),
			this.backend.loadRail().catch(() => null),
			this.backend.loadPinnedChannels().catch(() => null),
			this.backend.receiptSettings().catch(() => null)
		]);
		if (notif) {
			const s = new Settings();
			for (const [id, setting] of Object.entries(notif.communities)) s.apply({ scope: 'community', id, setting });
			for (const [id, setting] of Object.entries(notif.channels)) s.apply({ scope: 'channel', id, setting });
			this.notif = s;
		}
		this.railFresh = !!layout && communitiesKnown;
		if (layout && communitiesKnown) this.rail.setLayout(layout, ids);
		if (pins) {
			this.pinned = pins;
			this.pinsKnown = true;
		}
		this.loadFailed = !notif || !layout || !pins;
		if (receipts) this.receipts.setSettings(receipts);
		this.timer ??= setInterval(() => (this.now = Date.now()), 30_000);
		return !this.loadFailed;
	}

	stop() {
		clearInterval(this.timer);
		this.timer = undefined;
	}

	/** The communities changed: the rail follows. */
	syncRail() {
		this.rail.sync(this.app.communities.map((c) => c.id));
	}

	// --- notification settings -------------------------------------------

	openNotifications(scope: Scope, id: Id) {
		this.railMenu = null;
		this.notifDialog = { scope, id };
	}

	/** A choice in the notification dialog. */
	async chooseNotification(scope: Scope, id: Id, choice: Choice) {
		try {
			const setting = await this.backend.setNotifications(scope, id, updateFor(choice, Date.now()));
			this.notif.apply({ scope, id, setting });
		} catch (e) {
			this.app.error = `Could not save the notification setting: ${message(e)}`;
		}
	}

	/** What the badge of a channel or DM shows: [unread, mentions]. */
	badgeOf(conversationId: Id, raw: [number, number]): [number, number] {
		return this.notif.channelBadge(conversationId, this.app.communityOf(conversationId) ?? null, raw, this.now);
	}

	isMuted(conversationId: Id): boolean {
		return this.notif.mutedIn(conversationId, this.app.communityOf(conversationId) ?? null, this.now);
	}

	// --- browser notifications -------------------------------------------

	/** Asks the browser for the permission; call it from a click. */
	async askPermission() {
		if (typeof Notification === 'undefined') return;
		try {
			await Notification.requestPermission();
		} finally {
			this.permission = permission();
		}
	}

	private async readChoice() {
		// One that cannot be read may be the strictest.
		this.pushChoice = await readPushChoice().catch(() => 'nothing' as const);
		this.choiceRead = true;
	}

	/** Reads whether this device is subscribed, and what its notifications say. */
	async refreshPush() {
		await this.readChoice();
		try {
			this.push = await pushStatus(browserPush(this.app.backend));
		} catch {
			this.push = 'off';
		}
	}

	async choosePush(choice: PushChoice) {
		const before = this.pushChoice;
		this.pushChoice = choice;
		try {
			await savePushChoice(choice);
			this.choiceRead = true;
			// What is on screen may say more than is wanted now.
			if (choice !== 'message') await closeShown().catch(() => {});
		} catch (e) {
			this.pushChoice = before;
			this.app.error = `Could not save the notification setting: ${message(e)}`;
		}
	}

	/** "Enable notifications on this device": the permission, the subscription, the server. Call from a click. */
	async enablePush() {
		this.pushBusy = true;
		try {
			this.push = await enablePush(browserPush(this.app.backend));
			if (this.push === 'on') {
				void preparePush().catch(() => {});
				await this.app.syncPush();
			}
		} catch (e) {
			this.app.error = `Could not turn on notifications: ${message(e)}`;
		} finally {
			this.permission = permission();
			this.pushBusy = false;
			await this.refreshPush();
		}
	}

	async disablePush() {
		this.pushBusy = true;
		try {
			await syncHostPush(browserHostPush(this.app.backend), []).catch(() => {});
			await disablePush(browserPush(this.app.backend));
		} finally {
			this.pushBusy = false;
			await this.refreshPush();
		}
	}

	/** Shows a browser notification for a message that arrived, if the settings say so; whether
	 * it did. */
	notify(m: Message, title: string): boolean {
		if (this.app.isHidden(m)) return false;
		const community = this.app.communityOf(m.conversationId) ?? (m.channelId ? this.app.communityOf(m.channelId) : undefined) ?? null;
		const mine = community ? this.app.roster[community]?.members.find((x) => x.userId === this.app.me?.id) : undefined;
		const watching = this.app.isWatched(m.conversationId) && typeof document !== 'undefined' && document.hasFocus();
		const mention = mentionsUser(m.content, this.app.me?.id ?? '', mine?.roleIds ?? []);
		const ok = shouldNotify({
			permission: this.permission,
			own: m.authorId === this.app.me?.id,
			level: this.notif.levelOf(m.conversationId, community),
			muted: this.notif.mutedIn(m.conversationId, community, Date.now()),
			mention,
			watching
		});
		if (!ok) return false;
		const id = m.conversationId;
		const path = !community ? dmPath(id) : m.channelId ? threadPath(community, m.channelId, id) : channelPath(community, id);
		const words = ownWords(this.choiceRead ? this.pushChoice : 'nothing', community ? (mention ? 'mention' : 'message') : 'dm', {
			title,
			by: this.app.writerName(m),
			said: this.app.snippetOf(m)
		});
		showOwn(words.title, { body: words.body, tag: id }, path, () => {
			window.focus();
			window.dispatchEvent(new CustomEvent('harmony:open', { detail: id }));
		});
		return true;
	}

	// --- pinned channels -------------------------------------------------

	/** The channels of the "Pinned" section of a community, in the user's order. */
	pinnedChannels(community: Id): Channel[] {
		const channels = this.app.structure[community]?.channels ?? [];
		return this.live(community)
			.map((id) => channels.find((c) => c.id === id))
			.filter((c): c is Channel => !!c);
	}

	isPinnedChannel(community: Id, id: Id): boolean {
		return this.live(community).includes(id);
	}

	private live(community: Id): Id[] {
		const channels = this.app.structure[community]?.channels ?? [];
		return existing(this.pinned[community] ?? [], (id) => channels.some((c) => c.id === id));
	}

	private async editPins(community: Id, edit: (pins: Id[]) => boolean) {
		if (!this.pinsKnown) {
			this.app.error = 'Your pinned channels are not loaded yet, so this change was not saved. Try again in a moment.';
			return;
		}
		const pins = this.live(community);
		if (!edit(pins)) return;
		clearTimeout(this.railTimer);
		this.pinned[community] = pins;
		try {
			await this.backend.savePinnedChannels(community, pins);
		} catch (e) {
			this.app.error = `Could not save the pinned channels: ${message(e)}`;
		}
	}

	pinChannel(community: Id, id: Id) {
		return this.editPins(community, (p) => pin(p, id));
	}

	unpinChannel(community: Id, id: Id) {
		return this.editPins(community, (p) => unpin(p, id));
	}

	movePinned(community: Id, id: Id, step: Step) {
		return this.editPins(community, (p) => movePin(p, id, step));
	}

	// --- the rail --------------------------------------------------------

	/** Saves the arrangement of the rail; one save at a time. */
	async saveRail() {
		if (!this.railFresh) {
			this.app.error = 'Your servers are not arranged as they are on your other devices yet, so this change was not saved. Try again in a moment.';
			return;
		}
		// An arrangement that still waits to be shown is older than this change.
		clearTimeout(this.railTimer);
		if (this.railSaving) {
			this.railDirty = true;
			return;
		}
		this.railSaving = true;
		try {
			await this.backend.saveRail(this.rail.layout());
		} catch (e) {
			this.app.error = `Could not save the folders: ${message(e)}`;
		} finally {
			this.railSaving = false;
		}
		if (this.railDirty) {
			this.railDirty = false;
			await this.saveRail();
		}
	}

	openRailMenu(item: RailItem, y: number) {
		this.railMenu = { item, y };
	}

	async railAction(action: RailAction) {
		this.railMenu = null;
		const r = this.rail;
		let changed = false;
		if ('newFolder' in action) changed = r.newFolder(action.newFolder) !== null;
		else if ('addTo' in action) changed = r.addToFolder(action.addTo, action.folder, null);
		else if ('removeFromFolder' in action) changed = r.removeFromFolder(action.removeFromFolder);
		else if ('move' in action) changed = r.moveItem(action.move, action.delta);
		else if ('toTop' in action) changed = r.moveToTop(action.toTop);
		else if ('color' in action) changed = r.recolor(action.color, action.value);
		else if ('dissolve' in action) changed = r.dissolve(action.dissolve);
		else if ('rename' in action) {
			this.folderName = { id: action.rename, name: r.folder(action.rename)?.name ?? '', busy: false, error: null };
			return;
		}
		if (changed) await this.saveRail();
	}

	async saveFolderName() {
		const f = this.folderName;
		if (!f) return;
		this.rail.rename(f.id, f.name);
		this.folderName = null;
		await this.saveRail();
	}

	/** A click on a rail item that was not a drag. */
	clickRail(item: RailItem): Id | null {
		if ('folder' in item) {
			this.rail.toggleOpen(item.folder);
			return null;
		}
		return item.community;
	}

	/** Lets go of a rail item over `target`; saves if the arrangement changed. */
	async dropOnRail(from: RailItem, target: Target) {
		if (this.rail.dropTo(from, this.rail.place(from, target))) await this.saveRail();
	}

	/** The arrangement came from another device: shown once the changes stop coming (a change
	 * arrives as several updates in a row), and not while this device saves. */
	railChanged(layout: Parameters<Rail['setLayout']>[0], pins: Record<Id, Id[]>) {
		if (this.railSaving) return;
		clearTimeout(this.railTimer);
		this.railTimer = setTimeout(() => {
			this.pinned = pins;
			this.pinsKnown = true;
			this.rail.setLayout(layout, this.app.communities.map((c) => c.id));
			this.railFresh = true;
		}, 250);
	}

	// --- read receipts ---------------------------------------------------

	/** What the others have read of a channel, asked when it opens. */
	async loadReceipts(channel: Id) {
		try {
			this.receipts.set(channel, await this.backend.loadReadReceipts(channel));
		} catch {
			/* receipts are a nicety: the avatars are missing, nothing else */
		}
	}

	async setReceipts(send: boolean) {
		const before = this.receipts.send;
		this.receipts.send = send;
		try {
			await this.backend.setReceipts(send);
		} catch (e) {
			this.receipts.send = before;
			this.app.error = `Could not save the setting: ${message(e)}`;
		}
	}

	/** Overrides the sharing in one DM; null follows the setting again. */
	async setDmReceipts(channel: Id, send: boolean | null) {
		const before = this.receipts.choice(channel);
		this.receipts.setChoice(channel, send);
		try {
			await this.backend.setDmReceipts(channel, send);
		} catch (e) {
			this.receipts.setChoice(channel, before ?? null);
			this.app.error = `Could not save the setting: ${message(e)}`;
		}
	}

	// --- message requests, privacy, personal invites ---------------------

	openRequests() {
		this.requestError = null;
		this.requestsOpen = true;
	}

	/** Ignores (or stops ignoring) a request. */
	async ignoreRequest(id: Id, ignored: boolean) {
		await this.requestJob(() => this.backend.ignoreDmRequest(id, ignored));
	}

	/** Blocks the sender of a request, and reports them if asked. */
	async blockRequest(id: Id, report: boolean) {
		await this.requestJob(() => this.backend.blockDmRequest(id, report));
		// Also after a failure: the report may be what failed.
		void this.app.blocksChanged();
	}

	private async requestJob(job: () => Promise<void>) {
		this.requestError = null;
		try {
			await job();
		} catch (e) {
			this.requestError = message(e);
		}
		try {
			this.app.dmRequests = await this.backend.listDmRequests();
		} catch {
			/* the list stays as it was */
		}
	}

	async openPrivacy() {
		this.privacy = { value: null, error: null };
		await this.privacyJob(() => this.backend.dmPrivacy());
	}

	async setDmFrom(value: string) {
		await this.privacyJob(() => this.backend.setDmFrom(value));
	}

	async setCommunityDms(community: Id, allow: boolean | null) {
		await this.privacyJob(() => this.backend.setCommunityDms(community, allow));
	}

	private async privacyJob(job: () => Promise<DmPrivacy>) {
		try {
			const value = await job();
			if (this.privacy) this.privacy = { value, error: null };
		} catch (e) {
			if (this.privacy) this.privacy = { value: this.privacy.value ?? { dmFrom: 'nobody', communities: {} }, error: message(e) };
		}
	}

	async openInvites() {
		this.invites = { list: null, error: null };
		await this.inviteJob(async () => {});
	}

	async newInvite() {
		await this.inviteJob(async () => void (await this.backend.createDmInvite()));
	}

	async revokeInvite(code: string) {
		await this.inviteJob(() => this.backend.revokeDmInvite(code));
	}

	private async inviteJob(job: () => Promise<void>) {
		try {
			await job();
			const list = await this.backend.listDmInvites();
			if (this.invites) this.invites = { list, error: null };
		} catch (e) {
			if (this.invites) this.invites = { list: this.invites.list ?? [], error: message(e) };
		}
	}
}
