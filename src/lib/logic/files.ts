// SPDX-FileCopyrightText: 2026 Harmony contributors
// SPDX-License-Identifier: Apache-2.0 OR MIT

/**
 * Attachments in view: which images to fetch for previews, what became of downloads, and the
 * limits of the chat spec (§7). The web side of the desktop's `files.rs`; pure state, the app
 * does the fetching.
 */

import type { Attachment, Id, Message } from '../backend/types';

/** Attachments per message (spec §7). */
export const MAX_ATTACHMENTS = 10;
/** The largest file a message can carry: `bytes` of the file itself, `megabytes` to name it. The
 * server that hosts the conversation says it (§6.3.1, `fileLimit` of the backend). */
export type FileLimit = { bytes: number; megabytes: number };
/** Of a server that says none: 25 MiB of ciphertext (spec §7). */
export const DEFAULT_FILE_LIMIT: FileLimit = { bytes: 26_208_000, megabytes: 25 };
/** When the server refuses a file for its size although the app let it through. */
export const REFUSED_AS_TOO_LARGE = 'That file is larger than this server takes.';
/** Larger images are not fetched for a preview, only on request. */
export const MAX_PREVIEW_BYTES = 8 * 1024 * 1024;
/** How many previews are fetched at the same time. */
export const MAX_PREVIEWS_AT_ONCE = 4;

export const isImage = (mime: string) => ['image/png', 'image/jpeg', 'image/gif', 'image/webp', 'image/bmp'].includes(mime);

/** Whether the server has it. One that is being sent has a made-up id and nothing to fetch by. */
export const uploaded = (a: Attachment) => !!a.id && !a.id.startsWith('tmp:');

/** The room a picture has in a message before it is there, so that nothing moves when it comes:
 * its size fitted in 384 by 288, or a fixed frame when the message does not say it. The sender
 * says the size: one that is not two whole numbers, or leaves less than a pixel either way, counts
 * as not said. */
export function previewFrame({ width, height }: { width?: number; height?: number }): { width: number; ratio: string } {
	const unsaid = { width: 384, ratio: '384 / 240' };
	const whole = (n: number | undefined): n is number => Number.isInteger(n) && n! > 0;
	if (!whole(width) || !whole(height)) return unsaid;
	const scale = Math.min(1, 384 / width, 288 / height);
	if (width * scale < 1 || height * scale < 1) return unsaid;
	// Rounded down: up would make the frame higher than 288.
	return { width: Math.floor(width * scale), ratio: `${width} / ${height}` };
}

/** Why one more file may not be attached to a message that has `attached` files and `uploading`
 * more on their way; `null` if it may. */
export function mayAttach(attached: number, uploading: number, size: number, limit: FileLimit): string | null {
	if (attached + uploading >= MAX_ATTACHMENTS) return `A message can have at most ${MAX_ATTACHMENTS} files.`;
	if (size > limit.bytes) return `That file is larger than ${limit.megabytes} MB, the most this server takes.`;
	return null;
}

export type Preview = { kind: 'loading' } | { kind: 'ready'; url: string } | { kind: 'failed'; error: string };
export type Save = { kind: 'saving' } | { kind: 'saved' } | { kind: 'failed'; error: string };

export class Files {
	private previews = new Map<Id, Preview>();
	private saves = new Map<Id, Save>();

	preview(id: Id): Preview | undefined {
		return this.previews.get(id);
	}

	save(id: Id): Save | undefined {
		return this.saves.get(id);
	}

	/** The images of `messages` that should be fetched now, marked as loading. At most
	 * `MAX_PREVIEWS_AT_ONCE` are in flight. */
	startPreviews(messages: Message[]): Attachment[] {
		let busy = [...this.previews.values()].filter((p) => p.kind === 'loading').length;
		const out: Attachment[] = [];
		// Newest first: that is what is in view.
		for (const m of [...messages].reverse()) {
			for (const a of [...m.attachments].reverse()) {
				if (busy >= MAX_PREVIEWS_AT_ONCE) return out;
				if (!uploaded(a) || !isImage(a.mime) || a.size > MAX_PREVIEW_BYTES || this.previews.has(a.id)) continue;
				this.previews.set(a.id, { kind: 'loading' });
				out.push(a);
				busy++;
			}
		}
		return out;
	}

	/** Fetches one image on request, whatever its size. Returns whether to fetch it. */
	startOne(a: Attachment): boolean {
		const p = this.previews.get(a.id);
		if (p?.kind === 'loading' || p?.kind === 'ready') return false;
		this.previews.set(a.id, { kind: 'loading' });
		return true;
	}

	previewDone(id: Id, result: { url: string } | { error: string }) {
		this.previews.set(id, 'url' in result ? { kind: 'ready', url: result.url } : { kind: 'failed', error: result.error });
	}

	/** Returns whether a download should start (not while one is running). */
	beginSave(id: Id): boolean {
		if (this.saves.get(id)?.kind === 'saving') return false;
		this.saves.set(id, { kind: 'saving' });
		return true;
	}

	saveDone(id: Id, result: { error?: string }) {
		this.saves.set(id, result.error === undefined ? { kind: 'saved' } : { kind: 'failed', error: result.error });
	}
}

/** A file name that is safe to save: no directories, no hidden or empty names. */
export function safeFileName(name: string): string {
	const base = name.split(/[/\\]/).pop() ?? name;
	// eslint-disable-next-line no-control-regex
	const cleaned = base.replace(/[\u0000-\u001f\u007f-\u009f]/g, '_').trim().replace(/^\.+/, '');
	return cleaned || 'file';
}
