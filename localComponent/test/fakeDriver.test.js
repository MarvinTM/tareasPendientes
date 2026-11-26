import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createFakeDriver } from '../src/camera/drivers/fake.js';

test('steps move and clamp at the end stops', async () => {
  const d = createFakeDriver();
  await d.step('right');
  await d.step('up');
  assert.deepEqual(d._position(), { pan: 1, tilt: 1 });
  for (let i = 0; i < 30; i++) await d.step('down');
  assert.equal(d._position().tilt, -6);
});

test('an unknown direction is refused', async () => {
  await assert.rejects(createFakeDriver().step('sideways'), /unknown direction/);
});

test('positions are saved, listed, visited and deleted', async () => {
  const d = createFakeDriver();
  await d.step('left');
  const p = await d.savePreset('Puerta');
  assert.deepEqual(await d.listPresets(), [p]);
  await d.step('right');
  await d.step('right');
  await d.gotoPreset(p.id);
  assert.equal(d._position().pan, -1);
  await d.deletePreset(p.id);
  assert.deepEqual(await d.listPresets(), []);
  await assert.rejects(d.gotoPreset(p.id), /unknown preset/);
  await assert.rejects(d.deletePreset(p.id), /unknown preset/);
});
