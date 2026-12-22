import { once } from "node:events";
import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import type { AddressInfo } from "node:net";

import { z } from "zod";

const modelRequest = z.object({
  system: z.array(z.object({ text: z.string() })),
  tools: z.array(z.object({ name: z.string() })),
  messages: z.array(z.unknown()),
});

export type ToolCall = { name: string; input: Record<string, unknown> };
type ModelRequest = z.infer<typeof modelRequest>;
type SamvaRequest = { method: string; path: string; idempotencyKey?: string; body: unknown };

/** The receipt Samva returns for a reply, reduced to the states these tests use. */
function receipt(state: "queued" | "approvalRequired") {
  const now = new Date().toISOString();
  return {
    actionId: "mbxact_test",
    draftId: null,
    messageId: null,
    threadId: null,
    state,
    acceptedAt: null,
    waitReason: null,
    reviewExpectedAt: null,
    skippedRecipients: [],
    executeUntil: null,
    retryAt: null,
    problem: null,
    retryEligible: false,
    decision: null,
    createdAt: now,
    updatedAt: now,
  };
}

/** One tool call in the Anthropic Messages streaming format. */
function streamToolCall(res: ServerResponse, call: ToolCall) {
  const events = [
    {
      type: "message_start",
      message: {
        id: "msg_test",
        type: "message",
        role: "assistant",
        model: "claude-opus-5-5",
        content: [],
        stop_reason: null,
        stop_sequence: null,
        usage: { input_tokens: 1, output_tokens: 1 },
      },
    },
    {
      type: "content_block_start",
      index: 0,
      content_block: { type: "tool_use", id: "toolu_test", name: call.name, input: {} },
    },
    {
      type: "content_block_delta",
      index: 0,
      delta: { type: "input_json_delta", partial_json: JSON.stringify(call.input) },
    },
    { type: "content_block_stop", index: 0 },
    {
      type: "message_delta",
      delta: { stop_reason: "tool_use", stop_sequence: null },
      usage: { output_tokens: 1 },
    },
    { type: "message_stop" },
  ];
  res.writeHead(200, { "content-type": "text/event-stream" });
  for (const event of events) res.write(`event: ${event.type}\ndata: ${JSON.stringify(event)}\n\n`);
  res.end();
}

async function readJson(req: IncomingMessage): Promise<unknown> {
  let body = "";
  for await (const chunk of req) body += chunk;
  return body === "" ? null : JSON.parse(body);
}

/** Local servers for the Samva API and the model provider. Nothing leaves this machine. */
export async function startStandIns() {
  const modelRequests: ModelRequest[] = [];
  const samvaRequests: SamvaRequest[] = [];
  let nextCall: ToolCall | undefined;
  let nextState: "queued" | "approvalRequired" = "approvalRequired";

  const server = createServer((req, res) => {
    void (async () => {
      const body = await readJson(req);
      const path = req.url ?? "";
      if (path === "/anthropic/messages") {
        modelRequests.push(modelRequest.parse(body));
        if (!nextCall) throw new Error("The model was called without a scripted tool call");
        streamToolCall(res, nextCall);
        return;
      }
      samvaRequests.push({
        method: req.method ?? "",
        path,
        idempotencyKey: req.headers["idempotency-key"]?.toString(),
        body,
      });
      res.writeHead(202, { "content-type": "application/json" });
      res.end(JSON.stringify(receipt(nextState)));
    })().catch((error: unknown) => {
      res.writeHead(500);
      res.end(String(error));
    });
  });
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  const url = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;

  return {
    samvaUrl: url,
    anthropicUrl: `${url}/anthropic`,
    modelRequests,
    samvaRequests,
    script(call: ToolCall, state: "queued" | "approvalRequired" = "approvalRequired") {
      modelRequests.length = 0;
      samvaRequests.length = 0;
      nextCall = call;
      nextState = state;
    },
    close: () => server.close(),
  };
}
