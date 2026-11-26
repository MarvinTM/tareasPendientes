// Replies in test/fixtures/onvif/ were recorded from the Tapo C510W
// (firmware 1.3.1) on 2026-11-26, with the credentials redacted.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'fs';
import { createHash } from 'crypto';
import {
  createOnvifDriver, securityHeader, faultMessage, parsePresets, parseProfileTokens, escapeXml, unescapeXml,
} from '../src/camera/drivers/onvif.js';

const fixture = name => readFileSync(new URL(`./fixtures/onvif/${name}.xml`, import.meta.url), 'utf8');
const camera = { ip: '192.168.1.120', credentials: { user: 'cam', password: 'secret' } };

// Answers each SOAP operation with a recorded reply and keeps the requests.
function camFetch(replies = {}) {
  const defaults = {
    GetProfiles: 'GetProfiles', GetPresets: 'GetPresets-empty', RelativeMove: 'Step-right',
    SetPreset: 'SetPreset', GotoPreset: 'GotoPreset', RemovePreset: 'RemovePreset',
  };
  const requests = [];
  const impl = async (url, init) => {
    const op = init.body.match(/<s:Body><(?:\w+):(\w+)/)[1];
    requests.push({ url, op, body: init.body });
    const name = { ...defaults, ...replies }[op];
    const text = fixture(name);
    return { ok: !name.startsWith('Fault'), status: name.startsWith('Fault') ? 400 : 200, text: async () => text };
  };
  return { impl, requests };
}

test('parses the recorded profiles and presets', () => {
  assert.deepEqual(parseProfileTokens(fixture('GetProfiles')), ['profile_1', 'profile_2', 'profile_3']);
  assert.deepEqual(parsePresets(fixture('GetPresets-empty')), []);
  assert.deepEqual(parsePresets(fixture('GetPresets-one')), [{ id: '1', name: 'Prueba <&> ñ' }]);
});

test('reads the recorded authentication fault', () => {
  assert.equal(faultMessage(fixture('Fault-auth')), 'Authority failure (Sender / NotAuthorized)');
  assert.equal(faultMessage(fixture('GotoPreset')), null);
});

test('security header follows the WS-Security digest formula', () => {
  const nonce = Buffer.alloc(16, 7);
  const now = new Date('2026-11-26T17:00:00.123Z');
  const h = securityHeader('cam', 'secret', { now, nonce });
  const expected = createHash('sha1')
    .update(Buffer.concat([nonce, Buffer.from('2026-11-26T17:00:00.000Z'), Buffer.from('secret')])).digest('base64');
  assert.ok(h.includes(`>${expected}</Password>`));
  assert.ok(h.includes(`<Nonce EncodingType="http://docs.oasis-open.org/wss/2004/01/oasis-200401-wss-soap-message-security-1.0#Base64Binary">${nonce.toString('base64')}</Nonce>`));
  assert.ok(h.includes('<Created xmlns="http://docs.oasis-open.org/wss/2004/01/oasis-200401-wss-wssecurity-utility-1.0.xsd">2026-11-26T17:00:00.000Z</Created>'));
  assert.ok(!h.includes('secret'));
});

test('XML escaping round-trips', () => {
  assert.equal(escapeXml(`a<b>&"c'`), 'a&lt;b&gt;&amp;&quot;c&apos;');
  assert.equal(unescapeXml('a&lt;b&gt;&amp;&quot;c&apos;&#241;&#xf1;'), `a<b>&"c'ññ`);
});

test('steps are relative moves of the step size on the right axis', async () => {
  const { impl, requests } = camFetch();
  const d = createOnvifDriver({ ...camera, stepSize: 0.1 }, { fetchImpl: impl });
  await d.step('right');
  await d.step('up');
  await d.step('left');
  await d.step('down');
  assert.deepEqual(requests.map(r => r.op), ['GetProfiles', 'RelativeMove', 'RelativeMove', 'RelativeMove', 'RelativeMove']);
  const pts = requests.slice(1).map(r => r.body.match(/<tt:PanTilt x="([^"]+)" y="([^"]+)"/).slice(1).map(Number));
  assert.deepEqual(pts, [[0.1, 0], [0, 0.1], [-0.1, 0], [0, -0.1]]);
  assert.ok(requests[1].body.includes('<tptz:ProfileToken>profile_1</tptz:ProfileToken>'));
  assert.equal(requests[1].url, 'http://192.168.1.120:2020/onvif/service');
  await assert.rejects(d.step('diagonal'), /unknown direction/);
});

test('the profile is looked up once, or taken from the configuration', async () => {
  const a = camFetch();
  const d = createOnvifDriver(camera, { fetchImpl: a.impl });
  await d.listPresets();
  await d.listPresets();
  assert.deepEqual(a.requests.map(r => r.op), ['GetProfiles', 'GetPresets', 'GetPresets']);

  const b = camFetch();
  await createOnvifDriver({ ...camera, onvifProfile: 'profile_2', onvifPort: 8000 }, { fetchImpl: b.impl }).listPresets();
  assert.deepEqual(b.requests.map(r => r.op), ['GetPresets']);
  assert.ok(b.requests[0].body.includes('<tptz:ProfileToken>profile_2</tptz:ProfileToken>'));
  assert.equal(b.requests[0].url, 'http://192.168.1.120:8000/onvif/service');
});

test('positions: save escapes the name and returns the camera token; goto and delete send it', async () => {
  const { impl, requests } = camFetch({ GetPresets: 'GetPresets-one' });
  const d = createOnvifDriver(camera, { fetchImpl: impl });
  assert.deepEqual(await d.savePreset('Prueba <&> ñ'), { id: '1', name: 'Prueba <&> ñ' });
  assert.ok(requests.at(-1).body.includes('<tptz:PresetName>Prueba &lt;&amp;&gt; ñ</tptz:PresetName>'));
  assert.deepEqual(await d.listPresets(), [{ id: '1', name: 'Prueba <&> ñ' }]);
  await d.gotoPreset('1');
  assert.ok(requests.at(-1).body.includes('<tptz:PresetToken>1</tptz:PresetToken></tptz:GotoPreset>'));
  await d.deletePreset('1');
  assert.ok(requests.at(-1).body.includes('<tptz:PresetToken>1</tptz:PresetToken></tptz:RemovePreset>'));
  assert.equal(d.maxPresets, 8);
});

test('a fault is reported with the camera\'s reason', async () => {
  const { impl } = camFetch({ GetProfiles: 'Fault-auth' });
  await assert.rejects(createOnvifDriver(camera, { fetchImpl: impl }).listPresets(),
    /camera refused: Authority failure \(Sender \/ NotAuthorized\)/);
});

test('network errors and non-SOAP HTTP errors are reported', async () => {
  const down = createOnvifDriver(camera, { fetchImpl: async () => { throw new Error('EHOSTUNREACH'); } });
  await assert.rejects(down.step('up'), /camera unreachable: EHOSTUNREACH/);
  const http = createOnvifDriver({ ...camera, onvifProfile: 'p' }, {
    fetchImpl: async () => ({ ok: false, status: 500, text: async () => 'oops' }),
  });
  await assert.rejects(http.step('up'), /camera HTTP 500/);
});

test('credentials are required, and never sent in clear', async () => {
  assert.throws(() => createOnvifDriver({ ip: '1.2.3.4', credentials: null }), /needs camera credentials/);
  const { impl, requests } = camFetch();
  await createOnvifDriver(camera, { fetchImpl: impl }).listPresets();
  assert.ok(requests.every(r => !r.body.includes('secret')));
});
