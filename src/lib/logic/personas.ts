// SPDX-FileCopyrightText: 2026 Harmony contributors
// SPDX-License-Identifier: Apache-2.0 OR MIT

/** Personas: which identity a place shows, and when the choice is asked (desktop `app/profile.rs`,
 * `view_profile.rs`, `app/dialogs.rs`). */
import type { Id, PersonaFor, PersonaInfo, PersonaMark, PictureRef, User } from '../backend/types';

export const NO_PERSONAS_TEXT = 'You have no personas yet. Make one in Settings, Personas.';

export type ChoicePlan =
	/** Nothing to choose: go on with the account. */
	| { kind: 'run' }
	/** Nothing to choose, and nothing to switch off: tell the person. */
	| { kind: 'toast'; text: string }
	/** Ask; `selected` is the persona shown now (`null`: the account). */
	| { kind: 'ask'; selected: string | null };

/** Whether to ask which identity to use. Only the places that change an existing choice
 * ("Show as") ask without personas, and only while a persona is still shown there (one deleted
 * since): then "Your account" must stay reachable. */
export function planChoice(purpose: PersonaFor, personas: PersonaInfo[], selected: string | null): ChoicePlan {
	const changes = purpose.kind === 'community' || purpose.kind === 'dmShown';
	if (personas.length === 0 && !changes) return { kind: 'run' };
	if (personas.length === 0 && selected === null) return { kind: 'toast', text: NO_PERSONAS_TEXT };
	return { kind: 'ask', selected };
}

/** What is wrong with a typed persona ID, or `null` (the core's `PersonaId` rules). */
export function personaIdProblem(typed: string): string | null {
	const id = typed.trim().toLowerCase();
	if (!id) return 'Give the persona an ID, like work.';
	if (id === 'root' || !/^[a-z0-9._%+-]{1,20}$/.test(id)) {
		return 'An ID has 1 to 20 letters, digits or . _ % + - and is not root.';
	}
	return null;
}

/** The ID as it is made. */
export const personaId = (typed: string) => typed.trim().toLowerCase();

/** What the colour of a persona without a picture is made from. */
export const personaSeed = (pid: string) => `persona:${pid}`;

export interface Shown {
	name: string;
	/** Missing for a persona without a picture: asking for the account's would show it. */
	picture?: PictureRef;
	/** What the colour of somebody without a picture is made from: the persona where one is
	 * presented (the account would tell whose it is), else the account. */
	seed: string;
	/** Nothing is known about them in this place: nothing of their account shows either. */
	hidden?: boolean;
}

/** The name and picture of a person in a place. The name: their nick there, their persona's name
 * (or its ID), or their account's. With a persona, picture and colour are the persona's. */
export function shownAs(user: Pick<User, 'id' | 'displayName'>, mark: PersonaMark | undefined, nick?: string): Shown {
	if (mark?.unchecked) return { ...shownByAddress(user.id), ...(nick ? { name: nick } : {}) };
	if (!mark) return { name: nick || user.displayName, picture: { user: user.id }, seed: user.id };
	return { name: nick || mark.displayName || mark.pid, picture: mark.avatar ? { user: user.id, image: mark.avatar } : undefined, seed: personaSeed(mark.pid) };
}

/** Somebody of whom a place says nothing: the name in their address, which shows anyway. */
export const shownByAddress = (id: Id): Shown => ({ name: id.split('@')[0], seed: id, hidden: true });
