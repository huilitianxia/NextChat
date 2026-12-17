// Build-time only. Reuse the real exercise generators instead of maintaining
// separate hand-written approximations of the circuits, curves and molecule.
const path = require("node:path");
const es = require("esbuild");
const assert = require("node:assert/strict");
const source = path.join(__dirname, "../studio");
const code = es.buildSync({
  stdin: {
    contents: [
      "pharm",
      "signals",
      "power",
      "vcd",
      "digital",
      "plot",
      "molecules",
      "mol-format",
      "office",
    ]
      .map((x) => "export * from './" + x + ".js'")
      .join("\n"),
    resolveDir: source,
  },
  platform: "node",
  bundle: true,
  format: "cjs",
  write: false,
  logLevel: "silent",
  define: { __DRAW_WORKER__: '""', __ROOM_WORKER__: '""', __VENDOR_PATHS__: "{}" },
}).outputFiles[0].text;
const lib = { exports: {} };
new Function("require", "module", "exports", code)(require, lib, lib.exports);
const defs = lib.exports;
const curve = defs.pharm.find((d) => d.id === "curve").initial();
const mol = defs.molecules.calc(defs.molecules.initial());
const syslab = defs.power.find((d) => d.id === "syslab"),
  step = syslab.calc(syslab.initial());
const net = defs.analog.calc(defs.analog.initial()).net;
const logic = defs.digital.find((d) => d.id === "logic"),
  state = logic.initial(),
  sourceCode = defs.logicFiles(state, logic.calc(state));
const answer = sourceCode["expected.csv"];
const task = defs.expectedFromTable(answer);
const signals = [...task.inputs, "Y"];
const vcd = [
  "$timescale 1ns $end",
  "$scope module class_logic_tb $end",
  ...signals.map((name, i) => "$var wire 1 p" + i + " " + name + " $end"),
  "$upscope $end",
  "$enddefinitions $end",
  ...task.values.flatMap((bit, i) => {
    const bits = i.toString(2).padStart(task.inputs.length, "0") + bit;
    return ["#" + i * 10, ...signals.map((_, j) => bits[j] + "p" + j)];
  }),
  "#" + task.values.length * 10,
  "",
].join("\n");
assert(defs.compareVcd(task, defs.vcdText(vcd)).rows.every((r) => r.status === "一致"));
const csv = (rows) => "\uFEFF" + defs.csv(rows);
const sample = {
  circuit: { "filter.cir": net },
  molecule: {
    "water.mol": defs.molfile(mol.tables[0].rows, mol.bonds),
    "water.xyz":
      "3\nClassroom coordinates in angstrom\n" +
      mol.tables[0].rows.map((r) => r.join(" ")).join("\n") +
      "\n",
  },
  curve: { "药时曲线-示例.csv": csv([["时间 (h)", "浓度 (mg/L)"], ...curve.rows]) },
  step: {
    "class_step.jl": step.jl,
    "class_step.csv": csv([["time_s", "output"], ...step.tables[1].rows.map((v) => v.slice(0, 2))]),
  },
  logic: {
    "class_logic.v": sourceCode["class_logic.v"],
    "expected.csv": answer,
    "示例波形.vcd": vcd,
  },
  plot: {
    "两列作图-示例.csv": csv([
      ["时间 (min)", "读数 (mV)"],
      [0, 1.1],
      [1, 2.4],
      [2, 3.4],
      [3, 5.0],
      [4, 5.8],
      [5, 7.2],
      [6, 8.2],
    ]),
  },
};
module.exports = { sample, curve, step: defs.stepY, sourceCode, csv };
