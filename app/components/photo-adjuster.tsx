"use client";
import { LocalPicture } from "./local-picture";
import { useEffect, useRef, useState } from "react";
import { CampusDialog } from "./campus-dialog";
import {
  photoPoint,
  photoBox,
  flattenPhoto,
  type PhotoBox,
  type PhotoPoint,
} from "../utils/photo-adjust";
import { prepareImageAttachment } from "../utils/image-attachment";
import styles from "./photo-adjuster.module.scss";
export default function PhotoAdjuster({
  src,
  crop,
  onClose,
  onApply,
}: {
  src: string;
  crop: boolean;
  onClose: () => void;
  onApply: (file: File, preview: string) => void;
}) {
  const [boxes, setBoxes] = useState<PhotoBox[]>([]),
    [current, setCurrent] = useState<PhotoBox>(),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false);
  const selection = useRef<{ id: number; point: PhotoPoint }>();
  const controller = useRef<AbortController>();
  useEffect(() => () => controller.current?.abort(), []);
  function locate(e: React.PointerEvent<HTMLDivElement>) {
    return photoPoint(
      e.clientX,
      e.clientY,
      e.currentTarget.getBoundingClientRect(),
    );
  }
  function finish(e: React.PointerEvent<HTMLDivElement>, add: boolean) {
    if (selection.current?.id !== e.pointerId) return;
    const initial = selection.current.point;
    selection.current = undefined;
    setCurrent(undefined);
    if (!add) return;
    const r = photoBox(initial, locate(e)),
      bounds = e.currentTarget.getBoundingClientRect();
    if (r.width * bounds.width < 4 || r.height * bounds.height < 4) {
      setError("请按住拖出一个矩形。");
      return;
    }
    setBoxes((list) => (crop ? [r] : [...list, r]));
    setError("");
  }
  async function apply() {
    if (busy || !boxes.length || selection.current) return;
    const request = new AbortController();
    controller.current = request;
    setBusy(true);
    setError("");
    try {
      const file = await flattenPhoto(src, boxes, crop);
      const preview = await prepareImageAttachment(file, request.signal);
      if (!request.signal.aborted) onApply(file, preview);
    } catch (e) {
      if (!request.signal.aborted) setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  const showing = current ? (crop ? [current] : [...boxes, current]) : boxes;
  return (
    <CampusDialog title={crop ? "手动裁剪" : "隐私遮挡"} onClose={onClose}>
      <div className={styles.adjuster}>
        <p>
          {crop
            ? "在图片上拖出需要保留的范围，重新拖动可调整。"
            : "请手动框住姓名、学号、条码或其他隐私。可以多次框选，应用后请核对结果。"}
        </p>
        <div
          className={styles.area}
          aria-label="题图框选区域"
          onPointerDown={(e) => {
            if (busy || e.button !== 0 || selection.current) return;
            e.currentTarget.setPointerCapture(e.pointerId);
            selection.current = { id: e.pointerId, point: locate(e) };
          }}
          onPointerMove={(e) => {
            if (selection.current?.id === e.pointerId)
              setCurrent(photoBox(selection.current.point, locate(e)));
          }}
          onPointerUp={(e) => finish(e, true)}
          onPointerCancel={(e) => finish(e, false)}
          onLostPointerCapture={(e) => finish(e, false)}
        >
          <LocalPicture draggable={false} src={src} alt="待调整的题图" />
          {showing.map((box, i) => (
            <span
              key={i}
              aria-hidden="true"
              className={crop ? styles.region : styles.cover}
              style={{
                left: box.left * 100 + "%",
                top: box.top * 100 + "%",
                width: box.width * 100 + "%",
                height: box.height * 100 + "%",
              }}
            />
          ))}
        </div>
        <p role="status">
          {busy
            ? "正在本机处理…"
            : boxes.length
            ? "已选 " + boxes.length + " 处，原始相册文件不会改动。"
            : "只在本机预览。应用后再添加照片。"}
        </p>
        {error && <p role="alert">{error}</p>}
        <div className={styles.buttons}>
          <button
            disabled={!boxes.length || busy}
            onClick={() => setBoxes((b) => b.slice(0, -1))}
          >
            撤销一处
          </button>
          <button disabled={!boxes.length || busy} onClick={apply}>
            {crop ? "应用裁剪" : "应用遮挡"}
          </button>
        </div>
      </div>
    </CampusDialog>
  );
}
