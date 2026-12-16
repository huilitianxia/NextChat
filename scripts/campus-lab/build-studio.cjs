const fs = require("node:fs"),
  path = require("node:path"),
  crypto = require("node:crypto"),
  es = require("esbuild");
const base = __dirname,
  src = path.join(base, "studio"),
  site = path.join(base, "build", "site");
const out = process.env.LAB_OUT ? path.resolve(process.env.LAB_OUT) : path.join(base, "release");
const siteStudio = path.join(site, "studio");
const model = fs.existsSync(path.join(site, "model/index.html"))
  ? path.join(site, "model")
  : path.resolve(base, "../../public/campus-lab/model");
const load = (name) => fs.readFileSync(path.join(src, name), "utf8");
const links = {};
let files = "";
for (const [, key, relative, digest] of fs
  .readFileSync(path.join(model, "index.html"), "utf8")
  .matchAll(/<meta name="file-(module|rhino)" content="\.\/(assets\/[a-z]+\.(\w{12})\.bin)">/g)) {
  const blob = fs.readFileSync(path.join(model, relative));
  if (crypto.createHash("sha256").update(blob).digest("hex").slice(0, 12) !== digest)
    throw Error("Rhino vendor mismatch");
  links[key] = "../model/" + relative;
  files += `<script type="application/octet-stream" id="file-${key}">${blob.toString(
    "base64",
  )}</script>\n`;
}
if (!links.module || !links.rhino) throw Error("Build the model tool first.");
const study = path.join(model, "../study");
for (const [, key, relative, digest] of fs
  .readFileSync(path.join(study, "index.html"), "utf8")
  .matchAll(
    /<meta name="file-(ocr|ocrworker|scalar|en)" content="\.\/(assets\/[a-z]+\.(\w{12})\.bin)">/g,
  )) {
  const blob = fs.readFileSync(path.join(study, relative));
  if (crypto.createHash("sha256").update(blob).digest("hex").slice(0, 12) !== digest)
    throw Error("OCR vendor mismatch");
  links[key] = "../study/" + relative;
  files += `<script type="application/octet-stream" id="file-${key}">${blob.toString(
    "base64",
  )}</script>\n`;
}
if (!links.en || !links.scalar || !links.ocr || !links.ocrworker)
  throw Error("Build study assets first.");
let metas = "";
const circuits = require("./circuits.cjs");
for (const info of circuits.items) {
  const rel = "assets/" + info.file;
  const blob = fs.readFileSync(path.resolve(base, "../../public/campus-lab/studio", rel));
  circuits.validate(info, blob);
  fs.mkdirSync(path.join(siteStudio, "assets"), { recursive: true });
  fs.writeFileSync(path.join(siteStudio, rel), blob);
  links[info.id] = "../studio/" + rel;
  metas += `<meta name="file-${info.id}" content="./${rel}">\n`;
  files += `<script type="application/octet-stream" id="file-${info.id}">${blob.toString(
    "base64",
  )}</script>\n`;
}
function bundle(file, define = {}) {
  return es.buildSync({
    absWorkingDir: base,
    tsconfigRaw: { compilerOptions: {} },
    entryPoints: ["studio/" + file],
    define,
    target: ["chrome101", "safari16.4", "firefox113"],
    minify: true,
    charset: "utf8",
    format: "iife",
    bundle: true,
    legalComments: "inline",
    write: false,
  }).outputFiles[0].text;
}
const pocketCode = bundle("pocket-app.js")
  .replace(/<\/script/gi, "<\\/script")
  .replaceAll("\r\n", "\n");
const paperCss = load("pocket-print.css");
const pocket = {
  code: pocketCode,
  css: es.transformSync(load("pocket.css") + "\n" + paperCss, { loader: "css", minify: true }).code,
  hash: crypto.createHash("sha256").update(pocketCode).digest("base64"),
};
const code = bundle("main.js", {
  __POCKET_ASSETS__: JSON.stringify(pocket),
  __LAB_NOTICES__: JSON.stringify(require("./notices.cjs")("studio")),
  __VENDOR_PATHS__: JSON.stringify(links),
  __DRAW_WORKER__: JSON.stringify(bundle("ortho-worker.js")),
  __ROOM_WORKER__: JSON.stringify(bundle("room-worker.js")),
});
const template = load("index.html")
  .replace("/*style*/", () => load("styles.css") + "\n" + paperCss)
  .replace("/*script*/", () => code.replace(/<\/script/gi, "<\\/script"));
for (const web of [true, false]) {
  const csp =
    "default-src 'none'; script-src 'unsafe-inline' 'wasm-unsafe-eval' blob:; worker-src blob:; child-src blob:; img-src data: blob:; media-src blob: data:; style-src 'unsafe-inline'; base-uri 'none'; object-src 'none'; form-action 'none'; connect-src " +
    (web ? "'self' " : "") +
    "blob: data:";
  let result = template.replace(
    "<!--policy-->",
    () => `<meta http-equiv="Content-Security-Policy" content="${csp}">`,
  );
  if (web) result = result.replace("</head>", () => metas + "</head>");
  if (!web)
    result = result
      .replace("</head>", () => files + "</head>")
      .replaceAll("../index.html", "./开始试用.html")
      .replaceAll("../guide/index.html", "./五专业上手卡.html")
      .replaceAll("../study/index.html", "./课件研读.html")
      .replaceAll("../model/index.html", "./犀牛模型台.html");
  const name = web ? "index.html" : "专业工作室.html",
    dir = web ? siteStudio : out;
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, name), result);
  console.log("studio", name, Buffer.byteLength(result), "bytes");
}
