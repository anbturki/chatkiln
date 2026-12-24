import type { Step } from "chatkiln";
import {
  type CheckIssue,
  type Message,
  type Model,
  TurnError,
  type Workspaces,
} from "./ports.ts";
import { fixRequest, SYSTEM_PROMPT } from "./prompt.ts";
import {
  runTool,
  TOOL_DEFINITIONS,
  type ToolContext,
  type ToolResult,
  targetOf,
  toolOf,
} from "./tools.ts";

const MAX_FIX_ROUNDS = 3;
const MAX_SAME_RESULTS = 3;

export interface AgentLimits {
  readonly maxModelCalls: number;
  readonly maxTokens: number;
}

export interface AgentProgress {
  readonly steps: readonly Step[];
  readonly inputTokens: number;
  readonly outputTokens: number;
}

export interface AgentOptions {
  readonly model: Model;
  readonly workspaces: Workspaces;
  readonly limits: AgentLimits;
  readonly context: ToolContext;
  readonly onText: (text: string) => void;
  readonly onProgress: (progress: AgentProgress) => void;
}

/** One turn of work: asks the model, does what it calls for, and checks the result. */
export class Agent {
  readonly #options: AgentOptions;
  readonly #messages: Message[];
  readonly #steps: Step[] = [];
  readonly #results = new Map<string, number>();
  #inputTokens = 0;
  #outputTokens = 0;
  #changed = false;
  /** What the last check found, or `null` when files changed since. */
  #issues: readonly CheckIssue[] | null = null;

  constructor(options: AgentOptions, messages: readonly Message[]) {
    this.#options = options;
    this.#messages = [...messages];
  }

  get changed(): boolean {
    return this.#changed;
  }

  get passed(): boolean {
    return this.#issues?.length === 0;
  }

  /** Works until the model has nothing more to do, and gives back its last words. */
  async run(): Promise<string> {
    const { maxModelCalls, maxTokens } = this.#options.limits;
    let fixRounds = 0;
    for (let call = 0; call < maxModelCalls; call += 1) {
      if (this.#inputTokens + this.#outputTokens > maxTokens) break;
      const message = await this.#ask();
      if (message.toolCalls.length > 0) continue;
      if (!this.#changed) return message.text;
      const issues = this.#issues ?? (await this.#check());
      if (issues.length === 0 || fixRounds === MAX_FIX_ROUNDS) {
        return message.text;
      }
      fixRounds += 1;
      this.#messages.push(fixRequest(issues));
    }
    throw new TurnError("limit_reached");
  }

  async #ask() {
    const { model, context, onText } = this.#options;
    context.signal.throwIfAborted();
    const answer = await model.answer({
      system: SYSTEM_PROMPT,
      messages: this.#messages,
      tools: TOOL_DEFINITIONS,
      onText,
      signal: context.signal,
    });
    this.#inputTokens += answer.inputTokens;
    this.#outputTokens += answer.outputTokens;
    this.#messages.push(answer.message);
    this.#report();
    for (const call of answer.message.toolCalls) {
      context.signal.throwIfAborted();
      const result = await this.#call(call.name, call.arguments);
      this.#messages.push({
        role: "tool",
        callId: call.id,
        text: result.isError ? `Error: ${result.text}` : result.text,
      });
    }
    return answer.message;
  }

  async #call(name: string, text: string): Promise<ToolResult> {
    const tool = toolOf(name);
    if (tool === null) {
      return { text: "No such tool", isError: true, changed: false };
    }
    const index = this.#steps.length;
    const step: Step = {
      tool,
      target: targetOf(tool, text),
      status: "running",
    };
    this.#setStep(index, step);
    try {
      const result = await runTool(tool, text, this.#options.context);
      this.#setStep(index, {
        ...step,
        status: result.isError ? "failed" : "done",
      });
      this.#note(`${name} ${text} ${result.text}`, result);
      return result;
    } catch (error) {
      this.#setStep(index, { ...step, status: "failed" });
      throw error;
    }
  }

  async #check(): Promise<readonly CheckIssue[]> {
    const { issues = [] } = await this.#call("check", "{}");
    return issues;
  }

  #note(what: string, result: ToolResult): void {
    if (result.changed) {
      this.#changed = true;
      this.#issues = null;
      this.#results.clear();
    }
    if (result.issues !== undefined) this.#issues = result.issues;
    const times = (this.#results.get(what) ?? 0) + 1;
    this.#results.set(what, times);
    if (times >= MAX_SAME_RESULTS) throw new TurnError("going_in_circles");
  }

  #setStep(index: number, step: Step): void {
    this.#steps[index] = step;
    this.#report();
  }

  #report(): void {
    this.#options.onProgress({
      steps: [...this.#steps],
      inputTokens: this.#inputTokens,
      outputTokens: this.#outputTokens,
    });
  }
}
