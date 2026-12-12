// SPDX-FileCopyrightText: 2026 Harmony contributors
// SPDX-License-Identifier: Apache-2.0 OR MIT

/** Personas (desktop `app/profile.rs`, `app/dialogs.rs`, `view/dialog/persona.rs`): the list in
 * Settings, its dialogs, the choice of an identity ("Join as", "Show as", ...) and the renewal of
 * the certificates. The places that show a persona are in `AppState.shownIn`. */

import type { PersonaFor, PersonaInfo } from '../backend/types';
import { checkImage } from '../logic/profile';
import { personaId, personaIdProblem, planChoice } from '../logic/personas';
import type { AppState } from './app.svelte';

const message = (e: unknown) => (e instanceof Error ? e.message : String(e));

/** The certificates last 14 days and are renewed once half spent: look every hour. */
const RENEW_EVERY_MS = 60 * 60 * 1000;

/** What a choice resolves to: the persona to use (`null`: the account). */
export type Chosen = { persona: string | null };

export type PersonaDialog =
	| { kind: 'new'; id: string; name: string; secret: string | null; busy: boolean; error: string | null }
	| { kind: 'edit'; pid: string; name: string; bio: string; busy: boolean; error: string | null }
	| { kind: 'delete'; pid: string; busy: boolean; error: string | null }
	| { kind: 'picture'; pid: string; banner: boolean; busy: boolean; error: string | null };

export class PersonasState {
	/** The personas of the account once loaded. */
	list = $state<PersonaInfo[] | null>(null);
	error = $state<string | null>(null);
	/** The dialog of the personas section. */
	dialog = $state<PersonaDialog | null>(null);
	/** The choice of an identity, while it is open. */
	choice = $state<{ purpose: PersonaFor; personas: PersonaInfo[]; selected: string | null } | null>(null);
	/** Bumped when a picture of a persona changed, so the pictures ask again. */
	version = $state(0);

	private resolve?: (v: Chosen | undefined) => void;
	private timer?: ReturnType<typeof setInterval>;

	constructor(private app: AppState) {}

	async load() {
		try {
			this.list = await this.app.backend.personas();
			this.error = null;
		} catch (e) {
			this.error = message(e);
		}
	}

	// --- the choice -------------------------------------------------------

	/** The persona shown now in the place a choice is for. */
	private shownNow(purpose: PersonaFor): string | null {
		if (purpose.kind === 'community') return this.app.roster[purpose.id]?.myPersona ?? null;
		if (purpose.kind === 'dmShown') return this.app.dm(purpose.id)?.myPersona ?? null;
		return null;
	}

	/** Asks which identity to use, only when there is something to choose. Resolves to the choice,
	 * or `undefined` when nothing was chosen (closed, or there are no personas to change to). */
	async ask(purpose: PersonaFor): Promise<Chosen | undefined> {
		const personas = await this.app.backend.personas().catch((): PersonaInfo[] => []);
		const plan = planChoice(purpose, personas, this.shownNow(purpose));
		if (plan.kind === 'run') return { persona: null };
		if (plan.kind === 'toast') {
			this.app.error = plan.text;
			return undefined;
		}
		this.resolve?.(undefined);
		return new Promise((resolve) => {
			this.resolve = resolve;
			this.choice = { purpose, personas, selected: plan.selected };
		});
	}

	pick(pid: string | null) {
		if (this.choice) this.choice.selected = pid;
	}

	confirm() {
		const c = this.choice;
		this.choice = null;
		this.resolve?.(c ? { persona: c.selected } : undefined);
		this.resolve = undefined;
	}

	cancel() {
		this.choice = null;
		this.resolve?.(undefined);
		this.resolve = undefined;
	}

	// --- the list ---------------------------------------------------------

	/** Makes a persona; returns its secret, shown once. */
	async create(typedId: string, name: string): Promise<string> {
		const problem = personaIdProblem(typedId);
		if (problem) throw new Error(problem);
		const secret = await this.app.backend.createPersona(personaId(typedId), name.trim());
		await this.load();
		return secret;
	}

	async edit(pid: string, name: string, bio: string) {
		await this.app.backend.editPersona(pid, name.trim(), bio.trim());
		await this.load();
		await this.app.refreshPersonas();
	}

	/** Deletes a persona; the places that showed it show the account again. */
	async remove(pid: string) {
		await this.app.backend.deletePersona(pid);
		await this.load();
		await this.app.refreshPersonas();
	}

	async setPicture(pid: string, banner: boolean, file: File) {
		const bad = checkImage(file);
		if (bad) throw new Error(bad);
		await this.app.backend.setPersonaPicture(pid, banner, file);
		this.version++;
		await this.load();
		await this.app.refreshPersonas();
	}

	// --- dialogs of the section -------------------------------------------

	openNew() {
		this.dialog = { kind: 'new', id: '', name: '', secret: null, busy: false, error: null };
	}
	openEdit(p: PersonaInfo) {
		this.dialog = { kind: 'edit', pid: p.pid, name: p.displayName ?? '', bio: p.bio ?? '', busy: false, error: null };
	}
	openDelete(pid: string) {
		this.dialog = { kind: 'delete', pid, busy: false, error: null };
	}
	openPicture(pid: string, banner: boolean) {
		this.dialog = { kind: 'picture', pid, banner, busy: false, error: null };
	}

	/** Runs what the open dialog is for; the dialog closes on success (the new persona's one shows the secret). */
	async submit(file?: File) {
		const d = this.dialog;
		if (!d || d.busy) return;
		d.busy = true;
		d.error = null;
		try {
			if (d.kind === 'new') d.secret = await this.create(d.id, d.name);
			else {
				if (d.kind === 'edit') await this.edit(d.pid, d.name, d.bio);
				else if (d.kind === 'delete') await this.remove(d.pid);
				else if (file) await this.setPicture(d.pid, d.banner, file);
				else throw new Error('Choose a picture first.');
				this.dialog = null;
			}
		} catch (e) {
			d.error = message(e);
		} finally {
			d.busy = false;
		}
	}

	// --- renewal ------------------------------------------------------------

	/** Renews the certificates now and then every hour. */
	startRenewal(everyMs = RENEW_EVERY_MS) {
		this.stopRenewal();
		const renew = () => void this.app.backend.renewPersonas().catch(() => {});
		renew();
		this.timer = setInterval(renew, everyMs);
	}

	stopRenewal() {
		clearInterval(this.timer);
		this.timer = undefined;
	}
}
