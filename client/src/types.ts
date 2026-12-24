import type {
  AgentTool,
  EVENT,
  PublishFailure,
  PublishStatus,
  StepStatus,
  TurnFailure,
  TurnStatus,
} from "./closed-sets.ts";

export interface Step {
  readonly tool: AgentTool;
  /** The file or the words it was about. */
  readonly target: string | null;
  readonly status: StepStatus;
}

export interface Turn {
  /** Counts up within the app. */
  readonly number: number;
  readonly request: string;
  /** Plain text written by the model. Show it as text only. */
  readonly answer: string;
  readonly status: TurnStatus;
  readonly failure: TurnFailure | null;
  readonly steps: readonly Step[];
  /** The version it left behind, or `null` when no file changed. */
  readonly version: number | null;
  readonly inputTokens: number;
  readonly outputTokens: number;
  readonly startedAt: string;
  readonly endedAt: string | null;
}

export interface Version {
  readonly number: number;
  /** The turn that made it, or `null` for one that was put back. */
  readonly turn: number | null;
  readonly restoredFrom: number | null;
  /** Whether its last check found nothing wrong. */
  readonly passed: boolean;
  /** The names of its database migrations. */
  readonly migrations: readonly string[];
  readonly createdAt: string;
}

export interface Publish {
  readonly version: number;
  readonly status: PublishStatus;
  readonly failure: PublishFailure | null;
  /** The end of the build's output when it failed. */
  readonly log: string;
  readonly startedAt: string;
  readonly endedAt: string | null;
}

export interface AppSummary {
  readonly id: string;
  readonly name: string;
  /** Its public address, or `null` when it is not published. */
  readonly url: string | null;
  readonly publishedVersion: number | null;
  readonly isWorking: boolean;
  readonly createdAt: string;
  readonly updatedAt: string;
}

export interface App extends AppSummary {
  /** Newest first. */
  readonly versions: readonly Version[];
  readonly lastPublish: Publish | null;
  /** The name of the database it was given, once it has one. */
  readonly database: string | null;
}

export interface AppWithTurns extends App {
  /** Oldest first. */
  readonly turns: readonly Turn[];
}

export interface Preview {
  /** Opens the preview in a browser. Anyone who has it can. */
  readonly url: string;
  /** Changes only when the preview runs somewhere else. */
  readonly address: string;
}

export interface DatabaseReview {
  readonly database: string;
  /** `null` when the database has every migration already. */
  readonly proposal: DatabaseProposal | null;
}

export interface DatabaseProposal {
  readonly id: string;
  readonly checksum: string;
  readonly migrations: readonly string[];
  readonly sql: string;
  /** What a trial run on an empty copy of the schema changed. */
  readonly changes: readonly string[];
  /** What could lose rows or change access. */
  readonly warnings: readonly string[];
  /** Why the trial run failed, or `null`. */
  readonly error: string | null;
}

export interface DatabaseApproval {
  readonly proposal: string;
  /** The checksum that was reviewed: only that text is run. */
  readonly checksum: string;
}

export interface PublishInput {
  /** The newest version when left out. */
  readonly version?: number;
  /** Needed when the version has migrations its database does not. */
  readonly approval?: DatabaseApproval;
}

export interface Page<T> {
  readonly data: readonly T[];
  /** `null` on the last page. */
  readonly nextCursor: string | null;
}

export interface PageOptions {
  readonly limit?: number;
  readonly cursor?: string;
}

export interface ServerInfo {
  readonly model: string;
  /** Whether a fixed script stands in for the model. */
  readonly isScripted: boolean;
  readonly hasDatabases: boolean;
}

export type AppEvent =
  | { readonly type: typeof EVENT.app; readonly app: App }
  | { readonly type: typeof EVENT.turn; readonly turn: Turn }
  | {
      readonly type: typeof EVENT.text;
      readonly turn: number;
      readonly text: string;
    }
  | { readonly type: typeof EVENT.removed };
