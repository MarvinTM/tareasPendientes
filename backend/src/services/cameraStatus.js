// Latest camera state reported by the Pi (POST /api/ingestion/camera), kept
// in memory only: there is no history to keep. A camera with no report for
// CAMERA_STATUS_MAX_AGE_MS is shown as offline.

const MAX_AGE_MS = Number(process.env.CAMERA_STATUS_MAX_AGE_MS) || 90000;
const NO_CAPABILITIES = { ptz: false, presets: false, hd: false, audio: false };

const store = new Map();
let lastReport = null; // { at, ids: Set }

function capabilitiesFrom(raw) {
  const c = raw && typeof raw === 'object' ? raw : {};
  return {
    ptz: c.ptz === true,
    presets: c.presets === true,
    hd: c.hd === true,
    audio: c.audio === true,
  };
}

// entries: [{ cameraId, online, capabilities }]; entries without a string
// cameraId are ignored. Returns the ids stored.
export function updateCameraStatus(entries, now = Date.now()) {
  const ids = new Set();
  for (const entry of entries) {
    if (!entry || typeof entry.cameraId !== 'string') continue;
    store.set(entry.cameraId, {
      online: entry.online === true,
      capabilities: capabilitiesFrom(entry.capabilities),
      updatedAt: now,
    });
    ids.add(entry.cameraId);
  }
  lastReport = { at: now, ids };
  return [...ids];
}

// { online, capabilities, reported } for one camera. `reported` is false when
// the Pi's latest (fresh) report did not include it: the camera is declared
// in the backend's cameras.json but not in the Pi's.
export function getCameraStatus(cameraId, now = Date.now()) {
  const fresh = lastReport && now - lastReport.at < MAX_AGE_MS;
  const entry = store.get(cameraId);
  const reported = fresh ? lastReport.ids.has(cameraId) : null;
  if (!entry || now - entry.updatedAt >= MAX_AGE_MS) {
    return { online: false, capabilities: { ...NO_CAPABILITIES }, reported };
  }
  return { online: entry.online, capabilities: { ...entry.capabilities }, reported };
}

// Ids in the Pi's latest fresh report, for spotting cameras it knows about
// that the backend's cameras.json does not list.
export function getReportedIds(now = Date.now()) {
  if (!lastReport || now - lastReport.at >= MAX_AGE_MS) return [];
  return [...lastReport.ids];
}

export function _reset() {
  store.clear();
  lastReport = null;
}
