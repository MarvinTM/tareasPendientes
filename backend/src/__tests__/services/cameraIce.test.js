import { describe, it, expect } from '@jest/globals';
import { createHmac } from 'crypto';
import { buildIceServers, relayConfigured, turnCredential } from '../../services/cameraIce.js';

describe('cameraIce', () => {
  it('defaults to Google STUN only', () => {
    expect(buildIceServers({ env: {}, userId: 'u1' })).toEqual([{ urls: ['stun:stun.l.google.com:19302'] }]);
    expect(relayConfigured({})).toBe(false);
  });

  it('an empty STUN setting disables STUN', () => {
    expect(buildIceServers({ env: { CAMERA_STUN_URLS: '' }, userId: 'u1' })).toEqual([]);
  });

  it('needs both URLs and secret for a relay', () => {
    expect(relayConfigured({ CAMERA_TURN_URLS: 'turn:x:3478' })).toBe(false);
    expect(relayConfigured({ CAMERA_TURN_SECRET: 's' })).toBe(false);
  });

  it('adds a TURN entry with coturn shared-secret credentials valid one hour', () => {
    const now = Date.UTC(2026, 10, 26, 10, 0, 0);
    const env = {
      CAMERA_STUN_URLS: 'stun:a:3478, stun:b:3478',
      CAMERA_TURN_URLS: 'turn:relay.example:3478?transport=udp,turns:relay.example:5349',
      CAMERA_TURN_SECRET: 'sekrit',
    };
    const servers = buildIceServers({ env, userId: 'usr-1', now });
    const expiry = now / 1000 + 3600;
    expect(servers).toEqual([
      { urls: ['stun:a:3478', 'stun:b:3478'] },
      {
        urls: ['turn:relay.example:3478?transport=udp', 'turns:relay.example:5349'],
        username: `${expiry}:usr-1`,
        credential: createHmac('sha1', 'sekrit').update(`${expiry}:usr-1`).digest('base64'),
      },
    ]);
  });

  it('turnCredential is deterministic for a given time', () => {
    expect(turnCredential('s', 'u', 0)).toEqual(turnCredential('s', 'u', 0));
  });
});
