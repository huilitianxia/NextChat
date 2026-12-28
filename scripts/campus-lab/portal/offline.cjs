// Build a small set of copy instructions instead of hosting a second distribution of the vendor files.
// All inputs are fixed outputs of the current build. No arbitrary files from the release directory.
const path = require("node:path");
const fs = require("node:fs");
const { createHash } = require("node:crypto");
const assert = require("node:assert/strict");
const es = require("esbuild");
const sha = (bytes) => createHash("sha256").update(bytes).digest("hex");

function recipe(source, target, assets) {
  const parts = [];
  let end = 0;
  // Offsets refer to decoded JS strings in both the builder and browser.
  function copy(gap) {
    let literal = "",
      i = 0;
    while (i < gap.length) {
      let offset =
        i + 32 <= gap.length ? source.indexOf(gap.slice(i, i + 32)) : -1;
      if (offset === -1) {
        literal += gap[i++];
        assert(
          literal.length < 4096,
          "Unexpected difference between an offline page and its web version",
        );
        continue;
      }
      if (literal) parts.push(literal);
      literal = "";
      const from = i;
      i += 32;
      while (i < gap.length && gap[i] === source[offset + i - from]) i++;
      parts.push([offset, i - from]);
    }
    if (literal) parts.push(literal);
  }
  for (const match of target.matchAll(
    /<script type="application\/octet-stream" id="file-[a-z0-9_-]+">([a-zA-Z0-9+/=]+)<\/script>/g,
  )) {
    const start = match.index + match[0].indexOf(">") + 1;
    copy(target.slice(end, start));
    const key = assets.get(sha(Buffer.from(match[1], "base64")));
    assert(key && key.endsWith(".bin"), "Missing packed resource");
    parts.push({ base64: key });
    end = start + match[1].length;
  }
  copy(target.slice(end));
  return parts;
}
function bundle(entry) {
  return es
    .buildSync({
      absWorkingDir: __dirname,
      tsconfigRaw: { compilerOptions: {} },
      entryPoints: [entry],
      platform: "browser",
      format: "iife",
      target: ["chrome101", "safari16.4", "firefox113"],
      bundle: true,
      write: false,
      minify: true,
      charset: "utf8",
      legalComments: "inline",
    })
    .outputFiles[0].text.replace(/<\/script/gi, "<\\/script");
}
module.exports = function offline(site, out, models) {
  const files = [],
    contents = new Map(),
    assets = new Map(),
    output = [];
  function include(key) {
    assert(!contents.has(key));
    const buf = fs.readFileSync(path.join(site, key));
    contents.set(key, buf);
    files.push({ name: key, size: buf.length, sha: sha(buf) });
    return buf;
  }
  const pages = [
    ["index.html", "开始试用.html"],
    ["guide/index.html", "五专业上手卡.html"],
    ["study/index.html", "课件研读.html"],
    ["model/index.html", "犀牛模型台.html"],
    ["studio/index.html", "专业工作室.html"],
  ];
  for (const [web] of pages) {
    const src = include(web).toString();
    for (const [, file, short] of src.matchAll(
      /<meta name="file-[a-z0-9_-]+" content="\.\/(assets\/[a-z0-9_-]+\.([a-f0-9]{12})\.bin)">/g,
    )) {
      const name = path.posix.join(path.posix.dirname(web), file);
      const full = sha(include(name));
      assert(full.startsWith(short));
      assets.set(full, name);
    }
  }
  for (const [web, name] of pages) {
    const packed = fs.readFileSync(path.join(out, name));
    const src = contents.get(web).toString();
    const steps = recipe(src, packed.toString(), assets);
    const check = steps
      .map((step) =>
        typeof step === "string"
          ? step
          : Array.isArray(step)
          ? src.slice(step[0], step[0] + step[1])
          : contents.get(step.base64).toString("base64"),
      )
      .join("");
    assert.equal(sha(check), sha(packed), name);
    output.push({ web, name, steps, sha: sha(packed) });
  }
  for (const [label, short] of models) {
    const web = "examples/" + short + ".3dm";
    const name = "模型样例/" + label + ".3dm";
    const buf = include(web);
    assert.equal(sha(buf), sha(fs.readFileSync(path.join(out, name))));
    output.push({ web, name, sha: sha(buf) });
  }
  assert.equal(files.length, 28);
  assert.equal(output.length, 9);
  const json = JSON.stringify({ files, output }).replaceAll("<", "\\u003c");
  assert(Buffer.byteLength(json) < 32768, "Check the packing instructions");
  const licenses = require("../notices.cjs")("studio")
    .split(/(?=^--- )/m)
    .filter((s) =>
      /^--- (?:JSZip |lie |immediate |inherits |readable-stream |string_decoder |safe-buffer |core-util-is |setimmediate |util-deprecate |process-nextick-args |isarray |pako )/.test(
        s,
      ),
    )
    .join("")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;");
  assert(licenses.includes("JSZip") && licenses.includes("pako"));
  const html = fs
    .readFileSync(path.join(__dirname, "offline.html"), "utf8")
    .replace("<!--size-->", () =>
      (files.reduce((n, x) => n + x.size, 0) / 1e6).toFixed(1),
    )
    .replace("<!--manifest-->", () => json)
    .replace("<!--notices-->", () => licenses)
    .replace("/*packer*/", () => bundle("offline-worker.js"))
    .replace("/*client*/", () => bundle("offline.js"));
  fs.mkdirSync(path.join(site, "offline"), { recursive: true });
  fs.writeFileSync(
    path.join(site, "offline/index.html"),
    require("./navigation.cjs")(html, "offline", true),
  );
  console.log(
    "Offline download",
    Buffer.byteLength(html),
    "bytes, using",
    files.length,
    "verified public files.",
  );
};

// Rebuild both sides of the portal diff without repacking unrelated OCR,
// 3DM and classroom resources. The standalone kit has no hosted CAD worker.
module.exports.refreshPortal = (site, web, offline) => {
  const kit = path.join(site, "offline/index.html");
  const html = fs.readFileSync(kit, "utf8");
  const previous = html.match(
    /<script type="application\/json" id="kit">([^<]+)<\/script>/,
  )[1];
  const { files, output } = JSON.parse(previous);
  const file = files.find((o) => o.name === "index.html");
  const page = output.find((o) => o.web === "index.html");
  file.size = Buffer.byteLength(web);
  file.sha = sha(web);
  page.steps = recipe(web, offline, new Map());
  page.sha = sha(offline);
  assert.equal(
    sha(
      page.steps
        .map((s) => (typeof s === "string" ? s : web.slice(s[0], s[0] + s[1])))
        .join(""),
    ),
    page.sha,
  );
  const json = JSON.stringify({ files, output }).replaceAll("<", "\\u003c");
  assert(Buffer.byteLength(json) < 32768);
  const size = (files.reduce((n, x) => n + x.size, 0) / 1e6).toFixed(1);
  fs.writeFileSync(path.join(site, "index.html"), web);
  fs.writeFileSync(
    kit,
    html
      .replace(previous, () => json)
      .replace(/联网读取约 [\d.]+ MB/, "联网读取约 " + size + " MB"),
  );
};
