/** Underdamped paper spring. Reduced motion eases in without overshoot. */
export function spring01(t: number, reduced: boolean): number {
  if (t <= 0) return 0;
  if (reduced) return 1 - Math.exp(-16 * t);
  const omega = 10.5;
  const zeta = 0.5;
  const wd = omega * Math.sqrt(1 - zeta * zeta);
  const decay = Math.exp(-zeta * omega * t);
  return 1 - decay * Math.cos(wd * t);
}
