import { $, esc, button, neat, valueOf, need } from "./base.js";
import { docx, xlsx, zipFiles, csv, raster } from "./office.js";

const questions = {
  rate: [
    "哪种模型还原到原浓度后更接近读数？",
    "观察残差是否长期位于同一侧，解释温度、时间零点或量纲可能带来的影响。",
  ],
  vapor: ["升温后蒸气压怎样变化？", "复核绝对压强、开尔文温度和横轴的倍率。"],
  heat: ["两侧传热量相差多少？选择了哪一侧作计算依据？", "对照进出口位置，考虑读数和散热。"],
  pipe: ["雷诺数和阻力系数怎样一起变化？", "检查压降单位、管径与教材中的摩擦因子定义。"],
  repeat: ["哪一组读数更集中？用了 SD 还是 SEM？", "看看每组的次数。不要在没有依据时删除异常点。"],
  curve: [
    "最高浓度在哪个采样时刻？哪段梯形面积较大？",
    "说明末端选了几点，观测面积覆盖哪个时间区间。",
  ],
  standard: ["哪个区间的标准点支持这次反算？", "检查空白、稀释倍数、拟合残差和标准范围。"],
  release: ["前几次取走的量对最后一个累计值有什么影响？", "核对是否补液、单位和累计项的次数。"],
  sound: ["改造前后混响时间相差多少？", "区分假设的材料系数与实测值。"],
  logic: ["哪几行输入会让输出变为 1？", "对照真值表和仿真输出。"],
  spectrum: ["主峰落在哪里，格点间距是多少？", "检查时间单位、频谱泄漏、采样条件和加窗方式。"],
};
export const noteKeys = [
  ["title", "题目", 48],
  ["purpose", "练习目的", 260],
  ["observation", "我的观察", 850],
  ["check", "复核与讨论", 650],
];
export function noteForm(ctx, back) {
  const { def, session: s, result: r } = ctx,
    old = s.note || {};
  const [a, b] = questions[def.id] || [
    "记录你在图和表里看见的变化，写明条件和单位。",
    "还有什么需要回看原始记录或向老师确认？",
  ];
  const hints = [def.title, "我想通过这组数字弄清楚什么？", a, b];
  const input = noteKeys
    .map(([key, name, count], i) => {
      const attrs = `id="record-${key}" maxlength="${count}" placeholder="${esc(hints[i])}"`;
      return `<label class="stack">${name}（选填）${
        i
          ? "<textarea " +
            attrs +
            ' rows="' +
            (i === 1 ? 2 : 4) +
            '">' +
            esc(old[key] || "") +
            "</textarea>"
          : "<input " + attrs + ' value="' + esc(old[key] || "") + '">'
      }</label>`;
    })
    .join("");
  ctx.modal(
    "notes",
    "给记录加上自己的观察",
    `<p class="hint">这里的文字只用于这道题的 Word 和 Excel，不自动带给 AI。请使用自己的观察，不要填写姓名、学号或患者资料。</p>
 <p class="notice">${r.metrics
   .slice(0, 4)
   .map(([k, v, u]) => esc(k + " " + valueOf(v, u)))
   .join("　·　")}</p>
 ${input}
 <div class="dlgFoot">${
   button("close", "取消", "quiet") + button("saveNote", "写入本次记录", "primary", "check")
 }</div>`,
    "roomy",
  );
  ctx.setHandler((k) => {
    if (k !== "saveNote") return;
    const next = Object.fromEntries(
      noteKeys.map(([key, , max]) => [key, neat($("record-" + key).value, max)]),
    );
    s.note = Object.values(next).some(Boolean) ? next : null;
    ctx.close();
    back();
  });
}
export function noteSheet(note) {
  return {
    name: "我的观察",
    head: ["栏目", "我写的内容"],
    rows: noteKeys.map(([k, name]) => [name, note[k] || ""]),
    widths: [20, 82],
  };
}
export function recoverNote(data) {
  need(data.length <= 6 && data[0]?.[1] === "我写的内容", "记录页已被修改，请检查文件。");
  return Object.fromEntries(
    noteKeys.map(([key, label, len]) => [
      key,
      neat(data.find((v) => v[0] === label)?.[1] || "", len),
    ]),
  );
}
export async function classPack(info, sheets) {
  const files = { "01-课堂记录.docx": await docx(info), "02-数据与复算.xlsx": await xlsx(sheets) };
  if (info.inputs) files["原始数据.csv"] = "\uFEFF" + csv([info.inputs.head, ...info.inputs.rows]);
  for (const [i, item] of info.figures.entries()) {
    files["插图/图-" + (i + 1) + ".png"] = (await raster(item, 2.7)).data;
  }
  files["先读我.txt"] =
    "\uFEFF" +
    [
      info.title,
      info.source,
      info.boundary,
      "",
      "先打开 01 课堂记录。Word 可编辑。长表在文档中只预览前 80 行，明细请查看 02。",
      "要接着练习，把整个文件夹解压，在专业工作室点「切换专业」，用「打开上次保存的 Excel」选 02。",
      "Excel 里的结果是保存时的值。要更新结果，请在工作室里更改数据或设置，重新计算后再导出。",
      info.figures.length ? "插图文件夹可直接用于汇报，图片按页面顺序编号。" : "",
      info.compare ? "前后对照表和两组条件也在 Excel 中。" : "",
      "已经写入的个人观察和原始数据请妥善保管。不要把课堂示例当作个人实测记录。",
    ]
      .filter(Boolean)
      .join("\r\n");
  return zipFiles(files);
}
