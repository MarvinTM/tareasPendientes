import { describe, it, expect, beforeEach } from '@jest/globals';
import { updateCameraStatus, getCameraStatus, getReportedIds, _reset } from '../../services/cameraStatus.js';

describe('cameraStatus', () => {
  beforeEach(() => _reset());

  it('is offline and unknown before any report', () => {
    expect(getCameraStatus('jardin')).toEqual({
      online: false, capabilities: { ptz: false, presets: false, hd: false, audio: false }, reported: null,
    });
    expect(getReportedIds()).toEqual([]);
  });

  it('marks a camera missing from a fresh report as not reported', () => {
    updateCameraStatus([{ cameraId: 'patio', online: true }], 1000);
    expect(getCameraStatus('jardin', 2000).reported).toBe(false);
    expect(getCameraStatus('patio', 2000).reported).toBe(true);
    expect(getReportedIds(2000)).toEqual(['patio']);
  });

  it('only accepts strict booleans for state and capabilities', () => {
    updateCameraStatus([{ cameraId: 'a', online: 'yes', capabilities: { ptz: 1, hd: true } }], 0);
    expect(getCameraStatus('a', 0)).toEqual({
      online: false, capabilities: { ptz: false, presets: false, hd: true, audio: false }, reported: true,
    });
  });
});
