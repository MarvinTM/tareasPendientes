// Cameras: list, live-view handshake, rotation and saved positions
// (docs/plans/tapo-camera.md, 3.4). Video never passes through here: the
// browser and the Pi exchange one WebRTC offer and answer over the local
// command channel, then connect directly. No address or camera credential is
// known to the backend.

import express from 'express';
import { authenticateToken } from '../middleware/auth.js';
import { getCameras, getCamera, loadCameraConfig } from '../services/cameraConfig.js';
import { getCameraStatus, getReportedIds } from '../services/cameraStatus.js';
import { buildIceServers, relayConfigured } from '../services/cameraIce.js';
import { isLocalControlAvailable, sendLocalCommand } from '../services/localCommands.js';
import { logActivity, ACTIONS } from '../services/activityLog.js';

const router = express.Router();

const QUALITIES = ['sd', 'hd'];
const DIRECTIONS = ['up', 'down', 'left', 'right'];
const PRESET_NAME_MAX = 30;
const MAX_SDP_LENGTH = 64 * 1024;
const MOVE_LOG_INTERVAL_MS = 60000;
const handshakeTimeoutMs = () => Number(process.env.CAMERA_COMMAND_TIMEOUT_MS) || 15000;

// Pi failure codes → HTTP statuses. Anything else the Pi reports is a 502.
const CODE_STATUS = { invalid: 400, unsupported: 400, not_found: 404, conflict: 409 };

const stepsInFlight = new Set();
const lastMoveLog = new Map(); // `${userId}:${cameraId}` → ms

function log(req, action, camera, details = null) {
  logActivity(req.user.id, action, camera.id, camera.name, details)
    .catch(err => console.error('Failed to log camera activity:', err));
}

function withCamera(req, res, next) {
  const camera = getCamera(req.params.id);
  if (!camera) return res.status(404).json({ error: 'Camera not found' });
  req.camera = camera;
  next();
}

// Sends a camera command and answers the request on failure. Returns the
// result `data` on success, or undefined once a response has been sent.
async function runCamera(res, camera, action, payload = {}, options) {
  if (!isLocalControlAvailable()) {
    res.status(503).json({ error: 'local component unavailable' });
    return undefined;
  }
  const result = await sendLocalCommand({ type: 'camera', action, cameraId: camera.id, ...payload }, options);
  if (!result.delivered) {
    res.status(503).json({ error: 'local component unavailable' });
    return undefined;
  }
  if (!result.ok) {
    const status = CODE_STATUS[result.data?.code] ?? 502;
    res.status(status).json({ error: result.error || 'camera command failed' });
    return undefined;
  }
  return result.data ?? {};
}

router.get('/', authenticateToken, (req, res) => {
  const { error } = loadCameraConfig();
  const cameras = getCameras();
  const listed = new Set(cameras.map(c => c.id));
  res.json({
    cameras: cameras.map(c => {
      const status = getCameraStatus(c.id);
      return {
        ...c,
        online: status.online,
        capabilities: status.capabilities,
        // Declared here but not in the Pi's cameras.json.
        misconfigured: status.reported === false,
      };
    }),
    // Cameras the Pi reports that are not declared here.
    unlisted: getReportedIds().filter(id => !listed.has(id)),
    configError: error,
    localAvailable: isLocalControlAvailable(),
    relay: relayConfigured(),
  });
});

router.get('/ice', authenticateToken, (req, res) => {
  res.json({ iceServers: buildIceServers({ userId: req.user.id }) });
});

router.post('/:id/webrtc', authenticateToken, withCamera, async (req, res) => {
  const { sdp, quality, reconnect } = req.body ?? {};
  if (!QUALITIES.includes(quality)) return res.status(400).json({ error: 'quality must be sd or hd' });
  if (typeof sdp !== 'string' || !sdp.startsWith('v=') || sdp.length > MAX_SDP_LENGTH) {
    return res.status(400).json({ error: 'sdp must be an SDP offer' });
  }
  try {
    const data = await runCamera(res, req.camera, 'webrtc', { quality, sdp }, { resultTimeoutMs: handshakeTimeoutMs() });
    if (data === undefined) return;
    if (typeof data.sdp !== 'string') return res.status(502).json({ error: 'no answer from camera' });
    if (reconnect !== true) log(req, ACTIONS.CAMERA_VIEWED, req.camera, { quality });
    res.json({ sdp: data.sdp });
  } catch (err) {
    console.error(`Camera ${req.camera.id} webrtc error:`, err);
    res.status(500).json({ error: 'Failed to start the stream' });
  }
});

router.post('/:id/step', authenticateToken, withCamera, async (req, res) => {
  const { direction } = req.body ?? {};
  if (!DIRECTIONS.includes(direction)) return res.status(400).json({ error: 'unknown direction' });
  const camera = req.camera;
  // One step per camera at a time: a held arrow on a slow link must not queue
  // moves that keep running after release.
  if (stepsInFlight.has(camera.id)) return res.status(429).json({ error: 'camera is moving' });
  stepsInFlight.add(camera.id);
  try {
    const data = await runCamera(res, camera, 'step', { direction });
    if (data === undefined) return;
    const key = `${req.user.id}:${camera.id}`;
    const now = Date.now();
    if (now - (lastMoveLog.get(key) ?? 0) >= MOVE_LOG_INTERVAL_MS) {
      lastMoveLog.set(key, now);
      log(req, ACTIONS.CAMERA_MOVED, camera);
    }
    res.json({ ok: true });
  } catch (err) {
    console.error(`Camera ${camera.id} step error:`, err);
    res.status(500).json({ error: 'Failed to move the camera' });
  } finally {
    stepsInFlight.delete(camera.id);
  }
});

router.get('/:id/presets', authenticateToken, withCamera, async (req, res) => {
  try {
    const data = await runCamera(res, req.camera, 'presets.list');
    if (data === undefined) return;
    res.json({ presets: Array.isArray(data.presets) ? data.presets : [] });
  } catch (err) {
    console.error(`Camera ${req.camera.id} presets error:`, err);
    res.status(500).json({ error: 'Failed to list positions' });
  }
});

router.post('/:id/presets', authenticateToken, withCamera, async (req, res) => {
  const name = typeof req.body?.name === 'string' ? req.body.name.trim() : '';
  if (name.length < 1 || name.length > PRESET_NAME_MAX) {
    return res.status(400).json({ error: `name must be 1-${PRESET_NAME_MAX} characters` });
  }
  try {
    const data = await runCamera(res, req.camera, 'presets.save', { name });
    if (data === undefined) return;
    log(req, ACTIONS.CAMERA_PRESET_SAVED, req.camera, { preset: data.preset?.name ?? name });
    res.status(201).json({ preset: data.preset });
  } catch (err) {
    console.error(`Camera ${req.camera.id} preset save error:`, err);
    res.status(500).json({ error: 'Failed to save the position' });
  }
});

router.post('/:id/presets/:presetId/goto', authenticateToken, withCamera, async (req, res) => {
  try {
    const data = await runCamera(res, req.camera, 'presets.goto', { presetId: req.params.presetId });
    if (data === undefined) return;
    log(req, ACTIONS.CAMERA_PRESET_USED, req.camera, { presetId: req.params.presetId, preset: data.preset?.name ?? null });
    res.json({ ok: true });
  } catch (err) {
    console.error(`Camera ${req.camera.id} preset goto error:`, err);
    res.status(500).json({ error: 'Failed to move to the position' });
  }
});

router.delete('/:id/presets/:presetId', authenticateToken, withCamera, async (req, res) => {
  try {
    const data = await runCamera(res, req.camera, 'presets.delete', { presetId: req.params.presetId });
    if (data === undefined) return;
    log(req, ACTIONS.CAMERA_PRESET_DELETED, req.camera, { presetId: req.params.presetId, preset: data.preset?.name ?? null });
    res.json({ ok: true });
  } catch (err) {
    console.error(`Camera ${req.camera.id} preset delete error:`, err);
    res.status(500).json({ error: 'Failed to delete the position' });
  }
});

export function _resetCameraRoutes() {
  stepsInFlight.clear();
  lastMoveLog.clear();
}

export default router;
