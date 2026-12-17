import { $, esc, button, number, need, save, fmt, tableHTML } from "./base.js";
import { readResource } from "./dependencies.js";
import { bytes } from "../engine/box.js";
import { loadTable, csv, colIndex, zipFiles } from "./office.js";

const names = { low: "RC 低通", high: "RC 高通", band: "串联 RLC 带通" };
const starters = { r: 1000, c: 100, l: 10, v: 2, f: 1000 };
const parts = [
  ["r", "R1 · Ω"],
  ["c", "C1 · nF"],
  ["l", "L1 · mH"],
  ["v", "V1 峰值 · V"],
  ["f", "V1 频率 · Hz"],
];
const partsFor = (p) => parts.filter(([k]) => k !== "l" || p.kind === "band");
async function prepared(kind) {
  const data = await readResource("circuit" + kind);
  const { kind: key, board, sweep } = JSON.parse(new TextDecoder().decode(data));
  need(key === kind && sweep.length === 321, "工程资料不完整，请刷新后再试。");
  return { board: bytes(board), sweep };
}
export async function identifyStarter(file) {
  const supplied = new Uint8Array(await file.arrayBuffer());
  for (const kind of Object.keys(names)) {
    const { board } = await prepared(kind);
    if (supplied.length === board.length && supplied.every((b, i) => board[i] === b))
      return { ...starters, kind };
  }
  throw Error(
    "只能识别本工作台未改动的三份初始工程。编辑后的 .ms14 请用 Multisim 打开，再导出扫频表来对照。",
  );
}
function parameters(p) {
  return partsFor(p).map(([k, label]) => [label, starters[k], p[k]]);
}
export function benchGuide(p) {
  const change = partsFor(p).some(([k]) => starters[k] !== p[k]);
  return `<div class="notice${change ? " amber" : ""}"><b>${names[p.kind]} · 可编辑初始工程</b><br>
 ${
   change
     ? "你改过数值。初始工程仍用中列参数，打开后按右列改元件，或直接用当前网表。"
     : "初始工程与网页当前参数相同。可以直接打开，再自己改元件。"
 }
 </div>
 ${tableHTML(["元件 / 单位", "初始 .ms14", "当前 .cir"], parameters(p))}
 <div class="actions">
 ${
   button("artifact", "初始工程 .ms14", "outline", "down", 'data-i="2"') +
   button("artifact", "整套机房包", "primary", "down", 'data-i="3"')
 }
 </div>
 <p class="hint">用 Multisim 14.3 打开，先另存副本。输入在电源上端，输出在最右侧元件上端，均相对地测量。请自行放置探针或示波器。</p>`;
}
export async function saveCircuit(p, net, zip) {
  const { board, sweep } = await prepared(p.kind);
  const file = "starter-" + p.kind + ".ms14";
  if (!zip) return save(file, board);
  const plan = [
    "校园工作台　" + names[p.kind] + "　机房练习",
    "1. 用 Multisim 14.3 打开 " + file + "，先另存一份。图内为固定初始参数。",
    "2. 若在网页里改过元件，请照下表调整。电容用 nF，电感用 mH。电源给的是正弦峰值。",
    ...parameters(p).map(([a, b, c]) => "　" + a + "　初始 " + b + "　当前 " + c),
    "3. 自行接上两路探针或示波器。V1 上端为 in，最右侧元件上端为 out，底部公共线为节点 0。",
    "4. current.cir 写入网页当前参数，可在支持这些 SPICE 语句的环境运行，也可按它核对接线。",
    "5. sweep-starter.csv 来自初始 R、C、L 对应电路的 Multisim 交流分析。频率单位 Hz，第二列为幅值比，第三列为增益 dB。",
    "6. 回到「Multisim 滤波 → 对照扫频」，打开 CSV 并核对单位。它会与网页当前元件计算值比较。调整 R 或 C 观察差异。",
    "仿真用于课堂对照。探针连接、源设置、器件模型和分析参数需要在课程软件中复核。",
  ];
  save(
    names[p.kind] + "-机房包.zip",
    await zipFiles({
      [file]: board,
      "current.cir": net,
      "sweep-starter.csv":
        "\uFEFF" +
        csv([
          ["frequency (Hz)", "magnitude", "gain (dB)"],
          ...sweep.map(([f, a]) => [f, a, 20 * Math.log10(a)]),
        ]),
      "打开说明.txt": "\uFEFF" + plan.join("\r\n"),
    }),
    "application/zip",
  );
}

export const sweepHeader = ["频率 (Hz)", "回读增益 (dB)"];
export function checkedSweep(rows) {
  need(
    Array.isArray(rows) && rows.length >= 2 && rows.length <= 6000,
    "请保留 2 至 6,000 行扫频数据。",
  );
  rows.forEach(([x, y], i) => {
    const prefix = `第 ${i + 1} 行`;
    need(Number.isFinite(x) && x >= 1e-6 && x <= 1e12, prefix + "频率超出范围，请检查单位。");
    need(!i || x > rows[i - 1][0], prefix + "的频率应比上一行大。请按频率升序排列，不要重复。");
    need(Number.isFinite(y) && Math.abs(y) <= 800, prefix + "增益无效，请核对数值和列选择。");
  });
  return rows;
}
export function guessSweep(rows) {
  need(Array.isArray(rows) && rows.length >= 2, "需要至少两行扫频数据。");
  const count = Math.max(...rows.slice(0, 4).map((r) => r.length));
  need(count >= 2 && count <= 100, "请保留频率和增益，或频率、输入幅值和输出幅值。");
  const skip = Number(rows[0].filter((v) => Number.isFinite(number(v))).length < 2);
  const head = Array.from({ length: count }, (_, i) =>
    skip
      ? String(rows[0][i] || "")
          .trim()
          .slice(0, 90)
      : "",
  );
  const f = Math.max(
    0,
    head.findIndex((v) => /freq|频率|[kM]?Hz/i.test(v)),
  );
  const db = head.findIndex((v, i) => i !== f && /dB|分贝/i.test(v));
  const ratio = head.findIndex((v, i) => i !== f && /幅值比|增益比|ratio|mag(?:nitude)?$/i.test(v));
  const inp = head.findIndex((v) => /输入|V\s*\(?in\b|^in\b/i.test(v));
  const out = head.findIndex((v) => /输出|V\s*\(?out\b|^out\b/i.test(v));
  const scale = /mHz/.test(head[f])
    ? "mHz"
    : /MHz/.test(head[f])
    ? "MHz"
    : /kHz/i.test(head[f])
    ? "kHz"
    : "Hz";
  const y = db >= 0 ? db : ratio >= 0 ? ratio : out >= 0 ? out : f ? 0 : 1;
  const mode = db >= 0 ? "db" : ratio >= 0 ? "ratio" : inp >= 0 && out >= 0 ? "volt" : "";
  return {
    head,
    skip,
    scale,
    f,
    y,
    x: inp >= 0 ? inp : head.findIndex((_, i) => i !== f && i !== y),
    mode,
  };
}
export function readSweep(rows, { f, y, x, scale, skip, mode }) {
  const mult = { mHz: 0.001, Hz: 1, kHz: 1000, MHz: 1e6 }[scale];
  need(["db", "ratio", "volt"].includes(mode) && Number.isFinite(mult), "请先选择纵轴数据的含义。");
  need(
    f !== y && (mode !== "volt" || (x !== y && x !== f && x >= 0)),
    "同一列不能同时作为频率和增益，输入、输出也要分别选择。",
  );
  return checkedSweep(
    rows.slice(skip).map((entry, i) => {
      const value = number(entry[y]),
        input = mode === "volt" ? number(entry[x]) : 1;
      const prefix = `第 ${i + 1} 行`;
      if (mode !== "db")
        need(
          value > 0 && input > 0 && Number.isFinite(value + input),
          prefix + "的幅值需要大于 0。请使用增益 dB 或正数幅值，不要用瞬时电压。",
        );
      const db = mode === "db" ? value : 20 * Math.log10(value / input);
      return [number(entry[f]) * mult, db];
    }),
  );
}
export function sweepDiff(rows, predict) {
  const table = checkedSweep(rows).map(([f, y]) => {
    const db = predict(f);
    const delta = y - db;
    return [f, y, db, Math.abs(delta) < 1e-10 ? 0 : delta];
  });
  const max = table.reduce((a, r) => (Math.abs(a[3]) >= Math.abs(r[3]) ? a : r));
  const rms = Math.sqrt(table.reduce((n, r) => n + r[3] * r[3], 0) / table.length);
  return {
    table: {
      name: "回读对照",
      head: [...sweepHeader, "当前理论增益 (dB)", "回读减理论 (dB)"],
      rows: table,
    },
    note:
      `按 ${table.length} 个频点逐一对照，差值的均方根为 ${fmt(rms)} dB。` +
      (Math.abs(max[3]) > 0
        ? `最大绝对差 ${fmt(Math.abs(max[3]))} dB，出现在 ${fmt(max[0], 6)} Hz。`
        : "在计算精度内一致。"),
  };
}
export function compareSweep(ctx, selected) {
  const { session: s, modal, chooseFile, close, update, notice, setHandler, current } = ctx;
  const here = () => ctx.dialogIs("sweepCheck") && current(s);
  let data = null,
    parsed = null,
    sample = false;
  function commit(rows, example) {
    checkedSweep(rows);
    ctx.checkpoint();
    s.compare = rows;
    s.p.tab = "gain";
    s.origin = example ? (s.origin === "sample" ? "sample" : "adjusted") : "imported";
    close();
    update(true);
    ctx.focusTo("figure");
    notice("已在幅频图上叠加 " + rows.length + " 个频点。");
  }
  function preview() {
    const options = parsed.head
      .map((t, i) => `<option value="${i}">${colIndex(i)} 列　${esc(t)}</option>`)
      .join("");
    const column = (id, text) => `<label>${text}<select id="sweep-${id}">${options}</select></label>`;
    modal(
      "sweepCheck",
      "核对扫频数据",
      `<p>请选择频率列和读数的含义。电压幅值要使用相同单位。只比较幅值，当前网络的相位曲线仍由公式计算。</p>
      <div class="mapCols">
       ${column("f", "频率列")}
       <label>频率单位<select id="sweep-scale"><option>Hz</option><option>kHz</option><option>MHz</option><option>mHz</option></select></label>
       <label>第一行<select id="sweep-skip"><option value="1">列名</option><option value="0">有效数据</option></select></label>
       <label>纵轴数据<select id="sweep-mode"><option value="">请明确选择</option><option value="db">已换成增益 dB</option><option value="ratio">幅值比 |输出 / 输入|</option><option value="volt">两列正电压幅值</option></select></label>
       ${column("y", "增益 / 输出幅值") + column("x", "输入幅值")}
      </div>
      <div id="sweepPreview"></div>
      <label class="remember"><input id="matchSweep" type="checkbox">已确认频率单位和增益表示方法</label>
      <div class="dlgFoot">${
        button("sweepBack", "重新选择", "quiet", "back") +
        button("attachSweep", "叠到幅频图", "primary", "chart")
      }</div>`,
      "roomy",
    );
    let normalized = null;
    function refresh() {
      $("matchSweep").checked = false;
      $("sweep-x").parentElement.hidden = parsed.mode !== "volt";
      try {
        normalized = readSweep(data, parsed);
        const list =
          normalized.length < 6 ? normalized : [...normalized.slice(0, 4), normalized.at(-1)];
        $("sweepPreview").innerHTML =
          `<p class="hint">共 ${normalized.length} 行，预览${
            normalized.length < 6 ? "全部" : "前四行和末行"
          }。</p>` + tableHTML(sweepHeader, list);
      } catch (e) {
        normalized = null;
        $("sweepPreview").innerHTML = '<p class="notice amber">' + esc(e.message) + "</p>";
      }
    }
    for (const key of ["f", "y", "x", "skip", "scale", "mode"]) {
      const field = $("sweep-" + key);
      field.value = String(parsed[key]);
      field.onchange = () => {
        parsed[key] = ["mode", "scale"].includes(key) ? field.value : +field.value;
        refresh();
      };
    }
    refresh();
    setHandler((k) => {
      if (k === "sweepBack") return initial();
      if (k === "attachSweep") {
        need(normalized, "请先检查扫频列。");
        need($("matchSweep").checked, "请核对列名和单位后勾选确认。");
        commit(normalized, sample);
      }
    });
  }
  function initial() {
    modal(
      "sweepCheck",
      "对照扫频",
      `<p>看看仿真曲线与网页计算相差多少。先试一次 <b>${
        names[s.p.kind]
      }</b> 初始电路的 321 个 Multisim 交流分析频点。</p>
   <div class="notice">参考扫频用 1 kΩ、100 nF${
     s.p.kind === "band" ? "、10 mH" : ""
   }。改过网页参数后，两条曲线可能分开。</div>
   <p class="hint">自己的数据可用 CSV、TXT、TSV 或 Excel 第一张表。第一列放频率，其他列放增益 dB、幅值比，或者输入和输出的电压幅值。数据按频率升序排列。</p>
   <div class="actions">${
     button("sweepSample", "试用初始扫频", "primary", "chart") +
     button("sweepFile", "打开我的表格", "outline", "up")
   }</div>
   ${
     s.compare
       ? '<div class="dlgFoot">' + button("removeSweep", "移除对照", "quiet", "minus") + "</div>"
       : ""
   }`,
    );
    setHandler(async (k, el) => {
      if (k === "removeSweep") {
        ctx.checkpoint();
        s.compare = null;
        close();
        update(true);
        return;
      }
      if (k === "sweepSample") {
        el.disabled = true;
        try {
          const { sweep } = await prepared(s.p.kind);
          if (here() && el.isConnected)
            commit(
              sweep.map(([x, a]) => [x, 20 * Math.log10(a)]),
              true,
            );
        } finally {
          el.disabled = false;
        }
      }
      if (k === "sweepFile") chooseFile(".csv,.txt,.tsv,.xlsx", load);
    });
  }
  async function load(file) {
    const book = await loadTable(file);
    const rows = await book[0].rows();
    if (!here()) return;
    parsed = guessSweep(rows);
    data = rows;
    sample = false;
    preview();
  }
  initial();
  if (selected) return load(selected);
}
