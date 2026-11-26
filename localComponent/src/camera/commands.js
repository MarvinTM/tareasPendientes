// Camera command handler, called from the Shelly forwarder's command loop for
// commands with type "camera" (actions in docs/plans/tapo-camera.md, 3.2).
//
// initCameras() never throws: a missing or malformed cameras.json turns the
// camera feature off and leaves the Shelly forwarder running.

import { loadCameraConfig } from './config.js';
import { createDriver as defaultCreateDriver, capabilitiesOf, NO_DRIVER_ERROR } from './drivers/index.js';
import { requestWebrtcAnswer } from './go2rtc.js';

export const QUALITIES = ['sd', 'hd'];
export const DIRECTIONS = ['up', 'down', 'left', 'right'];
export const PRESET_NAME_MAX = 30;
const MAX_SDP_LENGTH = 64 * 1024;

const fail = (error, code) => (code ? { ok: false, error, data: { code } } : { ok: false, error });

// Builds the handler for a set of validated cameras. Each camera gets its
// driver once; a driver that cannot be created leaves that camera without
// rotation and positions but still streamable.
export function createCameraService(cameras, {
  createDriver = defaultCreateDriver,
  requestAnswer = requestWebrtcAnswer,
} = {}) {
  const entries = new Map();
  for (const camera of cameras) {
    let driver = null;
    try {
      driver = createDriver(camera);
    } catch (err) {
      console.error(`Camera ${camera.id}: driver ${camera.driver} failed to start: ${err.message}`);
    }
    entries.set(camera.id, { camera, driver });
  }

  const actions = {
    async webrtc({ camera }, cmd) {
      if (!QUALITIES.includes(cmd.quality)) return fail('quality must be sd or hd', 'invalid');
      if (typeof cmd.sdp !== 'string' || !cmd.sdp.startsWith('v=') || cmd.sdp.length > MAX_SDP_LENGTH) {
        return fail('sdp must be an SDP offer', 'invalid');
      }
      const sdp = await requestAnswer(camera.id, cmd.quality, cmd.sdp);
      return { ok: true, data: { sdp } };
    },
    async step({ driver }, cmd) {
      if (!DIRECTIONS.includes(cmd.direction)) return fail('unknown direction', 'invalid');
      if (!capabilitiesOf(driver).ptz) return fail('camera cannot rotate', 'unsupported');
      await driver.step(cmd.direction);
      return { ok: true };
    },
    async 'presets.list'({ driver }) {
      if (!capabilitiesOf(driver).presets) return fail('camera has no saved positions', 'unsupported');
      return { ok: true, data: { presets: await driver.listPresets() } };
    },
    async 'presets.goto'({ driver }, cmd) {
      if (!capabilitiesOf(driver).presets) return fail('camera has no saved positions', 'unsupported');
      const preset = (await driver.listPresets()).find(p => p.id === cmd.presetId);
      if (!preset) return fail('unknown position', 'not_found');
      await driver.gotoPreset(cmd.presetId);
      return { ok: true, data: { preset } };
    },
    async 'presets.save'({ driver }, cmd) {
      if (!capabilitiesOf(driver).presets) return fail('camera has no saved positions', 'unsupported');
      const name = typeof cmd.name === 'string' ? cmd.name.trim() : '';
      if (name.length < 1 || name.length > PRESET_NAME_MAX) {
        return fail(`name must be 1-${PRESET_NAME_MAX} characters`, 'invalid');
      }
      const presets = await driver.listPresets();
      if (presets.some(p => p.name.toLocaleLowerCase('es') === name.toLocaleLowerCase('es'))) {
        return fail('a position with that name exists', 'conflict');
      }
      if (Number.isFinite(driver.maxPresets) && presets.length >= driver.maxPresets) {
        return fail(`the camera holds at most ${driver.maxPresets} positions`, 'conflict');
      }
      return { ok: true, data: { preset: await driver.savePreset(name) } };
    },
    async 'presets.delete'({ driver }, cmd) {
      if (!capabilitiesOf(driver).presets) return fail('camera has no saved positions', 'unsupported');
      const preset = (await driver.listPresets()).find(p => p.id === cmd.presetId);
      if (!preset) return fail('unknown position', 'not_found');
      await driver.deletePreset(cmd.presetId);
      return { ok: true, data: { preset } };
    },
  };

  return {
    cameras: () => [...entries.values()],
    async handle(cmd) {
      const entry = entries.get(cmd.cameraId);
      if (!entry) return fail(`unknown camera ${cmd.cameraId}`, 'not_found');
      const action = Object.hasOwn(actions, cmd.action) ? actions[cmd.action] : null;
      if (!action) return fail(`unknown camera action ${cmd.action}`, 'invalid');
      if (cmd.action !== 'webrtc' && !entry.driver) return fail(NO_DRIVER_ERROR, 'unsupported');
      try {
        return await action(entry, cmd);
      } catch (err) {
        return fail(err.message);
      }
    },
  };
}

let service = null;

export function initCameras(options) {
  service = null;
  try {
    const cfg = loadCameraConfig(options);
    if (cfg.error) {
      console.error(`Cameras off: ${cfg.error}`);
    } else if (!cfg.enabled) {
      console.log('Cameras off: no cameras.json');
    } else {
      service = createCameraService(cfg.cameras, options?.serviceOptions);
      console.log(`Cameras: ${cfg.cameras.length} configured (${cfg.cameras.map(c => `${c.id}/${c.driver}`).join(', ')})`);
    }
  } catch (err) {
    service = null;
    console.error('Cameras off: unexpected error loading the configuration:', err.message);
  }
  return service;
}

export function getCameraService() {
  return service;
}

export async function handleCameraCommand(cmd) {
  if (!service) return { ok: false, error: 'cameras not configured' };
  return service.handle(cmd);
}
