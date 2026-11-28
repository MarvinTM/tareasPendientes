// ONVIF driver for rotation and saved positions, as checked on the Tapo C510W
// (docs/plans/tapo-camera.md, 6.2 results): every service on one endpoint,
// WS-Security UsernameToken digest, RelativeMove in the generic translation
// space, and Get/Set/Goto/RemovePreset. No dependencies: the replies used are
// small and fixed, so they are read with targeted patterns, not a full XML
// parser.

import { createHash, randomBytes } from 'crypto';

const NS = {
  s: 'http://www.w3.org/2003/05/soap-envelope',
  trt: 'http://www.onvif.org/ver10/media/wsdl',
  tptz: 'http://www.onvif.org/ver20/ptz/wsdl',
  tt: 'http://www.onvif.org/ver10/schema',
};
const WSSE = 'http://docs.oasis-open.org/wss/2004/01/oasis-200401-wss-wssecurity-secext-1.0.xsd';
const WSU = 'http://docs.oasis-open.org/wss/2004/01/oasis-200401-wss-wssecurity-utility-1.0.xsd';
const DIGEST = 'http://docs.oasis-open.org/wss/2004/01/oasis-200401-wss-username-token-profile-1.0#PasswordDigest';
const B64 = 'http://docs.oasis-open.org/wss/2004/01/oasis-200401-wss-soap-message-security-1.0#Base64Binary';
const TRANSLATION_SPACE = 'http://www.onvif.org/ver10/tptz/PanTiltSpaces/TranslationGenericSpace';

export const DEFAULT_STEP = 0.05;
export const MAX_PRESETS = 8;

// Tapo cameras tilt the opposite way to the ONVIF convention: positive y moves
// the view down (checked on the Garaje C-series camera, 2026-11-28).
const MOVES = { up: [0, -1], down: [0, 1], left: [-1, 0], right: [1, 0] };

export function escapeXml(s) {
  return String(s).replace(/[<>&'"]/g, c => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', "'": '&apos;', '"': '&quot;' }[c]));
}

export function unescapeXml(s) {
  return s.replace(/&(lt|gt|amp|apos|quot|#\d+|#x[0-9a-f]+);/gi, (m, e) => {
    const named = { lt: '<', gt: '>', amp: '&', apos: "'", quot: '"' }[e.toLowerCase()];
    if (named) return named;
    const code = e[1] === 'x' || e[1] === 'X' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
    return String.fromCodePoint(code);
  });
}

export function securityHeader(user, password, { now = new Date(), nonce = randomBytes(16) } = {}) {
  const created = now.toISOString().replace(/\.\d{3}Z$/, '.000Z');
  const digest = createHash('sha1').update(Buffer.concat([nonce, Buffer.from(created), Buffer.from(password)])).digest('base64');
  return `<Security s:mustUnderstand="1" xmlns="${WSSE}"><UsernameToken>`
    + `<Username>${escapeXml(user)}</Username>`
    + `<Password Type="${DIGEST}">${digest}</Password>`
    + `<Nonce EncodingType="${B64}">${nonce.toString('base64')}</Nonce>`
    + `<Created xmlns="${WSU}">${created}</Created>`
    + '</UsernameToken></Security>';
}

export function envelope(body, header) {
  return '<?xml version="1.0" encoding="UTF-8"?>'
    + `<s:Envelope xmlns:s="${NS.s}" xmlns:trt="${NS.trt}" xmlns:tptz="${NS.tptz}" xmlns:tt="${NS.tt}">`
    + `<s:Header>${header}</s:Header><s:Body>${body}</s:Body></s:Envelope>`;
}

// Text of the first <prefix:Tag> (any prefix) inside xml, or null.
function tagText(xml, tag) {
  const m = xml.match(new RegExp(`<(?:[\\w-]+:)?${tag}(?:\\s[^>]*)?>([\\s\\S]*?)</(?:[\\w-]+:)?${tag}>`));
  return m ? unescapeXml(m[1].trim()) : null;
}

export function faultMessage(xml) {
  if (!/<(?:[\w-]+:)?Fault[\s>]/.test(xml)) return null;
  const reason = tagText(xml, 'Text') || tagText(xml, 'faultstring');
  const subcodes = [...xml.matchAll(/<(?:[\w-]+:)?Value>([^<]*)<\/(?:[\w-]+:)?Value>/g)].map(m => m[1].replace(/^[\w-]+:/, ''));
  return [reason, subcodes.length ? `(${subcodes.join(' / ')})` : null].filter(Boolean).join(' ') || 'ONVIF fault';
}

export function parseProfileTokens(xml) {
  return [...xml.matchAll(/<(?:[\w-]+:)?Profiles\b[^>]*\btoken="([^"]+)"/g)].map(m => m[1]);
}

export function parsePresets(xml) {
  return [...xml.matchAll(/<(?:[\w-]+:)?Preset\b[^>]*\btoken="([^"]+)"[^>]*>([\s\S]*?)<\/(?:[\w-]+:)?Preset>/g)]
    .map(([, id, inner]) => ({ id, name: tagText(inner, 'Name') ?? '' }));
}

export function createOnvifDriver(camera, {
  fetchImpl = fetch,
  timeoutMs = 5000,
} = {}) {
  if (!camera.credentials) throw new Error('ONVIF needs camera credentials');
  const { user, password } = camera.credentials;
  const url = `http://${camera.ip}:${camera.onvifPort ?? 2020}/onvif/service`;
  const stepSize = camera.stepSize ?? DEFAULT_STEP;
  let profileToken = camera.onvifProfile ?? null;

  async function call(body) {
    let res;
    try {
      res = await fetchImpl(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/soap+xml; charset=utf-8' },
        body: envelope(body, securityHeader(user, password)),
        signal: AbortSignal.timeout(timeoutMs),
      });
    } catch (err) {
      throw new Error(`camera unreachable: ${err.message}`);
    }
    const xml = await res.text();
    const fault = faultMessage(xml);
    if (fault) throw new Error(`camera refused: ${fault}`);
    if (!res.ok) throw new Error(`camera HTTP ${res.status}`);
    return xml;
  }

  async function profile() {
    if (profileToken) return profileToken;
    const tokens = parseProfileTokens(await call('<trt:GetProfiles/>'));
    if (tokens.length === 0) throw new Error('camera has no media profile');
    profileToken = tokens[0];
    return profileToken;
  }

  return {
    name: 'onvif',
    maxPresets: MAX_PRESETS,
    capabilities() {
      return { ptz: true, presets: true };
    },
    async step(direction) {
      const move = MOVES[direction];
      if (!move) throw new Error(`unknown direction ${direction}`);
      const [x, y] = move.map(d => d * stepSize);
      await call(`<tptz:RelativeMove><tptz:ProfileToken>${escapeXml(await profile())}</tptz:ProfileToken>`
        + `<tptz:Translation><tt:PanTilt x="${x}" y="${y}" space="${TRANSLATION_SPACE}"/></tptz:Translation>`
        + '</tptz:RelativeMove>');
    },
    async listPresets() {
      return parsePresets(await call(`<tptz:GetPresets><tptz:ProfileToken>${escapeXml(await profile())}</tptz:ProfileToken></tptz:GetPresets>`));
    },
    async gotoPreset(id) {
      await call(`<tptz:GotoPreset><tptz:ProfileToken>${escapeXml(await profile())}</tptz:ProfileToken>`
        + `<tptz:PresetToken>${escapeXml(id)}</tptz:PresetToken></tptz:GotoPreset>`);
    },
    async savePreset(name) {
      const xml = await call(`<tptz:SetPreset><tptz:ProfileToken>${escapeXml(await profile())}</tptz:ProfileToken>`
        + `<tptz:PresetName>${escapeXml(name)}</tptz:PresetName></tptz:SetPreset>`);
      const id = tagText(xml, 'PresetToken');
      if (!id) throw new Error('camera returned no position id');
      return { id, name };
    },
    async deletePreset(id) {
      await call(`<tptz:RemovePreset><tptz:ProfileToken>${escapeXml(await profile())}</tptz:ProfileToken>`
        + `<tptz:PresetToken>${escapeXml(id)}</tptz:PresetToken></tptz:RemovePreset>`);
    },
  };
}
