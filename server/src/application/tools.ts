import { AGENT_TOOLS, type AgentTool } from "chatkiln";
import { z } from "zod";
import { MIGRATIONS_FOLDER } from "../constants.ts";
import {
  appPathOf,
  isKeptFolder,
  isLocked,
  isMigration,
  isMigrationName,
  isPlaceForFiles,
} from "./app-paths.ts";
import type { CheckIssue, ToolDefinition, Workspaces } from "./ports.ts";
import { issuesText } from "./prompt.ts";

const MAX_FILE_CHARACTERS = 200_000;
const MAX_RESULT_CHARACTERS = 30_000;
export const MAX_NAME_LENGTH = 60;

const path = z.string().min(1).describe("Relative to the app");

const INPUTS = {
  list_files: z.object({}),
  read_file: z.object({ path }),
  write_file: z.object({ path, content: z.string().max(MAX_FILE_CHARACTERS) }),
  edit_file: z.object({
    path,
    find: z.string().min(1).describe("Text that is in the file exactly once"),
    replace: z.string().max(MAX_FILE_CHARACTERS),
  }),
  delete_file: z.object({ path }),
  search: z.object({
    words: z.string().min(1).max(200).describe("Exact text, not a pattern"),
  }),
  check: z.object({}),
  name_app: z.object({ name: z.string().trim().min(1).max(MAX_NAME_LENGTH) }),
} satisfies Record<AgentTool, z.ZodType>;

const DESCRIPTIONS: Record<AgentTool, string> = {
  list_files: "Lists the app's files.",
  read_file: "Reads a file.",
  write_file: "Makes a file or replaces all of it.",
  edit_file: "Replaces one piece of text in a file.",
  delete_file: "Deletes a file.",
  search: "Finds the lines that hold a text, in all files.",
  check: "Checks the types and opens every page. Lists what is wrong.",
  name_app: "Names the app, as shown to the person.",
};

export const TOOL_DEFINITIONS: readonly ToolDefinition[] = AGENT_TOOLS.map(
  (name) => ({
    name,
    description: DESCRIPTIONS[name],
    parameters: z.toJSONSchema(INPUTS[name]),
  }),
);

export interface ToolContext {
  readonly workspaces: Workspaces;
  readonly workspace: string;
  /** Migration files that are published, and so fixed. */
  readonly fixedMigrations: ReadonlySet<string>;
  readonly rename: (name: string) => void;
  readonly signal: AbortSignal;
}

export interface ToolResult {
  readonly text: string;
  readonly isError: boolean;
  /** Whether the app's files are other than before. */
  readonly changed: boolean;
  /** What a check found, when this was one. */
  readonly issues?: readonly CheckIssue[];
}

/** Said to the model, which can do better on the next call. */
class ToolRefusal extends Error {}

function pathToRead(given: string): string {
  const found = appPathOf(given);
  if (found === null)
    throw new ToolRefusal(`${given} is not a path in the app`);
  return found;
}

function pathToChange(given: string, { fixedMigrations }: ToolContext): string {
  const found = pathToRead(given);
  if (isLocked(found) || isKeptFolder(found))
    throw new ToolRefusal(`${found} cannot be changed`);
  if (!isPlaceForFiles(found)) {
    throw new ToolRefusal(
      `${found} cannot be at the top. Use a folder, such as app, components, lib or public`,
    );
  }
  if (fixedMigrations.has(found)) {
    throw new ToolRefusal(
      `${found} is published and fixed. Add a new migration file instead`,
    );
  }
  if (isMigration(found) && !isMigrationName(found)) {
    throw new ToolRefusal(
      `Name a migration like ${MIGRATIONS_FOLDER}0001_notes.sql`,
    );
  }
  return found;
}

function capped(text: string): string {
  if (text.length <= MAX_RESULT_CHARACTERS) return text;
  return `${text.slice(0, MAX_RESULT_CHARACTERS)}\n[cut: the rest is ${text.length - MAX_RESULT_CHARACTERS} characters]`;
}

const said = (text: string): ToolResult => ({
  text: capped(text),
  isError: false,
  changed: false,
});
const didChange = (text: string): ToolResult => ({
  text,
  isError: false,
  changed: true,
});

type Handlers = {
  readonly [Tool in AgentTool]: (
    input: z.output<(typeof INPUTS)[Tool]>,
    context: ToolContext,
  ) => Promise<ToolResult>;
};

async function readFile(given: string, context: ToolContext) {
  const { workspaces, workspace } = context;
  const file = pathToRead(given);
  const text = await workspaces.readFile(workspace, file);
  if (text === null) throw new ToolRefusal(`There is no ${file}`);
  return text;
}

const HANDLERS: Handlers = {
  list_files: async (_, { workspaces, workspace }) =>
    said((await workspaces.listFiles(workspace)).join("\n")),

  read_file: async (input, context) =>
    said(await readFile(input.path, context)),

  write_file: async (input, context) => {
    const file = pathToChange(input.path, context);
    await context.workspaces.writeFile(context.workspace, file, input.content);
    return didChange(`Wrote ${file}`);
  },

  edit_file: async (input, context) => {
    const file = pathToChange(input.path, context);
    const text = await readFile(file, context);
    const [before, after, ...more] = text.split(input.find);
    if (before === undefined || after === undefined) {
      throw new ToolRefusal(`${file} does not hold that text. Read it first`);
    }
    if (more.length > 0) {
      throw new ToolRefusal(
        `${file} holds that text ${more.length + 1} times. Give more of what is around it`,
      );
    }
    const changed = `${before}${input.replace}${after}`;
    await context.workspaces.writeFile(context.workspace, file, changed);
    return didChange(`Changed ${file}`);
  },

  delete_file: async (input, context) => {
    const file = pathToChange(input.path, context);
    await context.workspaces.deleteFile(context.workspace, file);
    return didChange(`Deleted ${file}`);
  },

  search: async ({ words }, { workspaces, workspace }) => {
    const found = await workspaces.search(workspace, words);
    return said(found === "" ? "Nothing found." : found);
  },

  check: async (_, { workspaces, workspace, signal }) => {
    const issues = await workspaces.check(workspace, signal);
    return { ...said(issuesText(issues)), issues };
  },

  name_app: async ({ name }, { rename }) => {
    rename(name);
    return said(`The app is called ${name}`);
  },
};

export const toolOf = (name: string): AgentTool | null =>
  AGENT_TOOLS.find((known) => known === name) ?? null;

function parsed(tool: AgentTool, text: string): unknown {
  try {
    return INPUTS[tool].parse(JSON.parse(text === "" ? "{}" : text));
  } catch (error) {
    const reason =
      error instanceof z.ZodError
        ? z.prettifyError(error)
        : "they are not whole. Write less in one call";
    throw new ToolRefusal(`The arguments are not valid: ${reason}`);
  }
}

/** What the person sees the step was about. */
export function targetOf(tool: AgentTool, text: string): string | null {
  try {
    const input = parsed(tool, text) as Partial<
      Record<"path" | "words" | "name", string>
    >;
    return input.path ?? input.words ?? input.name ?? null;
  } catch {
    return null;
  }
}

/** Refusals become the answer; what the workspace could not do is thrown on. */
export async function runTool(
  tool: AgentTool,
  text: string,
  context: ToolContext,
): Promise<ToolResult> {
  try {
    const handle = HANDLERS[tool] as (
      input: unknown,
      context: ToolContext,
    ) => Promise<ToolResult>;
    return await handle(parsed(tool, text), context);
  } catch (error) {
    if (!(error instanceof ToolRefusal)) throw error;
    return { text: error.message, isError: true, changed: false };
  }
}
