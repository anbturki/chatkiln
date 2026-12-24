import { cp, mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { $, Glob } from "bun";

const ROOT = join(import.meta.dir, "..");
const MANIFESTS = [
  "package.json",
  "bun.lock",
  "client/package.json",
  "server/package.json",
  "web/package.json",
];
const STARTER_MANIFESTS = ["package.json", "package-lock.json"];
/** The image leaves these out: see image/Dockerfile. */
const NOT_SHIPPED = ["node_modules/sharp", "node_modules/@img"];
const NO_FILE = "No license file is published with this package.";
const RULE = `\n${"=".repeat(72)}\n\n`;

interface Manifest {
  readonly name?: string;
  readonly version?: string;
  readonly license?: string;
}

const scan = (pattern: string, folder: string) => [
  ...new Glob(pattern).scanSync({ cwd: folder, dot: true }),
];

async function licenseTextIn(folder: string): Promise<string | null> {
  const [file] = scan("{license,LICENSE,License,LICENCE,licence,OFL}*", folder);
  if (file === undefined) return null;
  const text = await Bun.file(join(folder, file)).text();
  return text.trim();
}

/** Some packages say it in their README alone. */
async function readmeLicenseIn(folder: string): Promise<string | null> {
  const [file] = scan("{README,readme,Readme}*", folder);
  if (file === undefined) return null;
  const text = await Bun.file(join(folder, file)).text();
  return /^#+ *licen[sc]e[\s\S]*/im.exec(text)?.[0].trim() ?? null;
}

const SOURCE_NOTES = {
  lightningcss: (version: string) =>
    `Mozilla Public License 2.0. The image has the unmodified binary from npm.
The source of this exact version is at
https://github.com/parcel-bundler/lightningcss/tree/v${version}
and https://github.com/parcel-bundler/lightningcss/archive/refs/tags/v${version}.tar.gz`,
  "caniuse-lite": (version: string) =>
    `Creative Commons Attribution 4.0 International. The data is from
https://caniuse.com by Alexis Deveria and contributors, packed as caniuse-lite
${version} by Ben Briggs: https://github.com/browserslist/caniuse-lite
It is unmodified.`,
} as const;

/** What the licenses of these ask to be said beside their text. */
async function sourceNotesIn(folder: string): Promise<string> {
  const notes: string[] = [];
  for (const [name, noteFor] of Object.entries(SOURCE_NOTES)) {
    const path = join(folder, "node_modules", name, "package.json");
    const { version = "" }: Manifest = await Bun.file(path).json();
    notes.push(`${name} ${version}\n\n${noteFor(version)}\n`);
  }
  const title = "Where to get the source, and who to credit";
  return `${title}\n\n${notes.join("\n")}${RULE}`;
}

/** Every package in the folder, and the ones a package carries inside itself. */
async function licensesIn(folder: string): Promise<string> {
  const paths = ["*", "@*/*"].flatMap((name) => [
    ...scan(`node_modules/${name}/package.json`, folder),
    ...scan(`node_modules/**/node_modules/${name}/package.json`, folder),
  ]);
  const texts = new Map<string, string>();
  for (const path of [...new Set(paths)].sort()) {
    const manifest: Manifest = await Bun.file(join(folder, path)).json();
    if (manifest.name === undefined || manifest.version === undefined) continue;
    const title = `${manifest.name} ${manifest.version} (${manifest.license})`;
    const home = join(folder, dirname(path));
    const text = (await licenseTextIn(home)) ?? (await readmeLicenseIn(home));
    texts.set(title, text ?? NO_FILE);
  }
  const compiled = scan("node_modules/next/dist/compiled/**/LICENSE*", folder);
  for (const path of compiled.sort()) {
    const name = path.replace("node_modules/next/dist/compiled/", "");
    const text = await Bun.file(join(folder, path)).text();
    texts.set(`${dirname(name)} (part of next)`, text.trim());
  }
  return [...texts].map(([title, text]) => `${title}\n\n${text}\n`).join(RULE);
}

async function copyTo(folder: string, from: string, paths: readonly string[]) {
  for (const path of paths) await cp(join(from, path), join(folder, path));
}

const folder = await mkdtemp(join(tmpdir(), "licenses-"));
try {
  const server = join(folder, "server-tree");
  await copyTo(server, ROOT, MANIFESTS);
  await $`bun install --frozen-lockfile --production --ignore-scripts --linker hoisted`
    .cwd(server)
    .quiet();
  await Bun.write(join(ROOT, "THIRD_PARTY_LICENSES"), await licensesIn(server));

  const starter = join(folder, "starter-tree");
  await copyTo(starter, join(ROOT, "starter"), STARTER_MANIFESTS);
  // The image runs Linux, whatever this runs on.
  await $`npm ci --ignore-scripts --no-audit --no-fund --os=linux --cpu=x64 --libc=glibc`
    .cwd(starter)
    .quiet();
  for (const path of NOT_SHIPPED) {
    await rm(join(starter, path), { recursive: true });
  }
  const notices = (await sourceNotesIn(starter)) + (await licensesIn(starter));
  await Bun.write(join(ROOT, "image/THIRD_PARTY_LICENSES"), notices);
} finally {
  await rm(folder, { recursive: true });
}
