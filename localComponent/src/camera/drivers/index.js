// Picks the driver named in cameras.json. The real drivers (onvif, tapo) are
// written in Phase B once the camera has been checked; until then a camera
// naming one gets no driver and reports no rotation or positions.

import { createFakeDriver } from './fake.js';

const NO_DRIVER_ERROR = 'driver not available';

export function createDriver(camera) {
  if (camera.driver === 'fake') return createFakeDriver();
  return null;
}

export function capabilitiesOf(driver) {
  if (!driver) return { ptz: false, presets: false };
  try {
    const c = driver.capabilities();
    return { ptz: c.ptz === true, presets: c.presets === true };
  } catch {
    return { ptz: false, presets: false };
  }
}

export { NO_DRIVER_ERROR };
