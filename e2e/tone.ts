// SPDX-FileCopyrightText: 2026 Harmony contributors
// SPDX-License-Identifier: Apache-2.0 OR MIT

import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';

/** Writes a WAV file of a steady tone (2 s, 48 kHz, mono, 16 bit) for Chromium's fake microphone
 * (`--use-file-for-fake-audio-capture`): its own fake device only beeps for 20 ms a second, too
 * short for the host's speaking detection (harmony-voice §2.6). The file loops. */
export function writeTone(path: string): string {
	const rate = 48_000;
	const n = rate * 2;
	const buf = Buffer.alloc(44 + n * 2);
	buf.write('RIFF', 0);
	buf.writeUInt32LE(36 + n * 2, 4);
	buf.write('WAVEfmt ', 8);
	buf.writeUInt32LE(16, 16);
	buf.writeUInt16LE(1, 20);
	buf.writeUInt16LE(1, 22);
	buf.writeUInt32LE(rate, 24);
	buf.writeUInt32LE(rate * 2, 28);
	buf.writeUInt16LE(2, 32);
	buf.writeUInt16LE(16, 34);
	buf.write('data', 36);
	buf.writeUInt32LE(n * 2, 40);
	for (let i = 0; i < n; i++) buf.writeInt16LE(Math.round(12_000 * Math.sin((2 * Math.PI * 440 * i) / rate)), 44 + i * 2);
	mkdirSync(dirname(path), { recursive: true });
	writeFileSync(path, buf);
	return path;
}
