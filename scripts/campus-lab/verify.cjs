// Works from a clean checkout with Node alone. Also compare a local rebuild if present.
const fs = require("node:fs"),
  path = require("node:path"),
  zlib = require("node:zlib");
const assert = require("node:assert/strict");
const hash = (b) => require("node:crypto").createHash("sha256").update(b).digest("hex");
const pub = path.resolve(__dirname, "../../public/campus-lab");
const rebuilt = path.join(__dirname, "build/site");
const compare = fs.existsSync(path.join(rebuilt, "index.html"));
const seen = new Set();
function asset(name) {
  const file = path.resolve(pub, name);
  assert(file.startsWith(pub + path.sep));
  const b = fs.readFileSync(file);
  if (compare) assert.equal(hash(fs.readFileSync(path.join(rebuilt, name))), hash(b), name);
  assert(b.length > 0);
  seen.add(name);
  return b;
}
const home = asset("index.html").toString();
for (const name of ["study", "model"]) {
  assert(home.includes('href="./' + name + '/index.html"'));
  const html = asset(name + "/index.html").toString();
  const refs = [
    ...html.matchAll(
      /<meta name="file-([a-z0-9_-]+)" content="\.\/(assets\/[a-z0-9_-]+\.([0-9a-f]{12})\.bin)">/g,
    ),
  ];
  assert.equal(refs.length, name === "study" ? 11 : 4);
  for (const [, key, relative, digest] of refs) {
    const data = asset(name + "/" + relative);
    assert.equal(hash(data).slice(0, 12), digest, relative);
    const unpacked = zlib.gunzipSync(data);
    assert(unpacked.length);
    if (key === "demo") assert.equal(unpacked.toString("ascii", 0, 5), "%PDF-");
    if (key === "rhino") assert.equal(unpacked.subarray(0, 4).toString("hex"), "0061736d");
  }
}
for (const [, name] of home.matchAll(/href="\.\/(examples\/[a-z0-9-]+\.3dm)"/g)) {
  assert.equal(asset(name).toString("ascii", 0, 23), "3D Geometry File Format");
}
const studio = asset("studio/index.html").toString();
for (const route of [
  "chem/rate",
  "pharm/curve",
  "power/syslab",
  "space/sound",
  "clinic/consult",
  "chem/plot",
  "power/logic",
  "pharm/standard",
  "space/board",
  "clinic/slide",
]) {
  assert(home.includes('href="./studio/index.html#' + route + '"'), route);
}
for (const key of ["module", "rhino"]) {
  const name = Array.from(seen).find((k) => k.startsWith("model/assets/" + key + "."));
  assert(name && studio.includes("../" + name), key);
}
for (const key of ["ocr", "ocrworker", "scalar", "en"]) {
  const name = Array.from(seen).find((k) => k.startsWith("study/assets/" + key + "."));
  assert(name && studio.includes("../" + name), key);
}
assert(!/src="https?:|@@studio|__ROOM_WORKER__|<!--policy-->/.test(studio));
assert(
  studio.includes("Content-Security-Policy") && studio.includes("connect-src 'self' blob: data:"),
);
const guide = asset("guide/index.html").toString();
assert(home.includes('href="./guide/index.html"'));
for (const key of ["chem", "pharm", "power", "space", "clinic"]) {
  assert(guide.includes('<article id="' + key + '"'));
  assert(guide.includes('href="../studio/index.html#' + key + "/"));
}
assert.equal(seen.size, 24);
console.log("Verified", seen.size, "campus lab files" + (compare ? " against a fresh build." : "."));
