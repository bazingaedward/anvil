import { execFile, spawn } from "node:child_process";
import { existsSync, readdirSync, realpathSync } from "node:fs";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { createInterface } from "node:readline";
import { promisify } from "node:util";
import { executionEnvironment } from "./acceptance";
import {
  larkVerificationUrl,
  type AuthorizationWait,
} from "../shared/authorization";

export function findLarkCli() {
  const dirs = (process.env.PATH || "")
    .split(path.delimiter)
    .filter((dir) => path.isAbsolute(dir));
  if (process.platform === "darwin") {
    dirs.push(
      path.join(os.homedir(), ".local/bin"),
      "/opt/homebrew/bin",
      "/usr/local/bin",
    );
    const versions = path.join(os.homedir(), ".nvm/versions/node");
    try {
      for (const version of readdirSync(versions).sort((a, b) =>
        b.localeCompare(a, "en", { numeric: true }),
      ))
        dirs.push(path.join(versions, version, "bin"));
    } catch {
      /* nvm is optional */
    }
  }
  for (const dir of dirs) {
    const file = path.join(
      dir,
      process.platform === "win32" ? "lark-cli.exe" : "lark-cli",
    );
    if (!existsSync(file)) continue;
    const resolved = realpathSync(file);
    // The npm shim needs node on PATH, which a Finder launch need not have.
    if (resolved.endsWith("/@larksuite/cli/scripts/run.js")) {
      const native = path.resolve(path.dirname(resolved), "../bin/lark-cli");
      if (existsSync(native)) return native;
    }
    return file;
  }
}

async function qrImage(cli: string, url: string, signal: AbortSignal) {
  const cwd = await mkdtemp(path.join(os.tmpdir(), "anvil-auth-"));
  try {
    await promisify(execFile)(
      cli,
      ["auth", "qrcode", url, "--output", "qr.png"],
      {
        cwd,
        signal,
        env: executionEnvironment(),
        timeout: 5000,
      },
    );
    const png = await readFile(path.join(cwd, "qr.png"));
    if (
      png.length <= 128 * 1024 &&
      png.subarray(0, 8).toString("hex") === "89504e470d0a1a0a"
    )
      return "data:image/png;base64," + png.toString("base64");
  } finally {
    await rm(cwd, { recursive: true, force: true });
  }
}

export async function authorizeLark(
  cli: string,
  scopes: string[],
  signal: AbortSignal,
  show: (card: AuthorizationWait) => void,
) {
  const child = spawn(
    cli,
    ["auth", "login", "--json", "--scope", scopes.join(" ")],
    {
      cwd: os.homedir(),
      env: executionEnvironment(),
      signal,
      stdio: ["ignore", "pipe", "ignore"],
    },
  );
  const lines = createInterface({ input: child.stdout });
  const closed = new Promise<number | null>((resolve, reject) => {
    child.once("error", reject);
    child.once("close", resolve);
  });
  // Observe spawn/abort errors even while the output iterator is still draining.
  void closed.catch(() => {});
  let granted = false;
  try {
    for await (const line of lines) {
      const event = JSON.parse(line);
      if (event.event === "device_authorization") {
        const url = event.verification_uri_complete;
        if (!larkVerificationUrl(url)) throw Error("Invalid verification link");
        const card = { provider: "飞书 / Lark", scopes, url };
        show(card);
        const qr = await qrImage(cli, url, signal).catch(() => undefined);
        if (qr && !signal.aborted) show({ ...card, qr });
      }
      if (event.event === "authorization_complete")
        granted =
          Array.isArray(event.granted) &&
          scopes.every((scope) => event.granted.includes(scope));
    }
    if ((await closed) !== 0 || !granted)
      throw Error("Authorization incomplete");
  } finally {
    lines.close();
    child.kill();
  }
}
