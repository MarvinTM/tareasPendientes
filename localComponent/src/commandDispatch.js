// Routes a command from the backend's long-poll channel to its handler.
// A command without `type` (or type "shelly") is a Shelly relay command, as
// before camera support existed.

export function commandTag(cmd) {
  if (cmd.type === 'camera') return `camera ${cmd.action} ${cmd.cameraId}`;
  if (cmd.type === undefined || cmd.type === 'shelly') return `${cmd.action} ${cmd.shellyId}:${cmd.channel}`;
  return `${cmd.type} ${cmd.action}`;
}

export async function dispatchCommand(cmd, { runShelly, runCamera }) {
  try {
    if (cmd.type === undefined || cmd.type === 'shelly') return await runShelly(cmd);
    if (cmd.type === 'camera') return await runCamera(cmd);
    return { ok: false, error: 'unknown command type' };
  } catch (err) {
    // A failing handler must never take the command loop down with it.
    return { ok: false, error: err.message };
  }
}
