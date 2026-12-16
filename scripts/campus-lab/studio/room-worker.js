import { inspect } from "../model/io.js";
// Read-only previews and new classroom documents live in a throwaway WASM heap.
self.onmessage = async ({ data: { plan, wasm, source } }) => {
  try {
    const r = await self.CanopyRhino.default({
      wasmBinary: wasm,
      locateFile: () => self.location.href,
      print: () => {},
      printErr: () => {},
    });
    if (source) {
      const info = inspect(r, source);
      const transfer = (info.buffers || []).flatMap((g) => [
        g.lines.buffer,
        g.mesh.buffer,
        g.points.buffer,
      ]);
      self.postMessage({ info }, transfer);
      return;
    }
    const doc = new r.File3dm(),
      s = doc.settings(),
      mm = (a) => a.map((v) => v * 1000);
    s.modelUnitSystem = r.UnitSystem.Millimeters;
    s.modelAbsoluteTolerance = 0.01;
    doc.applicationName = "校园工作台 · 教室声学";
    doc.applicationDetails = "Conceptual classroom. Diagram furniture, sound source and listener.";
    const table = doc.layers(),
      objects = doc.objects();
    for (const [i, [key, c]] of plan.layers.entries()) {
      const l = new r.Layer();
      l.name = key;
      l.color = {
        r: parseInt(c.slice(1, 3), 16),
        g: parseInt(c.slice(3, 5), 16),
        b: parseInt(c.slice(5), 16),
        a: 255,
      };
      if (table.add(l) !== i) throw Error("图层编号异常。");
      l.delete();
    }
    for (const part of plan.boxes) {
      const a = new r.ObjectAttributes();
      a.layerIndex = part.layer;
      a.name = part.name;
      const b = new r.BoundingBox(mm(part.lo), mm(part.hi)),
        g = r.Brep.createFromBoundingBox(b);
      if (!g?.isValid || !g.isSolid) throw Error("房间部件几何校验失败。");
      const id = objects.addBrep(g, a);
      if (!id || /^0+-0+-/.test(id)) throw Error("模型创建失败。");
      a.delete();
      b.delete();
      g.delete();
    }
    const opt = new r.File3dmWriteOptions();
    opt.version = 7;
    opt.saveUserData = true;
    const bin = new Uint8Array(doc.toByteArrayOptions(opt)),
      again = r.File3dm.fromByteArray(bin);
    if (
      !again ||
      again.archiveVersion !== 70 ||
      again.layers().count !== plan.layers.length ||
      again.objects().count !== plan.boxes.length ||
      again.settings().modelUnitSystem.value !== r.UnitSystem.Millimeters.value
    )
      throw Error("3DM 文件回读未通过。");
    const ok = (a, b) =>
      a?.length === 3 && a.every((v, j) => Number.isFinite(v) && Math.abs(v - b[j] * 1000) < 0.001);
    for (const [i, part] of plan.boxes.entries()) {
      const o = again.objects().get(i),
        a = o.attributes(),
        g = o.geometry(),
        box = g.getBoundingBox();
      if (
        a.name !== part.name ||
        a.layerIndex !== part.layer ||
        !g.isValid ||
        !g.isSolid ||
        !ok(box.min, part.lo) ||
        !ok(box.max, part.hi)
      )
        throw Error("实体回读检查失败。");
    }
    self.postMessage({ bin }, [bin.buffer]);
  } catch (e) {
    self.postMessage({ error: e?.message || "模型生成失败。" });
  }
};
