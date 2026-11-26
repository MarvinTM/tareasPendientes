import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildGo2rtcConfig, toYaml, rtspUrl, detectLanIp } from '../src/camera/go2rtcConfig.js';

const real = {
  id: 'jardin', ip: '192.168.1.120', rtspPort: 554, driver: 'onvif', testPattern: false,
  streams: { hd: 'stream1', sd: 'stream2' },
  credentials: { user: 'cam user', password: 'p@ss:w/rd#?' },
};
const pattern = { id: 'prueba', ip: null, rtspPort: 554, driver: 'fake', testPattern: true,
  streams: { hd: 'stream1', sd: 'stream2' }, credentials: null };

test('RTSP URLs encode the user and password', () => {
  assert.equal(rtspUrl(real, 'hd'), 'rtsp://cam%20user:p%40ss%3Aw%2Frd%23%3F@192.168.1.120:554/stream1');
  assert.equal(new URL(rtspUrl(real, 'sd')).hostname, '192.168.1.120');
});

test('builds one stream per camera and quality, and both candidates', () => {
  const c = buildGo2rtcConfig([real, pattern], { lanIp: '192.168.1.240' });
  assert.deepEqual(Object.keys(c.streams), ['jardin_hd', 'jardin_sd', 'prueba_hd', 'prueba_sd']);
  assert.match(c.streams.prueba_sd, /^ffmpeg:virtual\?video=testsrc2&size=360#video=h264$/);
  assert.deepEqual(c.webrtc, { listen: ':8555', candidates: ['192.168.1.240:8555', 'stun:8555'] });
  assert.deepEqual(c.api, { listen: '127.0.0.1:1984' });
  assert.deepEqual(c.rtsp, { listen: '127.0.0.1:8554' });
});

test('credentials appear only in the stream URLs', () => {
  const c = buildGo2rtcConfig([real], { lanIp: '10.0.0.2' });
  const { streams, ...rest } = c;
  assert.ok(!JSON.stringify(rest).includes('p@ss'));
  assert.ok(!JSON.stringify(rest).includes('p%40ss'));
  assert.ok(streams.jardin_hd.includes('p%40ss'));
});

test('YAML output quotes every string', () => {
  const y = toYaml(buildGo2rtcConfig([real], { lanIp: '10.0.0.2' }));
  assert.equal(y, [
    '"log":', '  "level": "info"',
    '"api":', '  "listen": "127.0.0.1:1984"',
    '"rtsp":', '  "listen": "127.0.0.1:8554"',
    '"webrtc":', '  "listen": ":8555"', '  "candidates":', '    - "10.0.0.2:8555"', '    - "stun:8555"',
    '"streams":',
    '  "jardin_hd": "rtsp://cam%20user:p%40ss%3Aw%2Frd%23%3F@192.168.1.120:554/stream1"',
    '  "jardin_sd": "rtsp://cam%20user:p%40ss%3Aw%2Frd%23%3F@192.168.1.120:554/stream2"',
    '',
  ].join('\n'));
});

test('LAN address: env wins, else the first private IPv4', () => {
  const ifs = {
    lo0: [{ family: 'IPv4', address: '127.0.0.1', internal: true }],
    utun: [{ family: 'IPv4', address: '100.64.0.5', internal: false }],
    wlan0: [{ family: 'IPv6', address: 'fe80::1', internal: false }, { family: 'IPv4', address: '192.168.1.240', internal: false }],
  };
  assert.equal(detectLanIp({}, ifs), '192.168.1.240');
  assert.equal(detectLanIp({ GO2RTC_LAN_IP: '10.1.1.1' }, ifs), '10.1.1.1');
  assert.equal(detectLanIp({}, { lo0: ifs.lo0 }), null);
});
