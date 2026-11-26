// Camera command handler, called from the Shelly forwarder's command loop for
// commands with type "camera". Actions are dispatched in Phase A3 of
// docs/plans/tapo-camera.md.
//
// initCameras() never throws: a missing or malformed cameras.json turns the
// camera feature off and leaves the Shelly forwarder running.

import { loadCameraConfig } from './config.js';

let state = { enabled: false, cameras: [] };

export function initCameras(options) {
  try {
    const cfg = loadCameraConfig(options);
    state = { enabled: cfg.enabled, cameras: cfg.cameras };
    if (cfg.error) {
      console.error(`Cameras off: ${cfg.error}`);
    } else if (!cfg.enabled) {
      console.log('Cameras off: no cameras.json');
    } else {
      console.log(`Cameras: ${cfg.cameras.length} configured (${cfg.cameras.map(c => `${c.id}/${c.driver}`).join(', ')})`);
    }
  } catch (err) {
    state = { enabled: false, cameras: [] };
    console.error('Cameras off: unexpected error loading the configuration:', err.message);
  }
  return state;
}

export async function handleCameraCommand(_cmd) {
  if (!state.enabled) return { ok: false, error: 'cameras not configured' };
  return { ok: false, error: 'camera commands not implemented yet' };
}
