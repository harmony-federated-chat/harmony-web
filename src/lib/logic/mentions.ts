// SPDX-FileCopyrightText: 2026 Harmony contributors
// SPDX-License-Identifier: Apache-2.0 OR MIT

// Mentions in the composer and in message text, ported from the desktop's richtext.rs
// (`resolve`, `suggestions`, `to_display`, `mentions_in`) and integrations.rs (commands). `#name`
// links to channels go the same way (`<#id>`).

import type { BotCommand, CommandUse } from '../backend/types';

/** Something that can be mentioned: a member, a role or everyone. */
export interface Mentionable {
	kind: 'user' | 'role' | 'everyone';
	id: string;
	name: string;
	/** A role's CSS colour. */
	color?: string;
}

/** A channel that `#name` can link to. */
export interface ChannelRef {
	voice?: boolean;
	/** The category, for a text channel whose name another one has too. */
	category?: string;
	id: string;
	name: string;
}

/** Which channel a name stands for, for names picked from the list or already linked. */
export type ChannelPick = [name: string, id: string];

export interface Resolved {
	/** The text with `@Name` replaced by `<@fid>` or `<@&role>`. */
	text: string;
	users: string[];
	roles: string[];
	everyone: boolean;
}

/** UTF-16 ranges of `text` that are code (fenced blocks and inline code spans), where no mention is
 * made (chat spec §2.9.6.3). An approximation of the desktop's `harmony_markdown::code_ranges`. */
export function codeRanges(text: string): [number, number][] {
	const out: [number, number][] = [];
	const lines = text.split('\n');
	const starts: number[] = [];
	let at = 0;
	for (const l of lines) {
		starts.push(at);
		at += l.length + 1;
	}
	const fenceOf = (l: string) => /^ {0,3}(`{3,})/.exec(l)?.[1].length ?? 0;
	let seg: [number, number] | null = null;
	const flush = () => {
		if (seg) inlineCode(text.slice(seg[0], seg[1]), seg[0], out);
		seg = null;
	};
	for (let i = 0; i < lines.length; ) {
		const n = fenceOf(lines[i]);
		if (n > 0) {
			flush();
			let close = i + 1;
			while (close < lines.length && !(fenceOf(lines[close]) >= n && /^ {0,3}`+\s*$/.test(lines[close]))) close++;
			const last = Math.min(close, lines.length - 1);
			out.push([starts[i], Math.min(starts[last] + lines[last].length, text.length)]);
			i = close + 1;
		} else if (lines[i].trim() === '') {
			flush();
			i++;
		} else {
			seg = [seg ? seg[0] : starts[i], starts[i] + lines[i].length];
			i++;
		}
	}
	flush();
	return out;
}

function inlineCode(src: string, base: number, out: [number, number][]) {
	const runs: [number, number][] = [];
	for (let i = 0; i < src.length; ) {
		if (src[i] === '`') {
			let n = 0;
			while (src[i + n] === '`') n++;
			runs.push([i, n]);
			i += n;
		} else i++;
	}
	for (let a = 0; a < runs.length; a++) {
		const b = runs.findIndex((r, j) => j > a && r[1] === runs[a][1]);
		if (b < 0) continue;
		out.push([base + runs[a][0], base + runs[b][0] + runs[b][1]]);
		a = b;
	}
}

const wordStart = (before: string | undefined) => before === undefined || /\s/.test(before) || '([{"\''.includes(before);
const alnum = (c: string | undefined) => c !== undefined && /[\p{L}\p{N}]/u.test(c);

/** `@everyone` at `i`, not followed by a letter, a digit or `_`. */
const everyoneAt = (chars: string[], i: number) =>
	chars.slice(i, i + 9).join('') === '@everyone' && (chars[i + 9] === undefined || !(alnum(chars[i + 9]) || chars[i + 9] === '_'));

const longestFirst = <T extends { name: string }>(list: T[]) => list.filter((m) => m.name).sort((a, b) => [...b.name].length - [...a.name].length);

/** The first of `list` (longest name first) whose name is at `from`, not followed by a letter or a
 * digit, and where it ends. */
function nameAt<T extends { name: string }>(chars: string[], from: number, list: T[]): [T, number] | undefined {
	for (const m of list) {
		const name = [...m.name.toLowerCase()];
		const end = from + name.length;
		if (end > chars.length) continue;
		if (chars.slice(from, end).join('').toLowerCase() === name.join('') && !alnum(chars[end])) return [m, end];
	}
}

/** Replaces `@Name` (a member's or role's name, longest match first, not followed by a letter) by
 * `<@fid>` or `<@&role_id>` and collects who is mentioned. `@everyone` is kept as it is. `#name`
 * of one of `channels` becomes `<#id>`: of two with the name the first, unless `picks` says
 * otherwise (the picks of a name are used in turn, the last one for the rest). */
export function resolve(text: string, members: Mentionable[], channels: ChannelRef[] = [], picks: ChannelPick[] = []): Resolved {
	const byLen = longestFirst(members.filter((m) => m.kind !== 'everyone'));
	const channelsByLen = longestFirst(channels);
	const used = new Map<string, number>();
	const chars = [...text];
	// Code point index to UTF-16 offset, to look the position up in the code ranges.
	const code = codeRanges(text);
	const offsets: number[] = [];
	let o = 0;
	for (const c of chars) {
		offsets.push(o);
		o += c.length;
	}
	const out: Resolved = { text: '', users: [], roles: [], everyone: false };
	let i = 0;
	while (i < chars.length) {
		const inCode = () => code.some(([a, b]) => offsets[i] >= a && offsets[i] < b);
		if (chars[i] === '@' && wordStart(chars[i - 1]) && !inCode()) {
			if (everyoneAt(chars, i)) {
				out.everyone = true;
				out.text += '@everyone';
				i += 9;
				continue;
			}
			const found = nameAt(chars, i + 1, byLen);
			if (found) {
				const [m, end] = found;
				if (m.kind === 'user') {
					out.text += `<@${m.id}>`;
					if (!out.users.includes(m.id)) out.users.push(m.id);
				} else {
					out.text += `<@&${m.id}>`;
					if (!out.roles.includes(m.id)) out.roles.push(m.id);
				}
				i = end;
				continue;
			}
		}
		if (chars[i] === '#' && !inCode()) {
			const found = nameAt(chars, i + 1, channelsByLen);
			if (found) {
				const [first, end] = found;
				const name = first.name.toLowerCase();
				const picked = picks.filter(([n, id]) => n.toLowerCase() === name && channels.some((c) => c.id === id && c.name.toLowerCase() === name));
				const nth = used.get(name) ?? 0;
				used.set(name, nth + 1);
				// A `#name` glued to what is before it is no link, but has its place among the picks:
				// it may be one only until the space in front of it is typed.
				if (wordStart(chars[i - 1])) {
					out.text += `<#${picked[Math.min(nth, picked.length - 1)]?.[1] ?? first.id}>`;
					i = end;
					continue;
				}
			}
		}
		out.text += chars[i];
		i++;
	}
	return out;
}

export type MentionToken = { kind: 'text'; text: string } | { kind: 'user'; id: string } | { kind: 'role'; id: string } | { kind: 'everyone' } | { kind: 'channel'; id: string };

/** Splits message text into plain text, `<@fid>`, `<@&role>`, `<#channel>` and `@everyone`. Code is left alone. */
export function tokenizeMentions(text: string): MentionToken[] {
	const code = codeRanges(text);
	const out: MentionToken[] = [];
	const push = (t: MentionToken) => {
		const last = out[out.length - 1];
		if (t.kind === 'text' && last?.kind === 'text') last.text += t.text;
		else out.push(t);
	};
	const chars = [...text];
	let off = 0;
	for (let i = 0; i < chars.length; ) {
		const c = chars[i];
		const inCode = code.some(([a, b]) => off >= a && off < b);
		let hit: { t: MentionToken; n: number } | null = null;
		if (!inCode && c === '<' && chars[i + 1] === '@') {
			const end = chars.indexOf('>', i);
			if (end > 0) {
				const body = chars.slice(i + 2, end).join('');
				if (body.startsWith('&')) {
					const id = body.slice(1);
					if (/^[A-Za-z0-9]{1,64}$/.test(id)) hit = { t: { kind: 'role', id }, n: end + 1 - i };
				} else if (body && !/\s/.test(body)) hit = { t: { kind: 'user', id: body }, n: end + 1 - i };
			}
		} else if (!inCode && c === '<' && chars[i + 1] === '#') {
			const end = chars.indexOf('>', i);
			const id = end > 0 ? chars.slice(i + 2, end).join('') : '';
			if (/^[A-Za-z0-9]{1,64}$/.test(id)) hit = { t: { kind: 'channel', id }, n: end + 1 - i };
		} else if (!inCode && everyoneAt(chars, i)) hit = { t: { kind: 'everyone' }, n: 9 };
		if (hit) {
			push(hit.t);
			for (let k = 0; k < hit.n; k++) off += chars[i + k].length;
			i += hit.n;
		} else {
			push({ kind: 'text', text: c });
			off += c.length;
			i++;
		}
	}
	return out;
}

/** The users, roles and `@everyone` a text mentions with `<@fid>` and `<@&id>`, not in code. */
export function mentionsIn(text: string): { users: string[]; roles: string[]; everyone: boolean } {
	const out = { users: [] as string[], roles: [] as string[], everyone: false };
	for (const t of tokenizeMentions(text)) {
		if (t.kind === 'user' && !out.users.includes(t.id)) out.users.push(t.id);
		else if (t.kind === 'role' && !out.roles.includes(t.id)) out.roles.push(t.id);
		else if (t.kind === 'everyone') out.everyone = true;
	}
	return out;
}

/** The inverse of `resolve`, for editing: `<@fid>` becomes `@Name` and `<#id>` `#name` where the
 * name is known. */
export function toDisplay(
	text: string,
	nameOf: (fid: string) => string | undefined,
	roleNameOf: (id: string) => string | undefined,
	channelNameOf: (id: string) => string | undefined = () => undefined
): string {
	return tokenizeMentions(text)
		.map((t) => {
			if (t.kind === 'text') return t.text;
			if (t.kind === 'everyone') return '@everyone';
			if (t.kind === 'channel') {
				const n = channelNameOf(t.id);
				return n ? `#${n}` : `<#${t.id}>`;
			}
			if (t.kind === 'user') {
				const n = nameOf(t.id);
				return n ? `@${n}` : `<@${t.id}>`;
			}
			const n = roleNameOf(t.id);
			return n ? `@${n}` : `<@&${t.id}>`;
		})
		.join('');
}

/** The channels `text` links to, by the name `toDisplay` shows them with. */
export function channelPicks(text: string, channelNameOf: (id: string) => string | undefined): ChannelPick[] {
	return tokenizeMentions(text).flatMap((t): ChannelPick[] => {
		const name = t.kind === 'channel' ? channelNameOf(t.id) : undefined;
		return t.kind === 'channel' && name ? [[name, t.id]] : [];
	});
}

/** `text` with the links to `channels` as `#name`, for editing, and the picks that lead back to
 * them. A link stays `<#id>` if `#name` would not become one again: another community's channel,
 * or a link glued to what is around it. */
export function editChannels(text: string, channels: ChannelRef[]): { text: string; picks: ChannelPick[] } {
	const tokens = tokenizeMentions(text);
	const source = (t: MentionToken | undefined) =>
		!t ? '' : t.kind === 'text' ? t.text : t.kind === 'everyone' ? '@everyone' : t.kind === 'channel' ? `<#${t.id}>` : t.kind === 'role' ? `<@&${t.id}>` : `<@${t.id}>`;
	const picks: ChannelPick[] = [];
	const parts = tokens.map((t, i) => {
		const before = [...source(tokens[i - 1])].at(-1);
		const c = t.kind === 'channel' ? channels.find((x) => x.id === t.id) : undefined;
		if (!c || !wordStart(before) || /^[\p{L}\p{N}]/u.test(source(tokens[i + 1]))) return source(t);
		picks.push([c.name, c.id]);
		return `#${c.name}`;
	});
	return { text: parts.join(''), picks };
}

/** Where `text` has a `#name` of a channel outside code, glued to what is before it or not: UTF-16
 * offsets, and the name in lower case. The picks of a name stand for these in turn. */
function linkSites(text: string, channels: ChannelRef[]): { start: number; end: number; name: string }[] {
	const byLen = longestFirst(channels);
	const code = codeRanges(text);
	const chars = [...text];
	const out: { start: number; end: number; name: string }[] = [];
	let off = 0;
	for (let i = 0; i < chars.length; ) {
		const found = chars[i] === '#' && !code.some(([a, b]) => off >= a && off < b) ? nameAt(chars, i + 1, byLen) : null;
		const next = found ? found[1] : i + 1;
		const length = chars.slice(i, next).join('').length;
		if (found) out.push({ start: off, end: off + length, name: found[0].name.toLowerCase() });
		off += length;
		i = next;
	}
	return out;
}

/** The picks of the other names, and one of `name` for each of `count` links of it: where each
 * leads now (`resolve` uses the last pick for the rest, the first channel without any). */
function takePicks(picks: ChannelPick[], name: string, count: number, channels: ChannelRef[]): [others: ChannelPick[], mine: ChannelPick[]] {
	const others = picks.filter(([n]) => n.toLowerCase() !== name);
	const mine = picks.filter(([n]) => n.toLowerCase() === name);
	const first = channels.find((c) => c.name.toLowerCase() === name);
	return [others, first ? Array.from({ length: count }, (_, i) => mine[i] ?? mine.at(-1) ?? [first.name, first.id]) : []];
}

/** The picks with the one completed between `before` and `after`, at its place among the links of
 * its name: the others keep leading where they did. */
export function addPick(picks: ChannelPick[], before: string, after: string, channels: ChannelRef[], pick: ChannelPick): ChannelPick[] {
	const name = pick[0].toLowerCase();
	const count = (text: string) => linkSites(text, channels).filter((s) => s.name === name).length;
	const [others, mine] = takePicks(picks, name, Math.max(count(`${before}#${pick[0]} ${after}`) - 1, 0), channels);
	mine.splice(count(before), 0, pick);
	return [...others, ...mine];
}

/** Keeps each link leading where it did, going from `old` to `text`: the picks of links taken out
 * are dropped while others of the same name remain, and a link written in front of others gets the
 * first channel of its name. (The last link of a name keeps its pick: it may be being retyped.)
 * `cursor` is where the change ended in `text`, if known. */
export function picksAfterEdit(picks: ChannelPick[], channels: ChannelRef[], old: string, text: string, cursor = text.length): ChannelPick[] {
	let same = 0;
	while (same < old.length && old[same] === text[same]) same++;
	const changedAt = Math.min(same, cursor - Math.max(text.length - old.length, 0));
	const before = linkSites(old, channels);
	const after = linkSites(text, channels);
	let out = picks;
	for (const name of new Set(before.map((s) => s.name))) {
		const was = before.filter((s) => s.name === name).length;
		const left = after.filter((s) => s.name === name);
		const first = left.filter((s) => s.end <= changedAt).length;
		const gone = left.length < was && left.length > 0;
		const inFront = left.length > was && first < was;
		if (!(gone || inFront) || !out.some(([n]) => n.toLowerCase() === name)) continue;
		const [others, mine] = takePicks(out, name, was, channels);
		if (gone) mine.splice(first, was - left.length);
		else mine.splice(first, 0, ...takePicks([], name, left.length - was, channels)[1]);
		out = [...others, ...mine];
	}
	return out;
}

/** `plain(text)` with the channel links named, `#unknown` where the name is not known. The names go
 * in afterwards, so `plain` does not read them as formatting. */
export function namingChannels(text: string, channelNameOf: (id: string) => string | undefined, plain: (text: string) => string): string {
	const tokens = tokenizeMentions(text);
	if (!tokens.some((t) => t.kind === 'channel')) return plain(text);
	const names: string[] = [];
	const marked = tokens
		.map((t) => {
			if (t.kind === 'channel') return `\uE000${names.push(`#${channelNameOf(t.id) ?? 'unknown'}`) - 1}\uE001`;
			if (t.kind === 'text') return t.text;
			return t.kind === 'everyone' ? '@everyone' : t.kind === 'role' ? `<@&${t.id}>` : `<@${t.id}>`;
		})
		.join('');
	return plain(marked).replace(/\uE000(\d+)\uE001/g, (all, n: string) => names[+n] ?? all);
}

/** The channels whose name contains `query`, in the order given (that of the channel list). */
export function channelSuggestions(query: string, channels: ChannelRef[], limit = 8): ChannelRef[] {
	const q = query.toLowerCase();
	return channels.filter((c) => c.name.toLowerCase().includes(q)).slice(0, limit);
}

/** Places in the suggestions kept for roles when there are many people. */
const ROLE_PLACES = 3;

/** Mentionables whose name starts with (then contains) `query`, best first, at most `limit`. Among
 * equal matches people come before roles; `@everyone` comes first for a typed prefix of it and
 * last when nothing is typed. */
export function suggestions(query: string, members: Mentionable[], limit = 8): Mentionable[] {
	const q = query.toLowerCase();
	const hits: { rank: number; kind: number; m: Mentionable }[] = [];
	for (const m of members) {
		const name = m.name.toLowerCase();
		const rank = name.startsWith(q) ? 0 : name.split(/\s+/).some((w) => w.startsWith(q)) ? 1 : name.includes(q) ? 2 : -1;
		if (rank < 0) continue;
		const kind = m.kind === 'everyone' ? (q === '' ? 3 : 0) : m.kind === 'user' ? 1 : 2;
		hits.push({ rank, kind, m });
	}
	hits.sort((a, b) => a.rank - b.rank || a.kind - b.kind || (a.m.name.toLowerCase() < b.m.name.toLowerCase() ? -1 : a.m.name.toLowerCase() > b.m.name.toLowerCase() ? 1 : 0));
	// Many people must not push every role out of the list: the last few places go to the best
	// roles when none made it.
	const person = (h: { m: Mentionable }) => h.m.kind === 'user';
	const rest = hits.slice(limit).filter((h) => !person(h));
	let shown = hits;
	if (hits.slice(0, limit).every(person) && rest.length > 0) {
		const n = Math.min(rest.length, ROLE_PLACES);
		const taken = rest.slice(0, n);
		shown = [...hits.filter((h) => !taken.includes(h)).slice(0, Math.max(0, limit - n)), ...taken];
	}
	return shown.slice(0, limit).map((h) => h.m);
}

/** What is being typed if the text before the cursor is `/word` at the very start of the composer:
 * the word after the slash. */
export function commandQuery(textBeforeCursor: string): string | null {
	if (!textBeforeCursor.startsWith('/')) return null;
	const rest = textBeforeCursor.slice(1);
	return /\s/.test(rest) ? null : rest;
}

/** The commands whose name starts with `query`, then those that contain it, at most `limit`. */
export function filterCommands(commands: BotCommand[], query: string, limit = 8): BotCommand[] {
	const q = query.toLowerCase();
	return [...commands.filter((c) => c.name.startsWith(q)), ...commands.filter((c) => !c.name.startsWith(q) && c.name.includes(q))].slice(0, limit);
}

/** Replaces the typed `/query` that ends at `cursor` with `/name `. */
export function completeCommand(value: string, cursor: number, name: string): { value: string; cursor: number } {
	const picked = `/${name} `;
	return { value: picked + value.slice(cursor), cursor: picked.length };
}

/**
 * Reads `/name key:value ...` as an invocation of a known command (desktop `parse_command`); `null` when
 * the text is not one (then it is sent as normal text). Only `key:` words that are options of the command
 * start a value; the words after one belong to it, so text values can have spaces. Number options must be
 * numbers.
 */
export function parseCommand(commands: BotCommand[], text: string): CommandUse | null {
	const rest = text.trim().startsWith('/') ? text.trim().slice(1) : null;
	if (rest === null) return null;
	const [name, ...words] = rest.split(/\s+/);
	const command = commands.find((c) => c.name === name);
	if (!command) return null;
	const given: [string, string][] = [];
	for (const word of words.filter(Boolean)) {
		const at = word.indexOf(':');
		const key = at > 0 ? word.slice(0, at) : null;
		if (key !== null && command.options.some((o) => o.name === key)) given.push([key, word.slice(at + 1)]);
		else if (given.length) given[given.length - 1][1] += ' ' + word;
		else return null;
	}
	const options: [string, string | number][] = [];
	for (const [key, value] of given) {
		if (command.options.find((o) => o.name === key)?.type === 'number') {
			const n = Number(value);
			if (value === '' || !Number.isFinite(n)) return null;
			options.push([key, n]);
		} else options.push([key, value]);
	}
	return { bot: command.bot, name: command.name, options };
}

/** The `/name key:value ...` text of a command, which is also its fallback in the message. */
export const commandText = (c: CommandUse): string => ['/' + c.name, ...c.options.map(([k, v]) => `${k}:${v}`)].join(' ');
