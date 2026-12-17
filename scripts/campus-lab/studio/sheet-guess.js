// Header hints only. Never infer a physical unit from a column of numbers.
import { neat, number, need } from "./base.js";
import { unitOf } from "./units.js";

const tidy = (v) =>
  String(v ?? "")
    .normalize("NFKC")
    .trim();
const key = (v) => tidy(v).replace(/\s+/g, "").toLowerCase();
export function firstData(data) {
  const row = data.findIndex((r) => r.some((x) => Number.isFinite(number(x))));
  return row > 0 ? row : 0;
}
export function tableHeaders(data, skip) {
  const current = skip ? data[skip - 1] : [];
  const prev = skip >= 2 ? data[skip - 2] : [];
  if (!prev.length || prev.length < current.length) return current;
  const unitOnly = (v) =>
    unitOf(v) &&
    (!/[\u3400-\u9fff]/.test(v) ||
      /^(?:秒|毫秒|分钟|小时|摄氏度|伏|毫伏|微秒|开尔文|千帕|帕|毫克每升|微克每毫升)$/.test(v)) &&
    tidy(v).length <= 12 &&
    !/\s/.test(tidy(v));
  if (
    !current.some(unitOnly) ||
    current.some((t) => tidy(t) && !unitOnly(t) && !/^[-—]+$/.test(tidy(t)))
  )
    return current;
  return prev.map((t, i) =>
    t && unitOnly(current[i]) && !unitOf(t) && tidy(t).length <= 30
      ? neat(t, 30) + " (" + neat(current[i], 12) + ")"
      : current[i] || t,
  );
}
const matchers = {
  time: /时间|时刻|分钟|秒数|time|^t(?:$|[(/[])/i,
  temperature: /温度|temperature|^temp(?:$|[(/[])/i,
  pressure: /压强|压降|压力|蒸[气汽]压|差压|压差|pressure|[Δ△]p/i,
  flow: /流量|流率|flow/i,
  concentration: /浓度|标准液|concentration|^conc(?:$|[(/[])|^c(?:$|[(/[])/i,
  absorb: /吸光|光密度|光度值|absorbance|^abs(?:$|[(/[])|^od\d{0,3}$|^a$/i,
  response: /响应|强度|信号值|intensity|response/i,
  wavelength: /波长|wavelength|保留时间/i,
  group: /组别|组号|分组|group|实验组|样品编号|样本组/i,
  value: /读数|测量值|测定值|质量|示数|result|value/i,
  voltage: /电压|通道[12ab]|channel|^ch[12ab]|^u[12]|^v[12]|voltage/i,
};
const dimensional = {
  time: "time",
  temperature: "temperature",
  pressure: "pressure",
  flow: "flow",
  massConcentration: "concentration",
  moleConcentration: "concentration",
  voltage: "voltage",
};
const specs = {
  rate: ["time", "concentration"],
  curve: ["time", "concentration"],
  release: ["time", "concentration"],
  vapor: ["temperature", "pressure"],
  pipe: ["flow", "pressure"],
  standard: ["concentration", "absorb"],
  peak: ["wavelength", "response"],
  repeat: ["group", "value"],
  spectrum: ["time", "voltage"],
  scope: ["time", "voltage", "voltage"],
};
function groupOf(header) {
  const unit = unitOf(header);
  const v = key(header);
  const hits = new Set(Object.keys(matchers).filter((k) => matchers[k].test(v)));
  if (dimensional[unit?.kind]) hits.add(dimensional[unit.kind]);
  return hits;
}
const ordinal = (v) =>
  /^(id|编号|序号|序列号|顺序|序数|行号|序|no\.?|index|读数编号|记录编号|样品编号|样本编号)$/i.test(
    key(v),
  );

export function suggestMapping(tool, labels, fields = []) {
  const exact = fields.map((f) => labels.findIndex((t) => key(f) === key(t)));
  if (exact.length && exact.every((i) => i >= 0) && new Set(exact).size === fields.length)
    return exact;
  if (!labels.length) return null;
  const roles = specs[tool];
  if (!roles) {
    if (!["plot", "overlay"].includes(tool)) return null;
    const useful = labels.map((v, i) => (!ordinal(v) && key(v) ? i : -1)).filter((i) => i !== -1);
    if (useful.length !== (tool === "overlay" ? 3 : 2)) return null;
    const preferred = useful.filter(
      (i) => groupOf(labels[i]).has("time") || /^(x|横轴|横坐标)/i.test(key(labels[i])),
    );
    if (preferred.length === 1) return [preferred[0], ...useful.filter((q) => q !== preferred[0])];
    return useful;
  }
  const lines = labels.map(groupOf),
    out = [];
  for (const role of new Set(roles)) {
    const found = lines.map((g, i) => (g.has(role) ? i : -1)).filter((i) => i !== -1);
    if (found.length !== roles.filter((v) => v === role).length) return null;
    if (tool === "scope" && role === "voltage") {
      const names = found.map((i) => key(labels[i]));
      if (
        /^(?:ch(?:annel)?|通道|u|v)[2b]/.test(names[0]) &&
        /^(?:ch(?:annel)?|通道|u|v)[1a]/.test(names[1])
      )
        found.reverse();
    }
    out.push(...found);
  }
  return new Set(out).size === roles.length ? out : null;
}
function axis(raw) {
  const label = neat(raw, 120);
  if (
    !label ||
    /^[+=@#-]/.test(label) ||
    !/\p{L}/u.test(label) ||
    /[<>{}]/.test(label) ||
    Number.isFinite(number(label))
  )
    return null;
  const match = label.match(/^(.+?)\s*[（(【[]([^()[\]（）【】]{1,10})[）)】\]]$/u);
  let name = label,
    unit = "";
  if (match) {
    name = match[1].trim().replace(/\s*\/$/, "");
    unit = match[2].trim();
  } else if (unitOf(label)) {
    const part = label.match(/^(.+?)\s*(?:[/／]|\s+)\s*(.+)$/);
    if (part && unitOf(part[2]) && unitOf(part[2]).name === unitOf(label).name) {
      name = part[1].trim();
      unit = part[2].trim();
    } else if (unitOf(label)?.name === tidy(label)) return null;
  }
  if (!name || name.length > 12 || unit.length > 10) return null;
  return [name, unit];
}
export function pairUnitIssue(head, map) {
  if (map.length !== 3) return "";
  const raw = map.slice(1).map((j) => head[j]);
  const [l, r] = raw.map(unitOf);
  if (l && r && l.kind !== r.kind)
    return "两组读数的单位不是同一个量。请检查列，或先换成同一种测量值。";
  const units = raw.map((t) => axis(t)?.[1] || unitOf(t)?.name || "");
  if (!l || !r) {
    if (units[0] && units[1] && tidy(units[0]) !== tidy(units[1]))
      return "两组单位不同，暂时不能自动处理，请先统一单位再放入。";
    if (Boolean(units[0]) !== Boolean(units[1]))
      return "只有一组注明了单位，请在原表补齐另一组单位后再比较。";
  }
  return "";
}
export function overlayLabels(head, map) {
  if (map.length !== 3 || new Set(map).size !== 3) return null;
  const [x, l, r] = map.map((i) => axis(head[i]));
  if (!x || !l || !r || l[0] === r[0] || l[0].length > 10 || r[0].length > 10) return null;
  return { x: x[0], xu: x[1], lhs: l[0], rhs: r[0], yu: l[1] };
}
export function recommendedAxes(head, map) {
  if (map.length !== 2 || map[0] === map[1]) return null;
  const a = axis(head[map[0]]),
    b = axis(head[map[1]]);
  return a && b && key(head[map[0]]) !== key(head[map[1]])
    ? { x: a[0], xu: a[1], y: b[0], yu: b[1] }
    : null;
}
export function repeatHeaders(head, columns) {
  if (!head.length) return [];
  const units = Array.from({ length: columns - 1 }, (_, i) => unitOf(head[i + 1])?.name);
  const known = units.filter(Boolean);
  need(
    new Set(known).size < 2 && (!known.length || units.length === known.length),
    "重复读数的单位不一致或有缺失。请把每次读数统一成同一个单位再展开。",
  );
  return [head[0], known.length ? "读数 (" + known[0] + ")" : "读数"];
}

const explain = {
  rate: "物化反应动力学，判断反应级数。需要同一反应物的时间和浓度。",
  vapor: "物化蒸气压实验。只用温度与绝对饱和蒸气压。",
  pipe: "化工原理。用流量和沿程压降比较阻力。",
  standard: "已知浓度与吸光度拟合。未知样品请单独填，不进拟合表。",
  peak: "框选峰两端，从光谱或色谱读峰面积。",
  curve: "课堂药时数据。找峰值、达峰时间和曲线下面积。",
  release: "溶出课题。需要核对取样体积、补液和理论总量。",
  repeat: "同一个条件测了好几次，算均值并画误差棒。",
  scope: "同一时间轴有两路电压，比较相位和频率。",
  spectrum: "一列时间、一列电压，查频谱主峰。",
  overlay: "一列共同条件，两列同类读数。画在一张图上，找出差距最大的那一行。",
  plot: "还没决定分析方法？先核对两列的变化趋势，支持散点、折线和直线拟合。",
};
// Headers can suggest a route. Numeric values alone never identify a subject.
// Align the suggestions with the column mapper used after the user chooses.
export function adviseTable(tracks, data, preferred = "chem") {
  const headers = tableHeaders(data, firstData(data)).map(key);
  const matches = (pattern) => headers.some((v) => pattern.test(v));
  const signal = (topic, name, detail) => ({
    major: "power",
    alternatives: [],
    special: { topic, name, detail },
  });
  if (matches(/freq|频率|频点/i) && matches(/gain|增益|幅值比|magnitude|db/i))
    return signal(
      "power/filter",
      "滤波电路 · 对照扫频",
      "找到了频率和增益列。核对频率单位、幅值比与 dB，再与理论曲线对照。",
    );
  if (
    headers.length === 2 &&
    matches(/^(时间|time|t)(\(s\)|秒|s|\/s|_s)?$/i) &&
    matches(/^(output|输出|阶跃响应|响应值|y)$/i)
  )
    return signal(
      "power/syslab",
      "阶跃响应对照",
      "找到了时间和输出两列。仅在第一列是秒、第二列是仿真输出时选择。",
    );
  if (
    /^(行|index|row|序号)$/i.test(headers[0]) &&
    /^a$/i.test(headers[1]) &&
    /^y$/i.test(headers.at(-1))
  )
    return signal(
      "power/trace",
      "数字逻辑 · 仿真回读",
      "看起来像课堂真值表。请核对是否为仿真包里的 expected.csv。",
    );

  const candidates = [];
  for (const track of tracks.filter((t) => ["chem", "pharm", "power"].includes(t.id))) {
    const active = tableIdeas(track, data).filter(
      (t) => !["plot", "overlay", "repeat"].includes(t.id) && feasibleSignal(t, data),
    );
    if (active.length)
      candidates.push({ major: track.id, label: track.compact, choice: active[0].name });
  }
  const chosen = candidates.find((c) => c.major === preferred) || candidates[0];
  const fallback = preferred === "pharm" ? "pharm" : "chem";
  return { major: chosen?.major || fallback, alternatives: candidates, special: null };
}

// Filter prompts only. The exercise still validates the actual interval
// selected by the student (and can be opened manually with different columns).
export function feasibleSignal(suggestion, rows) {
  if (!["scope", "spectrum"].includes(suggestion.id)) return true;
  if (!suggestion.columns?.length) return false;
  const first = firstData(rows),
    column = suggestion.columns[0];
  const times = rows.slice(first).map((row) => number(row[column]));
  if (times.length < 16 || times.some((x) => !Number.isFinite(x))) return false;
  const step = (times.at(-1) - times[0]) / (times.length - 1);
  return (
    step > 0 &&
    times
      .slice(1)
      .every(
        (time, i) =>
          time > times[i] &&
          (suggestion.id === "scope" || Math.abs((time - times[i]) / step - 1) <= 0.001),
      )
  );
}

export function tableIdeas(track, data) {
  const skip = firstData(data),
    head = tableHeaders(data, skip);
  const cols = data.reduce((max, r) => Math.max(max, r.length), 0);
  const suggestions = [];
  const many =
    head.length > 2 &&
    head
      .slice(1)
      .every((t) =>
        /(?:次数?|测量|读数|平行|重复)\s*[一二三四五六七八九十0-9]|第\s*\d+\s*次/i.test(t),
      );
  for (const d of track.list) {
    if (!d.columns || !explain[d.id]) continue;
    const fields = d.columns(d.initial().p);
    if (cols < fields.length) continue;
    const mapped = suggestMapping(d.id, head, fields);
    const units = (mapped || []).map((i) => unitOf(head[i])?.kind);
    if (d.id === "rate" && units.includes("massConcentration")) continue;
    if (["curve", "standard", "release"].includes(d.id) && units.includes("moleConcentration"))
      continue;
    if (
      d.id === "vapor" &&
      head.some((t) => /表压|差压|压差|相对压|真空度|温差|压降|gauge|[Δ△]p/i.test(t))
    )
      continue;
    if (d.id === "overlay" && mapped && pairUnitIssue(head, mapped)) continue;
    const stack = d.id === "repeat" && many;
    if (!stack && d.id !== "plot" && !mapped) continue;
    suggestions.push({
      id: d.id,
      name: d.short,
      detail: (stack ? "先点「展开多列重复值」。" : "") + explain[d.id],
      priority: stack ? 0 : d.id === "plot" ? 2 : 1,
      columns: mapped,
    });
  }
  return suggestions.sort((a, b) => a.priority - b.priority);
}
