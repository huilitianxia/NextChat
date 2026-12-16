// Reuse the exact public demonstration files, never local user data.
const fs = require("node:fs"), path = require("node:path"), zlib = require("node:zlib");
const { createHash } = require("node:crypto");
const pub = path.resolve(__dirname, "../../public/campus-lab");
const page = fs.readFileSync(path.join(pub, "study/index.html"), "utf8");
const demo = page.match(/name="file-demo" content="\.\/(assets\/demo\.([0-9a-f]{12})\.bin)"/);
if (!demo) throw Error("The published course fixture is missing");
const payload = fs.readFileSync(path.join(pub, "study", demo[1]));
if (!createHash("sha256").update(payload).digest("hex").startsWith(demo[2])) throw Error("Course fixture changed");
fs.mkdirSync(path.join(__dirname, "build"), { recursive: true });
fs.mkdirSync(path.join(__dirname, "samples"), { recursive: true });
fs.writeFileSync(path.join(__dirname, "build/sample.pdf"), zlib.gunzipSync(payload));
const inputs = [
  ["canopy-16", "01-廊架原案-16.4m"], ["canopy-18", "02-廊架调整-18.6m"],
  ["theater", "03-看台原案"], ["theater-layers", "04-看台图层副本"],
];
for (const [name, local] of inputs) {
  fs.copyFileSync(path.join(pub, "examples", name + ".3dm"), path.join(__dirname, "samples", local + ".3dm"));
}
