import { useRef, useState } from "react";
import type { Elicitation } from "../shared/elicitation";

export function McpRequest({
  card,
  disabled,
  onAnswer,
}: {
  card: Elicitation;
  disabled: boolean;
  onAnswer: (answers: string[]) => Promise<unknown>;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const form = useRef<HTMLFormElement>(null);
  const submitting = useRef(false);
  async function reply(action: "accept" | "decline" | "cancel") {
    if (submitting.current || disabled || !form.current) return;
    const data = new FormData(form.current);
    const values =
      action === "accept"
        ? card.fields.map((_, i) => String(data.get(String(i)) ?? ""))
        : [];
    submitting.current = true;
    setBusy(true);
    setError("");
    try {
      await onAnswer([action, ...values]);
    } catch (e) {
      setError(String(e));
    } finally {
      submitting.current = false;
      setBusy(false);
    }
  }
  return (
    <section className="agent-questions" aria-label="MCP 交互请求">
      <header>{card.server} 请求你的确认</header>
      <p>{card.message}</p>
      <form
        ref={form}
        onSubmit={(e) => {
          e.preventDefault();
          void reply("accept");
        }}
      >
        <fieldset disabled={disabled || busy}>
          {card.url && (
            <button
              type="button"
              onClick={() =>
                void window.anvil
                  .openExternalLink(card.url!)
                  .catch((e) => setError(String(e)))
              }
            >
              打开 {new URL(card.url).host}
            </button>
          )}
          {card.fields.map((f, i) => (
            <label className="mcp-field" key={f.key}>
              {f.label}
              {f.required ? " *" : ""}
              {f.description && <small>{f.description}</small>}
              {f.options || f.type === "boolean" ? (
                <select name={String(i)} required={f.required} defaultValue="">
                  <option value="">请选择</option>
                  {(f.options || ["true", "false"]).map((o) => (
                    <option key={o} value={o}>
                      {f.type === "boolean" ? (o === "true" ? "是" : "否") : o}
                    </option>
                  ))}
                </select>
              ) : (
                <input
                  name={String(i)}
                  required={f.required}
                  maxLength={4000}
                  type={f.type === "string" ? "text" : "number"}
                  step={f.type === "integer" ? "1" : "any"}
                />
              )}
            </label>
          ))}
          <div className="question-options">
            <button type="submit">{card.url ? "已完成" : "确认提交"}</button>
            <button type="button" onClick={() => void reply("decline")}>
              拒绝
            </button>
            <button type="button" onClick={() => void reply("cancel")}>
              取消
            </button>
          </div>
        </fieldset>
        {error && <p role="alert">{error}</p>}
      </form>
    </section>
  );
}
