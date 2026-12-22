import { jest } from "@jest/globals";
import { createTTSPlayer } from "../app/utils/audio";

const descriptor = Object.getOwnPropertyDescriptor(window, "AudioContext");
function fixture() {
  const source = {
    onended: null as (() => void) | null,
    connect: jest.fn(),
    start: jest.fn(),
    stop: jest.fn(),
    disconnect: jest.fn(),
  };
  const context = {
    state: "running",
    decodeAudioData: jest.fn(async () => ({})),
    createBufferSource: jest.fn(() => source),
    resume: jest.fn(async () => {}),
    close: jest.fn(async () => {}),
  };
  Object.defineProperty(window, "AudioContext", {
    configurable: true,
    value: class {
      constructor() {
        return context;
      }
    },
  });
  const player = createTTSPlayer();
  player.init();
  return { context, player, source };
}
afterEach(() => {
  if (descriptor) Object.defineProperty(window, "AudioContext", descriptor);
  else Reflect.deleteProperty(window, "AudioContext");
});
test("stopping before speech has decoded prevents late playback in a different conversation", async () => {
  const { context, player } = fixture();
  const done = jest.fn<() => void>();
  const pending = player.play(new ArrayBuffer(8), done);
  player.stop();
  await pending;
  expect(context.createBufferSource).not.toHaveBeenCalled();
  expect(context.close).toHaveBeenCalledTimes(1);
  expect(done).not.toHaveBeenCalled();
});
test("stopping while waiting for audio permission prevents late playback", async () => {
  const { context, player, source } = fixture();
  context.state = "suspended";
  context.resume.mockImplementationOnce(async () => player.stop());
  await player.play(new ArrayBuffer(8), () => {});
  expect(context.resume).toHaveBeenCalledTimes(1);
  expect(source.start).not.toHaveBeenCalled();
});
test("a stopped player can be released repeatedly with no stale ended callback", async () => {
  const { player, context, source } = fixture();
  const done = jest.fn<() => void>();
  await player.play(new ArrayBuffer(8), done);
  expect(source.start).toHaveBeenCalledTimes(1);
  expect(source.onended).toBe(done);
  player.stop();
  player.stop();
  expect(source.onended).toBeNull();
  expect(source.stop).toHaveBeenCalledTimes(1);
  expect(source.disconnect).toHaveBeenCalledTimes(1);
  expect(context.close).toHaveBeenCalledTimes(1);
});
