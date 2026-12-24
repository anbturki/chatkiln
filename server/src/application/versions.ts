import type { Archives } from "../store/archives.ts";
import type { Store } from "../store/store.ts";
import type { Workspaces } from "./ports.ts";

export interface VersionsOptions {
  readonly store: Store;
  readonly archives: Archives;
  readonly workspaces: Workspaces;
  readonly keep: number;
}

export class Versions {
  readonly #options: VersionsOptions;

  constructor(options: VersionsOptions) {
    this.#options = options;
  }

  async save(
    app: string,
    workspace: string,
    { turn, passed }: { readonly turn: number; readonly passed: boolean },
  ): Promise<number> {
    const { workspaces } = this.#options;
    const { archive, migrations } = await workspaces.pack(workspace);
    return this.#add(app, archive, {
      turn,
      restoredFrom: null,
      passed,
      migrations,
    });
  }

  async restore(app: string, number: number): Promise<number> {
    const { store, archives } = this.#options;
    const { passed, migrations } = store.version(app, number);
    const archive = await archives.read(app, number);
    return this.#add(app, archive, {
      turn: null,
      restoredFrom: number,
      passed,
      migrations,
    });
  }

  async #add(
    app: string,
    archive: Uint8Array,
    version: Parameters<Store["addVersion"]>[2],
  ): Promise<number> {
    const { store, archives, keep } = this.#options;
    const number = store.nextVersion(app);
    await archives.write(app, number, archive);
    store.addVersion(app, number, version);
    const { publishedVersion } = store.app(app);
    for (const old of store.versions(app).slice(keep)) {
      if (old.number === publishedVersion) continue;
      store.deleteVersion(app, old.number);
      await archives.delete(app, old.number);
    }
    return number;
  }
}
