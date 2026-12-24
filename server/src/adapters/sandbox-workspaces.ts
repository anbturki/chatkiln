import { SandboxApiError, type SandboxClient } from "boxhatch";
import { z } from "zod";
import { isMigration, isMigrationName } from "../application/app-paths.ts";
import type {
  CheckIssue,
  PackedApp,
  WorkspacePreview,
  Workspaces,
} from "../application/ports.ts";
import {
  DAY_MS,
  HTTP_STATUS,
  MEBIBYTE,
  MIGRATIONS_FOLDER,
  PREVIEW_PORT,
  SECOND_MS,
  STARTER_IMAGE,
} from "../constants.ts";
import {
  archiveOf,
  filesIn,
  type SourceFiles,
  starterFilesIn,
} from "./source-archive.ts";

const APP = "/workspace/app";
const TOOLS = "/opt/chatkiln";
const PACKED = "/tmp/source.tar.gz";
const LIFETIME_SECONDS = DAY_MS / SECOND_MS;
const DISK_MB = 768;
const MAX_ARCHIVE_BYTES = 20 * MEBIBYTE;
const MAX_FILE_BYTES = MEBIBYTE;
const MAX_LISTED = 500;
const COMMAND_SECONDS = 60;
const READY_SECONDS = 180;
const CHECK_SECONDS = 180;
const MAX_OUTPUT = 400_000;

const checkResult = z.object({
  issues: z.array(z.object({ where: z.string(), message: z.string() })),
});

export interface SandboxWorkspacesOptions {
  readonly client: SandboxClient;
  readonly memoryMb: number;
  readonly idleSeconds: number;
  /** The starter app, for the files that a workspace may not change. */
  readonly starterFolder: string;
}

/** A process of the app can hold up a read without end, one byte at a time. */
async function within<T>(work: Promise<T>): Promise<T> {
  const late = Promise.withResolvers<never>();
  const timer = setTimeout(
    () => late.reject(new Error("The sandbox did not finish in time")),
    COMMAND_SECONDS * SECOND_MS,
  );
  try {
    return await Promise.race([work, late.promise]);
  } finally {
    clearTimeout(timer);
  }
}

const migrationsOf = (files: SourceFiles) =>
  [...files]
    .filter(([path]) => isMigration(path) && isMigrationName(path))
    .sort(([a], [b]) => (a < b ? -1 : 1))
    .map(([path, content]) => ({
      name: path.slice(MIGRATIONS_FOLDER.length),
      sql: new TextDecoder().decode(content),
    }));

const isMissing = (error: unknown) =>
  error instanceof SandboxApiError && error.status === HTTP_STATUS.notFound;

/** Workspaces as boxhatch sandboxes without any way out to a network. */
export class SandboxWorkspaces implements Workspaces {
  readonly #client: SandboxClient;
  readonly #options: SandboxWorkspacesOptions;

  constructor(options: SandboxWorkspacesOptions) {
    this.#client = options.client;
    this.#options = options;
  }

  async create(archive: Uint8Array<ArrayBuffer> | null): Promise<string> {
    const { memoryMb, idleSeconds } = this.#options;
    const { id } = await this.#client.create({
      image: STARTER_IMAGE,
      memoryMb,
      diskMb: DISK_MB,
      lifetimeSeconds: LIFETIME_SECONDS,
      idleSeconds,
      allowedHosts: [],
    });
    try {
      await this.#fill(id, archive);
      const { address } = await this.#client.preview(id, {
        port: PREVIEW_PORT,
      });
      await this.#client.start(id, {
        command: ["node", `${TOOLS}/dev.mjs`],
        cwd: APP,
        env: { PREVIEW_HOST: new URL(address).hostname },
      });
      return id;
    } catch (error) {
      await this.delete(id).catch(() => undefined);
      throw error;
    }
  }

  async isRunning(id: string): Promise<boolean> {
    try {
      await this.#client.get(id);
      return true;
    } catch (error) {
      if (isMissing(error)) return false;
      throw error;
    }
  }

  async delete(id: string): Promise<void> {
    try {
      await this.#client.remove(id);
    } catch (error) {
      if (!isMissing(error)) throw error;
    }
  }

  async preview(id: string): Promise<WorkspacePreview> {
    await this.#run(id, ["node", `${TOOLS}/ready.mjs`], APP, READY_SECONDS);
    const { url, address } = await this.#client.preview(id, {
      port: PREVIEW_PORT,
      expiresInSeconds: LIFETIME_SECONDS,
    });
    return { url, address };
  }

  async listFiles(id: string): Promise<readonly string[]> {
    const output = await this.#run(id, [
      "find",
      ".",
      "-type",
      "f",
      "-not",
      "-path",
      "*/.*/*",
      "-not",
      "-path",
      "./node_modules/*",
    ]);
    const paths = output
      .split("\n")
      .map((line) => line.slice(2))
      .filter((path) => path !== "" && !path.startsWith("."));
    return paths.sort().slice(0, MAX_LISTED);
  }

  async readFile(id: string, path: string): Promise<string | null> {
    try {
      const bytes = await within(
        this.#client.readFile(id, `${APP}/${path}`, {
          maxBytes: MAX_FILE_BYTES,
        }),
      );
      return new TextDecoder().decode(bytes);
    } catch (error) {
      if (isMissing(error)) return null;
      throw error;
    }
  }

  writeFile(id: string, path: string, text: string): Promise<void> {
    return within(this.#client.writeFile(id, `${APP}/${path}`, text));
  }

  async deleteFile(id: string, path: string): Promise<void> {
    try {
      await within(this.#client.deleteFile(id, `${APP}/${path}`));
    } catch (error) {
      if (!isMissing(error)) throw error;
    }
  }

  async search(id: string, words: string): Promise<string> {
    const found = await this.#client.run(
      id,
      {
        command: [
          "grep",
          "-rnIF",
          "--exclude-dir=.next",
          "--exclude-dir=node_modules",
          "-e",
          words,
          ".",
        ],
        cwd: APP,
        timeoutSeconds: COMMAND_SECONDS,
      },
      { maxOutput: MAX_OUTPUT },
    );
    return found.stdout;
  }

  async check(
    id: string,
    signal?: AbortSignal,
  ): Promise<readonly CheckIssue[]> {
    const { stdout } = await this.#client.run(
      id,
      {
        command: ["node", `${TOOLS}/check.mjs`],
        cwd: APP,
        timeoutSeconds: CHECK_SECONDS,
      },
      { signal, maxOutput: MAX_OUTPUT },
    );
    return checkResult.parse(JSON.parse(stdout)).issues;
  }

  async pack(id: string): Promise<PackedApp> {
    await this.#run(id, [
      "tar",
      "--exclude=./.next",
      "--exclude=./node_modules",
      "--exclude=./next-env.d.ts",
      "--exclude=./tsconfig.tsbuildinfo",
      "-czf",
      PACKED,
      ".",
    ]);
    const packed = await within(
      this.#client.readFile(id, PACKED, {
        maxBytes: MAX_ARCHIVE_BYTES,
      }),
    );
    await within(this.#client.deleteFile(id, PACKED));
    const files = await filesIn(packed);
    const kept = await starterFilesIn(this.#options.starterFolder);
    return {
      archive: await archiveOf(new Map([...files, ...kept])),
      migrations: migrationsOf(files),
    };
  }

  async #fill(id: string, archive: Uint8Array<ArrayBuffer> | null) {
    await this.#run(id, ["mkdir", "-p", APP], "/workspace");
    if (archive === null) {
      await this.#run(id, ["cp", "-R", "/opt/starter/.", "."]);
      return;
    }
    await within(this.#client.writeFile(id, PACKED, archive));
    await this.#run(id, ["tar", "-xzf", PACKED]);
    await within(this.#client.deleteFile(id, PACKED));
  }

  async #run(
    id: string,
    command: string[],
    cwd = APP,
    timeoutSeconds = COMMAND_SECONDS,
  ): Promise<string> {
    const { stdout, stderr, exitCode } = await this.#client.run(
      id,
      { command, cwd, timeoutSeconds },
      { maxOutput: MAX_OUTPUT },
    );
    if (exitCode === 0) return stdout;
    throw new Error(`${command[0]} ended with ${exitCode}: ${stderr}`);
  }
}
