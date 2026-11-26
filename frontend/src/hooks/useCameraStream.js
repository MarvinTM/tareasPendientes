// One WebRTC viewing session of a camera (docs/plans/tapo-camera.md, 3.7),
// with the browser's own RTCPeerConnection: receive-only video and audio, a
// single offer/answer through the backend, then a direct connection to the Pi.
//
// The first successful handshake of the hook's lifetime (one page visit) is
// logged as a view; later ones (quality change, retry, resume) are sent with
// reconnect: true and are not.
import { useCallback, useEffect, useRef, useState } from 'react';
import { getIceServers, startStream, cameraErrorMessage, PI_UNREACHABLE } from '../services/cameras';

export const GATHER_TIMEOUT_MS = 2000;
export const CONNECT_TIMEOUT_MS = 10000;
export const HOME_ONLY_MESSAGE = 'No se pudo conectar. La cámara solo está disponible desde la wifi de casa.';
export const CONNECT_FAILED_MESSAGE = 'No se pudo conectar';
export const CONNECTION_LOST_MESSAGE = 'Se perdió la conexión con la cámara';

function waitForGathering(pc, timeoutMs) {
  if (pc.iceGatheringState === 'complete') return Promise.resolve();
  return new Promise(resolve => {
    const done = () => {
      clearTimeout(timer);
      pc.removeEventListener('icegatheringstatechange', check);
      resolve();
    };
    const check = () => { if (pc.iceGatheringState === 'complete') done(); };
    const timer = setTimeout(done, timeoutMs);
    pc.addEventListener('icegatheringstatechange', check);
  });
}

// Whether the connection in use goes through the TURN relay (viewing away
// from home), from the selected candidate pair in the connection's stats.
export async function isRelayed(pc) {
  try {
    const stats = await pc.getStats();
    let pair = null;
    stats.forEach(r => {
      if (r.type === 'transport' && r.selectedCandidatePairId) pair = stats.get(r.selectedCandidatePairId) ?? pair;
    });
    if (!pair) {
      stats.forEach(r => {
        if (!pair && r.type === 'candidate-pair' && r.state === 'succeeded' && (r.nominated || r.selected)) pair = r;
      });
    }
    if (!pair) return false;
    const local = stats.get(pair.localCandidateId);
    const remote = stats.get(pair.remoteCandidateId);
    return local?.candidateType === 'relay' || remote?.candidateType === 'relay';
  } catch {
    return false;
  }
}

// status: idle | connecting | playing | failed | stopped
export function useCameraStream(cameraId, { quality, relay = false } = {}) {
  const [state, setStateRaw] = useState({ status: 'idle', error: null, stream: null, stopReason: null, relayed: false });
  const statusRef = useRef('idle');
  const setState = useCallback((next) => {
    statusRef.current = next.status;
    setStateRaw(next);
  }, []);
  const pcRef = useRef(null);
  const sessionRef = useRef(0);
  const watchdogRef = useRef(null);
  const viewedRef = useRef(false);
  const qualityRef = useRef(quality);
  const relayRef = useRef(relay);
  relayRef.current = relay;

  const close = useCallback(() => {
    sessionRef.current += 1;
    clearTimeout(watchdogRef.current);
    watchdogRef.current = null;
    if (pcRef.current) {
      pcRef.current.ontrack = null;
      pcRef.current.onconnectionstatechange = null;
      pcRef.current.oniceconnectionstatechange = null;
      pcRef.current.close();
      pcRef.current = null;
    }
  }, []);

  const start = useCallback(async () => {
    close();
    const session = sessionRef.current;
    const stale = () => session !== sessionRef.current;
    const fail = (error) => {
      if (stale()) return;
      close();
      setState({ status: 'failed', error, stream: null, stopReason: null, relayed: false });
    };
    setState({ status: 'connecting', error: null, stream: null, stopReason: null, relayed: false });

    try {
      const iceServers = await getIceServers();
      if (stale()) return;
      const pc = new RTCPeerConnection({ iceServers });
      pcRef.current = pc;
      const stream = new MediaStream();
      let playing = false;

      pc.addTransceiver('video', { direction: 'recvonly' });
      pc.addTransceiver('audio', { direction: 'recvonly' });
      pc.ontrack = (event) => stream.addTrack(event.track);

      const onState = () => {
        if (stale()) return;
        const s = pc.connectionState ?? pc.iceConnectionState;
        const ice = pc.iceConnectionState;
        if (!playing && (s === 'connected' || ice === 'connected' || ice === 'completed')) {
          playing = true;
          clearTimeout(watchdogRef.current);
          setState({ status: 'playing', error: null, stream, stopReason: null, relayed: false });
          isRelayed(pc).then(relayed => {
            if (relayed && !stale()) setState({ status: 'playing', error: null, stream, stopReason: null, relayed: true });
          });
        } else if (s === 'failed' || ice === 'failed') {
          fail(playing ? CONNECTION_LOST_MESSAGE : (relayRef.current ? CONNECT_FAILED_MESSAGE : HOME_ONLY_MESSAGE));
        }
      };
      pc.onconnectionstatechange = onState;
      pc.oniceconnectionstatechange = onState;

      await pc.setLocalDescription(await pc.createOffer());
      await waitForGathering(pc, GATHER_TIMEOUT_MS);
      if (stale()) return;

      const answer = await startStream(cameraId, {
        sdp: pc.localDescription.sdp,
        quality: qualityRef.current,
        reconnect: viewedRef.current,
      });
      if (stale()) return;
      viewedRef.current = true;
      await pc.setRemoteDescription({ type: 'answer', sdp: answer });
      if (stale()) return;

      watchdogRef.current = setTimeout(() => {
        fail(relayRef.current ? CONNECT_FAILED_MESSAGE : HOME_ONLY_MESSAGE);
      }, CONNECT_TIMEOUT_MS);
      onState();
    } catch (err) {
      if (err?.response?.status === 503) fail(PI_UNREACHABLE);
      else if (err?.response) fail(cameraErrorMessage(err, 'No se pudo iniciar la vista'));
      else fail(`No se pudo iniciar la vista: ${err?.message ?? err}`);
    }
  }, [cameraId, close, setState]);

  const stop = useCallback((reason = 'user') => {
    close();
    setState({ status: 'stopped', error: null, stream: null, stopReason: reason, relayed: false });
  }, [close, setState]);

  // A quality change during a session reopens it at the new quality.
  useEffect(() => {
    if (qualityRef.current === quality) return;
    qualityRef.current = quality;
    if (statusRef.current === 'connecting' || statusRef.current === 'playing') start();
  }, [quality, start]);

  useEffect(() => close, [close]);

  return { ...state, start, stop };
}
