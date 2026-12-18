import React from "react";
import { jest } from "@jest/globals";
import { cleanup, fireEvent, render } from "@testing-library/react";
import { useSwipe } from "../app/components/mobile-gestures";

afterEach(cleanup);
function harness(axis: "x" | "y") {
  const onSwipe = jest.fn();
  function Handle() {
    const events = useSwipe(axis, onSwipe);
    return (
      <div data-testid="handle" {...events}>
        <input aria-label="数值" />
      </div>
    );
  }
  const { getByTestId, getByLabelText } = render(<Handle />);
  const handle = getByTestId("handle");
  const start = { clientX: 120, clientY: 120 };
  function swipe(dx: number, dy: number, target = handle, cancel = false) {
    fireEvent.touchStart(target, { touches: [start] });
    if (cancel) fireEvent.touchCancel(target);
    fireEvent.touchEnd(target, {
      touches: [],
      changedTouches: [{ clientX: 120 + dx, clientY: 120 + dy }],
    });
  }
  return { swipe, onSwipe, field: getByLabelText("数值") };
}

test("horizontal gestures distinguish a left swipe from tapping or scrolling history", () => {
  const { swipe, onSwipe, field } = harness("x");
  swipe(-6, 1);
  swipe(-48, 60);
  swipe(-50, 1, field);
  swipe(-75, 0, undefined, true);
  expect(onSwipe).not.toHaveBeenCalled();
  swipe(-74, 3);
  expect(onSwipe.mock.calls).toEqual([[false]]);
});

test("sheet distinguishes vertical expansion and collapse from the horizontal tool rail", () => {
  const { swipe, onSwipe } = harness("y");
  swipe(120, -24);
  swipe(1, 8);
  swipe(-3, -85);
  swipe(0, 100);
  expect(onSwipe.mock.calls).toEqual([[false], [true]]);
});
