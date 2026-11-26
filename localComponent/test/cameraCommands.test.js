import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync, rmSync } from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';
import { initCameras, handleCameraCommand } from '../src/camera/commands.js';

test('a malformed cameras.json turns cameras off without throwing', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'cameras-'));
  const errors = [];
  const orig = console.error;
  console.error = (...a) => errors.push(a.join(' '));
  try {
    const path = join(dir, 'cameras.json');
    writeFileSync(path, JSON.stringify({ cameras: [{ id: 'bad' }] }));
    assert.equal(initCameras({ path, env: {} }).enabled, false);
    assert.match(errors[0], /Cameras off: .*cameras\[0\] \("bad"\)/);
    assert.deepEqual(await handleCameraCommand({ type: 'camera', action: 'step' }),
      { ok: false, error: 'cameras not configured' });
  } finally {
    console.error = orig;
    rmSync(dir, { recursive: true, force: true });
  }
});
