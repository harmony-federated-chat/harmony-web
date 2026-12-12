// SPDX-FileCopyrightText: 2026 Harmony contributors
// SPDX-License-Identifier: Apache-2.0 OR MIT

/** Content rules on sending and reading (desktop `real/moderation.rs`: `check_outgoing`, `flag_incoming`).
 * The matching is the core's (`blockingRule`, `flaggingRule`); this keeps the rules of a channel for a while. */

const TTL_MS = 60_000;

export interface RuleMatcher {
	blockingRule(rulesJson: string, text: string, roles: string[]): string | undefined;
	flaggingRule(rulesJson: string, text: string): string | undefined;
}

/** The error of a message a rule refuses; the app shows its text (the message is not sent). */
export class BlockedByRule extends Error {
	override name = 'BlockedByRule';
}

export const blockedMessage = (rule: string) => `Blocked by the community rule "${rule}". Change the message and send it again.`;

export class ContentGuard {
	private cache = new Map<string, { at: number; json: string | null }>();

	constructor(
		private mod: RuleMatcher,
		private fetchRules: (channel: string) => Promise<unknown | null>,
		private ttl = TTL_MS,
		private now = () => Date.now()
	) {}

	/** The rules of the channel as JSON, `null` when there are none or they cannot be read. */
	private async json(channel: string): Promise<string | null> {
		const known = this.cache.get(channel);
		if (known && this.now() - known.at < this.ttl) return known.json;
		let json: string | null;
		try {
			const rules = await this.fetchRules(channel);
			json = rules ? JSON.stringify(rules) : null;
		} catch {
			return null;
		}
		this.cache.set(channel, { at: this.now(), json });
		return json;
	}

	/** The name of the rule that refuses `text` from a sender with `roles`. */
	async blocking(channel: string, text: string, roles: string[]): Promise<string | null> {
		const json = await this.json(channel);
		return (json && this.mod.blockingRule(json, text, roles)) || null;
	}

	/** The name of the rule that files a report on `text`. */
	async flagging(channel: string, text: string): Promise<string | null> {
		const json = await this.json(channel);
		return (json && this.mod.flaggingRule(json, text)) || null;
	}

	/** After the rules were set here. */
	forget() {
		this.cache.clear();
	}
}
