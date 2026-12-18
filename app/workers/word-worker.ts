import { binaryWord } from "../utils/binary-word";

// All reads are local. Send only the extracted main story and its layout hints.
self.onmessage = (event: MessageEvent<ArrayBuffer>) => {
  try {
    self.postMessage({ value: binaryWord(event.data) });
  } catch (error) {
    self.postMessage({ error: (error as Error).message });
  }
};
self.postMessage({ ready: true });
