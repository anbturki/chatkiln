import { AppError, naming } from "../errors.ts";
import type { Logger } from "../logger.ts";
import type { Archives } from "../store/archives.ts";
import type { Store } from "../store/store.ts";
import { Locks } from "./locks.ts";
import type { WorkspacePreview, Workspaces } from "./ports.ts";

export interface WorkspacePoolOptions {
  readonly workspaces: Workspaces;
  readonly store: Store;
  readonly archives: Archives;
  readonly maxWorkspaces: number;
  /** An app whose workspace must stay. */
  readonly isBusy: (app: string) => boolean;
  readonly logger: Logger;
}

const ALL = "all";

/** Gives each app at most one workspace, made anew from its newest version when it is gone. */
export class WorkspacePool {
  readonly #options: WorkspacePoolOptions;
  readonly #locks = new Locks();
  readonly #usedAt = new Map<string, number>();

  constructor(options: WorkspacePoolOptions) {
    this.#options = options;
  }

  ensure(app: string): Promise<string> {
    this.#usedAt.set(app, Date.now());
    return this.#locks.run(app, () =>
      naming("workspace_unavailable", () => this.#running(app)),
    );
  }

  async preview(app: string): Promise<WorkspacePreview> {
    const workspace = await this.ensure(app);
    return naming("workspace_unavailable", () =>
      this.#options.workspaces.preview(workspace),
    );
  }

  /** The next use starts from the newest version. */
  drop(app: string): Promise<void> {
    return this.#locks.run(app, () => this.#delete(app));
  }

  async #running(app: string): Promise<string> {
    const { store, workspaces, archives, logger } = this.#options;
    const { workspace } = store.app(app);
    if (workspace !== null && (await workspaces.isRunning(workspace))) {
      return workspace;
    }
    const version = store.newestVersion(app);
    const archive =
      version === null ? null : await archives.read(app, version.number);
    // One at a time, so two apps never count the same free place.
    return this.#locks.run(ALL, async () => {
      await this.#makeRoom(app);
      const made = await workspaces.create(archive);
      if (store.findApp(app) === null) {
        await workspaces.delete(made);
        throw new AppError("app_not_found");
      }
      store.setWorkspace(app, made);
      logger.info({ app, workspace: made }, "workspace started");
      return made;
    });
  }

  async #makeRoom(app: string): Promise<void> {
    const { store, maxWorkspaces, isBusy } = this.#options;
    const others = store
      .workspacesInUse()
      .filter((used) => used.app !== app)
      .sort((a, b) => this.#ageOf(a.app) - this.#ageOf(b.app));
    const tooMany = others.length - maxWorkspaces + 1;
    const idle = others.filter((used) => !isBusy(used.app));
    for (const used of idle.slice(0, Math.max(0, tooMany))) {
      await this.#delete(used.app);
    }
  }

  #ageOf(app: string): number {
    return this.#usedAt.get(app) ?? 0;
  }

  async #delete(app: string): Promise<void> {
    const { store, workspaces, logger } = this.#options;
    const workspace = store.findApp(app)?.workspace ?? null;
    if (workspace === null) return;
    store.setWorkspace(app, null);
    await workspaces.delete(workspace).catch((error) => {
      logger.warn({ err: error, app }, "a workspace was left to expire");
    });
  }
}
