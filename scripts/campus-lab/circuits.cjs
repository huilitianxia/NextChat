// Only the three finished classroom circuits and numeric AC results are distributed.
// The matching network values are R=1000 ohms, C=100 nF, L=10 mH where applicable.
const assert = require("node:assert/strict");
const { createHash } = require("node:crypto");
const hash = (b) => createHash("sha256").update(b).digest("hex");
const items = [
  {
    file: "circuitlow.01360f63596f.bin",
    digest: "01360f63596f1f6823ccc42a7130f7460f3c5a75d5e4cc74b79d317a28ec8340",
    size: 85301,
    id: "circuitlow",
    kind: "low",
    board: "9ceb4a43cb2f1975de40ee88bd9bb63520cdae4f1236ed27ebbe35bf66bf294a",
  },
  {
    file: "circuithigh.10d7cd072cc0.bin",
    digest: "10d7cd072cc0ebd291eda1fa66663a4ff1dad4061f22835daa81c3b81c069299",
    size: 84827,
    id: "circuithigh",
    kind: "high",
    board: "36591eb2c7fecc87e37fa9577530fff7ebff3dc693551e8d1a8b9483f03d9129",
  },
  {
    file: "circuitband.1e29dbed405e.bin",
    digest: "1e29dbed405e922a016917832096e137f1d3db41411bd8121655588c792ea641",
    size: 93645,
    id: "circuitband",
    kind: "band",
    board: "89dfdb922eeda0d32c01e8e89dd933ca568c81c0a2cd914bf38148d2f98dfd77",
  },
];
function validate(info, bytes) {
  assert.equal(bytes.length, info.size);
  assert.equal(hash(bytes), info.digest);
  const { kind, board, sweep } = JSON.parse(require("node:zlib").gunzipSync(bytes).toString());
  const raw = Buffer.from(board, "base64");
  assert(raw.toString("ascii", 0, 40).startsWith("MSMCompressedElectronicsWorkbenchXML"));
  assert.equal(hash(raw), info.board);
  assert.equal(kind, info.kind);
  assert.equal(sweep.length, 321);
  let last = 0;
  for (const [f, a] of sweep) {
    assert(f > last && a > 0 && a <= 1.000001);
    const w = 2 * Math.PI * f;
    const tangent = kind === "band" ? (w * 0.01 - 1 / (w * 1e-7)) / 1000 : w * 0.0001;
    const theory = (kind === "high" ? tangent : 1) / Math.hypot(1, tangent);
    assert(Math.abs(theory - a) < 1e-10);
    last = f;
  }
}
module.exports = { items, validate };
