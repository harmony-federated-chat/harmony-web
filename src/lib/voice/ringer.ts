// SPDX-FileCopyrightText: 2026 Harmony contributors
// SPDX-License-Identifier: Apache-2.0 OR MIT

/** The sound of an incoming call: two short tones every two seconds, until stopped. A browser
 * only lets a page make sound after the user touched it once; until then the ring is silent and
 * the overlay is all there is. */
export class Ringer {
	private ctx?: AudioContext;
	private timer?: ReturnType<typeof setInterval>;

	start() {
		if (this.timer || typeof AudioContext === 'undefined') return;
		try {
			this.ctx = new AudioContext();
		} catch {
			return;
		}
		this.beep();
		this.timer = setInterval(() => this.beep(), 2000);
	}

	private beep() {
		const ctx = this.ctx;
		if (!ctx || ctx.state === 'closed') return;
		void ctx.resume().catch(() => {});
		for (const [at, freq] of [[0, 880], [0.25, 660]] as const) {
			const osc = ctx.createOscillator();
			const gain = ctx.createGain();
			osc.frequency.value = freq;
			gain.gain.setValueAtTime(0.0001, ctx.currentTime + at);
			gain.gain.exponentialRampToValueAtTime(0.15, ctx.currentTime + at + 0.02);
			gain.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + at + 0.22);
			osc.connect(gain).connect(ctx.destination);
			osc.start(ctx.currentTime + at);
			osc.stop(ctx.currentTime + at + 0.25);
		}
	}

	stop() {
		if (this.timer) clearInterval(this.timer);
		this.timer = undefined;
		void this.ctx?.close().catch(() => {});
		this.ctx = undefined;
	}
}
