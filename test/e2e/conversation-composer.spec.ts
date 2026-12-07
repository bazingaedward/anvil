import { test, expect } from "@playwright/test";
import { createServer, type ViteDevServer } from "vite";
import react from "@vitejs/plugin-react";
test.use({ channel: process.env.ANVIL_BROWSER_CHANNEL });
let server: ViteDevServer;
let url: string;
test.beforeAll(async () => {
  server = await createServer({
    configFile: false,
    root: process.cwd(),
    plugins: [react()],
    server: { host: "127.0.0.1", port: 0 },
  });
  await server.listen();
  url = server.resolvedUrls!.local[0];
});
test.afterAll(async () => {
  await server?.close();
});
test("compact composer expands for references, clears sent chips, and supports steering and queueing", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1200, height: 900 });
  await page.goto(url + "test/e2e/fixtures/conversation.html");
  const composer = page.locator(".composer");
  const input = page.getByRole("textbox", { name: "向 Anvil 发送消息" });
  await expect(composer).toHaveClass(/is-compact/);
  const compact = (await composer.boundingBox())!.height;
  expect(compact).toBeLessThan(85);
  await input.fill("第一行");
  await input.press("Shift+Enter");
  await expect(composer).toHaveClass(/is-expanded/);
  expect((await composer.boundingBox())!.height).toBeGreaterThan(compact);
  await input.fill("");
  await expect(composer).toHaveClass(/is-compact/);
  await page.getByRole("button", { name: "选择工作目录" }).click();
  const workspace = page.getByRole("button", { name: "切换工作目录" });
  await expect(workspace).toHaveText("echo-english");
  const button = (await workspace.boundingBox())!;
  const box = (await composer.boundingBox())!;
  expect(button.y + button.height).toBeLessThanOrEqual(box.y);
  expect(Math.abs(button.x - box.x)).toBeLessThan(16);
  await expect(composer).toHaveClass(/is-compact/);
  await page.getByRole("button", { name: "清空工作目录" }).click();
  await page.getByRole("button", { name: "选择工作目录" }).click();
  await input.fill("开始");
  await input.press("Enter");
  await expect(input).toHaveValue("");
  await expect(composer.locator(".attachment-chip")).toHaveCount(0);
  await expect(workspace).toHaveCount(0);
  await expect(page.locator(".agent-prompt")).not.toContainText("echo-english");
  await expect(page.locator(".conversation-folders summary")).toContainText(
    "echo-english",
  );
  await expect(composer).toHaveClass(/is-compact/);
  await input.fill("改成中文");
  await input.press("Enter");
  await expect(input).toHaveValue("");
  await expect(
    page.getByText("Steering · 已接收", { exact: true }),
  ).toBeVisible();
  await expect(
    page.getByRole("button", { name: "停止任务", exact: true }),
  ).toBeVisible();
  await input.fill("之后运行测试");
  await page
    .getByRole("button", { name: "Queueing（排队）", exact: true })
    .click();
  await expect(
    page.getByText("Queueing · 等待当前任务结束", { exact: true }),
  ).toBeVisible();
  const calls = await page.evaluate(() => (window as any).calls);
  expect(calls.map((c: any) => c.type)).toEqual(["start", "steer", "start"]);
  expect(calls[2].options.delivery).toBe("queue");
  await input.fill("保留这条");
  await page.evaluate(() => ((window as any).failSteer = true));
  await input.press("Enter");
  await expect(page.getByRole("alert")).toContainText("转向被拒绝");
  await expect(input).toHaveValue("保留这条");
});

test("IME Enter does not send and existing sent directories stay out of the composer", async ({
  page,
}) => {
  await page.goto(url + "test/e2e/fixtures/conversation.html");
  const input = page.getByRole("textbox", { name: "向 Anvil 发送消息" });
  await input.fill("中文输入法");
  await input.dispatchEvent("keydown", {
    key: "Enter",
    isComposing: true,
    keyCode: 229,
  });
  expect(await page.evaluate(() => (window as any).calls.length)).toBe(0);
  await input.press("Enter");
  await expect(input).toHaveValue("");
});

test("sent images appear above text and open an accessible preview, including steering", async ({
  page,
}) => {
  await page.goto(url + "test/e2e/fixtures/conversation.html");
  const input = page.getByRole("textbox", { name: "向 Anvil 发送消息" });
  async function attachImage(method: "paste" | "drop") {
    await input.evaluate((el, method) => {
      const data = new DataTransfer();
      data.items.add(
        new File(["fixture"], "screen.png", { type: "image/png" }),
      );
      el.dispatchEvent(
        method === "paste"
          ? new ClipboardEvent("paste", { clipboardData: data, bubbles: true, cancelable: true })
          : new DragEvent("drop", { dataTransfer: data, bubbles: true, cancelable: true }),
      );
    }, method);
    await expect(page.locator(".composer-attachments").getByRole("img", { name: "screen.png" })).toBeVisible();
  }
  await attachImage("paste");
  await page.getByRole("button", { name: "预览图片：screen.png" }).click();
  await expect(page.getByRole("dialog").getByRole("img")).toBeVisible();
  await page.keyboard.press("Escape");
  await page.getByRole("button", { name: "移除 screen.png" }).click();
  await expect(page.locator(".composer-attachments")).toHaveCount(0);
  await attachImage("paste");
  await input.fill("检查图片");
  await input.press("Enter");
  const message = page.locator(".agent-prompt").first();
  await expect(message.locator(".message-image img")).toBeVisible();
  expect(await message.evaluate((el) => el.firstElementChild?.className)).toBe(
    "message-images",
  );
  await message.getByRole("button", { name: "预览图片：screen.png" }).click();
  const preview = page.getByRole("dialog", { name: "screen.png" });
  await expect(preview.getByRole("img")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(preview).toHaveCount(0);
  await attachImage("drop");
  await input.fill("再看这张");
  await input.press("Enter");
  await expect(
    page.locator(".steering-message .message-image img"),
  ).toBeVisible();
  await page.locator(".steering-message .message-image").click();
  await preview.getByRole("button", { name: "关闭图片预览" }).click();
  await expect(preview).toHaveCount(0);
});

test("a repository-bound review skill can be selected from chat after enabling the plugin", async ({
  page,
}) => {
  await page.goto(url + "test/e2e/fixtures/conversation.html");
  await page.getByRole("button", { name: "选择工作目录" }).click();
  await page.getByRole("button", { name: "扩展", exact: true }).first().click();
  await page.getByRole("button", { name: "启用整套扩展" }).click();
  await page.getByRole("button", { name: "GitHub · MCP →" }).click();
  await page.getByLabel("GitHub 登录名").fill("alice");
  await page.getByRole("button", { name: "保存绑定" }).click();
  await expect(page.getByText("本机账号已匹配")).toBeVisible();
  await page.getByRole("button", { name: "聊天", exact: true }).click();
  const input = page.getByRole("textbox", { name: "向 Anvil 发送消息" });
  await input.fill("/rev");
  await page.getByRole("button", { name: "/review-pr", exact: true }).click();
  await expect(input).toHaveValue("/review-pr ");
});

test("unavailable draft model opens picker and preserves the unsent message", async ({
  page,
}) => {
  await page.goto(url + "test/e2e/fixtures/conversation.html?missing-model");
  const input = page.getByRole("textbox", { name: "向 Anvil 发送消息" });
  await input.fill("保留草稿");
  await input.press("Enter");
  const picker = page.getByRole("button", { name: /^GPT-6 Luna/ });
  await expect(picker).toBeVisible();
  await expect(input).toHaveValue("保留草稿");
  expect(await page.evaluate(() => (window as any).calls.length)).toBe(0);
  await picker.click();
  await input.press("Enter");
  await expect(input).toHaveValue("");
  expect(
    await page.evaluate(() => (window as any).calls[0].options.modelID),
  ).toBe("available-model");
});

test("permission and model controls share a row below the composer at both window widths", async ({
  page,
}) => {
  await page.goto(url + "test/e2e/fixtures/conversation.html");
  const input = page.getByRole("textbox", { name: "向 Anvil 发送消息" });
  const permission = page.getByLabel("权限模式", { exact: true });
  const model = page.getByLabel("选择模型", { exact: true });
  for (const width of [1200, 900]) {
    await page.setViewportSize({ width, height: 800 });
    for (const text of ["", "第一行\n第二行"]) {
      await input.fill(text);
      const composer = page.locator(".composer");
      await expect(composer).toHaveClass(text ? /is-expanded/ : /is-compact/);
      const box = (await composer.boundingBox())!;
      const left = (await permission.boundingBox())!;
      const right = (await model.boundingBox())!;
      expect(Math.min(left.y, right.y)).toBeGreaterThanOrEqual(
        box.y + box.height,
      );
      expect(left.x + left.width).toBeLessThan(right.x);
      expect(
        Math.abs(left.y + left.height / 2 - right.y - right.height / 2),
      ).toBeLessThan(2);
      expect(right.x + right.width).toBeLessThanOrEqual(box.x + box.width);
    }
  }
  await model.click();
  await expect(page.getByRole("textbox", { name: "搜索模型" })).toBeVisible();
});

test("opening an MCP link waits for explicit completion and cancel works for incomplete forms", async ({
  page,
}) => {
  await page.goto(url + "test/e2e/fixtures/conversation.html");
  const input = page.getByRole("textbox", { name: "向 Anvil 发送消息" });
  await input.fill("演示");
  await input.press("Enter");
  await expect(input).toHaveValue("");
  const base = {
    id: "codex:string:mcp",
    server: "browser",
    message: "请确认",
    fields: [],
  };
  await page.evaluate((card) => (window as any).showMcpRequest(card), {
    ...base,
    url: "https://example.org/",
  });
  await page.getByRole("button", { name: "打开 example.org" }).click();
  expect(
    await page.evaluate(() => (window as any).calls.map((c: any) => c.type)),
  ).toEqual(["start", "open"]);
  await page.getByRole("button", { name: "已完成" }).click();
  await expect(page.getByRole("region", { name: "MCP 交互请求" })).toHaveCount(
    0,
  );
  await page.evaluate((card) => (window as any).showMcpRequest(card), {
    ...base,
    fields: [{ type: "string", key: "note", label: "备注", required: true }],
  });
  await page.getByRole("button", { name: "确认提交" }).click();
  await expect(page.getByLabel("备注", { exact: false })).toBeVisible();
  await page.getByRole("button", { name: "取消", exact: true }).click();
  expect(
    await page.evaluate(() =>
      (window as any).calls
        .filter((c: any) => c.type === "answer")
        .map((c: any) => c.values),
    ),
  ).toEqual([["accept"], ["cancel"]]);
});

test("archiving a chat keeps the sidebar filter and other groups intact", async ({ page }) => {
  await page.goto(url + "test/e2e/fixtures/conversation.html?archive");
  const filter = page.getByLabel("聊天筛选");
  const title = page.locator(".conversation-title");
  const menu = async (chat: string, action: string) => {
    await page.getByRole("button", { name: chat + "的操作", exact: true }).click();
    await page.getByRole("menuitem", { name: action, exact: true }).click();
  };
  await expect(title).toHaveText("Test");
  await menu("Test", "归档");
  await expect(filter).toHaveValue("all", { timeout: 2500 });
  await expect(title).toHaveText("growthgpt");
  await expect(page.getByRole("button", { name: "Echo project", exact: true })).toBeVisible();
  await menu("Echo project", "归档");
  await expect(title).toHaveText("growthgpt");
  await filter.selectOption("archived");
  await expect(page.getByRole("region", { name: "dashboard", exact: true })).toHaveCount(0);
  await expect(page.getByRole("region", { name: "echo", exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Echo project", exact: true }).click();
  await menu("Echo project", "恢复");
  await expect(filter).toHaveValue("archived");
  await expect(title).toHaveText("Test");
  await expect(page.getByRole("region", { name: "echo", exact: true })).toHaveCount(0);
  await page.getByRole("button", { name: "恢复后继续" }).click();
  await expect(filter).toHaveValue("all");
  await expect(title).toHaveText("Test");
  await expect(page.getByRole("region", { name: "echo", exact: true })).toContainText("Echo project");
  await expect(page.getByRole("region", { name: "dashboard", exact: true })).toContainText("growthgpt");
  await menu("growthgpt", "归档");
  await menu("Echo project", "归档");
  await menu("Test", "归档");
  await expect(filter).toHaveValue("all");
  await expect(title).toHaveText("新聊天");
  await expect(page.getByRole("textbox", { name: "向 Anvil 发送消息" })).toBeEditable();
});

test("Figma MCP connects from extensions without a project folder", async ({ page }) => {
  await page.goto(url + "test/e2e/fixtures/conversation.html");
  await page.getByRole("button", { name: "扩展", exact: true }).first().click();
  await page.getByRole("button", { name: /Figma MCP/ }).click();
  await expect(page.getByText("本机尚未连接")).toBeVisible();
  await page.getByRole("button", { name: "连接 Figma" }).click();
  await expect(page.getByText("本机已连接 Figma")).toBeVisible();
  await page.getByRole("button", { name: "重新检测" }).click();
  await expect(page.getByText("本机已连接 Figma")).toBeVisible();
});

test("grouped questions preserve answers while paging and submit once in question order", async ({ page }) => {
  await page.goto(url + "test/e2e/fixtures/conversation.html");
  const composer = page.getByRole("textbox", { name: "向 Anvil 发送消息" });
  await composer.fill("Ask me");
  await composer.press("Enter");
  await expect(page.getByRole("button", { name: "停止任务" })).toBeVisible();
  await page.evaluate(() => (window as any).showQuestions([
    { title: "范围", options: ["首页", "全部"] },
    { title: "入口", options: ["视频", "看板"], multiple: true }
  ]));
  const card = page.getByRole("region", { name: "需要你回答" });
  const back = card.getByRole("button", { name: "上一题" });
  const next = card.getByRole("button", { name: "下一题" });
  const submit = card.getByRole("button", { name: "提交回答" });
  await expect(card.locator("fieldset")).toHaveCount(1);
  await expect(back).toBeDisabled();
  await next.click();
  await expect(card.getByText("第 2 / 2 题")).toBeVisible();
  await card.getByLabel("视频", { exact: true }).check();
  await card.getByRole("textbox").fill("搜索");
  await expect(submit).toBeDisabled();
  await back.click();
  await card.getByLabel("首页", { exact: true }).check();
  await next.click();
  await expect(card.getByLabel("视频", { exact: true })).toBeChecked();
  await expect(card.getByRole("textbox")).toHaveValue("搜索");
  await back.click();
  await expect(card.getByLabel("首页", { exact: true })).toBeChecked();
  await card.getByRole("textbox").fill("详情页");
  await next.click();
  const answers = () => page.evaluate(() => (window as any).calls.filter((c: any) => c.type === "answer"));
  expect(await answers()).toEqual([]);
  await submit.click();
  await expect(card).toHaveCount(0);
  await expect(page.locator(".agent-prompt").filter({ hasText: "视频、搜索" })).toHaveCount(1);
  expect(await answers()).toEqual([{ type: "answer", id: "ask-2", values: ["详情页", ["视频", "搜索"]] }]);
  await page.evaluate(() => (window as any).showQuestions([{title: "备注"}], false));
  await expect(next).toHaveCount(0);
  await expect(back).toHaveCount(0);
  await card.getByRole("textbox").fill("完成");
  await expect(submit).toBeEnabled();
  await submit.click();
  await expect(card).toHaveCount(0);
  const answerBubble = page.locator(".agent-prompt").filter({ hasText: "备注" });
  await expect(answerBubble).toHaveCount(1);

  // A completed turn's async answer can already have its own user message.
  await page.evaluate(async () => {
    const api = (window as any).anvil;
    (window as any).finishResponse({questions: [{
      id: "ask-1", questions: [{ title: "备注" }],
      answer: { taskID: "1", values: ["完成"] },
    }]});
    await api.startTask("chat", "备注\n完成", undefined, { attachmentIDs: [] });
  });
  await expect(card).toHaveCount(0);
  await expect(answerBubble).toHaveCount(1);
  await expect(page.locator("#task-1 .agent-prompt")).toContainText("备注");
});

test("jump to the latest message appears only when there is content below", async ({ page }) => {
  await page.setViewportSize({ width: 1100, height: 720 });
  await page.goto(url + "test/e2e/fixtures/conversation.html");
  const jump = page.getByRole("button", { name: "滚动到底部" });
  const area = page.locator(".conversation-body");
  await expect(jump).toHaveCount(0);
  const input = page.getByRole("textbox", { name: "向 Anvil 发送消息" });
  await input.fill("开始");
  await input.press("Enter");
  await expect(page.locator(".agent-prompt")).toHaveText("开始");
  await expect(jump).toHaveCount(0);
  const append = () => page.evaluate(() => (window as any).appendResponse("段落内容。\n\n".repeat(50)));
  await append();
  await expect(jump).toBeVisible();
  const composerTop = (await input.boundingBox())!.y;
  await jump.click();
  await expect(jump).toHaveCount(0);
  expect(await area.evaluate(el => el.scrollHeight - el.clientHeight - el.scrollTop)).toBeLessThanOrEqual(1);
  await area.evaluate(el => { el.scrollTop = 0; });
  await expect(jump).toBeVisible();
  await append();
  await expect(jump).toBeVisible();
  expect(await area.evaluate(el => el.scrollTop)).toBe(0);
  expect((await input.boundingBox())!.y).toBe(composerTop);
  await area.evaluate(el => { el.scrollTop = el.scrollHeight; });
  await expect(jump).toHaveCount(0);
});

test("completed reply shows duration on toolbar hover or focus only", async ({ page }) => {
  await page.goto(url + "test/e2e/fixtures/conversation.html");
  const input = page.getByRole("textbox", { name: "向 Anvil 发送消息" });
  await input.fill("完成");
  await input.press("Enter");
  await expect(page.locator(".agent-progress")).toBeVisible();
  await page.evaluate(() => (window as any).finishResponse());
  await expect(page.locator(".task-state")).toHaveCount(0);
  const toolbar = page.getByRole("group", { name: "回答操作" });
  const clock = toolbar.getByRole("img", { name: "耗时 00:55" });
  const tip = toolbar.getByText("耗时 00:55");
  await expect(tip).toBeHidden();
  await clock.hover();
  await expect(tip).toBeVisible();
  await input.hover();
  await expect(tip).toBeHidden();
  await clock.focus();
  await expect(tip).toBeVisible();
});

test("public progress stays live and only the final answer is copied after completion", async ({ page }) => {
  await page.goto(url + "test/e2e/fixtures/conversation.html");
  const input = page.getByRole("textbox", { name: "向 Anvil 发送消息" });
  await input.fill("开始");
  await input.press("Enter");
  await expect(page.locator(".agent-task")).toHaveCount(1);
  const progress = "正在检查目录";
  const final = "目标文件已找到";
  const first = { itemID: "p", phase: "commentary", start: 0, end: progress.length };
  const last = { itemID: "f", phase: "final_answer", start: first.end, end: first.end + final.length };
  const patch = (data: object) => page.evaluate(data => (window as any).finishResponse(data), data);
  const task = { text: progress + final, responseParts: [first, last] };
  await patch({ ...task, status: "running" });
  await expect(page.getByText(progress, { exact: true })).toBeVisible();
  await expect(page.locator(".turn-commentary")).toHaveCount(0);
  await patch(task);
  await expect(page.getByText(final, { exact: true })).toBeVisible();
  await expect(page.getByText(progress, { exact: true })).toBeHidden();
  await page.getByText("过程说明", { exact: true }).click();
  await expect(page.getByText(progress, { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "复制回答" }).click();
  expect(await page.evaluate(() => (window as any).calls.at(-1))).toEqual({ type: "copy", text: final });
  await patch({ text: progress, responseParts: [first], status: "cancelled" });
  await expect(page.locator(".turn-commentary")).toHaveCount(0);
  await expect(page.getByText(progress, { exact: true })).toBeVisible();
});

test("opens a local design document from an answer and reports a missing link", async ({ page }) => {
  await page.goto(url + "test/e2e/fixtures/conversation.html");
  const input = page.getByRole("textbox", { name: "向 Anvil 发送消息" });
  await input.fill("生成设计文档");
  await input.press("Enter");
  await expect(page.locator(".agent-task")).toHaveCount(1);
  await page.evaluate(() => (window as any).finishResponse({
    text: "[设计文档](/project/docs/design.md) · [旧文档](docs/missing.md) · [外部记忆](/external/memory.md)",
  }));
  await page.getByRole("link", { name: "设计文档" }).click();
  const preview = page.getByRole("dialog", { name: "design.md" });
  await expect(preview.getByRole("heading", { name: "项目设计" })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(preview).toHaveCount(0);
  await page.getByRole("link", { name: "外部记忆" }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(page.getByRole("alert")).toHaveCount(0);
  await page.getByRole("link", { name: "旧文档" }).click();
  await expect(page.getByRole("alert")).toContainText("文档不存在");
});

test("renders local Markdown images inline and waits for a click to request external images", async ({ page }) => {
  await page.goto(url + "test/e2e/fixtures/conversation.html");
  const input = page.getByRole("textbox", { name: "向 Anvil 发送消息" });
  await input.fill("显示二维码");
  await input.press("Enter");
  await expect(page.locator(".agent-task")).toHaveCount(1);
  await page.evaluate(() => (window as any).finishResponse({
    text: "![飞书授权二维码](/project/qr.png)\n\n![外部二维码](/external/qr.png)",
  }));
  for (const name of ["飞书授权二维码", "外部二维码"]) {
    if (name === "外部二维码")
      await page.getByRole("button", { name: "允许查看图片 · 外部二维码" }).click();
    const image = page.getByRole("img", { name, exact: true });
    await expect(image).toBeVisible();
    await expect.poll(() => image.evaluate(el => (el as HTMLImageElement).naturalWidth)).toBe(1);
  }
});

test("the sidebar marks only the running chat, including when reading another chat", async ({ page }) => {
  await page.goto(url + "test/e2e/fixtures/conversation.html?archive");
  const input = page.getByRole("textbox", { name: "向 Anvil 发送消息" });
  await input.fill("运行任务");
  await input.press("Enter");
  const icon = page.getByRole("img", { name: "进行中" });
  await expect(icon).toBeVisible();
  await expect(icon).toHaveCSS("animation-name", "icon-spin");
  await page.getByRole("button", { name: "Echo project", exact: true }).click();
  await expect(page.locator(".conversation-row:not(.selected)").getByRole("img", { name: "进行中" })).toHaveCount(1);
  await page.emulateMedia({ reducedMotion: "reduce" });
  await expect(icon).toHaveCSS("animation-name", "none");
  await page.evaluate(() => (window as any).finishResponse());
  await expect(icon).toHaveCount(0);
});

test("another running chat allows submitting text and a pasted image immediately", async ({page}) => {
  await page.goto(url + "test/e2e/fixtures/conversation.html?archive");
  const input = page.getByRole("textbox", { name: "向 Anvil 发送消息" });
  await input.fill("A");
  await input.press("Enter");
  await expect(page.getByRole("button", {name:"停止任务"})).toBeVisible();
  await page.getByRole("button", {name:"Echo project", exact:true}).click();
  await input.fill("B");
  await input.evaluate(element => {
    const data = new DataTransfer();
    data.items.add(new File(["image"], "screen.png", {type:"image/png"}));
    element.dispatchEvent(new ClipboardEvent("paste", {clipboardData:data, bubbles:true}));
  });
  await expect(page.locator(".draft-image")).toBeVisible();
  await expect(page.getByRole("button", {name:"发送消息",exact:true})).toBeEnabled();
  await input.press("Enter");
  await expect(page.getByRole("img", {name:"进行中"})).toHaveCount(2);
  await expect(page.locator(".agent-prompt")).toContainText("B");
  await expect(page.locator(".agent-prompt .message-image img")).toBeVisible();
});

test("sending from history jumps to the bottom once for steering, queued and regular messages", async ({ page }) => {
  await page.setViewportSize({ width: 1100, height: 720 });
  await page.goto(url + "test/e2e/fixtures/conversation.html");
  const input = page.getByRole("textbox", { name: "向 Anvil 发送消息" });
  const jump = page.getByRole("button", { name: "滚动到底部" });
  const area = page.locator(".conversation-body");
  const scrollUp = async () => {
    await area.evaluate(el => { el.scrollTop = 0; });
    await expect(jump).toBeVisible();
  };
  const expectBottom = async () => {
    await expect.poll(() => area.evaluate(el => el.scrollHeight - el.clientHeight - el.scrollTop)).toBeLessThanOrEqual(1);
    await expect(jump).toHaveCount(0);
  };
  await input.fill("开始");
  await input.press("Enter");
  await expect(page.locator(".agent-prompt")).toHaveText("开始");
  await page.evaluate(() => (window as any).appendResponse("历史段落。\n\n".repeat(60)));
  await scrollUp();
  await page.evaluate(() => { (window as any).failSteer = true; });
  await input.fill("补充");
  await input.press("Enter");
  await expect(page.getByRole("alert")).toContainText("转向被拒绝");
  expect(await area.evaluate(el => el.scrollTop)).toBe(0);
  await page.evaluate(() => { (window as any).failSteer = false; });
  await input.press("Enter");
  await expect(input).toHaveValue("");
  await expectBottom();
  await scrollUp();
  await page.evaluate(() => (window as any).appendResponse("继续输出"));
  await expect(jump).toBeVisible();
  expect(await area.evaluate(el => el.scrollTop)).toBe(0);
  await input.fill("稍后执行");
  await page.getByRole("button", { name: "Queueing（排队）" }).click();
  await expectBottom();
  await page.evaluate(() => (window as any).finishResponse({ text: "历史段落。\n\n".repeat(60) }));
  await scrollUp();
  await input.fill("继续");
  await page.getByRole("button", { name: "发送消息", exact: true }).click();
  await expectBottom();
});

test("device authorization stays visible after opening the link and clears on provider completion", async ({ page }) => {
  await page.goto(url + "test/e2e/fixtures/conversation.html");
  const input = page.getByRole("textbox", { name: "向 Anvil 发送消息" });
  await input.fill("读取飞书文档");
  await input.press("Enter");
  await expect(input).toHaveValue("");
  await page.evaluate(() => (window as any).finishResponse({
    status: "running", text: "", endedAt: undefined,
    authorization: {
      provider: "飞书 / Lark", scopes: ["docs:read"], url: "https://accounts.feishu.cn/verify",
      qr: "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVQIHWP4z8DwHwAFgAI/ScLbtAAAAABJRU5ErkJggg==",
    },
  }));
  const card = page.getByRole("region", { name: "等待授权" });
  await expect(card.getByRole("img", { name: "扫码授权" })).toBeVisible();
  await card.getByRole("button", { name: "打开授权页面" }).click();
  await expect(card).toBeVisible();
  await page.evaluate(() => (window as any).finishResponse({ authorization: undefined }));
  await expect(card).toHaveCount(0);
  await expect(page.getByText("回答完成", { exact: true })).toBeVisible();
});

test("ungrouped chats collapse independently and remember the choice after reload", async ({ page }) => {
  await page.goto(url + "test/e2e/fixtures/conversation.html?archive");
  const header = page.getByRole("button", { name: "未分组", exact: true });
  const chat = page.getByRole("button", { name: "Test", exact: true });
  await expect(chat).toBeVisible();
  await header.click();
  await expect(header).toHaveAttribute("aria-expanded", "false");
  await expect(chat).toHaveCount(0);
  await expect(page.locator(".conversation-title")).toHaveText("Test");
  await expect(page.getByRole("button", { name: "growthgpt", exact: true })).toBeVisible();
  await page.reload();
  await expect(header).toHaveAttribute("aria-expanded", "false");
  await header.focus();
  await page.keyboard.press("Enter");
  await expect(chat).toBeVisible();
  await page.getByLabel("聊天筛选").selectOption("pinned");
  await expect(header).toHaveCount(0);
});
