<!--
SPDX-FileCopyrightText: 2026 Harmony contributors
SPDX-License-Identifier: Apache-2.0 OR MIT
-->
<!-- What is still on its way: a quiet mark, no words. -->
<div class="waiting" role="status" aria-label="Loading"><span></span><span></span><span></span></div>

<style>
	.waiting {
		display: flex;
		justify-content: center;
		gap: 6px;
		margin: auto;
		padding: 16px;
	}
	span {
		width: 6px;
		height: 6px;
		border-radius: 50%;
		background: var(--text-muted);
		opacity: 0.4;
		animation: pulse 1.2s ease-in-out infinite;
	}
	span:nth-child(2) {
		animation-delay: 0.2s;
	}
	span:nth-child(3) {
		animation-delay: 0.4s;
	}
	@keyframes pulse {
		50% {
			opacity: 1;
		}
	}
	@media (prefers-reduced-motion: reduce) {
		span {
			animation: none;
		}
	}
</style>
