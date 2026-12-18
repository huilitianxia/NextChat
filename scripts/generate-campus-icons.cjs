// Optional artwork task only. Use sharp 0.35.6 via NODE_PATH. No web build dependency.
const fs = require("node:fs");
const path = require("node:path");
const assert = require("node:assert/strict");
const sharp = require("sharp");

const root = path.resolve(__dirname, "../public");
const read = (file) => fs.readFileSync(path.join(root, file), "utf8");
const manifest = read("manifest.json");
const background = JSON.parse(manifest).background_color;
const logo = read("icons/campus.svg");
const ink = logo.match(/<g\b[\s\S]*<\/g>/)?.[0];
assert(ink && logo.includes('viewBox="0 0 64 64"'), "Unexpected source logo");

// Preserve the existing mark and its paths. Replace the rounded favicon
// backdrop with an opaque, full-bleed canvas. The OS supplies its own mask.
async function render(size, scale) {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${
    size * 2
  }" height="${size * 2}" viewBox="0 0 64 64">
    <g transform="translate(32 32) scale(${scale}) translate(-32 -32)">${ink}</g></svg>`;
  return sharp(Buffer.from(svg))
    .resize(size, size)
    .flatten({ background })
    .removeAlpha()
    .png({ compressionLevel: 9 })
    .toBuffer();
}

async function main() {
  const icons = [
    [180, 1.03, "apple-touch-icon.png", "icons/campus-180.png"],
    [192, 1.03, "icons/campus-192.png", "android-chrome-192x192.png"],
    [512, 1.03, "icons/campus-512.png", "android-chrome-512x512.png"],
    [512, 0.85, "icons/campus-maskable-512.png"],
  ];
  for (const [size, scale, ...targets] of icons) {
    const png = await render(size, scale);
    const info = await sharp(png).metadata();
    assert.equal(info.hasAlpha, false);
    for (const target of targets)
      fs.writeFileSync(path.join(root, target), png);
  }
  fs.writeFileSync(path.join(root, "site.webmanifest"), manifest);
}

if (require.main === module)
  main().catch((error) => {
    console.error(error);
    process.exitCode = 1;
  });
module.exports = { render };
