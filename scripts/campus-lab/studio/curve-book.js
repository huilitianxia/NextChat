import { esc, need, neat } from "./base.js";
import { colIndex, sheetParts, zipFiles } from "./office.js";
import { paramsSheet } from "./restore.js";
import { estimated } from "./read-axis.js";

const { xml, sheetNS, links, types, sheetStyle, xCell } = sheetParts;
const rel = "http://schemas.openxmlformats.org/officeDocument/2006/relationships";
const text = (address, value, style = 0) =>
  `<c r="${address}" t="inlineStr" s="${style}"><is><t>${esc(neat(value, 500))}</t></is></c>`;
const num = (address, value) => `<c r="${address}" s="3"><v>${value}</v></c>`;
const formula = (address, expr, value, style = 0) =>
  `<c r="${address}" s="${style}"${typeof value === "string" ? ' t="str"' : ""}><f>${esc(
    expr,
  )}</f><v>${esc(String(value))}</v></c>`;
const row = (i, body, h = 24) => `<row r="${i}" ht="${h}" customHeight="1">${body}</row>`;
const head = (values) => row(1, values.map((v, j) => text(colIndex(j) + "1", v, 1)).join(""), 31);
function sheet(widths, rows, tail = "", freeze = true) {
  const columns = widths
    .map((w, i) => `<col min="${i + 1}" max="${i + 1}" width="${w}" customWidth="1"/>`)
    .join("");
  return (
    xml +
    `<worksheet xmlns="${sheetNS}" xmlns:r="${rel}"><sheetViews><sheetView workbookViewId="0" showGridLines="0">${
      freeze ? '<pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/>' : ""
    }</sheetView></sheetViews><sheetFormatPr defaultRowHeight="19"/><cols>${columns}</cols><sheetData>${rows}</sheetData>${tail}</worksheet>`
  );
}
const extraStyle = sheetStyle
  .replace('<fonts count="2">', '<fonts count="4">')
  .replace(
    "</fonts>",
    '<font><sz val="11"/><color rgb="FF1556A1"/><name val="Microsoft YaHei"/></font><font><b/><sz val="15"/><color rgb="FF155C53"/><name val="Microsoft YaHei"/></font></fonts>',
  )
  .replace('<cellXfs count="3">', '<cellXfs count="5">')
  .replace(
    "</cellXfs>",
    [2, 3]
      .map(
        (id) =>
          `<xf numFmtId="0" fontId="${id}" fillId="3" borderId="0" xfId="0" applyFont="1" applyFill="1" applyAlignment="1"><alignment vertical="center" horizontal="center"/></xf>`,
      )
      .join("") + "</cellXfs>",
  );
const merge = (refs) =>
  `<mergeCells count="${refs.length}">${refs
    .map((r) => `<mergeCell ref="${r}"/>`)
    .join("")}</mergeCells>`;
const drawing =
  xml +
  `<xdr:wsDr xmlns:xdr="http://schemas.openxmlformats.org/drawingml/2006/spreadsheetDrawing" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main">
<xdr:twoCellAnchor><xdr:from><xdr:col>0</xdr:col><xdr:colOff>0</xdr:colOff><xdr:row>6</xdr:row><xdr:rowOff>0</xdr:rowOff></xdr:from>
<xdr:to><xdr:col>6</xdr:col><xdr:colOff>0</xdr:colOff><xdr:row>20</xdr:row><xdr:rowOff>0</xdr:rowOff></xdr:to>
<xdr:graphicFrame macro=""><xdr:nvGraphicFramePr><xdr:cNvPr id="2" name="浓度对时间的散点连线图"/><xdr:cNvGraphicFramePr/></xdr:nvGraphicFramePr>
<xdr:xfrm><a:off x="0" y="0"/><a:ext cx="0" cy="0"/></xdr:xfrm><a:graphic><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/chart">
<c:chart xmlns:c="http://schemas.openxmlformats.org/drawingml/2006/chart" xmlns:r="${rel}" r:id="rId1"/></a:graphicData></a:graphic></xdr:graphicFrame><xdr:clientData/></xdr:twoCellAnchor></xdr:wsDr>`;

function scatter(rows, labels) {
  const axis = (i) => `<c:valAx><c:axId val="${
    1 + i
  }"/><c:scaling><c:orientation val="minMax"/><c:min val="0"/></c:scaling><c:delete val="0"/><c:axPos val="${
    i ? "l" : "b"
  }"/>
  ${
    i
      ? '<c:majorGridlines><c:spPr><a:ln w="9000"><a:solidFill><a:srgbClr val="E3ECE8"/></a:solidFill></a:ln></c:spPr></c:majorGridlines>'
      : ""
  }
  <c:title><c:tx><c:rich><a:bodyPr/><a:lstStyle/><a:p><a:r><a:rPr lang="zh-CN" sz="1050"/><a:t>${esc(
    labels[i],
  )}</a:t></a:r></a:p></c:rich></c:tx><c:overlay val="0"/></c:title>
  <c:numFmt formatCode="General" sourceLinked="0"/><c:tickLblPos val="nextTo"/><c:crossAx val="${
    2 - i
  }"/><c:crosses val="autoZero"/><c:crossBetween val="midCat"/></c:valAx>`;
  const data = (axis, j) =>
    `<c:${axis}Val><c:numRef><c:f>'输入数据'!$${colIndex(j)}$2:$${colIndex(j)}$${
      rows.length + 1
    }</c:f><c:numCache><c:formatCode>General</c:formatCode><c:ptCount val="${rows.length}"/>${rows
      .map((v, i) => `<c:pt idx="${i}"><c:v>${v[j]}</c:v></c:pt>`)
      .join("")}</c:numCache></c:numRef></c:${axis}Val>`;
  return (
    xml +
    `<c:chartSpace xmlns:c="http://schemas.openxmlformats.org/drawingml/2006/chart" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main">
  <c:lang val="zh-CN"/><c:chart><c:autoTitleDeleted val="1"/><c:plotArea><c:layout/><c:scatterChart><c:scatterStyle val="lineMarker"/><c:varyColors val="0"/>
  <c:ser><c:idx val="0"/><c:order val="0"/><c:tx><c:v>采样浓度</c:v></c:tx><c:spPr><a:ln w="28000"><a:solidFill><a:srgbClr val="12695C"/></a:solidFill></a:ln></c:spPr>
  <c:marker><c:symbol val="circle"/><c:size val="6"/><c:spPr><a:solidFill><a:srgbClr val="C46532"/></a:solidFill><a:ln><a:noFill/></a:ln></c:spPr></c:marker>
  ${data("x", 0)}${data(
    "y",
    1,
  )}<c:smooth val="0"/></c:ser><c:axId val="1"/><c:axId val="2"/></c:scatterChart>${axis(0)}${axis(
    1,
  )}</c:plotArea>
  <c:plotVisOnly val="0"/><c:dispBlanksAs val="gap"/></c:chart><c:spPr><a:ln><a:noFill/></a:ln></c:spPr></c:chartSpace>`
  );
}
export async function curveBook(def, session, stats) {
  const { p, rows } = session,
    n = rows.length,
    end = n + 1,
    labels = def.columns(p);
  need(
    n >= 2 &&
      n <= 10000 &&
      rows.every(([t, c]) => Number.isFinite(t) && Number.isFinite(c) && t >= 0 && c >= 0) &&
      Number.isFinite(stats.auc),
    "请先核对时间和浓度。",
  );
  const note = estimated(session.origin)
    ? "图上估读，请用原始表格核对"
    : session.origin === "sample"
    ? "课堂示例，不能作为实测数据"
    : "课堂练习，请核对原始记录";
  const sheetNames = ["曲线与指标", "输入数据", "分段复算", "复算参数"];
  const input =
    head(labels) +
    rows.map(([t, c], i) => row(i + 2, num("A" + (i + 2), t) + num("B" + (i + 2), c))).join("");
  const steps =
    head([...labels, "时间差 (" + p.time + ")", "区间面积", "累计面积", "输入检查"]) +
    stats.store
      .map(([t, c, dt, a, sum], i) => {
        const k = i + 2,
          prior = k - 1,
          cell = (letter) => "'输入数据'!" + letter + k,
          pair = cell("A") + ":B" + k;
        const check = `IF(COUNT(${pair})<>2,"缺失或非数字",IF(MIN(${pair})<0,"有负数",${
          i ? `IF(A${k}<=A${prior},"时间未递增","通过")` : '"通过"'
        }))`;
        const ok = (formula) => `IF(F${k}="通过",${formula},"")`;
        return row(
          k,
          formula("A" + k, `IF(ISNUMBER(${cell("A")}),${cell("A")},"")`, t) +
            formula("B" + k, `IF(ISNUMBER(${cell("B")}),${cell("B")},"")`, c) +
            formula("C" + k, ok(i ? `A${k}-A${prior}` : "0"), dt) +
            formula("D" + k, ok(i ? `(B${prior}+B${k})*C${k}/2` : "0"), a) +
            formula("E" + k, i ? `IF(COUNT(E${prior},D${k})=2,E${prior}+D${k},"")` : "D2", sum, 2) +
            formula("F" + k, check, "通过"),
        );
      })
      .join("");
  const checks = `AND(COUNTIF('分段复算'!F2:F${end},"通过")=${n},COUNTA('输入数据'!A:B)=${
    2 * n + 2
  })`;

  const summary =
    row(1, text("A1", "药时曲线  /  " + note, 1), 34) +
    row(
      2,
      text(
        "A2",
        `只改「输入数据」的蓝色数值，保留 ${n} 行、原列名和单位。更换点数请回网页重新导出。`,
      ),
      29,
    ) +
    row(
      3,
      formula(
        "A3",
        `IF(${checks},"输入有效，时间严格递增","请检查分段复算表的 F 列、数据行数和单位，暂勿使用图表")`,
        "输入有效，时间严格递增",
        2,
      ),
    ) +
    row(
      4,
      text("A4", "峰浓度 (" + p.unit + ")", 1) +
        text("C4", "首次达峰 (" + p.time + ")", 1) +
        text("E4", "区间总面积 (" + p.unit + " · " + p.time + ")", 1),
    ) +
    row(
      5,
      formula("A5", `IF(${checks},MAX('分段复算'!B2:B${end}),"")`, stats.max, 4) +
        formula(
          "C5",
          `IF(ISNUMBER(A5),INDEX('分段复算'!A2:A${end},MATCH(A5,'分段复算'!B2:B${end},0)),"")`,
          stats.tmax,
          4,
        ) +
        formula("E5", `IF(ISNUMBER(A5),'分段复算'!E${end},"")`, stats.auc, 4),
      35,
    ) +
    row(
      21,
      text("A21", "按相邻两次读数的平均浓度乘时间差，逐段相加。只计算首、末采样点之间的面积。", 2),
      27,
    ) +
    row(
      22,
      text(
        "A22",
        "仅限课堂练习，勿录入个人资料。将原工作簿交回网页可重画曲线，网页会用输入数据重新计算。",
      ),
      28,
    );
  const meta = paramsSheet({ id: "pharm", title: "药学" }, def, session);
  meta.rows.push(["模型行数", n, "此表由课堂模型生成。请保持工作表结构和原始数据行数。"]);
  const files = {
    "_rels/.rels": links([["officeDocument", "xl/workbook.xml"]]),
    "[Content_Types].xml": types([
      ["xl/workbook.xml", "spreadsheetml.sheet.main"],
      ["xl/styles.xml", "spreadsheetml.styles"],
      ["xl/drawings/drawing1.xml", "drawing"],
      ["xl/charts/chart1.xml", "drawingml.chart"],
      ...sheetNames.map((_, i) => [
        "xl/worksheets/sheet" + (i + 1) + ".xml",
        "spreadsheetml.worksheet",
      ]),
    ]),
    "xl/workbook.xml":
      xml +
      `<workbook xmlns="${sheetNS}" xmlns:r="${rel}"><bookViews><workbookView activeTab="0"/></bookViews><sheets>${sheetNames
        .map((x, i) => `<sheet name="${x}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`)
        .join("")}</sheets><calcPr calcId="191029" calcMode="auto" fullCalcOnLoad="1"/></workbook>`,
    "xl/_rels/workbook.xml.rels": links([
      ...sheetNames.map((_, i) => ["worksheet", "worksheets/sheet" + (i + 1) + ".xml"]),
      ["styles", "styles.xml"],
    ]),
    "xl/styles.xml": extraStyle,
    "xl/worksheets/sheet1.xml": sheet(
      [17, 17, 17, 17, 17, 17],
      summary,
      merge([
        "A1:F1",
        "A2:F2",
        "A3:F3",
        "A4:B4",
        "C4:D4",
        "E4:F4",
        "A5:B5",
        "C5:D5",
        "E5:F5",
        "A21:F21",
        "A22:F22",
      ]) +
        '<pageMargins left="0.35" right="0.35" top="0.4" bottom="0.4" header="0.2" footer="0.2"/><drawing r:id="rId1"/>',
      false,
    ),
    "xl/worksheets/sheet2.xml": sheet([25, 26], input),
    "xl/worksheets/sheet3.xml": sheet([20, 20, 19, 20, 20, 24], steps),
    "xl/worksheets/sheet4.xml": sheet(
      meta.widths,
      [meta.head, ...meta.rows]
        .map((a, i) => row(i + 1, a.map((v, j) => xCell(v, j, i)).join(""), 28))
        .join(""),
    ),
    "xl/worksheets/_rels/sheet1.xml.rels": links([["drawing", "../drawings/drawing1.xml"]]),
    "xl/drawings/drawing1.xml": drawing,
    "xl/drawings/_rels/drawing1.xml.rels": links([["chart", "../charts/chart1.xml"]]),
    "xl/charts/chart1.xml": scatter(rows, labels),
  };
  return zipFiles(files);
}
