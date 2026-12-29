<!--
SPDX-FileCopyrightText: 2026 Harmony contributors
SPDX-License-Identifier: Apache-2.0 OR MIT
-->
<script lang="ts">
	import type { PushChoice } from '../../lib/logic/push-content';
	import DownloadLink from '../../lib/components/DownloadLink.svelte';
	import { counted } from '../../lib/logic/text';
	import { plainText } from '../../lib/logic/errors';
	import { afterNavigate, goto } from '$app/navigation';
	import { page } from '$app/state';
	import Avatar from '../../lib/components/Avatar.svelte';
	import Dialog from '../../lib/components/Dialog.svelte';
	import Icon from '../../lib/components/Icon.svelte';
	import AdminServers from '../../lib/components/AdminServers.svelte';
	import AdminSection from '../../lib/components/AdminSection.svelte';
	import BotsSection from '../../lib/components/BotsSection.svelte';
	import AddDevice from '../../lib/components/AddDevice.svelte';
	import BackupReminder from '../../lib/components/BackupReminder.svelte';
	import SignOutDialog from '../../lib/components/SignOutDialog.svelte';
	import KeyBackup from '../../lib/components/KeyBackup.svelte';
	import PersonasSection from '../../lib/components/PersonasSection.svelte';
	import { MOVE_TEXTS, MoveFlow, initialMove } from '../../lib/logic/move';
	import { adminLinkNote } from '../../lib/logic/admin';
	import { atRiskLine, TRUST_POINTS } from '../../lib/logic/approval';
	import type { AdminLinkInfo } from '../../lib/backend/types';
	import { AccountFlow, initialAccount } from '../../lib/logic/account';
	import { checkImage } from '../../lib/logic/profile';
	import { bioEdit, wholeSeen } from '../../lib/logic/own-profile';
	import OwnProfileNotice from '../../lib/components/OwnProfileNotice.svelte';
	import { APPROVE_WARNING, ApproveFlow, initialApprove } from '../../lib/logic/sign-in';
	import { keyText, PENDING_TEXT } from '../../lib/logic/signout';
	import { logoutWords, type LogoutRisk } from '../../lib/logic/wayout';
	import { formatAgo } from '../../lib/logic/text';
	import type { SecurityInfo } from '../../lib/backend/types';
	import { useApp } from '../../lib/state/context';
	import type { Theme } from '../../lib/state/app.svelte';
	import { backFromSettings, dmPath, settingsSection, type SettingsSection } from '../../lib/logic/routes';
	import { dateAndTime } from '../../lib/logic/time';

	const app = useApp();
	const pushChoices: { id: PushChoice; label: string }[] = [
		{ id: 'message', label: 'Name and message' },
		{ id: 'name', label: 'Name only' },
		{ id: 'nothing', label: 'Nothing about it' }
	];
	const themes: { id: Theme; label: string }[] = [
		{ id: 'dark', label: 'Dark' },
		{ id: 'light', label: 'Light' },
		{ id: 'system', label: 'Match system' }
	];
	let section = $state<SettingsSection>('account');
	// An address may name a page (the message about personas leads to them), also while here.
	$effect(() => {
		if (page.url.hash) section = settingsSection(page.url.hash);
	});
	let back = $state(dmPath());
	afterNavigate(({ from }) => {
		back = backFromSettings(from?.url) ?? back;
	});
	let note = $state<string | null>(null);

	// --- account
	const acct = $state(initialAccount());
	const account = new AccountFlow(app.backend, acct, {
		toast: (t) => (app.error = t),
		save: (name, blob) => hooksSave(name, blob),
		open: (url) => void window.open(url, '_blank', 'noopener'),
		signOut: async () => {
			await app.logout();
			await goto('/login');
		}
	});
	const mv = $state(initialMove());
	const move = new MoveFlow(app.backend, mv, {
		done: (t) => (acct.notice = t),
		save: (name, blob) => hooksSave(name, blob)
	});
	function hooksSave(name: string, blob: Blob) {
		const url = URL.createObjectURL(blob);
		const a = document.createElement('a');
		a.href = url;
		a.download = name;
		a.click();
		setTimeout(() => URL.revokeObjectURL(url), 10_000);
	}
	let adminLinks = $state<AdminLinkInfo[] | null>(null);
	/** What was typed and not saved yet; `null` shows what the profile has. */
	let bioDraft = $state<string | null>(null);
	let nameDraft = $state<string | null>(null);
	let editingBio = $state(false);
	let profileNote = $state<string | null>(null);
	/** An uploaded picture, shown as it is served before it is used. */
	let chosen = $state<{ kind: 'avatar' | 'banner'; id: string; url: string } | null>(null);
	let choosing = $state(false);
	const own = $derived(app.own.profile);
	const ownRef = (id: string | undefined) => (id && app.meId ? { user: app.meId, image: id } : undefined);
	const avatarUrl = $derived(own?.fields.avatar ? app.pictureUrl(ownRef(own.fields.avatar)!) : undefined);
	const bannerUrl = $derived(own?.fields.banner ? app.pictureUrl(ownRef(own.fields.banner)!) : undefined);
	/** The chosen name, else the account's. */
	const shownName = $derived(nameDraft ?? (own?.fields.name || acct.name));
	$effect(() => {
		if (!choosing && chosen) {
			URL.revokeObjectURL(chosen.url);
			chosen = null;
		}
	});

	// The own values on this page are seen: they are told, for the profile to be signed.
	$effect(() => {
		if (section !== 'account' || !app.me || !own) return;
		const seen = wholeSeen(own.fields, avatarUrl, bannerUrl);
		if (nameDraft !== null) delete seen.name;
		app.own.shown(seen);
	});

	async function saveAccount() {
		if (!own) await app.own.load().catch(() => {});
		const typed = nameDraft?.trim();
		const renamed = !!typed && typed !== (app.own.profile?.fields.name || acct.name);
		if (typed) acct.name = typed;
		await account.saveProfile();
		if (acct.notice !== 'Saved.') return;
		if (renamed && !(await app.own.save({ name: typed }))) {
			acct.notice = app.own.error;
			return;
		}
		nameDraft = null;
	}

	// --- security
	let security = $state<SecurityInfo | null>(null);

	// --- approve a sign-in
	const appr = $state(initialApprove());
	const approve = new ApproveFlow(app.backend, appr);

	// --- sessions
	let confirmOthers = $state(false);
	let confirmFresh = $state(false);
	let trusted = $state(false);

	function askFresh() {
		app.approvalUi.error = null;
		confirmFresh = true;
	}

	async function startFresh() {
		if (!(await app.approval.confirmFresh())) return;
		confirmFresh = false;
		trusted = true;
		app.devices.freshStarted();
		await app.loadSessions().catch(() => {});
	}
	let signingOut = $state(false);

	// The list is read again each time it is opened: devices come and go meanwhile.
	$effect(() => {
		if (section === 'sessions') void app.loadSessions();
	});

	$effect(() => {
		void app.loadSessions();
		void account.load();
		void app.backend.adminLoginLinks().then((l) => (adminLinks = l), () => (adminLinks = []));
		void app.backend.securityInfo().then((i) => (security = i), () => (security = null));
		void app.own.load().catch(() => {});
	});

	async function signOutOthers() {
		signingOut = true;
		try {
			const { count, key } = await app.backend.signOutOthers();
			// Done, whether or not the list can be read.
			await app.loadSessions().catch(() => {});
			note = `Signed out ${count} other device(s). ${keyText(key, false)}`.trim();
			confirmOthers = false;
		} catch (e) {
			note = plainText(e);
		} finally {
			signingOut = false;
		}
	}

	async function pick(kind: 'avatar' | 'banner', input: HTMLInputElement) {
		const file = input.files?.[0];
		input.value = '';
		if (!file) return;
		const why = checkImage(file);
		if (why) {
			profileNote = why;
			return;
		}
		profileNote = 'Loading the picture…';
		try {
			const made = await app.backend.uploadProfilePicture(file);
			chosen = { kind, id: made.id, url: URL.createObjectURL(made.picture) };
			choosing = true;
			profileNote = null;
		} catch (e) {
			profileNote = `Could not save the picture: ${plainText(e)}`;
		}
	}

	async function setPicture(kind: 'avatar' | 'banner', id: string) {
		choosing = false;
		const what = kind === 'avatar' ? 'Avatar' : 'Banner';
		profileNote = (await app.own.save({ [kind]: id })) ? `${what} ${id ? 'changed' : 'removed'}.` : app.own.error;
	}

	async function saveBio() {
		const bio = bioEdit(bioDraft, own?.fields.bio ?? '');
		if (bio === null || (await app.own.save({ bio }))) {
			bioDraft = null;
			editingBio = false;
			profileNote = bio === null ? null : 'Bio saved.';
		} else {
			profileNote = app.own.error;
		}
	}

	/** Asked first while a signed-out device's key still counts: signing out ends the trying. */
	let confirmOwn = $state(false);

	async function logout() {
		if (app.devices.pending.length > 0 && !confirmOwn) {
			confirmOwn = true;
			return;
		}
		confirmOwn = false;
		if (checking) return;
		checking = true;
		let risk: LogoutRisk;
		try {
			risk = await app.logoutRisk();
		} finally {
			checking = false;
		}
		if (risk !== 'none') {
			lossAsk = risk;
			return;
		}
		await logoutNow();
	}

	async function logoutNow() {
		lossAsk = null;
		await app.logout();
		await goto('/login');
	}

	/** The question before logging out would, or may, lose the messages. */
	let lossAsk = $state<Exclude<LogoutRisk, 'none'> | null>(null);
	let checking = $state(false);
	const lossWords = $derived(lossAsk ? logoutWords(lossAsk) : null);

	function openBackup() {
		lossAsk = null;
		section = 'backup';
	}

	function makeCodeFirst() {
		lossAsk = null;
		section = 'backup';
		void app.devices.newWay.makeInSettings();
	}

	import StatusLine from '../../lib/components/StatusLine.svelte';
</script>

<svelte:head><title>Settings · Harmony</title></svelte:head>

<div class="page">
	<nav aria-label="Settings sections">
		<span class="brand" role="img" aria-label="Harmony">
			<img class="on-dark" src="/brand/lockup.svg" alt="" />
			<img class="on-light" src="/brand/lockup-light.svg" alt="" />
		</span>
		<a class="back" href={back}><Icon name="chevron" size={14} /> Back to chat</a>
		{#each [['account', 'Account'], ['personas', 'Personas'], ['sessions', 'Sessions'], ['backup', 'Security'], ['appearance', 'Appearance'], ['approve', 'Approve a sign-in'], ['bots', 'Bots'], ...(acct.info?.isAdmin ? [['admin', 'Administration'], ['servers', 'Servers']] : [])] as [id, label]}
			<button
				class:active={section === id}
				aria-current={section === id ? 'page' : undefined}
				onclick={() => (section = id as SettingsSection)}>{label}</button
			>
		{/each}
		<DownloadLink />
		<button class="logout" disabled={checking} onclick={logout}>
			<Icon name="logout" size={16} /> {checking ? 'Checking...' : 'Sign out'}
		</button>
	</nav>

	<main>
		<BackupReminder stays onsetup={openBackup} />
		{#if section === 'account' && app.me}
			<h1>My account</h1>
			<OwnProfileNotice stays />
			<div class="card account">
				<Avatar id={app.me.id} name={app.me.displayName} size={72} picture={own ? ownRef(own.fields.avatar) : { user: app.me.id }} />
				<div class="grow col">
					<div class="muted">{app.me.handle}</div>
					{#if app.statusLineOf(app.me.id)}<div class="muted"><StatusLine userId={app.me.id} /></div>{/if}
					{#if acct.info}
						<form
							class="col"
							onsubmit={(e) => {
								e.preventDefault();
								void saveAccount();
							}}
						>
							<label class="field"><span>Display name</span><input class="input" value={shownName} oninput={(e) => (nameDraft = e.currentTarget.value)} /></label>
							<label class="field"><span>Email</span><input class="input" type="email" bind:value={acct.email} /></label>
							<span class="muted">Username: {acct.info.username} (it does not change)</span>
							<div class="row"><button class="btn primary" type="submit" disabled={acct.busy}>{acct.busy ? 'Saving…' : 'Save'}</button></div>
						</form>
					{:else}
						<strong>{app.me.displayName}</strong>
					{/if}
				</div>
			</div>
			{#if own}
				<div class="card col own-profile" data-testid="own-profile">
					{#if bannerUrl}
						<img class="banner" src={bannerUrl} alt="Your banner" />
					{:else}
						<div class="banner none muted">{own.fields.banner ? '' : 'No banner'}</div>
					{/if}
					<p class="bio-now" class:muted={!own.fields.bio}>{own.fields.bio || 'No bio'}</p>
				</div>
			{/if}
			<div class="row">
				<label class="btn file">Change avatar<input type="file" accept="image/png,image/jpeg,image/webp" onchange={(e) => pick('avatar', e.currentTarget)} /></label>
				<label class="btn file">Change banner<input type="file" accept="image/png,image/jpeg,image/webp" onchange={(e) => pick('banner', e.currentTarget)} /></label>
				{#if own?.fields.avatar}<button class="btn" onclick={() => setPicture('avatar', '')}>Remove avatar</button>{/if}
				{#if own?.fields.banner}<button class="btn" onclick={() => setPicture('banner', '')}>Remove banner</button>{/if}
				<button class="btn" onclick={() => (editingBio = !editingBio)}>Edit bio</button>
				<button class="btn" onclick={() => (app.statusOpen = true)}>Set status</button>
				<button class="btn" onclick={() => app.openProfile(app.me!.id)}>My profile</button>
			</div>
			{#if editingBio}
				<div class="card col">
					<label for="bio"><strong>Your bio</strong></label>
					<span class="muted">Shown on your profile. Enter starts a new line.</span>
					{#if own}
						<textarea id="bio" class="input" rows="4" placeholder="Tell people about yourself" value={bioDraft ?? own?.fields.bio ?? ''} oninput={(e) => (bioDraft = e.currentTarget.value)}></textarea>
						<div class="row">
							<button class="btn primary" onclick={saveBio}>Save</button>
							<button class="btn" onclick={() => { editingBio = false; bioDraft = null; }}>Cancel</button>
						</div>
					{:else if app.own.failed}
						<p class="error" role="alert">Your profile could not be loaded.</p>
						<div class="row"><button class="btn" onclick={() => void app.own.load().catch(() => {})}>Try again</button></div>
					{:else}
						<span class="muted">Loading…</span>
					{/if}
				</div>
			{/if}
			{#if profileNote}<p class="muted" role="status">{profileNote}</p>{/if}
			<Dialog bind:open={choosing} title={chosen?.kind === 'banner' ? 'New banner' : 'New avatar'}>
				{#if chosen}
					<div class="col">
						<img class="chosen" class:round={chosen.kind === 'avatar'} src={chosen.url} alt="New" />
						<div class="row">
							<button class="btn primary" onclick={() => chosen && setPicture(chosen.kind, chosen.id)}>Use it</button>
							<button class="btn" onclick={() => (choosing = false)}>Cancel</button>
						</div>
					</div>
				{/if}
			</Dialog>

			<h2>Direct messages</h2>
			<div class="row">
				<button class="btn" onclick={() => app.prefs.openInvites()}>Invite to DM</button>
				<button class="btn" onclick={() => app.prefs.openPrivacy()}>Who can message me</button>
			</div>

			<h2>Read receipts</h2>
			<label class="radio">
				<input type="checkbox" checked={app.prefs.receipts.send} onchange={(e) => app.prefs.setReceipts(e.currentTarget.checked)} />
				Let others see how far I have read
			</label>
			<p class="muted">Turning this off only stops sharing your own position; you still see everyone else's.</p>

			<h2>Notifications</h2>
			{#if app.prefs.push === 'unsupported'}
				<p class="muted" role="status">This browser cannot show notifications while Harmony is closed.</p>
			{:else if app.prefs.push === 'blocked'}
				<p class="muted" role="status">The browser blocks notifications for this site. Allow them in the site settings of the browser.</p>
			{:else if app.prefs.push === 'on'}
				<p class="muted" role="status">Notifications are on for this device, also when Harmony is closed. A community's or channel's own setting (its menu, "Notifications...") decides which messages notify you.</p>
				<div class="row"><button class="btn" disabled={app.prefs.pushBusy} onclick={() => app.prefs.disablePush()}>Turn off notifications on this device</button></div>
			{:else}
				<p class="muted" role="status">Notifications are off for this device. Turn them on to be notified of messages while Harmony is closed, following your notification settings.</p>
				<div class="row"><button class="btn" disabled={app.prefs.pushBusy} onclick={() => app.prefs.enablePush()}>Enable notifications on this device</button></div>
			{/if}
			{#if app.prefs.push === 'on' || app.prefs.push === 'off'}
				<fieldset>
					<legend>What notifications show on this device</legend>
					{#each pushChoices as c}
						<label class="radio">
							<input type="radio" name="push-content" value={c.id} disabled={!app.prefs.choiceRead} checked={app.prefs.pushChoice === c.id} onchange={() => app.prefs.choosePush(c.id)} />
							{c.label}
						</label>
					{/each}
				</fieldset>
			{/if}

			<h2>Sign-in</h2>
			{#if !acct.info}
				<p class="muted">Loading…</p>
			{:else}
				<div class="card col">
					<strong>Add another device</strong>
					<div class="row"><AddDevice /></div>
				</div>

				<div class="card col">
					<strong>Passkeys</strong>
					{#each acct.info.passkeys as p (p.id)}
						<div class="between">
							<div>
								{p.name}
								<div class="muted">Added {p.created.slice(0, 10)}</div>
							</div>
							{#if acct.info.passkeys.length > 1}
								{#if acct.armed === `pk:${p.id}`}
									<button class="btn danger" onclick={() => account.removePasskey(p.id)}>Really remove?</button>
								{:else}
									<button class="btn danger" onclick={() => account.arm(`pk:${p.id}`)}>Remove</button>
								{/if}
							{:else}
								<span class="muted">Your only passkey</span>
							{/if}
						</div>
					{/each}
					<span class="muted">Adding or renaming a passkey needs your browser: it opens your server's sign-in page.</span>
					<div class="row">
						<button class="btn" onclick={() => account.managePasskeys()}>Add or rename passkeys</button>
					</div>
				</div>

				<div class="card col">
					<strong>Your data</strong>
					<span class="muted">Export a file with your messages, files and certificates, to keep or to move to another server. Deleting your account removes it from this server for good; export first.</span>
					<div class="row">
						<button class="btn" disabled={acct.busy} onclick={() => account.exportData()}>{acct.busy ? 'Working…' : 'Export my data'}</button>
						{#if acct.armed === 'delete-account'}
							<button class="btn danger" onclick={() => account.deleteAccount()}>Really delete my account?</button>
						{:else}
							<button class="btn danger" onclick={() => account.arm('delete-account')}>Delete my account</button>
						{/if}
					</div>
					<div class="row">
						<button class="btn" disabled={acct.busy} onclick={() => move.open(false)}>Move my account...</button>
						<button class="btn" disabled={acct.busy} onclick={() => move.open(true)}>Finish a move to this account...</button>
					</div>
					<span class="muted">Moving: make the account on the other server first. Moving needs two steps, one as each account.</span>
				</div>
				<Dialog bind:open={mv.open} title={mv.finish ? MOVE_TEXTS.finishTitle : MOVE_TEXTS.startTitle}>
					<form
						class="col"
						onsubmit={(e) => {
							e.preventDefault();
							void move.submit();
						}}
					>
						{#if mv.finish}
							<p class="muted">{MOVE_TEXTS.finishBody}</p>
						{:else}
							<p class="muted">{MOVE_TEXTS.startBody}</p>
							<p class="muted">{MOVE_TEXTS.startSteps}</p>
							<p class="muted">{MOVE_TEXTS.startNot}</p>
						{/if}
						<input
							class="input"
							aria-label={mv.finish ? 'Old account' : 'New account'}
							placeholder={mv.finish ? 'Old account, like you@old.example' : 'New account, like you@new.example'}
							value={mv.input}
							oninput={(e) => move.input(e.currentTarget.value)}
						/>
						{#if !mv.finish}
							<label class="radio"><input type="checkbox" bind:checked={mv.confirmed} /> I understand and want to start the move</label>
						{/if}
						{#if mv.busy}<p class="muted">Waiting for you in the browser...</p>{/if}
						{#if mv.error}<p class="warning" role="alert">{mv.error}</p>{/if}
						<div class="row end">
							<button class="btn" type="button" onclick={() => move.close()}>Cancel</button>
							<button class="btn primary" type="submit" disabled={!move.ready}>
								{mv.busy ? 'Working...' : mv.finish ? 'Confirm the move' : 'Continue in browser'}
							</button>
						</div>
					</form>
				</Dialog>
				{#if acct.notice}<p class="muted" role="status">{acct.notice}</p>{/if}
			{/if}
			<p class="muted">
				Your account lives on your server. Your handle works on other servers too, and you sign in with a
				passkey.
			</p>
		{:else if section === 'personas'}
			<PersonasSection />
		{:else if section === 'backup'}
			<h1>Security</h1>
			<KeyBackup />
			<h2>Services</h2>
			<p class="muted">Where your account is offered for each service. Others look this up to reach you.</p>
			{#if !security}
				<p class="muted">Loading…</p>
			{:else if security.services.length === 0}
				<p class="muted">None registered.</p>
			{:else}
				<ul class="list">
					{#each security.services as s (s.service + s.url)}
						<li class="card">
							<div>
								<strong>{s.service}</strong>
								<div class="muted">{s.url}</div>
							</div>
							{#if s.primary}<span class="tag">Primary</span>{/if}
						</li>
					{/each}
				</ul>
			{/if}
		{:else if section === 'sessions'}
			<h1>Sessions</h1>
			<p class="muted">Devices that are signed in to your account. Sign out any you do not recognise.</p>
			<div class="row">
				<button class="btn danger" onclick={() => (confirmOthers = true)}>Sign out all other devices</button>
			</div>
			{#if note}<p class="muted" role="status">{note}</p>{/if}
			<ul class="list">
				{#each app.sessions as s (s.id)}
					<li class="card">
						<div>
							<strong>{s.device}</strong>
							{#if s.current}<span class="tag">This device</span>{/if}
							<div class="muted">{s.location} · {s.current ? 'active now' : formatAgo(Date.now(), s.lastSeenAt)}</div>
							<div class="muted">Signed in {dateAndTime(s.createdAt)}</div>
						</div>
						{#if !s.current}
							<button class="btn danger sign-out" aria-label="Sign out {s.device}" onclick={() => app.devices.signOut.ask(s)}>
								Sign out
							</button>
						{/if}
					</li>
				{/each}
				{#each app.devices.pendingDevices as d (d.sessionId)}
					<li class="card">
						<div>
							<strong>{d.name}</strong>
							<div class="muted">{PENDING_TEXT}</div>
						</div>
					</li>
				{/each}
			</ul>
			{#if app.approvalUi.state === 'approved'}
				<p class="muted">Use this if you think somebody else got into your account.</p>
				<div class="row"><button class="btn" onclick={askFresh}>Trust only this device</button></div>
				{#if trusted}<p class="muted" role="status">This device is now the only one you trust.</p>{/if}
			{/if}
			<SignOutDialog note={(text) => (note = text)} />
			<Dialog bind:open={confirmFresh} title="Trust only this device?">
				<ul class="points">
					{#each TRUST_POINTS as point (point)}
						<li>{point}</li>
					{/each}
				</ul>
				{#if app.devices.atRisk}<p>{atRiskLine(app.devices.revocations)}</p>{/if}
				<p>Your browser may ask you to sign in again.</p>
				{#if app.approvalUi.error}<p class="error" role="alert">{app.approvalUi.error}</p>{/if}
				<div class="row end">
					<button class="btn" onclick={() => (confirmFresh = false)}>Cancel</button>
					<button class="btn danger" disabled={app.approvalUi.busy} onclick={startFresh}>
						{app.approvalUi.busy ? 'Working…' : 'Trust only this device'}
					</button>
				</div>
			</Dialog>
			<h2>Login links from administrators</h2>
			<p class="muted">A server administrator can make a link that signs in as you. A device that signs in that way still needs your approval before it can read your messages.</p>
			{#if adminLinks === null}
				<p class="muted">Loading…</p>
			{:else if adminLinks.length === 0}
				<p class="muted">None in the last 30 days.</p>
			{:else}
				<ul class="list">
					{#each adminLinks as l (l.createdAt + l.createdBy)}
						<li class="card" data-testid="admin-link-record">
							<div>
								<strong>Made by {l.createdBy}</strong>
								<div class="muted">{formatAgo(Date.now(), l.createdAt)} - {adminLinkNote(l, Date.now())}</div>
							</div>
						</li>
					{/each}
				</ul>
			{/if}
			<Dialog bind:open={confirmOthers} title="Sign out all other devices?">
				<p>Every other device loses access to your account. To make sure it is you, your browser opens and asks you to sign in again.</p>
				<div class="row end">
					<button class="btn" onclick={() => (confirmOthers = false)}>Cancel</button>
					<button class="btn danger" disabled={signingOut} onclick={signOutOthers}>{signingOut ? 'Working…' : 'Continue in browser'}</button>
				</div>
			</Dialog>
		{:else if section === 'approve'}
			<h1>Approve a sign-in</h1>
			<p class="muted">On a device that is not signed in, choose "Show a code to approve on my other device". Enter the code it shows here to sign that device in to your account.</p>
			<p class="warning">{APPROVE_WARNING}</p>
			<form
				class="row"
				onsubmit={(e) => {
					e.preventDefault();
					void approve.lookup();
				}}
			>
				<input
					class="input"
					placeholder="BCDF-GHJK"
					aria-label="Sign-in code"
					value={appr.code}
					oninput={(e) => approve.input(e.currentTarget.value)}
				/>
				<button class="btn" type="submit" disabled={appr.busy || !appr.code.trim()}>{appr.busy && !appr.request ? 'Looking…' : 'Look at the code'}</button>
			</form>
			{#if appr.request}
				<div class="card col">
					<span class="muted">A device asks to sign in to your account</span>
					<strong class="big">{appr.request.device}</strong>
					<span class="muted">The code works for {counted(Math.max(1, Math.round(appr.request.expiresIn / 60)), 'more minute')}.</span>
					<div class="row">
						<button class="btn primary" disabled={appr.busy} onclick={() => approve.answer(true)}>{appr.busy ? 'Working…' : 'Approve'}</button>
						<button class="btn" disabled={appr.busy} onclick={() => approve.answer(false)}>Refuse</button>
					</div>
					<span class="muted">You confirm with your passkey in the browser.</span>
				</div>
			{/if}
			{#if appr.notice}<p class="muted" role="status">{appr.notice}</p>{/if}
		{:else if section === 'admin' && acct.info?.isAdmin}
			<AdminSection
				me={acct.info.username}
				demoted={() => {
					if (acct.info) acct.info.isAdmin = false;
					section = 'account';
					app.error = 'You are no longer a server administrator.';
				}}
			/>
		{:else if section === 'servers' && acct.info?.isAdmin}
			<AdminServers />
		{:else if section === 'bots'}
			<BotsSection />
		{:else if section === 'appearance'}
			<h1>Appearance</h1>
			<fieldset>
				<legend>Theme</legend>
				{#each themes as t}
					<label class="radio">
						<input type="radio" name="theme" value={t.id} checked={app.theme === t.id} onchange={() => app.setTheme(t.id)} />
						{t.label}
					</label>
				{/each}
			</fieldset>
			{#if app.pwa.canInstall}
				<fieldset>
					<legend>App</legend>
					<button onclick={() => void app.pwa.install()}>Install app</button>
				</fieldset>
			{/if}
		{/if}
		<Dialog bind:open={confirmOwn} title="Sign out now?">
			<p>
				A device you signed out still has a key that counts, and this device is still trying to take it away. If you
				sign out now, that stops. You can wait a moment, or approve another device first: it looks for such keys too.
			</p>
			<div class="row end">
				<button class="btn" onclick={() => (confirmOwn = false)}>Cancel</button>
				<button class="btn danger" onclick={logout}>Sign out anyway</button>
			</div>
		</Dialog>
		<Dialog bind:open={() => !!lossAsk, (v) => { if (!v) lossAsk = null; }} title={lossWords?.title ?? 'Sign out?'}>
			<p>{lossWords?.body}</p>
			<div class="row end">
				<button class="btn" onclick={() => (lossAsk = null)}>Cancel</button>
				<button class="btn danger" onclick={logoutNow}>Sign out anyway</button>
				{#if lossAsk === 'unopened'}
					<button class="btn primary" onclick={openBackup}>Open the backup</button>
				{:else if lossAsk !== 'unsaved'}
					<button class="btn primary" onclick={makeCodeFirst}>Make a recovery code</button>
				{/if}
			</div>
		</Dialog>
	</main>
</div>

<style>
	.page {
		display: grid;
		grid-template-columns: 240px 1fr;
		min-height: 100dvh;
	}
	nav {
		display: flex;
		flex-direction: column;
		gap: 0.25rem;
		padding: 1.5rem 1rem;
		background: var(--bg-sidebar);
		border-right: 1px solid var(--border);
	}
	nav button {
		padding: 0.5rem 0.75rem;
		border: 0;
		border-radius: var(--h-radius-sm);
		background: none;
		color: var(--text-muted);
		text-align: left;
	}
	nav button:hover {
		background: var(--bg-hover);
		color: var(--text);
	}
	nav button.active {
		background: var(--accent-soft);
		color: var(--text);
	}
	.back {
		display: flex;
		align-items: center;
		gap: 0.3rem;
		margin-bottom: 1rem;
		color: var(--text-muted);
		text-decoration: none;
	}
	.back :global(svg) {
		transform: rotate(90deg);
	}
	.sign-out {
		flex: none;
		white-space: nowrap;
	}
	.logout {
		display: flex;
		align-items: center;
		gap: 0.4rem;
		margin-top: auto;
		color: var(--danger);
	}
	main {
		max-width: 44rem;
		padding: 2rem 2rem 4rem;
	}
	.brand {
		display: block;
		padding: 0 0.5rem 0.75rem;
	}
	.brand img {
		display: block;
		width: 8.5rem;
		height: auto;
	}
	:global(:root[data-theme='light']) .on-dark,
	:global(:root:not([data-theme='light'])) .on-light {
		display: none;
	}
	h1 {
		margin-top: 0;
		font-size: 1.5rem;
	}
	.muted {
		color: var(--text-muted);
		font-size: 0.9rem;
	}
	.card {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 1rem;
		padding: 1rem 1.25rem;
		border: 1px solid var(--border);
		border-radius: var(--h-radius-lg);
		background: var(--bg-raised);
	}
	.own-profile {
		padding: 0;
		overflow: hidden;
	}
	.own-profile .banner {
		width: 100%;
		height: 104px;
		object-fit: cover;
	}
	.own-profile .banner.none {
		display: grid;
		place-items: center;
		height: 48px;
		background: var(--bg-input);
		font-size: 0.85rem;
	}
	.bio-now {
		margin: 0;
		padding: 0 1rem 0.8rem;
		white-space: pre-wrap;
		overflow-wrap: anywhere;
	}
	.chosen {
		width: 100%;
		max-height: 12rem;
		object-fit: cover;
		border-radius: var(--h-radius-md);
	}
	.chosen.round {
		width: 8rem;
		height: 8rem;
		justify-self: center;
		border-radius: 50%;
	}
	.account {
		justify-content: flex-start;
		align-items: flex-start;
		margin-bottom: 1rem;
	}
	.list {
		display: grid;
		gap: 0.75rem;
		margin: 1rem 0 0;
		padding: 0;
		list-style: none;
	}
	h2 {
		margin: 1.5rem 0 0.5rem;
		font-size: 1.1rem;
	}
	.row {
		display: flex;
		flex-wrap: wrap;
		gap: 0.5rem;
		margin: 0.75rem 0;
	}
	.row.end {
		justify-content: flex-end;
	}
	.row .input {
		flex: 1;
		min-width: 10rem;
	}
	.col {
		flex-direction: column;
		align-items: stretch;
		margin-top: 0.75rem;
	}
	.col .row {
		margin: 0;
	}
	.grow {
		flex: 1;
	}
	.between {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 1rem;
	}
	.field {
		display: grid;
		gap: 0.25rem;
	}
	.file {
		position: relative;
		cursor: pointer;
	}
	.file input {
		position: absolute;
		inset: 0;
		opacity: 0;
		cursor: pointer;
	}
	.error {
		color: var(--danger);
	}
	.points {
		padding-left: 1.2rem;
	}
	.warning {
		margin: 0;
		color: var(--warn);
		font-size: 0.9rem;
	}
	.big {
		font-size: 1.2rem;
	}
	.tag {
		margin-left: 0.5rem;
		padding: 0.1rem 0.5rem;
		border-radius: var(--h-radius-full);
		background: var(--accent-soft);
		color: var(--accent);
		font-size: 0.72rem;
		font-weight: 700;
	}
	fieldset {
		display: grid;
		gap: 0.5rem;
		padding: 1rem 1.25rem;
		border: 1px solid var(--border);
		border-radius: var(--h-radius-lg);
	}
	legend {
		padding: 0 0.4rem;
		color: var(--text-muted);
	}
	.radio {
		display: flex;
		align-items: center;
		gap: 0.6rem;
		padding: 0.35rem 0;
	}
	.radio input {
		accent-color: var(--accent);
		width: 1.1rem;
		height: 1.1rem;
	}
	@media (max-width: 760px) {
		.page {
			grid-template-columns: 1fr;
		}
		.brand {
			display: none;
		}
		nav {
			flex-direction: row;
			flex-wrap: wrap;
			border-right: 0;
			border-bottom: 1px solid var(--border);
			padding: 0.75rem;
		}
		.back {
			width: 100%;
			margin-bottom: 0.25rem;
		}
		.logout {
			margin-top: 0;
			margin-left: auto;
		}
		main {
			padding: 1.25rem 1rem 3rem;
		}
	}
</style>
