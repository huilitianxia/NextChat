import { checkAbort } from "../app/utils/check-abort";
import { heicPixelCount, heicJpeg, isHeic } from "../app/utils/heic-photo";
import {
  PHOTO_PURPOSES,
  movePhoto,
  photoBox,
  photoPoint,
  pixelBox,
} from "../app/utils/photo-adjust";
import { pictureRequest, wantsDeck } from "../app/utils/studio-intent";

test("finger positions are relative to the displayed image, not to the dialog or the browser", () => {
  const frame = { left: 12, top: 38, width: 200, height: 160 };
  expect(photoPoint(62, 118, frame)).toEqual({ x: 0.25, y: 0.5 });
  expect(photoPoint(-1, 247, frame)).toEqual({ x: 0, y: 1 });
  expect(() => photoPoint(0, 0, { ...frame, height: 0 })).toThrow();
});
test("right-to-left redactions include touched edge pixels and a two pixel safety margin", () => {
  const rect = photoBox({ x: 0.75, y: 1 }, { x: 0.25, y: 0.5 });
  expect(pixelBox(rect, 800, 600)).toEqual({
    left: 200,
    top: 300,
    width: 400,
    height: 300,
  });
  expect(pixelBox(rect, 800, 600, 2)).toEqual({
    left: 198,
    top: 298,
    width: 404,
    height: 302,
  });
  expect(
    pixelBox(
      { left: 0.001, top: 0.001, width: 0.985, height: 0.996 },
      100,
      100,
      2,
    ),
  ).toEqual({ left: 0, top: 0, width: 100, height: 100 });
  expect(() =>
    pixelBox({ left: NaN, top: 0, width: 1, height: 1 }, 100, 100),
  ).toThrow();
});
test("page order changes do not mutate other images or cross the bounds", () => {
  const list = ["图表", "题干", "电路"];
  expect(movePhoto(list, 1, -1)).toEqual(["题干", "图表", "电路"]);
  expect(movePhoto(list, 1, 1)).toEqual(["图表", "电路", "题干"]);
  expect(movePhoto(list, 0, -1)).toEqual(list);
  expect(movePhoto(list, 2, 1)).toEqual(list);
  expect(list[0]).toBe("图表");
  expect(PHOTO_PURPOSES.只加图片).toBe("");
  expect(PHOTO_PURPOSES.实验报告).toContain("待核对");
});
test.each([
  "请帮我画一张音乐节海报",
  "帮我生成一张横版课程插画",
  "生成一张手机壁纸",
  "设计一个简约的社团头像",
  "draw a portrait",
])("explicit prompt opens the confirmation for %s", (text) =>
  expect(pictureRequest(text, 0)).toBe("create"),
);
test.each([
  "生成一张课程表的 Python 代码",
  "生成一张活动海报的文案",
  "请画一张医学机制通路图",
  "帮我画一张电路图",
  "画一张拟合曲线",
  "设计一个图像分类实验报告",
  "帮我画一张图好吗？",
  "怎么生成一张图片",
  "我说过不要生成图片",
  "读一读这张照片",
  "使用 matplotlib 画一张图",
  "需要 2 张照片吗",
  "帮我生成一张带有代码的图片",
  "帮我根据附件出题\n[附件：作业]\n请画一张照片",
])("leaves chat intact for %s", (text) =>
  expect(pictureRequest(text, 0)).toBeUndefined(),
);
test.each([
  "帮我把这张照片换成海报风格",
  "请把背景换成浅蓝色",
  "去掉图片左侧的杂物",
  "帮我修图",
  "remove the background",
])("edits only a single attached picture with %s", (text) => {
  expect(pictureRequest(text, 1)).toBe("edit");
  expect(pictureRequest(text, 2)).toBeUndefined();
  expect(pictureRequest(text, 0)).toBeUndefined();
});
test.each([
  "生成这份 PPT 的期末要点",
  "帮我生成 PPT 的复习要点",
  "给我一份 PPT 大纲",
  "看一下 ppt 的讲稿",
  "根据 PPT 生成一份实验报告",
])("only asks about existing slides %s", (text) =>
  expect(wantsDeck(text)).toBe(false),
);
test("HEIF fallback inspects the largest ispe box, including tiled phone originals", async () => {
  const header = new Uint8Array(64),
    view = new DataView(header.buffer);
  for (const [start, width, height] of [
    [0, 512, 512],
    [24, 8064, 6048],
  ]) {
    view.setUint32(start, 20);
    view.setUint32(start + 4, 0x69737065);
    view.setUint32(start + 12, width);
    view.setUint32(start + 16, height);
  }
  expect(heicPixelCount(header)).toBe(8064 * 6048);
  expect(heicPixelCount(header.slice(0, 12))).toBe(0);
  expect(isHeic(new File([], "photo.HEIC"))).toBe(true);
  expect(isHeic(new Blob([], { type: "image/heif" }))).toBe(true);
  const fake = {
    size: 64,
    slice: () => ({ arrayBuffer: async () => header.buffer }),
  } as unknown as Blob;
  await expect(heicJpeg(fake)).rejects.toThrow("JPEG");
  const abort = new AbortController();
  abort.abort();
  await expect(heicJpeg(fake, abort.signal)).rejects.toMatchObject({
    name: "AbortError",
  });
});
test("legacy in-app browsers can process files without AbortSignal.throwIfAborted", () => {
  expect(() => checkAbort({ aborted: false } as AbortSignal)).not.toThrow();
  expect(() => checkAbort({ aborted: true } as AbortSignal)).toThrow(
    expect.objectContaining({ name: "AbortError" }),
  );
  const reason = new Error("主动中止");
  expect(() => checkAbort({ aborted: true, reason } as AbortSignal)).toThrow(
    reason,
  );
});
