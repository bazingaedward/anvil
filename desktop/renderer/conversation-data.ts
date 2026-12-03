import type { AgentTask, Conversation, LegacyDraft } from "../shared/api";

export function readLegacyDrafts(storage: Storage): LegacyDraft[] {
  const saved = storage.getItem("anvil:conversations:v2");
  const sources =
    saved !== null
      ? [saved]
      : Object.keys(storage)
          .filter((key) => key.startsWith("anvil:drafts:"))
          .map((key) => storage.getItem(key)!);
  const result: LegacyDraft[] = [];
  for (const source of sources) {
    const values: unknown = JSON.parse(source);
    if (
      !Array.isArray(values) ||
      values.some(
        (value) =>
          typeof value?.id !== "string" || typeof value?.text !== "string",
      )
    )
      throw new Error("无法导入旧草稿，原始本地数据已保留。");
    for (const value of values)
      if (!result.some((item) => item.id === value.id)) result.push(value);
  }
  return result;
}
export function conversationTitle(item: Conversation, tasks: AgentTask[]) {
  return (
    item.title ||
    tasks
      .find((task) => task.conversationID === item.id)
      ?.prompt.trim()
      .split("\n")[0]
      .slice(0, 48) ||
    "新聊天"
  );
}
export function filterConversations(
  items: Conversation[],
  tasks: AgentTask[],
  search: string,
  archived: boolean,
) {
  const query = search.trim().toLocaleLowerCase();
  const latest = new Map<string, number>();
  for (const task of tasks) {
    const submitted = task.submittedAt ?? task.startedAt ?? task.updated;
    latest.set(
      task.conversationID,
      Math.max(latest.get(task.conversationID) || 0, submitted),
    );
  }
  return items
    .filter(
      (item) =>
        item.archived === archived &&
        (!query ||
          [
            conversationTitle(item, tasks),
            item.text,
            ...tasks
              .filter((task) => task.conversationID === item.id)
              .flatMap((task) => [task.prompt, task.text]),
          ].some((text) => text.toLocaleLowerCase().includes(query))),
    )
    .sort(
      (a, b) =>
        Math.max(b.created, latest.get(b.id) || 0) -
          Math.max(a.created, latest.get(a.id) || 0) || b.created - a.created,
    );
}
