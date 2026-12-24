import { mkdir, readFile, rename, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { AppError } from "../errors.ts";

/** The source of each version, kept as it came and never unpacked here. */
export class Archives {
  readonly #folder: string;

  constructor(folder: string) {
    this.#folder = folder;
  }

  async write(app: string, version: number, archive: Uint8Array) {
    await mkdir(join(this.#folder, app), { recursive: true });
    const path = this.#pathOf(app, version);
    await writeFile(`${path}.part`, archive, { flush: true });
    await rename(`${path}.part`, path);
  }

  async read(app: string, version: number): Promise<Uint8Array<ArrayBuffer>> {
    try {
      return new Uint8Array(await readFile(this.#pathOf(app, version)));
    } catch (error) {
      throw new AppError("version_not_found", undefined, { cause: error });
    }
  }

  async delete(app: string, version: number): Promise<void> {
    await rm(this.#pathOf(app, version), { force: true });
  }

  async deleteAll(app: string): Promise<void> {
    await rm(join(this.#folder, app), { recursive: true, force: true });
  }

  #pathOf(app: string, version: number): string {
    return join(this.#folder, app, `${version}.tar.gz`);
  }
}
