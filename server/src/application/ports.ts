import type { AgentTool, TurnFailure } from "chatkiln";

export interface CheckIssue {
  /** A file or a page address. */
  readonly where: string;
  readonly message: string;
}

export interface WorkspacePreview {
  readonly url: string;
  readonly address: string;
}

export interface PackedApp {
  /** A gzipped tar: the app's own files, and the starter's for those that are locked. */
  readonly archive: Uint8Array<ArrayBuffer>;
  /** The database changes in that same archive. */
  readonly migrations: readonly MigrationFile[];
}

/** Where an app is made and shown: a sandbox that holds its files and runs its preview. */
export interface Workspaces {
  /** Starts from the starter app, or from an archive `pack` made. */
  create(archive: Uint8Array<ArrayBuffer> | null): Promise<string>;
  isRunning(id: string): Promise<boolean>;
  delete(id: string): Promise<void>;
  preview(id: string): Promise<WorkspacePreview>;
  listFiles(id: string): Promise<readonly string[]>;
  /** `null` when there is no such file. */
  readFile(id: string, path: string): Promise<string | null>;
  writeFile(id: string, path: string, text: string): Promise<void>;
  deleteFile(id: string, path: string): Promise<void>;
  search(id: string, words: string): Promise<string>;
  /** Checks the types and opens the pages. */
  check(id: string, signal?: AbortSignal): Promise<readonly CheckIssue[]>;
  pack(id: string): Promise<PackedApp>;
}

export interface ToolCall {
  readonly id: string;
  readonly name: string;
  /** JSON text, as the model wrote it. */
  readonly arguments: string;
}

export interface ToolDefinition {
  readonly name: AgentTool;
  readonly description: string;
  readonly parameters: Readonly<Record<string, unknown>>;
}

export type Message =
  | { readonly role: "user"; readonly text: string }
  | { readonly role: "tool"; readonly callId: string; readonly text: string }
  | {
      readonly role: "assistant";
      readonly text: string;
      readonly toolCalls: readonly ToolCall[];
      /** What the provider wants back unchanged. */
      readonly blocks?: unknown;
    };

export interface ModelRequest {
  readonly system: string;
  readonly messages: readonly Message[];
  readonly tools: readonly ToolDefinition[];
  /** Gets all the text written so far. */
  readonly onText: (text: string) => void;
  readonly signal: AbortSignal;
}

export interface ModelAnswer {
  readonly message: Extract<Message, { role: "assistant" }>;
  readonly inputTokens: number;
  readonly outputTokens: number;
}

export interface Model {
  answer(request: ModelRequest): Promise<ModelAnswer>;
}

/** A failure that ends a turn and that the person is told about. */
export class TurnError extends Error {
  readonly failure: TurnFailure;

  constructor(failure: TurnFailure, options?: ErrorOptions) {
    super(failure, options);
    this.name = "TurnError";
    this.failure = failure;
  }
}

export const HOSTING_RESULTS = [
  "ready",
  "build_failed",
  "did_not_start",
  "hosting_unavailable",
] as const;
export type HostingResult = (typeof HOSTING_RESULTS)[number];

export interface HostingInput {
  /** The app's name on the deployment server. */
  readonly slug: string;
  readonly archive: Uint8Array<ArrayBuffer>;
  /** Values the running app gets. */
  readonly values: Readonly<Record<string, string>>;
  /** `host:port` of the private services it may reach. */
  readonly services: readonly string[];
}

export interface Hosting {
  /** `false` when the name is in use. */
  claim(slug: string): Promise<boolean>;
  publish(input: HostingInput): Promise<{
    readonly result: HostingResult;
    readonly url: string;
    readonly log: string;
  }>;
  remove(slug: string): Promise<void>;
}

export interface MigrationFile {
  readonly name: string;
  readonly sql: string;
}

export interface Proposal {
  readonly id: string;
  readonly checksum: string;
  readonly sql: string;
  readonly changes: readonly string[];
  readonly warnings: readonly string[];
  readonly error: string | null;
}

export interface AppDatabase {
  /** What the published app connects with. */
  readonly appUrl: string;
  /** The SQL of every migration that ran, oldest first. */
  appliedSql(): Promise<readonly string[]>;
  propose(name: string, sql: string): Promise<Proposal>;
  /** Runs a proposal that still has this checksum, and waits for it. */
  apply(id: string, checksum: string): Promise<void>;
  discard(id: string): Promise<void>;
}
