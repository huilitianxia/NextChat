const { spawnSync } = require("node:child_process");

const env = { ...process.env, BUILD_MODE: "standalone" };
// Next 14 standalone tracing copies the same edge chunk for multiple routes.
// Windows refuses concurrent writes to the same destination (EBUSY). Serialize
// libuv file operations only in this build process, never in the app server.
if (process.platform === "win32" && !env.UV_THREADPOOL_SIZE) {
  env.UV_THREADPOOL_SIZE = "1";
}

const result = spawnSync(
  process.execPath,
  [require.resolve("next/dist/bin/next"), "build", ...process.argv.slice(2)],
  { env, stdio: "inherit", windowsHide: true },
);
if (result.error) throw result.error;
process.exitCode = result.status ?? 1;
