export const TAG_HOLD_MS = 360;
export const WEIGHT_STEP_PX = 22;

// Decide once. A diagonal or vertical start belongs to native scrolling, even
// if the finger changes direction after crossing the movement threshold.
export function tagMotion(dx, dy, { multi, selected, handle, quickDelete }) {
  if (Math.hypot(dx, dy) < 10) return 'pending';
  if (handle || quickDelete || Math.abs(dx) < 1.5 * Math.abs(dy)) return 'scroll';
  return selected && !multi ? 'weight' : 'sweep';
}

// Clip the travelled segment to the chip, not just its final point. Sparse
// events can jump several narrow tags. Return an interior point for hit testing.
export function crossedPoint(from, to, rect) {
  let enter = 0, exit = 1;
  const dx = to.x - from.x, dy = to.y - from.y;
  for (const [origin, delta, low, high] of [
    [from.x, dx, rect.left + 2, rect.right - 2],
    [from.y, dy, rect.top + 2, rect.bottom - 2]
  ]) {
    if (high <= low) return null;
    if (delta === 0) {
      if (origin < low || origin > high) return null;
      continue;
    }
    const a = (low - origin) / delta, b = (high - origin) / delta;
    enter = Math.max(enter, Math.min(a, b));
    exit = Math.min(exit, Math.max(a, b));
    if (enter > exit) return null;
  }
  const t = (enter + exit) / 2;
  return { x: from.x + dx * t, y: from.y + dy * t };
}
