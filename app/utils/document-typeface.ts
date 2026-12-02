export const fontFamily = "NextChat Document SC";
type Coverage = "Common" | "Regular";

async function loadTypeface(coverage: Coverage) {
  const [{ default: fontkit }, response] = await Promise.all([
    import("@pdf-lib/fontkit"),
    fetch(`/document-fonts/NextChatDocumentSC-${coverage}.ttf`),
  ]);
  if (!response.ok) throw new Error("未能加载中文导出字体，请重试。");
  const bytes = new Uint8Array(await response.arrayBuffer());
  return { bytes, fontkit, face: fontkit.create(bytes) };
}
const typefaces = new Map<Coverage, ReturnType<typeof loadTypeface>>();

function getTypeface(coverage: Coverage) {
  const existing = typefaces.get(coverage);
  if (existing) return existing;
  const pending = loadTypeface(coverage).catch((error) => {
    typefaces.delete(coverage);
    throw error;
  });
  typefaces.set(coverage, pending);
  return pending;
}
export type Typeface = Awaited<ReturnType<typeof loadTypeface>>;

export async function documentTypeface(pages: string[]) {
  let font = await getTypeface("Common");
  let complete = false;
  const seen = new Set<string>();
  for (const page of pages) {
    for (const character of page) {
      if (character === "\n" || character === "\t" || seen.has(character))
        continue;
      seen.add(character);
      const code = character.codePointAt(0)!;
      if (!complete && code >= 32 && !font.face.hasGlyphForCodePoint(code)) {
        font = await getTypeface("Regular");
        complete = true;
      }
      if (code < 32 || !font.face.hasGlyphForCodePoint(code)) {
        const label = "U+" + code.toString(16).toUpperCase().padStart(4, "0");
        throw new Error(
          `导出字体无法完整呈现「${character}」(${label})。请保留原文，或替换该字符后重新导出。`,
        );
      }
    }
  }
  return font;
}
