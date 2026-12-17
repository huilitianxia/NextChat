import { need, tableHTML, button, fmt } from "./base.js";
import { identifyStarter } from "./bench.js";

// Only the two RC topologies and the series RLC exercise are accepted. This
// parser does not run a simulator, follow includes, or evaluate expressions.
const scale = {
  "": 1,
  t: 1e12,
  g: 1e9,
  meg: 1e6,
  k: 1e3,
  m: 1e-3,
  u: 1e-6,
  n: 1e-9,
  p: 1e-12,
  f: 1e-15,
};
const scalar = /^((?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?)(meg|[tgkmunpf])?$/i;
function amount(word, lo = 0, hi = Number.MAX_VALUE, factor = 1) {
  const m = scalar.exec(word);
  need(m, "参数里只能有十进制数、科学计数法或常用 SPICE 后缀。");
  const value = Number((Number(m[1]) * scale[m[2] || ""] * factor).toPrecision(14));
  need(
    Number.isFinite(value) && value >= lo && value <= hi,
    "有参数超出课堂面板的范围，请检查 nF、mH 与 Ω。",
  );
  return value;
}

export function readFilter(raw) {
  need(typeof raw === "string" && raw.length <= 32768, "请选取本工具导出的短网表。");
  const links = new Map();
  let v,
    f,
    ended = false;
  for (const original of raw.split(/\r?\n/)) {
    const line = original
      .trim()
      .toLowerCase()
      .replace(/[ \t]+/g, " ");
    if (!line || line.startsWith("*")) continue;
    need(!ended && line.length < 320, "请检查网表结尾，单个文件仅能包含一套课堂电路。");
    const [id, a, b, c, ...extra] = line.split(" ");
    if (line === ".end") {
      ended = true;
      continue;
    }
    if (id === ".ac" && a === "dec" && extra.length === 1) {
      amount(b, 1);
      amount(c, Number.MIN_VALUE);
      amount(extra[0], Number.MIN_VALUE);
      continue;
    }
    if (id === ".tran" && !c) {
      amount(a, Number.MIN_VALUE);
      amount(b, Number.MIN_VALUE);
      continue;
    }
    if (id === "v1") {
      const source = /^v1 in 0 ac 1 sin\s*\(\s*0\s+([^\s()]+)\s+([^\s()]+)\s*\)$/.exec(line);
      need(source && v === undefined, "仅支持一个 V1，使用面板的 AC 1 和零偏置正弦信号。");
      v = amount(source[1], 0.1, 10);
      f = amount(source[2], 0.001, 2e7);
      continue;
    }
    need(
      ["l1", "r1", "c1"].includes(id) && !links.has(id) && c && !extra.length,
      "只读本工作台的三个滤波模板。请移除其他元件、指令或多余字段。",
    );
    links.set(id, { nodes: [a, b].sort().join("-"), value: c });
  }
  need(
    v !== undefined && ended && links.has("r1") && links.has("c1"),
    "缺少电源、R1、C1 或 .end。请下载课堂网表后再试。",
  );
  const signature = ["r1", "c1", "l1"].map((k) => links.get(k)?.nodes || "").join("|");
  const kind =
    signature === "in-out|0-out|"
      ? "low"
      : signature === "0-out|in-out|"
      ? "high"
      : signature === "0-out|mid-out|in-mid"
      ? "band"
      : null;
  need(kind, "接线与课堂模板不符。保留 in、mid、out 和地 0 的命名。");
  return {
    kind,
    r: amount(links.get("r1").value, 10, 100000),
    c: amount(links.get("c1").value, 1, 1000, 1e9),
    l: kind === "band" ? amount(links.get("l1").value, 0.1, 500, 1000) : 10,
    v,
    f,
  };
}

export async function previewCircuit(ctx, file) {
  const s = ctx.session,
    starter = /\.ms14$/i.test(file.name);
  need(
    file.size > 0 && file.size <= (starter ? 512 * 1024 : 32768),
    "请选择本工具的 .ms14 初始工程或 32 KB 以内的 .cir 网表。",
  );
  const read = starter ? await identifyStarter(file) : readFilter(await file.text());
  if (!ctx.current(s)) return;
  const fields = [
    ["kind", "电路类型"],
    ["r", "电阻 / Ω"],
    ["c", "电容 / nF"],
    ["l", "电感 / mH"],
    ["v", "输入峰值 / V"],
    ["f", "频率 / Hz"],
  ];
  const show = (p, k) =>
    k === "kind"
      ? { low: "RC 低通", high: "RC 高通", band: "RLC 带通" }[p.kind]
      : k === "l" && p.kind !== "band"
      ? "—"
      : fmt(p[k], 9);
  ctx.modal(
    "checkNet",
    starter ? "识别到本工作台的初始工程" : "核对网表参数",
    `<p>${
      starter
        ? "文件与原始样例逐字节相同，将使用样例参数。"
        : "按元件接线识别电路，只读取 R、C、L 和信号源。扫频与时间步长由网页重新计算。"
    }</p>
   ${tableHTML(
     ["参数", "当前", "文件"],
     fields.map(([k, label]) => [label, show(s.p, k), show(read, k)]),
   )}
   <p class="hint">确认后替换当前元件值，清除旧扫频对照。原文件不变。</p>
   <div class="dlgFoot">${
     button("close", "取消", "quiet") + button("applyNetwork", "用文件参数重算", "primary", "check")
   }</div>`,
  );
  ctx.setHandler((k) => {
    if (k !== "applyNetwork" || !ctx.current(s)) return;
    const next = {
      ...s,
      p: { ...s.p, ...read, tab: "gain" },
      origin: starter ? "sample" : "imported",
      compare: null,
    };
    ctx.def.calc(next);
    ctx.checkpoint();
    Object.assign(s, next);
    ctx.close();
    ctx.update(true);
    ctx.focusTo("figure");
    ctx.notice("已更新。可以改动元件，再下载当前 .cir 文件。");
  });
}
