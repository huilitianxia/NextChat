import { esc, need, number } from "./base.js";

// These inputs describe the experiment, not a column of observations. Keep a
// separate draft so cancellation cannot change the student's existing results.
const checks = {
  standard: {
    keys: ["unknown", "dilution"],
    tip: "上面的表只放标准液。待测液的读数填这里。题目没有稀释就填 1。",
  },
  release: {
    keys: ["mode", "volume", "draw", "mass"],
    tip: "先看每次取样后有没有补液，再抄题目里的体积和参照总量。不要把浓度填成总量。",
  },
  pipe: {
    keys: ["D", "L", "rho", "mu", "form"],
    tip: "从实验说明里找管内径、测点间距和流体性质。按教材选阻力系数，注意单位。",
  },
};
const inputList = (def, s) => def.controls(s).filter((f) => checks[def.id].keys.includes(f.key));
export function checkExperiment(def, s) {
  if (!checks[def.id] || ["sample", "adjusted", "estimatedDemo"].includes(s.origin)) return "";
  const settings = inputList(def, s),
    defaults = def.initial().p;
  const same = settings.filter((f) => defaults[f.key] === s.p[f.key] && f.type !== "choice");
  if (!same.length) return "";
  const values = same.map((f) => f.label + " " + s.p[f.key] + (f.unit ? " " + f.unit : ""));
  return (
    "以下条件和示例相同，请按题目核对。" + values.join("，") + "。更换数据表不会自动读取这些条件。"
  );
}

export function extraFields(def, state) {
  const rule = checks[def.id];
  if (!rule) return null;
  const fields = inputList(def, state);
  const input = Object.fromEntries(fields.map((f) => [f.key, String(state.p[f.key])]));
  function one(f) {
    const attr = `data-setting="${f.key}" id="lab-${f.key}"`;
    const wrap = (field) =>
      `<label class="stack">${esc(f.label)}${f.unit ? " · " + esc(f.unit) : ""}${field}</label>`;
    if (f.type === "choice")
      return wrap(
        `<select ${attr}>${f.options
          .map(
            ([v, label]) =>
              `<option value="${esc(v)}" ${v === input[f.key] ? "selected" : ""}>${esc(
                label,
              )}</option>`,
          )
          .join("")}</select>`,
      );
    return wrap(
      `<input type="text" inputmode="${
        f.lo < 0 ? "text" : "decimal"
      }" maxlength="42" ${attr} value="${esc(input[f.key])}">`,
    );
  }
  return {
    render: () =>
      `<section class="labSettings"><b>别漏掉表格以外的条件</b><p>${
        rule.tip
      } 下方沿用当前设置，请改成自己题目里的数值。</p><div>${fields
        .map(one)
        .join("")}</div></section>`,
    set(el) {
      if (el.dataset.setting && Object.hasOwn(input, el.dataset.setting))
        input[el.dataset.setting] = el.value;
    },
    values() {
      const settings = {};
      for (const f of fields) {
        const v = input[f.key];
        if (f.type === "choice") {
          need(
            f.options.some(([k]) => k === v),
            "请检查「" + f.label + "」",
          );
          settings[f.key] = v;
        } else {
          const n = number(v);
          need(
            Number.isFinite(n) && n >= f.lo && n <= f.hi,
            "「" +
              f.label +
              "」请填 " +
              f.lo +
              " 到 " +
              f.hi +
              " 之间的数字。单位是 " +
              f.unit +
              "。",
          );
          settings[f.key] = n;
        }
      }
      return settings;
    },
  };
}
