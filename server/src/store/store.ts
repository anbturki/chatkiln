import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { DatabaseSync, type SQLInputValue } from "node:sqlite";
import type {
  Publish,
  PublishFailure,
  PublishStatus,
  Step,
  Turn,
  TurnFailure,
  TurnStatus,
} from "chatkiln";
import type { MigrationFile } from "../application/ports.ts";
import { AppError } from "../errors.ts";

const SCHEMA_VERSION = 1;
const SCHEMA = `
  CREATE TABLE apps (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    slug TEXT UNIQUE,
    workspace TEXT,
    url TEXT,
    published_version INTEGER,
    last_version INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  ) STRICT;
  CREATE INDEX apps_by_age ON apps (created_at DESC, id DESC);
  CREATE TABLE turns (
    app TEXT NOT NULL REFERENCES apps (id) ON DELETE CASCADE,
    number INTEGER NOT NULL,
    request TEXT NOT NULL,
    answer TEXT NOT NULL DEFAULT '',
    status TEXT NOT NULL,
    failure TEXT,
    steps TEXT NOT NULL DEFAULT '[]',
    version INTEGER,
    input_tokens INTEGER NOT NULL DEFAULT 0,
    output_tokens INTEGER NOT NULL DEFAULT 0,
    started_at TEXT NOT NULL,
    ended_at TEXT,
    PRIMARY KEY (app, number)
  ) STRICT;
  CREATE TABLE versions (
    app TEXT NOT NULL REFERENCES apps (id) ON DELETE CASCADE,
    number INTEGER NOT NULL,
    turn INTEGER,
    restored_from INTEGER,
    passed INTEGER NOT NULL,
    migrations TEXT NOT NULL,
    created_at TEXT NOT NULL,
    PRIMARY KEY (app, number)
  ) STRICT;
  CREATE TABLE publishes (
    id INTEGER PRIMARY KEY,
    app TEXT NOT NULL REFERENCES apps (id) ON DELETE CASCADE,
    version INTEGER NOT NULL,
    status TEXT NOT NULL,
    failure TEXT,
    log TEXT NOT NULL DEFAULT '',
    started_at TEXT NOT NULL,
    ended_at TEXT
  ) STRICT;
  CREATE INDEX publishes_by_app ON publishes (app, id);
  -- Stays when the app goes: its rows are still in the database, and no other app may see them.
  CREATE TABLE database_owners (
    database TEXT PRIMARY KEY,
    app TEXT NOT NULL UNIQUE
  ) STRICT;
  CREATE TABLE sessions (
    hash TEXT PRIMARY KEY,
    expires_at INTEGER NOT NULL
  ) STRICT;
  PRAGMA user_version = ${SCHEMA_VERSION};
`;

export interface AppRecord {
  readonly id: string;
  readonly name: string;
  readonly slug: string | null;
  readonly workspace: string | null;
  readonly url: string | null;
  readonly publishedVersion: number | null;
  readonly createdAt: string;
  readonly updatedAt: string;
}

export interface VersionRecord {
  readonly number: number;
  readonly turn: number | null;
  readonly restoredFrom: number | null;
  readonly passed: boolean;
  readonly migrations: readonly MigrationFile[];
  readonly createdAt: string;
}

export type NewVersion = Omit<VersionRecord, "number" | "createdAt">;

export type TurnChange = Partial<
  Pick<
    Turn,
    "answer" | "steps" | "version" | "inputTokens" | "outputTokens"
  > & { readonly status: TurnStatus; readonly failure: TurnFailure | null }
>;

interface AppRow {
  id: string;
  name: string;
  slug: string | null;
  workspace: string | null;
  url: string | null;
  published_version: number | null;
  created_at: string;
  updated_at: string;
}

interface TurnRow {
  number: number;
  request: string;
  answer: string;
  status: TurnStatus;
  failure: TurnFailure | null;
  steps: string;
  version: number | null;
  input_tokens: number;
  output_tokens: number;
  started_at: string;
  ended_at: string | null;
}

interface VersionRow {
  number: number;
  turn: number | null;
  restored_from: number | null;
  passed: number;
  migrations: string;
  created_at: string;
}

interface PublishRow {
  id: number;
  version: number;
  status: PublishStatus;
  failure: PublishFailure | null;
  log: string;
  started_at: string;
  ended_at: string | null;
}

const now = () => new Date().toISOString();

const appOf = (row: AppRow): AppRecord => ({
  id: row.id,
  name: row.name,
  slug: row.slug,
  workspace: row.workspace,
  url: row.url,
  publishedVersion: row.published_version,
  createdAt: row.created_at,
  updatedAt: row.updated_at,
});

const turnOf = (row: TurnRow): Turn => ({
  number: row.number,
  request: row.request,
  answer: row.answer,
  status: row.status,
  failure: row.failure,
  steps: JSON.parse(row.steps) as Step[],
  version: row.version,
  inputTokens: row.input_tokens,
  outputTokens: row.output_tokens,
  startedAt: row.started_at,
  endedAt: row.ended_at,
});

const versionOf = (row: VersionRow): VersionRecord => ({
  number: row.number,
  turn: row.turn,
  restoredFrom: row.restored_from,
  passed: row.passed === 1,
  migrations: JSON.parse(row.migrations) as MigrationFile[],
  createdAt: row.created_at,
});

const publishOf = (row: PublishRow): Publish => ({
  version: row.version,
  status: row.status,
  failure: row.failure,
  log: row.log,
  startedAt: row.started_at,
  endedAt: row.ended_at,
});

/** All the server remembers but the archives, in one SQLite file. */
export class Store {
  readonly #database: DatabaseSync;

  constructor(folder: string) {
    mkdirSync(folder, { recursive: true });
    this.#database = new DatabaseSync(join(folder, "chatkiln.db"));
    this.#database.exec(
      "PRAGMA journal_mode = WAL; PRAGMA synchronous = FULL; PRAGMA foreign_keys = ON;",
    );
    const version = this.#one<{ user_version: number }>("PRAGMA user_version");
    if (version?.user_version === 0) {
      this.#together(() => this.#database.exec(SCHEMA));
    } else if (version?.user_version !== SCHEMA_VERSION) {
      throw new Error("The data was written by another version of the server");
    }
  }

  close(): void {
    this.#database.close();
  }

  createApp(id: string, name: string): AppRecord {
    const at = now();
    this.#run(
      "INSERT INTO apps (id, name, created_at, updated_at) VALUES (?, ?, ?, ?)",
      id,
      name,
      at,
      at,
    );
    return this.app(id);
  }

  findApp(id: string): AppRecord | null {
    const row = this.#one<AppRow>("SELECT * FROM apps WHERE id = ?", id);
    return row === undefined ? null : appOf(row);
  }

  app(id: string): AppRecord {
    const found = this.findApp(id);
    if (found === null) throw new AppError("app_not_found");
    return found;
  }

  /** Newest first, after the app `before`. */
  apps(limit: number, before?: string): AppRecord[] {
    const last = before === undefined ? null : this.findApp(before);
    if (last === null) {
      const sql =
        "SELECT * FROM apps ORDER BY created_at DESC, id DESC LIMIT ?";
      return this.#all<AppRow>(sql, limit).map(appOf);
    }
    return this.#all<AppRow>(
      "SELECT * FROM apps WHERE (created_at, id) < (?, ?) ORDER BY created_at DESC, id DESC LIMIT ?",
      last.createdAt,
      last.id,
      limit,
    ).map(appOf);
  }

  deleteApp(id: string): void {
    this.#run("DELETE FROM apps WHERE id = ?", id);
  }

  setName(id: string, name: string): void {
    this.#run("UPDATE apps SET name = ? WHERE id = ?", name, id);
  }

  setWorkspace(id: string, workspace: string | null): void {
    this.#run("UPDATE apps SET workspace = ? WHERE id = ?", workspace, id);
  }

  setSlug(id: string, slug: string | null): void {
    this.#run("UPDATE apps SET slug = ? WHERE id = ?", slug, id);
  }

  setPublished(id: string, version: number | null, url: string | null): void {
    this.#run(
      "UPDATE apps SET published_version = ?, url = ? WHERE id = ?",
      version,
      url,
      id,
    );
  }

  workspacesInUse(): { app: string; workspace: string }[] {
    return this.#all(
      "SELECT id AS app, workspace FROM apps WHERE workspace IS NOT NULL",
    );
  }

  startTurn(app: string, request: string): Turn {
    return this.#together(() => {
      const last = this.#one<{ number: number }>(
        "SELECT number FROM turns WHERE app = ? ORDER BY number DESC LIMIT 1",
        app,
      );
      const number = (last?.number ?? 0) + 1;
      const at = now();
      this.#run(
        "INSERT INTO turns (app, number, request, status, started_at) VALUES (?, ?, ?, 'running', ?)",
        app,
        number,
        request,
        at,
      );
      this.#run("UPDATE apps SET updated_at = ? WHERE id = ?", at, app);
      return this.turn(app, number);
    });
  }

  turn(app: string, number: number): Turn {
    const sql = "SELECT * FROM turns WHERE app = ? AND number = ?";
    const row = this.#one<TurnRow>(sql, app, number);
    if (row === undefined) throw new AppError("not_found");
    return turnOf(row);
  }

  /** Oldest first. */
  turns(app: string): Turn[] {
    const sql = "SELECT * FROM turns WHERE app = ? ORDER BY number";
    return this.#all<TurnRow>(sql, app).map(turnOf);
  }

  changeTurn(app: string, number: number, change: TurnChange): Turn {
    const turn = { ...this.turn(app, number), ...change };
    const isOver = turn.status !== "running";
    this.#run(
      `UPDATE turns SET answer = ?, status = ?, failure = ?, steps = ?, version = ?,
         input_tokens = ?, output_tokens = ?, ended_at = ? WHERE app = ? AND number = ?`,
      turn.answer,
      turn.status,
      turn.failure,
      JSON.stringify(turn.steps),
      turn.version,
      turn.inputTokens,
      turn.outputTokens,
      isOver ? now() : null,
      app,
      number,
    );
    return this.turn(app, number);
  }

  /** For a start after the server stopped halfway. */
  endWhatWasRunning(): void {
    const at = now();
    this.#run(
      "UPDATE turns SET status = 'interrupted', ended_at = ? WHERE status = 'running'",
      at,
    );
    this.#run(
      "UPDATE publishes SET status = 'failed', failure = 'interrupted', ended_at = ? WHERE status = 'running'",
      at,
    );
  }

  /** `last_version` is on the app, so a number is never used twice. */
  nextVersion(app: string): number {
    const row = this.#one<{ last_version: number }>(
      "UPDATE apps SET last_version = last_version + 1 WHERE id = ? RETURNING last_version",
      app,
    );
    if (row === undefined) throw new AppError("app_not_found");
    return row.last_version;
  }

  addVersion(app: string, number: number, version: NewVersion): void {
    this.#run(
      "INSERT INTO versions (app, number, turn, restored_from, passed, migrations, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)",
      app,
      number,
      version.turn,
      version.restoredFrom,
      version.passed ? 1 : 0,
      JSON.stringify(version.migrations),
      now(),
    );
  }

  /** Newest first. */
  versions(app: string): VersionRecord[] {
    const sql = "SELECT * FROM versions WHERE app = ? ORDER BY number DESC";
    return this.#all<VersionRow>(sql, app).map(versionOf);
  }

  version(app: string, number: number): VersionRecord {
    const sql = "SELECT * FROM versions WHERE app = ? AND number = ?";
    const row = this.#one<VersionRow>(sql, app, number);
    if (row === undefined) throw new AppError("version_not_found");
    return versionOf(row);
  }

  newestVersion(app: string): VersionRecord | null {
    const sql =
      "SELECT * FROM versions WHERE app = ? ORDER BY number DESC LIMIT 1";
    const row = this.#one<VersionRow>(sql, app);
    return row === undefined ? null : versionOf(row);
  }

  deleteVersion(app: string, number: number): void {
    this.#run("DELETE FROM versions WHERE app = ? AND number = ?", app, number);
  }

  startPublish(app: string, version: number): number {
    const row = this.#one<{ id: number }>(
      "INSERT INTO publishes (app, version, status, started_at) VALUES (?, ?, 'running', ?) RETURNING id",
      app,
      version,
      now(),
    );
    return row?.id ?? 0;
  }

  endPublish(id: number, failure: PublishFailure | null, log: string): void {
    this.#run(
      "UPDATE publishes SET status = ?, failure = ?, log = ?, ended_at = ? WHERE id = ?",
      failure === null ? "done" : "failed",
      failure,
      log,
      now(),
      id,
    );
  }

  lastPublish(app: string): Publish | null {
    const sql =
      "SELECT * FROM publishes WHERE app = ? ORDER BY id DESC LIMIT 1";
    const row = this.#one<PublishRow>(sql, app);
    return row === undefined ? null : publishOf(row);
  }

  databaseOf(app: string): string | null {
    const sql = "SELECT database FROM database_owners WHERE app = ?";
    return this.#one<{ database: string }>(sql, app)?.database ?? null;
  }

  /** Gives the app the first of these databases no app ever had. */
  claimDatabase(app: string, names: readonly string[]): string | null {
    return this.#together(() => {
      const own = this.databaseOf(app);
      if (own !== null) return own;
      const sql = "SELECT 1 FROM database_owners WHERE database = ?";
      const free = names.find((name) => this.#one(sql, name) === undefined);
      if (free === undefined) return null;
      this.#run(
        "INSERT INTO database_owners (database, app) VALUES (?, ?)",
        free,
        app,
      );
      return free;
    });
  }

  addSession(hash: string, expiresAt: number): void {
    this.#run("DELETE FROM sessions WHERE expires_at < ?", Date.now());
    this.#run(
      "INSERT INTO sessions (hash, expires_at) VALUES (?, ?)",
      hash,
      expiresAt,
    );
  }

  hasSession(hash: string): boolean {
    const sql = "SELECT 1 FROM sessions WHERE hash = ? AND expires_at > ?";
    return this.#one(sql, hash, Date.now()) !== undefined;
  }

  deleteSession(hash: string): void {
    this.#run("DELETE FROM sessions WHERE hash = ?", hash);
  }

  #together<T>(work: () => T): T {
    this.#database.exec("BEGIN IMMEDIATE");
    try {
      const result = work();
      this.#database.exec("COMMIT");
      return result;
    } catch (error) {
      this.#database.exec("ROLLBACK");
      throw error;
    }
  }

  #run(sql: string, ...values: SQLInputValue[]): number {
    return Number(this.#database.prepare(sql).run(...values).changes);
  }

  #one<T>(sql: string, ...values: SQLInputValue[]): T | undefined {
    return this.#database.prepare(sql).get(...values) as T | undefined;
  }

  #all<T>(sql: string, ...values: SQLInputValue[]): T[] {
    return this.#database.prepare(sql).all(...values) as T[];
  }
}
