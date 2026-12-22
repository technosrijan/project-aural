/**
 * Gyro noise filter. Taking the threshold off every reading (a plain dead zone) also takes it off
 * real, slow turns: at 3 deg/s half the turn went missing, so slow tracking lagged and turning
 * back quickly did not bring the aim home. Here only readings under the threshold are eased
 * down toward zero, which stills a resting hand, and everything above it passes one to one.
 */
export function gyroCurve(rate: number, threshold: number): number {
  const a = Math.abs(rate);
  return threshold > 0 && a < threshold ? rate * (a / threshold) : rate;
}
