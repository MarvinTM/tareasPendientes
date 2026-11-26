// A stand-in for the browser's RTCPeerConnection: records what the hook does
// and lets a test decide when (or whether) the connection comes up.
import { vi } from 'vitest';

export class FakePeerConnection {
  static instances = [];

  constructor(config) {
    this.config = config;
    this.transceivers = [];
    this.connectionState = 'new';
    this.iceConnectionState = 'new';
    this.iceGatheringState = 'complete';
    this.localDescription = null;
    this.remoteDescription = null;
    this.closed = false;
    FakePeerConnection.instances.push(this);
  }

  addTransceiver(kind, init) { this.transceivers.push({ kind, ...init }); }
  async createOffer() { return { type: 'offer', sdp: 'v=0\r\noffer' }; }
  async setLocalDescription(d) { this.localDescription = d; }
  async setRemoteDescription(d) { this.remoteDescription = d; }
  addEventListener() {}
  removeEventListener() {}
  close() { this.closed = true; this.connectionState = 'closed'; }

  connect() {
    this.connectionState = 'connected';
    this.onconnectionstatechange?.();
  }

  fail() {
    this.connectionState = 'failed';
    this.onconnectionstatechange?.();
  }
}

export function installFakeWebrtc() {
  FakePeerConnection.instances = [];
  globalThis.RTCPeerConnection = FakePeerConnection;
  globalThis.MediaStream = class { addTrack() {} };
  window.HTMLMediaElement.prototype.play = vi.fn(() => Promise.resolve());
  // jsdom type-checks srcObject against its own MediaStream; keep it plain.
  Object.defineProperty(window.HTMLMediaElement.prototype, 'srcObject', {
    configurable: true,
    get() { return this._srcObject ?? null; },
    set(v) { this._srcObject = v; },
  });
}

export const lastPc = () => FakePeerConnection.instances.at(-1);
