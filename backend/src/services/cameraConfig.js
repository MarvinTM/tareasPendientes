// Cameras the app shows, from backend/config/cameras.json.
//
// This file holds only what the UI needs (id, name, room, showOnHome). How to
// reach each camera, and its credentials, live only on the Raspberry Pi
// (localComponent/cameras.json); the two are joined by id.
//
// A missing file means the camera feature is off. A malformed one is logged
// with the offending entry and also turns the feature off; nothing else in
// the backend depends on it.

import { readFileSync, existsSync } from 'fs';
import { resolve, dirname } from 'path';
import { fileURLToPath } from 'url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const DEFAULT_PATH = resolve(__dirname, '../../config/cameras.json');

// Camera ids become go2rtc stream names and URL segments.
export const CAMERA_ID_PATTERN = /^[a-z0-9][a-z0-9_-]{0,39}$/;

let cached = null;

function describeEntry(entry, index) {
  return `cameras[${index}]${entry && typeof entry.id === 'string' ? ` ("${entry.id}")` : ''}`;
}

// Returns { cameras } on success or { error } naming the first bad entry.
export function validateCameraConfig(config) {
  if (!config || typeof config !== 'object' || !Array.isArray(config.cameras)) {
    return { error: '"cameras" must be an array' };
  }
  const seen = new Set();
  const cameras = [];
  for (const [i, entry] of config.cameras.entries()) {
    const where = describeEntry(entry, i);
    if (!entry || typeof entry !== 'object') return { error: `${where}: must be an object` };
    if (typeof entry.id !== 'string' || !CAMERA_ID_PATTERN.test(entry.id)) {
      return { error: `${where}: "id" must be lowercase letters, digits, "-" or "_"` };
    }
    if (seen.has(entry.id)) return { error: `${where}: duplicate id` };
    seen.add(entry.id);
    if (typeof entry.name !== 'string' || entry.name.trim() === '') {
      return { error: `${where}: "name" is required` };
    }
    if (entry.room !== undefined && typeof entry.room !== 'string') {
      return { error: `${where}: "room" must be a string` };
    }
    if (entry.showOnHome !== undefined && typeof entry.showOnHome !== 'boolean') {
      return { error: `${where}: "showOnHome" must be true or false` };
    }
    cameras.push({
      id: entry.id,
      name: entry.name.trim(),
      room: entry.room ?? null,
      showOnHome: entry.showOnHome === true,
    });
  }
  return { cameras };
}

// Returns { cameras, error }. `error` is null when the file is fine or absent.
export function loadCameraConfig(path = process.env.CAMERA_CONFIG || DEFAULT_PATH) {
  if (cached) return cached;

  if (!existsSync(path)) {
    cached = { cameras: [], error: null };
    return cached;
  }

  let parsed;
  try {
    parsed = JSON.parse(readFileSync(path, 'utf-8'));
  } catch (err) {
    cached = { cameras: [], error: `invalid JSON: ${err.message}` };
  }
  if (!cached) {
    const result = validateCameraConfig(parsed);
    cached = result.error ? { cameras: [], error: result.error } : { cameras: result.cameras, error: null };
  }
  if (cached.error) {
    console.error(`Camera config ${path}: ${cached.error}. Cameras are off.`);
  }
  return cached;
}

export function getCameras() {
  return loadCameraConfig().cameras;
}

export function getCamera(id) {
  return getCameras().find(c => c.id === id) ?? null;
}

export function _resetCameraConfig() {
  cached = null;
}
