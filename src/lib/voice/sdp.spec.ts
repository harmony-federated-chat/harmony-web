// SPDX-FileCopyrightText: 2026 Harmony contributors
// SPDX-License-Identifier: Apache-2.0 OR MIT

import { describe, expect, it } from 'vitest';
import { dropExtensions } from './sdp';

const sdp = [
	'v=0',
	'm=video 9 UDP/TLS/RTP/SAVPF 96',
	'a=mid:2',
	'a=extmap:11 urn:ietf:params:rtp-hdrext:sdes:repaired-rtp-stream-id',
	'a=extmap:12 https://aomediacodec.github.io/av1-rtp-spec/#dependency-descriptor-rtp-header-extension',
	'a=extmap:11 http://www.webrtc.org/experiments/rtp-hdrext/video-layers-allocation00',
	'a=sendonly',
	''
].join('\r\n');

describe('dropExtensions', () => {
	it('removes the extensions the host does not use, which collide with the ids of its offer', () => {
		const out = dropExtensions(sdp);
		expect(out).not.toContain('video-layers-allocation');
		expect(out).not.toContain('dependency-descriptor');
		expect(out).toContain('a=extmap:11 urn:ietf:params:rtp-hdrext:sdes:repaired-rtp-stream-id');
		expect(out.endsWith('\r\n')).toBe(true);
		expect(out.split('\r\n').length).toBe(sdp.split('\r\n').length - 2);
	});
	it('leaves an SDP without them as it is', () => {
		expect(dropExtensions('v=0\r\na=mid:0\r\n')).toBe('v=0\r\na=mid:0\r\n');
	});
});
