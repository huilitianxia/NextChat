// Fixed conversion factors and SI prefixes. Keep case significant, especially MPa vs mPa.
// Temperatures here are absolute readings on a scale, never temperature differences.
// https://www.nist.gov/pml/special-publication-811/nist-guide-si-appendix-b-conversion-factors/nist-guide-si-appendix-b8
import { number, fmt, esc, button } from "./base.js";
const quantities = {
  time: { h: 3600, min: 60, s: 1, ms: 0.001, μs: 1e-6 },
  pressure: { kPa: 1000, Pa: 1, MPa: 1e6, mPa: 1e-3, bar: 100000, mmHg: 133.322387415 },
  temperature: { "°C": 1, K: 1 },
  flow: { "L/min": 60, "mL/min": 0.06, "m³/h": 1000, "L/h": 1, "L/s": 3600 },
  voltage: { V: 1, mV: 0.001, μV: 1e-6 },
  massConcentration: {
    "mg/L": 1,
    "μg/mL": 1,
    "ng/mL": 0.001,
    "μg/L": 0.001,
    "mg/mL": 1000,
    "g/L": 1000,
    "ng/L": 0.000001,
    "g/mL": 1e6,
  },
  moleConcentration: { "mol/L": 1, "mmol/L": 0.001, "μmol/L": 0.000001 },
  mass: { g: 1, kg: 1000, mg: 0.001, μg: 1e-6 },
  length: { m: 1, cm: 0.01, mm: 0.001, μm: 1e-6, nm: 1e-9 },
};
const normalize = (s) =>
  String(s ?? "")
    .normalize("NFKC")
    .replace(/[−–]/g, "-")
    .replace(/\s+/g, "")
    .replace(/^u(?=g|s|V|m)/, "μ")
    .replace(/^m\^?3\//, "m3/")
    .replace(/(μg|mg|ng|g|μmol|mmol|mol)[·⋅*]?(m?L)\^?-1$/, "$1/$2")
    .replace(/([mnμ]?g|[mμ]?mol)\/(m?)l$/, "$1/$2L");
const lookup = new Map();
for (const [kind, units] of Object.entries(quantities))
  for (const [symbol, base] of Object.entries(units)) {
    lookup.set(normalize(symbol), { name: symbol, base, kind, zero: symbol === "°C" ? 273.15 : 0 });
  }
const aliases = {
  小时: "h",
  分钟: "min",
  秒: "s",
  毫秒: "ms",
  微秒: "μs",
  摄氏度: "°C",
  开尔文: "K",
  毫伏: "mV",
  千帕: "kPa",
  帕: "Pa",
  伏: "V",
  毫克每升: "mg/L",
  微克每毫升: "μg/mL",
};
for (const [name, k] of Object.entries(aliases)) lookup.set(name, lookup.get(k));
export function unitOf(value) {
  const text = String(value ?? "")
    .normalize("NFKC")
    .trim();
  if (!text || text.length > 200) return null;
  const match = text.match(/[([]([^()[\]]{1,30})[)\]]$/);
  const group = match ? match[1] : text;
  const found = lookup.get(normalize(group));
  if (found || match) return found || null;
  // For "c / (mg/L)" and "t/min", never take just a suffix of an unknown compound unit.
  const slash = text.indexOf("/");
  if (slash > 0 && lookup.has(normalize(text.slice(0, slash)))) return null;
  if (slash > 0) return lookup.get(normalize(text.slice(slash + 1))) || null;
  const suffix = text.match(/^(.+?)\s+([^\s]+)$/);
  return suffix && !suffix[1].match(/[*/·°×]$/) ? lookup.get(normalize(suffix[2])) || null : null;
}
const asName = (u) => (u.name === "°C" ? "℃" : u.name);
const val = (x) => (Math.abs(x) < 1e-14 ? 0 : Number(x.toPrecision(15)));
export function planUnits(headers, mapping, fields, assumed = {}, lesson = "") {
  const pending = [],
    unknown = [],
    reasons = [],
    seen = [];
  for (const [i, column] of mapping.entries()) {
    const raw = headers[column] || "",
      expect = unitOf(fields[i]);
    const read = unitOf(raw),
      from = read || unitOf(assumed[i]);
    const where = `第 ${column + 1} 列`;
    if (lesson === "vapor" && i === 1 && /压差|差压|表压|相对压|真空度|gauge|[Δ△]p/i.test(raw)) {
      reasons.push(where + "像是表压或压差。这道题需要绝对饱和蒸气压，请先对照实验说明。");
      continue;
    }
    if (expect?.kind === "temperature" && /温差|温度差|温度间隔|[Δ△]t|delta\s*t/i.test(raw)) {
      reasons.push(where + "像是温差。请先确认该列是否为温度读数，温差不能按绝对温度换算。");
      continue;
    }
    if (!expect) {
      if (read) seen.push(where + "标有 " + asName(read));
      continue;
    }
    if (
      !read &&
      /(?:[nμu]?g|mg|m|V|mol)\s*\/\s*(?:kg|s|m|h|dL)\b|(?:°F|℉)|\bppm\b/i.test(String(raw))
    ) {
      reasons.push(where + "标有本页尚不支持的单位。请先在原表确认并统一单位，或改用对应的数值列。");
      continue;
    }
    if (!read)
      unknown.push({
        i,
        label: fields[i],
        expect: asName(expect),
        choices: Object.keys(quantities[expect.kind]),
        current: assumed[i] || "",
      });
    if (!from || from === expect) continue;
    if (from.kind !== expect.kind) {
      const both = [from.kind, expect.kind];
      reasons.push(
        `${where}的 ${asName(from)} 与需要的 ${asName(expect)} 不属于同类单位。` +
          (both.includes("moleConcentration") && both.includes("massConcentration")
            ? "质量浓度与物质的量浓度之间换算需要知道物质和摩尔质量。请先核对原表。"
            : "请换列，或返回题目检查单位。"),
      );
      continue;
    }
    const factor = from.base / expect.base,
      move = (from.zero - expect.zero) / expect.base;
    const apply = (n) => (move ? n + move : factor === 1 ? n : n * factor);
    const formula = move
      ? (move > 0 ? "加 " : "减 ") + fmt(Math.abs(move), 9)
      : factor === 1
      ? "数值不变"
      : factor < 1 && Math.abs(1 / factor - Math.round(1 / factor)) < 1e-7
      ? "除以 " + fmt(1 / factor, 9)
      : "乘 " + fmt(factor, 10);
    const note = `${where}　${asName(from)} → ${asName(expect)}（${formula}）`;
    pending.push({
      i,
      column,
      from: asName(from),
      to: asName(expect),
      factor,
      move,
      note,
      convert: (x) => {
        const num = number(x);
        if (!Number.isFinite(num)) return x;
        const y = apply(num);
        return String(move ? val(y) : Number(y.toPrecision(15)));
      },
    });
  }
  return { pending, unknown, reasons, seen };
}
export function unitPreview(plan, raw, active, sample = []) {
  const choose = plan.unknown.length
    ? `<details class="manualUnit" ${
        plan.unknown.some((v) => v.current) ? "open" : ""
      }><summary>表头没写清单位？在这里指定</summary>
 <p class="hint">只指定原表确实使用的单位。留空就按本题表头读数。</p>
 <div class="manualChoices">${plan.unknown
   .map(
     ({ i, label, current, expect, choices }) =>
       `<label>${esc(label)}<select data-source-unit="${i}"><option value="">与本题相同（${esc(
         expect,
       )}）</option>${choices
         .map(
           (x) => `<option value="${esc(x)}" ${current === x ? "selected" : ""}>${esc(x)}</option>`,
         )
         .join("")}</select></label>`,
   )
   .join("")}</div></details>`
    : "";
  if (plan.reasons.length)
    return (
      choose + `<div id="alignUnits" class="notice amber">${plan.reasons.map(esc).join("<br>")}</div>`
    );
  const missing = plan.seen.length
    ? `<p class="hint">${plan.seen
        .map(esc)
        .join("，")}。本题这几列未指定可识别的目标单位，数值保持原样。</p>`
    : "";
  if (!plan.pending.length) return choose + missing;
  const tips = plan.pending
    .map((change) => {
      const firstUseful = sample.findIndex((row) => {
        const x = number(row[change.column]);
        return Number.isFinite(x) && x !== 0;
      });
      const v = (sample[firstUseful] || raw)?.[change.column],
        to = change.convert(v);
      const example = Number.isFinite(number(v))
        ? `<small>${firstUseful > 0 ? "第 " + (firstUseful + 1) + " 个读数" : "首行"}　${esc(v)} ${
            change.from
          } → ${fmt(number(to), 7)} ${change.to}</small>`
        : "";
      return "<div>" + esc(change.note) + example + "</div>";
    })
    .join("");
  return (
    choose +
    `<div id="alignUnits" class="unitBox ${active ? "aligned" : ""}"><div>
  <b>${active ? "已在预览里换算，原表保留" : "原表和本题的单位不同"}</b>${tips}</div>
  ${
    active
      ? button("alignOff", "撤销换算", "outline", "undo")
      : button("alignOn", "按本题单位换算", "primary", "swap")
  }
 </div>` +
    missing
  );
}
