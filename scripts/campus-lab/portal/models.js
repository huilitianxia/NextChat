(() => {
  const $ = (id) => document.getElementById(id);
  const embedded = window.frameElement?.getAttribute("data-campus-tool") === "home";
  const cards = [...document.querySelectorAll("[data-model]")];
  const filters = [...document.querySelectorAll("[data-filter]")];
  const search = $("modelFilter"),
    modal = $("modelDialog"),
    body = $("modelBody"),
    input = $("myMaterial");
  const notice = (text) => {
    $("materialNote").textContent = text;
    $("materialNote").hidden = !text;
  };
  const normalize = (text) => text.normalize("NFKC").toLowerCase().replace(/\s+/g, "");
  let filter = "all";
  const unsupported = {
    opj: "请在 Origin 里把工作表导出为 CSV，再打开「实验数据作图」。",
    opju: "请先用 Origin 导出 CSV 或 XLSX 数据列。",
    qpf: "请在 Quartus 工程中完成编译和仿真，再带回课堂参考表和 VCD 波形。",
    v: "网页不运行 Verilog。请带回仿真器导出的 VCD 和对应的参考表。",
    jl: "网页不运行脚本。用 MWORKS.Syslab 运行后，带回时间和输出两列 CSV。",
    ppt: "请用 PowerPoint 或 WPS 另存为 PPTX 或 PDF，再用「课件研读」。",
    pptm: "请把课件另存为无宏的 PPTX 或 PDF，网页只读取课件内容。",
    dcm: "这里不读取 DICOM 文件。请勿使用个人资料、真实病历或患者影像。",
    xls: "请将旧版表格另存为 XLSX 或 CSV，再选择文件。",
    slx: "请先在课程软件中导出两列数值，如时间和仿真输出。",
  };
  function update() {
    let n = 0;
    const term = normalize(search.value);
    const ext = /\.(\w+)$/.exec(term)?.[1] || "";
    for (const card of cards) {
      const word = normalize(
        card.dataset.words + card.querySelector(".modelCopy").textContent + card.dataset.accept,
      );
      const suffixes = (
        card.dataset.accept +
        " " +
        card.querySelector(".modelTags small").textContent.toLowerCase()
      ).split(/\s+/);
      const matches =
        !term || (ext && ext !== "syslab" ? suffixes.includes(ext) : word.includes(term));
      const match = matches && (filter === "all" || card.dataset.major === filter);
      card.hidden = !match;
      if (match) n++;
    }
    for (const btn of filters)
      btn.setAttribute("aria-pressed", String(filter === btn.dataset.filter));
    $("modelEmpty").hidden = n > 0;
    $("modelRecent").hidden = !!term || filter !== "all" || !$("modelRecent").querySelector("a");
    $("rhinoSamples").hidden = document.querySelector('[data-model="model"]').hidden;
    const advice = Object.hasOwn(unsupported, ext || term) ? unsupported[ext || term] : "";
    notice(advice || (term && n ? "找到 " + n + " 个工具。点「样例与用法」看文件能否读回。" : ""));
  }
  search.addEventListener("input", () => {
    filter = "all";
    update();
  });
  filters.forEach(
    (btn) =>
      (btn.onclick = () => {
        filter = btn.dataset.filter;
        search.value = "";
        update();
      }),
  );
  $("resetFinder").onclick = () => {
    filter = "all";
    search.value = "";
    update();
    search.focus();
  };
  function reset() {
    body.replaceChildren();
    modal.scrollTop = 0;
  }
  function close() {
    if (modal.open) modal.close();
    reset();
  }
  function show() {
    modal.showModal();
    modal.scrollTop = 0;
  }
  modal.addEventListener("cancel", (e) => {
    e.preventDefault();
    close();
  });
  modal.querySelector(".modelClose").onclick = close;
  modal.addEventListener("click", (e) => {
    if (e.target === modal) return close();
    const download = e.target.closest(".getSample");
    if (download) {
      const data = Uint8Array.from(atob(download.dataset.content), (ch) => ch.charCodeAt(0));
      const link = document.createElement("a");
      link.href = URL.createObjectURL(new Blob([data], { type: "application/octet-stream" }));
      link.download = download.dataset.filename;
      modal.append(link);
      link.click();
      link.remove();
      setTimeout(() => URL.revokeObjectURL(link.href), 30000);
      return;
    }
    if (e.target.closest("a[href]:not([download])")) close();
  });
  for (const card of cards)
    card.querySelector("[data-instructions]").onclick = () => {
      reset();
      body.append(card.querySelector("template").content.cloneNode(true));
      show();
    };
  if (embedded) document.documentElement.dataset.hosted = "true";
  // A narrow frame on a large monitor is still a desktop workspace. Follow
  // the host viewport and keep DOM order aligned with visual and tab order.
  const viewport = (embedded ? window.parent : window).matchMedia("(max-width: 1023.98px)");
  const priorities = (embedded ? window.frameElement.dataset.modelPriority || "" : "").split(" ").filter(Boolean);
  const original = [...cards];
  const mobileFirst = ["slide", "study", "curve"];
  const desktopTools = new Set(["circuit", "molecule", "model"]);
  function arrange() {
    const mobile = viewport.matches;
    document.documentElement.toggleAttribute("data-handheld", mobile);
    const rank = (card) => {
      const first = mobileFirst.indexOf(card.dataset.model);
      if (mobile && first >= 0) return first - mobileFirst.length;
      const idx = priorities.indexOf(card.dataset.major);
      return idx < 0 ? priorities.length : idx;
    };
    const sorted = [...original].sort((a, b) => rank(a) - rank(b));
    if (cards.some((node, index) => sorted[index] !== node)) {
      cards.splice(0, cards.length, ...sorted);
      document.querySelector(".modelGrid").append(...cards);
    }
    for (const card of cards) {
      if(!desktopTools.has(card.dataset.model)) continue;
      const hint=card.querySelector(".computerHint");
      if(!mobile)hint?.remove();
      else if (!hint) {
        const tip=document.createElement("span");
        tip.className="computerHint";
        tip.textContent="推荐电脑端";
        card.querySelector(".modelTags").append(tip);
      }
    }
  }
  arrange();
  viewport.addEventListener("change",arrange);
  if (!embedded) return;
  const recent = $("modelRecent");
  document.addEventListener("campus:recent", (e) => {
    if (e.target !== document || !Array.isArray(e.detail)) return;
    const routes = new Map();
    for (const card of cards) {
      const link = card.querySelector("a.enterModel");
      const topic = link.hash.slice(1) || card.dataset.model;
      const name = card.querySelector("h3").textContent;
      routes.set(topic, [link.href, name]);
      if (topic === "power/logic")
        routes.set("power/trace", [link.href.replace("#power/logic", "#power/trace"), "仿真回读"]);
    }
    recent.replaceChildren(element("span", "接着做"));
    for (const path of new Set(e.detail.slice(0, 3))) {
      const route = routes.get(path);
      if (!route) continue;
      const a = element("a", route[1]);
      a.href = route[0];
      recent.append(a);
    }
    recent.hidden = !!normalize(search.value) || filter !== "all" || !recent.querySelector("a");
  });
  const position = (mode) => {
    close();
    document.documentElement.toggleAttribute("data-models-only", mode === "models");
    window.scrollTo(0, 0);
  };
  position(location.hash === "#models" ? "models" : "start");
  document.addEventListener("campus:tool", (e) => {
    if (e.target !== document || !["models", "start"].includes(e.detail?.topic)) return;
    position(e.detail.topic);
    e.preventDefault();
  });
  document.querySelector(".modelHeading p").textContent = "拖入文件或试用样例。文件不会随提问发送。";
  $("openMaterial").hidden = false;
  $("materialHelp").hidden = false;
  $("openMaterial").onclick = () => input.click();
  function element(tag, value, cl) {
    const node = document.createElement(tag);
    node.textContent = value;
    if (cl) node.className = cl;
    return node;
  }
  function offer(file) {
    if (!file) return;
    reset();
    const ext = (/\.([a-zA-Z0-9]+)$/.exec(file.name)?.[1] || "").toLowerCase();
    const limit = { pdf: 100, "3dm": 48, dxf: 32, dwg: 32, pptx: 100, vcd: 5 }[ext] || 8;
    const choices = cards.filter(
      (card) =>
        card.dataset.accept.split(" ").includes(ext) &&
        !(ext === "pptx" && file.size > 16 * 1048576 && card.dataset.model === "slide"),
    );
    if (ext === "pptx")
      choices.sort(
        (a, b) => Number(a.dataset.model !== "study") - Number(b.dataset.model !== "study"),
      );
    const fail = !file.size
      ? "这个文件是空的。"
      : file.size > limit * 1048576
      ? "这个格式最多可选 " + limit + " MB 的文件。"
      : !choices.length
      ? Object.hasOwn(unsupported, ext)
        ? unsupported[ext]
        : "暂不支持这个格式。请先导出 PDF、CSV、XLSX 或本页列出的模型文件。"
      : "";
    const title = element("h2", fail ? "请换一份文件" : "用哪个工具打开？");
    title.id = "howTitle";
    body.append(
      title,
      element(
        "p",
        file.name +
          " · " +
          (file.size >= 1048576
            ? (file.size / 1048576).toFixed(2) + " MB"
            : Math.ceil(file.size / 1024) + " KB"),
      ),
    );
    const photo = ["png", "jpg", "jpeg"].includes(ext);
    const note =
      fail ||
      (ext === "pptx"
        ? file.size > 16 * 1048576
          ? "这份课件可直接研读。识图练习的答案页读回仅支持 16 MB 以内的本站课件。"
          : "老师发的幻灯片选「课件研读」。只有本站导出的课堂识图题，才选「识图自测课件」。"
        : photo
        ? "仅限教学图片。请确认已去除个人信息。"
        : "只会把这份文件交给你选中的工具，在本机处理。请勿选择个人隐私资料。");
    body.append(element("p", note, "finePrint"));
    const group = element("div", "", "fileOptions");
    body.append(group);
    if (fail) {
      const redo = element("button", "重新选择");
      redo.type = "button";
      redo.onclick = () => {
        close();
        input.click();
      };
      group.append(redo);
      return show();
    }
    const option = (route, label, info) => {
      const b = element("button", "");
      b.type = "button";
      b.dataset.openAs = route;
      const words = element("span", label);
      words.append(element("small", info));
      b.append(words, element("span", "→"));
      group.append(b);
      b.onclick = () => {
        const accepted = !window.frameElement.dispatchEvent(
          new CustomEvent("campus:from-tool", {
            cancelable: true,
            detail: { type: "material", route, file },
          }),
        );
        if (accepted) close();
        else {
          group.previousElementSibling.textContent =
            "这份文件还没打开。请核对大小和后缀，或先打开工具再选文件。";
          modal.scrollTop = 0;
        }
      };
    };
    if (["csv", "txt", "tsv", "xlsx"].includes(ext)) {
      group.classList.add("chooseTable");
      option("inspect", "按表头找练习", "先看前三行，按列名和单位推荐。核对后再计算。");
      group.append(element("h3", "或自己选工具"));
    }
    if (ext === "xlsx")
      option("topics", "恢复本站 Excel", "适用于带「复算参数」工作表的文件，按文件内容找到练习。");
    const info = {
      study:
        ext === "pptx" ? "按顺序提取正文与表格，单独查看讲者备注。" : "逐页识别 PDF，按章节整理。",
      model: "看几何、图层和单位，先检查再替换当前模型。",
      cad: "在本机打开二维模型空间，查看图层、文字和标注。",
      circuit:
        ext === "ms14" ? "仅能核对本站未改动的初始工程。" : "只读课堂接线模板。确认参数后重算。",
      molecule: "仅支持单分子，文件不超过 250 KB。",
      slide: ext === "pptx" ? "只读本站课件的答案页。" : "在图中标位置，生成识图练习。",
      step: "时间（秒）、仿真输出两列，叠加到阶跃响应。",
      logic: ext === "vcd" ? "核对当前的课堂参考表。" : "只接受课堂仿真包里的 expected.csv。",
      plot: "任意两列，先预览读数、选列和单位。",
      curve: "按普通表格读时间和浓度两列，先核对单位。",
    };
    for (const card of choices) {
      const k = card.dataset.model;
      const path = card.dataset.transfer || card.querySelector("a").hash.slice(1) || k;
      const name = card.querySelector("h3").textContent;
      option(path, k === "logic" ? "仿真回读" : name, info[k]);
    }
    if (ext === "csv" || ext === "xlsx" || ext === "tsv" || ext === "txt") {
      option("power/filter", "对照扫频", "频率和幅值比或增益，按表头和单位核对。");
      option("pharm/release", "溶出曲线", "时间和浓度，另核对体积和取样参数。");
      option("chem/rate", "反应级数", "时间和反应物浓度两列。");
    }
    show();
  }
  input.onchange = () => {
    const f = input.files[0];
    input.value = "";
    offer(f);
  };
  let drag = 0;
  function files(e) {
    return e.dataTransfer?.types?.includes("Files");
  }
  document.addEventListener("dragenter", (e) => {
    if (files(e) && !modal.open) {
      drag++;
      $("fileVeil").hidden = false;
    }
  });
  document.addEventListener("dragover", (e) => {
    if (files(e)) e.preventDefault();
  });
  document.addEventListener("dragleave", () => {
    if (--drag <= 0) {
      drag = 0;
      $("fileVeil").hidden = true;
    }
  });
  document.addEventListener("drop", (e) => {
    if (!files(e)) return;
    e.preventDefault();
    drag = 0;
    $("fileVeil").hidden = true;
    if (modal.open) return;
    if (e.dataTransfer.files.length === 1) offer(e.dataTransfer.files[0]);
    else {
      notice("请一次只选择一个文件。");
      $("materialNote").scrollIntoView({ block: "center" });
    }
  });
})();
