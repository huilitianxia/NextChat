// One identical offline player for both the course reader and the studios.
// Hash the actual escaped, LF-normalized inline script for the downloaded file.
const fs = require("node:fs"),
  path = require("node:path"),
  crypto = require("node:crypto"),
  es = require("esbuild");
const source = es.buildSync({
  absWorkingDir: path.resolve(__dirname, ".."),
  tsconfigRaw: { compilerOptions: {} },
  entryPoints: ["studio/pocket-app.js"],
  target: ["chrome101", "safari16.4", "firefox113"],
  minify: true,
  charset: "utf8",
  format: "iife",
  bundle: true,
  legalComments: "inline",
  write: false,
}).outputFiles[0].text;
const code = source.replace(/<\/script/gi, "<\\/script").replaceAll("\r\n", "\n");
const styles = ["pocket.css", "pocket-print.css"]
  .map((name) => fs.readFileSync(path.join(__dirname, name), "utf8"))
  .join("\n");
module.exports = {
  code,
  css: es.transformSync(styles, { loader: "css", minify: true }).code,
  hash: crypto.createHash("sha256").update(code).digest("base64"),
};
