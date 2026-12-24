import { readFileSync } from "node:fs";
import { z } from "zod";
import { DEFAULT_OUTPUT_TOKENS } from "./constants.ts";
import { LOG_LEVELS } from "./logger.ts";

const SECRET_MIN_LENGTH = 32;
const PASSWORD_MIN_LENGTH = 12;
const MAX_PORT = 65_535;

function whole(fallback: number, minimum: number, maximum: number) {
  return z.coerce.number().int().min(minimum).max(maximum).default(fallback);
}

const address = z.url({ protocol: /^https?$/ });

/** An address with a host and no path. */
const origin = address
  .refine((text) => {
    const { pathname, search, hash, username } = new URL(text);
    return pathname === "/" && !search && !hash && !username;
  }, "use an address without a path")
  .transform((text) => new URL(text).origin);

const postgresUrl = z
  .url({ protocol: /^postgres(ql)?$/ })
  .refine((text) => new URL(text).hostname !== "", "name the host");

const databases = z
  .string()
  .transform((text, context) => {
    try {
      return JSON.parse(text) as unknown;
    } catch {
      context.addIssue({ code: "custom", message: "use a JSON list" });
      return z.NEVER;
    }
  })
  .pipe(
    z.array(
      z.strictObject({
        name: z.string().regex(/^[a-z0-9][a-z0-9-]{0,31}$/),
        url: address,
        key: z.string().min(1),
        appUrl: postgresUrl,
      }),
    ),
  )
  .refine(
    (list) => new Set(list.map(({ name }) => name)).size === list.length,
    "use each name once",
  );

const schema = z
  .object({
    LOG_LEVEL: z.enum(LOG_LEVELS).default("info"),
    BUILDER_PORT: whole(3450, 1, MAX_PORT),
    BUILDER_URL: origin.default("http://chatkiln.localhost:3450"),
    /** Where the sandbox server shows previews, each on a name below this one. */
    BUILDER_PREVIEW_URL: origin.default(
      "http://preview.chatkiln.localhost:3451",
    ),
    BUILDER_PASSWORD: z.string().min(PASSWORD_MIN_LENGTH),
    BUILDER_API_KEY: z.string().min(SECRET_MIN_LENGTH).optional(),
    BUILDER_SESSION_DAYS: whole(30, 1, 365),
    BUILDER_DATA_FOLDER: z.string().default("/data"),
    BUILDER_WEB_FOLDER: z.string().default("web/dist"),
    BUILDER_STARTER_FOLDER: z.string().default("starter"),

    BUILDER_MODELS_URL: address,
    BUILDER_MODELS_KEY: z.string().min(1).optional(),
    /** Read again for each call, so a new key needs no restart. */
    BUILDER_MODELS_KEY_FILE: z.string().optional(),
    BUILDER_MODEL: z.string().min(1),
    BUILDER_MAX_OUTPUT_TOKENS: whole(DEFAULT_OUTPUT_TOKENS, 1_000, 200_000),

    BUILDER_SANDBOX_URL: address,
    BUILDER_SANDBOX_KEY: z.string().min(1),
    BUILDER_WORKSPACE_MEMORY_MB: whole(3_072, 512, 65_536),
    BUILDER_WORKSPACE_IDLE_SECONDS: whole(1_800, 60, 86_400),
    BUILDER_MAX_WORKSPACES: whole(4, 1, 1_000),

    BUILDER_DEPLOY_URL: address,
    BUILDER_DEPLOY_KEY: z.string().min(1),
    BUILDER_DATABASES: databases.default([]),

    BUILDER_TURN_MINUTES: whole(15, 1, 240),
    BUILDER_TURN_MODEL_CALLS: whole(40, 1, 500),
    BUILDER_TURN_TOKENS: whole(2_000_000, 1_000, 1_000_000_000),
    BUILDER_KEEP_VERSIONS: whole(50, 2, 10_000),
  })
  .refine(
    (env) => env.BUILDER_MODELS_KEY || env.BUILDER_MODELS_KEY_FILE,
    "set BUILDER_MODELS_KEY or BUILDER_MODELS_KEY_FILE",
  );

/** An empty variable counts as one that is not set. */
export function readEnv() {
  const given = Object.entries(process.env).filter(([, value]) => value !== "");
  const result = schema.safeParse(Object.fromEntries(given));
  if (!result.success) {
    const problems = result.error.issues.map(
      (issue) => `${issue.path.join(".")}: ${issue.message}`,
    );
    throw new Error(`Settings are not valid. ${problems.join("; ")}`);
  }
  return result.data;
}

export type Env = ReturnType<typeof readEnv>;
export type DatabaseSetting = Env["BUILDER_DATABASES"][number];

export function modelsKeyOf(env: Env): string {
  const { BUILDER_MODELS_KEY: key, BUILDER_MODELS_KEY_FILE: file } = env;
  return key ?? readFileSync(file ?? "", "utf8").trim();
}
