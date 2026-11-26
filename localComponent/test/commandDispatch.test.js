import { test } from 'node:test';
import assert from 'node:assert/strict';
import { dispatchCommand, commandTag } from '../src/commandDispatch.js';

const handlers = {
  runShelly: async cmd => ({ ok: true, via: 'shelly', action: cmd.action }),
  runCamera: async cmd => ({ ok: true, via: 'camera', action: cmd.action }),
};

test('a command without type goes to the Shelly handler', async () => {
  const r = await dispatchCommand({ shellyId: 'a', channel: 0, action: 'on' }, handlers);
  assert.equal(r.via, 'shelly');
});

test('type "shelly" goes to the Shelly handler', async () => {
  const r = await dispatchCommand({ type: 'shelly', action: 'off' }, handlers);
  assert.equal(r.via, 'shelly');
});

test('type "camera" goes to the camera handler', async () => {
  const r = await dispatchCommand({ type: 'camera', action: 'step' }, handlers);
  assert.equal(r.via, 'camera');
});

test('an unknown type is refused', async () => {
  const r = await dispatchCommand({ type: 'toaster', action: 'on' }, handlers);
  assert.deepEqual(r, { ok: false, error: 'unknown command type' });
});

test('a throwing handler becomes a failed result', async () => {
  const r = await dispatchCommand({ type: 'camera', action: 'step' }, {
    ...handlers,
    runCamera: async () => { throw new Error('boom'); },
  });
  assert.deepEqual(r, { ok: false, error: 'boom' });
});

test('log tags', () => {
  assert.equal(commandTag({ shellyId: 'a', channel: 1, action: 'on' }), 'on a:1');
  assert.equal(commandTag({ type: 'camera', action: 'step', cameraId: 'jardin' }), 'camera step jardin');
});
