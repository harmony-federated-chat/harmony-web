// SPDX-FileCopyrightText: 2026 Harmony contributors
// SPDX-License-Identifier: Apache-2.0 OR MIT

// Syntax colouring of code blocks, like the desktop's mdview.rs (`syntect`, the Eighties theme). It
// is done by harmony-highlight-wasm, a WebAssembly module of its own (about 2 MB) that is fetched
// the first time a code block with a language is shown; until then, and whenever it is missing or
// fails, the code is plain. The module's output is data (text and a colour), drawn by the renderer
// as elements: never as markup.

/** One run of code. `c` is `#rrggbb`; without it the run has the text colour. */
export interface CodeSpan {
	t: string;
	c?: string;
	b: boolean;
	i: boolean;
}

/** The part of the module's package that is used. */
export interface HighlightModule {
	highlightCode(lang: string, code: string): string;
}

export const plainSpans = (code: string): CodeSpan[] => [{ t: code, b: false, i: false }];

/**
 * The spans in the JSON of `highlightCode`. Anything unusable, or spans whose text does not join to
 * `code`, gives plain code. Only a `#rrggbb` colour is kept.
 */
export function parseSpans(json: string, code: string): CodeSpan[] {
	let raw: unknown;
	try {
		raw = JSON.parse(json);
	} catch {
		return plainSpans(code);
	}
	if (!Array.isArray(raw)) return plainSpans(code);
	const out: CodeSpan[] = [];
	for (const r of raw) {
		if (typeof r !== 'object' || r === null || typeof (r as { t?: unknown }).t !== 'string') return plainSpans(code);
		const { t, c, b, i } = r as { t: string; c?: unknown; b?: unknown; i?: unknown };
		const span: CodeSpan = { t, b: b === true, i: i === true };
		if (typeof c === 'string' && /^#[0-9a-fA-F]{6}$/.test(c)) span.c = c;
		out.push(span);
	}
	return out.map((s) => s.t).join('') === code ? out : plainSpans(code);
}

/** The inline style of a span. */
export function spanStyle(s: CodeSpan): string {
	return [s.c && `color:${s.c}`, s.b && 'font-weight:bold', s.i && 'font-style:italic'].filter(Boolean).join(';');
}

/** A highlighter that gets its module from `load` on the first use. */
export function createHighlighter(load: () => Promise<HighlightModule>) {
	let loading: Promise<HighlightModule> | undefined;
	return {
		/** The spans of `code`; plain without a language, or when the module is not usable. */
		async spans(lang: string | undefined, code: string): Promise<CodeSpan[]> {
			if (!lang) return plainSpans(code);
			try {
				loading ??= load();
				const mod = await loading;
				return parseSpans(mod.highlightCode(lang, code), code);
			} catch {
				// A failed load is tried again with the next block.
				if (loading) loading = undefined;
				return plainSpans(code);
			}
		},
	};
}

/** The generated package (`make wasm-pkg`); empty when it was not built. */
const packages = import.meta.glob<HighlightModule & { default: () => Promise<unknown> }>('../wasm-highlight/harmony_highlight_wasm.js');

async function loadPackage(): Promise<HighlightModule> {
	const load = packages['../wasm-highlight/harmony_highlight_wasm.js'];
	if (!load) throw new Error('This build of the app has no code highlighter (harmony-highlight-wasm).');
	const mod = await load();
	await mod.default();
	return mod;
}

export const highlighter = createHighlighter(loadPackage);
