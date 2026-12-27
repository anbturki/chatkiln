import { readFileSync } from "node:fs";

interface Manifest {
  readonly version: string;
}

const manifest: Manifest = JSON.parse(
  readFileSync(new URL("../../package.json", import.meta.url), "utf8"),
);

export const VERSION = manifest.version;
export const NAME = "chatkiln";
const TAG = VERSION.includes("-") ? "@next" : "";
export const COMMAND = `npx ${NAME}${TAG}`;
/** What the servers in the stack label the containers with that they make themselves. */
export const INSTALL_LABELS = ["boxhatch.install", "shipnook.install"] as const;
/** What an uninstall deletes. */
export const DATA = "all apps, chats and versions";
/** What a stop leaves, and what of value it deletes. */
export const KEPT_ON_STOP = "its data and the folder";
export const LOST_ON_STOP: string | null = null;
/** Kept as they are in the repository, below `stack/` in the package. */
export const STACK_FILES = [
  "compose.yaml",
  "compose.database.yaml",
  "deploy/models.sql",
  "deploy/app-database.sql",
  "examples/scripted-model.ts",
] as const;
