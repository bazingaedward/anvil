import { randomUUID } from "node:crypto";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/streamableHttp.js";
import { z } from "zod";
import { authorizeLark } from "./lark-authorization";
import type { AuthorizationWait } from "../shared/authorization";

// One endpoint per live Codex worker. Returning the tool result resumes its caller.
export async function startAuthorizationServer(
  cli: string,
  signal: AbortSignal,
  show: (card: AuthorizationWait | null) => void,
) {
  const route = "/" + randomUUID();
  let busy = false;
  const http = createServer(async (req, res) => {
    if (req.url !== route || req.headers.origin || req.headers.host !== host) {
      res.writeHead(403).end();
      return;
    }
    if (req.method !== "POST") {
      res.writeHead(405, { Allow: "POST" }).end();
      return;
    }
    const mcp = new McpServer({ name: "anvil-authorization", version: "1" });
    const disconnect = new AbortController();
    const transport = new StreamableHTTPServerTransport({
      sessionIdGenerator: undefined,
      enableJsonResponse: true,
    });
    res.once("close", () => {
      disconnect.abort();
      void mcp.close();
    });
    mcp.registerTool(
      "authorize_lark",
      {
        description:
          "Request the exact missing Lark user scopes. Anvil displays the sign-in link and QR immediately and this tool waits for consent. On success continue the original operation.",
        inputSchema: {
          scopes: z
            .array(z.string().regex(/^[a-z][a-z0-9_.:-]{1,127}$/))
            .min(1)
            .max(64),
        },
      },
      async ({ scopes }, extra) => {
        const result = (text: string, isError = false) => ({
          content: [{ type: "text" as const, text }],
          isError,
        });
        if (busy)
          return result(
            "Authorization is already pending for this chat.",
            true,
          );
        busy = true;
        try {
          const wait = AbortSignal.any([
            signal,
            disconnect.signal,
            extra.signal,
            AbortSignal.timeout(650_000),
          ]);
          await authorizeLark(cli, scopes, wait, show);
          return result(
            "Authorization completed for the requested scopes. Continue the original operation.",
          );
        } catch {
          return result(
            "Authorization did not complete or the requested scopes were not granted. Do not retry authorization automatically.",
            true,
          );
        } finally {
          show(null);
          busy = false;
        }
      },
    );
    try {
      await mcp.connect(transport);
      await transport.handleRequest(req, res);
    } catch {
      if (!res.headersSent) res.writeHead(500);
      res.end();
    }
  });
  let host = "";
  await new Promise<void>((resolve, reject) => {
    http.once("error", reject);
    http.listen(0, "127.0.0.1", resolve);
  });
  host = "127.0.0.1:" + (http.address() as AddressInfo).port;
  const close = () => {
    http.close();
    http.closeAllConnections();
  };
  if (signal.aborted) close();
  else signal.addEventListener("abort", close, { once: true });
  return "http://" + host + route;
}
