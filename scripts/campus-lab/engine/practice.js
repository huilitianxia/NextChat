import { hosted, toChat } from "./host.js";
// Only a short random rendezvous code goes into the address bar. The payload stays
// between two top-level, same-origin tabs in this browser. No persisted mailbox.
export const majors = {
  chem: "化学与化工",
  pharm: "药学",
  power: "电气工程",
  space: "建筑设计",
  clinic: "临床医学",
};
export const imageTasks = {
  "chem/standard": ["标准曲线", "标准浓度、吸光度"],
  "chem/plot": ["两列数据作图", "横坐标、纵坐标"],
  "chem/rate": ["反应级数", "时间、浓度"],
  "chem/vapor": ["汽化焓", "温度、饱和蒸气压"],
  "chem/pipe": ["管道阻力", "流量、沿程压降"],
  "chem/peak": ["峰面积", "横坐标、响应值"],
  "pharm/plot": ["两列数据作图", "横坐标、纵坐标"],
  "pharm/curve": ["药时曲线", "时间、浓度"],
  "pharm/standard": ["标准曲线", "标准浓度、吸光度"],
  "pharm/release": ["溶出练习", "时间、实测浓度"],
  "power/scope": ["示波器", "时间、第一路电压、第二路电压", "table"],
  "power/spectrum": ["频谱", "等间隔时间、信号值", "table"],
  "clinic/slide": ["遮挡识图", "仅使用不含个人信息的教学图", "slide"],
};
export function eligible(kind, path) {
  if (kind === "cells") return path === "chem/plot";
  if (kind === "cards") return Object.keys(majors).some((k) => k + "/cards" === path);
  if (!Object.hasOwn(imageTasks, path)) return false;
  const limit = imageTasks[path][2];
  return limit ? kind === limit : kind === "graph" || kind === "table";
}
export function linkAvailable() {
  if (hosted) return true;
  return (
    window.top === window &&
    /^https?:$/.test(location.protocol) &&
    !!globalThis.crypto?.getRandomValues &&
    typeof BroadcastChannel === "function"
  );
}
function connect(token, finish) {
  const channel = new BroadcastChannel("campus.practice.v1." + token);
  let closed = false;
  const timeout = setTimeout(() => close("expired"), 45000);
  const leave = () => close();
  window.addEventListener("pagehide", leave);
  window.addEventListener("hashchange", leave);
  function close(reason) {
    if (closed) return;
    closed = true;
    clearTimeout(timeout);
    window.removeEventListener("pagehide", leave);
    window.removeEventListener("hashchange", leave);
    channel.close();
    if (reason) finish(reason);
  }
  return { channel, close };
}
export function passToStudio(path, payload, finish) {
  if (!linkAvailable() || !eligible(payload.kind, path)) throw Error("当前浏览器请使用下载方式。");
  if (hosted) {
    let cancelled = false;
    const receive = (ok) => {
      if (!cancelled) finish(ok ? "ok" : "failed");
    };
    if (!toChat({ type: "practice", topic: path, payload, finish: receive })) receive(false);
    return () => {
      cancelled = true;
    };
  }
  const token = Array.from(crypto.getRandomValues(new Uint8Array(16)), (v) =>
    v.toString(16).padStart(2, "0"),
  ).join("");
  const { channel, close } = connect(token, finish);
  let sent = false;
  channel.onmessage = (event) => {
    if (event.origin !== location.origin) return;
    if (!sent && event.data === "ready") {
      sent = true;
      try {
        channel.postMessage({ path, payload });
      } catch {
        close("failed");
      }
    } else if (sent && event.data === "received") close("ok");
    else if (sent && event.data === "failed") close("failed");
  };
  channel.onmessageerror = () => close("failed");
  try {
    window.open(
      "../studio/index.html#" + path + "?practice=" + token,
      "_blank",
      "noopener,noreferrer",
    );
  } catch {
    close("failed");
  }
  return close;
}
export function safeInput(path, payload) {
  if (!payload || !eligible(payload.kind, path)) return false;
  if (payload.kind === "cells") {
    const data = payload.rows;
    return (
      Number.isInteger(payload.page) &&
      payload.page > 0 &&
      payload.page <= 1000 &&
      Array.isArray(data) &&
      data.length > 0 &&
      data.length <= 4000 &&
      data.some((row) => Array.isArray(row) && row.length >= 2) &&
      data.every(
        (row) =>
          Array.isArray(row) &&
          row.length <= 90 &&
          row.every((s) => typeof s === "string" && s.length <= 6000),
      ) &&
      data.reduce((total, row) => total + row.reduce((n, x) => n + x.length, 0), 0) <= 250000
    );
  }
  if (payload.kind === "cards") {
    return (
      Array.isArray(payload.cards) &&
      payload.cards.length > 0 &&
      payload.cards.length <= 300 &&
      payload.cards.every(
        (row) =>
          Array.isArray(row) &&
          row.length === 3 &&
          row.every((c) => typeof c === "string" && c.length <= 400),
      )
    );
  }
  return (
    Number.isInteger(payload.page) &&
    payload.page > 0 &&
    payload.page <= 1000 &&
    payload.file instanceof File &&
    payload.file.type === "image/png" &&
    payload.file.size > 0 &&
    payload.file.size <= 8388608
  );
}
export function collectFromCourse(path, onPayload, notice) {
  const code = location.hash.match(/^#[a-z]+\/[a-z]+\?practice=([a-f0-9]{32})$/)?.[1];
  if (!code) return;
  const help = () => notice("这次没有接到课件。可回到原页下载卡片或图片，再在这里打开。", true);
  let link;
  try {
    history.replaceState(null, "", location.pathname + location.search + "#" + path);
    if (!linkAvailable()) return help();
    link = connect(code, help);
    let seen = false;
    const { channel, close } = link;
    channel.onmessageerror = () => close("failed");
    channel.onmessage = (event) => {
      if (seen || event.origin !== location.origin || event.data?.path !== path) return;
      seen = true;
      try {
        if (!safeInput(path, event.data.payload)) throw Error("unexpected format");
        onPayload(event.data.payload);
        channel.postMessage("received");
        close();
      } catch {
        channel.postMessage("failed");
        close("failed");
      }
    };
    channel.postMessage("ready");
  } catch {
    link?.close();
    help();
  }
}
