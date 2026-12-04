import { test, expect, _electron as electron } from "@playwright/test";
import { mkdtemp, mkdir, readFile, realpath, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { git } from "../../desktop/main/workspace";

test("graph terminal runs in its own repository and retains the shell when hidden", async () => {
  const temp = await realpath(await mkdtemp(path.join(os.tmpdir(), "anvil-review-pty-")));
  const roots = ["repo one", "repo two"].map(name => path.join(temp, name));
  for (const root of roots) {
    await mkdir(root);
    await git(root, ["init"]);
  }
  const env = { ...process.env, ANVIL_TEST_USER_DATA: path.join(temp, "profile") };
  delete (env as NodeJS.ProcessEnv).ELECTRON_RUN_AS_NODE;
  const app = await electron.launch({
    ...(process.env.ANVIL_ELECTRON_PATH
      ? { executablePath: process.env.ANVIL_ELECTRON_PATH, args: [] }
      : { args: ["."] }),
    env,
  });
  try {
    const page = await app.firstWindow();
    // Only the account service and native directory picker are simulated.
    await app.evaluate(({ net, shell, dialog, safeStorage }, folders) => {
      const responses: Record<string, unknown> = {
        "/auth/start": { id: "fixture", url: "https://anvil.keygrant.app/auth/authorize", expires: Date.now() + 60000 },
        "/auth/exchange": { token: "fixture" },
        "/me": { id: "test", email: "test@example.invalid", name: "Fixture" },
        "/config": { revision: 1, config: { groups: [], models: [], preferences: {} } },
      };
      net.fetch = async url => Response.json(responses[new URL(String(url)).pathname]);
      shell.openExternal = async () => {};
      safeStorage.isEncryptionAvailable = () => true;
      safeStorage.encryptString = () => Buffer.from("fixture");
      dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [folders.shift()!] });
    }, [...roots]);
    await page.getByRole("button", { name: "使用 Google 登录" }).click();
    await page.getByRole("button", { name: "代码审查", exact: true }).click();
    const add = page.getByRole("button", { name: "打开仓库", exact: true });
    const toggle = page.getByRole("button", { name: "仓库终端", exact: true });
    const input = page.locator(".review-terminal-dock:visible .xterm-helper-textarea");
    const win = process.platform === "win32";
    for (const [index, root] of roots.entries()) {
      await add.click();
      await expect(page.getByRole("heading", { name: path.basename(root), exact: true })).toBeVisible();
      await toggle.click();
      await expect(input).toBeFocused();
      const marker = "repo-" + index;
      const output = path.join(root, "result.txt");
      const command = win
        ? `$marker='${marker}'; Set-Content result.txt $marker -NoNewline`
        : `marker='${marker}'; printf %s "$marker" > result.txt`;
      await expect(page.locator(".review-terminal-dock:visible .terminal-location")).toHaveText(root);
      await page.keyboard.insertText(command);
      await page.keyboard.press("Enter");
      await expect.poll(() => readFile(output, "utf8").catch(() => "")).toBe(marker);
      await toggle.click();
      await expect(input).toHaveCount(0);
    }
    await page.getByRole("button", { name: "repo one", exact: true }).click();
    await toggle.click();
    await expect(input).toBeFocused();
    await page.keyboard.insertText(win
      ? "Set-Content resumed.txt $marker -NoNewline"
      : 'printf %s "$marker" > resumed.txt');
    await page.keyboard.press("Enter");
    await expect.poll(() => readFile(path.join(roots[0], "resumed.txt"), "utf8").catch(() => "")).toBe("repo-0");
  } finally {
    await app.close();
    await rm(temp, { recursive: true, force: true });
  }
});
