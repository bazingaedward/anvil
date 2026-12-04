import assert from "node:assert/strict";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import { startAuthorizationServer } from "../../desktop/main/authorization-server";
import type { AuthorizationWait } from "../../desktop/shared/authorization";

for (const outcome of ["success", "denied", "partial", "cancel"] as const) {
  test(
    "Lark device wait: " + outcome,
    { skip: process.platform === "win32", timeout: 12000 },
    async (t) => {
      const dir = await mkdtemp(path.join(os.tmpdir(), "anvil-auth-test-"));
      const cli = path.join(dir, "lark-cli");
      const gate = path.join(dir, "finish");
      await writeFile(
        cli,
        `#!${process.execPath}
const fs = require("node:fs");
if (process.argv[3] === "qrcode") {
  fs.writeFileSync("qr.png", Buffer.from("89504e470d0a1a0a", "hex"));
} else {
  if (process.argv.slice(2).join(" ") !== "auth login --json --scope im:message:readonly") process.exit(10);
  console.log(JSON.stringify({event:"device_authorization", verification_uri_complete:"https://accounts.feishu.cn/verify?code=example"}));
  const timer = setInterval(() => {
    if (!fs.existsSync(${JSON.stringify(gate)})) return;
    clearInterval(timer);
    console.log(JSON.stringify({event:"authorization_complete",granted:${outcome === "partial" ? "[]" : '["im:message:readonly"]'}}));
    process.exitCode = ${outcome === "denied" ? 1 : 0};
  }, 20);
}`,
        { mode: 0o700 },
      );
      const ctrl = new AbortController();
      const cards: (AuthorizationWait | null)[] = [];
      let shown!: () => void, cleared!: () => void;
      const ready = new Promise<void>((resolve) => {
        shown = resolve;
      });
      const end = new Promise<void>((resolve) => {
        cleared = resolve;
      });
      const url = await startAuthorizationServer(cli, ctrl.signal, (card) => {
        cards.push(card);
        if (card?.qr) shown();
        if (card === null) cleared();
      });
      const client = new Client({ name: "authorization-test", version: "1" });
      t.after(async () => {
        ctrl.abort();
        await client.close();
        await rm(dir, { recursive: true, force: true });
      });
      await client.connect(new StreamableHTTPClientTransport(new URL(url)));
      assert.equal((await client.listTools()).tools[0].name, "authorize_lark");
      let finished = false;
      const call = client
        .callTool({
          name: "authorize_lark",
          arguments: { scopes: ["im:message:readonly"] },
        })
        .finally(() => {
          finished = true;
        });
      void call.catch(() => {});
      await ready;
      assert.equal(finished, false);
      assert.equal(
        cards[0]?.url,
        "https://accounts.feishu.cn/verify?code=example",
      );
      if (outcome === "cancel") {
        ctrl.abort();
        await assert.rejects(call);
      } else {
        await writeFile(gate, "");
        const result = await call;
        assert.equal(result.isError, outcome !== "success");
        assert.doesNotMatch(JSON.stringify(result), /code=example/);
      }
      await end;
      assert.equal(cards.at(-1), null);
    },
  );
}
