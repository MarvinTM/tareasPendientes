import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'net';
import { createCameraService } from '../src/camera/commands.js';
import { collectStatus, reportStatus, probeTcp } from '../src/camera/status.js';

const cams = [
  { id: 'jardin', driver: 'fake', testPattern: true },
  { id: 'patio', driver: 'onvif', ip: '10.0.0.9', rtspPort: 554, testPattern: false },
];

test('status: test pattern is online without probing; real cameras are probed', async () => {
  const s = createCameraService(cams);
  const probed = [];
  const status = await collectStatus(s.cameras(), {
    probe: async (host, port) => { probed.push(`${host}:${port}`); return false; },
  });
  assert.deepEqual(probed, ['10.0.0.9:554']);
  assert.deepEqual(status, [
    { cameraId: 'jardin', online: true, capabilities: { ptz: true, presets: true, hd: true, audio: false } },
    { cameraId: 'patio', online: false, capabilities: { ptz: false, presets: false, hd: true, audio: true } },
  ]);
});

test('reportStatus posts every camera in one payload', async () => {
  const posts = [];
  const log = console.log;
  console.log = () => {};
  try {
    await reportStatus(createCameraService(cams), { post: async p => posts.push(p), probe: async () => true });
  } finally {
    console.log = log;
  }
  assert.equal(posts.length, 1);
  assert.equal(posts[0].cameras.length, 2);
  assert.ok(!Number.isNaN(Date.parse(posts[0].timestamp)));
});

test('reportStatus never throws', async () => {
  const err = console.error;
  const errors = [];
  console.error = (...a) => errors.push(a.join(' '));
  try {
    await reportStatus(createCameraService(cams), {
      post: async () => { throw new Error('backend down'); },
      probe: async () => true,
    });
    await reportStatus(null, { post: async () => {} });
  } finally {
    console.error = err;
  }
  assert.ok(errors.some(e => /backend down/.test(e)), errors.join('\n'));
});

test('probeTcp: an open port is online, a closed one is not', async () => {
  const server = createServer(sock => sock.destroy());
  await new Promise(r => server.listen(0, '127.0.0.1', r));
  const { port } = server.address();
  try {
    assert.equal(await probeTcp('127.0.0.1', port, 1000), true);
  } finally {
    await new Promise(r => server.close(r));
  }
  assert.equal(await probeTcp('127.0.0.1', port, 1000), false);
});
