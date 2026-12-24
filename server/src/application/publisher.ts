import { createHash, randomInt } from "node:crypto";
import type {
  DatabaseApproval,
  DatabaseReview,
  PublishFailure,
  PublishInput,
} from "chatkiln";
import { AppError, naming } from "../errors.ts";
import type { Logger } from "../logger.ts";
import type { Archives } from "../store/archives.ts";
import type { Store, VersionRecord } from "../store/store.ts";
import type { AppDatabase, Hosting, MigrationFile, Proposal } from "./ports.ts";

const SLUG_LETTERS = "abcdefghjkmnpqrstuvwxyz23456789";
const SLUG_RANDOM = 6;
const SLUG_WORDS = 30;
const SLUG_TRIES = 5;

export interface PublisherOptions {
  readonly store: Store;
  readonly archives: Archives;
  readonly hosting: Hosting;
  readonly databases: ReadonlyMap<string, AppDatabase>;
  readonly announce: (app: string) => void;
  readonly logger: Logger;
}

interface ReviewedProposal {
  readonly database: string;
  readonly script: string;
  readonly proposal: Proposal;
}

function slugOf(name: string): string {
  const words = name
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[^a-z0-9]+/g, "-")
    .slice(0, SLUG_WORDS)
    .replace(/^-+|-+$/g, "");
  const random = Array.from(
    { length: SLUG_RANDOM },
    () => SLUG_LETTERS[randomInt(SLUG_LETTERS.length)],
  ).join("");
  return `${words || "app"}-${random}`;
}

/** Says in the database itself which file each change came from. */
const MARK = "-- chatkiln ";

function markOf({ name, sql }: MigrationFile): string {
  const hash = createHash("sha256").update(sql).digest("hex");
  return `${MARK}${name} ${hash}`;
}

const nameIn = (mark: string) => mark.slice(MARK.length).split(" ")[0] ?? "";

function marksIn(sqls: readonly string[]): string[] {
  return sqls
    .flatMap((sql) => sql.split("\n"))
    .filter((line) => line.startsWith(MARK));
}

/** The files the database does not have yet. */
function pendingOf(
  files: readonly MigrationFile[],
  applied: readonly string[],
): MigrationFile[] {
  if (files.some(({ sql }) => sql.includes(MARK))) {
    throw new AppError("migration_changed");
  }
  const marks = new Set(marksIn(applied));
  const names = new Set([...marks].map(nameIn));
  const isWhole = [...names].every((name) =>
    files.some((file) => file.name === name),
  );
  const pending = files.filter((file) => !marks.has(markOf(file)));
  const wasEdited = pending.some(({ name }) => names.has(name));
  if (!isWhole || wasEdited) throw new AppError("migration_changed");
  return pending;
}

const scriptOf = (files: readonly MigrationFile[]) =>
  files.map((file) => `${markOf(file)}\n${file.sql.trim()}\n`).join("\n");

/** Puts versions online. Only a person's request gets here: the agent has no tool for it. */
export class Publisher {
  readonly #options: PublisherOptions;
  readonly #running = new Set<string>();
  /** The proposal a person looked at last, by app. */
  readonly #reviewed = new Map<string, ReviewedProposal>();

  constructor(options: PublisherOptions) {
    this.#options = options;
  }

  isRunning(app: string): boolean {
    return this.#running.has(app);
  }

  async reviewDatabase(app: string, number?: number): Promise<DatabaseReview> {
    const version = this.#versionOf(app, number);
    const { name, database } = this.#databaseFor(app);
    return naming("database_unavailable", async () => {
      const applied = await database.appliedSql();
      const pending = pendingOf(version.migrations, applied);
      await this.#forget(app);
      if (pending.length === 0) return { database: name, proposal: null };
      const title = `Version ${version.number}`;
      const script = scriptOf(pending);
      const proposal = await database.propose(title, script);
      this.#reviewed.set(app, { database: name, script, proposal });
      return {
        database: name,
        proposal: {
          ...proposal,
          migrations: pending.map((file) => file.name),
        },
      };
    });
  }

  /** Answers once the work has begun. */
  async start(app: string, input: PublishInput): Promise<void> {
    if (this.isRunning(app)) throw new AppError("publish_running");
    const version = this.#versionOf(app, input.version);
    this.#running.add(app);
    try {
      const approved = await this.#approvedFor(app, version, input.approval);
      const slug = await this.#slugFor(app);
      const { store, announce } = this.#options;
      const id = store.startPublish(app, version.number);
      void this.#publish(app, version, slug, approved)
        .catch((error): Outcome => {
          this.#options.logger.error({ err: error, app }, "publishing failed");
          return { failure: "hosting_unavailable", log: "" };
        })
        .then(({ failure, log }) => {
          this.#running.delete(app);
          if (store.findApp(app) === null) return;
          store.endPublish(id, failure, log);
          announce(app);
        });
      announce(app);
    } catch (error) {
      this.#running.delete(app);
      throw error;
    }
  }

  async unpublish(app: string): Promise<void> {
    if (this.isRunning(app)) throw new AppError("publish_running");
    const { store, hosting, announce } = this.#options;
    const { slug } = store.app(app);
    if (slug === null) return;
    await naming("hosting_unavailable", () => hosting.remove(slug));
    store.setPublished(app, null, null);
    store.setSlug(app, null);
    announce(app);
  }

  async #publish(
    app: string,
    version: VersionRecord,
    slug: string,
    approved: ReviewedProposal | null,
  ): Promise<Outcome> {
    const { store, archives, hosting, logger } = this.#options;
    const archive = await archives.read(app, version.number);
    const values: Record<string, string> = {};
    const services: string[] = [];
    if (version.migrations.length > 0) {
      const { database } = this.#databaseFor(app);
      if (approved !== null && !(await this.#apply(app, approved))) {
        return { failure: "database_change_failed", log: "" };
      }
      const { hostname, port } = new URL(database.appUrl);
      values.DATABASE_URL = database.appUrl;
      services.push(`${hostname}:${port || "5432"}`);
    }
    const { result, url, log } = await hosting.publish({
      slug,
      archive,
      values,
      services,
    });
    logger.info({ app, version: version.number, result }, "published");
    if (result !== "ready") return { failure: result, log };
    if (store.findApp(app) === null) await hosting.remove(slug);
    else store.setPublished(app, version.number, url);
    return { failure: null, log: "" };
  }

  #versionOf(app: string, number?: number): VersionRecord {
    const { store } = this.#options;
    store.app(app);
    if (number !== undefined) return store.version(app, number);
    const newest = store.newestVersion(app);
    if (newest === null) throw new AppError("nothing_to_publish");
    return newest;
  }

  #databaseFor(app: string) {
    const { store, databases } = this.#options;
    const name = store.claimDatabase(app, [...databases.keys()]);
    const database = name === null ? undefined : databases.get(name);
    if (name === null || database === undefined) {
      throw new AppError("database_required");
    }
    return { name, database };
  }

  /**
   * The reviewed change that this publish runs, or `null` when the database has
   * everything. It is taken here: a later review cannot put another in its place.
   */
  async #approvedFor(
    app: string,
    version: VersionRecord,
    approval?: DatabaseApproval,
  ): Promise<ReviewedProposal | null> {
    if (version.migrations.length === 0) return null;
    const { database } = this.#databaseFor(app);
    const applied = await naming("database_unavailable", () =>
      database.appliedSql(),
    );
    const pending = pendingOf(version.migrations, applied);
    if (pending.length === 0) return null;
    if (approval === undefined) throw new AppError("review_required");
    const reviewed = this.#reviewed.get(app);
    const isApproved =
      reviewed?.proposal.id === approval.proposal &&
      reviewed.proposal.checksum === approval.checksum &&
      reviewed.proposal.error === null &&
      reviewed.script === scriptOf(pending);
    if (!isApproved) throw new AppError("review_outdated");
    this.#reviewed.delete(app);
    return reviewed;
  }

  async #apply(app: string, reviewed: ReviewedProposal): Promise<boolean> {
    const { databases, logger } = this.#options;
    const { id, checksum } = reviewed.proposal;
    try {
      await databases.get(reviewed.database)?.apply(id, checksum);
      return databases.has(reviewed.database);
    } catch (error) {
      logger.warn({ err: error, app }, "a migration failed");
      return false;
    }
  }

  async #forget(app: string): Promise<void> {
    const reviewed = this.#reviewed.get(app);
    if (reviewed === undefined) return;
    this.#reviewed.delete(app);
    const database = this.#options.databases.get(reviewed.database);
    await database?.discard(reviewed.proposal.id).catch((error) => {
      this.#options.logger.info({ err: error }, "a proposal was left open");
    });
  }

  /** A new name each time none is held, never one that another program has. */
  async #slugFor(app: string): Promise<string> {
    const { store, hosting } = this.#options;
    const { slug, name } = store.app(app);
    if (slug !== null) return slug;
    for (let attempt = 0; attempt < SLUG_TRIES; attempt += 1) {
      const made = slugOf(name);
      const isOurs = await naming("hosting_unavailable", () =>
        hosting.claim(made),
      );
      if (!isOurs) continue;
      store.setSlug(app, made);
      return made;
    }
    throw new AppError("hosting_unavailable");
  }
}

interface Outcome {
  readonly failure: PublishFailure | null;
  readonly log: string;
}
