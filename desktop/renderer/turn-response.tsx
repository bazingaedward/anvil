import type { AgentTask } from "../shared/api";
import { MarkdownResponse } from "./markdown-response";

function finalText(task: AgentTask) {
  return task.responseParts
    ?.filter((part) => part.phase === "final_answer")
    .map((part) => task.text.slice(part.start, part.end))
    .join("\n\n");
}

export function answerText(task: AgentTask) {
  const final = finalText(task);
  return final?.trim() ? final : task.text;
}

export function TurnResponse({
  task,
  start = 0,
  end = task.text.length,
}: {
  task: AgentTask;
  start?: number;
  end?: number;
}) {
  const finished = task.status === "completed" || task.status === "unverified";
  const fold = finished && !!finalText(task)?.trim();
  const blocks: { start: number; text: string; folded: boolean }[] = [];
  let cursor = start;
  function append(until: number, folded = false) {
    if (until <= cursor) return;
    const text = task.text.slice(cursor, until);
    const previous = blocks.at(-1);
    if (folded && previous?.folded) previous.text += "\n\n" + text;
    else blocks.push({ start: cursor, text, folded });
    cursor = until;
  }
  for (const part of task.responseParts || []) {
    if (part.end <= start) continue;
    if (part.start >= end) break;
    append(part.start);
    append(
      Math.min(part.end, end),
      fold && (part.phase === "commentary" || part.phase === "partial_answer"),
    );
  }
  append(end);
  return blocks.map((block) =>
    block.folded ? (
      <details key={block.start} className="turn-commentary">
        <summary>过程说明</summary>
        <MarkdownResponse text={block.text} taskID={task.id} />
      </details>
    ) : (
      <MarkdownResponse key={block.start} text={block.text} taskID={task.id} />
    ),
  );
}
