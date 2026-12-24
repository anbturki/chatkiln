import "server-only";
import { createHash } from "node:crypto";
import { mkdir, readdir, readFile, rm } from "node:fs/promises";
import path from "node:path";
import { connection } from "next/server";
import type { Pool } from "pg";

type Row = Record<string, unknown>;
type Run = (sql: string, params: unknown[]) => Promise<Row[]>;

interface Preview {
  run: Run;
  close: () => Promise<void>;
  migrations: string;
}

const MIGRATIONS = path.join(process.cwd(), "db", "migrations");
const PREVIEW_DATA = process.env.PREVIEW_DATA_FOLDER ?? "/tmp/preview-database";

const kept = globalThis as typeof globalThis & {
  appPool?: Promise<Pool>;
  previewDatabase?: Promise<Preview>;
};

async function migrationTexts(): Promise<string[]> {
  const names = await readdir(MIGRATIONS).catch(() => []);
  const files = names.filter((name) => name.endsWith(".sql")).sort();
  return Promise.all(
    files.map((name) => readFile(path.join(MIGRATIONS, name), "utf8")),
  );
}

function fingerprintOf(texts: string[]): string {
  return createHash("sha256").update(JSON.stringify(texts)).digest("hex");
}

/** An empty database inside the preview, made again whenever a migration changes. */
async function openPreview(texts: string[]): Promise<Preview> {
  const { PGlite } = await import("@electric-sql/pglite");
  await rm(PREVIEW_DATA, { recursive: true, force: true });
  await mkdir(PREVIEW_DATA, { recursive: true });
  const database = await PGlite.create(PREVIEW_DATA);
  try {
    for (const text of texts) await database.exec(text);
  } catch (error) {
    await database.close();
    throw error;
  }
  return {
    run: async (sql, params) => (await database.query<Row>(sql, params)).rows,
    close: () => database.close(),
    migrations: fingerprintOf(texts),
  };
}

async function currentPreview(before?: Promise<Preview>): Promise<Preview> {
  const open = await before?.catch(() => undefined);
  const texts = await migrationTexts();
  if (open?.migrations === fingerprintOf(texts)) return open;
  await open?.close();
  return openPreview(texts);
}

/** Each call waits for the one before, so that two never open the database at once. */
async function previewRun(): Promise<Run> {
  kept.previewDatabase = currentPreview(kept.previewDatabase);
  return (await kept.previewDatabase).run;
}

async function openPool(connectionString: string): Promise<Pool> {
  const { Pool } = await import("pg");
  return new Pool({ connectionString, max: 5 });
}

async function publishedRun(connectionString: string): Promise<Run> {
  kept.appPool ??= openPool(connectionString);
  const pool = await kept.appPool;
  return async (sql, params) => (await pool.query<Row>(sql, params)).rows;
}

/** Runs one SQL statement. Always pass values as `params`, as `$1`, `$2`, never inside `sql`. */
export async function query<T extends Row = Row>(
  sql: string,
  params: unknown[] = [],
): Promise<T[]> {
  await connection();
  const url = process.env.DATABASE_URL;
  if (!url && process.env.NODE_ENV === "production") {
    throw new Error("DATABASE_URL is not set");
  }
  const run = url ? await publishedRun(url) : await previewRun();
  return (await run(sql, params)) as T[];
}
