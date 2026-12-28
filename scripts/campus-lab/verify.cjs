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
const inline = home.match(/<script>([\s\S]+?)<\/script>/)?.[1];
assert(inline, "model shelf is missing its file picker");
const digest = require("node:crypto")
  .createHash("sha256")
  .update(inline.replace(/\r\n?/g, "\n"))
  .digest("base64");
assert(home.includes("script-src 'sha256-" + digest + "'"), "shelf script must match its CSP");
for (const key of [
  "study",
  "model",
  "cad",
  "circuit",
  "molecule",
  "curve",
  "slide",
  "step",
  "logic",
  "plot",
]) {
  assert(
    home.includes('data-model="' + key + '"') && home.includes('data-instructions="' + key + '"'),
    key,
  );
}
assert.equal((home.match(/data-filename="/g) || []).length, 10);
assert(home.includes('href="./cad/index.html"') && home.includes('data-accept="dxf dwg"'));
const cad = fs.readFileSync(path.join(pub,"cad/index.html"),"utf8");
assert(cad.includes('data-campus-nav="cad"') && cad.includes('href="/#/chat"'));
assert(cad.includes('accept=".dwg,.dxf"') && cad.includes('worker-src \'self\''));
assert(!home.includes('data-content="dW5kZWZpbmVk"'));
for (const name of ["study", "model"]) {
  assert(home.includes('href="./' + name + '/index.html"'));
  const html = asset(name + "/index.html").toString();
  const refs = [
    ...html.matchAll(
      /<meta name="file-([a-z0-9_-]+)" content="\.\/(assets\/[a-z0-9_-]+\.([0-9a-f]{12})\.bin)">/g,
    ),
  ];
  assert.equal(refs.length, name === "study" ? 12 : 4);
  for (const [, key, relative, digest] of refs) {
    const data = asset(name + "/" + relative);
    assert.equal(hash(data).slice(0, 12), digest, relative);
    const unpacked = zlib.gunzipSync(data);
    assert(unpacked.length);
    if (key === "slidesdemo") {
      assert(html.includes('data-do="trySlides"') && html.includes('id="slideTables"'));
      assert.equal(unpacked.readUInt32LE(0), 0x04034b50);
      assert.equal(
        hash(unpacked),
        hash(fs.readFileSync(path.join(__dirname, "portal/fixtures/curve-report.pptx"))),
      );
    }
    if (key === "demo") assert.equal(unpacked.toString("ascii", 0, 5), "%PDF-");
    if (key === "rhino") assert.equal(unpacked.subarray(0, 4).toString("hex"), "0061736d");
  }
}
for (const [, name] of home.matchAll(/href="\.\/(examples\/[a-z0-9-]+\.3dm)"/g)) {
  assert.equal(asset(name).toString("ascii", 0, 23), "3D Geometry File Format");
}
const studio = asset("studio/index.html").toString();
for (const item of ["做成工作室复习卡", "拿这页练习", "campus.practice.v1."]) {
  assert(asset("study/index.html").toString().includes(item), item);
}
for (const item of ["图上取数", "校订第", "campus.practice.v1."]) assert(studio.includes(item), item);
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
  "chem/table",
  "topics",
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
assert(home.includes('href="./study/index.html#cards"'));
for (const route of ["chem/table", "pharm/table", "power/table", "space/shade", "clinic/partner"])
  assert(guide.includes('href="../studio/index.html#' + route + '"'), route);
for (const key of ["chem", "pharm", "power", "space", "clinic"]) {
  assert(guide.includes('<article id="' + key + '"'));
  assert(guide.includes('href="../studio/index.html#' + key + "/"));
}
const circuits = require("./circuits.cjs");
for (const item of circuits.items) {
  const key = "studio/assets/" + item.file;
  assert(studio.includes("../" + key));
  circuits.validate(item, asset(key));
}
assert.equal(seen.size, 28);
const kit = asset("offline/index.html").toString();
for (const page of ["home", "studio", "study", "model", "guide", "offline"]) {
  const html = page === "home" ? home : asset(page + "/index.html").toString();
  assert(html.includes('data-campus-nav="' + page + '"'), page);
  assert(html.includes('href="/#/chat"'), page + " returns to chat");
  if (page !== "home") assert(html.includes('href="../index.html"'), page + " returns to hub");
}
for (const tool of ["encoder", "citations", "vault", "macros", "toolbox"])
  assert(home.includes('href="/#/chat?tool=' + tool + '"'), "tool link " + tool);
assert(home.includes('href="./offline/index.html"'));
assert(home.includes('href="/#/chat?tool=models"'), "standalone shelf opens in chat");
assert(kit.includes('download="校园工作台-离线包.zip"') && kit.includes("connect-src 'self'"));
const manifest = JSON.parse(
  kit.match(/<script type="application\/json" id="kit">([^<]+)<\/script>/)[1],
);
assert.equal(manifest.files.length, 28);
assert.equal(manifest.output.length, 9);
const input = new Map();
for (const file of manifest.files) {
  assert(seen.has(file.name) && file.name !== "offline/index.html" && !input.has(file.name));
  const bytes = asset(file.name);
  assert.equal(bytes.length, file.size);
  assert.equal(hash(bytes), file.sha);
  input.set(file.name, bytes);
}
const names = new Set();
for (const item of manifest.output) {
  assert(
    !names.has(item.name) &&
      /^(?:(?:开始试用|五专业上手卡|课件研读|犀牛模型台|专业工作室)\.html|模型样例\/[0-9]{2}-[^\\/]+\.3dm)$/.test(
        item.name,
      ),
  );
  names.add(item.name);
  const source = input.get(item.web);
  if (item.steps) {
    const text = source.toString();
    const built = item.steps
      .map((s) =>
        typeof s === "string"
          ? s
          : Array.isArray(s)
          ? text.slice(s[0], s[0] + s[1])
          : input.get(s.base64).toString("base64"),
      )
      .join("");
    assert.equal(hash(built), item.sha, item.name);
    assert(!built.includes('href="./offline/index.html"'));
    assert(!built.includes('href="./cad/index.html"'));
    assert(!built.includes('href="/#/chat'), item.name + " should not navigate to the server");
    if (item.name.endsWith(".html") && item.name !== "开始试用.html")
      assert(built.includes('href="./开始试用.html"'), item.name + " returns to the offline hub");
  } else assert.equal(hash(source), item.sha);
}
assert(names.has("开始试用.html"));
assert.equal(seen.size, 29);
// A separate, optional download. Do not put the examples in the offline app's preload list.
assert(home.includes('href="./examples/lesson-pack.zip" download="课堂样例包.zip"'));
assert(!input.has("examples/lesson-pack.zip"));
const lessonPack = asset("examples/lesson-pack.zip");
assert.equal(lessonPack.readUInt32LE(0), 0x04034b50);
assert.equal(lessonPack.readUInt32LE(lessonPack.length - 22), 0x06054b50);
assert.equal(lessonPack.readUInt16LE(lessonPack.length - 12), 27);
for (const suffix of [
  ".3dm",
  ".ms14",
  ".cir",
  ".pdf",
  ".mol",
  ".xyz",
  ".pptx",
  ".xlsx",
  ".jl",
  ".vcd",
  "_tb.v",
  "expected.csv",
]) {
  assert(lessonPack.includes(Buffer.from(suffix)), "missing example " + suffix);
}
console.log("Verified", seen.size, "campus lab files" + (compare ? " against a fresh build." : "."));
