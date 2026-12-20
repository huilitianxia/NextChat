// Leave headroom for the JSON envelope. No plaintext, path or user id comes
// from the client. A null revision means create only, never overwrite.
export const SYNC_MAX = 3 * 1024 * 1024;
export type SyncRequest =
  | { op: "read"; revision: string | null }
  | { op: "write"; revision: string | null; sealed: string }
  | { op: "clear"; revision: string };

export function validRevision(value: unknown): value is string {
  return (
    typeof value === "string" &&
    /^(?:"[A-Za-z0-9_+./:=-]{1,192}"|[A-Za-z0-9_+./:=-]{1,192})$/.test(value)
  );
}
