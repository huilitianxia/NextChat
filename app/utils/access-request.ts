// Config and login are short JSON requests. A captive portal or an unavailable
// gateway must not invalidate a previously saved identity.
export class AccessRejected extends Error {}
export class AccessUnavailable extends Error {}

export async function requestAccess(
  path: "/api/config" | "/api/auth/verify",
  code?: string,
) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 12000);
  try {
    const response = await fetch(path, {
      method: "POST",
      cache: "no-store",
      signal: controller.signal,
      ...(code !== undefined && {
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ code }),
      }),
    });
    if (response.status === 429) {
      throw new AccessUnavailable("请求过于频繁，请稍后再试。");
    }
    if (response.status >= 500) {
      throw new AccessUnavailable("服务暂时不可用，请稍后重试。");
    }
    const data = await response.json();
    if (!response.ok) {
      if (
        path === "/api/auth/verify" &&
        response.status === 401 &&
        (data?.code === "ACCESS_REJECTED" ||
          // An older deployment may still serve the original JSON response.
          data?.error === "访问密码不正确或已失效")
      ) {
        throw new AccessRejected("访问密码不正确或已失效");
      }
      throw new AccessUnavailable("暂时无法验证，请检查网络后重试。");
    }
    return data;
  } catch (error) {
    if (error instanceof AccessRejected || error instanceof AccessUnavailable) {
      throw error;
    }
    throw new AccessUnavailable(
      controller.signal.aborted
        ? "连接超时，请检查网络后重试。"
        : "暂时无法连接工作台，请检查网络后重试。",
    );
  } finally {
    clearTimeout(timer);
  }
}
