import type { CSSProperties } from "react";
import { CACHE_URL_PREFIX } from "../constant";

export function localPictureSource(url?: string) {
  if (!url) return false;
  if (/^data:image\/(?:png|jpeg|webp|gif);base64,/i.test(url)) return true;
  if (typeof location === "undefined") return false;
  try {
    const target = new URL(url, location.href);
    return (
      target.origin === location.origin &&
      (target.protocol === "blob:" ||
        target.pathname.startsWith(CACHE_URL_PREFIX + "/"))
    );
  } catch {
    return false;
  }
}

export function LocalPicture({
  src,
  alt,
  ...attributes
}: {
  src: string;
  alt: string;
  className?: string;
  loading?: "eager" | "lazy";
  style?: CSSProperties;
  draggable?: boolean;
}) {
  if (!localPictureSource(src))
    return <span data-report-image-error="true">本机图片不可用 · {alt}</span>;
  // User attachments live only here. Never route a private object URL through the Next.js optimizer.
  // eslint-disable-next-line @next/next/no-img-element
  return <img {...attributes} src={src} alt={alt} />;
}
