// Reports every camera's state to the backend (docs/plans/tapo-camera.md, 3.3).
// "online" is a TCP connection to the RTSP port: it opens no video stream.
// Every failure is caught and logged; nothing here may reach the Shelly loops.

import { Socket } from 'net';
import { capabilitiesOf } from './drivers/index.js';

export const STATUS_INTERVAL_MS = 30000;

export function probeTcp(host, port, timeoutMs = 2000) {
  return new Promise(resolve => {
    const socket = new Socket();
    const done = ok => {
      socket.destroy();
      resolve(ok);
    };
    socket.setTimeout(timeoutMs);
    socket.once('connect', () => done(true));
    socket.once('timeout', () => done(false));
    socket.once('error', () => done(false));
    socket.connect(port, host);
  });
}

export async function collectStatus(entries, { probe = probeTcp } = {}) {
  return Promise.all(entries.map(async ({ camera, driver }) => {
    const online = camera.testPattern ? true : await probe(camera.ip, camera.rtspPort);
    return {
      cameraId: camera.id,
      online,
      capabilities: {
        ...capabilitiesOf(driver),
        hd: true,
        // The generated test pattern carries no audio.
        audio: !camera.testPattern,
      },
    };
  }));
}

export async function reportStatus(service, { post, probe } = {}) {
  try {
    if (!service) return;
    const cameras = await collectStatus(service.cameras(), { probe });
    if (cameras.length === 0) return;
    await post({ timestamp: new Date().toISOString(), cameras });
    const up = cameras.filter(c => c.online).length;
    console.log(`Cameras: ${up}/${cameras.length} online`);
  } catch (err) {
    console.error('Camera status report failed:', err.message);
  }
}
