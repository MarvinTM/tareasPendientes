// Camera API (docs/plans/tapo-camera.md, 3.4). Video never goes through the
// backend: only the WebRTC offer and answer do.
import api from './api';

export const listCameras = () => api.get('/cameras').then(r => r.data);
export const getIceServers = () => api.get('/cameras/ice').then(r => r.data.iceServers);
export const startStream = (id, { sdp, quality, reconnect }) =>
  api.post(`/cameras/${encodeURIComponent(id)}/webrtc`, { sdp, quality, reconnect }).then(r => r.data.sdp);
export const stepCamera = (id, direction) => api.post(`/cameras/${encodeURIComponent(id)}/step`, { direction });
export const listPresets = id => api.get(`/cameras/${encodeURIComponent(id)}/presets`).then(r => r.data.presets);
export const savePreset = (id, name) =>
  api.post(`/cameras/${encodeURIComponent(id)}/presets`, { name }).then(r => r.data.preset);
export const gotoPreset = (id, presetId) =>
  api.post(`/cameras/${encodeURIComponent(id)}/presets/${encodeURIComponent(presetId)}/goto`);
export const deletePreset = (id, presetId) =>
  api.delete(`/cameras/${encodeURIComponent(id)}/presets/${encodeURIComponent(presetId)}`);

export const PI_UNREACHABLE = 'El equipo de casa no responde';

// A readable message for a failed camera request.
export function cameraErrorMessage(err, fallback = 'Error de la cámara') {
  const status = err?.response?.status;
  if (status === 503) return PI_UNREACHABLE;
  const detail = err?.response?.data?.error;
  return detail ? `${fallback}: ${detail}` : fallback;
}
