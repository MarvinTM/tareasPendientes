import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createCameraService } from '../src/camera/commands.js';

const fakeCam = { id: 'jardin', driver: 'fake', testPattern: true };
const realCam = { id: 'patio', driver: 'onvif', ip: '1.2.3.4' };

function service(extra = {}) {
  const answers = [];
  const s = createCameraService([fakeCam, realCam], {
    requestAnswer: async (id, quality, sdp) => {
      answers.push({ id, quality, sdp });
      return 'v=0 answer';
    },
    ...extra,
  });
  return { s, answers };
}
const cmd = (action, rest = {}) => ({ type: 'camera', action, cameraId: 'jardin', ...rest });

test('webrtc returns the go2rtc answer for the chosen quality', async () => {
  const { s, answers } = service();
  const r = await s.handle(cmd('webrtc', { quality: 'hd', sdp: 'v=0 offer' }));
  assert.deepEqual(r, { ok: true, data: { sdp: 'v=0 answer' } });
  assert.deepEqual(answers, [{ id: 'jardin', quality: 'hd', sdp: 'v=0 offer' }]);
});

test('webrtc validates quality and offer', async () => {
  const { s } = service();
  assert.equal((await s.handle(cmd('webrtc', { quality: '4k', sdp: 'v=0' }))).data.code, 'invalid');
  assert.equal((await s.handle(cmd('webrtc', { quality: 'sd', sdp: 'hello' }))).data.code, 'invalid');
});

test('webrtc reports a go2rtc failure', async () => {
  const { s } = service({ requestAnswer: async () => { throw new Error('go2rtc unreachable: x'); } });
  assert.deepEqual(await s.handle(cmd('webrtc', { quality: 'sd', sdp: 'v=0' })),
    { ok: false, error: 'go2rtc unreachable: x' });
});

test('unknown camera and unknown action', async () => {
  const { s } = service();
  assert.equal((await s.handle(cmd('step', { cameraId: 'nope', direction: 'up' }))).data.code, 'not_found');
  assert.equal((await s.handle(cmd('dance'))).data.code, 'invalid');
  assert.equal((await s.handle(cmd('__proto__'))).data.code, 'invalid');
});

test('a camera without a driver still streams but cannot move', async () => {
  const { s } = service();
  const patio = { cameraId: 'patio' };
  assert.equal((await s.handle(cmd('webrtc', { ...patio, quality: 'sd', sdp: 'v=0' }))).ok, true);
  assert.equal((await s.handle(cmd('step', { ...patio, direction: 'up' }))).data.code, 'unsupported');
});

test('step', async () => {
  const { s } = service();
  assert.deepEqual(await s.handle(cmd('step', { direction: 'left' })), { ok: true });
  assert.equal((await s.handle(cmd('step', { direction: 'nowhere' }))).data.code, 'invalid');
});

test('saved positions: save, list, goto, delete, with name rules', async () => {
  const { s } = service();
  const saved = await s.handle(cmd('presets.save', { name: '  Puerta  ' }));
  assert.equal(saved.ok, true);
  assert.equal(saved.data.preset.name, 'Puerta');
  const id = saved.data.preset.id;

  assert.equal((await s.handle(cmd('presets.save', { name: 'puerta' }))).data.code, 'conflict');
  assert.equal((await s.handle(cmd('presets.save', { name: '   ' }))).data.code, 'invalid');
  assert.equal((await s.handle(cmd('presets.save', { name: 'x'.repeat(31) }))).data.code, 'invalid');

  assert.deepEqual((await s.handle(cmd('presets.list'))).data.presets, [{ id, name: 'Puerta' }]);
  assert.deepEqual(await s.handle(cmd('presets.goto', { presetId: id })), { ok: true, data: { preset: { id, name: 'Puerta' } } });
  assert.equal((await s.handle(cmd('presets.goto', { presetId: '99' }))).data.code, 'not_found');
  assert.deepEqual(await s.handle(cmd('presets.delete', { presetId: id })), { ok: true, data: { preset: { id, name: 'Puerta' } } });
  assert.equal((await s.handle(cmd('presets.delete', { presetId: id }))).data.code, 'not_found');
});

test('saving beyond the driver\'s position limit is a conflict', async () => {
  const saved = [];
  const s = createCameraService([fakeCam], {
    createDriver: () => ({
      maxPresets: 2,
      capabilities: () => ({ ptz: true, presets: true }),
      listPresets: async () => saved,
      savePreset: async name => { const p = { id: String(saved.length + 1), name }; saved.push(p); return p; },
    }),
  });
  assert.equal((await s.handle(cmd('presets.save', { name: 'a' }))).ok, true);
  assert.equal((await s.handle(cmd('presets.save', { name: 'b' }))).ok, true);
  const third = await s.handle(cmd('presets.save', { name: 'c' }));
  assert.equal(third.data.code, 'conflict');
  assert.match(third.error, /at most 2/);
});

test('a driver that throws on creation leaves the camera without a driver', async () => {
  const orig = console.error;
  console.error = () => {};
  try {
    const s = createCameraService([fakeCam], { createDriver: () => { throw new Error('boom'); } });
    assert.equal((await s.handle(cmd('step', { direction: 'up' }))).data.code, 'unsupported');
  } finally {
    console.error = orig;
  }
});

test('a driver error becomes a failed result', async () => {
  const s = createCameraService([fakeCam], {
    createDriver: () => ({
      capabilities: () => ({ ptz: true, presets: true }),
      step: async () => { throw new Error('camera said no'); },
    }),
  });
  assert.deepEqual(await s.handle(cmd('step', { direction: 'up' })), { ok: false, error: 'camera said no' });
});
