// Learn more: https://github.com/testing-library/jest-dom
import "@testing-library/jest-dom";
import { jest } from "@jest/globals";

global.fetch = jest.fn((input: RequestInfo | URL) => {
  const match =
    /^\/document-fonts\/(NextChatDocumentSC-(?:Common|Regular)\.ttf)$/.exec(
      String(input),
    );
  if (match)
    return Promise.resolve({
      ok: true,
      arrayBuffer: async () => {
        const { readFile } = await import("node:fs/promises");
        const bytes = await readFile("public/document-fonts/" + match[1]);
        return Uint8Array.from(bytes).buffer;
      },
    } as Response);
  return Promise.resolve({
    ok: true,
    status: 200,
    json: () => Promise.resolve([]),
    headers: new Headers(),
    redirected: false,
    statusText: "OK",
    type: "basic",
    url: "",
    body: null,
    bodyUsed: false,
    arrayBuffer: () => Promise.resolve(new ArrayBuffer(0)),
    blob: () => Promise.resolve(new Blob()),
    formData: () => Promise.resolve(new FormData()),
    text: () => Promise.resolve(""),
  } as Response);
});
