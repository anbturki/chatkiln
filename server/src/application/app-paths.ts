import { MIGRATIONS_FOLDER } from "../constants.ts";

const MAX_LENGTH = 200;
/** Letters, digits and what Next.js route folders use: `[id]`, `(group)`, `@slot`. */
const SEGMENT = /^[\w@()[\]-][\w@()[\].-]*$/;
const OUTSIDE_THE_SOURCE = new Set(["node_modules"]);

/** Any ending: `next.config.js` would win over the `next.config.ts` that is there, and `lib/db.tsx` over `lib/db.ts`. */
const LOCKED =
  /^(?:NOTICE|package(?:-lock)?\.json|components\.json|next-env\.d\.ts|(?:next|babel|postcss|tailwind)\.config\..*|[tj]sconfig\..*|app\/shadcn\.css|lib\/(?:db|utils)(?:[./].*)?|components\/ui(?:\/.*)?)$/i;
/** What may stand beside the folders. Tools run or obey many other names, such as `binding.gyp` or `npm-shrinkwrap.json`. */
const AT_THE_TOP = new Set([
  "README.md",
  "instrumentation-client.ts",
  "instrumentation.ts",
  "proxy.ts",
]);
const IN_A_FOLDER = /^[\w-]+\//;
/** Folders that hold locked files or published migrations. */
const KEPT_FOLDERS = new Set([
  "app",
  "components",
  "lib",
  "db",
  "db/migrations",
]);
const STARTER_DOTFILE = ".gitignore";

const MIGRATION = /^\d{4}_[a-z0-9_]{1,60}\.sql$/;

/** The path as it is kept, or `null` when it does not name a file of the app. */
export function appPathOf(given: string): string | null {
  const path = given.replace(/^\.?\//, "");
  if (path.length > MAX_LENGTH) return null;
  const segments = path.split("/");
  const isFine = segments.every(
    (segment) =>
      SEGMENT.test(segment) && !OUTSIDE_THE_SOURCE.has(segment.toLowerCase()),
  );
  return isFine ? path : null;
}

export const isLocked = (path: string) => LOCKED.test(path);

/** Whether a file of the app itself may be here, and not only one of the starter. */
export const isPlaceForFiles = (path: string) =>
  IN_A_FOLDER.test(path) || AT_THE_TOP.has(path);

export const isKeptFolder = (path: string) => KEPT_FOLDERS.has(path);

/** Always taken from the starter app, whatever a workspace holds. */
export const isFromStarter = (path: string) =>
  isLocked(path) || path === STARTER_DOTFILE;

export const isMigration = (path: string) => path.startsWith(MIGRATIONS_FOLDER);

export const isMigrationName = (path: string) =>
  MIGRATION.test(path.slice(MIGRATIONS_FOLDER.length));
