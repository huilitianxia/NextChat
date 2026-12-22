import {
  FIT,
  fitImage,
  MAX_ZOOM,
  moveImage,
  pinch,
  slideDirection,
} from "../app/utils/photo-view";

const area = { width: 360, height: 620 },
  portrait = { width: 800, height: 1600 };
const zero = { x: 0, y: 0 };
test("portrait and rotated pictures fit the same display and keep their ratio", () => {
  expect(fitImage(area, portrait, 0)).toEqual({ width: 310, height: 620 });
  expect(fitImage(area, portrait, 1)).toEqual({ width: 360, height: 180 });
  expect(fitImage(area, portrait, 2)).toEqual(fitImage(area, portrait, 0));
  expect(fitImage(area, { width: 0, height: 0 }, 0)).toEqual({
    width: 0,
    height: 0,
  });
});
test("zooming around a point keeps that point under the fingers", () => {
  const at = { x: 50, y: -120 };
  const bigger = moveImage(FIT, area, portrait, 2, at);
  expect(bigger).toEqual({ x: -50, y: 120, scale: 2, turn: 0 });
  const shifted = moveImage(bigger, area, portrait, 2, at, { x: 100, y: -150 });
  expect(shifted).toMatchObject({ x: 0, y: 90 });
  expect(moveImage(bigger, area, portrait, 1, at)).toEqual(FIT);
});
test("panning can't drag the picture offscreen at the corners or after rotation", () => {
  expect(
    moveImage(FIT, area, portrait, 2, zero, { x: 1e4, y: -1e4 }),
  ).toMatchObject({ x: 130, y: -310 });
  expect(
    moveImage({ ...FIT, turn: 1 }, area, portrait, 2, zero, {
      x: -1e4,
      y: 1e4,
    }),
  ).toMatchObject({ x: -180, y: 0 });
  expect(moveImage(FIT, area, portrait, 42, zero).scale).toBe(MAX_ZOOM);
  expect(moveImage(FIT, area, portrait, 0.5, zero)).toEqual(FIT);
});
test("one- and two-finger gestures can be distinguished without changing pages during diagonal drags", () => {
  expect(
    pinch([
      { x: 0, y: 10 },
      { x: 60, y: 90 },
    ]),
  ).toEqual({ at: { x: 30, y: 50 }, distance: 100 });
  expect(pinch([zero])).toEqual({ at: zero, distance: 0 });
  expect(slideDirection(-78, 12)).toBe(1);
  expect(slideDirection(105, 12)).toBe(-1);
  expect(slideDirection(13, 4)).toBe(0);
  expect(slideDirection(79, 72)).toBe(0);
});
