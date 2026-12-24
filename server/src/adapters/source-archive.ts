import { readdir, readFile } from "node:fs/promises";
import { join, relative } from "node:path";
import { createGunzip, createGzip } from "node:zlib";
import { create, entries, WriteEntry } from "tar/core";
import {
  appPathOf,
  isFromStarter,
  isPlaceForFiles,
} from "../application/app-paths.ts";
import { MEBIBYTE } from "../constants.ts";

const MAX_BYTES = 64 * MEBIBYTE;
const MAX_ENTRIES = 5_000;
const FILE_MODE = 0o644;
/** The same files make the same archive. */
const MADE_AT = new Date(0);
const PLAIN_FILES = new Set(["File", "OldFile", "ContiguousFile"]);

export type SourceFiles = ReadonlyMap<string, Uint8Array>;

async function* chunksOf(archive: Uint8Array) {
  yield archive;
}

/** The files a person or the model may change. Code in the sandbox can put anything in its archive. */
export async function filesIn(
  archive: Uint8Array,
): Promise<Map<string, Uint8Array>> {
  const files = new Map<string, Uint8Array>();
  const unzipped = createGunzip();
  unzipped.end(archive);
  let bytes = 0;
  let count = 0;
  for await (const entry of entries(unzipped, { strict: true })) {
    bytes += entry.size;
    count += 1;
    if (bytes > MAX_BYTES || count > MAX_ENTRIES) {
      throw new RangeError("The app's files are too large or too many");
    }
    const chunks: Uint8Array[] = [];
    for await (const chunk of entry.body) chunks.push(chunk);
    const path = entry.path.replace(/^\.\//, "");
    const isKept =
      PLAIN_FILES.has(entry.type) &&
      appPathOf(path) === path &&
      isPlaceForFiles(path) &&
      !isFromStarter(path);
    if (isKept) files.set(path, Buffer.concat(chunks));
  }
  return files;
}

/** The starter's own files that nobody may change, as they are here. */
export async function starterFilesIn(folder: string): Promise<SourceFiles> {
  const found = await readdir(folder, { recursive: true, withFileTypes: true });
  const paths = found
    .filter((entry) => entry.isFile())
    .map((entry) => relative(folder, join(entry.parentPath, entry.name)))
    .filter(isFromStarter);
  const read = paths.map(
    async (path) => [path, await readFile(join(folder, path))] as const,
  );
  return new Map(await Promise.all(read));
}

async function* entriesOf(files: SourceFiles) {
  for (const [path, content] of files) {
    const about = {
      path,
      type: "File",
      mode: FILE_MODE,
      uid: 0,
      gid: 0,
      mtime: MADE_AT,
      size: content.length,
    } as const;
    yield new WriteEntry(about, chunksOf(content));
  }
}

/** A file with the name of a folder would make an archive that cannot be unpacked. */
function withoutFilesAsFolders(files: SourceFiles): SourceFiles {
  const folders = new Set<string>();
  for (const path of files.keys()) {
    for (let at = path.indexOf("/"); at > 0; at = path.indexOf("/", at + 1)) {
      folders.add(path.slice(0, at));
    }
  }
  return new Map([...files].filter(([path]) => !folders.has(path)));
}

export async function archiveOf(
  files: SourceFiles,
): Promise<Uint8Array<ArrayBuffer>> {
  const sorted = new Map(
    [...withoutFilesAsFolders(files)].sort(([a], [b]) => (a < b ? -1 : 1)),
  );
  const zipped = createGzip();
  const chunks: Buffer[] = [];
  const reading = (async () => {
    for await (const chunk of zipped) chunks.push(chunk);
  })();
  for await (const chunk of create({}, [entriesOf(sorted)])) {
    zipped.write(chunk);
  }
  zipped.end();
  await reading;
  return new Uint8Array(Buffer.concat(chunks));
}
