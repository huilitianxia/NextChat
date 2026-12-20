import { NextRequest, NextResponse } from "next/server";
import { BlobPreconditionFailedError, del, get, put } from "@vercel/blob";
import {
  getFriendAccessConfig,
  canSyncProfile,
  identityIdForCode,
  matchFriendProfile,
  MAX_ACCESS_CODE_LENGTH,
} from "@/app/config/friend-profiles";
import { verifyEnvelope } from "@/app/utils/chat-handoff";
import {
  SYNC_MAX,
  validRevision,
  type SyncRequest,
} from "@/app/utils/chat-sync-protocol";
import { boundedBody, RequestError } from "../campus-shared";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const reply = (body: object, status = 200) =>
  NextResponse.json(body, {
    status,
    headers: { "Cache-Control": "no-store, private", Pragma: "no-cache" },
  });
const conflict = () =>
  reply({ error: "另一台设备刚更新了记录，请重新同步。" }, 409);
const unavailable = () =>
  reply({ error: "云端暂时不可用，本机记录会保留。" }, 503);

async function parse(req: NextRequest): Promise<SyncRequest> {
  const invalid = () => new RequestError("同步请求格式无效。");
  const bytes = await boundedBody(req);
  let input: SyncRequest;
  try {
    input = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes));
  } catch {
    throw invalid();
  }
  if (!input || (input.revision !== null && !validRevision(input.revision)))
    throw invalid();
  const keys = Object.keys(input).sort().join(",");
  if (input.op === "write" && keys === "op,revision,sealed") {
    if (typeof input.sealed === "string" && input.sealed.length > SYNC_MAX)
      throw new RequestError("这次同步内容过大，请减少选中的对话。", 413);
    if (verifyEnvelope(input.sealed)) return input;
  }
  if (
    keys === "op,revision" &&
    (input.op === "read" || (input.op === "clear" && input.revision))
  )
    return input;
  throw invalid();
}

export async function POST(req: NextRequest) {
  const token = process.env.CAMPUS_SYNC_READ_WRITE_TOKEN?.trim();
  if (!token) return reply({ error: "本站尚未启用云端同步。" }, 503);
  if (req.headers.get("sec-fetch-site") === "cross-site")
    return reply({ error: "请从工作台内同步。" }, 403);
  if (
    req.headers.get("content-type")?.split(";")[0].trim() !== "application/json"
  )
    return reply({ error: "请输入有效的同步请求。" }, 415);
  let code = "";
  try {
    code = decodeURIComponent(
      req.headers.get("x-nextchat-access-code") ?? "",
    ).trim();
  } catch {
    return reply({ error: "请重新登录。" }, 401);
  }
  const config = getFriendAccessConfig();
  if (!config.valid) return unavailable();
  if (
    !code ||
    code.length > MAX_ACCESS_CODE_LENGTH ||
    !(await matchFriendProfile(code, config))
  )
    return reply({ error: "请重新登录。" }, 401);
  if (!canSyncProfile(code, config))
    return reply({ error: "请使用个人访问密码。" }, 403);
  try {
    const request = await parse(req);
    const id = await identityIdForCode(code);
    const path = "campus/chat-v1/" + id + ".sealed";
    const options = {
      token,
      access: "private" as const,
      abortSignal: req.signal,
    };
    switch (request.op) {
      case "read": {
        const current = await get(path, {
          ...options,
          useCache: false,
          ...(request.revision ? { ifNoneMatch: request.revision } : {}),
        });
        if (!current) return reply({ revision: null, sealed: null });
        if (current.statusCode === 304)
          return reply({ revision: request.revision, unchanged: true });
        if (current.blob.size > SYNC_MAX || !validRevision(current.blob.etag))
          return unavailable();
        const sealed = await new Response(current.stream).text();
        if (!verifyEnvelope(sealed) || sealed.length > SYNC_MAX)
          return unavailable();
        return reply({ revision: current.blob.etag, sealed });
      }
      case "write": {
        try {
          const result = await put(path, request.sealed, {
            ...options,
            addRandomSuffix: false,
            contentType: "application/octet-stream",
            ...(request.revision
              ? { ifMatch: request.revision }
              : { allowOverwrite: false }),
          });
          if (!validRevision(result.etag)) return unavailable();
          return reply({ revision: result.etag });
        } catch (error) {
          // A simultaneous first creation can be returned as an ordinary
          // "already exists" error. Never retry as an unconditional overwrite.
          if (!request.revision && !req.signal.aborted) {
            const now = await get(path, { ...options, useCache: false });
            if (now) {
              await now.stream?.cancel();
              return conflict();
            }
          }
          throw error;
        }
      }
      case "clear":
        await del(path, {
          token,
          ifMatch: request.revision,
          abortSignal: req.signal,
        });
        return reply({ revision: null });
    }
  } catch (error) {
    if (error instanceof RequestError)
      return reply({ error: error.message }, error.status);
    if (error instanceof BlobPreconditionFailedError) return conflict();
    // Never return upstream URLs, error bodies, identifiers or credentials.
    return unavailable();
  }
}
