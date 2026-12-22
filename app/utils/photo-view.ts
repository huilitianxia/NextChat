export type Box = { width: number; height: number };
export type Point = { x: number; y: number };
export type View = Point & { scale: number; turn: number };
export const FIT: View = { x: 0, y: 0, scale: 1, turn: 0 };
export const MAX_ZOOM = 8;

export function fitImage(area: Box, image: Box, turn: number) {
  const portrait = turn % 2 !== 0;
  const w = portrait ? image.height : image.width;
  const h = portrait ? image.width : image.height;
  if (!(w > 0 && h > 0 && area.width > 0 && area.height > 0))
    return { width: 0, height: 0 };
  const k = Math.min(area.width / w, area.height / h);
  return { width: w * k, height: h * k };
}
const limit = (value: number, range: number) =>
  Math.max(-range, Math.min(range, value));

// Coordinates are relative to the centre of the display, after rotation.
// Anchor a pinch at the midpoint between the fingers, then clamp each axis
// independently. A short edge stays centred even when the other can pan.
export function moveImage(
  view: View,
  area: Box,
  image: Box,
  scale: number,
  from: Point,
  to: Point = from,
): View {
  const level = Math.min(MAX_ZOOM, Math.max(1, scale));
  const fit = fitImage(area, image, view.turn);
  const k = level / view.scale;
  const dx = Math.max(0, (fit.width * level - area.width) / 2);
  const dy = Math.max(0, (fit.height * level - area.height) / 2);
  return {
    turn: view.turn,
    scale: level,
    x: dx ? limit(to.x + (view.x - from.x) * k, dx) : 0,
    y: dy ? limit(to.y + (view.y - from.y) * k, dy) : 0,
  };
}

export function pinch(points: Point[]) {
  const [a, b] = points;
  if (!b) return { at: a, distance: 0 };
  return {
    at: { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 },
    distance: Math.max(1, Math.hypot(a.x - b.x, a.y - b.y)),
  };
}

export function slideDirection(dx: number, dy: number) {
  return Math.abs(dx) >= 48 && Math.abs(dx) > Math.abs(dy) * 1.45
    ? dx < 0
      ? 1
      : -1
    : 0;
}
