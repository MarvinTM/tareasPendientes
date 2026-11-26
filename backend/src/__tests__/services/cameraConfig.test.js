import { jest, describe, it, expect, beforeEach, afterEach } from '@jest/globals';
import { mkdtempSync, writeFileSync, rmSync } from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';
import {
  validateCameraConfig,
  loadCameraConfig,
  _resetCameraConfig,
} from '../../services/cameraConfig.js';

describe('cameraConfig', () => {
  let dir;
  let errorSpy;

  beforeEach(() => {
    _resetCameraConfig();
    dir = mkdtempSync(join(tmpdir(), 'cameras-'));
    errorSpy = jest.spyOn(console, 'error').mockImplementation(() => {});
  });

  afterEach(() => {
    rmSync(dir, { recursive: true, force: true });
    errorSpy.mockRestore();
    _resetCameraConfig();
  });

  it('normalises a valid entry', () => {
    expect(validateCameraConfig({ cameras: [{ id: 'jardin', name: ' Jardín ' }] })).toEqual({
      cameras: [{ id: 'jardin', name: 'Jardín', room: null, showOnHome: false }],
    });
  });

  it.each([
    [{}, '"cameras" must be an array'],
    [{ cameras: [null] }, 'cameras[0]: must be an object'],
    [{ cameras: [{ id: 'Jardín', name: 'x' }] }, 'cameras[0] ("Jardín"): "id"'],
    [{ cameras: [{ id: 'a', name: 'x' }, { id: 'a', name: 'y' }] }, 'cameras[1] ("a"): duplicate id'],
    [{ cameras: [{ id: 'a' }] }, 'cameras[0] ("a"): "name" is required'],
    [{ cameras: [{ id: 'a', name: 'x', room: 3 }] }, '"room" must be a string'],
    [{ cameras: [{ id: 'a', name: 'x', showOnHome: 'yes' }] }, '"showOnHome" must be true or false'],
  ])('rejects %j', (config, message) => {
    expect(validateCameraConfig(config).error).toContain(message);
  });

  it('treats a missing file as cameras off, without an error', () => {
    expect(loadCameraConfig(join(dir, 'none.json'))).toEqual({ cameras: [], error: null });
    expect(errorSpy).not.toHaveBeenCalled();
  });

  it('reports invalid JSON and turns cameras off', () => {
    const path = join(dir, 'cameras.json');
    writeFileSync(path, '{ nope');
    const result = loadCameraConfig(path);
    expect(result.cameras).toEqual([]);
    expect(result.error).toMatch(/^invalid JSON/);
    expect(errorSpy).toHaveBeenCalled();
  });

  it('reports the offending entry and turns cameras off', () => {
    const path = join(dir, 'cameras.json');
    writeFileSync(path, JSON.stringify({ cameras: [{ id: 'ok', name: 'Ok' }, { id: 'bad' }] }));
    const result = loadCameraConfig(path);
    expect(result.cameras).toEqual([]);
    expect(result.error).toContain('cameras[1] ("bad")');
    expect(errorSpy.mock.calls[0][0]).toContain('cameras[1] ("bad")');
  });

  it('loads a valid file', () => {
    const path = join(dir, 'cameras.json');
    writeFileSync(path, JSON.stringify({ cameras: [{ id: 'jardin', name: 'Jardín', showOnHome: true }] }));
    expect(loadCameraConfig(path).cameras).toHaveLength(1);
  });
});
