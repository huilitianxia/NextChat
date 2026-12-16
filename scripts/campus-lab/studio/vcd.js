import { need, number } from "./base.js";
import { textRows } from "./office.js";
const names = ["A", "B", "C", "D"];
const scales = { s: 1e9, ms: 1e6, us: 1e3, ns: 1, ps: 1e-3, fs: 1e-6 };
const targets = new Set([...names, "Y", "clk", "rst", "en", "Q"]);
const normalize = (v, n) => v.toLowerCase().padStart(n, /^[xz]/i.test(v) ? v[0].toLowerCase() : "0");
export function sampleTask(mode = "logic") {
  if (mode === "logic") return { mode, inputs: names.slice(0, 3), values: [0, 0, 0, 1, 0, 1, 1, 1] };
  let y = 0;
  const seq = Array.from({ length: 16 }, (_, i) => {
    const rst = +(i === 0 || i === 12),
      en = +![3, 9].includes(i);
    y = rst ? 0 : en ? (y + 1) % 6 : y;
    return [i, rst, en, y];
  });
  return { mode, seq };
}
export function expectedFromTable(text) {
  const [labels, ...rows] = textRows(text);
  if (labels?.join(",") === "edge,rst,en,Q_after") {
    need(rows.length === 16, "计数器参考表需要 16 拍。");
    const seq = rows.map((a, i) => {
      const v = a.map(number);
      need(
        v.length === 4 &&
          v[0] === i &&
          [0, 1].includes(v[1]) &&
          [0, 1].includes(v[2]) &&
          Number.isInteger(v[3]) &&
          v[3] >= 0 &&
          v[3] <= 15,
        "第 " + (i + 1) + " 拍数据不符合本页计数器格式。",
      );
      return v;
    });
    return { mode: "counter", seq };
  }
  const inputs = labels?.slice(1, -1) || [],
    n = inputs.length;
  need(
    n >= 2 &&
      n <= 4 &&
      inputs.every((k, i) => k === names[i]) &&
      labels.at(-1) === "Y" &&
      rows.length === 2 ** n,
    "请打开「组合逻辑」或「计数器时序」下载包里的 expected.csv。",
  );
  const values = rows.map((a, i) => {
    need(
      a.length === n + 2 &&
        number(a[0]) === i &&
        a.slice(1, -1).join("") === i.toString(2).padStart(n, "0") &&
        [0, 1].includes(number(a.at(-1))),
      "参考表第 " + (i + 1) + " 行的输入、序号或 Y 不完整。",
    );
    return number(a.at(-1));
  });
  return { mode: "logic", inputs, values };
}
// This is a compact educational reader for the supplied testbenches, not an HDL simulator.
export function vcdText(raw) {
  const tokens = raw
    .replace(/^\ufeff/, "")
    .trim()
    .split(/\s+/);
  need(tokens.length < 390000, "波形事件太多，请截取一次练习的时间段。");
  const fields = new Map(),
    signals = new Map(),
    scope = [];
  let tick = 0,
    end = 0,
    units = 0,
    header = true,
    changes = 0;
  function step(id, val) {
    const output = fields.get(id);
    if (!output) return;
    need(val.length <= 32, "总线宽度超出本练习的 32 位上限。");
    need(++changes <= 95000, "波形过长，请导出 95,000 次跳变以内的练习片段。");
    val = normalize(val, output.width);
    need(val.length === output.width, "总线数值位数与声明不符。");
    if (output.events.at(-1)?.[0] === tick) output.events.at(-1)[1] = val;
    else output.events.push([tick, val]);
  }
  for (let i = 0; i < tokens.length; i++) {
    const k = tokens[i];
    if (k[0] === "$") {
      if (["$dumpvars", "$dumpall", "$dumpoff", "$dumpon", "$end"].includes(k)) continue;
      const j = tokens.indexOf("$end", i + 1);
      need(j > i, "VCD 头部不完整。");
      if (k === "$timescale") {
        const a = tokens
          .slice(i + 1, j)
          .join("")
          .toLowerCase()
          .match(/^(1|10|100)(fs|ps|ns|us|ms|s)$/);
        need(a, "暂不支持这份文件里的时间单位。");
        units = Number(a[1]) * scales[a[2]];
      }
      if (k === "$scope") scope.push(tokens[i + 2]);
      if (k === "$upscope") scope.pop();
      if (k === "$enddefinitions") header = false;
      if (k === "$var") {
        const n = +tokens[i + 2],
          id = tokens[i + 3],
          label = tokens[i + 4]?.replace(/^\\/, "").split("[")[0];
        if (targets.has(label) && n > 0 && n <= 32 && Number.isInteger(n)) {
          if (!fields.has(id)) fields.set(id, { width: n, events: [] });
          const which = scope[scope.length - 1],
            score =
              (which === "class_counter_tb" || which === "class_logic_tb" ? 10000 : 0) - scope.length;
          if (!signals.has(label) || signals.get(label).score < score)
            signals.set(label, { ...fields.get(id), score });
        }
      }
      i = j;
    } else if (k[0] === "#") {
      need(
        /^\d+$/.test(k.slice(1)) && Number.isSafeInteger(+k.slice(1)) && +k.slice(1) >= end,
        "VCD 时间行无效，请重新导出。",
      );
      end = +k.slice(1);
      tick = end * units;
    } else if (!header) {
      if (/^[01xXzZ]/.test(k)) step(k.slice(1), k.slice(0, 1));
      else if (/^[bB][10xXzZ]+$/.test(k)) step(tokens[++i], k.slice(1));
      else if (/^[rRsS]/.test(k)) i++;
    }
  }
  need(
    !header && units > 0 && end > 0 && signals.size && changes > 0,
    "没有找到练习信号。请用本页提供的测试文件重新仿真并保存标准 VCD。",
  );
  return { signals, units, duration: end * units };
}
export function compareVcd(task, vcd) {
  const logic = task.mode === "logic",
    inputs = logic ? task.inputs : ["clk", "rst", "en"],
    out = logic ? "Y" : "Q",
    channels = [...inputs, out];
  if (vcd) {
    const missing = channels.filter((k) => !vcd.signals.get(k)?.events.length);
    need(
      !missing.length,
      "没有读到 " + missing.join("、") + "。请导入同一次练习的 expected.csv，再打开对应的 VCD。",
    );
  }
  const read = (k, t) => {
    const field = vcd.signals.get(k),
      arr = field.events;
    if (t > vcd.duration + 1e-8) return "缺失";
    let lo = 0,
      hi = arr.length;
    while (lo < hi) {
      const mid = Math.floor((lo + hi) / 2);
      if (arr[mid][0] <= t + 1e-9) lo = mid + 1;
      else hi = mid;
    }
    if (!lo) return "未知";
    const bits = arr[lo - 1][1];
    return /[xz]/.test(bits) ? bits : parseInt(bits, 2);
  };
  const rows = (logic ? task.values : task.seq).map((a, i) => {
    // Stable middle of each vector, or 1 ns after the generated rising edge.
    const time = i * 10 + (logic ? 5 : 6),
      ref = logic
        ? [...i.toString(2).padStart(inputs.length, "0").split("").map(Number), a]
        : [1, ...a.slice(1)];
    const actual = vcd ? channels.map((k) => read(k, time)) : ref;
    const off = ref.findIndex((v, i) => v !== actual[i]);
    const status = !vcd
      ? "参考"
      : off < 0
      ? "一致"
      : actual[off] === "缺失"
      ? "时间不够"
      : off < inputs.length
      ? "输入 " + channels[off] + " 不一致"
      : "输出 " + out + " 不一致";
    return { time, ref, actual, off, status };
  });
  return {
    logic,
    channels,
    rows,
    first: rows.findIndex((r) => r.off >= 0),
    count: rows.filter((row) => row.off >= 0).length,
  };
}
