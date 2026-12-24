import { EVENT, type Turn } from "chatkiln";
import { MIGRATIONS_FOLDER, MINUTE_MS, SECOND_MS } from "../constants.ts";
import { AppError } from "../errors.ts";
import type { Logger } from "../logger.ts";
import type { Store, TurnChange } from "../store/store.ts";
import { Agent, type AgentLimits } from "./agent.ts";
import type { Events } from "./events.ts";
import { type Model, TurnError, type Workspaces } from "./ports.ts";
import { historyOf, requestOf } from "./prompt.ts";
import type { Versions } from "./versions.ts";
import type { WorkspacePool } from "./workspace-pool.ts";

const TEXT_INTERVAL_MS = 100;
const STOP_MS = 30 * SECOND_MS;

export interface TurnsOptions {
  readonly store: Store;
  readonly model: Model;
  readonly workspaces: Workspaces;
  readonly pool: WorkspacePool;
  readonly versions: Versions;
  readonly events: Events;
  readonly limits: AgentLimits & { readonly maxMinutes: number };
  /** Tells the app's open pages that something other than the turn changed. */
  readonly announce: (app: string) => void;
  readonly logger: Logger;
}

interface RunningTurn {
  readonly stop: AbortController;
  readonly over: Promise<void>;
}

/** Lets a page keep up without an event for every few letters. */
function everySoOften(send: (text: string) => void) {
  let sentAt = 0;
  return (text: string) => {
    if (Date.now() - sentAt < TEXT_INTERVAL_MS) return;
    sentAt = Date.now();
    send(text);
  };
}

/** Runs what people ask for, one turn at a time for each app. */
export class Turns {
  readonly #options: TurnsOptions;
  readonly #running = new Map<string, RunningTurn>();

  constructor(options: TurnsOptions) {
    this.#options = options;
  }

  isRunning(app: string): boolean {
    return this.#running.has(app);
  }

  start(app: string, request: string): Turn {
    if (this.isRunning(app)) throw new AppError("turn_running");
    const { store, announce, logger } = this.#options;
    const earlier = store.turns(app);
    const turn = store.startTurn(app, request);
    const stop = new AbortController();
    const over = this.#run(app, turn, earlier, stop.signal)
      .catch((error) => {
        logger.error({ err: error, app }, "a turn could not be ended");
      })
      .finally(() => {
        this.#running.delete(app);
        if (store.findApp(app) !== null) announce(app);
      });
    this.#running.set(app, { stop, over });
    this.#options.events.send(app, { type: EVENT.turn, turn });
    announce(app);
    return turn;
  }

  /** Resolves once the turn has ended. Its files are kept, unless its workspace holds that up. */
  async stop(app: string): Promise<void> {
    const running = this.#running.get(app);
    if (running === undefined) return;
    running.stop.abort();
    const timer = setTimeout(() => void this.#options.pool.drop(app), STOP_MS);
    await running.over.finally(() => clearTimeout(timer));
  }

  async stopAll(): Promise<void> {
    await Promise.all([...this.#running.keys()].map((app) => this.stop(app)));
  }

  #change(app: string, turn: Turn, change: TurnChange): void {
    const changed = this.#options.store.changeTurn(app, turn.number, change);
    this.#options.events.send(app, { type: EVENT.turn, turn: changed });
  }

  async #run(
    app: string,
    turn: Turn,
    earlier: readonly Turn[],
    stop: AbortSignal,
  ): Promise<void> {
    const { limits, logger } = this.#options;
    const outOfTime = AbortSignal.timeout(limits.maxMinutes * MINUTE_MS);
    const signal = AbortSignal.any([stop, outOfTime]);
    try {
      const answer = await this.#work(app, turn, earlier, signal);
      this.#change(app, turn, { status: "done", answer });
    } catch (error) {
      if (stop.aborted) {
        this.#change(app, turn, { status: "stopped" });
        return;
      }
      logger.warn({ err: error, app, turn: turn.number }, "a turn failed");
      const failure = outOfTime.aborted ? "limit_reached" : failureOf(error);
      this.#change(app, turn, { status: "failed", failure });
    }
  }

  async #work(
    app: string,
    turn: Turn,
    earlier: readonly Turn[],
    signal: AbortSignal,
  ): Promise<string> {
    const { model, workspaces, pool, events, limits } = this.#options;
    const workspace = await pool.ensure(app);
    const files = await workspaces.listFiles(workspace);
    const agent = new Agent(
      {
        model,
        workspaces,
        limits,
        context: {
          workspaces,
          workspace,
          fixedMigrations: this.#fixedMigrations(app),
          rename: (name) => this.#rename(app, name),
          signal,
        },
        onText: everySoOften((text) =>
          events.send(app, { type: EVENT.text, turn: turn.number, text }),
        ),
        onProgress: (progress) => this.#change(app, turn, progress),
      },
      [...historyOf(earlier), requestOf(turn.request, files)],
    );
    try {
      return await agent.run();
    } finally {
      if (agent.changed) {
        await this.#save(app, turn, workspace, agent.passed);
      }
    }
  }

  #rename(app: string, name: string): void {
    this.#options.store.setName(app, name);
    this.#options.announce(app);
  }

  async #save(app: string, turn: Turn, workspace: string, passed: boolean) {
    const { versions, pool, logger } = this.#options;
    try {
      const version = await versions.save(app, workspace, {
        turn: turn.number,
        passed,
      });
      this.#change(app, turn, { version });
    } catch (error) {
      logger.error({ err: error, app }, "the files of a turn were not kept");
      await pool.drop(app);
      throw new TurnError("workspace_unavailable", { cause: error });
    }
  }

  #fixedMigrations(app: string): Set<string> {
    const { store } = this.#options;
    const { publishedVersion } = store.app(app);
    if (publishedVersion === null) return new Set();
    const { migrations } = store.version(app, publishedVersion);
    return new Set(migrations.map(({ name }) => `${MIGRATIONS_FOLDER}${name}`));
  }
}

function failureOf(error: unknown) {
  if (error instanceof TurnError) return error.failure;
  const isWorkspace =
    error instanceof AppError && error.code === "workspace_unavailable";
  return isWorkspace ? "workspace_unavailable" : "server_error";
}
