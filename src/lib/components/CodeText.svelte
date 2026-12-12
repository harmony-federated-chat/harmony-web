<!--
SPDX-FileCopyrightText: 2026 Harmony contributors
SPDX-License-Identifier: Apache-2.0 OR MIT
-->
<!-- The text of a code block: plain at first, coloured once the highlighter module (fetched on the
	first block with a language) is ready. The colours come as data and are set as styles on spans;
	no markup is ever built from them. -->
<script lang="ts">
	import { highlighter, plainSpans, spanStyle, type CodeSpan } from '../logic/highlight';

	let { lang, text }: { lang?: string | null; text: string } = $props();

	/** The spans of the code shown now, for the (lang, text) it was made for. */
	let done = $state.raw<{ lang?: string | null; text: string; spans: CodeSpan[] }>();
	const spans = $derived(done && done.lang === lang && done.text === text ? done.spans : plainSpans(text));

	$effect(() => {
		const l = lang;
		const t = text;
		if (!l) return;
		let live = true;
		void highlighter.spans(l, t).then((s) => {
			if (live) done = { lang: l, text: t, spans: s };
		});
		return () => (live = false);
	});
</script>

{#each spans as s}<span style={spanStyle(s) || undefined}>{s.t}</span>{/each}
