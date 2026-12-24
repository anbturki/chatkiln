import { randomBytes } from "node:crypto";
import {
  type App,
  type AppSummary,
  type AppWithTurns,
  EVENT,
  type Preview,
  type PublishInput,
  type Turn,
  type Version,
} from "chatkiln";
import { AppError } from "../errors.ts";
import type { Logger } from "../logger.ts";
import type { Archives } from "../store/archives.ts";
import type { AppRecord, Store, VersionRecord } from "../store/store.ts";
import type { Events } from "./events.ts";
import type { Publisher } from "./publisher.ts";
import { MAX_NAME_LENGTH } from "./tools.ts";
import type { Turns } from "./turns.ts";
import type { Versions } from "./versions.ts";
import type { WorkspacePool } from "./workspace-pool.ts";

const ID_BYTES = 12;

export interface BuilderOptions {
  readonly store: Store;
  readonly archives: Archives;
  readonly events: Events;
  readonly pool: WorkspacePool;
  readonly versions: Versions;
  readonly turns: Turns;
  readonly publisher: Publisher;
  readonly logger: Logger;
}

const showVersion = (version: VersionRecord): Version => ({
  number: version.number,
  turn: version.turn,
  restoredFrom: version.restoredFrom,
  passed: version.passed,
  migrations: version.migrations.map(({ name }) => name),
  createdAt: version.createdAt,
});

/** The first words of the request, until the agent finds a better name. */
function firstName(request: string): string {
  const line = request.trim().split("\n")[0] ?? "";
  if (line.length <= MAX_NAME_LENGTH) return line;
  return `${line.slice(0, MAX_NAME_LENGTH - 3).trimEnd()}...`;
}

/** Everything a person can do with their apps. */
export class Builder {
  readonly #options: BuilderOptions;
  /** Apps that are being deleted. */
  readonly #leaving = new Set<string>();

  constructor(options: BuilderOptions) {
    this.#options = options;
  }

  createApp(request: string): App {
    const { store, turns, logger } = this.#options;
    const id = randomBytes(ID_BYTES).toString("hex");
    store.createApp(id, firstName(request));
    turns.start(id, request);
    logger.info({ app: id }, "app made");
    return this.app(id);
  }

  summaryOf(record: AppRecord): AppSummary {
    return {
      id: record.id,
      name: record.name,
      url: record.url,
      publishedVersion: record.publishedVersion,
      isWorking: this.#options.turns.isRunning(record.id),
      createdAt: record.createdAt,
      updatedAt: record.updatedAt,
    };
  }

  apps(limit: number, before?: string): AppSummary[] {
    const records = this.#options.store.apps(limit, before);
    return records.map((record) => this.summaryOf(record));
  }

  app(id: string): App {
    const { store } = this.#options;
    return {
      ...this.summaryOf(store.app(id)),
      versions: store.versions(id).map(showVersion),
      lastPublish: store.lastPublish(id),
      database: store.databaseOf(id),
    };
  }

  appWithTurns(id: string): AppWithTurns {
    return { ...this.app(id), turns: this.#options.store.turns(id) };
  }

  rename(id: string, name: string): App {
    const { store } = this.#options;
    store.app(id);
    store.setName(id, name);
    this.announce(id);
    return this.app(id);
  }

  async deleteApp(id: string): Promise<void> {
    const { store, turns, publisher, pool, archives, events, logger } =
      this.#options;
    this.#requireApp(id);
    this.#leaving.add(id);
    try {
      await turns.stop(id);
      await publisher.unpublish(id);
      await pool.drop(id);
      store.deleteApp(id);
    } finally {
      this.#leaving.delete(id);
    }
    await archives.deleteAll(id);
    events.send(id, { type: EVENT.removed });
    logger.info({ app: id }, "app removed");
  }

  ask(id: string, request: string): Turn {
    this.#requireApp(id);
    return this.#options.turns.start(id, request);
  }

  async stop(id: string): Promise<void> {
    this.#requireApp(id);
    await this.#options.turns.stop(id);
  }

  async preview(id: string): Promise<Preview> {
    this.#requireApp(id);
    return this.#options.pool.preview(id);
  }

  source(id: string, version: number) {
    const { store, archives } = this.#options;
    store.version(id, version);
    return archives.read(id, version);
  }

  async restore(id: string, version: number): Promise<App> {
    const { turns, versions, pool } = this.#options;
    this.#requireApp(id);
    this.#options.store.version(id, version);
    if (turns.isRunning(id)) throw new AppError("turn_running");
    await versions.restore(id, version);
    await pool.drop(id);
    this.announce(id);
    return this.app(id);
  }

  reviewDatabase(id: string, version?: number) {
    this.#requireStill(id);
    return this.#options.publisher.reviewDatabase(id, version);
  }

  async publish(id: string, input: PublishInput): Promise<App> {
    this.#requireStill(id);
    await this.#options.publisher.start(id, input);
    return this.app(id);
  }

  async unpublish(id: string): Promise<void> {
    this.#requireApp(id);
    await this.#options.publisher.unpublish(id);
  }

  announce(id: string): void {
    this.#options.events.send(id, { type: EVENT.app, app: this.app(id) });
  }

  #requireApp(id: string): void {
    if (this.#leaving.has(id)) throw new AppError("app_not_found");
    this.#options.store.app(id);
  }

  #requireStill(id: string): void {
    const { turns, publisher } = this.#options;
    this.#requireApp(id);
    if (turns.isRunning(id)) throw new AppError("turn_running");
    if (publisher.isRunning(id)) throw new AppError("publish_running");
  }
}
