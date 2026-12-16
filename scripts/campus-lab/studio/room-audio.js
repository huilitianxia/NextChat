import { need } from "./base.js";
const rate = 24000;
const randomSource = (seed) => () => {
  seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
  return seed / 2147483648 - 1;
};
const scaled = (v, peak = 0.6) => {
  let max = 0;
  for (const x of v) max = Math.max(Math.abs(x), max);
  if (max > 1e-8) for (let i = 0; i < v.length; i++) v[i] = (v[i] * peak) / max;
  return v;
};
function sound(kind) {
  const clap = kind === "clap",
    length = clap ? 0.097 : 0.49;
  const a = new Float32Array(length * rate),
    rand = randomSource(180);
  let prev = 0;
  for (let i = 0; i < a.length; i++) {
    const t = i / rate,
      beat = t % 0.145,
      n = rand();
    const strike =
      (n - prev * 0.42) *
      Math.min(1, t * 2600) *
      (Math.exp(-85 * t) + (t > 0.012 ? 0.55 * Math.exp(-140 * (t - 0.012)) : 0));
    const f = [440, 554.37, 659.255, 880][Math.min(3, Math.floor(t / 0.145))];
    const tone =
      (Math.sin(2 * Math.PI * f * t) + 0.24 * Math.sin(4 * Math.PI * f * t)) *
      Math.min(1, beat * 400) *
      Math.exp(-32 * beat);
    a[i] = (clap ? strike : tone) * Math.min(1, (length - t) * 200);
    prev = n;
  }
  return scaled(a);
}
export function impulse(scene, treated) {
  const rt = treated ? scene.after : scene.before;
  const initial = scene.direct / 343,
    n = Math.ceil(Math.min(6, rt) * rate) + Math.ceil(initial * rate) + 120;
  const a = new Float32Array(n);
  a[Math.round(initial * rate)] = 1;
  for (const v of scene.bounces) {
    const amp = ((Math.sqrt(1 - (treated ? v.b : v.a)) * scene.direct) / v.r) * 0.72;
    const i = Math.round((v.r * rate) / 343);
    if (i < n) a[i] += amp;
  }
  // Exponential pressure envelope, falling by 60 dB in one estimated reverberation time.
  const start = Math.round((initial + 0.022) * rate),
    rand = randomSource(470);
  let last = 0;
  for (let i = start; i < n; i++) {
    const dt = (i - start) / rate;
    last = 0.46 * last + 0.54 * rand();
    a[i] +=
      0.085 *
      last *
      Math.min(1, dt / 0.01) *
      Math.exp((-Math.log(1000) * dt) / rt) *
      Math.min(1, (n - i) / 200);
  }
  return a;
}
let context,
  active,
  epoch = 0;
function startAudio() {
  const C = window.AudioContext || window.webkitAudioContext;
  need(C, "此浏览器不能播放，请下载声音试听。");
  if (!context || context.state === "closed") context = new C();
  return context;
}
export async function clip(f) {
  need(f.size > 0 && f.size <= 6 * 1024 * 1024, "请选择 6 MB 以内的语音片段。");
  let pcm;
  try {
    pcm = await startAudio().decodeAudioData(await f.arrayBuffer());
  } catch {
    throw Error("请换一段浏览器可以播放的 MP3、WAV 或 M4A。");
  }
  const v = pcm.getChannelData(0),
    n = Math.floor(rate * Math.min(pcm.duration, 4)),
    out = new Float32Array(n);
  need(n > rate * 0.05, "录音很短，请选至少 0.1 秒的声音。");
  for (let i = 0; i < n; i++) {
    const pos = (i * pcm.sampleRate) / rate,
      j = Math.floor(pos);
    out[i] = (v[j] + ((v[j + 1] ?? v[j]) - v[j]) * (pos - j)) * Math.min(1, i / 100, (n - i) / 350);
  }
  need(
    out.some((v) => Math.abs(v) > 1e-6),
    "这段音频开头没有声音。请先截取要听的部分。",
  );
  return scaled(out);
}
async function convolve(input, ir) {
  const C = window.OfflineAudioContext || window.webkitOfflineAudioContext;
  need(C, "此浏览器暂不支持声音合成。");
  const c = new C(1, input.length + ir.length - 1, rate);
  const buffer = (a) => {
    const b = c.createBuffer(1, a.length, rate);
    b.getChannelData(0).set(a);
    return b;
  };
  const source = c.createBufferSource(),
    fx = c.createConvolver();
  fx.normalize = false;
  fx.buffer = buffer(ir);
  source.buffer = buffer(input);
  source.connect(fx);
  fx.connect(c.destination);
  source.start(0);
  return (await c.startRendering()).getChannelData(0).slice();
}
export async function renderRoom(scene, s, mode) {
  const dry = s.audio || sound(s.p.sample);
  if (mode === "dry") return scaled(dry.slice(), 0.47);
  const y = async (treated) => convolve(dry, impulse(scene, treated));
  if (mode !== "both") return scaled(await y(mode === "after"), 0.47);
  const a = await y(false),
    b = await y(true),
    out = new Float32Array(a.length + b.length + roundGap());
  out.set(a);
  out.set(b, a.length + roundGap());
  return scaled(out, 0.47);
}
const roundGap = () => Math.round(rate * 0.48);
export function stopRoom() {
  epoch++;
  const old = active;
  active = null;
  if (old) {
    try {
      old.stop();
      old.disconnect();
    } catch {}
  }
}
export async function playRoom(mode, ctx) {
  stopRoom();
  const key = epoch,
    c = startAudio(),
    s = ctx.session;
  if (c.state === "suspended") await c.resume();
  const rendered = await renderRoom(ctx.result.scene, s, mode);
  if (!ctx.current(s) || key !== epoch) return;
  const b = c.createBuffer(1, rendered.length, rate);
  b.getChannelData(0).set(rendered);
  const source = c.createBufferSource();
  source.buffer = b;
  source.connect(c.destination);
  active = source;
  const message = {
    dry: "原声",
    before: "加材料前",
    after: "加材料后",
    both: "先听原教室，停顿后再听改造版",
  }[mode];
  const status = document.getElementById("listening");
  if (status) status.textContent = "正在播放 · " + message;
  source.onended = () => {
    if (active === source) {
      active = null;
      source.disconnect();
      if (status?.isConnected) status.textContent = "试听结束 · 可换一个位置再听";
    }
  };
  source.start();
}
export function wav(v) {
  const buf = new ArrayBuffer(44 + 2 * v.length),
    w = new DataView(buf),
    t = (p, s) => [...s].forEach((ch, i) => w.setUint8(p + i, ch.charCodeAt(0))),
    u = (p, x) => w.setUint32(p, x, true),
    h = (p, x) => w.setUint16(p, x, true);
  t(0, "RIFF");
  u(4, buf.byteLength - 8);
  t(8, "WAVE");
  t(12, "fmt ");
  u(16, 16);
  h(20, 1);
  h(22, 1);
  u(24, rate);
  u(28, rate * 2);
  h(32, 2);
  h(34, 16);
  t(36, "data");
  u(40, buf.byteLength - 44);
  for (let i = 0; i < v.length; i++)
    w.setInt16(44 + 2 * i, Math.round(Math.max(-1, Math.min(1, v[i])) * 32767), true);
  return buf;
}
