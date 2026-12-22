import type { Mask } from "../store/mask";

import { type BuiltinMask } from "./typing";
export { type BuiltinMask } from "./typing";

export const BUILTIN_MASK_ID = 100000;

export const BUILTIN_MASK_STORE = {
  buildinId: BUILTIN_MASK_ID,
  masks: {} as Record<string, BuiltinMask>,
  get(id?: string) {
    if (!id) return undefined;
    return this.masks[id] as Mask | undefined;
  },
  add(m: BuiltinMask) {
    const mask = { ...m, id: this.buildinId++, builtin: true };
    this.masks[mask.id] = mask;
    return mask;
  },
};

export const BUILTIN_MASKS: BuiltinMask[] = [];

// Starting a chat only needs its own template. Fetch the optional gallery
// when it is opened, sharing one request across mounts and allowing a retry.
let gallery: Promise<boolean> | undefined;
export function ensureBuiltinMasks() {
  if (!gallery) {
    gallery = readGallery().catch(() => {
      gallery = undefined;
      return false;
    });
  }
  return gallery;
}
async function readGallery() {
  const response = await fetch("/masks.json");
  if (!response.ok) throw new Error("Template gallery unavailable");
  const masks = await response.json();
  const groups = [masks?.cn, masks?.tw, masks?.en].filter(Array.isArray);
  if (!groups.length) throw new Error("Invalid template gallery");
  for (const mask of groups.flat()) {
    if (typeof mask?.name === "string" && Array.isArray(mask.context)) {
      BUILTIN_MASKS.push(BUILTIN_MASK_STORE.add(mask));
    }
  }
  return true;
}
