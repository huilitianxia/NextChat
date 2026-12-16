import { esc, button, save, choose, slider } from "./base.js";
import { svg, rect, line, txt, dot, tint, clay, pathLine, polygon } from "./charts.js";
import { trace, sendLogic } from "./trace.js";
import { expectedFromTable } from "./vcd.js";
import { csv, zipFiles } from "./office.js";
const qRefs = [
  [
    "https://docs.altera.com/r/docs/683463/25.3/quartus-prime-pro-edition-user-guide/managing-logic-design-files",
    "Altera · 管理 Quartus 逻辑设计文件",
  ],
  [
    "https://resources.altera.com/quartushelp/26.1/hdl/vlog/vlog_list_support.htm",
    "Quartus · Verilog HDL 支持",
  ],
  [
    "https://www.allaboutcircuits.com/textbook/digital/chpt-8/karnaugh-maps-truth-tables-boolean-expressions/",
    "真值表与卡诺图",
  ],
];
const intro =
  "面向 Quartus 的 Verilog HDL 教学源码，硬件引脚、器件与时钟约束需按课程板卡设置。页面展示逻辑推演，不代替编译或硬件验证。";
const inOrder = (n) => "ABCD".slice(0, n).split("");
const bin = (n, k) => n.toString(2).padStart(k, "0");
const combos = (n) => Array.from({ length: 2 ** n }, (_, i) => i);
const truthCases = {
  vote: ["三人表决 · 过半通过", 3, (x) => x.split("1").length >= 3],
  xor: ["两位异或 · 不同亮灯", 2, (x) => x[0] !== x[1]],
  mux: ["二选一 · A 作选择端", 3, (x) => (x[0] === "0" ? x[1] === "1" : x[2] === "1")],
  parity: ["四位奇校验 · 奇数个 1", 4, (x) => (x.split("1").length - 1) % 2 === 1],
};
function fromCase(id) {
  const [, n, fn] = truthCases[id];
  return combos(n).map((i) => Number(fn(bin(i, n))));
}
function formatTerm(q, n, verilog = false) {
  const out = [];
  for (let i = 0; i < n; i++)
    if (q[i] !== "-") out.push((q[i] === "0" ? (verilog ? "~" : "¬") : "") + "ABCD"[i]);
  return out.length ? out.join(verilog ? " & " : " · ") : verilog ? "1'b1" : "1";
}
// Enumerate all cubes for 2–4 inputs, then cover the true minterms with a
// minimum number of prime implicants. Break ties by literal count.
export function minimize(values, n) {
  const ids = combos(n),
    min = ids.filter((i) => values[i] === 1);
  let target = 0;
  for (const id of min) target |= 1 << id;
  const valid = [];
  for (let c = 0; c < 3 ** n; c++) {
    const pattern = c.toString(3).padStart(n, "0").replaceAll("2", "-");
    const terms = ids.filter((i) =>
      [...bin(i, n)].every((ch, k) => pattern[k] === "-" || ch === pattern[k]),
    );
    if (!terms.every((i) => values[i])) continue;
    const mask = terms.reduce((v, i) => v | (1 << i), 0);
    valid.push({ pattern, mask, terms, size: pattern.replaceAll("-", "").length });
  }
  const primes = valid.filter((a) => !valid.some((b) => b !== a && (b.mask & a.mask) === a.mask));
  const memory = new Map();
  function pick(left) {
    if (!left) return { selected: [], cost: 0 };
    if (memory.has(left)) return memory.get(left);
    const bit = left & -left;
    let best = { cost: Infinity };
    for (const p of primes) {
      if (!(bit & p.mask)) continue;
      const next = pick(left & ~p.mask),
        cost = 100 + p.size + next.cost;
      if (cost < best.cost) best = { cost, selected: [p, ...next.selected] };
    }
    memory.set(left, best);
    return best;
  }
  const selected = pick(target).selected;
  const expr = selected.map((a) => formatTerm(a.pattern, n)).join(" + ") || "0";
  const verilog =
    selected.map((a) => "(" + formatTerm(a.pattern, n, true) + ")").join(" | ") || "1'b0";
  return { min, selected, expr, verilog };
}
function diagram(s, q) {
  const n = +s.p.bits,
    names = inOrder(n),
    ny = n <= 3 ? 1 : 2,
    nx = n - ny,
    seq = (m) => (m === 1 ? [0, 1] : [0, 1, 3, 2]);
  const w = nx === 1 ? 92 : 74,
    h = ny === 1 ? 77 : 52,
    x0 = 81,
    y0 = 72;
  const sel = q.selected[+s.block],
    paint = (k) => (sel ? sel.terms.includes(k) : s.values[k] === 1);
  let body =
    rect(0, 0, 680, 314, "#f4f7f4", 14) +
    txt(20, 28, "卡诺图  ·  点格子改输出", 16, tint, "start", 660);
  body +=
    txt(x0 - 17, y0 - 22, names.slice(ny).join(""), 15, "#42685d", "end") +
    txt(40, y0 + 6, names.slice(0, ny).join(""), 15, "#42685d", "middle");
  seq(nx).forEach(
    (v, i) => (body += txt(x0 + (i + 0.5) * w, y0 - 13, bin(v, nx), 16, "#526e64", "middle")),
  );
  seq(ny).forEach((v, j) => {
    const y = y0 + j * h;
    body += txt(x0 - 14, y + h / 2 + 5, bin(v, ny), 15, "#526e64", "end");
    seq(nx).forEach((u, i) => {
      const x = x0 + i * w,
        id = v * 2 ** nx + u,
        on = s.values[id],
        index = id === s.current;
      const fill = paint(id) ? "#197466" : on ? "#aaccbe" : "#ffffff",
        c = paint(id) ? "#ffffff" : "#405751";
      body += `<g role="button" tabindex="0" data-act="cell" data-i="${id}" aria-label="最小项 ${id}，输出 ${on}，点此翻转" class="logicCell">
       ${rect(
         x + 2,
         y + 2,
         w - 4,
         h - 4,
         fill,
         8,
         'stroke="' +
           (index ? "#d36c37" : "#d9e4dd") +
           '" stroke-width="' +
           (index ? "3" : "1") +
           '"',
       )}
       ${txt(x + 8, y + 16, "m" + id, 11.5, c)}${txt(
         x + w / 2,
         y + h / 2 + 9,
         on,
         23,
         c,
         "middle",
         680,
       )}</g>`;
    });
  });
  const bits = bin(s.current, n);
  body += line(410, 20, 410, 290, "#dbe1da") + txt(438, 32, "输入开关", 16, "#436158", "start", 650);
  for (let i = 0; i < n; i++) {
    const y = 75 + i * 49;
    body += txt(441, y + 5, names[i], 17, "#3f5951") + line(515, y, 563, y) + line(563, y, 563, 151);
    body += `<g class="logicCell" role="button" tabindex="0" aria-label="切换输入 ${
      names[i]
    }" data-act="bit" data-i="${i}">
    ${rect(463, y - 15, 62, 30, bits[i] === "1" ? tint : "#d8e1de", 15)}${dot(
      bits[i] === "1" ? 511 : 477,
      y,
      11,
      "white",
    )}
    ${txt(
      bits[i] === "1" ? 479 : 508,
      y + 5,
      bits[i],
      15,
      bits[i] === "1" ? "#fff" : "#4a6259",
      "middle",
    )}</g>`;
  }
  const val = s.values[s.current];
  body +=
    line(563, 151, 601, 151) +
    dot(617, 151, 30, val ? "#f6dca8" : "#dce1db") +
    dot(617, 151, 19, val ? "#db722f" : "#a3afa8") +
    txt(617, 157, val, 19, "#fff", "middle", 650) +
    txt(617, 206, "Y", 17, tint, "middle");
  body += txt(438, 288, bits + "  →  Y = " + val, 19, tint, "start", 650);
  if (ny === 1)
    body += txt(x0, 268, sel ? "高亮当前逻辑项覆盖的格子" : "横轴按格雷码顺序排列", 14, "#557168");
  return svg(680, 314, body, "真值和开关状态");
}
function wave(title, labels, words, n, focus = -1) {
  const h = 62 + labels.length * 33,
    x = 80,
    right = 660,
    w = (right - x) / n;
  let art = rect(0, 0, 680, h, "#f7f8f4", 14) + txt(17, 23, title, 15, "#486357");
  if (focus >= 0) art += rect(x + focus * w, 33, w, h - 41, "#fbe8cc", 2);
  for (let j = 0; j < n; j++) {
    art += line(x + w * j, 31, x + w * j, h - 9, "#dce4dc");
    art += txt(x + w * (j + 0.5), 45, j, 12, "#59726b", "middle");
  }
  labels.forEach((key, i) => {
    const y = 74 + i * 33;
    art += txt(x - 12, y - 5, key, 14, "#385a4e", "end", 600);
    const arr = words[i],
      color = i === labels.length - 1 ? clay : tint;
    if (key === "Q") {
      arr.forEach((v, j) => {
        const pos = x + w * j;
        art +=
          polygon(
            [
              [pos, y - 9],
              [pos + 4, y - 19],
              [pos + w - 4, y - 19],
              [pos + w, y - 9],
              [pos + w - 4, y],
              [pos + 4, y],
            ],
            "#f3e5d7",
            color,
            1,
          ) + txt(pos + w / 2, y - 4, v, 13, color, "middle", 650);
      });
    } else {
      const pts = [];
      arr.forEach((bit, j) => pts.push([x + w * j, y - bit * 18], [x + w * (j + 1), y - bit * 18]));
      art += pathLine(pts, color, 2.1);
    }
  });
  return svg(680, h, art, title);
}
function designFiles(top, code, tb, checks) {
  const readme = [
    "Quartus 课堂文件",
    "",
    "1. 新建项目，按课程要求选择自己的器件或实验板。",
    "2. 将 " + top + ".v 加到工程，顶层实体填写 " + top + "，再分析与综合。",
    "3. " + top + "_tb.v 仅用于仿真。请勿作为综合顶层或添加到硬件设计源文件列表。",
    "4. 在课程指定的 Verilog 仿真器同时编译设计文件和测试文件，选择 " +
      top +
      "_tb 作为仿真顶层。运行到 $finish。",
    "5. 对照 expected.csv 和波形逐项检查。出现 PASS 表示本组向量匹配，不能代替硬件时序和上板验证。",
    "6. 请在单独的练习文件夹运行，测试文件会在运行目录写入 " +
      top +
      ".vcd。旧的同名波形会被替换，请先另存要保留的结果。",
    "7. 打开网页的「仿真回读」，先选 expected.csv，再打开同一次仿真的 .vcd。若仿真器使用其他格式请先导出标准二进制数值的 VCD 文本。",
    "未附引脚、时钟约束或器件设置。网页只生成教学源码和参考值。",
  ].join("\r\n");
  return {
    "先读我.txt": "\uFEFF" + readme,
    [top + ".v"]: code,
    [top + "_tb.v"]: tb,
    "expected.csv": csv(checks),
  };
}
const footerVerilog = `    if (errors == 0) $display("PASS");
    else $display("FAIL %0d", errors);
    $finish;
  end
endmodule
`;
function logicFiles(s, r) {
  const n = +s.p.bits,
    name = inOrder(n),
    wire = name.join(", "),
    expr = r.q.verilog;
  const data = r.tables[0],
    top = "class_logic",
    code = `\x60timescale 1ns/1ps
// A is the most significant bit. Rows are 0 through ${2 ** n - 1}.
module class_logic(input wire ${wire}, output wire Y);
  assign Y = ${expr};
endmodule
`;
  const tb = `\x60timescale 1ns/1ps
module class_logic_tb;
  reg ${wire};
  wire Y;
  integer errors;
  initial begin
    $dumpfile("class_logic.vcd");
    $dumpvars(0, class_logic_tb);
  end
  class_logic dut (${name.map((v) => "." + v + "(" + v + ")").join(", ")}, .Y(Y));
  initial begin
    errors = 0;
${s.values
  .map(
    (y, i) => `    {${wire}} = ${n}'b${bin(i, n)}; #10;
    if (Y !== 1'b${y}) begin $display("row ${i}: expected ${y}, got %b",Y); errors = errors + 1; end`,
  )
  .join("\n")}
${footerVerilog}`;
  return designFiles(top, code, tb, [data.head, ...data.rows]);
}
const exportV = async (files) =>
  save("Quartus-课堂源码.zip", await zipFiles(files), "application/zip");
function hardwareActions(s, r, make) {
  const files = make(s, r),
    v = Object.keys(files).find((k) => k.endsWith(".v"));
  return [
    ["设计文件和仿真 · ZIP", "含 .v 源码、自检 testbench、参考表和中文步骤。", () => exportV(files)],
    [
      "只下载 " + v,
      "用于设计工程。请按课程要求选器件，另配引脚和时钟。",
      () => save(v, files[v], "text/plain"),
    ],
  ];
}
const quartusSteps = [
  "点击「保存结果」下载 ZIP，完整解压。",
  "工程只加入设计文件，名称中有 _tb 的文件留给仿真器。设计模块名就是设计文件去掉 .v 后的名字。",
  "在课程指定的仿真器中加入两个文件，用 _tb 结尾的模块做仿真顶层。查看输出并和 expected.csv 对照。不同版本工具菜单可能略有区别。",
];
function showCode(ctx, code) {
  ctx.modal(
    "code",
    "查看设计与仿真源码",
    `<p class="hint">两个文件用途不同，只有第一个放进综合工程。</p>
 ${Object.keys(code)
   .filter((k) => k.endsWith(".v"))
   .map((k) => `<h3>${k}</h3><pre class="codeBlock">${esc(code[k])}</pre>`)
   .join("")}
 <div class="dlgFoot">${
   button("close", "返回") + button("artifact", "下载完整 ZIP", "primary", "down", 'data-i="0"')
 }</div>`,
    "roomy",
  );
}
const vlinks = () =>
  button("artifact", "下载 Quartus 源码", "primary", "down", 'data-i="0"') +
  button("viewV", "看代码", "outline", "file") +
  button("traceCurrent", "对照仿真", "quiet", "chart");
const logic = {
  id: "logic",
  section: "数电 · Quartus",
  title: "卡诺图与 Verilog",
  short: "组合逻辑",
  settings: "定义真值表",
  intro: "点绿色格子改输出，扳动输入开关看灯亮不亮。最后下载设计文件和自检仿真文件。",
  initial: () => ({
    p: { sample: "vote", bits: "3" },
    current: 3,
    block: -1,
    values: fromCase("vote"),
  }),
  controls: () => [
    choose(
      "sample",
      "示例电路",
      Object.entries(truthCases)
        .map(([k, v]) => [k, v[0]])
        .concat([["manual", "自定义真值表"]]),
    ),
    choose(
      "bits",
      "输入数",
      [
        ["2", "两输入"],
        ["3", "三输入"],
        ["4", "四输入"],
      ],
      "改变输入数会清空输出列，重新开始填表。",
    ),
  ],
  changed(k, { session: s }) {
    if (k === "sample" && s.p.sample !== "manual") {
      s.p.bits = String(truthCases[s.p.sample][1]);
      s.values = fromCase(s.p.sample);
      s.current = 0;
      s.origin = "sample";
    }
    if (k === "bits") {
      s.p.sample = "manual";
      s.values = combos(+s.p.bits).map(() => 0);
      s.current = 0;
      s.origin = "entered";
    }
    s.block = -1;
  },
  refs: [
    ...qRefs,
    [
      "https://www.allaboutcircuits.com/textbook/digital/chpt-8/karnaugh-maps-truth-tables-boolean-expressions/",
      "卡诺图和真值表",
    ],
  ],
  guide: [
    ["先拨开关", "试试 A、B、C 中只有一个为 1 时，三人表决的 Y 会不会亮。", "figure", "去试"],
    [
      "再改真值",
      "点卡诺图格子翻转输出，或在「改真值表」按行填写。观察下方化简式。",
      "action:truth",
      "改真值表",
    ],
    [
      "拿去 Quartus",
      "下载 ZIP。class_logic.v 是设计文件，class_logic_tb.v 用于仿真。",
      "export",
      "下载",
    ],
  ],
  tutorial: quartusSteps,
  boundary: intro,
  quiz: [
    "为什么卡诺图的一行写成 00、01、11、10？",
    ["为了让相邻两格只差一位", "因为 11 小于 10"],
    0,
    "这是格雷码顺序，两侧边界也视为相邻。",
  ],
  calc(s) {
    const n = +s.p.bits,
      q = minimize(s.values, n),
      names = inOrder(n);
    const rows = combos(n).map((i) => [i, ...bin(i, n).split("").map(Number), s.values[i]]);
    const show = `<div class="formulaBlock"><span>Y = </span>${esc(q.expr)}</div>`;
    return {
      title: "卡诺图与输入状态",
      hint: "A 为最高位",
      q,
      viz: diagram(s, q) + show,
      actions: button("truth", "改真值表", "outline", "grid") + vlinks(),
      tail: `<p class="hint">点下面的项在图中看覆盖范围。</p><div class="actions">${
        q.selected
          .map((v, i) =>
            button(
              "group",
              formatTerm(v.pattern, n),
              s.block === i ? "tight" : "outline",
              "",
              'data-i="' + i + '"',
            ),
          )
          .join("") || "无高电平项"
      }</div>`,
      metrics: [
        ["当前输入", bin(s.current, n)],
        ["输出 Y", s.values[s.current]],
        ["高电平行数", q.min.length, "/ " + s.values.length],
      ],
      insight:
        "表达式里的 ¬ 表示取反，· 表示与，+ 表示或。橙框是当前输入，绿色区域表示值为 1 的格子。",
      after: `<section class="panel appendPlot">${wave(
        "逐行检查 · 每列对应一个输入组合",
        [...names, "Y"],
        [...names.map((_, i) => rows.map((r) => r[i + 1])), s.values],
        rows.length,
        s.current,
      )}</section>`,
      steps: [
        [
          "按二进制行号记录",
          "输出为 1 的行号是 " + (q.min.join("、") || "空集") + "。",
          "二进制顺序按 A 到 " + names.at(-1) + "。卡诺图按格雷码排列。",
        ],
        [
          "找可以合并的格子",
          "Y = " + q.expr,
          "枚举 2 至 4 输入的可合并项，先最少项数，再最少文字数。未使用无关项。",
        ],
        [
          "代入 Verilog",
          "assign Y = " + q.verilog + ";",
          "下载的测试文件会逐行比对原始真值，网页没有连接实体开发板。",
        ],
      ],
      tables: [
        { name: "真值表", head: ["行", ...names, "Y"], rows },
        {
          name: "化简项",
          head: ["逻辑项", "覆盖行"],
          rows: q.selected.map((v) => [formatTerm(v.pattern, n), v.terms.join(", ")]),
        },
      ],
    };
  },
  files: (s, r) => hardwareActions(s, r, logicFiles),
  mounted(ctx) {
    document.querySelectorAll(".logicCell").forEach(
      (el) =>
        (el.onkeydown = (e) => {
          if (e.key === "Enter" || e.key === " ") {
            e.preventDefault();
            this.action(el.dataset.act, el, ctx);
          }
        }),
    );
  },
  action(k, b, ctx) {
    const s = ctx.session,
      i = +b.dataset.i,
      n = +s.p.bits;
    if (k === "traceCurrent")
      return sendLogic(expectedFromTable(logicFiles(s, ctx.result)["expected.csv"]), s.origin);
    if (k === "viewV") return showCode(ctx, logicFiles(s, ctx.result));
    if (k === "truth") {
      const v = [...s.values];
      ctx.modal(
        "logicTable",
        "改真值表",
        `<p>橙框对应刚才看到的输入。点击每行的输出按钮，0 和 1 立刻互换。</p>
       <div class="logicGrid">${v
         .map(
           (val, i) =>
             `<div class="${i === s.current ? "focusRow" : ""}"><small>m${i}</small><b>${bin(
               i,
               n,
             )}</b><button data-act="flipY" data-i="${i}" class="bitOut" aria-label="第 ${i} 行输出" aria-pressed="${!!val}">${val}</button></div>`,
         )
         .join("")}</div>
       <div class="dlgFoot">${
         button("zero", "全置 0", "quiet") + button("setTruth", "应用表格", "primary", "check")
       }</div>`,
      );
      ctx.setHandler((action, el) => {
        if (action === "flipY") {
          const i = +el.dataset.i;
          v[i] ^= 1;
          el.textContent = v[i];
          el.setAttribute("aria-pressed", !!v[i]);
        }
        if (action === "zero") {
          v.fill(0);
          document.querySelectorAll(".bitOut").forEach((t) => {
            t.textContent = 0;
            t.setAttribute("aria-pressed", false);
          });
        }
        if (action === "setTruth") {
          s.values = v;
          s.p.sample = "manual";
          s.block = -1;
          s.origin = "entered";
          ctx.close();
          ctx.update(true);
        }
      });
      return;
    }
    if (k === "bit") s.current ^= 1 << (n - i - 1);
    else if (k === "cell") {
      s.p.sample = "manual";
      s.values[i] ^= 1;
      s.current = i;
      s.block = -1;
      ctx.change();
    } else if (k === "group") s.block = s.block === i ? -1 : i;
    else return;
    ctx.update(k === "cell");
  },
};
export function countPlan(s) {
  const n = s.p.mod,
    rows = [];
  let q = 0;
  for (let i = 0; i < 16; i++) {
    const before = q,
      reset = s.rst[i],
      enable = s.en[i];
    q = reset ? 0 : enable ? (q + 1) % n : q;
    rows.push([
      i,
      reset,
      enable,
      before,
      q,
      reset ? "同步清零" : !enable ? "保持" : q === 0 ? "回到 0" : "加 1",
    ]);
  }
  return rows;
}
function counterFiles(s, r) {
  const w = Math.ceil(Math.log2(s.p.mod)),
    hi = w - 1,
    m = s.p.mod;
  const design = `\x60timescale 1ns/1ps
// Active-high synchronous reset has priority over enable.
module class_counter(
  input wire clk,
  input wire rst,
  input wire en,
  output reg [${hi}:0] Q
);
  always @(posedge clk) begin
    if (rst) Q <= ${w}'d0;
    else if (en) begin
      if (Q >= ${w}'d${m - 1}) Q <= ${w}'d0;
      else Q <= Q + 1'b1;
    end
  end
endmodule
`;
  const rows = r.tables[0].rows;
  const tb = `\x60timescale 1ns/1ps
module class_counter_tb;
  reg clk, rst, en;
  wire [${hi}:0] Q;
  integer errors;
  initial begin
    $dumpfile("class_counter.vcd");
    $dumpvars(0, class_counter_tb);
  end
  class_counter dut (.clk(clk),.rst(rst),.en(en),.Q(Q));
  initial begin
    clk = 0;
    errors = 0;
${rows
  .map(
    ([i, reset, enable, before, q]) => `    rst = 1'b${reset}; en = 1'b${enable}; #5; clk = 1; #1;
    if (Q !== ${w}'d${q}) begin $display("edge ${i}: expected ${q}, got %d",Q); errors = errors + 1; end
    #4; clk = 0;`,
  )
  .join("\n")}
${footerVerilog}`;
  return designFiles("class_counter", design, tb, [
    ["edge", "rst", "en", "Q_after"],
    ...rows.map((r) => [r[0], r[1], r[2], r[4]]),
  ]);
}
const counter = {
  id: "counter",
  section: "数电 · Quartus",
  title: "计数器时序实验",
  short: "计数器时序",
  settings: "改变时序条件",
  intro: "逐拍验证复位、使能和回零。改变模数，生成同步计数器的 Verilog 与对应的测试文件。",
  initial: () => ({
    p: { mod: 6, cursor: 6 },
    rst: Array.from({ length: 16 }, (_, i) => Number(i === 0 || i === 12)),
    en: Array.from({ length: 16 }, (_, i) => Number(![3, 9].includes(i))),
  }),
  controls: () => [
    slider("mod", "计数模数", 2, 16, 1, "", "模 6 只在 0 到 5 之间循环。"),
    slider(
      "cursor",
      "观察第几拍",
      0,
      15,
      1,
      "",
      "0 号上升沿固定复位。第一拍之前的硬件上电值未指定。",
    ),
  ],
  guide: [
    [
      "看波形",
      "顶部编号对应上升沿。蓝绿色是 rst 和 en 电平，底部 Q 是本拍结束值。",
      "figure",
      "看时序",
    ],
    ["试一次暂停", "移动观察位置，点「翻转使能」，看后面的值如何一起改变。", "set-cursor", "选一拍"],
    ["模拟自检", "下载两个 .v 文件。第一个可综合，第二个只给仿真器使用。", "export", "保存"],
  ],
  quiz: [
    "同一拍 rst 和 en 都为 1 时，下一状态是多少？",
    ["保持原值", "加 1", "清到 0"],
    2,
    "这个设计中复位优先，且只在时钟上升沿生效。",
  ],
  refs: qRefs,
  boundary: intro,
  tutorial: quartusSteps,
  calc(s) {
    const n = s.p.mod,
      w = Math.ceil(Math.log2(n)),
      rows = countPlan(s),
      i = s.p.cursor,
      r = rows[i];
    return {
      title: "16 个上升沿",
      hint: "同步高电平复位",
      viz:
        wave(
          "每列是一拍 · 橙色为当前拍",
          ["rst", "en", "Q"],
          [s.rst, s.en, rows.map((v) => v[4])],
          16,
          i,
        ) +
        `<div class="logicEvent">第 ${i} 拍　rst = ${r[1]}　en = ${r[2]}　<b>${r[5]}</b>　Q = ${r[4]}</div>`,
      actions:
        button("toggleR", "翻转复位", "outline", "swap", i ? "" : "disabled") +
        button("toggleE", "翻转使能", "outline", "swap") +
        button("nextClock", "下一拍", "outline", "next") +
        vlinks(),
      metrics: [
        ["所需位宽", w, "bit"],
        ["前一状态", i ? r[3] : "未指定"],
        ["上升沿后", r[4]],
        ["二进制 Q", bin(r[4], w)],
      ],
      insight:
        "第 " +
        i +
        " 拍" +
        (r[1]
          ? "复位有效，使能值不影响清零。"
          : !r[2]
          ? "未使能，寄存器保持原值。"
          : r[4] === 0
          ? "达到计数终点，回到零。"
          : "有效计数，值加 1。"),
      steps: [
        ["算最小位宽", "2ᵂ ≥ " + n + "，最小 W = " + w + "。", "有效状态是 0 到 " + (n - 1) + "。"],
        ["先看复位，再看使能", "若 rst = 1 则清零，否则 en = 0 保持。", "其余情况按模数递增。"],
        [
          "在上升沿之后检查",
          "测试文件在上升沿后等 1 ns 再比较 Q。",
          "页面只给逻辑推演，没有模拟真实器件延时。",
        ],
      ],
      tables: [
        {
          name: "逐拍对照",
          head: ["上升沿", "rst", "en", "前态", "次态 Q", "原因"],
          rows: rows.map((r, i) => (i ? r : [...r.slice(0, 3), "未知", ...r.slice(4)])),
        },
      ],
    };
  },
  files: (s, r) => hardwareActions(s, r, counterFiles),
  action(k, b, ctx) {
    const s = ctx.session,
      i = s.p.cursor;
    if (k === "traceCurrent")
      return sendLogic(expectedFromTable(counterFiles(s, ctx.result)["expected.csv"]), s.origin);
    if (k === "viewV") return showCode(ctx, counterFiles(s, ctx.result));
    if (k === "toggleE") s.en[i] ^= 1;
    else if (k === "toggleR" && i) s.rst[i] ^= 1;
    else if (k === "nextClock") s.p.cursor = (i + 1) % 16;
    else return;
    ctx.change();
    ctx.update(true);
  },
};
export const digital = [logic, counter, trace];
export { logicFiles, counterFiles };
