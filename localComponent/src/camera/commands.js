// Camera command handler, called from the Shelly forwarder's command loop for
// commands with type "camera". Filled in by Phase A3 of
// docs/plans/tapo-camera.md; until then cameras are reported as off.

export async function handleCameraCommand(_cmd) {
  return { ok: false, error: 'cameras not configured' };
}
