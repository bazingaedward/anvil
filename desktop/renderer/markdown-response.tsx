import React, { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Check, Copy, X } from "lucide-react";
import Markdown, { defaultUrlTransform } from "react-markdown";
import remarkGfm from "remark-gfm";
import { ErrorToast } from "./error-toast";

function CodeBlock({ children }: { children?: ReactNode }) {
  const preRef = useRef<HTMLPreElement>(null);
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState("");
  const code = React.Children.toArray(children).find((child) =>
    React.isValidElement<{ className?: string }>(child),
  );
  const language = React.isValidElement<{ className?: string }>(code)
    ? /language-(\S+)/.exec(code.props.className || "")?.[1]
    : undefined;
  useEffect(() => {
    if (!copied) return;
    const timer = setTimeout(() => setCopied(false), 2000);
    return () => clearTimeout(timer);
  }, [copied]);
  async function copy() {
    try {
      await window.anvil.copyText(preRef.current?.textContent || "");
      setCopied(true);
      setError("");
    } catch {
      setError("复制失败，请重试。");
    }
  }
  return (
    <div className="markdown-code-block">
      <div className="markdown-code-toolbar">
        <span>{language || "文本"}</span>
        <button
          type="button"
          aria-label={copied ? "已复制" : "复制代码块"}
          onClick={() => void copy()}
        >
          {copied ? (
            <Check size={15} aria-hidden="true" />
          ) : (
            <Copy size={15} aria-hidden="true" />
          )}
          <span role="status">{copied ? "已复制" : "复制"}</span>
        </button>
      </div>
      <pre ref={preRef}>{children}</pre>
      <ErrorToast message={error} onDismiss={() => setError("")} />
    </div>
  );
}

function ReplyImage({ taskID, src, alt }: { taskID: string; src: string; alt: string }) {
  const [image, setImage] = useState<string | null>();
  const [error, setError] = useState(false);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let active = true;
    setImage(undefined);
    setError(false);
    window.anvil.readLinkedImage(taskID, src, attempt > 0).then(
      result => { if (active) setImage(result); },
      () => { if (active) setError(true); },
    );
    return () => { active = false; };
  }, [taskID, src, attempt]);
  if (error) return <span>{alt}（图片无法显示）</span>;
  if (image === null)
    return <button type="button" onClick={() => setAttempt(n => n + 1)}>允许查看图片 · {alt}</button>;
  if (!image) return <span>{alt}</span>;
  return <img className="reply-image" src={image} alt={alt} onError={() => setError(true)} />;
}

export function MarkdownResponse({
  text,
  taskID,
}: {
  text: string;
  taskID?: string;
}) {
  const imageRenderer = useMemo(() => function Image({ src, alt }: { src?: string | Blob; alt?: string }) {
    if (!taskID || typeof src !== "string" || !src || /^(?:https?:|[/\\]{2})/i.test(src) ||
        !/\.(png|jpe?g|gif|webp)(?:[?#].*)?$/i.test(src))
      return <span>{alt || "图片"}</span>;
    return <ReplyImage key={src} taskID={taskID} src={src} alt={alt || "图片"} />;
  }, [taskID]);
  const [document, setDocument] = useState<{ name: string; content: string }>();
  const [error, setError] = useState("");
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    if (document) dialog.current?.showModal();
  }, [document]);
  async function open(href: string) {
    try {
      if (/^https?:\/\//i.test(href)) await window.anvil.openExternalLink(href);
      else if (taskID) {
        const preview = await window.anvil.readLinkedDocument(taskID, href);
        if (preview) setDocument(preview);
      }
    } catch (cause) {
      setError(String(cause));
    }
  }
  return (
    <div className="agent-response markdown-response">
      <Markdown
        remarkPlugins={[remarkGfm]}
        skipHtml
        urlTransform={(value, key) =>
          (key === "href" || key === "src") && /^(file:\/\/|[a-z]:[\\/])/i.test(value)
            ? value
            : defaultUrlTransform(value)
        }
        components={{
          pre: CodeBlock,
          a: ({ href, children }) =>
            href &&
            (/^https?:\/\//i.test(href) ||
              (taskID && /\.(md|markdown)(?:[?#].*)?$/i.test(href))) ? (
              <a
                href={href}
                onClick={(event) => {
                  event.preventDefault();
                  void open(href);
                }}
              >
                {children}
              </a>
            ) : (
              <span>{children}</span>
            ),
          img: imageRenderer,
          table: ({ children }) => (
            <div className="markdown-table">
              <table>{children}</table>
            </div>
          ),
        }}
      >
        {text}
      </Markdown>
      {document && (
        <dialog
          ref={dialog}
          className="context-dialog linked-document"
          aria-label={document.name}
          onClose={() => setDocument(undefined)}
        >
          <header>
            <strong>{document.name}</strong>
            <button
              autoFocus
              aria-label="关闭文档预览"
              onClick={() => dialog.current?.close()}
            >
              <X size={18} />
            </button>
          </header>
          <MarkdownResponse text={document.content} />
        </dialog>
      )}
      <ErrorToast message={error} onDismiss={() => setError("")} />
    </div>
  );
}
