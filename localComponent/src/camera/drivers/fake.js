// In-memory stand-in for a pan/tilt camera: used before the real camera is on
// the network, and as the test double afterwards. Orientation is kept in
// abstract steps, clamped to a range like a real camera's end stops.

const LIMITS = { pan: [-20, 20], tilt: [-6, 6] };
const MOVES = { up: ['tilt', 1], down: ['tilt', -1], left: ['pan', -1], right: ['pan', 1] };

export function createFakeDriver({ delayMs = 0 } = {}) {
  const position = { pan: 0, tilt: 0 };
  const presets = new Map();
  let nextId = 1;
  const wait = () => (delayMs > 0 ? new Promise(r => setTimeout(r, delayMs)) : Promise.resolve());

  return {
    name: 'fake',
    capabilities() {
      return { ptz: true, presets: true };
    },
    async step(direction) {
      const move = MOVES[direction];
      if (!move) throw new Error(`unknown direction ${direction}`);
      await wait();
      const [axis, delta] = move;
      const [min, max] = LIMITS[axis];
      position[axis] = Math.min(max, Math.max(min, position[axis] + delta));
    },
    async listPresets() {
      return [...presets.values()].map(({ id, name }) => ({ id, name }));
    },
    async gotoPreset(id) {
      const preset = presets.get(id);
      if (!preset) throw new Error(`unknown preset ${id}`);
      await wait();
      Object.assign(position, preset.position);
    },
    async savePreset(name) {
      const id = String(nextId++);
      presets.set(id, { id, name, position: { ...position } });
      return { id, name };
    },
    async deletePreset(id) {
      if (!presets.delete(id)) throw new Error(`unknown preset ${id}`);
    },
    // Test hook only.
    _position() {
      return { ...position };
    },
  };
}
