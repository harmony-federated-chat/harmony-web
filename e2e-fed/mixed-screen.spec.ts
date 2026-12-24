// SPDX-FileCopyrightText: 2026 Harmony contributors
// SPDX-License-Identifier: Apache-2.0 OR MIT

// Screen shares between a desktop user of b and a web user of a (V1n), in Firefox (and Chromium).
// The desktop side is the test `bob_on_b_shares_his_screen_with_a_web_user_of_a` of
// harmony-desktop, run at the same time by its scripts/desktop-fed-smoke.sh
// (FED_SMOKE_MIXED_WEB=screen) with MIXED_DIR shared.
// 1. Each round we write `share-<n>`; bob shares (a 1920x1080 picture whose bar moves every frame,
//    a 1000 Hz tone as its sound) and writes `screen-on-<n>` with the time; we measure the picture
//    and the sound, write `seen-<n>`, and bob stops (`screen-off-<n>`).
// 2. After `shares-done` we share a screen (the same bars, noise in the middle like a playing
//    video); bob checks every picture he decodes and writes `bob-watched`; then `web-done`.
import { expect, type Page } from '@playwright/test';
import { test } from '../e2e/csp';
import { writeFileSync, existsSync, readFileSync } from 'node:fs';
import { call, community, connected, room } from './helpers';

const dir = process.env.MIXED_DIR;
const rounds = Number(process.env.MIXED_ROUNDS ?? 5);
const seconds = Number(process.env.MIXED_SECONDS ?? 30);

const screen = (page: Page) => page.getByRole('figure').filter({ hasText: '(screen)' }).locator('video');

/** Starts watching the screen tile's video: every presented frame's time and the bar's position. */
async function watch(page: Page) {
	await page.evaluate(() => {
		const w = window as unknown as { __watch: { at: number[]; bar: number[]; meta: number[][]; samples: unknown[] } };
		w.__watch = { at: [], bar: [], meta: [], samples: [] };
		// Diagnostics: the screen's receive stats and the SFrame counters every 50 ms for 6 s.
		const hv = (window as unknown as { __harmonyVoice: { stats(): Promise<Record<string, number>>; pc(): RTCPeerConnection | null } }).__harmonyVoice;
		const t0 = performance.now();
		let last = '';
		const sample = async () => {
			if (performance.now() - t0 > 6000) return;
			const pc = hv.pc();
			const row: Record<string, number | string> = {};
			if (pc)
				(await pc.getStats()).forEach((x) => {
					if (x.type === 'inbound-rtp' && x.kind === 'video')
						for (const k of ['ssrc', 'mid', 'packetsReceived', 'framesReceived', 'framesDecoded', 'keyFramesDecoded', 'framesDropped', 'pliCount', 'nackCount', 'packetsLost', 'jitterBufferDelay', 'jitterBufferEmittedCount']) if (x[k] !== undefined) row[`${k}`] = x[k];
				});
			const sf = await hv.stats();
			for (const k of ['decrypted', 'dropped', 'noKey', 'futureEpoch', 'mismatch', 'other']) if (sf[k] !== undefined) row[`sf.${k}`] = sf[k];
			const key = JSON.stringify(row);
			if (key !== last) w.__watch.samples.push({ t: Math.round(performance.now() - t0), ...row });
			last = key;
			setTimeout(sample, 50);
		};
		void sample();
		const canvas = document.createElement('canvas');
		canvas.width = 480;
		canvas.height = 1;
		const g = canvas.getContext('2d', { willReadFrequently: true })!;
		const each = () => {
			const v = [...document.querySelectorAll('figure video')].find((e) => e.closest('figure')?.textContent?.includes('(screen)')) as HTMLVideoElement | undefined;
			if (!v) return void setTimeout(each, 20);
			v.requestVideoFrameCallback((_now, m) => {
				w.__watch.at.push(performance.now());
				const md = m as unknown as { presentedFrames: number; mediaTime: number; rtpTimestamp?: number; receiveTime?: number };
				w.__watch.meta.push([Math.round(performance.now() - t0), md.presentedFrames, Math.round(md.mediaTime * 1000), md.rtpTimestamp ?? -1, md.receiveTime === undefined ? -1 : Math.round(md.receiveTime - t0)]);
				// The moving block is in the bottom eighth: its left edge, in source pixels.
				let bar = -1;
				if (v.videoWidth > 0) {
					g.drawImage(v, 0, Math.floor(v.videoHeight * 0.95), v.videoWidth, 1, 0, 0, 480, 1);
					const px = g.getImageData(0, 0, 480, 1).data;
					for (let x = 0; x < 480; x++) {
						const luma = 0.299 * px[x * 4] + 0.587 * px[x * 4 + 1] + 0.114 * px[x * 4 + 2];
						const expected = 16 + 29 * Math.floor((x * 8) / 480);
						if (luma > expected + 12 && luma > 200) {
							bar = Math.round((x * v.videoWidth) / 480);
							break;
						}
					}
				}
				w.__watch.bar.push(bar);
				each();
			});
		};
		each();
	});
}

const KEEP = ['packetsReceived', 'packetsLost', 'framesDecoded', 'framesDropped', 'framesReceived', 'keyFramesDecoded', 'freezeCount', 'totalFreezesDuration', 'pliCount', 'firCount', 'nackCount', 'jitterBufferDelay', 'jitterBufferEmittedCount', 'frameWidth', 'frameHeight', 'framesPerSecond', 'totalAudioEnergy', 'audioLevel', 'jitter', 'bytesReceived', 'rid', 'framesEncoded', 'keyFramesEncoded', 'framesSent', 'bytesSent', 'packetsSent', 'qualityLimitationReason', 'targetBitrate', 'retransmittedPacketsSent'];

/** The RTP stats per track (`rtc.tracks` names the received ones), and what the page plays. */
async function rtp(page: Page) {
	return page.evaluate(async (keep) => {
		const hv = (window as unknown as { __harmonyVoice: { tracks(): { mid: string; track: string }[]; pc(): RTCPeerConnection | null } }).__harmonyVoice;
		const pc = hv.pc()!;
		const mids = new Map(hv.tracks().map((t) => [t.mid, t.track]));
		const out: Record<string, Record<string, number | string>> = {};
		(await pc.getStats()).forEach((s) => {
			if (s.type !== 'inbound-rtp' && s.type !== 'outbound-rtp') return;
			const name = `${s.type === 'inbound-rtp' ? 'in' : 'out'}:${mids.get(s.mid ?? '') ?? `${s.kind}/${s.mid ?? '?'}`}${s.rid ? `/${s.rid}` : ''}:${s.ssrc}`;
			const kept: Record<string, number | string> = {};
			for (const k of keep) if (s[k] !== undefined) kept[k] = s[k];
			out[name] = kept;
		});
		// The audio elements the app plays remote audio with: which tracks each one carries.
		const elements = [...document.querySelectorAll('audio')].map((a) => {
			const st = a.srcObject as MediaStream | null;
			const kinds = (st ? st.getAudioTracks() : []).map((t) => {
				const tr = pc.getTransceivers().find((x) => x.receiver.track.id === t.id);
				return tr?.mid ? (mids.get(tr.mid) ?? '?') : '?';
			});
			return { paused: a.paused, muted: a.muted, kinds };
		});
		return { stats: out, elements };
	}, KEEP);
}

/** The loudest level (dB) of `freq` Hz in what the page's audio elements play, over `ms`. */
async function played(page: Page, freq: number, ms: number) {
	// -300: the audio context did not start; -400: the measurement itself hung.
	const hung = new Promise<number>((r) => setTimeout(() => r(-400), ms + 10_000));
	return Promise.race([hung, measure(page, freq, ms)]);
}

function measure(page: Page, freq: number, ms: number) {
	return page.evaluate(
		async ({ freq, ms }) => {
			const ctx = new AudioContext();
			// Firefox may leave resume() pending (no user gesture): never wait for it longer than 1 s.
			await Promise.race([ctx.resume(), new Promise((r) => setTimeout(r, 1000))]);
			if (ctx.state !== 'running') {
				await new Promise((r) => setTimeout(r, ms));
				return -300;
			}
			const analyser = ctx.createAnalyser();
			analyser.fftSize = 8192;
			for (const a of document.querySelectorAll('audio')) {
				const el = a as HTMLAudioElement & { captureStream?(): MediaStream; mozCaptureStream?(): MediaStream };
				const s = el.mozCaptureStream ? el.mozCaptureStream() : el.captureStream?.();
				if (s && s.getAudioTracks().length > 0) ctx.createMediaStreamSource(s).connect(analyser);
			}
			const bins = new Float32Array(analyser.frequencyBinCount);
			let best = -200;
			const end = performance.now() + ms;
			while (performance.now() < end) {
				await new Promise((r) => setTimeout(r, 100));
				analyser.getFloatFrequencyData(bins);
				const bin = Math.round((freq * analyser.fftSize) / ctx.sampleRate);
				best = Math.max(best, bins[bin], bins[bin - 1], bins[bin + 1]);
			}
			void ctx.close();
			return best;
		},
		{ freq, ms }
	);
}

async function file(name: string, timeout: number) {
	await expect.poll(() => existsSync(`${dir}/${name}`), { timeout }).toBe(true);
	return readFileSync(`${dir}/${name}`, 'utf8').trim();
}

test('screen shares between a desktop user of b and a web user of a', async ({ browser, browserName }) => {
	test.skip(!dir, 'run by the desktop federation smoke (MIXED_DIR, FED_SMOKE_MIXED_WEB=screen)');
	test.setTimeout(600_000 + rounds * (seconds + 60) * 1000);
	const { k, joinK, invite } = await community(browser, 'axel');
	await joinK.click();
	await connected(k.page, 'axel (web, a)');
	writeFileSync(`${dir}/invite`, invite);
	await file('bob-in', 300_000);
	await expect(room(k.page, 'lounge').getByTestId('voice-member')).toHaveCount(2);
	const results = [];
	for (let n = 0; n < rounds; n++) {
		await watch(k.page);
		writeFileSync(`${dir}/share-${n}`, '1');
		const on = Number(await file(`screen-on-${n}`, 60_000));
		// The first picture: how long after the share started (the host clock is shared).
		let first = -1;
		await expect
			.poll(
				async () => {
					const at = await k.page.evaluate(() => {
						const w = (window as unknown as { __watch: { at: number[] } }).__watch;
						return w.at.length > 0 ? performance.timeOrigin + w.at[0] : null;
					});
					if (at !== null) first = at - on;
					return at !== null;
				},
				{ timeout: 20_000 }
			)
			.toBe(true)
			.catch(() => {});
		const start = await k.page.evaluate(() => performance.now());
		const audioDb = await played(k.page, 1000, seconds * 1000);
		const after = await rtp(k.page);
		const watched = await k.page.evaluate((start) => {
			const w = (window as unknown as { __watch: { at: number[]; bar: number[]; meta: number[][]; samples: unknown[] } }).__watch;
			const at = w.at.filter((t) => t >= start);
			const bar = w.bar.slice(w.at.length - at.length);
			let maxGap = 0;
			let gaps = 0;
			for (let i = 1; i < at.length; i++) {
				const gap = at[i] - at[i - 1];
				maxGap = Math.max(maxGap, gap);
				if (gap > 250) gaps++;
			}
			// The bar moves 4 px a frame: a step of more than 4 frames is a jump.
			let jumps = 0;
			const off = w.at.length - at.length;
			const where: unknown[] = [];
			for (let i = 1; i < bar.length; i++)
				if (bar[i] >= 0 && bar[i - 1] >= 0 && bar[i] - bar[i - 1] > 16) {
					jumps++;
					// [t, presentedFrames, mediaTime ms, rtpTimestamp, receiveTime] around the jump.
					where.push({ i, bars: bar.slice(Math.max(0, i - 3), i + 3), meta: w.meta.slice(off + Math.max(0, i - 3), off + i + 3) });
				}
			const diag = { firstFrames: w.meta.slice(0, 12), firstBars: w.bar.slice(0, 12), where, samples: w.samples };
			return { frames: at.length, maxGap: Math.round(maxGap), gaps, jumps, bars: bar.filter((b) => b >= 0).length, diag };
		}, start);
		const r = { round: n, firstMs: Math.round(first), ...watched, audioDb: Math.round(audioDb), after };
		console.log(`[mixed-screen ${browserName}] ${JSON.stringify(r)}`);
		writeFileSync(`${dir}/result-${browserName}-${n}.json`, JSON.stringify(r));
		results.push(r);
		writeFileSync(`${dir}/seen-${n}`, '1');
		await file(`screen-off-${n}`, 60_000);
		await expect(screen(k.page)).toHaveCount(0);
	}
	writeFileSync(`${dir}/shares-done`, '1');

	// The other way: our screen (a canvas: the bars bob checks, noise in the middle, 30 fps) and
	// its sound, a 440 Hz tone (an oscillator, or the fake microphone where no audio context runs).
	// The microphone is muted: self mute silences only the microphone, the screen's sound goes on (§2.2).
	await k.page.evaluate(() => {
		const tone = async () => {
			const ctx = new AudioContext();
			await Promise.race([ctx.resume(), new Promise((r) => setTimeout(r, 1000))]);
			if (ctx.state !== 'running') return (await navigator.mediaDevices.getUserMedia({ audio: true })).getAudioTracks()[0];
			const osc = ctx.createOscillator();
			osc.frequency.value = 440;
			const out = ctx.createMediaStreamDestination();
			osc.connect(out);
			osc.start();
			return out.stream.getAudioTracks()[0];
		};
		navigator.mediaDevices.getDisplayMedia = async () => {
			const canvas = document.createElement('canvas');
			canvas.width = 1280;
			canvas.height = 720;
			const g = canvas.getContext('2d')!;
			let n = 0;
			const draw = () => {
				for (let b = 0; b < 8; b++) {
					const l = 16 + 29 * b;
					g.fillStyle = `rgb(${l},${l},${l})`;
					g.fillRect(b * 160, 0, 160, 720);
				}
				for (let i = 0; i < 400; i++) {
					g.fillStyle = `hsl(${Math.random() * 360} 70% ${20 + Math.random() * 60}%)`;
					g.fillRect(320 + Math.random() * 600, Math.random() * 700, 4 + Math.random() * 30, 4 + Math.random() * 30);
				}
				g.fillStyle = '#fff';
				g.fillRect((n++ * 8) % 1280, 640, 160, 80);
			};
			draw();
			setInterval(draw, 33);
			const stream = canvas.captureStream(30);
			stream.addTrack(await tone());
			return stream;
		};
	});
	await call(k.page).getByRole('button', { name: 'Mute', exact: true }).click();
	await expect(call(k.page).getByRole('button', { name: 'Unmute', exact: true })).toBeVisible();
	await call(k.page).getByRole('button', { name: 'Share your screen' }).click();
	writeFileSync(`${dir}/web-share-on`, '1');
	const bob = JSON.parse(await file('bob-watched', seconds * 1000 + 120_000)) as Record<string, unknown>;
	const sent = await rtp(k.page);
	console.log(`[mixed-screen ${browserName}] web to desktop: bob ${JSON.stringify(bob)} web ${JSON.stringify(sent.stats)}`);
	writeFileSync(`${dir}/result-${browserName}-to-desktop.json`, JSON.stringify({ bob, web: sent.stats }));
	writeFileSync(`${dir}/web-done`, '1');
	await call(k.page).getByRole('button', { name: 'Leave call' }).click();
	for (const r of results) {
		expect.soft(r.firstMs, `round ${r.round}: the first picture`).toBeGreaterThanOrEqual(0);
		expect.soft(r.firstMs, `round ${r.round}: the first picture`).toBeLessThan(1000);
		expect.soft(r.frames, `round ${r.round}: frames shown`).toBeGreaterThan(seconds * 25);
		expect.soft(r.maxGap, `round ${r.round}: the longest stall`).toBeLessThan(250);
		expect.soft(r.jumps, `round ${r.round}: jumps forward`).toBe(0);
		// Without an audio device (headless Firefox in the container) no audio context runs (-300):
		// then the screen's sound must at least arrive and be decoded, in an element of its own.
		if (r.audioDb === -300) {
			const energy = Number(Object.entries(r.after.stats).find(([k]) => k.startsWith('in:screen_audio:'))?.[1]?.totalAudioEnergy ?? 0);
			expect.soft(energy, `round ${r.round}: the screen's sound is decoded`).toBeGreaterThan(0.01);
			expect.soft(r.after.elements.some((e) => !e.paused && e.kinds[0] === 'screen_audio'), `round ${r.round}: the screen's sound plays`).toBe(true);
		} else expect.soft(r.audioDb, `round ${r.round}: the screen's 1000 Hz tone is played`).toBeGreaterThan(-60);
		for (const el of r.after.elements) expect.soft(el.kinds, `round ${r.round}: one track per audio element`).toHaveLength(1);
	}
});
