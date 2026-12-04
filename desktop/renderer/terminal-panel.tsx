import { useEffect, useRef, useState } from "react";
import { RefreshCw, TerminalSquare } from "lucide-react";
import { Terminal } from "@xterm/xterm";
import { FitAddon } from "@xterm/addon-fit";
import { getAppearance, subscribeAppearance } from "./appearance";
import "@xterm/xterm/css/xterm.css";

export function TerminalPanel({
  root,
  hidden,
  reviewRoot,
  onError,
}: {
  root: string;
  hidden: boolean;
  reviewRoot?: string;
  onError: (error: unknown) => void;
}) {
  const api = window.anvil;
  const terminal = useRef<Terminal | null>(null);
  const container = useRef<HTMLDivElement>(null);
  const [generation, setGeneration] = useState(0);
  const [exited, setExited] = useState(false);
  useEffect(() => {
    setExited(false);
    const term = new Terminal({
      fontSize: getAppearance().terminalFontSize,
      fontFamily: "Menlo, Consolas, monospace",
      cursorBlink: true,
      scrollback: 4000,
      theme: {
        background: "#1b1b1b",
        foreground: "#dce4ef",
        cursor: "#87b7f5",
        selectionBackground: "#33496a",
      },
    });
    const fit = new FitAddon();
    term.loadAddon(fit);
    term.open(container.current!);
    terminal.current = term;
    const off = api.onTerminal((event) => {
      if (event.type === "data") term.write(event.data);
      else {
        term.writeln(`\r\n[进程已退出，退出码 ${event.code}]`);
        setExited(true);
      }
    }, reviewRoot);
    const size = term.onResize(({ cols, rows }) =>
      api.terminalResize(cols, rows, reviewRoot),
    );
    const resize = () => {
      if (container.current?.clientHeight && container.current?.clientWidth)
        fit.fit();
    };
    const unsubscribeAppearance = subscribeAppearance(() => {
      term.options.fontSize = getAppearance().terminalFontSize;
      resize();
    });
    const observer = new ResizeObserver(resize);
    observer.observe(container.current!);
    let alive = true;
    const started = api.startTerminal(reviewRoot).then(
      () => {
        if (alive) {
          resize();
          api.terminalResize(term.cols, term.rows, reviewRoot);
        }
        return true;
      },
      (error) => {
        if (alive) {
          setExited(true);
          onError(error);
        }
        return false;
      },
    );
    const input = term.onData(async data => {
      if (await started && alive) api.terminalInput(data, reviewRoot);
    });
    return () => {
      alive = false;
      if (reviewRoot) api.stopReviewTerminal(reviewRoot);
      terminal.current = null;
      off();
      unsubscribeAppearance();
      observer.disconnect();
      input.dispose();
      size.dispose();
      term.dispose();
    };
  }, [root, reviewRoot, generation]);
  useEffect(() => {
    if (reviewRoot && !hidden) terminal.current?.focus();
  }, [reviewRoot, hidden, generation]);
  return (
    <section
      className={`terminal-panel ${hidden ? "hidden" : ""}`}
      aria-label="终端"
    >
      <div className="terminal-toolbar">
        <span>
          <TerminalSquare size={14} /> 终端
        </span>
        <span className="terminal-location">{root}</span>
        <button
          title="重启终端（结束正在运行的进程）"
          aria-label="重启终端"
          onClick={() => setGeneration((value) => value + 1)}
        >
          <RefreshCw size={13} />
          {exited && " 重启"}
        </button>
      </div>
      <div className="terminal-body" ref={container} />
    </section>
  );
}
