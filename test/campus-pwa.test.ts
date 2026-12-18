import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { isIosSafari } from "../app/components/ios-install-hint";

const phone =
  "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 Version/18.0 Mobile/15E148 Safari/604.1";
const mac =
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15) AppleWebKit/605.1.15 Version/18.0 Safari/605.1.15";
test("install guidance belongs only to Safari outside a home-screen app", () => {
  expect(isIosSafari(phone, 5, false)).toBe(true);
  expect(isIosSafari(mac, 5, false)).toBe(true);
  expect(isIosSafari(mac, 0, false)).toBe(false);
  expect(isIosSafari(phone, 5, true)).toBe(false);
  expect(isIosSafari(phone.split(" Version/")[0], 5, false)).toBe(false);
  for (const token of [
    "CriOS",
    "FxiOS",
    "EdgiOS",
    "MicroMessenger",
    "GSA",
    "QQ",
    "Instagram",
  ]) {
    expect(isIosSafari(phone + " " + token + "/121.0", 5, false)).toBe(false);
  }
});

const asset = (file: string) => readFileSync(resolve("public", file));
test("both install entries and the mobile header share the launch color", () => {
  const manifest = JSON.parse(asset("manifest.json").toString());
  expect(JSON.parse(asset("site.webmanifest").toString())).toEqual(manifest);
  expect(manifest).toMatchObject({
    name: "校园工作台",
    short_name: "校园工作台",
    start_url: "/",
    display: "standalone",
    orientation: "portrait",
  });
  expect(manifest.background_color).toBe(manifest.theme_color);
  expect(readFileSync("app/styles/globals.scss", "utf8")).toContain(
    "--campus-top: " + manifest.theme_color,
  );
  expect(readFileSync("app/layout.tsx", "utf8")).toContain(
    'themeColor: "' + manifest.theme_color + '"',
  );
  expect(manifest.icons).toEqual(
    expect.arrayContaining([
      expect.objectContaining({ purpose: "maskable", sizes: "512x512" }),
      expect.objectContaining({ purpose: "any", sizes: "512x512" }),
      expect.objectContaining({ purpose: "any", sizes: "192x192" }),
    ]),
  );
  for (const { src, sizes } of [
    ...manifest.icons,
    { src: "/apple-touch-icon.png", sizes: "180x180" },
  ]) {
    const png = asset(src.slice(1));
    expect(png.toString("ascii", 1, 4)).toBe("PNG");
    expect([png.readUInt32BE(16), png.readUInt32BE(20)].join("x")).toBe(sizes);
    expect(png[25]).toBe(2); // IHDR true-color RGB without alpha
    expect(png.includes(Buffer.from("tRNS"))).toBe(false);
  }
});
