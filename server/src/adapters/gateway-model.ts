import { setTimeout as sleep } from "node:timers/promises";
import {
  type ChatClient,
  type ChatMessage,
  type ChatUsage,
  type FinishReason,
  GatewayError,
  type ProviderBlock,
} from "modelwicket";
import {
  type Message,
  type Model,
  type ModelAnswer,
  type ModelRequest,
  TurnError,
} from "../application/ports.ts";
import { SECOND_MS } from "../constants.ts";

const RETRY_AFTER_MS = [2 * SECOND_MS, 8 * SECOND_MS];
const WORTH_ANOTHER_TRY: ReadonlySet<GatewayError["code"]> = new Set([
  "too_many_requests",
  "provider_rate_limited",
  "provider_unavailable",
  "provider_timeout",
]);

export interface GatewayModelOptions {
  /** Made for each call, so a new key is used at once. */
  readonly client: () => ChatClient;
  readonly model: string;
  readonly maxOutputTokens: number;
}

interface PartialCall {
  id: string;
  name: string;
  arguments: string;
}

function chatMessageOf(message: Message): ChatMessage {
  if (message.role === "user") return { role: "user", content: message.text };
  if (message.role === "tool") {
    return {
      role: "tool",
      tool_call_id: message.callId,
      content: message.text,
    };
  }
  const calls = message.toolCalls.map(({ id, name, arguments: text }) => ({
    id,
    type: "function" as const,
    function: { name, arguments: text },
  }));
  return {
    role: "assistant",
    content: message.text === "" ? null : message.text,
    tool_calls: calls.length === 0 ? undefined : calls,
    provider_blocks: message.blocks as readonly ProviderBlock[] | undefined,
  };
}

function turnErrorOf(error: unknown): unknown {
  if (!(error instanceof GatewayError)) return error;
  const isLimit = error.code === "spending_limit_reached";
  const failure = isLimit ? "spending_limit_reached" : "model_unavailable";
  return new TurnError(failure, { cause: error });
}

/** Any model behind a modelwicket gateway. */
export class GatewayModel implements Model {
  readonly #options: GatewayModelOptions;

  constructor(options: GatewayModelOptions) {
    this.#options = options;
  }

  async answer(request: ModelRequest): Promise<ModelAnswer> {
    for (const pause of RETRY_AFTER_MS) {
      try {
        return await this.#stream(request);
      } catch (error) {
        const isWorthIt =
          error instanceof GatewayError && WORTH_ANOTHER_TRY.has(error.code);
        if (!isWorthIt) throw turnErrorOf(error);
        await sleep(pause, undefined, { signal: request.signal });
      }
    }
    return this.#stream(request).catch((error) => {
      throw turnErrorOf(error);
    });
  }

  async #stream(request: ModelRequest): Promise<ModelAnswer> {
    const { client, model, maxOutputTokens } = this.#options;
    const chunks = client().stream(
      {
        model,
        messages: [
          { role: "system", content: request.system },
          ...request.messages.map(chatMessageOf),
        ],
        tools: request.tools.map(({ name, description, parameters }) => ({
          type: "function",
          function: { name, description, parameters },
        })),
        max_completion_tokens: maxOutputTokens,
        cache_control: { type: "ephemeral" },
      },
      { signal: request.signal },
    );
    let text = "";
    let finish: FinishReason | null = null;
    let usage: ChatUsage | null = null;
    let blocks: readonly ProviderBlock[] | undefined;
    const calls: PartialCall[] = [];
    for await (const chunk of chunks) {
      usage = chunk.usage ?? usage;
      const [choice] = chunk.choices;
      if (choice === undefined) continue;
      const { delta } = choice;
      finish = choice.finish_reason ?? finish;
      blocks = delta.provider_blocks ?? blocks;
      text += delta.content ?? delta.refusal ?? "";
      if (delta.content) request.onText(text);
      for (const part of delta.tool_calls ?? []) {
        const call = calls[part.index] ?? { id: "", name: "", arguments: "" };
        call.id = part.id ?? call.id;
        call.name = part.function?.name ?? call.name;
        call.arguments += part.function?.arguments ?? "";
        calls[part.index] = call;
      }
    }
    if (finish === "content_filter") throw new TurnError("model_refused");
    return {
      message: {
        role: "assistant",
        text,
        toolCalls: calls.filter(({ id }) => id !== ""),
        blocks,
      },
      inputTokens: usage?.prompt_tokens ?? 0,
      outputTokens: usage?.completion_tokens ?? 0,
    };
  }
}
