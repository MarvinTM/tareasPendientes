// How the Pi reaches each camera, from localComponent/cameras.json, with
// credentials resolved from the environment (localComponent/.env).
//
// Never throws: a camera problem must not stop the Shelly forwarder that loads
// this module. A missing file turns the feature off quietly; a malformed one
// turns it off with an error naming the offending entry.

import { readFileSync, existsSync } from 'fs';

export const CAMERA_ID_PATTERN = /^[a-z0-9][a-z0-9_-]{0,39}$/;
export const DRIVERS = ['fake', 'onvif', 'tapo'];
const PREFIX_PATTERN = /^[A-Z][A-Z0-9_]*$/;
const DEFAULT_STREAMS = { hd: 'stream1', sd: 'stream2' };

export const DEFAULT_CONFIG_PATH = './cameras.json';

function where(entry, index) {
  return `cameras[${index}]${entry && typeof entry.id === 'string' ? ` ("${entry.id}")` : ''}`;
}

function nonEmptyString(v) {
  return typeof v === 'string' && v.trim() !== '' && !/\s/.test(v);
}

// { user, password } from <PREFIX>_USER / <PREFIX>_PASSWORD, falling back to
// CAMERA_USER / CAMERA_PASSWORD when the entry names no prefix. Null if unset.
export function resolveCredentials(prefix, env) {
  const p = prefix || 'CAMERA';
  const user = env[`${p}_USER`];
  const password = env[`${p}_PASSWORD`];
  if (!user || !password) return null;
  return { user, password };
}

// Returns { cameras } or { error } naming the first bad entry.
export function validateCameraConfig(config, env = {}) {
  if (!config || typeof config !== 'object' || !Array.isArray(config.cameras)) {
    return { error: '"cameras" must be an array' };
  }
  const seen = new Set();
  const cameras = [];
  for (const [i, entry] of config.cameras.entries()) {
    const at = where(entry, i);
    if (!entry || typeof entry !== 'object') return { error: `${at}: must be an object` };
    if (typeof entry.id !== 'string' || !CAMERA_ID_PATTERN.test(entry.id)) {
      return { error: `${at}: "id" must be lowercase letters, digits, "-" or "_"` };
    }
    if (seen.has(entry.id)) return { error: `${at}: duplicate id` };
    seen.add(entry.id);

    if (!DRIVERS.includes(entry.driver)) {
      return { error: `${at}: "driver" must be one of ${DRIVERS.join(', ')}` };
    }
    if (entry.testPattern !== undefined && typeof entry.testPattern !== 'boolean') {
      return { error: `${at}: "testPattern" must be true or false` };
    }
    const testPattern = entry.testPattern === true;

    if (entry.ip !== undefined && !nonEmptyString(entry.ip)) {
      return { error: `${at}: "ip" must be an address` };
    }
    if (!testPattern && entry.ip === undefined) {
      return { error: `${at}: "ip" is required unless "testPattern" is true` };
    }
    if (entry.driver !== 'fake' && entry.ip === undefined) {
      return { error: `${at}: "ip" is required by the ${entry.driver} driver` };
    }

    const rtspPort = entry.rtspPort ?? 554;
    if (!Number.isInteger(rtspPort) || rtspPort < 1 || rtspPort > 65535) {
      return { error: `${at}: "rtspPort" must be a port number` };
    }

    if (entry.streams !== undefined && (typeof entry.streams !== 'object' || entry.streams === null)) {
      return { error: `${at}: "streams" must be an object` };
    }
    const streams = { ...DEFAULT_STREAMS, ...(entry.streams || {}) };
    for (const q of ['hd', 'sd']) {
      if (!nonEmptyString(streams[q])) return { error: `${at}: "streams.${q}" must be a path` };
    }

    if (entry.credentials !== undefined
      && (typeof entry.credentials !== 'string' || !PREFIX_PATTERN.test(entry.credentials))) {
      return { error: `${at}: "credentials" must be an environment prefix such as CAMERA_JARDIN` };
    }
    const credentials = resolveCredentials(entry.credentials, env);
    const needsCredentials = !testPattern || entry.driver !== 'fake';
    if (needsCredentials && !credentials) {
      const p = entry.credentials || 'CAMERA';
      return { error: `${at}: ${p}_USER and ${p}_PASSWORD must be set in .env` };
    }

    const onvifPort = entry.onvifPort ?? 2020;
    if (!Number.isInteger(onvifPort) || onvifPort < 1 || onvifPort > 65535) {
      return { error: `${at}: "onvifPort" must be a port number` };
    }
    const stepSize = entry.stepSize ?? 0.05;
    if (typeof stepSize !== 'number' || !(stepSize > 0 && stepSize <= 1)) {
      return { error: `${at}: "stepSize" must be a number above 0 and at most 1` };
    }

    cameras.push({
      id: entry.id,
      ip: entry.ip ?? null,
      rtspPort,
      onvifPort,
      stepSize,
      driver: entry.driver,
      streams,
      credentials,
      testPattern,
    });
  }
  return { cameras };
}

// Returns { enabled, cameras, error }.
export function loadCameraConfig({
  path = process.env.CAMERA_CONFIG || DEFAULT_CONFIG_PATH,
  env = process.env,
} = {}) {
  if (!existsSync(path)) {
    return { enabled: false, cameras: [], error: null };
  }
  let parsed;
  try {
    parsed = JSON.parse(readFileSync(path, 'utf-8'));
  } catch (err) {
    return { enabled: false, cameras: [], error: `${path}: invalid JSON: ${err.message}` };
  }
  const result = validateCameraConfig(parsed, env);
  if (result.error) return { enabled: false, cameras: [], error: `${path}: ${result.error}` };
  return { enabled: true, cameras: result.cameras, error: null };
}
