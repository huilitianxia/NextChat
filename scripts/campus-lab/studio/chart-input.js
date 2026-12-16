import { $, button, esc, number, need, fmt, neat } from "./base.js";
import { adjustPoints } from "./point-adjust.js";
import { loadImage } from "./scan.js";
import { calibrate, estimateNote } from "./read-axis.js";
import { tickNames, chartPractice, pointSurface } from "./point-surface.js";

export function readChart(ctx, fields, back, apply, incoming = null) {
  const { session, def, modal, notice } = ctx;
  let picture = null,
    demo = null,
    surface = null,
    stage = "start",
    index = 0,
    ticks = [null, null, null, null],
    entries = ["", "", "", ""],
    logs = [false, false],
    points = [],
    toValue = null,
    sig = "",
    ticket = 0,
    reference = "",
    classExample = false,
    order = def.id !== "plot";
  const hint = () => fields.map(esc).join("　·　");
  const here = () => ctx.current(session) && ctx.dialogIs("readChart");
  function dispose() {
    surface?.dispose();
    surface = null;
  }
  function setup(im, example = null, sheet = null) {
    ticket++;
    reference = sheet ? "课件第 " + sheet.page + " 页" : "";
    classExample = !!sheet?.example;
    picture = im;
    demo = example;
    ticks = [null, null, null, null];
    entries = demo ? [...demo.bounds] : ["", "", "", ""];
    logs = [false, false];
    index = 0;
    points = [];
    sig = "";
    toValue = null;
    mark(true);
  }
  async function select(f, sheet = null) {
    const request = ++ticket;
    try {
      const im = await loadImage(f);
      if (here() && ticket === request) setup(im, null, sheet);
    } catch (e) {
      if (here() && ticket === request) notice(e.message, true);
    }
  }
  function show(title, html, css) {
    dispose();
    modal("readChart", title, html, css, () => {
      dispose();
      ticket++;
    });
    ctx.setHandler(action);
    $("dialog").onpaste = (e) => {
      if (stage !== "start") return;
      const file = [...(e.clipboardData?.files || [])].find((f) => f.type.startsWith("image/"));
      if (file) {
        e.preventDefault();
        select(file);
      }
    };
  }
  function start() {
    stage = "start";
    ticket++;
    show(
      "图上取数",
      `<p>手里只有曲线图？在图上点出几个位置，就能估读两列数字。也可以先用本题的图跟着练。</p>
     <div class="notice">横轴　<b>${esc(fields[0])}</b><br>纵轴　<b>${esc(fields[1])}</b></div>
     <ol class="shortGuide"><li>截一张清晰的平面坐标图，保留两条轴、刻度数字和数据点。</li><li>横轴、纵轴各点两个已知刻度。再选数据点，最后逐行核对。</li></ol>
     <p class="hint">支持等间距数值轴与对数轴。每次只读一条曲线。断轴、双纵轴、类别图或斜拍变形的图请改用原表。只打开有权使用且不含隐私的图片。</p>
     <div class="dlgFoot">${
       button("toGrid", "回到填写", "quiet", "back") +
       button("practiceChart", "跟示例点一次", "outline", "sample") +
       button("ownChart", "选择坐标图", "primary", "photo")
     }</div>
     <p class="hint">也可直接粘贴截图。图片只在本机使用。${estimateNote}</p>`,
      "roomy",
    );
  }
  const state = () => ({
    calibrating: stage === "ticks",
    ticks,
    points,
    index,
    goal: demo && stage === "ticks" && index < 4 ? demo.ticks[index] : null,
  });
  function report(p) {
    const target = $("pointReadout");
    if (!target) return;
    let message = `已点 ${points.length} 个点`;
    const last = points.at(-1);
    try {
      if (p || last) {
        const { values, outside } = toValue(p || last.p);
        message += `　${outside ? "超出标记区 · " : ""}X ≈ ${fmt(values[0])}　Y ≈ ${fmt(values[1])}`;
      }
    } catch {}
    target.textContent = message;
  }
  function status() {
    if ($("finePosition"))
      $("finePosition").disabled = stage === "ticks" ? !ticks.some(Boolean) : !points.length;
    if (stage === "ticks") {
      const count = ticks.filter(Boolean).length;
      $("tickLead").textContent =
        index < 4
          ? `${tickNames[index]}　点${index < 2 ? "横" : "纵"}轴的${
              ["左侧", "右侧", "下方", "上方"][index]
            }刻度${demo ? "（橙圈处）" : "位置"}`
          : "四个位置已标好，请在下方填好并核对刻度值。";
      $("tickCount").textContent = count + " / 4";
      ticks.forEach((p, i) => {
        const node = $("tick-" + i);
        node.classList.toggle("isDone", !!p);
        node.classList.toggle("isPicking", i === index);
        node.setAttribute("aria-pressed", i === index ? "true" : "false");
        node.textContent = tickNames[i] + (p ? " ✓" : "");
      });
    } else {
      $("takeBack").disabled = !points.length;
      report(null);
    }
  }
  function record(p, distance) {
    try {
      if (stage === "ticks") {
        if (index >= 4)
          return notice("四个位置已经选好。点下面的 X1、X2、Y1 或 Y2 可以重选一个位置。");
        if (demo) {
          need(distance(demo.ticks[index]) <= 22, "先点橙色圆圈指示的刻度。");
          p = demo.ticks[index];
        }
        ticks[index] = p;
        const next = ticks.indexOf(null);
        index = next < 0 ? 4 : next;
      } else {
        need(points.length < 90, "一次最多估读 90 个位置，请先核对这一组。");
        if (demo) {
          const near = demo.marks.slice().sort((a, b) => distance(a) - distance(b))[0];
          need(distance(near) <= 19, "示例练习请点蓝色数据点。自己的图可以自由选点。");
          p = near;
        }
        need(
          !points.some((q) => Math.hypot(q.p[0] - p[0], q.p[1] - p[1]) < 1),
          "这个位置已经点过了。",
        );
        const measured = toValue(p);
        points.push({ p, measured });
      }
      status();
    } catch (e) {
      notice(e.message, true);
    }
  }
  function mark(calibrating) {
    stage = calibrating ? "ticks" : "points";
    const buttons = calibrating
      ? `<div class="tickGroup">${["横轴", "纵轴"]
          .map(
            (name, j) => `<div class="axisBox">
       <div class="axisTitle"><b>${name} · ${esc(
         fields[j],
       )}</b><label><input type="checkbox" id="isLog-${j}" ${logs[j] ? "checked" : ""} ${
         demo ? "disabled" : ""
       }>对数轴</label></div>
       <div class="tickInputs">${[j * 2, j * 2 + 1]
         .map(
           (i) =>
             `<span><button type="button" class="tickButton" data-act="resetTick" data-i="${i}" id="tick-${i}">${
               tickNames[i]
             }</button><input id="tickValue-${i}" inputmode="decimal" aria-label="${
               tickNames[i]
             } 的刻度值" placeholder="刻度值" maxlength="24" value="${esc(entries[i])}" ${
               demo ? "readonly" : ""
             }></span>`,
         )
         .join("")}</div>
       </div>`,
          )
          .join("")}</div>`
      : `<div id="pointReadout"></div>`;
    const foot = calibrating
      ? button("readStart", "换张图", "quiet", "back") +
        button("nextTicks", "刻度核对好了", "primary", "right")
      : button("previousTicks", "改刻度", "quiet", "back") +
        '<button id="takeBack" class="outline" data-act="takeBack">撤销上一个</button>' +
        button("reviewPoints", "核对读数", "primary", "right");
    show(
      (calibrating ? "1/3　标出刻度" : "2/3　点出读数") + (demo ? " · 练习图" : ""),
      `
     <div class="pointInfo">${
       calibrating
         ? '<b id="tickLead"></b><span id="tickCount"></span>'
         : `<b>${
             demo ? "点蓝色圆点，示例会自动对齐圆心。" : "沿一条曲线，依次点在要读的位置。"
           }</b><small>${hint()}</small>`
     }</div>
     <div id="pointHost"></div>
     ${buttons}
     <p class="hint">${
       calibrating
         ? demo
           ? "已填好示例数字。跟着橙圈点四次，横纵轴可共用同一个交点。"
           : "每条轴任选两个相距较远的刻度。点 X1 等按钮可重标。对数轴填实际值，如 1 和 100。"
         : "按住拖动可放大，松开选点。也可以聚焦图片，用方向键微调，回车确认。最多 90 个点。"
     }</p>
     <div class="dlgFoot">${
       demo ? "" : '<button class="fineButton" data-act="refine" id="finePosition">放大微调</button>'
     }${foot}</div>`,
      "pointDialog",
    );
    if (calibrating) {
      entries.forEach((_, i) => ($("tickValue-" + i).oninput = (e) => (entries[i] = e.target.value)));
      logs.forEach((_, i) => ($("isLog-" + i).onchange = (e) => (logs[i] = e.target.checked)));
    }
    status();
    surface = pointSurface($("pointHost"), picture, state, record, report);
  }
  const displayValues = (item) => item.adjusted || item.measured.values.map((v) => fmt(v, 4));
  function review() {
    stage = "review";
    const out = points.filter((x) => x.measured.outside).length;
    const row = (q, i) => `<tr>
     <th scope="row">${i + 1}${
       q.measured.outside ? '<small class="pointOutside">外推</small>' : ""
     }</th>
     ${displayValues(q)
       .map(
         (x, j) =>
           `<td><input aria-label="第 ${i + 1} 点的${
             j ? "纵" : "横"
           }坐标" maxlength="30" inputmode="decimal" value="${esc(
             x,
           )}" data-dot="${i}" data-dim="${j}"></td>`,
       )
       .join("")}
     <td>${button(
       "dropPoint",
       "",
       "iconText",
       "minus",
       `data-i="${i}" aria-label="删除第 ${i + 1} 点"`,
     )}</td></tr>`;
    show(
      "3/3　核对估读值",
      `<p>共 ${points.length} 个点，按点选顺序显示。每格最多保留四位有效数字，可按原图修正。${esc(
        def.inputHelp,
      )}</p>
      ${
        out
          ? `<div class="notice amber">${out} 个点超出了标记的刻度范围。请回图核对带「外推」的行。</div>`
          : ""
      }
      <div class="scrollTable pointRows"><table><thead><tr><th>点</th>${fields
        .map((f) => "<th>" + esc(f) + "</th>")
        .join("")}<th></th></tr></thead><tbody>${points.map(row).join("")}</tbody></table></div>
      <label class="remember"><input type="checkbox" id="pointOrder" ${
        order ? "checked" : ""
      }>计算前按横坐标从小到大排列</label>
      ${
        demo
          ? ""
          : `<label class="stack">图源（选填，随记录保存）<input id="figureRef" type="text" placeholder="例如 课件第 18 页 图 2-4" maxlength="70" value="${esc(
              reference,
            )}"></label>`
      }
      <div class="notice amber">${demo ? "这次是练习图。" : ""}${estimateNote}</div>
      <label class="remember"><input type="checkbox" id="pointCheck">已按原图核对刻度、单位和估读值</label>
      <div class="dlgFoot">${
        button("backPoints", "回图补点", "outline", "back") +
        button("usePoints", "带回计算", "primary", "check")
      }</div>`,
      "roomy",
    );
    if ($("figureRef")) $("figureRef").oninput = (e) => (reference = e.target.value);
    $("pointOrder").onchange = (e) => (order = e.target.checked);
    for (const field of $("dialog").querySelectorAll("[data-dot]")) {
      field.oninput = (e) => {
        const { dot, dim } = e.target.dataset,
          q = points[+dot];
        q.adjusted = displayValues(q);
        q.adjusted[+dim] = e.target.value;
        $("pointCheck").checked = false;
      };
    }
  }
  function refine() {
    const isAxis = stage === "ticks";
    const backToPoints = () => mark(isAxis);
    const handler = adjustPoints({
      show,
      picture,
      coordinates: isAxis ? ticks : points.map((q) => q.p),
      read: isAxis ? null : toValue,
      back: backToPoints,
      save: (coords) => {
        if (isAxis) ticks = coords;
        else {
          const revised = coords.map((p, i) => {
            const old = points[i];
            if (p[0] === old.p[0] && p[1] === old.p[1]) return old;
            need(
              !coords.some((q, j) => j !== i && Math.hypot(q[0] - p[0], q[1] - p[1]) < 1),
              "微调后有两个数据点重合，请重新检查。",
            );
            return { p, measured: toValue(p) };
          });
          points = revised;
        }
        backToPoints();
      },
    });
    ctx.setHandler(handler);
  }
  function action(k, el) {
    try {
      if (k === "refine" && !demo) return refine();
      if (k === "toGrid") return back();
      if (k === "ownChart") return ctx.chooseFile("image/png,image/jpeg,image/webp", select);
      if (k === "practiceChart") {
        const lesson = chartPractice(fields, session.originalRows);
        return setup(lesson.image, lesson);
      }
      if (k === "readStart") return start();
      if (k === "resetTick") {
        index = Number(el.dataset.i);
        status();
        surface.paint();
        return;
      }
      if (k === "nextTicks") {
        const next = calibrate(ticks, entries, logs);
        const values = points.map((q) => next(q.p));
        const newSig = JSON.stringify([ticks, entries, logs]);
        const changed = sig && sig !== newSig;
        toValue = next;
        sig = newSig;
        points.forEach((q, i) => {
          q.measured = values[i];
          if (changed) delete q.adjusted;
        });
        mark(false);
        if (changed && points.length) notice("已按新刻度重新估读所有点，请重新核对。");
      }
      if (k === "previousTicks") return mark(true);
      if (k === "takeBack") {
        points.pop();
        status();
        surface.paint();
      }
      if (k === "reviewPoints") {
        need(points.length > 0, "先点一个数据点。");
        return review();
      }
      if (k === "backPoints") return mark(false);
      if (k === "dropPoint") {
        points.splice(Number(el.dataset.i), 1);
        return points.length ? review() : mark(false);
      }
      if (k === "usePoints") {
        need($("pointCheck").checked, "请核对后勾选表格下面的确认框。");
        const rows = points.map((q, i) => {
          const v = displayValues(q).map(number);
          need(
            v.every((x) => Number.isFinite(x) && Math.abs(x) <= 1e12),
            "第 " + (i + 1) + " 个点需要两个有效数字，单位请放在表头。",
          );
          return v;
        });
        if (order) rows.sort((a, b) => a[0] - b[0]);
        const scales = logs.map(
          (log, i) =>
            (i ? "纵轴" : "横轴") +
            (log ? "对数" : "等距") +
            " " +
            entries[2 * i].trim() +
            " 至 " +
            entries[2 * i + 1].trim(),
        );
        const detail = [demo ? "课内练习图" : neat(reference, 70), ...scales]
          .filter(Boolean)
          .join("　·　");
        apply(rows, demo || classExample ? "estimatedDemo" : "estimated", detail);
      }
    } catch (e) {
      notice(e.message, true);
    }
  }
  start();
  if (incoming) select(incoming.file, incoming);
}
