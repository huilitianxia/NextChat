import JSZip from "jszip";
import { digest } from "../engine/box.js";

function base64(bytes) {
  // Every nonfinal block has a multiple of three bytes and no padding.
  let result = "";
  for (let i = 0; i < bytes.length; i += 12288) {
    result += btoa(String.fromCharCode(...bytes.subarray(i, i + 12288)));
  }
  return result;
}
async function build({ input, output }) {
  const zip = new JSZip();
  const decode = new TextDecoder("utf-8", { fatal: true });
  const encode = new TextEncoder();
  for (const [i, entry] of output.entries()) {
    const { name, web, steps, sha } = entry;
    let bytes = input.get(web);
    if (steps) {
      const source = decode.decode(bytes);
      const text = steps
        .map((step) => {
          if (typeof step === "string") return step;
          if (Array.isArray(step)) return source.slice(step[0], step[0] + step[1]);
          return base64(input.get(step.base64));
        })
        .join("");
      bytes = encode.encode(text);
    }
    if ((await digest(bytes)) !== sha) throw Error("checksum");
    zip.file(name, bytes);
    self.postMessage({ stage: "verify", value: i + 1 });
  }
  let last = -1;
  const data = await zip.generateAsync(
    { type: "uint8array", compression: "DEFLATE", compressionOptions: { level: 3 } },
    ({ percent }) => {
      const value = Math.floor(percent);
      if (value !== last) self.postMessage({ stage: "zip", value });
      last = value;
    },
  );
  self.postMessage({ stage: "done", data }, [data.buffer]);
}
self.onmessage = (event) => {
  build(event.data).catch(() => self.postMessage({ stage: "error" }));
};
