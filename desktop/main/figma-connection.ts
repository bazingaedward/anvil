import { execFile } from "node:child_process";
import { createInterface } from "node:readline";
import { shell } from "electron";
import { promisify } from "node:util";
import { executionEnvironment } from "./acceptance";
import { findCodex } from "./codex-executable";
import type { FigmaStatus } from "../shared/api";

const url = "https://mcp.figma.com/mcp";

async function command(args: string[], proxy?: string, signal?: AbortSignal) {
  const env = executionEnvironment();
  for (const name of [
    "CODEX_HOME",
    "HTTP_PROXY",
    "HTTPS_PROXY",
    "ALL_PROXY",
    "NO_PROXY",
  ])
    if (process.env[name]) env[name] = process.env[name]!;
  if (proxy) env.HTTPS_PROXY = env.HTTP_PROXY = proxy;
  const executable = findCodex();
  try {
    const pending = promisify(execFile)(executable, ["mcp", ...args], {
      env,
      signal,
      timeout: args[0] === "list" ? 20000 : 600000,
      windowsHide: true,
    });
    if (args[0] !== "list") {
      const openAuthorization = (line: string) => {
        const address = line.trim();
        if (/^https:\/\/www\.figma\.com\/oauth\/mcp\?[^\s]+$/.test(address))
          void shell.openExternal(address).catch(() => pending.child.kill());
      };
      for (const stream of [pending.child.stdout, pending.child.stderr])
        if (stream)
          createInterface({ input: stream }).on("line", openAuthorization);
    }
    return (await pending).stdout;
  } catch {
    throw Error(
      "Codex 未能完成 Figma 连接操作，请检查网络及本机 Codex 登录状态。",
    );
  }
}

export async function figmaStatus(
  proxy?: string,
  signal?: AbortSignal,
): Promise<FigmaStatus> {
  const servers = JSON.parse(await command(["list", "--json"], proxy, signal));
  const server = servers.find(
    (entry: { name: string }) => entry.name === "figma",
  );
  if (!server) return "missing";
  if (server.transport?.url !== url || !server.enabled) return "custom";
  return server.auth_status === "o_auth" ||
    server.auth_status === "bearer_token"
    ? "connected"
    : "login";
}

export async function connectFigma(
  proxy: string | undefined,
  signal: AbortSignal,
) {
  const status = await figmaStatus(proxy, signal);
  if (status === "custom")
    throw Error(
      "本机 Codex 的 figma 配置已停用或指向其他服务，请在 Codex 中管理。",
    );
  if (status === "missing")
    await command(["add", "figma", "--url", url], proxy, signal);
  else if (status === "login") await command(["login", "figma"], proxy, signal);
  const result = await figmaStatus(proxy, signal);
  if (result !== "connected") throw Error("Figma 授权尚未完成，请重新连接。");
  return result;
}
