// SPDX-FileCopyrightText: 2026 Harmony contributors
// SPDX-License-Identifier: Apache-2.0 OR MIT

// Ported from the desktop's `app/profile.rs` `persona_tests` and the persona forms.
import { describe, expect, it } from 'vitest';
import type { PersonaInfo } from '../backend/types';
import { planChoice, personaIdProblem, shownAs } from './personas';

const persona = (pid: string): PersonaInfo => ({ pid });

describe('the colour of somebody without a picture', () => {
	it('is made from the persona where one is presented, never from the account', () => {
		const mark = { pid: 'work' };
		const ada = shownAs({ id: 'ada@a.example', displayName: 'Ada' }, mark);
		const bob = shownAs({ id: 'bob@b.example', displayName: 'Bob' }, mark);
		expect(ada.seed).toBe(bob.seed);
		expect(ada.seed).not.toContain('ada');
		expect(ada.seed).toContain('work');
	});
});

describe('the persona choice', () => {
	it('without personas there is nothing to choose', () => {
		expect(planChoice({ kind: 'join', code: 'c' }, [], null)).toEqual({ kind: 'run' });
		expect(planChoice({ kind: 'dm', users: ['a'] }, [], null)).toEqual({ kind: 'run' });
	});

	it('with personas joining asks which identity, the account being the default', () => {
		expect(planChoice({ kind: 'join', code: 'c' }, [persona('work')], null)).toEqual({ kind: 'ask', selected: null });
	});

	it('changing the persona of a community needs a persona', () => {
		const plan = planChoice({ kind: 'community', id: 'g' }, [], null);
		expect(plan).toEqual({ kind: 'toast', text: 'You have no personas yet. Make one in Settings, Personas.' });
	});

	it('a persona still shown after it was deleted can be switched off', () => {
		// The place still shows a persona that no longer exists: the choice opens anyway, so
		// "Your account" can be picked.
		expect(planChoice({ kind: 'dmShown', id: 'd1' }, [], 'gone')).toEqual({ kind: 'ask', selected: 'gone' });
	});
});

describe('persona forms', () => {
	it('an ID is lowercased and has 1 to 20 letters, digits or . _ % + -, and is not root', () => {
		expect(personaIdProblem(' Work ')).toBeNull();
		expect(personaIdProblem('')).toBe('Give the persona an ID, like work.');
		for (const bad of ['has space', 'a'.repeat(21), 'root', 'a@b']) {
			expect(personaIdProblem(bad)).toBe('An ID has 1 to 20 letters, digits or . _ % + - and is not root.');
		}
	});
});

describe('what a place shows', () => {
	const user = { id: 'u', displayName: 'Ada' };
	it('the account when there is no persona', () => {
		expect(shownAs(user, undefined)).toEqual({ name: 'Ada', picture: { user: 'u' }, seed: 'u' });
	});
	it('the persona name and picture when there is one', () => {
		expect(shownAs(user, { pid: 'work', displayName: 'Ada W', avatar: 'img1' })).toEqual({
			name: 'Ada W',
			picture: { user: 'u', image: 'img1' },
			seed: 'persona:work'
		});
	});
	it('a persona without name or picture shows the address name, never the account profile', () => {
		const ada = { id: 'ada7@a.example', displayName: 'Ada Lovelace' };
		expect(shownAs(ada, { pid: 'work' })).toEqual({ name: 'work', picture: undefined, seed: 'persona:work' });
	});
});

describe('a nick in a community', () => {
	const user = { id: 'u', displayName: 'Ada' };

	it('wins over the persona name, which keeps its picture and colour', () => {
		expect(shownAs(user, { pid: 'owl', displayName: 'Night Owl', avatar: 'img1' }, 'Bobby')).toEqual({
			name: 'Bobby', picture: { user: 'u', image: 'img1' }, seed: 'persona:owl'
		});
		expect(shownAs(user, { pid: 'owl' }, 'Bobby')).toMatchObject({ name: 'Bobby', picture: undefined, seed: 'persona:owl' });
	});

	it('names the account without a persona too', () => {
		expect(shownAs(user, undefined, 'Bobby')).toEqual({ name: 'Bobby', picture: { user: 'u' }, seed: 'u' });
	});
});

describe('a persona that could not be checked', () => {
	const user = { id: 'ada@a.example', displayName: 'Ada Lindqvist' };
	const mark = { pid: '', unchecked: true };

	it('shows the address and no picture, or the nick', () => {
		expect(shownAs(user, mark)).toEqual({ name: 'ada', seed: user.id, hidden: true });
		expect(shownAs(user, mark, 'Bobby')).toEqual({ name: 'Bobby', seed: user.id, hidden: true });
	});
});
