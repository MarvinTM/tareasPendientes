import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync, rmSync } from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';
import { validateCameraConfig, loadCameraConfig, resolveCredentials } from '../src/camera/config.js';

const env = {
  CAMERA_USER: 'shared', CAMERA_PASSWORD: 'p1',
  CAMERA_JARDIN_USER: 'jardin', CAMERA_JARDIN_PASSWORD: 'p2',
};
const real = { id: 'jardin', ip: '192.168.1.130', driver: 'onvif' };

test('a real camera gets defaults and the shared credentials', () => {
  const { cameras } = validateCameraConfig({ cameras: [real] }, env);
  assert.deepEqual(cameras[0], {
    id: 'jardin', ip: '192.168.1.130', rtspPort: 554, onvifPort: 2020, stepSize: 0.05, driver: 'onvif',
    streams: { hd: 'stream1', sd: 'stream2' },
    credentials: { user: 'shared', password: 'p1' }, testPattern: false,
  });
});

test('a credentials prefix picks its own pair', () => {
  const { cameras } = validateCameraConfig({ cameras: [{ ...real, credentials: 'CAMERA_JARDIN' }] }, env);
  assert.deepEqual(cameras[0].credentials, { user: 'jardin', password: 'p2' });
});

test('a fake camera on the test pattern needs neither address nor credentials', () => {
  const { cameras, error } = validateCameraConfig({ cameras: [{ id: 'x', driver: 'fake', testPattern: true }] }, {});
  assert.equal(error, undefined);
  assert.equal(cameras[0].credentials, null);
});

test('resolveCredentials needs both halves', () => {
  assert.equal(resolveCredentials('CAMERA', { CAMERA_USER: 'u' }), null);
});

for (const [name, cameras, message] of [
  ['not an array', undefined, '"cameras" must be an array'],
  ['bad id', [{ ...real, id: 'Jardín' }], '"id"'],
  ['duplicate id', [real, real], 'cameras[1] ("jardin"): duplicate id'],
  ['unknown driver', [{ ...real, driver: 'magic' }], '"driver" must be one of'],
  ['no address', [{ id: 'a', driver: 'fake' }], '"ip" is required unless'],
  ['real driver on the test pattern without address', [{ id: 'a', driver: 'tapo', testPattern: true }], 'required by the tapo driver'],
  ['bad port', [{ ...real, rtspPort: 70000 }], '"rtspPort"'],
  ['bad ONVIF port', [{ ...real, onvifPort: 0 }], '"onvifPort"'],
  ['bad step size', [{ ...real, stepSize: 2 }], '"stepSize"'],
  ['bad stream', [{ ...real, streams: { hd: '' } }], '"streams.hd"'],
  ['bad prefix', [{ ...real, credentials: 'lower' }], '"credentials" must be'],
  ['missing credentials', [{ ...real, credentials: 'CAMERA_OTHER' }], 'CAMERA_OTHER_USER and CAMERA_OTHER_PASSWORD'],
]) {
  test(`rejects: ${name}`, () => {
    const { error } = validateCameraConfig(cameras === undefined ? {} : { cameras }, env);
    assert.ok(error?.includes(message), `${error} should include ${message}`);
  });
}

test('loadCameraConfig: missing file is off without error', () => {
  assert.deepEqual(loadCameraConfig({ path: '/nonexistent/cameras.json', env }),
    { enabled: false, cameras: [], error: null });
});

test('loadCameraConfig: invalid JSON and invalid entries are off with an error', () => {
  const dir = mkdtempSync(join(tmpdir(), 'cameras-'));
  try {
    const path = join(dir, 'cameras.json');
    writeFileSync(path, '{ nope');
    assert.match(loadCameraConfig({ path, env }).error, /invalid JSON/);
    writeFileSync(path, JSON.stringify({ cameras: [{ id: 'a' }] }));
    const r = loadCameraConfig({ path, env });
    assert.equal(r.enabled, false);
    assert.match(r.error, /cameras\[0\] \("a"\)/);
    writeFileSync(path, JSON.stringify({ cameras: [real] }));
    assert.equal(loadCameraConfig({ path, env }).enabled, true);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
