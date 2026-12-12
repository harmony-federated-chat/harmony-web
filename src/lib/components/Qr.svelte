<!--
SPDX-FileCopyrightText: 2026 Harmony contributors
SPDX-License-Identifier: Apache-2.0 OR MIT
-->
<script lang="ts">
	import type { QrModules } from '../backend/types';

	/** A QR code as an SVG (dark modules on white, with the quiet zone scanners need). */
	let { qr, label = 'QR code', size = 210 }: { qr: QrModules; label?: string; size?: number } = $props();
	const quiet = 4;
	const path = $derived(
		qr.modules
			.flatMap((dark, i) => (dark ? [`M${(i % qr.size) + quiet} ${Math.floor(i / qr.size) + quiet}h1v1h-1z`] : []))
			.join('')
	);
</script>

<svg
	role="img"
	aria-label={label}
	width={size}
	height={size}
	viewBox="0 0 {qr.size + quiet * 2} {qr.size + quiet * 2}"
	shape-rendering="crispEdges"
>
	<rect width="100%" height="100%" fill="#fff" />
	<path d={path} fill="#000" />
</svg>
