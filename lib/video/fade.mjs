/** Fade naar zwart aan het begin en einde. Zelfde getallen in preview en render. */

/**
 * @param {number} duration
 * @param {{ in?: number, out?: number } | null | undefined} fade
 */
export function clampFade(duration, fade) {
  const requestedIn = Math.max(0, fade?.in ?? 0);
  const requestedOut = Math.max(0, fade?.out ?? 0);
  if (!(duration > 0) || (requestedIn === 0 && requestedOut === 0)) {
    return { in: 0, out: 0 };
  }
  if (requestedIn + requestedOut <= duration) return { in: requestedIn, out: requestedOut };
  const scale = duration / (requestedIn + requestedOut);
  return { in: requestedIn * scale, out: requestedOut * scale };
}

/**
 * 1 is volledig zwart, 0 is het beeld. `time` is seconden op de tijdlijn.
 * @param {number} time
 * @param {number} duration
 * @param {{ in?: number, out?: number } | null | undefined} fade
 */
export function blackAmount(time, duration, fade) {
  const clamped = clampFade(duration, fade);
  let amount = 0;
  if (clamped.in > 0 && time < clamped.in) amount = Math.max(amount, 1 - time / clamped.in);
  if (clamped.out > 0 && time > duration - clamped.out) {
    amount = Math.max(amount, (time - (duration - clamped.out)) / clamped.out);
  }
  if (!Number.isFinite(amount)) return 0;
  return Math.min(1, Math.max(0, amount));
}
