import { need, number, neat, checkRows } from "./base.js";
import { remember, supportsComparison } from "./compare.js";
import { checkedSweep, sweepHeader } from "./bench.js";
import { estimated } from "./read-axis.js";
import { recoverNote } from "./notebook.js";
import { loadTable } from "./office.js";
const version = "campus-sheet-1";
const supported = new Set([
  "rate",
  "vapor",
  "vle",
  "pipe",
  "heat",
  "trays",
  "plot",
  "overlay",
  "peak",
  "repeat",
  "curve",
  "standard",
  "effect",
  "release",
  "syslab",
  "filter",
  "logic",
  "counter",
  "scope",
  "spectrum",
  "sound",
]);
export const reusable = (d) => supported.has(d.id);
const sampleOrigins = ["sample", "adjusted"];
const entryKind = (origin) =>
  origin === "estimatedDemo"
    ? "read-demo"
    : origin === "estimated"
    ? "read-chart"
    : sampleOrigins.includes(origin)
    ? "sample"
    : "worksheet";
const resumeKind = (kind, same = false) =>
  kind === "read-demo"
    ? "estimatedDemo"
    : kind === "read-chart"
    ? same
      ? "estimatedDemo"
      : "estimated"
    : !same && kind === "worksheet"
    ? "restored"
    : "adjusted";
export function paramsSheet(track, def, state) {
  if (!reusable(def)) return null;
  const active = def.controls?.(state) || [],
    lines = [
      ["文件标志", version, "请保留这个工作表，本页可以用它恢复课堂参数。"],
      ["专业", track.id, track.title],
      ["工具", def.id, def.title],
      ["记录类型", entryKind(state.origin), "课堂示例与图上估读会保留标记。"],
    ];
  if (state.unitNotes)
    lines.push(["导入换算", state.unitNotes, "输入数据已换算，恢复时不重复折算。"]);
  if (estimated(state.origin) && state.chartDetail)
    lines.push(["图源与刻度", state.chartDetail, "仅恢复估读数字与说明，不保存原图。"]);
  for (const key of Object.keys(def.initial().p)) {
    const field = active.find((f) => key === f.key),
      v = state.p[key];
    lines.push([
      "p." + key,
      typeof v === "boolean" ? Number(v) : v,
      field?.label ||
        {
          x: "横轴",
          y: "纵轴",
          xu: "横轴单位",
          yu: "纵轴单位",
          lhs: "A 组名称",
          rhs: "B 组名称",
          l: "电感",
          zone: "区间",
        }[key] ||
        key,
    ]);
  }
  if (def.id === "logic") {
    lines.push(
      ["truth", state.values.map((n) => "v" + n).join(""), "真值列"],
      ["position", state.current, "选中行号"],
    );
  }
  if (def.id === "counter")
    for (const k of ["rst", "en"])
      lines.push([k, state[k].map((n) => "v" + n).join(""), "每拍的 " + k]);
  if (def.id === "filter" && state.compare)
    lines.push(["compare", "yes", "恢复回读对照表中的频率和增益 dB。"]);
  if (def.id === "syslab" && state.compare)
    lines.push(["compare", "yes", "会恢复回读对照表中的时间和输出两列。"]);
  return { name: "复算参数", head: ["标识", "取值", "含义"], rows: lines, widths: [24, 40, 72] };
}
function readBitArray(s, n) {
  need(s?.length === n * 2 && /^(v[01])+$/.test(s), "参考位序列不完整。请重新保存练习表。");
  return s.split("v").slice(1).map(Number);
}
const inline = (x) => String(x ?? "").trim();
const customLabel = (tool, k) =>
  ["plot", "overlay"].includes(tool) && ["x", "y", "xu", "yu", "lhs", "rhs"].includes(k);
function parameters(d, m, s) {
  const orig = d.initial(),
    allowed = new Map();
  for (const key of Object.keys(orig.p)) {
    const v = inline(m.get("p." + key));
    const sample = orig.p[key];
    if (typeof sample === "boolean") {
      need(["0", "1"].includes(v), "开关参数不完整。");
      s.p[key] = v === "1";
    } else if (typeof sample === "number") {
      const x = number(v);
      need(Number.isFinite(x), "数值参数缺失。请重新打开原始明细表。");
      s.p[key] = x;
    } else if (customLabel(d.id, key)) {
      need(
        v.length <= (key.length === 1 ? 12 : 10) && (["xu", "yu"].includes(key) || v),
        "坐标轴名称不完整。",
      );
      s.p[key] = neat(v);
    } else {
      need(v && v.length <= 48 && /^[a-z0-9%μ°/.小时分钟序号读数]+$/i.test(v), "有无法读取的选项。");
      s.p[key] = v;
    }
  }
  for (const state of [
    orig,
    s,
    ...(d.id === "filter" ? [{ ...s, p: { ...s.p, kind: "band" } }] : []),
  ])
    for (const f of d.controls?.(state) || []) allowed.set(f.key, f);
  for (const [key, v] of Object.entries(s.p)) {
    if (customLabel(d.id, key)) continue;
    const f = allowed.get(key);
    need(f, "暂时无法确认参数类型，请打开原版明细。");
    if (f.type === "choice")
      need(
        f.options.some((o) => String(o[0]) === v),
        "「" + f.label + "」已经不是可用的选项。",
      );
    else if (f.type !== "toggle")
      need(
        v >= f.lo && v <= f.hi && (f.step !== 1 || Number.isInteger(v)),
        "「" + f.label + "」超过可用范围。",
      );
  }
  if (d.id === "logic") {
    s.values = readBitArray(m.get("truth"), 2 ** Number(s.p.bits));
    s.current = number(m.get("position"));
    s.block = -1;
    need(
      Number.isInteger(s.current) && s.current >= 0 && s.current < s.values.length,
      "真值表行号错误。",
    );
  }
  if (d.id === "counter") {
    s.rst = readBitArray(m.get("rst"), 16);
    s.en = readBitArray(m.get("en"), 16);
    need(s.rst[0] === 1, "计数器第 0 拍必须复位。");
  }
}
export async function readProgress(file, tracks, fresh) {
  const book = await loadTable(file);
  const find = (name) => book.find((v) => v.name === name);
  const sheet = find("复算参数");
  need(
    sheet,
    "这是普通表格，或是较早版本的明细。打开对应的题目，点「换成我的数据 → 打开文件」即可选列。",
  );
  const data = await sheet.rows();
  need(data.length >= 5 && data.length < 80, "进度记录不完整。");
  const m = new Map(data.slice(1).map((row) => [row[0], row[1]]));
  need(
    m.size === data.length - 1 && m.get("文件标志") === version,
    "请使用工作室保存的原版 Excel 明细表。",
  );
  const track = tracks.find((t) => t.id === m.get("专业")),
    def = track?.list.find((d) => d.id === m.get("工具") && reusable(d));
  need(def, "这份明细表暂不支持自动恢复，请改用「换成我的数据」。");
  const s = fresh(def);
  parameters(def, m, s);
  const readInput = async (name, cols, strictHeaders) => {
    const section = find(name);
    need(section, "未找到「" + name + "」表，请核对工作表名。");
    const [head, ...rows] = await section.rows();
    need(rows.length >= 1 && rows.length <= 10000, "只可恢复 1 到 10,000 行数据。");
    if (strictHeaders)
      need(
        cols.every((h, i) => h === head[i]),
        "输入数据的列名或单位已经改变。请改用「换成我的数据」手动核对。",
      );
    const nums = rows.map((row) => cols.map((_, j) => number(row[j])));
    checkRows(nums, cols, 1, false);
    return nums;
  };
  if (def.columns) s.rows = await readInput("输入数据", def.columns(s.p), true);
  if (def.id === "curve" && m.has("模型行数"))
    need(s.rows.length === Number(m.get("模型行数")), "公式工作簿的数据行数变了。请用「换成我的数据」重新选择完整的行和列。");
  if (def.id === "filter" && m.get("compare") === "yes")
    s.compare = checkedSweep(await readInput("回读对照", sweepHeader, true));
  if (def.id === "syslab" && m.get("compare") === "yes") {
    s.compare = await readInput("回读对照", ["时间", "输出"], false);
    checkRows(s.compare, ["时间", "输出"], 2, true);
    need(s.compare[0][0] >= 0 && s.compare.at(-1)[0] <= 1e6, "回读时间超出本页范围。");
  }
  const same = def.columns && JSON.stringify(s.originalRows) === JSON.stringify(s.rows);
  s.origin = resumeKind(m.get("记录类型"), same);
  s.unitNotes = neat(m.get("导入换算"), 250);
  if (estimated(s.origin)) s.chartDetail = neat(m.get("图源与刻度"), 250);
  if (find("我的观察")) s.note = recoverNote(await find("我的观察").rows());
  const ref = find("对照参数");
  if (ref && supportsComparison(def)) {
    const table = await ref.rows(),
      fields = new Map(table.slice(1).map((r) => [r[0], r[1]]));
    need(
      fields.get("文件标志") === version &&
        fields.get("专业") === track.id &&
        fields.get("工具") === def.id,
      "上一组数据与本题不匹配。请核对原始明细表。",
    );
    const prior = fresh(def);
    parameters(def, fields, prior);
    if (def.columns) prior.rows = await readInput("对照输入", def.columns(prior.p), true);
    if (def.id === "filter" && fields.get("compare") === "yes")
      prior.compare = checkedSweep(await readInput("对照回读", sweepHeader, true));
    if (def.id === "syslab" && fields.get("compare") === "yes") {
      prior.compare = await readInput("对照回读", ["时间", "输出"], false);
      checkRows(prior.compare, ["时间", "输出"], 2, true);
    }
    prior.origin = resumeKind(
      fields.get("记录类型"),
      def.columns && JSON.stringify(prior.originalRows) === JSON.stringify(prior.rows),
    );
    prior.unitNotes = neat(fields.get("导入换算"), 250);
    if (estimated(prior.origin)) prior.chartDetail = neat(fields.get("图源与刻度"), 250);
    s.baseline = remember(def, prior);
  }
  const result = def.calc(s);
  need(result?.metrics, "没有可用结果，请核对记录。");
  return { track, def, s, result };
}
