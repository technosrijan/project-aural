/**
 * Turns a DeviceMotionEvent.rotationRate into camera yaw and pitch rates (deg/s).
 *
 * The spec (and WebKit) report rotationRate in device axes:
 *   alpha = about X (the short edge, pointing right in portrait)
 *   beta  = about Y (the long edge, pointing to the top of the phone)
 *   gamma = about Z (out of the screen)
 * which is NOT the same naming as DeviceOrientationEvent, where alpha is about Z.
 *
 * Game convention: positive yaw turns left, positive pitch looks up.
 *
 * Landscape, top of the phone to the left (screen angle 90): device X points up and
 * device Y points left. Turning your body left is a positive spin about X (alpha);
 * tilting the back of the phone upward to look up is a negative spin about Y (beta).
 * Landscape the other way (270) flips both. Gamma (twisting the phone like a steering
 * wheel) is ignored, so a wobble of the wrists does not move the aim.
 */
export function gyroToLook(angle: number, alpha: number, beta: number, out: { yaw: number; pitch: number }): void {
  if (angle === 90) { out.yaw = alpha; out.pitch = -beta; }
  else if (angle === 270 || angle === -90) { out.yaw = -alpha; out.pitch = beta; }
  else if (angle === 180) { out.yaw = -beta; out.pitch = -alpha; }
  else { out.yaw = beta; out.pitch = alpha; } // portrait
}
