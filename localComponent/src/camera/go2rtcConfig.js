// Builds go2rtc's configuration from cameras.json (docs/plans/tapo-camera.md,
// 3.5). The generated file is the only place camera credentials are written.

import { networkInterfaces } from 'os';

export const TEST_PATTERN_SIZES = { hd: '720', sd: '360' };

export function rtspUrl(camera, quality) {
  const { user, password } = camera.credentials;
  const auth = `${encodeURIComponent(user)}:${encodeURIComponent(password)}`;
  return `rtsp://${auth}@${camera.ip}:${camera.rtspPort}/${camera.streams[quality]}`;
}

export function testPatternUrl(quality) {
  return `ffmpeg:virtual?video=testsrc2&size=${TEST_PATTERN_SIZES[quality]}#video=h264`;
}

export function buildGo2rtcConfig(cameras, {
  lanIp,
  webrtcPort = 8555,
  apiListen = '127.0.0.1:1984',
  rtspListen = '127.0.0.1:8554',
} = {}) {
  const streams = {};
  for (const camera of cameras) {
    for (const quality of ['hd', 'sd']) {
      streams[`${camera.id}_${quality}`] = camera.testPattern ? testPatternUrl(quality) : rtspUrl(camera, quality);
    }
  }
  const candidates = [];
  if (lanIp) candidates.push(`${lanIp}:${webrtcPort}`);
  // Puts the Pi's public (Starlink) address in the answer. Useless for home
  // viewing but required by the TURN relay of Phase C (plan, 3.6).
  candidates.push(`stun:${webrtcPort}`);
  return {
    log: { level: 'info' },
    api: { listen: apiListen },
    rtsp: { listen: rtspListen },
    webrtc: { listen: `:${webrtcPort}`, candidates },
    streams,
  };
}

// Minimal YAML writer for maps, lists and scalars. Strings are written as
// JSON strings, which YAML reads verbatim, so no value can break the file.
export function toYaml(value, indent = 0) {
  const pad = ' '.repeat(indent);
  const scalar = v => (typeof v === 'string' ? JSON.stringify(v) : String(v));
  const isObj = v => v !== null && typeof v === 'object';
  if (Array.isArray(value)) {
    return value.map(v => (isObj(v) ? `${pad}-\n${toYaml(v, indent + 2)}` : `${pad}- ${scalar(v)}\n`)).join('');
  }
  return Object.entries(value).map(([k, v]) => {
    const key = JSON.stringify(k);
    if (isObj(v)) return `${pad}${key}:\n${toYaml(v, indent + 2)}`;
    return `${pad}${key}: ${scalar(v)}\n`;
  }).join('');
}

// The Pi's LAN IPv4 address: GO2RTC_LAN_IP if set, else the first private
// IPv4 on a non-internal interface.
export function detectLanIp(env = process.env, interfaces = networkInterfaces()) {
  if (env.GO2RTC_LAN_IP) return env.GO2RTC_LAN_IP;
  const addrs = Object.values(interfaces).flat().filter(a => a && a.family === 'IPv4' && !a.internal);
  const isPrivate = a => /^(10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/.test(a);
  return addrs.map(a => a.address).find(isPrivate) ?? addrs[0]?.address ?? null;
}
