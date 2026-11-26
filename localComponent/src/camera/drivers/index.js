// Picks the driver named in cameras.json. "onvif" is the real one (chosen by
// the camera check, plan 6.2); "tapo" was the fallback and is not written, so
// a camera naming it gets no driver and reports no rotation or positions.

import { createFakeDriver } from './fake.js';
import { createOnvifDriver } from './onvif.js';

const NO_DRIVER_ERROR = 'driver not available';

export function createDriver(camera) {
  if (camera.driver === 'fake') return createFakeDriver();
  if (camera.driver === 'onvif') return createOnvifDriver(camera);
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
