// ICE servers handed to the browser's RTCPeerConnection.
//
// STUN only by default: on the home Wi-Fi the browser reaches the Pi's LAN
// address directly. When a TURN relay is configured (Phase C), a TURN entry is
// added with short-lived credentials in coturn's shared-secret scheme
// (use-auth-secret): username "<expiry unix seconds>:<user id>", password the
// base64 HMAC-SHA1 of the username with the secret.

import { createHmac } from 'crypto';

const DEFAULT_STUN = 'stun:stun.l.google.com:19302';
export const TURN_CREDENTIAL_TTL_S = 3600;

function urlList(value) {
  return (value || '').split(',').map(s => s.trim()).filter(Boolean);
}

export function relayConfigured(env = process.env) {
  return urlList(env.CAMERA_TURN_URLS).length > 0 && Boolean(env.CAMERA_TURN_SECRET);
}

export function turnCredential(secret, userId, nowMs = Date.now()) {
  const expiry = Math.floor(nowMs / 1000) + TURN_CREDENTIAL_TTL_S;
  const username = `${expiry}:${userId}`;
  const credential = createHmac('sha1', secret).update(username).digest('base64');
  return { username, credential };
}

export function buildIceServers({ env = process.env, userId, now = Date.now() } = {}) {
  const iceServers = [];
  const stun = env.CAMERA_STUN_URLS === undefined ? [DEFAULT_STUN] : urlList(env.CAMERA_STUN_URLS);
  if (stun.length > 0) iceServers.push({ urls: stun });
  if (relayConfigured(env)) {
    iceServers.push({ urls: urlList(env.CAMERA_TURN_URLS), ...turnCredential(env.CAMERA_TURN_SECRET, userId, now) });
  }
  return iceServers;
}
