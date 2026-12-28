// Run after prepare-campus-assets.mjs. These are real DXF and DWG reads,
// with no campus account, model requests or student drawings.
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import {
  DxfReader,
  DwgWriter,
  ACadVersion,
  Line,
  XYZ,
  CadDocument,
  Point,
  TextEntity,
  BlockRecord,
  Insert,
} from "@node-projects/acad-ts";
import {
  parseCad,
  bounds,
  defaults,
  DrawingError,
} from "../public/campus-lab/cad/core.mjs";
import { describe, fit, render } from "../public/campus-lab/cad/drawing.mjs";
const sample = new Uint8Array(
  await readFile(
    new URL("../public/campus-lab/cad/example.dxf", import.meta.url),
  ),
);
const sampleDoc = DxfReader.readFromStream(sample);
const source = parseCad(sample, "dxf");
assert.equal(source.kind, "DXF");
assert.equal(source.unit, "毫米");
assert.equal(source.entities, 60);
assert.equal(source.texts.length, 6);
assert.equal(source.layers.find((l) => l.name === "辅助线").hidden, true);
assert.deepEqual(source.skipped, []);
assert.ok(source.paths.some((p) => p.lines[0].length > 25));
for (const version of ["AC1021", "AC1024", "AC1027", "AC1032"]) {
  sampleDoc.header.version = ACadVersion[version];
  sampleDoc.layers.get("辅助线").isOn = false;
  const bytes = new Uint8Array(DwgWriter.writeToBuffer(sampleDoc));
  assert.match(new TextDecoder().decode(bytes.subarray(0, 6)), /^AC10/);
  const dwg = parseCad(bytes, "dwg");
  assert.equal(dwg.version, version);
  assert.equal(dwg.entities, source.entities);
  assert.equal(dwg.layers.find((l) => l.name === "辅助线").hidden, true);
  assert.equal(dwg.paths.length, source.paths.length);
  assert.equal(dwg.unit, "毫米");
  const text = describe(dwg, defaults(dwg));
  assert.match(text, /12000/);
  assert.match(text, /公共阅览区/);
  assert.doesNotMatch(text, /辅助线/);
  assert.ok(describe(dwg, defaults(dwg), 640).length <= 640);
  assert.ok(dwg.ext.every((v, i) => Math.abs(v - source.ext[i]) < 1e-5));
  assert.equal(bounds(dwg, new Set()), null);
  const layer = dwg.layers.findIndex((l) => l.name === "庭院");
  const garden = describe(dwg, new Set([layer]));
  assert.match(garden, /庭院/);
  assert.doesNotMatch(garden, /公共阅览区/);
  let lines = 0,
    texts = 0;
  const ctx = new Proxy(
    {},
    {
      get:
        (_, k) =>
        (...args) => {
          if (k === "lineTo") lines++;
          if (k === "fillText") texts++;
          for (const arg of args)
            if (typeof arg === "number") assert(Number.isFinite(arg));
        },
    },
  );
  render(ctx, dwg, defaults(dwg), fit(dwg.ext, 780, 510), 780, 510);
  assert.ok(lines > 200 && texts > 0);
  console.log(
    "PASS",
    version,
    dwg.entities,
    "entities,",
    lines,
    "line segments,",
    texts,
    "text labels",
  );
}
const doc = new CadDocument();
const block = new BlockRecord("Furniture");
doc.blockRecords.add(block);
const line = new Line();
line.startPoint = new XYZ(0, 0, 0);
line.endPoint = new XYZ(500, 0, 0);
block.entities.add(line);
const ref = new Insert(block);
ref.insertPoint = new XYZ(3000, 100, 0);
ref.xScale = 2;
ref.rotation = Math.PI / 2;
doc.modelSpace.entities.add(ref);
const t = new TextEntity();
t.value = "楼层";
t.insertPoint = new XYZ(10, 75, 0);
t.height = 75;
doc.modelSpace.entities.add(t);
doc.modelSpace.entities.add(new Point(new XYZ(300, 200, 0)));
doc.header.version = ACadVersion.AC1032;
const withBlock = parseCad(new Uint8Array(DwgWriter.writeToBuffer(doc)), "dwg");
const p = withBlock.paths.find((p) => !p.label && p.lines[0].length === 4)
  .lines[0];
assert.ok(
  withBlock.paths.some((p) => !p.label && p.lines[0].join(",") === "300,200"),
);
assert.ok(p.every((n, i) => Math.abs(n - [3000, 100, 3000, 1100][i]) < 0.0001));
assert.equal(withBlock.blocks.length, 1);
assert.match(describe(withBlock, defaults(withBlock)), /楼层/);
console.log("PASS rotated and scaled DWG block, text");
for (const k of ["dwg", "dxf"]) {
  for (const input of [
    "%PDF-1.7",
    "not a drawing",
    "<script>alert(1)</script>",
    "",
  ]) {
    assert.throws(
      () => parseCad(new TextEncoder().encode(input), k),
      DrawingError,
    );
  }
}
assert.throws(() => parseCad(sample, "dwg"), DrawingError);
console.log(
  "PASS invalid headers, extension mismatch, hidden and filtered layers",
);
