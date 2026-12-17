import { button, need } from "./base.js";
import { loadTable } from "./office.js";
import { editGrid } from "./sheet.js";
import { compareSweep } from "./bench.js";
import { previewCircuit } from "./netlist.js";
import { loadTrace } from "./trace.js";
import { loadCompare } from "./power.js";
import { loadStructure } from "./molecules.js";
import { restoreAtlas } from "./atlas-ppt.js";
import { openAtlasFile } from "./slide.js";

async function sheet(ctx, file) {
  const book = await loadTable(file);
  const index = Math.max(
    0,
    book.findIndex((t) => t.name === "输入数据"),
  );
  const data = await book[index].rows();
  if (ctx.current(ctx.session)) editGrid(ctx, { kind: "worksheet", data, workbook: book, index });
}

// Use the existing lesson readers. A model shelf selection is never an upload,
// a command, a script to evaluate, or implicit consent to replace a draft.
export async function openMaterial(ctx, topic, file, progress) {
  need(file instanceof File && file.size > 0, "请重新选择本机文件。");
  if (topic === "topics" && /\.xlsx$/i.test(file.name)) return progress(file);
  need(topic === ctx.track.id + "/" + ctx.def.id, "请选择与文件对应的练习。");
  const tabular = /\.(?:csv|xlsx|tsv|txt)$/i.test(file.name);
  if (topic === "power/filter") {
    if (tabular) return compareSweep(ctx, file);
    if (/\.(?:cir|ms14)$/i.test(file.name)) return previewCircuit(ctx, file);
  }
  if (topic === "power/syslab" && tabular) return loadCompare(file, ctx);
  if (topic === "power/trace" && /\.(?:csv|vcd)$/i.test(file.name)) return loadTrace(ctx, file);
  if (topic === "chem/mol" && /\.(?:mol|xyz|sdf)$/i.test(file.name)) return loadStructure(ctx, file);
  if (topic === "clinic/slide") {
    if (/\.pptx$/i.test(file.name)) return restoreAtlas(ctx, file, openAtlasFile);
    if (/\.(?:png|jpe?g)$/i.test(file.name)) {
      ctx.modal(
        "pickPic",
        "换成这张教学图？",
        `<p>请确认图片不含患者影像和个人信息。继续会替换当前图片和标记。</p><div class="dlgFoot">${
          button("close", "取消", "quiet") +
          button("confirmMaterial", "确认并打开", "primary", "photo")
        }</div>`,
      );
      ctx.setHandler((k) => {
        if (k === "confirmMaterial") return openAtlasFile(ctx, file, false);
      });
      return;
    }
  }
  if (tabular && ctx.def.columns) return sheet(ctx, file);
  throw Error("请先核对文件格式，或在课件与模型中查看「样例与用法」。");
}
