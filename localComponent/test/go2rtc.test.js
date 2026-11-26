import { test } from 'node:test';
import assert from 'node:assert/strict';
import { requestWebrtcAnswer, streamName } from '../src/camera/go2rtc.js';

const respond = (status, body) => async () => ({ ok: status < 300, status, text: async () => body });

test('stream names are <id>_<quality>', () => {
  assert.equal(streamName('jardin', 'hd'), 'jardin_hd');
});

test('posts the offer to the stream and returns the answer', async () => {
  let seen;
  const answer = await requestWebrtcAnswer('jardin', 'sd', 'v=0 offer', {
    baseUrl: 'http://go2rtc',
    fetchImpl: async (url, init) => {
      seen = { url, init };
      return { ok: true, status: 200, text: async () => 'v=0 answer' };
    },
  });
  assert.equal(answer, 'v=0 answer');
  assert.equal(seen.url, 'http://go2rtc/api/webrtc?src=jardin_sd');
  assert.equal(seen.init.method, 'POST');
  assert.equal(seen.init.body, 'v=0 offer');
});

test('an HTTP error carries go2rtc\'s message', async () => {
  await assert.rejects(
    requestWebrtcAnswer('a', 'sd', 'v=0', { fetchImpl: respond(500, 'streams: dial tcp: i/o timeout\n') }),
    /go2rtc HTTP 500: streams: dial tcp: i\/o timeout$/,
  );
});

test('a non-SDP body is refused', async () => {
  await assert.rejects(requestWebrtcAnswer('a', 'sd', 'v=0', { fetchImpl: respond(200, '{}') }), /no SDP answer/);
});

test('an unreachable go2rtc is reported as such', async () => {
  await assert.rejects(
    requestWebrtcAnswer('a', 'sd', 'v=0', { fetchImpl: async () => { throw new Error('ECONNREFUSED'); } }),
    /go2rtc unreachable: ECONNREFUSED/,
  );
});
